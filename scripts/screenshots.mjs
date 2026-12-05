// Renders the card with mock data and saves the README screenshots: stills (PNG) and the header animations (GIF).
// Usage: npm run build && npm run screenshots (the GIFs need ffmpeg)
import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const cardJs = readFileSync(`${root}dist/wifi-card.js`, "utf8");

const THEMES = {
  light: {
    "--primary-background-color": "#e8eaed",
    "--secondary-background-color": "#ececec",
    "--card-background-color": "#ffffff",
    "--primary-text-color": "#212121",
    "--secondary-text-color": "#727272",
    "--divider-color": "rgba(0,0,0,.12)",
  },
  dark: {
    "--primary-background-color": "#111111",
    "--secondary-background-color": "#282828",
    "--card-background-color": "#1c1c1c",
    "--primary-text-color": "#e1e1e1",
    "--secondary-text-color": "#9b9b9b",
    "--divider-color": "rgba(225,225,225,.12)",
  },
};
const COMMON = {
  "--primary-color": "#03a9f4",
  "--info-color": "#039be5",
  "--success-color": "#43a047",
  "--warning-color": "#ffa600",
  "--error-color": "#db4437",
  "--text-primary-color": "#ffffff",
};

// Minimal stand-ins for Home Assistant's <ha-card> and <ha-icon> (Material Design Icons paths below).
const haElements = (icons) => `
const ICONS = ${JSON.stringify(icons)};
customElements.define("ha-card", class extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" }).innerHTML =
      "<style>:host{display:block;background:var(--card-background-color);border-radius:12px;" +
      "border:1px solid var(--divider-color);color:var(--primary-text-color);overflow:hidden}</style><slot></slot>";
  }
});
customElements.define("ha-icon", class extends HTMLElement {
  static get observedAttributes() { return ["icon"]; }
  connectedCallback() { this._draw(); }
  attributeChangedCallback() { this._draw(); }
  _draw() {
    const path = ICONS[(this.getAttribute("icon") || "").replace("mdi:", "")] || "";
    this.style.display = "inline-flex";
    this.innerHTML = '<svg viewBox="0 0 24 24" style="width:var(--mdc-icon-size,24px);height:var(--mdc-icon-size,24px);fill:currentColor"><path d="' + path + '"/></svg>';
  }
});`;

const pageHtml = (theme, width) => `<!doctype html><html><head><meta charset="utf-8">
<style>
  :root { ${Object.entries({ ...THEMES[theme], ...COMMON }).map(([k, v]) => `${k}:${v};`).join("")} }
  body { margin: 0; padding: 16px; background: var(--primary-background-color); color: var(--primary-text-color);
         font-family: Roboto, "Segoe UI", Helvetica, Arial, sans-serif; width: ${width}px; }
</style></head><body><div id="root"></div></body></html>`;

// Decodes both PNGs in the browser and compares their RGBA pixels (not their bytes).
export async function samePixels(browser, a, b) {
  const page = await browser.newPage();
  try {
    return await page.evaluate(
      async ([a, b]) => {
        const decode = async (b64) => {
          const img = new Image();
          img.src = `data:image/png;base64,${b64}`;
          await img.decode();
          const c = document.createElement("canvas");
          c.width = img.naturalWidth;
          c.height = img.naturalHeight;
          const ctx = c.getContext("2d");
          ctx.drawImage(img, 0, 0);
          return ctx.getImageData(0, 0, c.width, c.height);
        };
        const [x, y] = await Promise.all([decode(a), decode(b)]);
        if (x.width !== y.width || x.height !== y.height) return false;
        for (let i = 0; i < x.data.length; i++) if (x.data[i] !== y.data[i]) return false;
        return true;
      },
      [Buffer.from(a).toString("base64"), Buffer.from(b).toString("base64")]
    );
  } finally {
    await page.close();
  }
}

// Opens a new page with the card of shot s mounted on it ({ file, type, theme, width, config, hass? }).
async function mount(browser, s, icons, hass) {
  const page = await browser.newPage({ deviceScaleFactor: 2, viewport: { width: 1000, height: 2000 } });
  page.on("pageerror", (err) => console.error(`${s.file}: ${err.message}`));
  await page.setContent(pageHtml(s.theme, s.width));
  await page.addScriptTag({ content: haElements(icons) });
  await page.addScriptTag({ content: cardJs });
  await page.evaluate(
    ({ type, config, hass, dark }) => {
      const el = document.createElement(type);
      el.setConfig({ type: `custom:${type}`, ...config });
      el.hass = { states: {}, entities: {}, devices: {}, language: "en", locale: { language: "en" },
                  themes: { darkMode: dark }, callService: async () => {}, callWS: async () => ({}), ...hass };
      document.getElementById("root").appendChild(el);
    },
    { type: s.type, config: s.config || {}, hass: { ...hass, ...(s.hass || {}) }, dark: s.theme === "dark" }
  );
  return page;
}

