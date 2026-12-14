const S32 = '234567abcdefghijklmnopqrstuvwxyz';

/** Encodes a 64-bit TID value (microseconds << 10 | clock id) as 13 base32-sort characters. */
export function encodeTid(value: bigint): string {
  let n = value;
  let out = '';
  for (let i = 0; i < 13; i += 1) {
    out = S32[Number(n & 31n)] + out;
    n >>= 5n;
  }
  return out;
}

/**
 * Generates monotonically increasing atproto record keys (TIDs). A dry run
 * allocates keys up front so every planned record has its final AT URI before
 * anything is written.
 */
export function createTidGenerator(startMs = Date.now()): () => string {
  let lastMicros = BigInt(Math.floor(startMs)) * 1000n;
  const clockId = Math.floor(Math.random() * 1024);
  return () => {
    const nowMicros = BigInt(Date.now()) * 1000n;
    lastMicros = nowMicros > lastMicros ? nowMicros : lastMicros + 1n;
    return encodeTid((lastMicros << 10n) | BigInt(clockId));
  };
}
