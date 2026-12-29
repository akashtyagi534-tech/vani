import { describe, expect, it } from 'vitest';
import {
  MIT_KINDS, MIT_LICENCE_BODY, MIT_WORKS, filterMitWorks, mitLicenceText,
} from '../src/screens/settings/MitLicences';

describe('MIT licences data', () => {
  it('has unique MIT entries with valid groups and sources', () => {
    expect(MIT_WORKS.length).toBeGreaterThanOrEqual(10);
    expect(new Set(MIT_WORKS.map((w) => w.id)).size).toBe(MIT_WORKS.length);
    for (const w of MIT_WORKS) {
      expect(MIT_KINDS).toContain(w.kind);
      expect(w.holder.length).toBeGreaterThan(5);
      expect(w.note.length).toBeGreaterThan(5);
      expect(w.source.startsWith('https://')).toBe(true);
    }
    for (const kind of MIT_KINDS) {
      expect(MIT_WORKS.some((w) => w.kind === kind)).toBe(true);
    }
  });

  it('builds the complete standard MIT licence text with the holder notice', () => {
    const text = mitLicenceText('Copyright (c) 2020-present Silero Team');
    expect(text.startsWith('MIT License\n\nCopyright (c) 2020-present Silero Team\n\n')).toBe(true);
    expect(text).toContain(MIT_LICENCE_BODY);
    expect(text).toContain('Permission is hereby granted, free of charge');
    expect(text).toContain('THE SOFTWARE IS PROVIDED "AS IS"');
    expect(text).toContain('LIABILITY, WHETHER IN AN ACTION OF CONTRACT');
  });

  it('filters MIT entries by name, note, group and source', () => {
    expect(filterMitWorks('')).toHaveLength(MIT_WORKS.length);
    expect(filterMitWorks('snakers4').map((w) => w.id)).toEqual(['silero']);
    expect(filterMitWorks('echo').map((w) => w.id)).toEqual(['dtln']);
    expect(filterMitWorks('mirror').every((w) => w.kind === 'Mirror & feature')).toBe(true);
    expect(filterMitWorks('zzz-nothing')).toEqual([]);
  });
});
