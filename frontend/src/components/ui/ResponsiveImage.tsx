import { useEffect, useState, type ReactNode } from 'react';
import type { OptimizedImageAsset } from '@/constants/images';

export function ResponsiveImage({
  asset,
  alt,
  sizes = '100vw',
  className,
  loading = 'lazy',
  fetchPriority = 'auto',
  fallback,
}: {
  asset: OptimizedImageAsset | null;
  alt: string;
  sizes?: string;
  className?: string;
  loading?: 'eager' | 'lazy';
  fetchPriority?: 'high' | 'low' | 'auto';
  fallback?: ReactNode;
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [asset?.fileName]);

  if (!asset || failed) return fallback ?? null;

  return (
    <picture className="block h-full w-full">
      {asset.avifSrcSet ? (
        <source type="image/avif" srcSet={asset.avifSrcSet} sizes={sizes} />
      ) : null}
      {asset.webpSrcSet ? (
        <source type="image/webp" srcSet={asset.webpSrcSet} sizes={sizes} />
      ) : null}
      <img
        src={asset.fallbackSrc}
        alt={alt}
        width={asset.width}
        height={asset.height}
        loading={loading}
        fetchPriority={fetchPriority}
        onError={() => setFailed(true)}
        className={className}
      />
    </picture>
  );
}
