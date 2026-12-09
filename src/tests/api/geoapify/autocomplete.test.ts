import { GET as autocompleteRoute } from '../../../app/api/geoapify/autocomplete/route';
import { cache } from '../../../lib/cache';
import { createMockRequest, extractJsonResponse } from '../../helpers/test-helpers';

const testApiKey = 'test-geoapify-key';

function autocompleteRequest(text: string) {
  return createMockRequest('/api/geoapify/autocomplete', { searchParams: { text } });
}

describe('Geoapify Autocomplete API', () => {
  let originalApiKey: string | undefined;
  let fetchSpy: jest.SpyInstance<ReturnType<typeof fetch>, Parameters<typeof fetch>>;

  beforeEach(() => {
    originalApiKey = process.env.GEOAPIFY_API_KEY;
    process.env.GEOAPIFY_API_KEY = testApiKey;
    fetchSpy = jest.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Unexpected provider call'));
  });

  afterEach(() => {
    jest.restoreAllMocks();
    cache.clear();
    if (originalApiKey === undefined) {
      delete process.env.GEOAPIFY_API_KEY;
    } else {
      process.env.GEOAPIFY_API_KEY = originalApiKey;
    }
  });

  it('sends a Hebrew query and returns the normalized address', async () => {
    const text = 'רחוב הדוגמה 12';
    const formatted = 'רחוב הדוגמה 12, עיר הבדיקה';
    fetchSpy.mockResolvedValueOnce(Response.json({
      features: [{
        properties: {
          formatted,
          street: 'רחוב הדוגמה',
          housenumber: '12',
          city: 'עיר הבדיקה',
          postcode: '0000000',
          state: 'מחוז הבדיקה',
          country: 'ישראל',
          country_code: 'il',
          lat: 32.123,
          lon: 34.987,
          place_id: 'synthetic-address-12',
          result_type: 'building',
        },
      }],
    }));

    const { status, data } = await extractJsonResponse(
      await autocompleteRoute(autocompleteRequest(text)),
    );

    expect(status).toBe(200);
    expect(data).toEqual([{
      formatted,
      street: 'רחוב הדוגמה',
      houseNumber: '12',
      city: 'עיר הבדיקה',
      postcode: '0000000',
      state: 'מחוז הבדיקה',
      country: 'ישראל',
      countryCode: 'il',
      lat: 32.123,
      lon: 34.987,
      placeId: 'synthetic-address-12',
      resultType: 'building',
    }]);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [providerUrl] = fetchSpy.mock.calls[0];
    const url = new URL(String(providerUrl));
    expect(url.origin + url.pathname).toBe('https://api.geoapify.com/v1/geocode/autocomplete');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      text,
      limit: '5',
      lang: 'he',
      apiKey: testApiKey,
    });
  });

  it('returns an empty array when the provider finds no matches', async () => {
    fetchSpy.mockResolvedValueOnce(Response.json({ features: [] }));

    const { status, data } = await extractJsonResponse(
      await autocompleteRoute(autocompleteRequest('סמטת הבדיקה')),
    );

    expect(status).toBe(200);
    expect(data).toEqual([]);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it('returns a generic error when the provider is unavailable', async () => {
    fetchSpy.mockResolvedValueOnce(new Response('Synthetic upstream failure', { status: 503 }));

    const { status, data } = await extractJsonResponse(
      await autocompleteRoute(autocompleteRequest('כיכר הבדיקה')),
    );

    expect(status).toBe(500);
    expect(data).toEqual({ error: 'Address search service error. Please try again.' });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });
});
