import { describe, expect, it } from 'vitest';
import { hasArt } from '../src/client/flagart.tsx';
import { COUNTS, EMBLEMS, PATTERNS, PLACES, colorDistance, emblemHidden, randomFlag, sanitizeFlag, slotsOf, suggestFlags, withPattern, type Flag } from '../src/shared/flags.ts';
import { CULTURES } from '../src/shared/names.ts';
import { mulberry32 } from '../src/shared/rng.ts';

const old: Flag = { field: '#aa3333', division: 'nordic', second: '#ffffff', charge: 'star', chargeColor: '#ffffff' };

describe('flags', () => {
  it('has a drawing for every pattern and emblem', () => {
    for (const p of Object.keys(PATTERNS)) for (const e of Object.keys(EMBLEMS)) expect(hasArt(p, e), `${p} ${e}`).toBe(true);
  });
  it('keeps flags made before third colours, places and sizes', () => {
    expect(sanitizeFlag({ ...old, division: 'per-bend' }, '#000000')).toMatchObject({ ...old, division: 'per-bend', place: 'centre', size: 'medium', count: 'one' });
  });
  it('drops anything a browser should not send', () => {
    const f = sanitizeFlag({ field: 'red;}', division: 'constructor', second: null, charge: '__proto__', third: '#12', place: 'moon', size: 9, count: 'toString', extra: 'x' } as any, '#aa3333');
    expect(f).toEqual({ field: '#aa3333', division: 'plain', second: '#efe6d2', third: '#ffffff', charge: 'none', chargeColor: '#efe6d2', place: 'centre', size: 'medium', count: 'one' });
    expect(sanitizeFlag(undefined, '#aa3333').field).toBe('#aa3333');
  });
  it('lists only the colours a flag shows', () => {
    expect(slotsOf({ ...old, division: 'plain', charge: 'none' })).toEqual(['field']);
    expect(slotsOf({ ...old, division: 'three-pale' })).toEqual(['field', 'second', 'third', 'chargeColor']);
  });
  it('moves an emblem with the pattern unless the player placed it', () => {
    const f = withPattern({ ...old, division: 'plain', place: 'centre' }, 'canton');
    expect(f.place).toBe('corner');
    expect(withPattern(f, 'plain').place).toBe('centre');
    expect(withPattern({ ...f, place: 'left' }, 'plain').place).toBe('left');
  });
  it('notices an emblem that blends into what is behind it', () => {
    expect(emblemHidden({ ...old, division: 'plain' })).toBe(false);
    expect(emblemHidden({ ...old, division: 'cross' })).toBe(true); // white star on a white cross
  });
  it('suggests six different, readable flags in the nation colour for each culture', () => {
    const r = mulberry32(3);
    for (const c of CULTURES) for (const color of [c.pigment, '#ffffff', '#101010', '#8b98a3']) {
      const flags = suggestFlags(r, c.id, color);
      expect(new Set(flags.map((f) => f.division)).size).toBe(6);
      for (const f of flags) {
        expect(f.field).toBe(color);
        expect(f).toEqual(sanitizeFlag(f, '#000000'));
        expect(colorDistance(f.field, f.second)).toBeGreaterThan(0.2);
        expect(emblemHidden(f), JSON.stringify(f)).toBe(false);
      }
    }
  });
  it('shuffles to readable flags', () => {
    const r = mulberry32(8);
    for (let i = 0; i < 2000; i++) {
      const f = randomFlag(r, CULTURES[i % CULTURES.length].pigment);
      expect(f).toEqual(sanitizeFlag(f, '#000000'));
      expect(emblemHidden(f), JSON.stringify(f)).toBe(false);
    }
  });
  it('knows what is behind an emblem in every place', () => {
    for (const p of Object.values(PATTERNS)) for (const k of Object.keys(PLACES)) expect(p.under[k as 'left']).toMatch(p.third ? /^[fst]+$/ : /^[fs]+$/);
    expect(Object.keys(COUNTS)).toContain('ring');
  });
});
