// ── The room of the illustrated header: a guests' corner ─────────────────────────────────────────────────────────

const sceneR = (x, y, w, h, fill, r = 0, extra = "") => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"${r ? ` rx="${r}"` : ""} ${extra}/>`;
const sceneP = (d, fill, extra = "") => `<path d="${d}" fill="${fill}" ${extra}/>`;
const sceneL = (d, stroke, w = 1, extra = "") =>
  `<path d="${d}" stroke="${stroke}" stroke-width="${w}" fill="none" stroke-linecap="round" stroke-linejoin="round" ${extra}/>`;
const sceneO = (x, y, r, fill, extra = "") => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" ${extra}/>`;
const sceneSeq = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join("");
const scenePlant = (x, y, s, night) =>
  `<g transform="translate(${x} ${y}) scale(${s})">${sceneP("M0 -10Q-9 -16 -10 -27Q-1 -22 0 -10M0 -10Q9 -15 11 -25Q2 -21 0 -10M0 -10Q-3 -22 1 -33Q5 -22 0 -10M0 -10Q-10 -10 -14 -17Q-5 -18 0 -10M0 -10Q9 -9 14 -15Q6 -17 0 -10", night ? "#2f7a4e" : "#4aa564")}` +
  `${sceneP("M-7 -11H7L5 0H-5Z", night ? "#8a4a2c" : "#d0744a")}${sceneR(-8, -13, 16, 3.2, night ? "#9b5635" : "#e08a5e", 1)}</g>`;
const sceneGlow = (id, x, y, rx, ry, color, o) =>
  `<defs><radialGradient id="${id}"><stop offset="0" stop-color="${color}" stop-opacity="${o}"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></radialGradient></defs>` +
  `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="url(#${id})"/>`;

// The router and its waves (none in error, its LEDs red)
const sceneRouter = (status, x, y) => {
  const waves =
    status === 'err'
      ? ''
      : '<g class="wq-waves"><path class="w1" d="M-8 -24a12 12 0 0 1 16 0"/><path class="w2" d="M-14 -30a20 20 0 0 1 28 0"/><path class="w3" d="M-20 -36a28 28 0 0 1 40 0"/></g>';
  return `<g transform="translate(${x} ${y})"><path class="wq-ant" d="M-10 -8V-18M10 -8V-18"/><rect class="wq-router" x="-14" y="-8" width="28" height="8" rx="2"/><circle class="wq-led" cx="-6" cy="-4" r="1"/><circle class="wq-led l2" cx="-2" cy="-4" r="1"/>${waves}</g>`;
};
// The code on the easel, a pattern in the status colour (not a readable code: the real one is on the card)
const sceneCode = sceneSeq(5, (r) => sceneSeq(5, (c) => ((r * 5 + c * 3 + r * c) % 3 !== 1 || (r < 2 && c < 2) || (r < 2 && c > 2) || (r > 2 && c < 2) ? `<rect class="wq-code" x="${311 + c * 4}" y="${34 + r * 4}" width="3.6" height="3.6"/>` : '')));

// The right end of a 430 × 80 room (viewBox 200 0 230 80): a guests' table with a laptop, the QR code on its easel and
// a cup, under two lamps; the router on its shelf at the right, sending its waves. Status: ok (secured network: blue
// waves), warn (open or WEP network: amber waves and code), err (no value from the configured entity, or no QR code: no
// waves, a red LED, an empty easel). The mini card draws the router alone. `uid` keeps each card's gradients apart.
export function wifiQrSceneSvg(status, mini, night, uid = 0) {
  if (mini) {
    return `<svg class="scene mini" viewBox="136 12 48 68" preserveAspectRatio="xMaxYMax meet" aria-hidden="true" focusable="false"><rect class="wq-shelf" x="140" y="54" width="44" height="4"/>${sceneRouter(status, 160, 54)}</svg>`;
  }
  const k = (day, dark) => (night ? dark : day);
  const lamp = (x, i) =>
    sceneL(`M${x} 0V7`, k('#5a6674', '#8b98a8'), 1.2) + sceneGlow(`wq-lamp${i}-${uid}`, x, 20, 26, 20, '#ffd98a', night ? 0.55 : 0.35) + sceneP(`M${x - 12} 16q0 -9 12 -9t12 9Z`, k('#2f6fd0', '#3a66ad'));
  const stool = (x) => sceneL(`M${x - 8} 70h16M${x - 6} 70v10M${x + 6} 70v10`, k('#2f6fd0', '#264f8f'), 2.6);
  return `<svg class="scene" viewBox="200 0 230 80" preserveAspectRatio="xMaxYMax meet" aria-hidden="true" focusable="false">
    ${lamp(282, 1)}${lamp(346, 2)}
    ${sceneR(252, 58, 112, 4, k('#c99a68', '#7a5a40'), 1.5)}${sceneL('M308 62V78M291 79h34', k('#8a6038', '#4a3524'), 3.5)}${stool(268)}${stool(348)}
    <g class="wq-laptop" transform="translate(276 58)"><rect class="wq-lid" x="-17" y="-23" width="34" height="22" rx="1.5"/><rect class="wq-screen" x="-15" y="-21" width="30" height="18" rx="1"/><path d="M-10 -15h14M-10 -10h9" stroke="#fff" stroke-width="1.5" stroke-linecap="round" opacity=".8"/><rect class="wq-base" x="-20" y="-2" width="40" height="2.5" rx="1"/></g>
    ${sceneP('M303 58l5 -28h26l5 28Z', k('#fff', '#e3e7ed'), 'stroke="#b9c5d1" stroke-width=".9"')}<g class="wq-sheet">${status === 'err' ? '<path class="wq-none" d="M317 39.5a4 4 0 1 1 5.5 3.8q-1.5 .8 -1.5 3M321 50.5v.2"/>' : sceneCode}</g>
    ${sceneP('M346 50h9v5q0 3 -3 3h-3q-3 0 -3 -3Z', '#ff8a5c')}${sceneL('M355 51.5q3.5 0 0 4', '#ff8a5c', 1.4)}${sceneL('M350 47q-2 -3 0 -5', '#fff', 1.5, 'class="wq-steam"')}
    <rect class="wq-shelf" x="374" y="54" width="52" height="4"/>${sceneL('M382 58v5M418 58v5', k('#a99a80', '#59647a'), 2)}${sceneRouter(status, 398, 54)}${scenePlant(404, 80, 0.5, night)}</svg>`;
}

// The picture fades in right of the header's text, whatever its length and the card's width: --sf0 and --sf1 are where
// the fade starts and ends in the picture. `limit`: the share of the picture the text may cover at most.
export const fitScene = (root, text, limit) => {
  const banner = root?.querySelector?.(".banner");
  const box = banner?.querySelector?.(".scene")?.getBoundingClientRect?.();
  if (!box?.width || !banner.style?.setProperty) return;
  let end = 0;
  for (const n of banner.querySelectorAll(text)) {
    const range = document.createRange();
    range.selectNodeContents(n);
    end = Math.max(end, Math.min(n.getBoundingClientRect().right, range.getBoundingClientRect().right));
  }
  const from = Math.round(Math.min(Math.max(end - box.left - 4, 0), box.width * limit));
  banner.style.setProperty("--sf0", `${from}px`);
  banner.style.setProperty("--sf1", `${from + Math.round(box.width * 0.15)}px`);
};