// --disable-partial-raster: a repaint redraws whole tiles. With partial raster, only the changed area of a tile is
// redrawn over its previous content, so anti-aliased edges depended on the frames drawn before (CI timing).
const launch = () =>
  chromium.launch({ args: ["--disable-partial-raster"], ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}) });

// Renders each shot { file, type, theme, width, config, hass?, after? } into screenshots/<file>.png.
export async function render(shots, { icons = {}, hass = {} } = {}) {
  const browser = await launch();
  for (const s of shots) {
    // A new page each time: the card script declares top-level classes that can't be injected twice in one realm.
    const page = await mount(browser, s, icons, hass);
    if (s.after) await s.after(page);
    await page.waitForTimeout(400);
    // The card with the 16 px page padding around it, on the theme background.
    const box = await page.locator("#root").boundingBox();
    const png = await page.screenshot({
      clip: { x: 0, y: 0, width: s.width + 32, height: Math.ceil(box.height) + 32 },
      animations: "disabled",
    });
    await page.close();
    const path = `${root}screenshots/${s.file}.png`;
    // Rewritten only when the decoded pixels differ: a re-encoded but identical PNG is not a change.
    if (existsSync(path) && (await samePixels(browser, readFileSync(path), png))) {
      console.log(`screenshots/${s.file}.png unchanged`);
      continue;
    }
    writeFileSync(path, png);
    console.log(`screenshots/${s.file}.png`);
  }
  await browser.close();
}


// ── Animated captures ────────────────────────────────────────────────────────
// The header's CSS animations, paused and stepped frame by frame over PERIOD (every animation of the banner lasts a
// divisor of it), so each GIF loops cleanly at its real speed whatever the machine's speed. Needs ffmpeg.
const PERIOD = 6000;
const FPS = 15;

// Every decoded frame (RGBA) as ffmpeg's per-frame MD5 list: equal lists, same animation.
const decodedFrames = (file) =>
  execFileSync("ffmpeg", ["-loglevel", "error", "-i", file, "-pix_fmt", "rgba", "-f", "framemd5", "-"], { encoding: "utf8" })
    .split("\n")
    .filter((line) => line && !line.startsWith("#"))
    .join("\n");

// Pauses every animation of the page (shadow trees included) at `frac` of the period. The animations are taken from
// each root (document, shadow roots): Element.getAnimations() leaves out those of ::before / ::after, which then kept
// running and were caught at any phase; a root's getAnimations() includes them.
const freeze = (page, frac) =>
  page.evaluate(
    ({ f, period }) => {
      const walk = (root, out) => {
        for (const a of root.getAnimations()) out.add(a);
        for (const el of root.querySelectorAll("*")) if (el.shadowRoot) walk(el.shadowRoot, out);
        return out;
      };
      for (const a of walk(document, new Set())) {
        a.pause();
        a.currentTime = 3 * period + f * period;
      }
    },
    { f: frac, period: PERIOD }
  );

// Records each gif { file, type, theme, width, config, hass? } into screenshots/<file>.gif: the banner alone with 8 px
// of the page around it, at 1x, a palette computed from its frames (deterministic). The file in place is only
// replaced when its decoded frames differ.
export async function record(gifs, { icons = {}, hass = {} } = {}) {
  const browser = await launch();
  for (const g of gifs) {
    const page = await mount(browser, g, icons, hass);
    await page.waitForTimeout(400);
    const box = await page.locator(".banner").first().boundingBox();
    const clip = { x: Math.floor(box.x) - 8, y: Math.floor(box.y) - 8, width: Math.ceil(box.width) + 16, height: Math.ceil(box.height) + 16 };
    const dir = mkdtempSync(join(tmpdir(), "gif-frames-"));
    const frames = Math.round((FPS * PERIOD) / 1000);
    for (let i = 0; i < frames; i++) {
      await freeze(page, i / frames);
      // Frames go to a temporary folder, never to screenshots/
      writeFileSync(join(dir, `f${String(i).padStart(3, "0")}.png`), await page.screenshot({ clip, animations: "allow" }));
    }
    await page.close();
    const gif = join(dir, "out.gif");
    execFileSync("ffmpeg", [
      "-y", "-loglevel", "error", "-framerate", String(FPS), "-i", join(dir, "f%03d.png"),
      "-vf", `scale=${clip.width}:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128[p];[b][p]paletteuse=dither=bayer:bayer_scale=4`,
      "-fflags", "+bitexact", "-flags", "+bitexact", "-loop", "0", gif,
    ]);
    const path = `${root}screenshots/${g.file}.gif`;
    const same = existsSync(path) && decodedFrames(path) === decodedFrames(gif);
    if (!same) writeFileSync(path, readFileSync(gif));
    console.log(`screenshots/${g.file}.gif${same ? " (unchanged)" : ""}`);
    rmSync(dir, { recursive: true });
  }
  await browser.close();
}

