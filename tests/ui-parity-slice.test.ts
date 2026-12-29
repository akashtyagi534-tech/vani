import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = resolve(__dirname, '..');
const read = (p: string) => readFileSync(resolve(root, p), 'utf8');

describe('v3.3.0 UI parity — clean-room Frost neumorphic skin', () => {
  const css = read('src/index.css');

  it('keeps both the new Cyber default theme and Frost palette in CSS and theme metadata', () => {
    expect(css).toContain("[data-theme='cyber'] {");
    expect(css).toContain("[data-theme='frost'] {");
    expect(css).toContain('--bg: #dbe5f5; --bg-2: #cfdcf2;');
    expect(css).toContain('--accent: #2e86f5; --accent-2: #62b6ff;');
    expect(read('src/lib/themes.ts')).toContain("export const DEFAULT_THEME: ThemeId = 'cyber'");
  });

  it('contains the reference-style Home, drawer, bottom-nav and style-strip rules', () => {
    for (const marker of [
      '.home-head {',
      '.home-brand {',
      '.bell-avatar {',
      '.home-banner {',
      '.home-greet-name {',
      '.home-energy {',
      '.home-petals i {',
      '.quick-pill {',
      '.home-send {',
      '.avatar-bubble {',
      '.style-presets {',
      '.style-preset-card {',
      "[data-theme='frost'] .bottom-nav {",
      "[data-theme='frost'] .drawer-item {",
      '.scan-stage {',
    ]) {
      expect(css, `missing CSS rule ${marker}`).toContain(marker);
    }
    // No remote or copied assets — pure CSS bokeh only.
    expect(css).not.toMatch(/url\(\s*['"]?https?:/);
  });

  it('keeps new UI components free of third-party brand names and assets', () => {
    for (const file of [
      'src/ui/HeaderAvatar.tsx',
      'src/ui/AppDrawer.tsx',
      'src/screens/settings/StylePresetSection.tsx',
      'src/index.css',
    ]) {
      if (file.endsWith('AppDrawer.tsx')) {
        // Pre-existing v3.0.0 drawer labels ("Maya Skills") are asserted by v300 tests; the new UI
        // chrome added in this slice must still avoid the reference brand.
        const added = read(file).split('\n').filter((l) => /drawer-(logo|name|group|foot)|drawer-search|by akashtyagi/.test(l)).join('\n').toLowerCase();
        expect(added).not.toContain('maya');
        expect(read(file).toLowerCase()).not.toMatch(/https?:\/\//);
        continue;
      }
      const src = read(file).toLowerCase();
      expect(src, `${file} should not mention the reference app`).not.toContain('maya');
      expect(src, `${file} should not reference remote images`).not.toMatch(/https?:\/\//);
    }
  });

  it('uses only local bundled images (no external URLs) plus Orb / Avatar3D fallback on Home', () => {
    const home = read('src/screens/Home.tsx');
    expect(home).not.toMatch(/src=['"]https?:/);
    expect(home).toContain('./vani-hero.webp');
    expect(home).toContain('./vani-avatar.webp');
    expect(home).toContain("from '../ui/Avatar3D'");
    expect(home).toContain('cyber-dock');
    expect(home).toContain('cyber-rail');
  });

  it('wires the avatar bubble into the shared TopBar and the drawer footer shows the current version', () => {
    const kit = read('src/ui/kit.tsx');
    expect(kit).toContain("from './HeaderAvatar'");
    expect(kit).toContain('<HeaderAvatar size={46} />');
    expect(read('src/ui/AppDrawer.tsx')).toContain('v3.3.0 · Independent AI');
    expect(read('package.json')).toContain('"version": "3.3.0"');
  });
});
