import { ParksFilterService, type FilterState } from '@/services/parksFilter.service';
import { UtilityService } from '@/services/utility.service';
import { Size } from '@/types/enums';
import type { BaseSkatepark } from '@/types/skatepark';

const filters: FilterState = {
  searchTerm: '', typeFilter: 'all', sizeFilter: [], levelFilter: [], tagFilter: [],
  showOnlyFavorites: false, distanceFilterEnabled: true, distanceFilter: 10,
  ratingFilterEnabled: false, ratingFilter: [0, 5], sortBy: 'distance',
};

function spot(id: string, lng: number, avgRating: number): BaseSkatepark {
  return {
    _id: id, title: id, location: { type: 'Point', coordinates: [lng, 32] },
    avgRating, size: Size.Small, tags: [], levels: [], photoNames: [], isPark: true,
  };
}

const parks = [spot('a', 34.01, 4), spot('b', 34, 2), spot('c', 34.01, 5), spot('d', 35, 1)];
const origin = { lat: 32, lng: 34 };

afterEach(() => { jest.restoreAllMocks(); });

it('computes distance once per candidate and keeps the inclusive boundary and stable ties', () => {
  const radius = UtilityService.getDistanceKm(32, 34, 32, 34.01);
  const distance = jest.spyOn(UtilityService, 'getDistanceKm');
  const results = ParksFilterService.filterAndSortParks(
    parks, { ...filters, distanceFilter: radius }, origin, [], new Set(), new Set(['a'])
  );
  expect(distance).toHaveBeenCalledTimes(4);
  expect(results.map(p => [p._id, p.distanceKm, p.isDeleting])).toEqual([
    ['b', 0, false], ['a', radius, true], ['c', radius, false],
  ]);
});

it('skips distance work for deleted, nonfavorite and low-rated records', () => {
  const distance = jest.spyOn(UtilityService, 'getDistanceKm');
  const results = ParksFilterService.filterAndSortParks(
    parks, { ...filters, ratingFilterEnabled: true, ratingFilter: [3, 5], showOnlyFavorites: true },
    origin, ['b', 'c', 'd'], new Set(['b']), new Set()
  );
  expect(results.map(p => p._id)).toEqual(['c']);
  expect(distance).toHaveBeenCalledTimes(1);
});

it('keeps rating fallback without location and calculates no distances', () => {
  const distance = jest.spyOn(UtilityService, 'getDistanceKm');
  const results = ParksFilterService.filterAndSortParks(parks, filters, null, [], new Set(), new Set());
  expect(results.map(p => [p._id, p.distanceKm])).toEqual([
    ['c', null], ['a', null], ['b', null], ['d', null],
  ]);
  expect(distance).not.toHaveBeenCalled();
});
