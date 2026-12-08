import {
  formatHslTriplet,
  parseColorToRgb,
  rgbToHsl,
} from '@openlms/theme';

function toHexByte(n: number): string {
  return Math.max(0, Math.min(255, Math.round(n)))
    .toString(16)
    .padStart(2, '0');
}

export function colorToHex(color: string): string {
  try {
    const { r, g, b } = parseColorToRgb(color);
    return `#${toHexByte(r)}${toHexByte(g)}${toHexByte(b)}`;
  } catch {
    return '#2563eb';
  }
}

export function hexToHslTriplet(hex: string): string {
  try {
    const rgb = parseColorToRgb(hex);
    return formatHslTriplet(rgbToHsl(rgb));
  } catch {
    return hex;
  }
}
