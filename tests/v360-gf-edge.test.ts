import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createInitialData, sanitizeHydrated } from '../src/store/state';
import { relationshipPromptBlock } from '../src/lib/relationshipMode';
import { buildSystemPrompt } from '../src/lib/ai/providers';

const root = resolve(__dirname, '..');

describe('v3.6.0 Girlfriend Mode migration, persona polish & live Edge Glow', () => {
  it('migrates legacy v3.4.0 installs stuck on friendly to romantic exactly once', () => {
    const legacy = {
      ...createInitialData(1000),
      onboardingDone: true,
      settings: { ...createInitialData(1000).settings, pitch: 1, ttsRate: 1 },
      flags: {},
      values: { 'secret.gfMode': 'friendly', 'secret.gfModePending': 'friendly' },
    };
    const migrated = sanitizeHydrated(legacy);
    expect(migrated.flags['secret.gfMigratedV36']).toBe(true);
    expect(migrated.values['secret.gfMode']).toBe('romantic');
    expect(migrated.values['secret.gfModePending']).toBe('romantic');
    expect(migrated.settings.pitch).toBe(1.14);
    expect(migrated.settings.ttsRate).toBe(0.96);

    // After migration ran once, an explicit user switch back to Friendly must stick!
    const manualFriendly = sanitizeHydrated({
      ...migrated,
      values: { ...migrated.values, 'secret.gfMode': 'friendly', 'secret.gfModePending': 'friendly' },
    });
    expect(manualFriendly.values['secret.gfMode']).toBe('friendly');
  });

  it('preserves intense mode if already selected and enforces exact persona rules', () => {
    const base = createInitialData(1000);
    const kept = sanitizeHydrated({
      ...base,
      flags: {},
      values: { 'secret.gfMode': 'intense', 'secret.gfModePending': 'intense' },
    });
    expect(kept.values['secret.gfMode']).toBe('intense');

    const prompt = buildSystemPrompt({
      userName: 'Akash',
      relationshipHint: relationshipPromptBlock('romantic'),
    });
    expect(prompt).toContain('Main toh hoon na, babu');
    expect(prompt).toContain('Yahin hoon jaanu, bolo');
    expect(prompt).toContain('Kya chal raha hai sona?');
    expect(prompt).toContain('Bolo Boss');
    expect(prompt).toContain('at most one natural follow-up question');
    expect(prompt).toContain('frustrated or blunt');
  });

  it('wires live animated Edge Glow CSS and inline Home replies', () => {
    const css = readFileSync(resolve(root, 'src/index.css'), 'utf8');
    const home = readFileSync(resolve(root, 'src/screens/Home.tsx'), 'utf8');
    expect(css).toContain('.vani-edge-glow');
    expect(home).toContain('vani-edge-glow');
    expect(home).toContain('💖 GF Mode');
    expect(home).toContain('runLiveVoiceTurn(msg)');
  });
});
