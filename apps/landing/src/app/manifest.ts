import type { MetadataRoute } from 'next';
import { themeConfig } from '../../theme.config';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: `${themeConfig.brand.name} — Your Branded Online Academy`,
    short_name: themeConfig.brand.name,
    description: themeConfig.brand.tagline,
    start_url: '/',
    display: 'standalone',
    background_color: themeConfig.colors.surface.canvas,
    theme_color: themeConfig.colors.surface.dark,
    icons: [
      {
        src: '/icon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
      },
    ],
  };
}
