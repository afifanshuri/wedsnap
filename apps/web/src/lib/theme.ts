import type { AlbumFontStyle, AlbumTexture } from '@wedsnap/shared';

export interface ColorSwatchOption {
  id: string;
  label: string;
  hex: string;
  autoInkHex?: string;
}

export const ALBUM_COVER_SWATCHES: readonly ColorSwatchOption[] = [
  { id: 'warm-linen', label: 'Warm Linen', hex: '#F5EFE6' },
  { id: 'champagne-blush', label: 'Champagne Blush', hex: '#F4E6E2' },
  { id: 'sage-botanical', label: 'Sage Botanical', hex: '#DDE4DC' },
  { id: 'forest-velvet', label: 'Forest Velvet', hex: '#2C3E35' },
  { id: 'terracotta-clay', label: 'Terracotta Clay', hex: '#A2523A' },
  { id: 'midnight-velvet', label: 'Midnight Velvet', hex: '#1D2432' },
];

export const ALBUM_SPINE_SWATCHES: readonly ColorSwatchOption[] = [
  { id: 'warm-sand', label: 'Warm Sand', hex: '#D6C7B2' },
  { id: 'terracotta', label: 'Terracotta', hex: '#9C563F' },
  { id: 'champagne-gold', label: 'Champagne Gold', hex: '#B88A5A' },
  { id: 'forest-sage', label: 'Forest Sage', hex: '#536454' },
  { id: 'midnight', label: 'Midnight', hex: '#181F2C' },
];

export const STRIP_BG_SWATCHES: readonly ColorSwatchOption[] = [
  { id: 'crisp-white', label: 'Crisp White', hex: '#FFFFFF', autoInkHex: '#1F2937' },
  { id: 'classic-cream', label: 'Classic Cream', hex: '#FFFDF9', autoInkHex: '#1F1C1A' },
  { id: 'charcoal-film', label: 'Charcoal Film', hex: '#1F1C1A', autoInkHex: '#FAF8F5' },
  { id: 'blush-rose', label: 'Blush Rose', hex: '#F9ECE8', autoInkHex: '#2C1E1C' },
  { id: 'sage-tint', label: 'Sage Tint', hex: '#EBF0EA', autoInkHex: '#1D271E' },
];

export const STRIP_INK_SWATCHES: readonly ColorSwatchOption[] = [
  { id: 'warm-charcoal', label: 'Charcoal', hex: '#1F2937' },
  { id: 'soft-ivory', label: 'Soft Ivory', hex: '#FAF8F5' },
  { id: 'terracotta', label: 'Terracotta', hex: '#9E4F38' },
  { id: 'deep-forest', label: 'Deep Forest', hex: '#243828' },
];

export const ALBUM_TEXTURE_OPTIONS: readonly { value: AlbumTexture; label: string }[] = [
  { value: 'linen', label: 'Linen' },
  { value: 'smooth', label: 'Smooth' },
  { value: 'paper', label: 'Paper' },
];

export const ALBUM_FONT_OPTIONS: readonly {
  value: AlbumFontStyle;
  label: string;
  previewClass: string;
}[] = [
  { value: 'editorial', label: 'Editorial', previewClass: 'font-serif-display font-semibold' },
  { value: 'classic', label: 'Classic', previewClass: 'font-serif italic font-semibold' },
  { value: 'modern', label: 'Modern', previewClass: 'font-sans font-semibold tracking-tight' },
];

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  const num = Number.parseInt(full, 16);
  if (Number.isNaN(num)) return [245, 239, 230];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = parseHexRgb(hex).map((channel) => {
    const s = channel / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function getContrastRatio(hexA: string, hexB: string): number {
  const lumA = relativeLuminance(hexA);
  const lumB = relativeLuminance(hexB);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

export function isDarkHex(hex: string): boolean {
  return relativeLuminance(hex) < 0.36;
}

export function getAlbumInkPalette(coverColor: string): {
  primary: string;
  muted: string;
  accent: string;
  frameBorder: string;
  badgeBg: string;
  badgeText: string;
} {
  if (isDarkHex(coverColor)) {
    return {
      primary: '#FAF6EE',
      muted: '#DDD4C8',
      accent: '#E2C08D',
      frameBorder: 'rgba(226, 192, 141, 0.45)',
      badgeBg: 'rgba(255, 253, 249, 0.14)',
      badgeText: '#FAF6EE',
    };
  }

  return {
    primary: '#1F1C1A',
    muted: '#5E564F',
    accent: '#9C563F',
    frameBorder: 'rgba(184, 138, 90, 0.45)',
    badgeBg: 'rgba(31, 28, 26, 0.07)',
    badgeText: '#1F1C1A',
  };
}

export function getAlbumTextureClass(texture: AlbumTexture): string {
  if (texture === 'smooth') return 'album-cover-smooth';
  if (texture === 'paper') return 'album-cover-paper';
  return 'album-cover-linen';
}

export function getAlbumFontClasses(fontStyle: AlbumFontStyle): {
  heading: string;
  subtitle: string;
} {
  if (fontStyle === 'classic') {
    return {
      heading: 'font-serif italic',
      subtitle: 'font-serif italic',
    };
  }
  if (fontStyle === 'modern') {
    return {
      heading: 'font-sans tracking-tight',
      subtitle: 'font-sans',
    };
  }
  return {
    heading: 'font-serif-display',
    subtitle: 'font-serif-display italic',
  };
}

export function pickAccessibleStripInk(stripBgHex: string, preferredHex?: string): string {
  if (preferredHex && getContrastRatio(stripBgHex, preferredHex) >= 4.5) {
    return preferredHex;
  }
  const matchedPreset = STRIP_BG_SWATCHES.find(
    (swatch) => swatch.hex.toLowerCase() === stripBgHex.toLowerCase()
  );
  if (matchedPreset?.autoInkHex) {
    return matchedPreset.autoInkHex;
  }
  return isDarkHex(stripBgHex) ? '#FAF8F5' : '#1F2937';
}
