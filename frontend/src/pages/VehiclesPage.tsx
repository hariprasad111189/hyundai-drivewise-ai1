import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ErrorState } from '@/components/ui/ErrorState';
import { LoadingSkeleton } from '@/components/ui/LoadingSkeleton';
import { PageHeader } from '@/components/ui/PageHeader';
import { VehicleIllustration } from '@/components/ui/VehicleIllustration';
import { SaveToGarageButton } from '@/features/garage/SaveToGarageButton';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { fetchVehicles } from '@/services/vehicles-api';

export function VehiclesPage() {
  useDocumentTitle('Vehicle Explorer');

  const vehiclesQuery = useQuery({
    queryKey: ['vehicles'],
    queryFn: fetchVehicles,
  });

  const items = vehiclesQuery.data?.items ?? [];

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <PageHeader
        title="Vehicle Explorer"
        description="Explore documented specifications, features, and variants extracted strictly from your uploaded Hyundai brochures."
        actions={
          <Link
            to="/compare?models=alcazar,creta"
            className="inline-flex min-h-10 items-center rounded-lg border border-border bg-card px-4 py-2 text-xs font-semibold text-foreground transition-colors hover:bg-muted sm:text-sm"
          >
            Compare Creta vs Alcazar
          </Link>
        }
      />

      {vehiclesQuery.isLoading ? (
        <div data-testid="vehicles-loading">
          <LoadingSkeleton variant="cards" count={4} label="Loading Hyundai models" />
        </div>
      ) : null}

      {vehiclesQuery.isError ? (
        <ErrorState
          title="Unable to load vehicles"
          message={
            vehiclesQuery.error instanceof Error
              ? vehiclesQuery.error.message
              : 'Unable to load vehicles'
          }
          onRetry={() => void vehiclesQuery.refetch()}
        />
      ) : null}

      {!vehiclesQuery.isLoading && !vehiclesQuery.isError ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {items.map((vehicle) => {
            const isAvailable = vehicle.status === 'available';
            return (
              <article
                key={vehicle.id}
                data-testid={`vehicle-card-${vehicle.slug}`}
                className="flex flex-col justify-between rounded-xl border border-border bg-card p-5 text-card-foreground shadow-xs transition-shadow hover:shadow-md"
              >
                <div>
                  <div className="mb-4 rounded-lg bg-[#081226] p-3">
                    <VehicleIllustration
                      slug={vehicle.slug}
                      alt={`${vehicle.brand} ${vehicle.model} illustration`}
                      className="h-24 text-sky-200"
                    />
                  </div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h2 className="font-heading text-lg font-semibold text-foreground">
                        {vehicle.brand} {vehicle.model}
                      </h2>
                      <p className="text-xs text-muted-foreground">{vehicle.bodyStyle}</p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                        isAvailable
                          ? 'bg-emerald-100 text-emerald-900 dark:bg-emerald-500/20 dark:text-emerald-200'
                          : 'bg-muted text-muted-foreground'
                      }`}
                    >
                      {isAvailable ? 'Available' : 'Not indexed'}
                    </span>
                  </div>

                  <dl className="mt-4 space-y-1.5 text-xs text-muted-foreground">
                    <div className="flex justify-between">
                      <dt>Indexed brochures</dt>
                      <dd className="font-semibold text-foreground">
                        {vehicle.indexedDocumentCount}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt>Model year(s)</dt>
                      <dd className="font-semibold text-foreground">
                        {vehicle.modelYears.length > 0 ? vehicle.modelYears.join(', ') : '—'}
                      </dd>
                    </div>
                  </dl>
                </div>

                <div className="mt-5 space-y-2">
                  {isAvailable ? (
                    <Link
                      to={`/vehicles/${vehicle.slug}`}
                      className="inline-flex min-h-10 w-full items-center justify-center rounded-lg bg-primary px-3 py-2 text-center text-xs font-semibold text-primary-foreground transition-opacity hover:opacity-90"
                    >
                      Explore features &amp; variants
                    </Link>
                  ) : (
                    <div className="space-y-2 rounded-lg border border-dashed border-border bg-muted/40 p-3 text-center">
                      <p className="text-[11px] text-muted-foreground">
                        Not indexed yet - upload a brochure
                      </p>
                      <Link
                        to="/documents"
                        className="inline-flex min-h-9 items-center rounded-md border border-border bg-card px-3 py-1 text-xs font-medium text-foreground hover:bg-muted"
                      >
                        Go to Brochure Library
                      </Link>
                    </div>
                  )}
                  <div className="pt-1">
                    <SaveToGarageButton slug={vehicle.slug} compact />
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
