# UI parity — v3.3.0 (soft ice-blue neumorphic look)

Third slice on top of `v3.2.0`. It re-skins Vani's visible UI so the home screen, drawer, bottom
nav, headers and Persona presets follow the layout language shown in the user's reference clip:
light ice-blue backdrop, chunky rounded white neumorphic pills, a big wordmark, and a floating
avatar stage.

**Clean-room boundary:** everything here is Vani's own CSS/React. No reference-app code, layouts
copied as files, images, voice files, avatar assets, logo, fonts or backend are used. The avatar is
Vani's procedural `Orb` / `Avatar3D` canvas, the "petals" are pure CSS gradients, and all copy stays
Vani's. Reference-specific things (paid licence screen, hourly energy quota, proprietary voice
models, photo avatar) are intentionally **not** reproduced.

## What changed

| Area | File | Details |
| --- | --- | --- |
| Frost palette & skin | `src/index.css` | Frost tokens now `#dbe5f5 → #cfdcf2` with `#2e86f5` accent; CSS-only bokeh petals in `.app-bg`; round `.icon-btn`; pill `.btn` / `.chip` / `.input`; neumorphic `.card`; larger 800-weight `.topbar-title` (`clamp(1.2rem, 5.2vw, 1.5rem)`); 72 px neumorphic bottom nav with light-blue active tab + 58 px mic FAB; rounded drawer with pill items; light scan stage. Scoped to `[data-theme='frost']` so the 9 other themes are unchanged apart from the shared Home layout. |
| Home | `src/screens/Home.tsx` | New `.home-head` (46 px round menu, 1.54 rem `Vani` + Live pill + wake status, background-service button, bell with overlapping 52 px avatar bubble), tinted `.home-banner` (`Free mode · BYOK Live · provider` or `Free mode · API key add karo · provider`, CTA `Brain →` / `Key daalo →`), two-line greeting (`.home-greet-hi` + `.home-greet-name` at 2.1 rem, `.home-greet-status` = `Bol rahi hai…` / `Bol rahi hoon…`), `.home-energy` Mood pill, petal stage that renders `Avatar3D` when `ui.avatar3d` is on (else `Orb`), `quick-pill` Gaane/Padhai/Journal buttons, capsule composer with round `.home-send`. Removed the old three mini info cards (Mausam / date / Mood duplicate). All voice, wake, live-card, partial-transcript and navigation behaviour is untouched. |
| Avatar bubble | `src/ui/HeaderAvatar.tsx` (new) | Round button (default 48 px) with procedural `Orb` / `Avatar3D` inside, `aria-label="Vani avatar aur persona"`, navigates to `settings/persona`. |
| Top bar | `src/ui/kit.tsx` | `TopBar` gets an optional `avatar` prop (default `true`) and renders `<HeaderAvatar size={46} />` after `right`, so settings/tool pages show the avatar bubble next to the title. |
| Drawer | `src/ui/AppDrawer.tsx` | Logo tile + `Vani` / `by akashtyagi534-tech`, search field, the 10 top-level destinations unlabelled first, then `KAAM-KAAJ`, `SYSTEM` and `AUR` group headings, footer `v3.3.0 · Independent AI`. (The pre-existing `Maya Skills` drawer label is kept because `tests/v300-unified-integration.test.tsx` asserts it.) |
| Style strip | `src/screens/settings/StylePresetSection.tsx` | Five presets become a horizontally scrolling `.style-presets` strip of 158 px `.style-preset-card` persona cards: procedural orb thumbnail derived from the preset theme, name, 3-line blurb, tags, `ttsRate · pitch`, preview button. `data-preset`, `data-active`, aria-labels, `style-preset-notice` and persistence are unchanged. |
| Scanner / Yaadein | `src/screens/ReferenceScreens.tsx` | Scanner tab uses a light `.scan-stage` + `.scan-reticle` instead of the old dark panel (labels `Scanner · Vani Vision` and `Camera / Gallery` kept); Yaadein header adds the avatar bubble. |
| Version | `package.json`, `README.md`, `docs/sources/CHANGELOG.md` | Bumped to `3.3.0`; README status + "UI parity (new in `3.3.0`)" section; changelog entry. |

## Tests

- `tests/ui-parity-slice.dom.test.tsx` (7 tests): Home structure (wordmark, bell + overlapping avatar,
  banner, greeting, Mood pill, petals, 3 quick pills, no `Mausam`, composer), live/wake controls
  preserved, 3D-bust mode in stage + bubble, big-title `TopBar` with avatar on `settings/study`,
  drawer groups/items/footer, preset strip apply + preview, light scanner stage + Yaadein header.
- `tests/ui-parity-slice.test.ts` (5 tests): Frost palette tokens, required CSS rules present, no
  remote `url(...)` assets, new components free of the reference brand and remote images, footer
  version + `package.json` version wiring.

## Known gaps / not reproduced

- **Proprietary visual assets**: the reference's photo/3D-avatar imagery, animated petals, logo and
  exact font are not copied; the equivalent slots use Vani's Orb/`Avatar3D`, CSS bokeh and Space
  Grotesk.
- **Licence / energy / quota screens**: not recreated — Vani stays BYOK with no paywall or licence
  gate.
- **Other tabs**: Chat, Play hub, Tools and most Settings pages inherit the new Frost primitives
  and big-title `TopBar`, but their screen-specific structure (e.g. Vani's chat list vs the
  reference's list on the Chat tab) is not rearranged in this slice.
- **Device QA**: layout was verified with `vitest`/jsdom and a production web build; a screenshot
  pass on a physical Android phone (fonts, safe-area overlap, nav gesture bar) is still pending
  because no emulator/device is attached here.
