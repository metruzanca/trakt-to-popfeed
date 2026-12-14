import { describe, expect, test } from 'vitest';

import { createTidGenerator, encodeTid } from '../src/lib/atproto/tid';

describe('TID record keys', () => {
  test('encodes base32-sortable values at a fixed width', () => {
    expect(encodeTid(0n)).toBe('2222222222222');
    expect(encodeTid(1n)).toBe('2222222222223');
    expect(encodeTid(31n)).toBe('222222222222z');
    expect(encodeTid(32n)).toBe('2222222222232');
  });

  test('generates 13-character monotonic keys', () => {
    const next = createTidGenerator(1_700_000_000_000);
    const keys = Array.from({ length: 200 }, () => next());
    for (const key of keys) {
      expect(key).toMatch(/^[234567abcdefghijklmnopqrstuvwxyz]{13}$/);
    }
    for (let index = 1; index < keys.length; index += 1) {
      expect(keys[index]! > keys[index - 1]!).toBe(true);
    }
    expect(keys[0]!.startsWith('3')).toBe(true);
  });
});
