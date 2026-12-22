// Round-trip tests for the WIFI: string and the embedded QR encoder: build the QR with the card's
// own code, decode it with jsQR and compare the payload. Run with: npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import vm from "node:vm";
import jsQR from "jsqr";
import { source } from "./source.mjs";

const BS = "\\"; // one backslash, spelled once to keep the expectations readable

const timers = [];

// Evaluates the bundled card source (test/source.mjs) with just enough browser stubs to reach its functions and classes.
function loadCard(lang = "en") {
  const defined = {};
  const ctx = {
    HTMLElement: class {},
    CustomEvent: class {},
    customElements: {
      get: (n) => defined[n],
      define: (n, c) => {
        defined[n] = c;
      },
    },
    document: { documentElement: { lang }, createElement: () => ({}) },
    console: { info() {} },
    escape,
    unescape,
    // Fake timers: the tests fire them by hand.
    setTimeout: (fn, ms) => timers.push({ fn, ms }),
    clearTimeout: (id) => {
      if (timers[id - 1]) timers[id - 1].cleared = true;
    },
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(source, ctx);
  return {
    ctx,
    WifiQrCard: defined["wifi-qr-card"],
    WifiQrCardEditor: defined["wifi-qr-card-editor"],
    WifiQrMiniCard: defined["wifi-qr-mini-card"],
    WifiQrMiniCardEditor: defined["wifi-qr-mini-card-editor"],
  };
}

const { ctx, WifiQrCard, WifiQrCardEditor, WifiQrMiniCard, WifiQrMiniCardEditor } = loadCard();

// Renders the card's SVG to an RGBA bitmap (dark modules black, the rest white) and decodes it.
function decodeSvg(svg, scale = 8) {
  const dim = Number(/viewBox="0 0 (\d+) /.exec(svg)[1]);
  const size = dim * scale;
  const px = new Uint8ClampedArray(size * size * 4).fill(255);
  for (const [, x, y] of svg.matchAll(/M(\d+) (\d+)h1v1h-1z/g)) {
    for (let dy = 0; dy < scale; dy++) {
      for (let dx = 0; dx < scale; dx++) {
        const i = ((Number(y) * scale + dy) * size + Number(x) * scale + dx) * 4;
        px[i] = 0;
        px[i + 1] = 0;
        px[i + 2] = 0;
      }
    }
  }
  const res = jsQR(px, size, size, { inversionAttempts: "dontInvert" });
  assert.ok(res, "QR code could not be decoded");
  return new TextDecoder().decode(Uint8Array.from(res.binaryData));
}

const roundTrip = (text) => decodeSvg(WifiQrCard.prototype._buildQrSvg(text, 176));

test("getLength counts UTF-8 bytes, surrogate pairs included", () => {
  for (const s of ["abc", "Café", "📶", "Café📶", "é📶", "日本"]) {
    assert.equal(new ctx.QR8bitByte(s).getLength(), Buffer.byteLength(s, "utf8"), s);
  }
});

test("wifiQrField escapes backslash, semicolon, comma, colon and double quote", () => {
  assert.equal(ctx.wifiQrField("pa;ss"), `pa${BS};ss`);
  assert.equal(ctx.wifiQrField(`a${BS}b`), `a${BS}${BS}b`);
  assert.equal(ctx.wifiQrField('"x"'), `${BS}"x${BS}"`);
  assert.equal(ctx.wifiQrField(":"), `${BS}:`);
  assert.equal(ctx.wifiQrField("a,b"), `a${BS},b`);
  assert.equal(ctx.wifiQrField("Café 📶"), "Café 📶");
});

test("wifiQrString leaves the password out of open networks", () => {
  assert.equal(ctx.wifiQrString({ security: "nopass", ssid: "a;b", password: "x" }), `WIFI:T:nopass;S:a${BS};b;P:;;`);
});

const cases = [
  ["pa;ss", `pa${BS};ss`],
  [`a${BS}b`, `a${BS}${BS}b`],
  ['"x"', `${BS}"x${BS}"`],
  [":", `${BS}:`],
  ["é📶", "é📶"],
];
for (const [password, escaped] of cases) {
  test(`QR round trip keeps the password ${JSON.stringify(password)}`, () => {
    const expected = `WIFI:T:WPA;S:Box;P:${escaped};;`;
    const str = ctx.wifiQrString({ security: "WPA", ssid: "Box", password });
    assert.equal(str, expected);
    assert.equal(roundTrip(str), expected);
  });
}

test("QR round trip keeps an SSID with an emoji and reserved characters", () => {
  const str = ctx.wifiQrString({ security: "SAE", ssid: "Café 📶;:", password: "pa;ss" });
  assert.equal(str, `WIFI:T:SAE;S:Café 📶${BS};${BS}:;P:pa${BS};ss;;`);
  assert.equal(roundTrip(str), str);
});

test("QR round trip across versions with multi-byte text", () => {
  for (const n of [1, 10, 40, 120]) {
    const s = `WIFI:T:WPA;S:${"📶é".repeat(n)};P:x;;`;
    assert.equal(roundTrip(s), s);
  }
});

test("security values are normalised and invalid ones rejected", () => {
  assert.equal(ctx.wifiQrSecurity(undefined), "WPA");
  assert.equal(ctx.wifiQrSecurity("wpa2"), "WPA");
  assert.equal(ctx.wifiQrSecurity("WPA3"), "SAE");
  assert.equal(ctx.wifiQrSecurity("nopass"), "nopass");
  assert.throws(() => ctx.wifiQrSecurity("WPA4"), /security must be/);
});

test("eye button has a translated accessible name and aria-pressed; the card QR is hidden from screen readers", () => {
  const els = {};
  const el = () => {
    const attrs = {};
    return { attrs, setAttribute: (k, v) => (attrs[k] = v), textContent: "" };
  };
  const card = new WifiQrCard();
  card.shadowRoot = {
    innerHTML: "",
    getElementById: (id) => (els[id] ||= el()),
  };
  card._configRaw = { ssid: "Box", password: "pa;ss", language: "en" };
  card._applyConfig(true);
  const html = card.shadowRoot.innerHTML;
  assert.match(html, /<button id="btn" aria-label="Show password" aria-pressed="false">/);
  const qrs = html.match(/<svg [^>]*>/g).filter((t) => t.includes('aria-label="WiFi QR code"'));
  assert.equal(qrs.length, 2);
  assert.match(qrs[0], /aria-hidden="true"/);
  assert.doesNotMatch(qrs[1], /aria-hidden/);
  els.btn.onclick();
  assert.equal(els.btn.attrs["aria-pressed"], "true");
  assert.equal(els.btn.attrs["aria-label"], "Hide password");
  assert.equal(els.pwd.textContent, "pa;ss");
  els.btn.onclick();
  assert.equal(els.btn.attrs["aria-pressed"], "false");
  assert.equal(els.btn.attrs["aria-label"], "Show password");
});

test("an invalid security is refused by setConfig and never thrown from set hass", () => {
  const card = new WifiQrCard();
  card.attachShadow = () => {
    card.shadowRoot = { innerHTML: "", getElementById: () => ({ setAttribute() {} }) };
    return card.shadowRoot;
  };
  card.setConfig({ ssid: "Box", password: "secret" });
  card.hass = { language: "en" };
  assert.throws(() => card.setConfig({ ssid: "Box", password: "secret", security: "WPA4" }), /security must be/);
  // The card keeps the last valid configuration; a language change must not throw.
  assert.doesNotThrow(() => {
    card.hass = { language: "fr" };
  });
  assert.match(card.shadowRoot.innerHTML, /<svg /);
});

test("a password given as a YAML number is flagged once", () => {
  const warnings = [];
  const orig = ctx.console.warn;
  ctx.console.warn = (m) => warnings.push(m);
  try {
    const card = new WifiQrCard();
    card.attachShadow = () => {
      card.shadowRoot = { innerHTML: "", getElementById: () => ({ setAttribute() {} }) };
      return card.shadowRoot;
    };
    card.setConfig({ ssid: "Box", password: 1234567 });
    card.setConfig({ ssid: "Box", password: 1234567, title: "x" });
    card.setConfig({ ssid: "Box", password: "01234567" });
  } finally {
    ctx.console.warn = orig;
  }
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /quote/);
});

function renderWith(config) {
  const card = new WifiQrCard();
  card.attachShadow = () => {
    card.shadowRoot = { innerHTML: "", getElementById: () => ({ setAttribute() {} }) };
    return card.shadowRoot;
  };
  card.setConfig({ ssid: "Box", password: "secret", ...config });
  return card.shadowRoot.innerHTML;
}

test("a negative, zero or non-numeric qr_size keeps the default 176 px", () => {
  for (const qr_size of [-50, 0, "abc", "-10"]) {
    const html = renderWith({ qr_size });
    assert.match(html, /\.qr-wrap svg \{[^}]*width: 176px;/, String(qr_size));
    assert.doesNotMatch(html, /width="-|width:\s*-/, String(qr_size));
    assert.match(html, /<svg [^>]*width="176"/, String(qr_size));
  }
});

test("a positive qr_size sets the displayed size", () => {
  const html = renderWith({ qr_size: 220 });
  assert.match(html, /\.qr-wrap svg \{[^}]*width: 220px;/);
  assert.match(html, /<svg [^>]*width="220"/);
});

test("QR version 35 is built with the right alignment patterns", () => {
  // 1800 bytes: too long for version 34, fits version 35 (level M)
  const text = `WIFI:S:${"x".repeat(1800 - 7)}`;
  const svg = WifiQrCard.prototype._buildQrSvg(text, 176);
  // 17 + 4 * 35 modules plus a quiet zone of 4 on each side
  assert.equal(/viewBox="0 0 (\d+) /.exec(svg)[1], "165");
  assert.equal(decodeSvg(svg, 4), text);
  assert.deepEqual([...ctx.QRUtil.getPatternPosition(35)], [6, 30, 54, 78, 102, 126, 150]);
});

test("only a too-long payload moves to the next QR version; other errors are raised", () => {
  const Model = ctx.QRCodeModel;
  ctx.QRCodeModel = function () {
    this.addData = () => {};
    this.make = () => {
      throw new TypeError("boom");
    };
  };
  try {
    assert.throws(() => WifiQrCard.prototype._buildQrSvg("WIFI:S:Box;;", 176), /boom/);
  } finally {
    ctx.QRCodeModel = Model;
  }
  assert.throws(() => WifiQrCard.prototype._buildQrSvg("x".repeat(3000), 176), /too long/);
});

const LANGS = [
  "fr",
  "de",
  "es",
  "sr",
  "sr-Latn",
  "it",
  "nl",
  "pt",
  "pl",
  "ro",
  "da",
  "sv",
  "bg",
  "ru",
  "uk",
  "hu",
  "sk",
  "cs",
  "sl",
  "lv",
  "el",
];

test("I18N parity: every language has exactly the keys of en, arrays of the same length, placeholders included", () => {
  const i18n = ctx.WifiQrI18n;
  const shape = (o) =>
    Object.keys(o)
      .sort()
      .map((k) => (Array.isArray(o[k]) ? `${k}[${o[k].length}]` : k));
  const ph = (s) => (String(s).match(/\{\w+\}/g) || []).sort();
  assert.deepEqual(Object.keys(i18n).sort(), ["en", ...LANGS].sort());
  for (const lang of LANGS) {
    assert.ok(i18n[lang], `missing language ${lang}`);
    assert.deepEqual(shape(i18n[lang]), shape(i18n.en), lang);
    for (const [k, v] of Object.entries(i18n[lang])) {
      assert.ok(typeof v === "string" && v.trim(), `${lang}.${k} is empty`);
      assert.equal(v, v.trim(), `${lang}.${k} has surrounding spaces`);
      assert.deepEqual(ph(v), ph(i18n.en[k]), `${lang}.${k} placeholders`);
    }
  }
  assert.equal(ctx.wifiQrT("de", "password"), "Passwort");
  assert.equal(ctx.wifiQrT("es", "password"), "Contraseña");
  assert.equal(ctx.wifiQrT("it", "ed_language"), "Lingua");
  assert.equal(ctx.wifiQrT("nl", "password"), "Wachtwoord");
  assert.equal(ctx.wifiQrT("pt", "password"), "Palavra-passe");
  assert.equal(ctx.wifiQrT("pl", "password"), "Hasło");
  assert.equal(ctx.wifiQrT("ro", "password"), "Parolă");
  assert.equal(ctx.wifiQrT("da", "password"), "Adgangskode");
  assert.equal(ctx.wifiQrT("sv", "password"), "Lösenord");
  assert.equal(ctx.wifiQrT("bg", "password"), "Парола");
  assert.equal(ctx.wifiQrT("ru", "password"), "Пароль");
  assert.equal(ctx.wifiQrT("uk", "network"), "Мережа");
  assert.equal(ctx.wifiQrT("hu", "password"), "Jelszó");
  assert.equal(ctx.wifiQrT("sk", "network"), "Sieť");
  assert.equal(ctx.wifiQrT("cs", "network"), "Síť");
  assert.equal(ctx.wifiQrT("sl", "password"), "Geslo");
  assert.equal(ctx.wifiQrT("lv", "password"), "Parole");
  assert.equal(ctx.wifiQrT("el", "network"), "Δίκτυο");
});

test("editor: the language selector offers every translated language once", () => {
  const ed = new WifiQrCardEditor();
  ed._hass = { language: "en" };
  const field = ed._schema().find((f) => f.name === "language");
  const options = field.selector.select.options;
  assert.deepEqual([...options.map((o) => o.value)].sort(), [...Object.keys(ctx.WifiQrI18n)].sort());
  const labels = Object.fromEntries(options.map((o) => [o.value, o.label]));
  assert.equal(labels.it, "Italiano");
  assert.equal(labels.nl, "Nederlands");
  assert.equal(labels.pt, "Português (Portugal)");
  assert.equal(labels.pl, "Polski");
  assert.equal(labels.ro, "Română");
  assert.equal(labels.da, "Dansk");
  assert.equal(labels.sv, "Svenska");
  assert.equal(labels.bg, "Български");
  assert.equal(labels.ru, "Русский");
  assert.equal(labels.uk, "Українська");
  assert.equal(labels.hu, "Magyar");
  assert.equal(labels.sk, "Slovenčina");
  assert.equal(labels.cs, "Čeština");
  assert.equal(labels.sl, "Slovenščina");
  assert.equal(labels.lv, "Latviešu");
  assert.equal(labels.el, "Ελληνικά");
});

test("I18N script: no Latin letter in sr, no Cyrillic letter in sr-Latn (proper nouns and units aside)", () => {
  const strip = (s) => s.replace(/Home Assistant|WiFi|QR|SSID|WPA\d?|SAE|WEP|px|\{\w+\}/g, "");
  for (const [k, v] of Object.entries(ctx.WifiQrI18n.sr)) assert.doesNotMatch(strip(v), /\p{Script=Latin}/u, `sr.${k}`);
  for (const [k, v] of Object.entries(ctx.WifiQrI18n["sr-Latn"])) assert.doesNotMatch(v, /\p{Script=Cyrillic}/u, `sr-Latn.${k}`);
});

test("language resolution: full tag if translated, else the part before the dash, else en", () => {
  const cases = [
    ["fr-FR", "fr"],
    ["de-CH", "de"],
    ["sr-Latn", "sr-Latn"],
    ["sr", "sr"],
    ["it-IT", "it"],
    ["nl-BE", "nl"],
    ["pt", "pt"],
    // pt-BR falls back to European Portuguese (no pt-BR dictionary): assumed.
    ["pt-BR", "pt"],
    ["pl-PL", "pl"],
    ["ro-RO", "ro"],
    ["da-DK", "da"],
    ["sv-SE", "sv"],
    ["bg-BG", "bg"],
    ["ru-RU", "ru"],
    ["uk-UA", "uk"],
    ["hu-HU", "hu"],
    ["sk-SK", "sk"],
    ["cs-CZ", "cs"],
    ["sl-SI", "sl"],
    ["lv-LV", "lv"],
    ["el-GR", "el"],
    ["ja", "en"],
  ];
  for (const [language, expected] of cases) {
    assert.equal(ctx.wifiQrLang(language), expected, `wifiQrLang ${language}`);
    // HA locale, for the card and the editor
    const card = new WifiQrCard();
    card.hass = { language };
    card._configRaw = { ssid: "Box" };
    assert.equal(card._getLang(), expected, `card hass ${language}`);
    const ed = new WifiQrCardEditor();
    ed._hass = { language };
    assert.equal(ed._lang(), expected, `editor ${language}`);
    // Forced language
    card._configRaw = { ssid: "Box", language };
    assert.equal(card._getLang(), expected, `card language ${language}`);
  }
  // Priority kept: the card's language option wins over the HA language.
  const card = new WifiQrCard();
  card.hass = { language: "fr-FR" };
  card._configRaw = { ssid: "Box", language: "sr-Latn" };
  assert.equal(card._getLang(), "sr-Latn");
  assert.equal(ctx.wifiQrT(card._getLang(), "password"), "Lozinka");
});

// Feeds successive form values to the editor and returns the config it emits each time.
function editorSteps(start, steps) {
  const ed = new WifiQrCardEditor();
  ed._config = start;
  ed.dispatchEvent = () => {};
  return steps.map((value) => {
    ed._valueChanged({ stopPropagation() {}, detail: { value: { ...ed._config, ...value } } });
    return ed._config;
  });
}

test("editor: the stashed password is restored once on nopass -> WPA, then the field can be cleared", () => {
  const start = { type: "custom:wifi-qr-card", ssid: "Box", password: "secret", security: "WPA" };
  const [open, back, cleared, retyped] = editorSteps(start, [
    { security: "nopass" },
    { security: "WPA", password: "" },
    { password: "" },
    { password: "n" },
  ]);
  assert.equal(open.password, undefined);
  assert.equal(back.password, "secret");
  assert.equal(cleared.password, undefined);
  assert.equal(retyped.password, "n");
});

test("editor: clearing the password without a nopass round trip keeps it empty", () => {
  const start = { type: "custom:wifi-qr-card", ssid: "Box", password: "secret" };
  const [cleared] = editorSteps(start, [{ password: "" }]);
  assert.equal(cleared.password, undefined);
});

test("a forced language is normalised like the HA locale", () => {
  const card = new WifiQrCard();
  for (const [language, expected] of [["de-AT", "de"], ["es-MX", "es"], ["FR", "fr"], ["en", "en"]]) {
    card._configRaw = { ssid: "Box", language };
    assert.equal(card._getLang(), expected, language);
  }
});

// Card with a stub shadow root whose elements survive re-renders, like ids looked up again.
function stubCard() {
  const els = {};
  const card = new WifiQrCard();
  card.attachShadow = () => {
    card.shadowRoot = {
      innerHTML: "",
      getElementById: (id) =>
        (els[id] ||= {
          attrs: {},
          style: {},
          open: false,
          offsetHeight: 300,
          setAttribute(k, v) {
            this.attrs[k] = v;
          },
          showModal() {
            this.open = true;
          },
          close() {
            this.open = false;
          },
        }),
    };
    return card.shadowRoot;
  };
  card.getBoundingClientRect = () => ({ top: 120 });
  return { card, els };
}

test("a HA language change keeps the zoom open and the password revealed", () => {
  const { card, els } = stubCard();
  card.setConfig({ ssid: "Box", password: "secret" });
  card.hass = { language: "en" };
  els.btn.onclick();
  els.qr.onclick();
  card.hass = { language: "fr" };
  assert.match(card.shadowRoot.innerHTML, /Mot de passe/);
  assert.equal(els.zoom.open, true);
  assert.equal(els.pwd.textContent, "secret");
  assert.equal(els.btn.attrs["aria-pressed"], "true");
  assert.equal(els.btn.attrs["aria-label"], "Masquer le mot de passe");
});

test("a forced language is not re-rendered on a HA language change", () => {
  const { card } = stubCard();
  card.setConfig({ ssid: "Box", password: "secret", language: "de" });
  card.hass = { language: "en" };
  card.shadowRoot.innerHTML = "untouched";
  card.hass = { language: "fr" };
  assert.equal(card.shadowRoot.innerHTML, "untouched");
});

test("the zoom dialog opens centred on the screen, like the Wero card's", () => {
  const { card, els } = stubCard();
  card.setConfig({ ssid: "Box", password: "secret" });
  assert.match(card.shadowRoot.innerHTML, /dialog \{[^}]*margin: auto;/);
  els.qr.onclick();
  assert.equal(els.zoom.open, true);
  assert.equal(els.zoom.style.marginTop, undefined);
});

test("the full screen QR dialog draws no focus ring, in the card and the mini card", () => {
  // showModal() focuses the dialog: the browser's focus ring would frame the QR code
  for (const html of [stubCard().card, stubMini().card].map((c) => {
    c.setConfig({ ssid: "Box", password: "secret" });
    return c.shadowRoot.innerHTML;
  })) {
    assert.match(html, /dialog:focus, dialog:focus-visible \{ outline: none; \}/);
  }
});

// Renders the editor with a stub ha-form and returns the data it shows.
function editorData(config) {
  const ed = new WifiQrCardEditor();
  ed._form = {};
  ed._hass = { language: "en" };
  ed._config = { ...config };
  ed._render();
  return { ed, data: ed._form.data };
}

test("editor: a YAML security alias is shown as the matching select option", () => {
  for (const [alias, expected] of [
    ["wpa2", "WPA"],
    ["wpa", "WPA"],
    ["WPA/WPA2", "WPA"],
    ["wpa3", "SAE"],
    ["sae", "SAE"],
    ["wep", "WEP"],
    ["none", "nopass"],
    ["open", "nopass"],
    ["NOPASS", "nopass"],
  ]) {
    const { ed, data } = editorData({ type: "custom:wifi-qr-card", ssid: "Box", security: alias });
    assert.equal(data.security, expected, alias);
    // Only shown normalised: the config is left as written until the user changes something.
    assert.equal(ed._config.security, alias, alias);
  }
});

test("editor: no security shows WPA, an unknown value is shown as written", () => {
  assert.equal(editorData({ ssid: "Box" }).data.security, "WPA");
  assert.equal(editorData({ ssid: "Box", security: "" }).data.security, "WPA");
  assert.equal(editorData({ ssid: "Box", security: "foo" }).data.security, "foo");
});

test("editor: editing another field after a YAML alias saves a valid security", () => {
  const { ed } = editorData({ type: "custom:wifi-qr-card", ssid: "Box", password: "secret", security: "wpa3" });
  ed.dispatchEvent = () => {};
  ed._valueChanged({ stopPropagation() {}, detail: { value: { ...ed._form.data, title: "Guests" } } });
  assert.equal(ed._config.security, "SAE");
  assert.equal(ed._config.password, "secret");
  assert.equal(ed._config.title, "Guests");
});

// Body of the first CSS rule whose selector is exactly `sel` in the rendered <style>.
function cssRule(html, sel) {
  const esc = sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const m = new RegExp(`(?:^|[\\s}])${esc}\\s*\\{([^}]*)\\}`).exec(html);
  assert.ok(m, `no CSS rule for ${sel}`);
  return m[1];
}
const px = (body, prop) => {
  const m = new RegExp(`(?:^|[;\\s])${prop}:\\s*([^;]+);`).exec(body);
  return m ? m[1].trim().split(/\s+/).map((v) => Number.parseFloat(v)) : null;
};

test("open network: the message wraps between words, the SSID and password still break anywhere", () => {
  const html = renderWith({ security: "nopass", language: "pl" });
  assert.match(html, /<div class="msg">Sieć otwarta \(bez hasła\)<\/div>/);
  assert.doesNotMatch(html, /<div class="val">Sieć otwarta/);
  const msg = cssRule(html, ".msg");
  assert.match(msg, /word-break: normal;/);
  assert.match(msg, /overflow-wrap: anywhere;/);
  assert.match(msg, /font-family: inherit;/);
  assert.match(cssRule(html, ".val"), /word-break: break-all;/);
});

test("eye button: target of at least 24x24 px without making the Password row taller", () => {
  const body = cssRule(renderWith({}), "button");
  const [pad] = px(body, "padding");
  const [mv, mh = mv] = px(body, "margin");
  const icon = 22;
  assert.ok(icon + 2 * pad >= 24, `target ${icon + 2 * pad} px`);
  // The vertical negative margin absorbs the padding: the button takes no more height than the icon.
  assert.ok(icon + 2 * pad + 2 * mv <= icon, "row height grows");
  assert.ok(mh <= 0 && -mh <= pad, "horizontal margin must not push the icon outside the row padding");
  assert.match(body, /flex: none;/);
});

test("masked password stays on one line; the revealed password wraps again", () => {
  const { card, els } = stubCard();
  card.setConfig({ ssid: "Box", password: "secret" });
  const html = card.shadowRoot.innerHTML;
  assert.match(html, /<div class="val masked" id="pwd">/);
  const masked = cssRule(html, ".val.masked");
  assert.match(masked, /white-space: nowrap;/);
  assert.match(masked, /overflow: hidden;/);
  assert.match(cssRule(html, ".pwd-row .val"), /min-width: 0;/);
  els.btn.onclick();
  assert.equal(els.pwd.className, "val");
  assert.equal(els.pwd.textContent, "secret");
  els.btn.onclick();
  assert.equal(els.pwd.className, "val masked");
  // A re-render with the password revealed keeps it unmasked.
  els.btn.onclick();
  card.hass = { language: "fr" };
  assert.equal(els.pwd.className, "val");
});

test("header: the title keeps a few characters and its full text is readable in a tooltip", () => {
  const html = renderWith({ title: `Wi-Fi <"guests"> & 'co'`, language: "pl" });
  assert.match(html, /<div class="name" title="Wi-Fi &lt;&quot;guests&quot;&gt; &amp; &#39;co&#39;">Wi-Fi &lt;/);
  const titles = cssRule(html, ".titles");
  // Basis 0: the title block takes only the room left by the badge, never more.
  assert.match(titles, /flex: 1 1 0;/);
  assert.match(titles, /min-width: 4ch;/);
  assert.match(cssRule(html, ".badge"), /flex: none;/);
  // Default title, translated, gets the tooltip too.
  assert.match(renderWith({ language: "sr-Latn" }), /<div class="name" title="WiFi za goste">/);
  // The security subtitle, also truncated on narrow cards; an open network is named by the pill, its subtitle is the SSID.
  assert.match(renderWith({ security: "WEP", language: "pl" }), /<div class="sub" title="WEP">/);
  assert.match(renderWith({ security: "nopass", language: "pl" }), /<div class="sub" title="Box">/);
});

test("status pill: a dot and a short label on the title row, in the icon's status colour, translated", () => {
  const pill = (config) => /<div class="trow"><div class="name"[^>]*>[^<]*<\/div><span class="chip" title="([^"]+)" aria-label="[^"]+"><span class="dot"><\/span><span class="ptxt">([^<]+)<\/span><\/span><\/div>/.exec(renderWith(config)).slice(1);
  assert.deepEqual(pill({}), ["Secured", "Secured"]);
  assert.deepEqual(pill({ security: "nopass" }), ["Open", "Open"]);
  assert.deepEqual(pill({ security: "WEP" }), ["Weak", "Weak"]);
  assert.deepEqual(pill({ security: "WEP", language: "fr" }), ["Faible", "Faible"]);
  assert.deepEqual(pill({ illustration: false }), ["Secured", "Secured"]);
  // No value from the entity: the error header says Unavailable, in red
  assert.match(renderWith({ ssid: "", ssid_entity: "sensor.none" }), /<span class="chip" title="Unavailable" aria-label="Unavailable">/);
  const html = renderWith({});
  assert.match(cssRule(html, ".st-err .chip"), /--c: var\(--error-color, #db4437\)/);
  assert.match(cssRule(html, ".st-warn .chip"), /--c: var\(--warning-color, #ffa600\)/);
  // On the banner: the banner's status colour, frosted on the sky (day) and the night wall
  assert.match(cssRule(html, ".banner .chip"), /--c: var\(--st\); background: color-mix\(in srgb, var\(--c\) 18%, rgba\(255,255,255,\.78\)\)/);
  assert.match(cssRule(html, ".banner.night .chip"), /color-mix\(in srgb, var\(--c\) 35%, #ffffff\)/);
  // Its place is measured (wifiPlacePill): data-wrap puts it on its own line under the subtitle, data-dot keeps its
  // dot alone; no width tier moves it; the dot alone at 200 px or less
  assert.match(cssRule(html, ".chip"), /flex: none; max-width: 100%/);
  assert.match(cssRule(html, ".trow .name"), /min-width: 0/);
  assert.doesNotMatch(html, /@container \(max-width: (260|340)px\)/);
  assert.match(cssRule(html, "[data-wrap] .trow"), /display: contents/);
  assert.match(cssRule(html, "[data-wrap] .titles .chip"), /order: 3;/);
  assert.match(cssRule(html, "[data-dot] .titles .chip .ptxt"), /position: absolute;/);
  assert.match(html, /@container \(max-width: 200px\) \{[^\n]*\.titles \.chip \.ptxt \{ position: absolute;/);
});

test("header at phone width (4 columns, ~104 px card): a smaller badge leaves 4 title characters, nothing overflows", () => {
  const html = renderWith({ language: "pl" });
  // The container is the header (as wide as the card), never the host nor ha-card: an inline-size
  // container has no intrinsic width and would collapse the card in an auto-width parent.
  assert.match(cssRule(html, ".header"), /container-type: inline-size;/);
  assert.match(cssRule(html, ".header"), /width: 100%;/);
  assert.doesNotMatch(cssRule(html, ":host"), /container/);
  assert.doesNotMatch(cssRule(html, "ha-card"), /container/);
  const m = /@container \(max-width: (\d+)px\) \{([\s\S]*?)\n\s*\}/.exec(html);
  assert.ok(m, "no @container rule for narrow headers");
  const header = 104 - 2 * 12 - 2; // card width minus ha-card padding and border
  assert.ok(Number(m[1]) >= header, `@container ${m[1]}px does not reach the ${header} px header`);
  const [badge] = px(cssRule(m[2], ".badge"), "width");
  const hrow = cssRule(m[2], ".hrow");
  const [gap] = px(hrow, "gap");
  const [ml = 0] = px(hrow, "margin-left") || [];
  assert.ok(ml <= 0 && -ml < 12, "the row may only borrow part of the 12 px card padding");
  const [font] = px(cssRule(m[2], ".name"), "font-size");
  const fourChars = font * 3; // "Gues…" measures 42 px in a 14 px Roboto/Arial title, 48 px at 16 px
  const room = header - ml - badge - gap;
  assert.ok(fourChars < room, `badge ${badge} + gap ${gap} leaves ${room} px for "Gues…"`);
  // Declared after the rules it overrides, otherwise the base rules win on source order.
  for (const sel of [".hrow {", ".badge {", ".name {"]) assert.ok(html.indexOf(sel) < m.index, `${sel} is declared after @container`);
  // At normal widths the badge keeps the 40 px of the other ha-* cards.
  assert.deepEqual(px(cssRule(html, ".badge"), "width"), [40]);
});

test("focus is never moved with scrolling: every focus() call passes preventScroll", () => {
  const src = source;
  const calls = src.match(/\.focus\([^)]*\)/g) || [];
  for (const c of calls) assert.match(c, /preventScroll: true/, c);
});

// ── Mini card ─────────────────────────────────────────────────────────────────

// Mini card with a stub shadow root whose elements survive re-renders (looked up again by id).
function stubMini(config) {
  const els = {};
  const attrs = {};
  const card = new WifiQrMiniCard();
  card.setAttribute = (k, v) => (attrs[k] = v);
  card.attachShadow = () => {
    card.shadowRoot = {
      innerHTML: "",
      getElementById: (id) =>
        (els[id] ||= {
          attrs: {},
          style: {},
          open: false,
          offsetHeight: 300,
          setAttribute(k, v) {
            this.attrs[k] = v;
          },
          showModal() {
            this.open = true;
          },
          close() {
            this.open = false;
          },
          focus(opts) {
            this.focused = opts;
          },
        }),
    };
    return card.shadowRoot;
  };
  card.getBoundingClientRect = () => ({ top: 0 });
  card.setConfig({ ssid: "Home-Guests", password: "secret-pass", language: "en", ...config });
  return { card, els, attrs };
}
const click = (el, detail = 1) => el.onclick({ detail, stopPropagation() {} });

test("mini card: one compact row, QR thumbnail and detail button, never the password", () => {
  const { card, attrs } = stubMini({ title: "Guests" });
  const html = card.shadowRoot.innerHTML;
  assert.equal(attrs.mini, "");
  assert.match(html, /<ha-card class="mini">/);
  assert.match(html, /<div class="name" title="Guests">Guests<\/div>/);
  assert.match(html, /<div class="sub" title="Home-Guests">Home-Guests<\/div>/);
  assert.doesNotMatch(html.replace(/<dialog[\s\S]*<\/dialog>/, ""), /secret-pass|id="pwd"|Password/);
  // The thumbnail: the big QR code's colours, a rounded 64 px tile, a button to the full screen QR (its dialog).
  assert.match(html, /<div class="thumb" id="qr" role="button" tabindex="0" title="Enlarge QR code" aria-label="Enlarge QR code"><svg aria-hidden="true" [^>]*width="64"/);
  assert.match(html, /<dialog id="zoom" aria-label="Enlarge QR code"><svg /);
  assert.match(cssRule(html, ".thumb"), /width: 64px; height: 64px; background: var\(--wq-accent, #64B5F6\); border-radius: 8px;/);
  assert.match(html, /<button class="zoom" id="zbtn" title="Show the full card" aria-label="Show the full card"><ha-icon icon="mdi:arrow-expand">/);
  assert.match(cssRule(html, ".zoom"), /all: unset;[^}]*width: 24px; height: 24px;[^}]*border-radius: 50%;[^}]*color: var\(--secondary-text-color\);/);
  assert.doesNotMatch(cssRule(html, ".zoom"), /background/);
  // The full card's 40 px badge and 24 px glyph, not reduced in the compact view.
  assert.deepEqual(px(cssRule(html, ".badge"), "width"), [40]);
  // The MDI QR code icon, the WiFi logo in its brand badge.
  assert.match(html, /<div class="badge"><ha-icon icon="mdi:qrcode"><\/ha-icon><span class="brand"><svg class="logo"/);
  // The QR thumbnail still encodes the network.
  const svg = /<div class="thumb"[^>]*>(<svg[\s\S]*?<\/svg>)/.exec(html)[1];
  assert.equal(decodeSvg(svg), "WIFI:T:WPA;S:Home-Guests;P:secret-pass;;");
});

test("mini card: only its compact ha-card is a size container, the host keeps a width in shrink-to-fit parents", () => {
  const { card, els } = stubMini();
  let html = card.shadowRoot.innerHTML;
  assert.match(cssRule(html, "ha-card.mini"), /container-type: inline-size;/);
  assert.match(cssRule(html, ":host([mini])"), /display: block; min-width: 0;/);
  assert.match(cssRule(html, ":host([mini])::before"), /grid-template-columns: minmax\(0, 240px\); height: 0;/);
  const m = /@container \(max-width: 200px\) \{([\s\S]*?)\n\s*\}/.exec(html);
  assert.ok(m, "no narrow rule");
  assert.deepEqual(px(cssRule(m[1], ".thumb"), "width"), [48]);
  assert.match(cssRule(html, ".name"), /text-overflow: ellipsis;/);
  // Zoomed: the full card, whose ha-card is never a size container.
  click(els.zbtn);
  html = card.shadowRoot.innerHTML;
  assert.doesNotMatch(cssRule(html, "ha-card"), /container/);
  assert.doesNotMatch(html, /class="mini"/);
  // The full card alone has neither the mini styles nor a detail button.
  const full = renderWith({});
  assert.doesNotMatch(full, /:host\(\[mini\]\)|class="zoom"/);
});

test("mini card: the detail button switches to the full card and back; the thumbnail opens the full screen QR", () => {
  const { card, els } = stubMini();
  assert.deepEqual({ ...card.getGridOptions() }, { columns: 6, min_columns: 6 });
  assert.equal(card.getCardSize(), 2);
  click(els.zbtn);
  let html = card.shadowRoot.innerHTML;
  assert.match(html, /id="pwd"/);
  assert.match(html, /<button class="zoom" id="zbtn" title="Back to the compact view" aria-label="Back to the compact view"><ha-icon icon="mdi:arrow-collapse">/);
  assert.deepEqual({ ...card.getGridOptions() }, { ...WifiQrCard.prototype.getGridOptions() });
  assert.equal(card.getCardSize(), WifiQrCard.prototype.getCardSize());
  click(els.zbtn);
  html = card.shadowRoot.innerHTML;
  assert.match(html, /class="mini"/);
  assert.equal(card.getCardSize(), 2);
  // A tap on the thumbnail opens the QR code full screen directly; the card stays compact.
  els.qr.onclick();
  assert.equal(els.zoom.open, true);
  assert.match(card.shadowRoot.innerHTML, /class="mini"/);
  els.zoom.close();
  let prevented = false;
  els.qr.onkeydown({ key: "Enter", preventDefault: () => (prevented = true) });
  assert.equal(els.zoom.open, true);
  assert.ok(prevented);
});

test("mini card: the detail button keeps the keyboard focus, a mouse click does not move it", () => {
  const { els } = stubMini();
  click(els.zbtn, 1);
  assert.equal(els.zbtn.focused, undefined);
  click(els.zbtn, 0);
  assert.deepEqual({ ...els.zbtn.focused }, { preventScroll: true });
});

test("mini card: zoom: false removes the detail button", () => {
  const { card, els } = stubMini({ zoom: false });
  assert.doesNotMatch(card.shadowRoot.innerHTML, /class="zoom"/);
  // The thumbnail still opens the full screen QR.
  els.qr.onclick();
  assert.equal(els.zoom.open, true);
});

test("mini card: a tap outside the card (pointer, for iOS) brings the compact view back, not one inside it or in a dialog", () => {
  const listeners = [];
  const doc = ctx.document;
  doc.addEventListener = (type, fn, capture) => listeners.push({ type, fn, capture });
  doc.removeEventListener = (type, fn, capture) => {
    const i = listeners.findIndex((l) => l.type === type && l.fn === fn && l.capture === capture);
    if (i >= 0) listeners.splice(i, 1);
  };
  try {
    const { card, els } = stubMini();
    card.connectedCallback();
    assert.deepEqual(listeners.map((l) => `${l.type}:${l.capture}`).sort(), ["click:true", "pointercancel:true", "pointerdown:true", "pointerup:true"]);
    const on = (type) => listeners.find((l) => l.type === type).fn;
    const tap = (...path) => {
      on("pointerdown")({ composedPath: () => path });
      on("pointerup")({ composedPath: () => path });
    };
    click(els.zbtn);
    tap({ localName: "button" }, card, { localName: "body" });
    assert.equal(card._zoomed, true, "a tap inside the card");
    tap({ localName: "div" }, { localName: "ha-more-info-dialog" }, { localName: "body" });
    assert.equal(card._zoomed, true, "a tap in a dialog");
    // Pressed in the card and released outside (a drag): stays expanded.
    on("pointerdown")({ composedPath: () => [card] });
    on("pointerup")({ composedPath: () => [{ localName: "body" }] });
    assert.equal(card._zoomed, true, "a drag out of the card");
    // A mouse click outside goes through the pointer, not counted twice by the click event.
    on("click")({ composedPath: () => [{ localName: "body" }], detail: 1 });
    assert.equal(card._zoomed, true);
    tap({ localName: "div" }, { localName: "body" });
    assert.equal(card._zoomed, false);
    assert.match(card.shadowRoot.innerHTML, /class="mini"/);
    // A keyboard click outside (no click count) folds it too.
    click(els.zbtn);
    on("click")({ composedPath: () => [{ localName: "body" }], detail: 0 });
    assert.equal(card._zoomed, false);
    // Leaving the page expanded: back compact.
    click(els.zbtn);
    card.disconnectedCallback();
    assert.equal(listeners.length, 0);
    assert.equal(card._zoomed, false);
  } finally {
    delete doc.addEventListener;
    delete doc.removeEventListener;
  }
});

test("mini card: the mini attribute is set by setConfig, never by the constructor", () => {
  const src = source;
  const cls = src.slice(src.indexOf("class WifiQrMiniCard extends"), src.indexOf("// ── wifi-qr-card-editor"));
  const ctor = /constructor\(\) \{([\s\S]*?)\n {2}\}/.exec(cls)[1];
  assert.doesNotMatch(ctor, /setAttribute/);
  assert.match(/setConfig\(config\) \{([\s\S]*?)\n {2}\}/.exec(cls)[1], /setAttribute\?\.\('mini', ''\)/);
});

test("mini card: registered in the card picker with a translated name", () => {
  const entry = ctx.customCards.find((c) => c.type === "wifi-qr-mini-card");
  assert.ok(entry, "not registered");
  assert.equal(entry.name, "Wifi QR Mini Card");
  assert.equal(entry.description, ctx.WifiQrI18n.en.mini_desc);
  assert.equal(entry.preview, true);
  assert.equal(WifiQrMiniCard.getConfigElement.toString().includes("wifi-qr-mini-card-editor"), true);
  for (const lang of Object.keys(ctx.WifiQrI18n)) {
    if (lang === "en") continue;
    for (const k of ["zoom_in", "zoom_out", "ed_zoom", "mini_name", "mini_desc"])
      assert.notEqual(ctx.WifiQrI18n[lang][k], ctx.WifiQrI18n.en[k], `${lang}.${k} is not translated`);
  }
});

test("editor: the zoom toggle is only in the mini card editor, its default left out of the YAML", () => {
  const names = (ed) => {
    ed._hass = { language: "en" };
    return ed._schema().map((f) => f.name);
  };
  assert.ok(!names(new WifiQrCardEditor()).includes("zoom"));
  assert.ok(names(new WifiQrMiniCardEditor()).includes("zoom"));
  const ed = new WifiQrMiniCardEditor();
  ed._form = {};
  ed._hass = { language: "en" };
  ed._config = { type: "custom:wifi-qr-mini-card", ssid: "Box", password: "secret" };
  ed._render();
  assert.equal(ed._form.data.zoom, true);
  assert.equal(ed._form.computeLabel({ name: "zoom" }), "Detail button");
  ed.dispatchEvent = () => {};
  ed._valueChanged({ stopPropagation() {}, detail: { value: { ...ed._form.data } } });
  assert.equal("zoom" in ed._config, false);
  ed._valueChanged({ stopPropagation() {}, detail: { value: { ...ed._form.data, zoom: false } } });
  assert.equal(ed._config.zoom, false);
  // The full card's editor neither shows nor writes it.
  const full = new WifiQrCardEditor();
  full._form = {};
  full._hass = { language: "en" };
  full._config = { ssid: "Box", password: "secret" };
  full._render();
  assert.equal("zoom" in full._form.data, false);
});

// ── Hidden network ────────────────────────────────────────────────────────────

test("hidden: true adds H:true; to the payload, escaping kept, decoded as is", () => {
  const str = ctx.wifiQrString({ security: "WPA", ssid: "Box;1", password: "pa:ss", hidden: true });
  assert.equal(str, `WIFI:T:WPA;S:Box${BS};1;P:pa${BS}:ss;H:true;;`);
  assert.equal(roundTrip(str), str);
  assert.equal(ctx.wifiQrString({ security: "nopass", ssid: "Box", password: "x", hidden: true }), "WIFI:T:nopass;S:Box;P:;H:true;;");
  // Not hidden: the payload is unchanged.
  assert.equal(ctx.wifiQrString({ security: "WPA", ssid: "Box", password: "x", hidden: false }), "WIFI:T:WPA;S:Box;P:x;;");
});

test("hidden: only the boolean true marks the card's QR code hidden", () => {
  const qr = (html) => decodeSvg(/<div class="qr-wrap"[^>]*>(<svg[\s\S]*?<\/svg>)/.exec(html)[1]);
  assert.equal(qr(renderWith({ hidden: true })), "WIFI:T:WPA;S:Box;P:secret;H:true;;");
  assert.equal(qr(renderWith({ hidden: "yes" })), "WIFI:T:WPA;S:Box;P:secret;;");
  assert.equal(qr(renderWith({})), "WIFI:T:WPA;S:Box;P:secret;;");
});

// ── SSID / password from entities ─────────────────────────────────────────────

const qrOf = (html) => decodeSvg(/<div class="(?:qr-wrap|thumb)"[^>]*>(<svg[\s\S]*?<\/svg>)/.exec(html)[1]);
const hassWith = (states) => ({ language: "en", states: Object.fromEntries(Object.entries(states).map(([id, state]) => [id, { state }])) });

test("entities: ssid_entity / password_entity make the static values optional, one of each is still required", () => {
  const { card } = stubCard();
  assert.doesNotThrow(() => card.setConfig({ ssid_entity: "input_text.ssid", password_entity: "sensor.pwd" }));
  assert.doesNotThrow(() => card.setConfig({ ssid_entity: "input_text.ssid", security: "nopass" }));
  assert.throws(() => card.setConfig({ password: "x" }), /ssid or ssid_entity is required/);
  assert.throws(() => card.setConfig({ ssid: "Box" }), /password or password_entity is required/);
});

test("entities: their states override the static values, and the QR code and texts follow them live", () => {
  const { card, els } = stubCard();
  card.setConfig({ ssid: "Static", password: "static-pass", ssid_entity: "input_text.ssid", password_entity: "sensor.pwd", language: "en" });
  card.hass = hassWith({ "input_text.ssid": "Guest;5G", "sensor.pwd": "from:router" });
  let html = card.shadowRoot.innerHTML;
  assert.match(html, /<div class="val">Guest;5G<\/div>/);
  assert.equal(qrOf(html), `WIFI:T:WPA;S:Guest${BS};5G;P:from${BS}:router;;`);
  els.btn.onclick();
  assert.equal(els.pwd.textContent, "from:router");
  // The router rotates the password: the card follows, the password stays revealed.
  card.hass = hassWith({ "input_text.ssid": "Guest;5G", "sensor.pwd": "new-pass" });
  html = card.shadowRoot.innerHTML;
  assert.equal(qrOf(html), `WIFI:T:WPA;S:Guest${BS};5G;P:new-pass;;`);
  assert.equal(els.pwd.textContent, "new-pass");
  // The password never reaches the HTML, only textContent.
  assert.doesNotMatch(html, /new-pass/);
  // Unavailable or unknown: back to the static values.
  card.hass = hassWith({ "input_text.ssid": "unavailable", "sensor.pwd": "unknown" });
  assert.equal(qrOf(card.shadowRoot.innerHTML), "WIFI:T:WPA;S:Static;P:static-pass;;");
});

test("entities: a hass update that changes neither the states nor the language does not re-render", () => {
  const { card } = stubCard();
  card.setConfig({ ssid_entity: "input_text.ssid", password: "secret", language: "en" });
  card.hass = hassWith({ "input_text.ssid": "Box", "sensor.other": "1" });
  card.shadowRoot.innerHTML = "untouched";
  card.hass = hassWith({ "input_text.ssid": "Box", "sensor.other": "2" });
  assert.equal(card.shadowRoot.innerHTML, "untouched");
  card.hass = hassWith({ "input_text.ssid": "Box2", "sensor.other": "2" });
  assert.equal(qrOf(card.shadowRoot.innerHTML), "WIFI:T:WPA;S:Box2;P:secret;;");
});

test("entities: without a value nor a static fallback, the card names the entity instead of a QR code", () => {
  const { card } = stubCard();
  card.setConfig({ ssid_entity: "input_text.ssid", password_entity: "input_text.pwd", hidden: true, language: "fr" });
  assert.match(card.shadowRoot.innerHTML, /Aucune valeur pour input_text\.ssid/);
  // No QR code; the banner shows its error status (no waves, red icon).
  assert.doesNotMatch(card.shadowRoot.innerHTML, /crispEdges|class="wq-waves"/);
  assert.match(card.shadowRoot.innerHTML, /<div class="banner st-err">/);
  card.hass = hassWith({ "input_text.ssid": "Box", "input_text.pwd": "" });
  assert.match(card.shadowRoot.innerHTML, /Aucune valeur pour input_text\.pwd/);
  card.hass = hassWith({ "input_text.ssid": "Box", "input_text.pwd": "secret" });
  assert.equal(qrOf(card.shadowRoot.innerHTML), "WIFI:T:WPA;S:Box;P:secret;H:true;;");
});

test("entities: the mini card shows the entity's SSID and encodes it in its thumbnail", () => {
  const { card } = stubMini({ ssid_entity: "sensor.guest_ssid", hidden: true });
  card.hass = hassWith({ "sensor.guest_ssid": "Router-Guests" });
  const html = card.shadowRoot.innerHTML;
  assert.match(html, /<div class="sub" title="Router-Guests">Router-Guests<\/div>/);
  assert.equal(qrOf(html), "WIFI:T:WPA;S:Router-Guests;P:secret-pass;H:true;;");
});

test("editor: entity pickers and the hidden toggle, the SSID no longer required with an entity, defaults left out", () => {
  for (const Editor of [WifiQrCardEditor, WifiQrMiniCardEditor]) {
    const ed = new Editor();
    ed._form = {};
    ed._hass = { language: "en" };
    ed._config = { type: "custom:wifi-qr-card", ssid: "Box", password: "secret" };
    ed._render();
    const schema = ed._form.schema;
    const field = (n) => schema.find((f) => f.name === n);
    assert.equal(field("ssid").required, true);
    for (const n of ["ssid_entity", "password_entity"]) {
      assert.deepEqual([...field(n).selector.entity.filter[0].domain], ["input_text", "text", "sensor"]);
      assert.equal(ed._form.computeHelper({ name: n }), ctx.WifiQrI18n.en.ed_entity_helper);
    }
    assert.ok(field("hidden").selector.boolean);
    assert.equal(ed._form.computeLabel({ name: "ssid_entity" }), "Network name entity");
    assert.equal(ed._form.computeLabel({ name: "password_entity" }), "Password entity");
    assert.equal(ed._form.computeLabel({ name: "hidden" }), "Hidden network (SSID not broadcast)");
    assert.equal(ed._form.data.hidden, false);
    ed.dispatchEvent = () => {};
    ed._valueChanged({ stopPropagation() {}, detail: { value: { ...ed._form.data } } });
    assert.equal("hidden" in ed._config, false);
    ed._valueChanged({ stopPropagation() {}, detail: { value: { ...ed._form.data, hidden: true, ssid: "", ssid_entity: "input_text.ssid" } } });
    assert.equal(ed._config.hidden, true);
    assert.equal(ed._config.ssid_entity, "input_text.ssid");
    assert.equal("ssid" in ed._config, false);
    ed._render();
    assert.equal(ed._form.schema.find((f) => f.name === "ssid").required, false);
  }
});

test("a revealed password is masked again after 30 s; hiding it by hand cancels the timer", () => {
  const { card, els } = stubCard();
  card.setConfig({ ssid: "Box", password: "secret" });
  card.hass = { language: "en" };
  timers.length = 0;
  els.btn.onclick();
  assert.equal(els.pwd.textContent, "secret");
  assert.equal(timers.length, 1);
  assert.equal(timers[0].ms, 30000);
  timers[0].fn();
  assert.equal(card._pwdShown, false);
  assert.equal(els.pwd.textContent, "••••••••••••••••");
  assert.equal(els.btn.attrs["aria-pressed"], "false");
  els.btn.onclick();
  els.btn.onclick();
  assert.equal(timers[1].cleared, true);
  assert.equal(els.btn.attrs["aria-pressed"], "false");
});

test("the full screen QR closes when the card leaves the page", () => {
  const { card, els } = stubCard();
  card.setConfig({ ssid: "Box", password: "secret" });
  card.hass = { language: "en" };
  els.qr.onclick();
  assert.equal(els.zoom.open, true);
  card.disconnectedCallback();
  assert.equal(els.zoom.open, false);
});

test("a revealed password is masked again when the card leaves the page", () => {
  const { card, els } = stubCard();
  card.setConfig({ ssid: "Box", password: "secret" });
  card.hass = { language: "en" };
  timers.length = 0;
  els.btn.onclick();
  card.disconnectedCallback();
  assert.equal(card._pwdShown, false);
  assert.equal(timers[0].cleared, true);
  assert.equal(els.pwd.textContent, "••••••••••••••••");
});

test("mini card: folding back to the compact view masks the revealed password", () => {
  const { card, els } = stubMini();
  click(els.zbtn);
  els.btn.onclick();
  assert.equal(els.pwd.textContent, "secret-pass");
  click(els.zbtn);
  assert.equal(card._pwdShown, false);
  assert.equal(els.pwd.textContent, "••••••••••••••••");
  // Detail view again: the password is masked.
  click(els.zbtn);
  assert.equal(els.btn.attrs["aria-pressed"], "false");
  assert.equal(els.pwd.textContent, "••••••••••••••••");
});

test("the QR SVG is built once per payload and size, not on every re-render", () => {
  const { card, els } = stubCard();
  let builds = 0;
  card._buildQrSvg = function (text, size) {
    builds++;
    return WifiQrCard.prototype._buildQrSvg.call(this, text, size);
  };
  card.setConfig({ ssid: "Box", password: "secret" });
  card.hass = { language: "en" };
  els.btn.onclick();
  card.hass = { language: "fr" };
  assert.equal(builds, 1);
  card.setConfig({ ssid: "Box", password: "other" });
  assert.equal(builds, 2);
  card.setConfig({ ssid: "Box", password: "other", qr_size: 200 });
  assert.equal(builds, 3);
});

test("the QR code's accessible name is translated", () => {
  const { card } = stubCard();
  card.setConfig({ ssid: "Box", password: "secret", language: "fr" });
  assert.match(card.shadowRoot.innerHTML, /<dialog id="zoom" aria-label="Agrandir le QR code"><svg [^>]*role="img" aria-label="QR code Wifi">/);
  assert.doesNotMatch(card.shadowRoot.innerHTML, /aria-label="QR code"/);
});

test("the full card is listed in the card picker in the page language, like the mini card", () => {
  const entry = ctx.customCards.find((c) => c.type === "wifi-qr-card");
  assert.equal(entry.name, "Wifi QR Card");
  assert.equal(entry.description, "WiFi QR code — no CDN");
  const fr = loadCard("fr").ctx.customCards;
  assert.equal(fr.find((c) => c.type === "wifi-qr-card").name, "Carte QR Wifi");
  assert.equal(fr.find((c) => c.type === "wifi-qr-card").description, "QR code Wifi — sans CDN");
  assert.equal(fr.find((c) => c.type === "wifi-qr-mini-card").name, "Mini-carte QR Wifi");
  for (const lang of LANGS)
    for (const k of ["card_name", "card_desc", "copy_password", "copied", "copy_failed"])
      assert.notEqual(ctx.WifiQrI18n[lang][k], ctx.WifiQrI18n.en[k], `${lang}.${k} is not translated`);
});

test("copy button next to the eye: copies the password, shows and announces the result, then resets", async () => {
  const { card, els } = stubCard();
  card.setConfig({ ssid: "Box", password: "pa;ss", language: "fr" });
  const html = card.shadowRoot.innerHTML;
  assert.match(
    html,
    /<button id="btn"[^>]*>.*<\/button>\s*<button id="cbtn" title="Copier le mot de passe" aria-label="Copier le mot de passe"><ha-icon icon="mdi:content-copy" id="cico">/,
  );
  assert.match(html, /<span class="sr" id="live" aria-live="polite"><\/span>/);
  assert.match(html, /\.sr \{[^}]*position: absolute;[^}]*clip: rect\(0 0 0 0\)/);
  let written;
  ctx.navigator = {
    clipboard: {
      writeText: (t) => {
        written = t;
        return Promise.resolve();
      },
    },
  };
  ctx.isSecureContext = true;
  const prevCreate = ctx.document.createElement;
  try {
    timers.length = 0;
    els.cbtn.onclick();
    await Promise.resolve();
    await Promise.resolve();
    assert.equal(written, "pa;ss");
    assert.equal(els.cico.attrs.icon, "mdi:check");
    assert.equal(els.live.textContent, "Mot de passe copié");
    assert.equal(timers.at(-1).ms, 1500);
    timers.at(-1).fn();
    assert.equal(els.cico.attrs.icon, "mdi:content-copy");
    assert.equal(els.live.textContent, "");
    // No clipboard API (insecure context): the legacy fallback, here refused by the browser.
    ctx.navigator = {};
    let ta;
    ctx.document.body = { appendChild: (el) => (ta = el) };
    ctx.document.createElement = () => ({ style: {}, select() {}, remove() {} });
    ctx.document.execCommand = () => false;
    els.cbtn.onclick();
    assert.equal(ta.value, "pa;ss");
    assert.equal(els.cico.attrs.icon, "mdi:alert");
    assert.equal(els.live.textContent, "Impossible de copier le mot de passe");
    ctx.document.execCommand = () => true;
    els.cbtn.onclick();
    assert.equal(els.cico.attrs.icon, "mdi:check");
    // Leaving the page puts the copy icon back and clears the announcement.
    card.disconnectedCallback();
    assert.equal(els.cico.attrs.icon, "mdi:content-copy");
    assert.equal(els.live.textContent, "");
  } finally {
    delete ctx.navigator;
    delete ctx.isSecureContext;
    delete ctx.document.body;
    delete ctx.document.execCommand;
    ctx.document.createElement = prevCreate;
  }
});

test("open network: no copy button", () => {
  assert.doesNotMatch(renderWith({ security: "nopass", password: "" }), /id="cbtn"/);
});

test("show_credentials: false keeps the QR code alone, without the network, the password or its buttons", () => {
  const html = renderWith({ show_credentials: false });
  assert.match(html, /class="qr-wrap" id="qr"/);
  assert.doesNotMatch(html, /class="info-block"|id="pwd"|id="btn"|id="cbtn"/);
  assert.match(html, /<div class="hint">/, "the hint stays");
  assert.match(renderWith({}), /class="info-block"[\s\S]*id="cbtn"/, "shown by default");
  // The mini card's banner copy button follows it too
  assert.doesNotMatch(stubMini({ show_credentials: false }).card.shadowRoot.innerHTML, /id="cbtn"/);
});

test("show_hint: false drops the hint line only", () => {
  const html = renderWith({ show_hint: false });
  assert.doesNotMatch(html, /<div class="hint">/);
  assert.match(html, /class="info-block"/);
  assert.match(renderWith({}), /<div class="hint">/);
});

test("color: accent colour for the QR code, header badge and status pill; light default kept otherwise", () => {
  // Default: no accent variable is declared, so the stylesheet keeps its fixed light blue untouched.
  const def = renderWith({});
  assert.doesNotMatch(def, /:host \{[^}]*--wq-accent:/);
  assert.match(def, /<rect [^>]*fill="#64B5F6"\/>/);
  assert.match(cssRule(def, ".qr-wrap"), /background: var\(--wq-accent, #64B5F6\)/);
  assert.match(cssRule(def, ".badge"), /--c: var\(--wq-accent, #64B5F6\)/);
  // Custom colour: declared on the host, applied to the QR SVG background and the tile.
  const html = renderWith({ color: "#2ecc71" });
  assert.match(html, /:host \{[^}]*--wq-accent: #2ecc71; --wq-accent-night: color-mix\(in srgb, #2ecc71 60%, #fff\);/);
  assert.match(html, /<rect [^>]*fill="#2ecc71"\/>/);
  assert.match(html, /<path fill="#000" d="/, "the modules stay black");
  assert.match(cssRule(html, ".qr-wrap"), /background: var\(--wq-accent, #64B5F6\)/);
  assert.match(cssRule(html, "dialog"), /background: var\(--wq-accent, #64B5F6\)/);
  // The banner's secured waves and the brand logo follow the accent; status colours still win.
  assert.match(html, /--st: var\(--wq-accent, #2f80ed\);/);
  assert.match(html, /\.banner\.night \{[^}]*--st: var\(--wq-accent-night, #8fbaff\);/);
  assert.match(html, /\.banner\.st-warn \{ --st: #d48806; \}/);
  assert.match(html, /\.brand \{[^}]*color: var\(--wq-accent, #1e88e5\);/);
  // A named or functional CSS colour is accepted; everything that could break the style block is refused.
  assert.match(renderWith({ color: "teal" }), /--wq-accent: teal;/);
  assert.match(renderWith({ color: "rgb(46, 204, 113)" }), /--wq-accent: rgb\(46, 204, 113\);/);
  for (const bad of ["#fff; } body { display: none", "red\n--x: 1", "</style>", 42, "not a colour"]) {
    assert.throws(() => renderWith({ color: bad }), /color must be a CSS colour/, String(bad));
  }
  // The mini card carries the same accent on its thumbnail, dialog and badge.
  const mini = stubMini({ color: "#2ecc71" }).card.shadowRoot.innerHTML;
  assert.match(mini, /:host \{ height: 100%; --wq-accent: #2ecc71;/);
  assert.match(mini, /<rect [^>]*fill="#2ecc71"\/>/);
  assert.match(cssRule(mini, ".thumb"), /background: var\(--wq-accent, #64B5F6\)/);
  assert.match(cssRule(mini, "dialog"), /background: var\(--wq-accent, #64B5F6\)/);
});

test("color: changing it rebuilds the QR SVG; a re-render with the same colour reuses it", () => {
  const { card, els } = stubCard();
  let builds = 0;
  card._buildQrSvg = function (text, size, color) {
    builds++;
    return WifiQrCard.prototype._buildQrSvg.call(this, text, size, color);
  };
  card.setConfig({ ssid: "Box", password: "secret", color: "#2ecc71" });
  card.hass = { language: "en" };
  assert.equal(builds, 1);
  els.btn.onclick();
  card.hass = { language: "fr" };
  assert.equal(builds, 1, "same colour: QR reused");
  card.setConfig({ ssid: "Box", password: "secret", color: "#f4d35e" });
  assert.equal(builds, 2, "new colour: QR rebuilt");
  card.setConfig({ ssid: "Box", password: "secret" });
  assert.equal(builds, 3, "back to the default blue: QR rebuilt");
});

test("editor: both cards expose the color field", () => {
  for (const Ed of [WifiQrCardEditor, WifiQrMiniCardEditor]) {
    const ed = new Ed();
    ed._form = {};
    ed._hass = { language: "en" };
    ed._config = { type: "custom:wifi-qr-card", ssid: "Box", password: "secret" };
    ed._render();
    assert.ok(ed._form.schema.some((f) => f.name === "color"), Ed.name);
    assert.equal(ed._form.computeLabel({ name: "color" }), "Accent colour");
    assert.match(ed._form.computeHelper({ name: "color" }), /#64B5F6/);
  }
});

// ── Illustrated header ────────────────────────────────────────────────────────

test("banner: 90 px, parquet strip, router scene, QR code icon with the WiFi logo badge", () => {
  const html = renderWith({ title: "Guests" });
  assert.match(html, /<div class="banner st-ok"><svg class="scene" viewBox="200 0 230 80"/);
  assert.match(html, /<div class="ground"><\/div>/);
  assert.deepEqual(px(cssRule(html, ".banner"), "height"), [90]);
  assert.deepEqual(px(cssRule(html, ".banner .ground"), "height"), [10]);
  assert.match(html, /<div class="badge"><ha-icon icon="mdi:qrcode"><\/ha-icon><span class="brand"><svg class="logo"/);
  assert.match(html, /class="wq-waves"/);
  assert.match(html, /prefers-reduced-motion: reduce/);
  // logo: false removes the badge, never the QR code icon.
  const bare = renderWith({ logo: false });
  assert.match(bare, /<div class="badge"><ha-icon icon="mdi:qrcode"><\/ha-icon><\/div>/);
  assert.doesNotMatch(bare, /class="brand"/);
});

test("banner: the status follows the security, the icon takes the status colour", () => {
  assert.match(renderWith({ security: "nopass" }), /<div class="banner st-warn">/);
  assert.match(renderWith({ security: "WEP" }), /<div class="banner st-warn">/);
  assert.match(renderWith({ security: "SAE" }), /<div class="banner st-ok">/);
  const html = renderWith({});
  assert.match(cssRule(html, ".banner .badge"), /color: var\(--st\);/);
  assert.match(html, /\.banner\.st-warn \{ --st: #d48806; \}/);
  assert.match(html, /\.banner\.st-err \{ --st: #d93025; \}/);
});

test("banner: night from illustration_theme, else the dark mode alone; illustration: false keeps the classic header", () => {
  assert.match(renderWith({ illustration_theme: "night" }), /<div class="banner st-ok night">/);
  assert.match(renderWith({ illustration_theme: "day" }), /<div class="banner st-ok">/);
  const { card } = stubCard();
  card.setConfig({ ssid: "Box", password: "secret" });
  card.hass = { language: "en", states: { "sun.sun": { state: "below_horizon" } }, themes: { darkMode: false } };
  assert.doesNotMatch(card.shadowRoot.innerHTML, /banner st-ok night/, "light theme after sunset: day");
  card.hass = { language: "en", states: { "sun.sun": { state: "below_horizon" } }, themes: { darkMode: true } };
  assert.match(card.shadowRoot.innerHTML, /banner st-ok night/, "dark theme after sunset: night");
  card.hass = { language: "en", states: { "sun.sun": { state: "above_horizon" } }, themes: { darkMode: true } };
  assert.match(card.shadowRoot.innerHTML, /banner st-ok night/, "dark theme while the sun is up: night");
  card.hass = { language: "en", states: { "sun.sun": { state: "above_horizon" } }, themes: { darkMode: false } };
  assert.doesNotMatch(card.shadowRoot.innerHTML, /banner st-ok night/, "light theme while the sun is up: day");
  card.hass = { language: "en", states: {}, themes: { darkMode: true } };
  assert.match(card.shadowRoot.innerHTML, /banner st-ok night/);
  const up = (dark) => ({ language: "en", states: { "sun.sun": { state: "above_horizon" } }, themes: { darkMode: dark } });
  card.setConfig({ ssid: "Box", password: "secret", illustration_theme: "day" });
  card.hass = up(true);
  assert.doesNotMatch(card.shadowRoot.innerHTML, /banner st-ok night/, "forced day wins over the dark theme");
  card.setConfig({ ssid: "Box", password: "secret", illustration_theme: "night" });
  card.hass = up(false);
  assert.match(card.shadowRoot.innerHTML, /banner st-ok night/, "forced night wins over the light theme");
  const classic = renderWith({ illustration: false, security: "nopass" });
  assert.doesNotMatch(classic, /class="banner|class="scene/);
  assert.match(classic, /<div class="header st-warn"><div class="hrow">/);
  assert.throws(() => renderWith({ illustration_theme: "dusk" }), /illustration_theme must be/);
});

test("mini card banner: the QR thumbnail on the wall beside the router, the classic row with illustration: false", () => {
  let html = stubMini({}).card.shadowRoot.innerHTML;
  assert.match(html, /<div class="banner st-ok"><svg class="scene mini"/);
  assert.match(html, /<div class="thumb" id="qr"/);
  assert.doesNotMatch(html, /wq-laptop/);
  html = stubMini({ illustration: false }).card.shadowRoot.innerHTML;
  assert.doesNotMatch(html, /class="banner/);
  assert.match(html, /<div class="row st-ok">/);
});

test("mini card banner: laid out like the Wero card, the QR at the left of a buttons' column with a copy button", () => {
  const html = stubMini({}).card.shadowRoot.innerHTML;
  assert.match(html, /<div class="thumb" id="qr"[\s\S]*?<\/div><div class="hact"><button class="zoom" id="zbtn"[\s\S]*?<\/button><button id="cbtn" title="Copy password"/);
  assert.match(html, /<span class="sr" id="live" aria-live="polite"><\/span>/);
  assert.match(cssRule(html, ".banner .hact"), /top: 5px; right: 5px; display: flex; flex-direction: column; gap: 4px/);
  assert.match(cssRule(html, ".banner .thumb"), /right: 36px; top: 12px; width: 56px; height: 56px/);
  assert.match(html, /\.banner \.scene\.mini \{ right: 96px; \}/);
  // No password to copy on an open network
  assert.doesNotMatch(stubMini({ security: "nopass", password: "" }).card.shadowRoot.innerHTML, /id="cbtn"/);
});

test("editor: both cards expose illustration and illustration_theme, dropped from the YAML at their defaults", () => {
  for (const Ed of [WifiQrCardEditor, WifiQrMiniCardEditor]) {
    const names = new Ed()._schema.call({ constructor: Ed, _config: {}, _lang: () => "en" }).map((f) => f.name);
    assert.ok(names.includes("illustration") && names.includes("illustration_theme"), Ed.name);
  }
  assert.equal(ctx.wifiQrT("fr", "theme_night"), "Nuit");
});

test("mini card: the expand / collapse button sits in the banner's top right corner, 24 px, frosted day and night", () => {
  const src = source;
  const style = src.slice(src.indexOf("var WIFI_MINI_STYLE"), src.indexOf("function wifiQrInDialog"));
  assert.match(style, /\.banner \.zoom \{ position: absolute; z-index: 2; top: 5px; right: 5px; margin: 0; color: #33506b; background: rgba\(255,255,255,\.55\);/);
  assert.match(style, /\.banner\.night \.zoom \{ color: #fff; background: rgba\(255,255,255,\.12\); box-shadow: inset 0 0 0 1px rgba\(255,255,255,\.2\); \}/);
  assert.match(style, /\.zoom \{ all: unset; flex: none; cursor: pointer; width: 24px; height: 24px;/);
  assert.match(style, /\.zoom ha-icon \{ color: inherit; --mdc-icon-size: 16px; \}/);
});

// A stub of the header for wifiPlacePill: widths in px (the title's whole text, the pill, the row), the text block's
// bottom and the ground strip's top, the label cut or not once on its own line.
function placed({ title, pill, row, cut = false, bottom = 60, ground = 80 }) {
  const attrs = new Set();
  const rect = (o) => ({ getBoundingClientRect: () => ({ top: 0, bottom: 0, width: 0, ...o }) });
  const text = {
    ...rect({ width: pill - 20 }),
    get scrollWidth() {
      return cut && attrs.has("data-wrap") ? 100 : 50;
    },
    clientWidth: 50,
  };
  const chip = { ...rect({ width: pill }), querySelector: () => text };
  const name = { ...rect({ width: Math.min(title, row - pill) }), textContent: "Title", scrollWidth: title, clientWidth: Math.min(title, row - pill) };
  const head = { ...rect({ top: 0 }), setAttribute: (a) => attrs.add(a), removeAttribute: (a) => attrs.delete(a) };
  const rowEl = {
    ...rect({ width: row }),
    querySelector: (s) => (s.includes("chip") ? chip : name),
    parentElement: { getBoundingClientRect: () => ({ top: 10, bottom: attrs.has("data-wrap") ? bottom : 40 }) },
  };
  ctx.getComputedStyle = () => ({ columnGap: "8px" });
  ctx.wifiPlacePill(head, rowEl, ground == null ? null : rect({ top: ground }));
  return [...attrs].sort().join(" ");
}

test("status pill place: beside the whole title, else under the subtitle, else its dot alone", () => {
  // Whole title (100) + gap (8) + whole pill (60) fit a 200 px row: on the title row
  assert.equal(placed({ title: 100, pill: 60, row: 200 }), "");
  // A pixel short: on its own line, whatever the language's label length
  assert.equal(placed({ title: 133, pill: 60, row: 200 }), "data-wrap");
  // On its own line its label is still cut: the dot alone, back on the title row
  assert.equal(placed({ title: 300, pill: 60, row: 200, cut: true }), "data-dot");
  // On its own line the text block runs over the ground strip: the dot alone
  assert.equal(placed({ title: 300, pill: 60, row: 200, bottom: 85, ground: 80 }), "data-dot");
  // The classic header (no ground strip) keeps it on its own line
  assert.equal(placed({ title: 300, pill: 60, row: 200, bottom: 85, ground: null }), "data-wrap");
});

// ── DOM patching (layout shift): a redraw keeps the nodes on the page ───────────────────────────────────────────
// A tiny DOM, enough for the patch helper: elements with attributes and children, and text nodes.
class FakeNode {
  constructor(type, name, value = null) {
    this.nodeType = type;
    this.nodeName = name.toUpperCase();
    this.localName = name.toLowerCase();
    this.nodeValue = value;
    this.childNodes = [];
    this.parentNode = null;
    this.attrs = new Map();
  }
  get attributes() {
    return [...this.attrs].map(([name, value]) => ({ name, value, namespaceURI: null }));
  }
  hasAttribute(n) {
    return this.attrs.has(n);
  }
  getAttribute(n) {
    return this.attrs.has(n) ? this.attrs.get(n) : null;
  }
  setAttribute(n, v) {
    this.attrs.set(n, String(v));
  }
  removeAttribute(n) {
    this.attrs.delete(n);
  }
  get lastChild() {
    return this.childNodes[this.childNodes.length - 1] || null;
  }
  insertBefore(n, ref) {
    if (n.parentNode) n.parentNode.removeChild(n);
    const i = ref ? this.childNodes.indexOf(ref) : this.childNodes.length;
    this.childNodes.splice(i, 0, n);
    n.parentNode = this;
    return n;
  }
  removeChild(n) {
    this.childNodes.splice(this.childNodes.indexOf(n), 1);
    n.parentNode = null;
    return n;
  }
  replaceChild(n, o) {
    this.insertBefore(n, o);
    return this.removeChild(o);
  }
  get firstChild() {
    return this.childNodes[0] || null;
  }
}
const fakeEl = (name, attrs = {}, ...kids) => {
  const e = new FakeNode(1, name);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  for (const k of kids) e.insertBefore(typeof k === "string" ? new FakeNode(3, "#text", k) : k, null);
  return e;
};

test("a redraw patches the card in place: pictures, images and texts keep their nodes", () => {
  const patch = vm.runInContext("wifiQrMorphChildren", ctx);
  const img = fakeEl("img", { src: "logo.svg", alt: "" });
  const svg = fakeEl("svg", { class: "scene" }, fakeEl("path", { d: "M0 0" }));
  const label = fakeEl("span", { class: "t" }, "3 min");
  const root = fakeEl("div", {}, fakeEl("div", { class: "banner st-ok", "data-wrap": "" }, svg, img), label, fakeEl("p", {}, "gone"));
  const next = fakeEl("div", {}, fakeEl("div", { class: "banner st-late" }, fakeEl("svg", { class: "scene" }, fakeEl("path", { d: "M0 0" })), fakeEl("img", { src: "logo.svg", alt: "" })), fakeEl("span", { class: "t" }, "2 min"));
  const banner = root.childNodes[0];
  const text = label.childNodes[0];
  patch(root, next);
  // The same nodes, updated: no picture or image is re-created (they would be laid out again)
  assert.equal(root.childNodes[0], banner);
  assert.equal(banner.childNodes[0], svg);
  assert.equal(banner.childNodes[1], img);
  assert.equal(root.childNodes[1], label);
  assert.equal(label.childNodes[0], text);
  assert.equal(text.nodeValue, "2 min");
  assert.equal(banner.getAttribute("class"), "banner st-late");
  assert.equal(banner.hasAttribute("data-wrap"), false);
  // What the new HTML no longer has is removed
  assert.equal(root.childNodes.length, 2);
});

test("a redraw replaces only the nodes whose element changed, and keeps an open dialog open", () => {
  const patch = vm.runInContext("wifiQrMorphChildren", ctx);
  const dlg = fakeEl("dialog", { id: "zoom", open: "" });
  const keep = fakeEl("div", { class: "a" });
  const root = fakeEl("div", {}, keep, fakeEl("span", {}, "x"), dlg);
  const fresh = fakeEl("button", { class: "b" });
  patch(root, fakeEl("div", {}, fakeEl("div", { class: "a" }), fresh, fakeEl("dialog", { id: "zoom" })));
  assert.deepEqual(root.childNodes.map((n) => n.localName), ["div", "button", "dialog"]);
  assert.equal(root.childNodes[0], keep);
  assert.equal(root.childNodes[1], fresh);
  assert.equal(root.childNodes[2], dlg);
  // `open` belongs to showModal() / close(), not to the HTML
  assert.equal(dlg.hasAttribute("open"), true);
});

test("a redraw keeps what a Home Assistant element drew in itself, and replaces it when its attributes change", () => {
  const patch = vm.runInContext("wifiQrMorphChildren", ctx);
  // <ha-icon> draws its own content (and may style its own node): the redraw leaves it alone
  const icon = fakeEl("ha-icon", { icon: "mdi:refresh", style: "display: inline-flex" }, fakeEl("svg"));
  const root = fakeEl("div", {}, icon);
  patch(root, fakeEl("div", {}, fakeEl("ha-icon", { icon: "mdi:refresh" })));
  assert.equal(root.childNodes[0], icon);
  assert.equal(icon.childNodes.length, 1);
  assert.equal(icon.getAttribute("style"), "display: inline-flex");
  // Another icon: a new element, which draws the new icon
  patch(root, fakeEl("div", {}, fakeEl("ha-icon", { icon: "mdi:check" })));
  assert.notEqual(root.childNodes[0], icon);
  assert.equal(root.childNodes[0].getAttribute("icon"), "mdi:check");
  // An element we fill ourselves (<ha-card>) is patched like any other
  const card = fakeEl("ha-card", { class: "mini" }, fakeEl("div", {}, "a"));
  const host = fakeEl("div", {}, card);
  patch(host, fakeEl("div", {}, fakeEl("ha-card", {}, fakeEl("div", {}, "b"))));
  assert.equal(host.childNodes[0], card);
  assert.equal(card.hasAttribute("class"), false);
  assert.equal(card.childNodes[0].childNodes[0].nodeValue, "b");
});

// Home Assistant's <ha-card> is a Lit element: it lays out its content from its first update only, a microtask after it
// is connected. Measured before, the title and the pill are 0 px wide and the pill lands on the wrong line for a frame:
// the card waits for that update (updateComplete), then measures once.
test("the status pill is measured only once <ha-card> has drawn its content", async () => {
  const card = new WifiQrCard();
  const asked = [];
  let drawn;
  const haCard = { hasUpdated: false, updateComplete: new Promise((done) => (drawn = done)) };
  const root = {
    querySelector: (sel) => (sel === "ha-card" ? haCard : (asked.push(sel), null)),
    querySelectorAll: (sel) => (asked.push(sel), []),
  };
  Object.defineProperty(card, "shadowRoot", { value: root });
  card._fitPill();
  card._fitPill();
  await null;
  assert.deepEqual(asked, [], "nothing measured before <ha-card>'s first update");
  haCard.hasUpdated = true;
  drawn(true);
  await haCard.updateComplete;
  await null;
  assert.ok(asked.length > 0, "measured once it is drawn");
  const once = asked.length;
  card._fitPill();
  assert.equal(asked.length, once * 2, "then measured right away, with no wait");
});

test("dark or transparent accents keep black QR modules visible on both cards", () => {
  for (const color of ["#000000", "#747474", "black", "transparent", "rgba(255,255,255,0.2)"]) {
    for (const html of [renderWith({ color }), stubMini({ color }).card.shadowRoot.innerHTML]) {
      assert.ok(html.includes(`--wq-accent: ${color};`));
      assert.match(html, /<rect [^>]*fill="#fff"\/><path fill="#000"/);
    }
  }
  assert.match(renderWith({ color: "#757575" }), /<rect [^>]*fill="#757575"/);
});

test("CSS colours are sampled once per cached QR and translucent samples fall back to white", () => {
  const { ctx, WifiQrCard } = loadCard();
  let samples = 0;
  let data = [46, 204, 113, 255];
  ctx.document.createElement = () => ({
    getContext: () => ({ fillRect() {}, getImageData() { samples++; return { data }; } }),
  });
  const card = new WifiQrCard();
  card._config = { color: "rgb(46, 204, 113)" };
  const svg = card._qrSvg("hello", 176);
  assert.ok(svg.includes('fill="rgb(46, 204, 113)"'));
  assert.equal(card._qrSvg("hello", 176), svg);
  assert.equal(samples, 1);
  data = [255, 255, 255, 128];
  card._config.color = "rgba(255,255,255,0.5)";
  assert.ok(card._qrSvg("hello", 176).includes('fill="#fff"'));
});

test("qr_only renders just the configured QR code", () => {
  const config = { qr_size: 220, color: "#abcdef" };
  const html = renderWith({ ...config, qr_only: true }).replace(/<style>[\s\S]*?<\/style>/, "").trim();
  assert.match(html, /^<svg [^>]*width="220"/);
  assert.equal(html, renderWith(config).match(/<dialog[^>]*>(<svg .*?<\/svg>)/s)[1]);
});
