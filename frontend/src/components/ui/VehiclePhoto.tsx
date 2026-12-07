import { VehicleIllustration } from '@/components/ui/VehicleIllustration';
import {
  getVehicleImage,
  isCutoutImage,
  type VehiclePhotoModel,
  type VehiclePhotoView,
} from '@/constants/images';
import { cn } from '@/lib/utils';
import { ResponsiveImage } from './ResponsiveImage';

const MODEL_NAMES: Record<VehiclePhotoModel, string> = {
  alcazar: 'Hyundai Alcazar',
  creta: 'Hyundai Creta',
  i20: 'Hyundai i20',
  aura: 'Hyundai Aura',
};

export function VehiclePhoto({
  model,
  view,
  alt,
  thumbnail = false,
  className,
  sizes,
}: {
  model: VehiclePhotoModel;
  view: VehiclePhotoView;
  alt?: string;
  thumbnail?: boolean;
  className?: string;
  sizes?: string;
}) {
  const image = getVehicleImage(model, view);
  const displayImage = image?.thumbnailOnly && !thumbnail ? null : image;
  const imageAlt = alt ?? `${MODEL_NAMES[model]} ${view} view`;
  const fallbackAlt =
    image?.thumbnailOnly && !thumbnail
      ? `${MODEL_NAMES[model]} illustration; ${view}-view photo is available in the thumbnail only.`
      : image
        ? `${MODEL_NAMES[model]} illustration; photo unavailable.`
        : `${MODEL_NAMES[model]} illustration; ${view}-view photo unavailable.`;

  return (
    <div
      data-testid={`vehicle-photo-${model}-${view}`}
      className={cn(
        'relative isolate flex aspect-[4/3] items-center justify-center overflow-hidden rounded-xl bg-gradient-to-br from-slate-100 via-white to-slate-200',
        className,
      )}
    >
      {isCutoutImage(image?.slug ?? '') ? (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-[18%] bottom-[10%] h-3 rounded-[50%] bg-slate-900/20 blur-md"
        />
      ) : null}
      <ResponsiveImage
        asset={displayImage}
        alt={imageAlt}
        sizes={sizes}
        className="relative z-10 h-full w-full object-contain"
        fallback={
          <VehicleIllustration
            slug={model}
            alt={fallbackAlt}
            showGrid={false}
            className="relative z-10 h-full w-full p-5 text-slate-500"
          />
        }
      />
    </div>
  );
}
