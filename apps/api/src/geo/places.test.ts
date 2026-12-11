import { describe, expect, it, vi } from 'vitest';
import { GooglePlaces, PlacesError } from './places.js';

const res = (status: number, body: unknown) =>
  ({ ok: status < 400, status, json: async () => body }) as unknown as Response;

describe('GooglePlaces', () => {
  it('is disabled without a key', () => {
    expect(new GooglePlaces('').enabled).toBe(false);
  });

  it('autocomplete sends the key header and VN restriction, maps suggestions', async () => {
    const http = vi.fn().mockResolvedValue(
      res(200, {
        suggestions: [
          {
            placePrediction: {
              placeId: 'p1',
              text: { text: '79A Nguyễn Huệ, Q1' },
              structuredFormat: {
                mainText: { text: '79A Nguyễn Huệ' },
                secondaryText: { text: 'Quận 1, TP.HCM' },
              },
            },
          },
          { queryPrediction: {} },
        ],
      }),
    );
    const g = new GooglePlaces('k', 'https://x/v1', http);
    expect(await g.autocomplete('79a nguyen hue')).toEqual([
      { placeId: 'p1', text: '79A Nguyễn Huệ', secondary: 'Quận 1, TP.HCM' },
    ]);
    const [url, init] = http.mock.calls[0]!;
    expect(url).toBe('https://x/v1/places:autocomplete');
    expect(init.headers['X-Goog-Api-Key']).toBe('k');
    expect(JSON.parse(init.body)).toMatchObject({ includedRegionCodes: ['vn'], languageCode: 'vi' });
  });

  it('details returns coordinates with a field mask; errors carry Google’s message', async () => {
    const http = vi
      .fn()
      .mockResolvedValueOnce(
        res(200, { id: 'p1', formattedAddress: 'A', location: { latitude: 10.77, longitude: 106.7 } }),
      )
      .mockResolvedValueOnce(res(403, { error: { message: 'API key not valid' } }));
    const g = new GooglePlaces('k', 'https://x/v1', http);
    expect(await g.details('p1')).toMatchObject({ lat: 10.77, lng: 106.7, address: 'A' });
    expect(http.mock.calls[0]![1].headers['X-Goog-FieldMask']).toContain('location');
    await expect(g.details('p1')).rejects.toBeInstanceOf(PlacesError);
  });
});
