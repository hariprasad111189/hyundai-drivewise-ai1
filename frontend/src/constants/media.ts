/**
 * Optional licensed vehicle photograph paths stored under frontend/public/media/.
 * Leaving entries null (or omitting files on disk) safely falls back to the
 * original inline SVG vehicle silhouette illustrations without trademarked assets.
 */
export const LICENSED_VEHICLE_MEDIA: Record<string, string | null> = {
  alcazar: null,
  creta: null,
  i20: null,
  aura: null,
  hero: null,
};
