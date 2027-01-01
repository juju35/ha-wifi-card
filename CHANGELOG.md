# Changelog

## 1.22.0 - 2027-01-01

### Features
- **`animations: false`**: stops everything that moves in one card, its animations and its transitions, and keeps its states and its buttons. In YAML and in the visual editor, for the full card and the mini card. Nothing changes without it, and the reduced motion setting of the system still stops them everywhere.

### Performance
- The JavaScript files of the release are minified: they are about a quarter smaller, so dashboards download and read them faster. Nothing else changes.

## 1.21.1 - 2026-12-27

### Fixes
- With the classic header (`illustration: false`), a page scrolled to its end no longer moves up when the card places its status pill again (a new drawing or a new width).

## 1.21.0 - 2026-12-22

### Features
- The illustrated header moves from a bare wall to a guests' corner: a table with a laptop, a QR code on its easel and a hot cup under two lamps, the router on its shelf. The router keeps its waves and lights in the status colour; the code on the easel follows it (blue or your `color`, amber for an open network) and is empty in error.
- The picture fades in right of the text, whatever the length of the title and the width of the card.

## 1.20.0 - 2026-12-17

### Features
- Enable `qr_only` on the full Wi-Fi card to display just the QR code at the configured size and colour (#79).

## 1.19.0 - 2026-12-15

### Features
- `color` option (both cards, visual editor included): accent colour for the QR code background, the header badge and the status pill (and the banner's secured-network waves), as a CSS colour (e.g. `#2ecc71`). Keep it light so the QR code scans; defaults to `#64B5F6`.

## 1.18.2 - 2026-12-10

### Fixes
- **The cards no longer stay in English on the first opening of the app**: only English ships in the bundle, every other language is fetched when a card first needs it, and the cards are redrawn once it is in. That redraw only reached the cards attached to the page, while Home Assistant builds a view's cards before attaching them (one by one in the masonry view, and a cached view keeps them detached): a card drawn in English meanwhile kept English until the page was reloaded. Every card and visual editor configured so far is now redrawn, attached or not; the visual editor sets its labels again once the translations are in; the language picked in Home Assistant's profile is fetched at start-up even when the page does not show it yet; and a language file that fails to load is fetched again a few times, with a growing delay.

## 1.18.1 - 2026-12-10

### Fixes
- Status pill: placed again whenever the card's width changes, even by a fraction of a pixel. The width was rounded, so a card crossing a CSS breakpoint by a fraction of a pixel kept the old placement, the title cut beside the pill.
- Status pill: a title or a label cut by less than a pixel is now seen — their whole widths are measured from their text (fractional), not from the whole-pixel scroll and client widths.

## 1.18.0 - 2026-11-26

### Features
- `show_credentials` option (both cards, visual editor included): `false` keeps the QR code alone, without the network name, the password or its eye and copy buttons — for a wall or shared screen. The mini card drops its copy button too. (#68)
- `show_hint` option: `false` drops the "Scan the QR code to connect automatically" line. (#68)

## 1.17.5 - 2026-11-24

### Maintenance
- The card source is split into ES modules: `src/` (entry `src/index.js`), cut at its sections, with the translations in one file per language (`i18n/<lang>.js`). `scripts/bundle.mjs` concatenates them back, in their original order, into the same single file and per-language files as before; the tests evaluate that bundle.

## 1.17.4 - 2026-11-22

### Performance
- Card picker: the previews are back (`preview: true`), and light. Each card's preview is drawn only once it scrolls into view of Home Assistant's card picker, which otherwise builds the preview of every card at once: until then it holds Home Assistant's state (no render, no history request, no animation). On a dashboard or in the card editor the card is drawn as before.

## 1.17.3 - 2026-11-22

### Performance
- Card picker: the cards no longer ask Home Assistant for a live preview (`preview: false` in `window.customCards`). The picker drew every card at once (history requests, animations), which made the list slow to open; it now shows each card's description instead.

## 1.17.2 - 2026-11-20

### Fixes
- The status pill is placed from the card's first frame: it was measured before Home Assistant's `<ha-card>` had laid out its content (0 px wide), so for a frame it showed on the wrong line (under the title, or beside it when it belongs under it), sometimes changing the card's height, before jumping to its place. It is now fitted once the card is drawn.
- Mini card: a tap elsewhere on the page brings the compact view back on iOS too (caught on the pointer: iOS sends no click for a tap on a spot that is not clickable; a press in the card released outside does not count), and the card is back in its compact view, password masked, when it leaves the page.
- The full screen QR code closes when the card leaves the page (a view change, an edit): Home Assistant attaching the card again no longer shows it inline, outside its modal frame.
- A state update patches the card in place instead of drawing it again — the banner's picture, the logos and their animations keep their nodes, the revealed password and the full screen QR code stay as they are, and the card keeps its height: a re-created card is laid out again, which can make the dashboard jump (scroll anchoring). Updates of other entities still touch nothing.

### Maintenance
- Screenshots workflow (Debian 12 container, Chromium, ffmpeg): the README stills and animations are rendered again on each pull request and the changed ones committed back by the `juju35-screenshots[bot]` GitHub App, compared pixel by pixel.
- README: a `Supported integrations` section (helpers and router entities the SSID and password can come from).

## 1.17.1 - 2026-11-18

### Fixes
- Illustrated header: `auto` now follows the Home Assistant theme alone — a light theme keeps the day picture after sunset, a dark theme still shows the night one.

## 1.17.0 - 2026-11-18

### Features
- Mini card laid out like the Wero card's: the QR code thumbnail (56 px) at the left of a buttons' column in the banner's top right corner, the router's shelf at its left. The column gains a **copy password** button under the expand button (not for an open network); from 300 px down the buttons go back on one line with the QR under them, and at 200 px or less the copy button hides.

## 1.16.0 - 2026-11-17

### Features
- **Animated illustrated header** on both cards (90 px): the title on the wall at the left, a router on a shelf sending its WiFi waves to a laptop at the right, above a parquet strip edge to edge; the mini card frames its QR code thumbnail on the wall beside the router. The header icon is now the MDI QR code, with the WiFi logo as a small badge on it (`logo: false` removes the badge).
- The icon and the waves take the status colour: blue for a secured network, amber for an open or WEP network, red with no waves when the configured entity has no value (the error is now shown under the header).
- Night picture when `sun.sun` is below the horizon or Home Assistant's theme is dark, forced with `illustration_theme: day | night`; `illustration: false` keeps the classic header. Animations stop with `prefers-reduced-motion`. Both options are in the visual editor of both cards, in all 22 languages.
- **Status pill** on the title row of every header (full and mini card, illustrated or classic): a dot and Secured, Open, Weak (WEP) or Unavailable, in the colour of the icon, placed by measurement in every language: right after the title only when the whole title and the whole label fit there, otherwise on its own line under the subtitle; when the label would still be cut or leave the banner above its floor strip, and at 200 px or less, only its dot shows. The expanded mini card's title no longer leaves room for the picture a narrow card hides. From 300 px down the compact mini card's router shelf gives way and its QR code moves under the expand button, so that the title stays whole and the pill keeps its label. An open network's subtitle is now the network name (the pill says it is open).
- Mini card: the expand / collapse button sits in the banner's top right corner (24 px, frosted day and night); the expanded view's picture steps aside from it.
- README: animated captures (GIF) of the header, secured and open network and mini card, light and dark.
- Night picture with the dark theme even while the sun is up.

## 1.15.0 - 2026-11-12

### Features
- `show_title` and `show_subtitle` options (also in the visual editor) hide the header's title and its subtitle (the network name), separately, for a card placed under a section heading of its own (asked in juju35/ha-vehicle-card#72).

## 1.14.1 - 2026-11-09

### Fixes
- Translations: the cards are defined once the page's language file has arrived (at most 1.5 s; Home Assistant builds a card when its element gets defined), so the first render is already translated instead of English then redrawn; until a language file is in, a missing text reads the English one wherever the card has no fallback of its own.

## 1.14.0 - 2026-11-09

### Performance
- **Translations load on demand**: the bundle keeps English only (86 KB → 55 KB) and each other language is its own `wifi-card.i18n.<lang>.js` file next to it, fetched the first time a card needs it. Home Assistant loads every dashboard resource on every dashboard, so each page used to download and parse all 22 languages to use one. Until a language file has arrived (a few milliseconds), texts fall back to English, and the cards redraw once it is there.

### Maintenance
- Build: `scripts/i18n-split.mjs` splits the built bundle and rebuilds every table from the split files to check them (the build fails on any difference); `src/` keeps every language as before.
- Release: every file of `dist/` is attached. Manual installation copies the translation files too.

## 1.13.1 - 2026-11-08

### Fixes
- The full screen QR code no longer shows a focus ring around it (a dark outline drawn by the browser, on phones in particular); Escape still closes it and the focus still returns to the QR code.

## 1.13.0 - 2026-11-08

### What's new
- A copy button next to the eye button copies the password to the clipboard, shows a check mark and announces the result to screen readers, in all 22 languages of the card.
- The full card's name and description in the card picker are now in the Home Assistant language, like the mini card's.

## 1.12.1 - 2026-11-07

### Security
- A revealed password is masked again after 30 seconds, when the card leaves the page and when the mini card folds back to its compact view.

### Changes
- The QR code is only rebuilt when the network or its size changes, not on every re-render.
- The QR code's accessible name is translated in all 22 languages of the card.

## 1.12.0 - 2026-11-07

### What's new
- New `ssid_entity` and `password_entity` options: the network name and the password are read from an entity's state (an `input_text`, a `text` or a router integration's `sensor`), override `ssid` and `password`, and the QR code and texts update live when the state changes.
- When such an entity is unknown or unavailable, the card falls back to `ssid` / `password`, or names the entity instead of showing a QR code that would not connect.
- New `hidden: true` option for networks that do not broadcast their SSID: the QR code tells the phone to join it anyway (`H:true;`).
- Visual editor: entity pickers for the network name and the password, and a « Hidden network » toggle, in all 22 languages of the card.

## 1.11.2 - 2026-11-07

### Changes
- The full screen QR code opens centred on the screen again, like the Wero card's.

## 1.11.1 - 2026-11-07

### Changes
- Mini card: a tap on the QR code thumbnail opens the QR code full screen directly (like the full card's QR), instead of switching to the full card; the detail button still does.

## 1.11.0 - 2026-11-07

### What's new
- Mini card `wifi-qr-mini-card`: the network on one compact row (header icon, title, network name and a small QR code thumbnail), the password never shown. The detail button (top right) or a tap on the thumbnail switches to the full card with its big scannable QR code; the button or a click anywhere outside the card brings the compact view back. `zoom: false` removes the button. On a very narrow card (6 columns of a phone) the thumbnail shrinks to 48 px so the title keeps a few characters.
- Visual editor for the mini card, with a « Detail button » toggle; the mini card is listed in the card picker in your language, in all 22 languages of the card.

## 1.10.7 - 2026-11-04

### Documentation
- README: images and links use absolute URLs, so the screenshots, icons, badges and links display in HACS (relative paths broke there).
- README: screenshots get a display size, so cards no longer show oversized in HACS and on GitHub.

## 1.10.6 - 2026-11-04

### Changes
- Added Romanian, Danish, Swedish, Bulgarian, Russian, Ukrainian, Hungarian, Slovak, Czech, Slovenian, Latvian and Greek translations (`ro`, `da`, `sv`, `bg`, `ru`, `uk`, `hu`, `sk`, `cs`, `sl`, `lv`, `el`) for the card and its visual editor; the editor language selector offers `Română`, `Dansk`, `Svenska`, `Български`, `Русский`, `Українська`, `Magyar`, `Slovenčina`, `Čeština`, `Slovenščina`, `Latviešu` and `Ελληνικά`.

## 1.10.5 - 2026-11-01

### Fixes
- Open network: the « Open network (no password) » message now wraps between words instead of being cut in the middle of a word on narrow cards (« Open network (n / o password) »), in every language.
- The eye button that shows the password has a 30 × 30 px touch target instead of 22 × 22 px, without making the « Password » row taller.
- The hidden password (`••••••••••••••••`) stays on one line, so on narrow cards (default 6-column width of a Sections view on a phone) the « Password » row keeps the height of the « Network » row. The revealed password still wraps.
- When the title or the security subtitle is truncated on a narrow card, hovering it shows the full text; the title always keeps a few characters visible.
- Phone width at 4 columns of a Sections view (~104 px card): the header badge shrinks to 32 px and the title to 14 px, so the title shows at least 4 characters (« Gues… » instead of « Gu… ») and nothing spills past the header.

## 1.10.4 - 2026-11-01

### Changes
- Added Italian, Dutch, European Portuguese and Polish translations (`it`, `nl`, `pt`, `pl`) for the card and its visual editor; the editor language selector offers `Italiano`, `Nederlands`, `Português (Portugal)` and `Polski`. A Brazilian Portuguese Home Assistant (`pt-BR`) gets the European Portuguese texts.

## 1.10.3 - 2026-11-01

### Changes
- Serbian translations, Cyrillic (`sr`) and Latin (`sr-Latn`), for the card and its visual editor; the editor language selector offers `Српски` and `Srpski (latinica)`. Serbian translations by @cpmarexel2f (#22).

### Fixes
- Language resolution is the same for the card's `language` option, the Home Assistant language, the page language and the editor: the full locale when it is translated (`sr-Latn`), otherwise the part before the dash (`fr-FR` → `fr`, `de-CH` → `de`), otherwise English. A Home Assistant set to `sr-Latn` now gets the Latin script instead of Cyrillic.

## 1.10.2 - 2026-10-29

### Fixes
- Visual editor: a `security` written in YAML with an alias the card accepts (`wpa2`, `wpa3`, `none`, `open`, lower case…) now shows the matching option in the « Security » field instead of an empty select. The configuration is only rewritten (to `WPA`, `SAE`, `WEP` or `nopass`) once you change something in the editor.
- The « Password » row is now the same height as the « Network » row: the eye button no longer makes it taller.

### Maintenance
- Biome 2.6.3 everywhere: the pre-commit hook, `biome.json` and the Lint workflow, which now reads the version from `.pre-commit-config.yaml` (and checks `biome.json` matches) instead of hard-coding it.
- Dependabot no longer bumps `playwright`, kept on the version shared by the ha-* repos.
- Screenshots updated.

## 1.10.1 - 2026-10-29

### Fixes
- Editor: after switching `security` to `nopass` and back, the password field can be cleared or retyped again. The remembered password is now restored only once, when leaving `nopass`, instead of refilling the field every time it became empty.
- `language` forced in YAML is normalised like the Home Assistant locale: `de-AT`, `es-MX` or `FR` now resolve to `de`, `es` or `fr` instead of falling back to English.
- Card picker: the description reads `WiFi QR code — no CDN`.
- The zoomed QR code opens at the top of the card, like the other ha-* popups, instead of centred in the screen (kept fully on screen when the card is scrolled).
- A Home Assistant language change no longer closes the zoomed QR code or hides a revealed password, and a card with a forced `language` is no longer re-rendered at all.

### Maintenance
- `playwright` dev dependency range aligned with the lockfile (`^1.64.1`).
- Code comments: why the QR blue is fixed (scan contrast on every theme) and why the editor follows the Home Assistant UI language.

## 1.10.0 - 2026-10-28

### Changes
- German and Spanish translations: the card and its visual editor are now available in English, French, German and Spanish, and the editor language selector offers `Deutsch` and `Español`. The language follows Home Assistant (regional locales such as `de-AT` or `es-MX` included) or can be forced with `language: de` / `language: es`.

### Maintenance
- I18N parity test: `fr`, `de` and `es` must have exactly the keys of `en`.

## 1.9.1 - 2026-10-28

### Fixes
- Editor: switching `security` to `nopass` keeps the password in memory and restores it when switching back to WPA, SAE or WEP, instead of forcing you to retype it (the saved configuration still stores no password for open networks).
- Performance: the QR code starts at the smallest version that fits the payload instead of building and discarding up to ~34 undersized models on each render.

### Maintenance
- README: screenshot caption, English full-options example (`title: Guest WiFi`) and updated card size (~30 KB).
- CI: the release workflow runs the tests before publishing; unused ruff tooling and the redundant `screenshots/.gitkeep` removed. Nothing changes for users.

## 1.9.0 - 2026-10-26

### Fixes
- i18n: `set hass` now normalises the Home Assistant locale with `split("-")[0]`, so a regional locale (`en-GB`, `fr-BE`, `fr-CH`) resolves to its base code (`en`, `fr`) instead of silently falling back to English. The card now follows the Home Assistant language consistently across all three paths (`set hass`, editor, `document.documentElement.lang`).

## 1.8.0
### Changes
- Header: the WiFi icon sits in a 40 px round badge tinted with the card blue (24 px icon), like the header icons of the other ha-* cards, instead of a blue rounded square; `logo: false` shows the `mdi:wifi` icon in the same badge.
- Header: 8 px between the header and the QR code.

## 1.7.2

### Fixes
- A negative or zero `qr_size` (YAML only) keeps the default 176 px instead of hiding the QR code and filling the console with errors.
- Very long payloads that fit QR version 35 are encoded in version 35 instead of skipping to version 36; any encoder error other than "too long" is now shown in the card instead of being silently skipped.

### Maintenance
- The duplication check runs on Node 22 like the other CI jobs; regression tests for both fixes (18 in all). Nothing changes for users.

## 1.7.1

### Fixes
- An invalid `security` is refused right away with a configuration error, shown in the editor, even when a password is set; the card keeps its last valid configuration and no longer breaks on a later language change.
- A password written as a YAML number (`password: 12345678`) still works but logs one warning in the browser console asking to quote it, since YAML drops leading zeros.

### Maintenance
- New tests for `security` and numeric passwords (14 in all); CI installs the dependencies before building, the screenshot script renders each capture in its own page, and the duplicate-code check ignores test folders.

## 1.7.0

### Changes
- `security` is now checked: a value other than WPA, SAE, WEP or nopass shows a configuration error. Usual spellings keep working (`wpa`, `WPA2`, `wpa3`, `none`, `open`).
- `qr_size` takes effect again: without it nothing changes (176 px, now also the default shown in the editor and the README).
- All-digit passwords are accepted (`password: 0` was refused); the README advises quoting them, since YAML drops leading zeros.
- Accessibility: the show/hide password button has a label and reports its state, and screen readers no longer read the QR code twice.
- README: explains the escaping of special characters, that the password is stored in clear text in the dashboard configuration, and uses "Type: Dashboard" for HACS.

### Fixes
- A password or network name containing `;`, `:`, `,`, `"` or `\` now gives a QR code that phones read correctly (`pa;ss` used to join with `pa`).
- Emoji in the network name or password, and long network name + password pairs (about 110 characters or more), no longer produce an unreadable QR code.
- A rendering error after a language change shows inside the card instead of breaking it.

### Maintenance
- CI: actions pinned by commit SHA, read-only token permissions, Dependabot for GitHub Actions, duplicate-code annotations, and QR round-trip tests run on every push.

## 1.6.1

### Maintenance
- Tooling only, no functional change: Biome linting, pre-commit and a Lint CI (duplication checks). Card source modernized (optional chaining, template literals), identical behavior.

## 1.6.0

### Changes
- More compact layout with the same information, like the other ha-* cards: 12 px card padding, 36 px header icon, 16 px name and 12 px subtitle, 11 px pills, tighter tiles and sections.
- QR code shown at 176 px, tighter network and password blocks.

## 1.5.3

### Changes
- HACS now asks for Home Assistant 2024.8 or later, the version that brought the sections view the card supports; the README says so under **Prerequisites**.

## 1.5.2

### Maintenance
- Merged branches are deleted automatically (new `cleanup-branches` workflow). Nothing changes for users.

## 1.5.1

### Development
- The built card is no longer committed in `dist/`: CI builds it on every push, and the release workflow builds it and attaches it to the release, which is where HACS downloads it from. Nothing changes for users.

## 1.5.0

### Changes
- Header aligned with the other ha-* cards: 40px logo, title 18px with the network security as subtitle.
- Rounded corners, spacing and label sizes aligned with the other cards; the network name and password use the theme's code font.
- Card size in the Sections view (`getGridOptions`).
- The title and network name are escaped before being displayed.

### Development
- The card source moves to `src/wifi-card.js`; `npm run build` stamps the version from `package.json` into `dist/wifi-card.js`, and CI checks that `dist/` is up to date.
- `npm run screenshots` renders the README screenshots (light and dark).
- Releases are published when `version` in `package.json` has no tag yet.

## 1.4.3

### Changes
- When the card is stretched to match a taller neighbour, its content now sits at the top instead of being centered vertically.

## 1.4.2

### Fixes
- The card now fills the full height of its slot, so it lines up with its neighbours in a horizontal stack or grid; content stays centered vertically.

## 1.4.1

### Changes
- Lighter blue for the WiFi logo and the QR code background; the QR code also scans more reliably at small sizes.

## 1.4.0

### Changes
- The QR code background now uses the same blue as the WiFi logo, like the Wero card does with its yellow.

## 1.3.1

### Changes
- New WiFi logo in the card header: white waves on a blue rounded square.

## 1.3.0

### What's new
- WiFi logo in the card header, like the Wero card. Turn it off with `logo: false` or from the visual editor to get the plain `mdi:wifi` icon back.

## 1.2.0

### What's new
- Visual editor for the card: title, SSID, password, security, QR code size and language, no YAML needed. Labels in English and French.
- WPA3 (`SAE`) security available in the editor.
- Open networks (`security: nopass`): the password is no longer required and the card shows "Open network" instead.
- Card preview in the card picker.

### Maintenance
- Releases are now published automatically from this changelog when the version is bumped.

## 1.1.0

### What's new
- Click or tap the QR code to show it full screen (click again, click outside or press Escape to close), keyboard accessible with Enter or Space.
- Default `qr_size` is now 200 px, quiet zone included, like the Wero card.

## 1.0.0

First public release.

### What's new
- WiFi QR code generated in pure JavaScript, no dependencies, no CDN.
- Password hidden by default, revealable with one click.
- Language detected from Home Assistant (English / French).
- Light and dark theme compatible, installable via HACS.
