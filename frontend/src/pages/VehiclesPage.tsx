import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { SaveToGarageButton } from '@/features/garage/SaveToGarageButton';
import { fetchVehicles } from '@/services/vehicles-api';

export function VehiclesPage() {
  const vehiclesQuery = useQuery({
    queryKey: ['vehicles'],
    queryFn: fetchVehicles,
  });

  const items = vehiclesQuery.data?.items ?? [];

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Vehicle Explorer
          </h1>
          <p className="text-sm text-slate-600">
            Explore documented specifications, features, and variants extracted strictly from your
            uploaded Hyundai brochures.
          </p>
        </div>
        <Link
          to="/compare?models=alcazar,creta"
          className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          Compare Creta vs Alcazar
        </Link>
      </div>

      {vehiclesQuery.isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" data-testid="vehicles-loading">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div key={idx} className="h-44 animate-pulse rounded-xl bg-slate-200/70" />
          ))}
        </div>
      ) : null}

      {vehiclesQuery.isError ? (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-700"
        >
          {vehiclesQuery.error instanceof Error
            ? vehiclesQuery.error.message
            : 'Unable to load vehicles'}
        </div>
      ) : null}

      {!vehiclesQuery.isLoading && !vehiclesQuery.isError ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {items.map((vehicle) => {
            const isAvailable = vehicle.status === 'available';
            return (
              <article
                key={vehicle.id}
                data-testid={`vehicle-card-${vehicle.slug}`}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h2 className="text-lg font-semibold text-slate-900">
                        {vehicle.brand} {vehicle.model}
                      </h2>
                      <p className="text-xs text-slate-500">{vehicle.bodyStyle}</p>
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                        isAvailable
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {isAvailable ? 'Available' : 'Not indexed'}
                    </span>
                  </div>

                  <dl className="mt-4 space-y-1.5 text-xs text-slate-600">
                    <div className="flex justify-between">
                      <dt className="text-slate-400">Indexed brochures</dt>
                      <dd className="font-medium text-slate-900">
                        {vehicle.indexedDocumentCount}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-slate-400">Model year(s)</dt>
                      <dd className="font-medium text-slate-900">
                        {vehicle.modelYears.length > 0 ? vehicle.modelYears.join(', ') : '—'}
                      </dd>
                    </div>
                  </dl>
                </div>

                <div className="mt-5 space-y-2">
                  {isAvailable ? (
                    <Link
                      to={`/vehicles/${vehicle.slug}`}
                      className="block w-full rounded-md bg-sky-600 px-3 py-2 text-center text-xs font-medium text-white hover:bg-sky-500"
                    >
                      Explore features &amp; variants
                    </Link>
                  ) : (
                    <div className="space-y-2 rounded-lg border border-dashed border-slate-200 bg-slate-50 p-3 text-center">
                      <p className="text-[11px] text-slate-600">
                        Not indexed yet - upload a brochure
                      </p>
                      <Link
                        to="/documents"
                        className="inline-block rounded-md border border-slate-300 bg-white px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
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
