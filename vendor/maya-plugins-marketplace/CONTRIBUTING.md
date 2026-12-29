# Contributing a plugin

Thanks for adding to the Maya plugin ecosystem! Please keep it simple and safe.

## Checklist

- [ ] One `.py` file in `plugins/`, named in `snake_case` (e.g. `weather_lookup.py`).
- [ ] Defines a module-level `MAYA_PLUGIN` dict (see the [README](README.md) for the format).
- [ ] Every tool `name` matches a real function; each function **returns a short string**.
- [ ] `parameters` (when present) is valid JSON schema; omit it for no-arg tools.
- [ ] No `async`, no Maya-specific imports, no side effects on import.
- [ ] Standard library only, or clearly note any third-party dependency in your PR.
- [ ] Added an entry to `index.json` with `name`, `description`, `author`, `path`, `tools`.
- [ ] A short module docstring saying what the plugin does.

## Safety

- Plugins run inside the user's Maya with their permissions. **Do not** include anything
  destructive, obfuscated, or that exfiltrates data. PRs doing so will be rejected.
- Network calls are fine (see `plugins/dad_joke.py`) but must fail gracefully and never
  require secret keys committed to the repo.

## Test it locally

Drop your file into Maya via **PLUGINS → Add plugin file** and confirm it loads with a
green **● loaded** badge and the right tool chips, then try the tools by voice.

## License

By contributing you agree your plugin is released under this repo's [MIT license](LICENSE).
