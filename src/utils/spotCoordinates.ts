// API locations are GeoJSON [longitude, latitude]. Leaflet and directions
// providers take latitude first. Do not coerce missing values to zero.
export function spotCoordinates(pair: unknown) {
  if (!Array.isArray(pair) || pair.length !== 2) return undefined;
  const [lng, lat] = pair;
  if (typeof lat !== 'number' || !Number.isFinite(lat) || Math.abs(lat) > 90 ||
      typeof lng !== 'number' || !Number.isFinite(lng) || Math.abs(lng) > 180) return undefined;
  return { lat, lng };
}

export function mapEmbed(pair: unknown) {
  const point = spotCoordinates(pair);
  return point && `https://www.google.com/maps?q=${point.lat},${point.lng}&hl=es;z=14&output=embed`;
}
