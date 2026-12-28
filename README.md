# Vani — Voice AI Assistant

Clean-room Android app (`com.akashtyagi.vani`) built with **React 19 + TypeScript + Vite + Tailwind CSS v4 + Capacitor 9**.
Vani is voice-first, works in Hinglish, and is **BYOK** (bring your own key): you add your own Gemini, Groq or OpenRouter key in Settings → Brain. No keys are hardcoded or shipped.

> Status: **Phase 1 (UI-first) complete** — every screen, the design system, navigation, 10 themes and 8 orb styles are live with local/demo state. Real AI calls, microphone capture and tool execution arrive in Phase 2+.

## Phase 1 features

- **Splash + 5-step onboarding**: name, BYOK provider/key (skippable), permissions, reliability guides, done.
- **Home**: greeting, animated orb that reacts to `idle / listening / thinking / speaking / connecting / error`, mood picker, quick prompts, transcript peek, input dock.
- **Chat**: multiple conversations, history sheet, local demo reply engine, copy, browser TTS ("Suno"), regenerate, clear chat, suggestions. Clearly labelled demo until a key is wired.
- **Play**: Chess (vs simple bot), Snake, Ludo, Carrom + 7 tools (Terminal, Market Watch, Browser, Study, Images, Code Lab, PC Relay) as UI scaffolds with local demo content.
- **Settings — 21 pages in 4 groups** with search:
  - You: Personal, Voice, Appearance, Memory, Permissions
  - Brain: Brain / API keys (Gemini, Groq, OpenRouter with key-format hints + masking), Agents (18 switches), Connectors
  - Experience: Triggers, Accessibility, Battery, App Lock, Screen Lock, SOS, Study, Shortcuts, Decision Log
  - Data: Backup & Restore (JSON export/import, keys excluded by default), Experimental "Secret Settings" (passcode: `vani`), About
- **10 original themes**: `midnight, obsidian, abyss, ember, rosewood, nocturne, aurora, cherry, frost, daybreak` (8 dark + 2 light — `frost` and `daybreak` — all via CSS variables).
- **8 original orb styles**: Nebula Core, Quantum Rings, Prism Shard, Pulse Reactor, Particle Swarm, Neural Mesh, Solar Flare, Aurora Veil — pure canvas 2D, theme-aware, reduced-motion aware.
- **Design system** in `src/index.css`: tokens for all themes, `.card`, `.list`, `.btn`, `.input`, `.sheet`, `.bottom-nav`, `.topbar`, toggles, sliders, chips, safe-area handling.
- **State**: React context + reducer + localStorage (`vani.app.v1`), strict sanitisation on load and on backup import. Keys stay on-device in localStorage for now; Phase 2 moves them to native secure storage.

## Tech stack

| Layer | Choice |
| --- | --- |
| UI | React 19, TypeScript 7, Tailwind CSS v4, lucide-react icons |
| Fonts | Space Grotesk Variable, JetBrains Mono (bundled via Fontsource) |
| Build | Vite 8, Vitest 5 + jsdom (40 tests) |
| Shell | Capacitor 9 (`@capacitor/core`, `@capacitor/android`) |
| Android | minSdk 26, compile/targetSdk 37, AGP 9.4.1, Gradle 9.8.2, JDK 21 |

## Layout

```
src/
  App.tsx, main.tsx        shell, boot splash, router, bottom nav
  index.css                design system + 10 theme token blocks
  lib/                     themes.ts, orbs.ts, moods.ts, backup.ts
  store/                   state.ts (types, defaults, reducer, sanitise), AppStore.tsx
  ui/                      Orb, Waveform, kit primitives, BottomNav
  screens/                 Splash, Onboarding, Home, Chat, Play, play/Games, tools/Tools
  screens/settings/        registry, Page shell, custom pages, GenericPage, hub
tests/                     app.test.ts (logic), app.dom.test.tsx (jsdom UI smoke)
assets/logo.svg            master mark (drives web + Android icons)
scripts/                   gen-web-icons.mjs, build-android-local.sh
android/                   Capacitor Android project (committed, minus generated files)
.github/workflows/android.yml
```

## Commands

```bash
pnpm install
pnpm dev            # local dev server
pnpm test           # 40 unit + jsdom smoke tests
pnpm build          # tsc --noEmit && vite build
pnpm build:android  # web build + cap sync + signed release APK -> artifacts/
```

`pnpm build:android` uses `$HOME/.vani-keystore/keystore.env` when present (points Gradle at the release keystore); otherwise the APK is signed with the debug key. On Termux/Android arm64 the script automatically points Gradle at the native `aapt2`.

## Android signing

The permanent release keystore lives **outside** the repo at `~/.vani-keystore/vani-release.p12` (alias `vani`, PKCS12). Never commit `*.p12`, `*.jks`, `keystore.env` or `vani-keystore.b64`.

To let GitHub Actions sign releases with the same key, create the repo and add four secrets (via `gh` or Repo → Settings → Secrets and variables → Actions):

```bash
gh secret set VANI_KEYSTORE_BASE64   < ~/.vani-keystore/vani-keystore.b64
# values from ~/.vani-keystore/keystore.env:
gh secret set VANI_KEYSTORE_PASSWORD --body "<VANI_KEYSTORE_PASSWORD>"
gh secret set VANI_KEY_PASSWORD      --body "<VANI_KEY_PASSWORD>"
gh secret set VANI_KEY_ALIAS         --body "vani"
```

If the keystore secret is missing, CI still builds and uploads an APK using the debug key (with a loud warning + summary note) — handy for forks/PRs, but those builds won't update an installed release build in place.

The workflow lives in `.github/workflows/android.yml`:
- **PRs**: tests + build + artifact.
- **Push to `main` / tag `v*`**: tests + build + signed APK + GitHub Release `v<package.json version>` with APK and `.sha256`.
- Version is single-sourced from `package.json` (`VANI_VERSION_NAME`), `versionCode = semver×10000 + GITHUB_RUN_NUMBER % 10000`.

## Clean-room

Vani is an original app. The UI code, design tokens, themes, copy, orb renderers, strings and icons are written from scratch. No code, assets, strings or branding from any other app are included. The app never includes API keys and makes no network request in Phase 1.

## Roadmap

- **Phase 1 (done):** full UI shell, design system, themes, orbs, navigation, local state, tests, Android build, CI/CD.
- **Phase 2:** real BYOK AI in Chat (Gemini, Groq, OpenRouter) through a secure in-app HTTP bridge so keys never touch untrusted code; streaming responses; provider/model picker; error & rate-limit handling; transcript memory.
- **Phase 3:** voice — native speech recognition, waveform, TTS voices, wake/trigger flows, permission prompts; optional on-device fallbacks.
- **Phase 4:** tools & skills — wire agents and tools (reminders, weather, study, code, PC relay), decision log, and real system integrations.
- **Phase 5:** polish, accessibility audit, release hardening (app lock, secure storage, Play Store listing).
