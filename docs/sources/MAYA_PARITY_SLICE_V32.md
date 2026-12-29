# Maya-parity slice 2 — v3.2.0 (clean-room, no Maya code/assets)

Second vertical slice on top of `v3.1.0`. It adds a 3×3 pattern unlock, WhatsApp group report
templates and a real Study Mode timer, plus a clean-room "Look & Voice Style" preset pack that
bundles Vani's own voice parameters, theme/orb/mood and avatar mode. No Maya DEX, `.so`, voice
files, avatar assets, brand assets or backend are used or copied; everything is fresh Vani code.

## 1. 3×3 Pattern Unlock (inside the existing App Lock)

| Piece | File |
| --- | --- |
| Pattern normalise/hash/verify + armed helpers | `src/lib/lock/appLock.ts` |
| Shared 3×3 drag pad (pointer/touch) | `src/ui/PatternPad.tsx` |
| Lock gate (pattern by default, PIN switch, biometric, shared lockout) | `src/ui/AppLockGate.tsx` |
| Settings setup/change/remove + status pills | `src/screens/settings/AppLockPage.tsx` |

Behaviour:

- 3×3 grid, nodes `0..8`, distinct nodes only, minimum 4 dots (maximum 9). Dragging uses
  `pointerdown` on a dot, `pointerover` on the dots crossed, and one `pointerup` on `window`;
  only the completed sequence is submitted.
- Pattern storage uses its own random 128-bit hex salt (`applock.patternSalt`) and a
  domain-separated 400× iterated SHA-256 (`hashPattern` prefixes `pattern:` so a PIN hash can
  never verify as a pattern). The drawn sequence itself is never persisted; hydration deletes
  any legacy `applock.pattern` value and rejects malformed salt/hash pairs.
- `isAppLockArmed` now requires the flag **and** at least one valid credential (PIN or pattern).
  Removing the PIN while a pattern exists keeps the lock armed; removing the last credential
  disarms it. The shared 5-try → 30 s lockout (`applock.failedAttempts` / `applock.lockUntil`)
  applies to both methods, and a too-short pattern never consumes an attempt.
- Gate defaults to pattern when one is set. When both PIN and pattern exist, a Pattern/PIN
  switch appears; the Android biometric button stays available as the fallback.
- Settings requires drawing the pattern twice (confirm step) before saving, with Hinglish error
  messages for too-short or mismatched draws.

## 2. WhatsApp Group Report Templates (`#/tools/reports`)

| Piece | File |
| --- | --- |
| Template model, placeholders, render, wa.me builder, sanitiser | `src/lib/reports.ts` |
| Tool screen | `src/screens/tools/ReportsTool.tsx` |

- Five built-in Hinglish templates (Daily Update, Weekly Report, Event Notice, Payment Reminder,
  Study Group Update) plus user-created templates. State lives in `reportTemplates`
  (`SAVE_REPORT_TEMPLATE`, `DELETE_REPORT_TEMPLATE`, `RESET_REPORT_TEMPLATES`), capped at 40,
  sanitised on hydration with fallback to the built-ins when missing.
- `{placeholder}` fields are extracted in order, rendered live (`renderTemplate`) and unfilled
  ones stay visible as `{key}` with a "khaali placeholders" warning. Braces are validated
  before saving (max 20 placeholders, name ≤ 60, body ≤ 2000 chars).
- **No silent sending:** "WhatsApp par bhejo" / "Share karo" first opens an explicit in-page
  confirmation panel showing the exact final text and recipient; editing any template field,
  value or phone number cancels the pending confirmation. Only "Haan, …" opens
  `https://wa.me/<digits>?text=…` (native `VaniTools.openUrl` or `window.open`) or the share
  sheet (`VaniAutomation.shareText`, browser `navigator.share`, clipboard fallback).
- Listed in the Play & Tools hub and the App Drawer.

## 3. Real Study Mode Timer (`#/settings/study`)

| Piece | File |
| --- | --- |
| Pure session/clock/log helpers | `src/lib/study.ts` |
| Custom settings page (replaces the generic demo rows) | `src/screens/settings/StudyModePage.tsx` |

- Presets 15 / 25 / 45 / 60 min plus a custom 1–180 min input (persisted as `study.sessionMin`).
- The active session is stored as JSON in `values['study.session']` so it survives navigation and
  app restarts; hydration drops corrupt sessions. Pausing freezes the remaining time and
  resuming pushes `endsAt` forward by the paused duration, so backgrounding does not lose time.
- 250 ms countdown tick, progress bar, Pause/Resume, early finish behind a confirmation, and a
  completion summary (planned, focused, pauses, paused time, start/end). Natural completion is
  recorded once.
- `safety.studyMode` is switched ON while a session runs and OFF when it ends. Completed/early
  sessions go into `studyLog` (newest first, capped at 100, clearable, totals shown).
- Optional session note: "Note save karo" writes `study-note-N.md` into `localFiles`;
  "RAG me index karo" adds the summary + note to the local RAG knowledge base.
- The Study flashcards tool now has a "Study Mode timer kholo" shortcut. This is a real timer +
  focus flag; it does not block notifications or other apps at OS level.

## 4. Clean-room "Look & Voice Style" presets (`Settings → Persona`)

| Piece | File |
| --- | --- |
| Preset definitions and apply patches | `src/lib/stylePresets.ts` |
| One-tap preset section | `src/screens/settings/StylePresetSection.tsx` |
| Reply-tone wiring | `src/lib/ai/providers.ts`, `src/screens/Chat.tsx`, `src/screens/Home.tsx` |

- Five Vani presets: Vani Classic, Warm Companion (expressive companion vibe), Calm Mentor,
  Sharp Pro, Dramatic Bestie. One tap sets system-TTS rate/pitch, voice language preference,
  theme, orb style + tint, font, mood, avatar mode (`ui.avatar3d`) and persists `style.preset`.
- The chosen preset's tone hint is appended to the chat system prompt as a "Companion style"
  line; Vani Classic adds nothing. No preset refers to another assistant/brand.
- **Clean-room limit:** Maya's actual voice models, avatar artwork, logo and UI assets are not
  copied or bundled. The "Maya-jaisa" feel comes only from Vani's own procedural orb/avatar,
  Vani's themes and the phone's installed TTS voices.

## Remaining gaps (next slices)

- Real Face Lock / intruder capture wiring (native `VaniFaceSecurityPlugin` exists; UI copy still
  demo-ish) and optional pattern/PIN recovery flow.
- Study Mode OS-level blocking (notification silencing / app blocking needs Android
  `NotificationListenerService` + accessibility work) — currently timer, focus flag and log only.
- Group Reports: template sharing/import-export via backup, and reporting analytics.
- Presence/awareness/selective attention beyond existing `aware.*` flags.
- Maya voice cloning / character voices: intentionally not reproduced (proprietary assets).
- Device QA on a physical Android 14–16 phone for the pattern drag gestures and wa.me intent.
