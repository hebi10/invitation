import simplePreview from '../../assets/theme-previews/simple.jpg';
import hanjiPreview from '../../assets/theme-previews/hanji.jpg';
import swissPreview from '../../assets/theme-previews/swiss.jpg';
import magazinePreview from '../../assets/theme-previews/magazine.jpg';
import gardenPreview from '../../assets/theme-previews/garden.jpg';
import postcardPreview from '../../assets/theme-previews/postcard.jpg';
import type { InvitationThemeKey, WeddingThemeKey } from '../lib/invitationThemes';

export const themePreviewImages: Partial<Record<InvitationThemeKey, number>> = {
  simple: simplePreview,
  hanji: hanjiPreview,
  swiss: swissPreview,
  magazine: magazinePreview,
  garden: gardenPreview,
  postcard: postcardPreview,
} satisfies Record<WeddingThemeKey, number>;