const icons = {
  qrcode: "M3,11H5V13H3V11M11,5H13V9H11V5M9,11H13V15H11V13H9V11M15,11H17V13H19V11H21V13H19V15H21V19H19V21H17V19H13V21H11V17H15V15H17V13H15V11M19,19V15H17V19H19M15,3H21V9H15V3M17,5V7H19V5H17M3,3H9V9H3V3M5,5V7H7V5H5M3,15H9V21H3V15M5,17V19H7V17H5Z",
  wifi: "M12,21L15.6,16.2C14.6,15.45 13.35,15 12,15C10.65,15 9.4,15.45 8.4,16.2L12,21M12,3C7.95,3 4.21,4.34 1.2,6.6L3,9C5.5,7.12 8.62,6 12,6C15.38,6 18.5,7.12 21,9L22.8,6.6C19.79,4.34 16.05,3 12,3M12,9C9.3,9 6.81,9.89 4.8,11.4L6.6,13.8C8.1,12.67 9.97,12 12,12C14.03,12 15.9,12.67 17.4,13.8L19.2,11.4C17.19,9.89 14.7,9 12,9Z",
  eye: "M12,9A3,3 0 0,0 9,12A3,3 0 0,0 12,15A3,3 0 0,0 15,12A3,3 0 0,0 12,9M12,17A5,5 0 0,1 7,12A5,5 0 0,1 12,7A5,5 0 0,1 17,12A5,5 0 0,1 12,17M12,4.5C7,4.5 2.73,7.61 1,12C2.73,16.39 7,19.5 12,19.5C17,19.5 21.27,16.39 23,12C21.27,7.61 17,4.5 12,4.5Z",
  "content-copy": "M19,21H8V7H19M19,5H8A2,2 0 0,0 6,7V21A2,2 0 0,0 8,23H19A2,2 0 0,0 21,21V7A2,2 0 0,0 19,5M16,1H4A2,2 0 0,0 2,3V17H4V3H16V1Z",
  "arrow-expand": "M10,21V19H6.41L10.91,14.5L9.5,13.09L5,17.59V14H3V21H10M14.5,10.91L19,6.41V10H21V3H14V5H17.59L13.09,9.5L14.5,10.91Z",
  "arrow-collapse": "M19.5,3.09L15,7.59V4H13V11H20V9H16.41L20.91,4.5L19.5,3.09M4,13V15H7.59L3.09,19.5L4.5,20.91L9,16.41V20H11V13H4Z",
};
const config = { ssid: "Home-Guests", password: "correct-horse-battery" };
// Presses the mini card's expand button (a pointer click: no focus ring left on it)
const zoomIn = (page) =>
  page.evaluate(() =>
    document.querySelector("wifi-qr-mini-card").shadowRoot.querySelector(".zoom").dispatchEvent(new MouseEvent("click", { bubbles: true, composed: true, detail: 1 }))
  );

await render(
  [
    { file: "card", type: "wifi-qr-card", theme: "light", width: 460, config },
    { file: "card-dark", type: "wifi-qr-card", theme: "dark", width: 460, config },
    // The mini card: compact view at a desktop column width, then at 6 columns of a phone (very narrow).
    { file: "mini-card", type: "wifi-qr-mini-card", theme: "light", width: 380, config },
    { file: "mini-card-dark", type: "wifi-qr-mini-card", theme: "dark", width: 380, config },
    { file: "mini-card-narrow", type: "wifi-qr-mini-card", theme: "light", width: 180, config },
    { file: "mini-card-narrow-dark", type: "wifi-qr-mini-card", theme: "dark", width: 180, config },
    // The mini card expanded with its top right button: the full card, at the full card's width
    { file: "mini-card-zoom", type: "wifi-qr-mini-card", theme: "light", width: 460, config, after: zoomIn },
    { file: "mini-card-zoom-dark", type: "wifi-qr-mini-card", theme: "dark", width: 460, config, after: zoomIn },
  ],
  { icons }
);

// The header's animations, one GIF per state, light and dark (the dark one gets the night picture)
const open = { ssid: "Cafe-Guests", security: "nopass" };
await record(
  [
    // Secured network: the router's LEDs blink, its blue waves pulse towards the laptop
    { file: "header-secured", type: "wifi-qr-card", theme: "light", width: 460, config },
    { file: "header-secured-dark", type: "wifi-qr-card", theme: "dark", width: 460, config },
    // Open network: the same, with amber waves
    { file: "header-open", type: "wifi-qr-card", theme: "light", width: 460, config: open },
    { file: "header-open-dark", type: "wifi-qr-card", theme: "dark", width: 460, config: open },
    // The mini card: the router alone next to the QR code
    { file: "mini-card-header", type: "wifi-qr-mini-card", theme: "light", width: 380, config },
    { file: "mini-card-header-dark", type: "wifi-qr-mini-card", theme: "dark", width: 380, config },
  ],
  { icons }
);
