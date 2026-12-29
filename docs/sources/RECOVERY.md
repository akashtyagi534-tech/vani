# VANI Recovery & Independence Guide

All critical Vani brain modules, skills, plugins, and RAG logic live inside **`akashtyagi534-tech/vani`** and independent mirrors owned by `akashtyagi534-tech`. Vani makes **zero runtime requests** to any `HunterisLive-1` repository.

## Restoration Points in `vani`

- Branch: `backup/pre-vani-integration-20261229`
- Tag: `v0.5.0-pre-integration` (exact state before v0.6.0 backup/integration)

To inspect or restore the pre-integration state:

```bash
git checkout v0.5.0-pre-integration
```

## Independent Mirrors Owned by `akashtyagi534-tech`

| Repository | License | Original Commit SHA |
| --- | --- | --- |
| `https://github.com/akashtyagi534-tech/maya-plugins-marketplace` | MIT | `1eba1a3343c1e14983630def1a2f70b1ba2e4b6d` |
| `https://github.com/akashtyagi534-tech/Maya-RAG` | MIT | `82014e470a2736303de11de67c57076d530c5f9e` |
| `https://github.com/akashtyagi534-tech/hunter-tts-lab` | MIT | `03c1b091b31f41f05a1235874205141cc9e9bb8c` |
| `https://github.com/akashtyagi534-tech/Turmux-setup` | MIT | `c7bb47184d992c0c25b63d330a679f5528bcf635` |
| `https://github.com/akashtyagi534-tech/vani-skills-catalog` | MIT | `fbfec2af04430afe2bbeead11ad6e6c4c13b7002` |

## Local Snapshots Inside This Repository

- `vendor/maya-plugins-marketplace/` — verbatim MIT snapshot of all 6 plugins, `LICENSE`, `index.json`, and `PROVENANCE.txt`.
- `vendor/Maya-RAG/` — verbatim MIT snapshot of core Python RAG reference (`book_rag.py`, `ingest_books.py`, `tool_declarations.py`, `LICENSE`, `PROVENANCE.txt`).
- `vendor/maya-apk-recovery/APK_ANALYSIS.md` — clean-room architectural breakdown of `maya-v5.2.83.apk` (no proprietary binaries, weights, audio, or secrets).
- `backups/skills-index.json` — LF-normalized SHA-256 index snapshot for the 22 bundled clean-room skills.
- `docs/sources/PROVENANCE.json` — complete audit of all 21 inspected upstream repositories.

## Rebuilding From Scratch Offline

```bash
pnpm install
pnpm typecheck
pnpm test
pnpm build
pnpm build:android
```

If an external repo disappears, Vani continues functioning offline using `src/lib/skills/catalog.ts`, `src/lib/plugins/`, and `src/lib/rag/`.
