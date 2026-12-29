# Ghost Creator AI (`ghost-creator-vani`) — Provenance Record

- **Source repository:** https://github.com/akashtyagi534-tech/ghost-creator-vani
- **Upstream origin:** https://github.com/HunterisLive-1/ghost-creator-vani
- **Exact commit SHA:** `4bb92f30cea295151e4bbca1a0529b89448c8f01`
- **Port date:** 2026-12-29
- **License:** MIT (`Copyright (c) 2026 HunterIsLive`) — verbatim copy in [LICENSE](file:///data/user/0/ai.antigem/files/home/projects/vani/third_party/ghost-creator-vani/LICENSE)

## Ported Into Vani Ultra

| Source (`ghost-creator-vani`) | Vani file | Notes |
| --- | --- | --- |
| `modules/tts_number_normalize.py` | `src/lib/marketing/numberNormalize.ts` | Devanagari Indian cardinal grouping (0–99, हज़ार/लाख/करोड़/दशमलव) + English cardinals & decimals. |
| `modules/tts_lang_support.py` | `src/lib/marketing/speechSanitizer.ts` | Non-verbal tag sanitizer, subtitle tag stripper, Unicode script language detector. |
| `graph/nodes/*` (Research, Script, Critic, Human Review, SEO, Error Recovery) | `src/lib/marketing/pipeline.ts` & `src/lib/core/VaniAgentManager.ts` | Adapted into lightweight TS workflows with persistent checkpoints, retry, SRT generation, content calendar, and mandatory human approval before publishing. |

## Excluded (Desktop-Only / Duplicate / Unsafe on Mobile)

- Electron shell, `run.bat`, `setup.bat`, `package-lock.json`
- Playwright browser automation (`setup_chrome_profile.py`, `setup_meta_profile.py`, `modules/uploader.py`, `modules/ai_video/*_browser.py`) — unsafe / non-Android; social publishing is approval-gated export only.
- Duplicate TTS backends (`edge_tts.py`, `elevenlabs.py`, `omnivoice_tts.py`) — Vani Marketing Studio reuses `VaniVoiceManager` exclusively.
- FFmpeg binary bootstrap (`ffmpeg_bootstrap.py`) & `GhostCreatorAPI.exe` — desktop-only.
