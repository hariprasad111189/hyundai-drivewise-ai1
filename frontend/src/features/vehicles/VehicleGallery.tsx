import { useEffect, useId, useRef, useState } from 'react';
import { VehiclePhoto } from '@/components/ui/VehiclePhoto';
import { getVehicleImage, type VehiclePhotoModel, type VehiclePhotoView } from '@/constants/images';

const VIEWS: VehiclePhotoView[] = ['front', 'side', 'rear'];

const MODEL_NAMES: Record<VehiclePhotoModel, string> = {
  alcazar: 'Hyundai Alcazar',
  creta: 'Hyundai Creta',
  i20: 'Hyundai i20',
  aura: 'Hyundai Aura',
};

function viewLabel(view: VehiclePhotoView): string {
  return `${view.charAt(0).toUpperCase()}${view.slice(1)}`;
}

export function VehicleGallery({ model }: { model: VehiclePhotoModel }) {
  const [activeView, setActiveView] = useState<VehiclePhotoView>('front');
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const dialogTitleId = useId();
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const openButtonRef = useRef<HTMLButtonElement | null>(null);
  const label = MODEL_NAMES[model];
  const activeImage = getVehicleImage(model, activeView);
  const canOpenLightbox = Boolean(activeImage && !activeImage.thumbnailOnly);

  useEffect(() => {
    if (!lightboxOpen) return;
    const openButton = openButtonRef.current;
    closeButtonRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setLightboxOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      openButton?.focus();
    };
  }, [lightboxOpen]);

  return (
    <section
      aria-label={`${label} photo gallery`}
      className="grid min-w-0 gap-3 sm:grid-cols-[minmax(0,1fr)_8rem]"
    >
      <figure className="min-w-0">
        <button
          ref={openButtonRef}
          type="button"
          disabled={!canOpenLightbox}
          aria-label={
            canOpenLightbox
              ? `Open ${label} ${activeView} photo`
              : `Full-size ${label} ${activeView} photo unavailable`
          }
          onClick={() => setLightboxOpen(true)}
          className="block w-full overflow-hidden rounded-xl text-left outline-offset-2 focus-visible:outline-2 focus-visible:outline-primary disabled:cursor-default"
        >
          <VehiclePhoto
            model={model}
            view={activeView}
            className="aspect-[4/3] w-full"
            sizes="(min-width: 640px) 55vw, 100vw"
          />
        </button>
        <figcaption className="mt-2 text-sm font-medium text-foreground">
          {label} · {viewLabel(activeView)} view
          {!activeImage ? (
            <span className="text-muted-foreground"> · photo unavailable</span>
          ) : null}
          {activeImage?.thumbnailOnly ? (
            <span className="text-muted-foreground"> · photograph shown in thumbnail only</span>
          ) : null}
        </figcaption>
      </figure>

      <div
        role="group"
        aria-label={`${label} photo views`}
        className="grid grid-cols-3 gap-2 sm:grid-cols-1"
      >
        {VIEWS.map((view) => {
          const image = getVehicleImage(model, view);
          return (
            <button
              key={view}
              type="button"
              aria-pressed={activeView === view}
              aria-label={`Show ${label} ${view} view${image?.thumbnailOnly ? ' thumbnail only' : ''}`}
              onClick={() => setActiveView(view)}
              className="min-w-0 rounded-lg text-left outline-offset-2 focus-visible:outline-2 focus-visible:outline-primary"
            >
              <VehiclePhoto
                model={model}
                view={view}
                thumbnail
                alt={`${label} ${view} view thumbnail`}
                className="aspect-[4/3] w-full rounded-lg border border-border"
                sizes="(min-width: 640px) 112px, 30vw"
              />
              <span className="mt-1 block truncate text-center text-xs font-medium text-foreground">
                {viewLabel(view)}
                {image?.thumbnailOnly ? ' · small' : ''}
              </span>
            </button>
          );
        })}
      </div>

      {lightboxOpen && canOpenLightbox ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 backdrop-blur-sm sm:p-6"
          onClick={(event) => {
            if (event.target === event.currentTarget) setLightboxOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={dialogTitleId}
            className="w-full max-w-5xl rounded-2xl border border-border bg-card p-3 text-card-foreground shadow-2xl sm:p-5"
          >
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 id={dialogTitleId} className="text-base font-semibold text-foreground">
                {label} · {viewLabel(activeView)} view
              </h2>
              <button
                ref={closeButtonRef}
                type="button"
                onClick={() => setLightboxOpen(false)}
                className="inline-flex min-h-10 items-center rounded-lg border border-border bg-background px-3 text-sm font-medium text-foreground hover:bg-muted"
              >
                Close photo
              </button>
            </div>
            <VehiclePhoto
              model={model}
              view={activeView}
              className="mx-auto max-h-[72vh] max-w-4xl"
              sizes="(min-width: 1024px) 80vw, 95vw"
            />
            <div
              role="group"
              aria-label={`${label} photo views`}
              className="mt-3 flex flex-wrap justify-center gap-2"
            >
              {VIEWS.filter((view) => {
                const image = getVehicleImage(model, view);
                return image && !image.thumbnailOnly;
              }).map((view) => (
                <button
                  key={view}
                  type="button"
                  aria-pressed={activeView === view}
                  onClick={() => setActiveView(view)}
                  className="min-h-10 rounded-lg border border-border bg-background px-3 text-xs font-medium text-foreground hover:bg-muted"
                >
                  {viewLabel(view)} view
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
