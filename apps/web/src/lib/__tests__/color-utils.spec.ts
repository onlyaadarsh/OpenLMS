import { describe, expect, it } from 'vitest';
import { colorToHex, hexToHslTriplet } from '../studio/color-utils';

describe('Customizer Studio color helpers', () => {
  it('converts HSL triplets and hex strings cleanly', () => {
    expect(colorToHex('0 0% 100%')).toBe('#ffffff');
    expect(colorToHex('0 0% 0%')).toBe('#000000');
    expect(colorToHex('#2563eb')).toBe('#2563eb');
    expect(hexToHslTriplet('#ffffff')).toBe('0 0% 100%');
    expect(hexToHslTriplet('#000000')).toBe('0 0% 0%');
  });
});
