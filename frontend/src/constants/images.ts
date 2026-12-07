import manifest from './image-manifest.json';

export interface OptimizedImageAsset {
  fileName: string;
  slug: string;
  width: number;
  height: number;
  thumbnailOnly?: boolean;
  fallbackSrc: string;
  webpSrcSet: string;
  avifSrcSet: string;
}

export interface ImageManifest {
  generatedAt: string;
  images: OptimizedImageAsset[];
}

export type VehiclePhotoModel = 'alcazar' | 'creta' | 'i20' | 'aura';
export type VehiclePhotoView = 'front' | 'side' | 'rear';

export const VEHICLE_PHOTO_SLOTS: Record<
  VehiclePhotoModel,
  Partial<Record<VehiclePhotoView, string>>
> = {
  alcazar: { front: 'alcazar-front', side: 'alcazar-side' },
  creta: { front: 'creta-front', rear: 'creta-rear' },
  i20: { front: 'i20-front', side: 'i20-side', rear: 'i20-rear' },
  aura: { front: 'aura-front', side: 'aura-side', rear: 'aura-rear' },
};

export const HERO_PHOTO_SLIDES = [
  {
    id: 'creta-rear',
    imageName: 'creta-rear',
    model: 'creta',
    view: 'rear',
    alt: 'Hyundai Creta rear view',
    caption: 'Hyundai Creta · Rear view',
  },
  {
    id: 'alcazar-side',
    imageName: 'alcazar-side',
    model: 'alcazar',
    view: 'side',
    alt: 'Hyundai Alcazar side view',
    caption: 'Hyundai Alcazar · Side view',
  },
  {
    id: 'i20-front',
    imageName: 'i20-front',
    model: 'i20',
    view: 'front',
    alt: 'Hyundai i20 front view',
    caption: 'Hyundai i20 · Front view',
  },
  {
    id: 'alcazar-front',
    imageName: 'alcazar-front',
    model: 'alcazar',
    view: 'front',
    alt: 'Hyundai Alcazar front view',
    caption: 'Hyundai Alcazar · Front view',
  },
] as const;

const CUTOUT_IMAGES = new Set([
  'alcazar-front',
  'aura-front',
  'aura-rear',
  'aura-side',
  'creta-front',
  'i20-rear',
  'i20-side',
]);

export function isVehiclePhotoModel(value: string): value is VehiclePhotoModel {
  return Object.prototype.hasOwnProperty.call(VEHICLE_PHOTO_SLOTS, value);
}

export function getNamedImage(
  name: string,
  customManifest: ImageManifest = manifest as ImageManifest,
): OptimizedImageAsset | null {
  const list = customManifest?.images ?? [];
  return list.find((image) => image.slug === name || image.slug.startsWith(`${name}-`)) ?? null;
}

export function getVehicleImage(
  model: VehiclePhotoModel,
  view: VehiclePhotoView,
  customManifest: ImageManifest = manifest as ImageManifest,
): OptimizedImageAsset | null {
  const name = VEHICLE_PHOTO_SLOTS[model][view];
  return name ? getNamedImage(name, customManifest) : null;
}

export function getHeroImages(
  customManifest: ImageManifest = manifest as ImageManifest,
): OptimizedImageAsset[] | null {
  const images = HERO_PHOTO_SLIDES.map((slide) =>
    getNamedImage(slide.imageName, customManifest),
  ).filter((image): image is OptimizedImageAsset => image !== null);
  return images.length > 0 ? images : null;
}

export function isCutoutImage(imageName: string): boolean {
  return CUTOUT_IMAGES.has(imageName);
}
