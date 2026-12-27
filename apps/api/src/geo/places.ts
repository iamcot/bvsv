/**
 * Google Places API (New), gọi từ máy chủ như anylearn: khóa `GOOGLE_MAPS_API_KEY` không ra trình duyệt
 * (hạn chế khóa theo IP máy chủ trong Google Cloud). Để trống = tắt tìm địa chỉ.
 */
export type PlaceSuggestion = { placeId: string; text: string; secondary: string | null };
export type ResolvedPlace = {
  placeId: string;
  name: string | null;
  address: string;
  lat: number;
  lng: number;
};

export class PlacesError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

type Fetch = typeof fetch;

export class GooglePlaces {
  constructor(
    private readonly apiKey: string = process.env.GOOGLE_MAPS_API_KEY ?? '',
    private readonly baseUrl = 'https://places.googleapis.com/v1',
    private readonly http: Fetch = fetch,
  ) {}

  get enabled(): boolean {
    return this.apiKey.trim() !== '';
  }

  private async call(path: string, init: RequestInit, fieldMask?: string): Promise<unknown> {
    const res = await this.http(this.baseUrl + path, {
      ...init,
      headers: {
        'content-type': 'application/json',
        'X-Goog-Api-Key': this.apiKey,
        ...(fieldMask ? { 'X-Goog-FieldMask': fieldMask } : {}),
      },
      signal: AbortSignal.timeout(8000),
    });
    const body = (await res.json().catch(() => null)) as {
      error?: { message?: string; status?: string };
    } | null;
    if (!res.ok) {
      const why = body?.error?.message ?? `HTTP ${res.status}`;
      throw new PlacesError(`Google Places từ chối: ${why}`, res.status === 429 ? 429 : 502);
    }
    return body;
  }

  /** Tọa độ → địa chỉ (Geocoding API, cùng khóa máy chủ; phải bật riêng API này trong Google Cloud). */
  async reverse(lat: number, lng: number): Promise<string | null> {
    const q = new URLSearchParams({ latlng: `${lat},${lng}`, language: 'vi', key: this.apiKey });
    const res = await this.http(`https://maps.googleapis.com/maps/api/geocode/json?${q}`, {
      signal: AbortSignal.timeout(8000),
    });
    const body = (await res.json().catch(() => null)) as {
      status?: string;
      error_message?: string;
      results?: { formatted_address?: string }[];
    } | null;
    if (body?.status === 'ZERO_RESULTS') return null;
    if (body?.status !== 'OK')
      throw new PlacesError(
        `Google Geocoding từ chối: ${body?.error_message ?? body?.status ?? res.status}`,
        502,
      );
    return body.results?.[0]?.formatted_address ?? null;
  }

  async autocomplete(input: string, sessionToken?: string): Promise<PlaceSuggestion[]> {
    const body = (await this.call('/places:autocomplete', {
      method: 'POST',
      body: JSON.stringify({
        input,
        languageCode: 'vi',
        includedRegionCodes: ['vn'],
        ...(sessionToken ? { sessionToken } : {}),
      }),
    })) as {
      suggestions?: {
        placePrediction?: {
          placeId?: string;
          text?: { text?: string };
          structuredFormat?: { mainText?: { text?: string }; secondaryText?: { text?: string } };
        };
      }[];
    } | null;
    return (body?.suggestions ?? [])
      .map((s) => s.placePrediction)
      .filter((p): p is NonNullable<typeof p> => Boolean(p?.placeId))
      .map((p) => ({
        placeId: p.placeId!,
        text: p.structuredFormat?.mainText?.text ?? p.text?.text ?? '',
        secondary: p.structuredFormat?.secondaryText?.text ?? null,
      }));
  }

  async details(placeId: string, sessionToken?: string): Promise<ResolvedPlace | null> {
    const q = new URLSearchParams({ languageCode: 'vi', ...(sessionToken ? { sessionToken } : {}) });
    const p = (await this.call(
      `/places/${encodeURIComponent(placeId)}?${q}`,
      { method: 'GET' },
      'id,displayName,formattedAddress,location',
    )) as {
      id?: string;
      displayName?: { text?: string };
      formattedAddress?: string;
      location?: { latitude?: number; longitude?: number };
    } | null;
    if (!p?.location?.latitude || !p.location.longitude) return null;
    return {
      placeId: p.id ?? placeId,
      name: p.displayName?.text ?? null,
      address: p.formattedAddress ?? '',
      lat: p.location.latitude,
      lng: p.location.longitude,
    };
  }
}
