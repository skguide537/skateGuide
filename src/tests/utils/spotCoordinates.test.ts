import { mapEmbed, spotCoordinates } from '@/utils/spotCoordinates';

it('keeps zero and boundary coordinates and converts GeoJSON order exactly once', () => {
  expect(spotCoordinates([-180, 90])).toEqual({ lat: 90, lng: -180 });
  expect(spotCoordinates([180, -90])).toEqual({ lat: -90, lng: 180 });
  expect(mapEmbed([0, -25])).toBe('https://www.google.com/maps?q=-25,0&hl=es;z=14&output=embed');
  expect(mapEmbed([34.789, 32.073])).toBe('https://www.google.com/maps?q=32.073,34.789&hl=es;z=14&output=embed');
});

it('rejects missing, malformed, nonfinite and out-of-range destinations', () => {
  for (const value of [null, undefined, '12', [], [1], [1, 2, 3], [null, 2], [2, '3'],
    [NaN, 1], [1, Infinity], [-181, 1], [181, 1], [1, 91], [1, -91]]) {
    expect(spotCoordinates(value)).toBeUndefined();
    expect(mapEmbed(value)).toBeUndefined();
  }
});
