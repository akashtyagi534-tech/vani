# Maya-parity slice 1 — v3.1.0 (clean-room, no Maya code/assets)

This slice ports three Maya `v5.2.83` user-facing surfaces that were still missing or demo-only in Vani.
Nothing from the Maya APK (DEX, `.so`, `.tflite`, copies, brand assets or backend) is used; all logic is
fresh TypeScript/React written for Vani's own state and tools.

## 1. Real App Lock (replaces the old demo switches)

| Piece | File |
| --- | --- |
| Pure-TS SHA-256 (FIPS 180-4) | `src/lib/lock/sha256.ts` |
| PIN salt/hash, throttle, session helpers | `src/lib/lock/appLock.ts` |
| Full-screen lock gate + keypad overlay | `src/ui/AppLockGate.tsx` |
| Settings page (was generic demo UI) | `src/screens/settings/AppLockPage.tsx` |

Behaviour:

- PIN is 4–6 digits. Only `applock.pinSalt` (128-bit hex) and `applock.pinHash` (400× iterated salted SHA-256) are stored.
  `applock.pinLength` lets the keypad auto-submit once the last digit is typed.
- After 5 consecutive wrong tries: 30-second lockout, persisted in `applock.lockUntil`, keypad disabled with countdown.
- The gate wraps every screen in `App.tsx`; the current screen stays mounted under the overlay so in-progress work is not lost.
- Session unlock lives in `sessionStorage` (`vani.applock.session`). Backgrounding the app (`visibilitychange → hidden`)
  clears it when `applock.lockOnBackground` is on (default ON).
- Android biometric unlock button appears when `applock.biometric` is ON and calls the existing `VaniBiometric` plugin.
- Hydration (`sanitizeHydrated`) drops the old plaintext `applock.pin` field, validates salt/hash shapes, and disarms
  `safety.appLock` whenever no valid PIN exists.

## 2. Whiteboard (`#/tools/whiteboard`)

| Piece | File |
| --- | --- |
| Stroke model, SVG serialisation, summary | `src/lib/whiteboard/model.ts` |
| Canvas tool screen | `src/screens/tools/WhiteboardTool.tsx` |

- Logical 1000×700 board; pointer/touch strokes stored as clamped point lists (`pen` / `eraser`).
- Six colours, four stroke widths (3/6/12/22 px), eraser paints board background, undo, clear, live stroke/point counter.
- `strokesToSvg()` produces a standalone SVG (title escaped, white background, round caps/joins).
- **Save PNG** uses `canvas.toBlob` + download link where the WebView supports it; **Notes me save (SVG)** always works and
  writes `whiteboard-N.svg` into `localFiles`; **RAG me index karo** stores a text summary (`strokeSummary`) as a RAG document.
- Reachable from Play & Tools hub and the App Drawer.

## 3. Vibes (`#/vibes`)

| Piece | File |
| --- | --- |
| Presets, mood mapping, search URL, prompt | `src/lib/vibes.ts` |
| Screen | `src/screens/VibesScreen.tsx` |

- Presets: Chill (`chill`), Gym / Energy (`happy`), Party (`dramatic`), Mera favourite (`loving`).
- Selecting a vibe sets `settings.mood` and persists `values['vibes.current']` (sanitised on hydration, default `chill`).
- Curated track search suggestions (text only — no bundled or streamed copyrighted audio), Play/Pause/Next/Previous via the
  native media-key bridge (`VaniTools.mediaControl`), Spotify launch via `VaniTools.openApp`, YouTube search via `VaniTools.openUrl`.
- Copyable Vani prompt so the user can paste it in Chat for mood-aware suggestions.

## Still open from the Maya map (next slices)

- Pattern unlock (3×3 grid) alongside the PIN gate in `AppLockGate`.
- WhatsApp group report templates with `{placeholder}` fields and explicit-read-before-send flow.
- Real Face Lock / intruder photo capture wiring (native `VaniFaceSecurityPlugin` exists; settings copy still says demo).
- Awareness / selective-attention controls beyond the existing `aware.*` flags.
- Real Study Mode session timer + app blocking through `VaniAccessibilityService`.

## Verification

- `pnpm typecheck`
- `pnpm test` — includes `tests/maya-parity-slice.test.ts` (unit: SHA-256 vectors, PIN hashing, lockout, hydration, whiteboard SVG, vibes)
  and `tests/maya-parity-slice.dom.test.tsx` (DOM: settings PIN setup → lock → wrong PIN → unlock → auto-lock, armed cold boot + lockout,
  Vibes selection + persistence, whiteboard drawing → notes/RAG, drawer entries).
- `pnpm build`
