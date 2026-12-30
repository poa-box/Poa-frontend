import { describe, expect, it } from 'vitest';
import { bannerStyle, parseBackgroundColor, relativeLuminance } from '@/util/colorContrast';

describe('organization banner contrast', () => {
  it.each(['#005ccc', '#fff', '#111', '#757575', '#767676', '#777777', 'rgba(0,0,0,0.4)'])(
    'keeps body text readable on %s',
    value => {
      const banner = bannerStyle(value);
      const bg = relativeLuminance(parseBackgroundColor(banner.background));
      const fg = relativeLuminance(parseBackgroundColor(banner.color));
      expect((Math.max(bg, fg) + 0.05) / (Math.min(bg, fg) + 0.05)).toBeGreaterThanOrEqual(4.5);
    },
  );
  it('uses the default frame without a color, and a separate text surface on gradients', () => {
    expect(bannerStyle(null)).toEqual({});
    const background = 'linear-gradient(45deg, #000, white)';
    expect(bannerStyle(background)).toMatchObject({ background, '--identity-bg': '#14233f' });
  });
});
