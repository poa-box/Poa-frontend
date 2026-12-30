import { describe, expect, it } from 'vitest';
import { legacyRoot } from '@/lib/ipfs/integrity';

// Kubo 0.42.0: ipfs --offline add --only-hash --cid-version=0
// --raw-leaves=false --chunker=size-262144 -Q, using byte i % 251.
function fixture(length) {
  const data = new Uint8Array(length + 2).fill(255);
  for (let i = 0; i < length; i++) data[i + 1] = i % 251;
  // A gateway may provide a view into a larger buffer.
  return data.subarray(1, length + 1);
}

describe('legacyRoot', () => {
  it.each([
    [0, 'QmbFMke1KXqnYyBBWxB74N4c5SBnJMVAiMNRcGu6x1AwQH'],
    [1, 'QmS9JArPwa55ePgDnyg6TzX24mYTS1b1vLqWNebyVotKxQ'],
    [127, 'QmTRCmJEMGgRBSq1N4uULzndNwdkrCJGQNK81W367SXC2C'],
    [128, 'QmUYu9UUYnPmvriLauRehtYRvpy9LAozxJ8Ke4yfeZpCJr'],
    [16383, 'QmUX8UtfMMys9gujWQ4uf16xfS1G98F3dmFGgaKUG3gG2g'],
    [16384, 'QmV665N59zgLGHvpDAFNzBsP6JCbgvFLMr5Ko4pvCTVaG8'],
    [262143, 'QmRfm83kqBpGJbGxJg1en9hpwq8eNnP4E2Dj8K73F4m983'],
    [262144, 'QmeqfRyS3vkku7n6krqC3DgGMex3x2sCpSeKMDmrG13QQq'],
  ])('matches Kubo for a single leaf of %i bytes', async (length, expected) => {
    await expect(legacyRoot(fixture(length))).resolves.toBe(expected);
  });

  it.each([
    [262145, 'QmUSjGawaz4ptvREcMKSMJneWCa5j8dAz2wSAAvHtW2rnB'],
    [524288, 'QmX9AxjaxS7HCFKUdcQRgNKmfEj9hhjTsE57CB5iPe8zus'],
    [524289, 'QmePkCgTbAcZgGDqVBd5SVyL7mRdv5ctvdmkCZSoercCej'],
  ])('preserves Kubo multi-block roots for %i bytes', async (length, expected) => {
    await expect(legacyRoot(fixture(length))).resolves.toBe(expected);
  });

  it.each([0, 262144, 262145])('honors cancellation before and during a %i byte import', async length => {
    const controller = new AbortController();
    const bytes = fixture(length);
    const result = legacyRoot(bytes, controller.signal);
    controller.abort();
    await expect(result).rejects.toBe(controller.signal.reason);
    await expect(legacyRoot(bytes, controller.signal)).rejects.toBe(controller.signal.reason);
  });

  it('does not truncate wider typed arrays into a valid file', async () => {
    await expect(legacyRoot(new Uint16Array([257, 258]))).rejects.toThrow();
  });
});
