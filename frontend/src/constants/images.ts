import manifest from './image-manifest.json';

export interface OptimizedImageAsset {
  fileName: string;
  slug: string;
  width: number;
  height: number;
  fallbackSrc: string;
  webpSrcSet: string;
  avifSrcSet: string;
}

export interface ImageManifest {
  generatedAt: string;
  images: OptimizedImageAsset[];
}

export const EXPECTED_IMAGE_SLOTS = [
  {
    file: 'hero-1.jpg',
    usage: 'Hero carousel slide 1 (primary highway / cockpit mood)',
  },
  {
    file: 'hero-2.jpg',
    usage: 'Hero carousel slide 2 (SUV / urban driving)',
  },
  {
    file: 'hero-3.jpg',
    usage: 'Hero carousel slide 3 (dashboard / night road)',
  },
  {
    file: 'cta-road.jpg',
    usage: 'Final CTA background photo',
  },
  {
    file: 'auth-cockpit.jpg',
    usage: 'Split-screen auth visual panel',
  },
] as const;

export function getHeroImages(
  customManifest: ImageManifest = manifest as ImageManifest,
): OptimizedImageAsset[] | null {
  const list = customManifest?.images ?? [];
  if (list.length === 0) {
    return null;
  }
  const heroTagged = list.filter((img) => img.slug.startsWith('hero'));
  return heroTagged.length > 0 ? heroTagged : list;
}

export function getNamedImage(
  prefix: string,
  customManifest: ImageManifest = manifest as ImageManifest,
): OptimizedImageAsset | null {
  const list = customManifest?.images ?? [];
  if (list.length === 0) return null;
  return list.find((img) => img.slug.startsWith(prefix)) ?? list[0] ?? null;
}
