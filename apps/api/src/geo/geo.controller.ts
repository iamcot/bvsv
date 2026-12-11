import { Controller, Get, HttpException, Param, Query, ServiceUnavailableException } from '@nestjs/common';
import { z } from 'zod';
import { RequirePermissions } from '../auth/auth.decorators.js';
import { GooglePlaces, PlacesError } from './places.js';

const q = z.object({ sessionToken: z.string().max(64).optional() });

/** Tìm địa chỉ mục tiêu → tọa độ (Places API New, gọi từ máy chủ). */
@Controller('geo')
export class GeoController {
  constructor(private readonly places: GooglePlaces) {}

  private guard() {
    if (!this.places.enabled)
      throw new ServiceUnavailableException({
        code: 'places_disabled',
        message: 'Chưa cấu hình GOOGLE_MAPS_API_KEY trên máy chủ; nhập tay vĩ độ/kinh độ.',
      });
  }
  private async wrap<T>(fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (e) {
      if (e instanceof PlacesError)
        throw new HttpException({ code: 'places_error', message: e.message }, e.status);
      throw new HttpException({ code: 'places_error', message: 'Không gọi được Google Places' }, 502);
    }
  }

  @Get('places')
  @RequirePermissions('sites.write')
  async search(@Query() query: unknown) {
    this.guard();
    const p = q.extend({ q: z.string().trim().min(3).max(255) }).parse(query);
    return { items: await this.wrap(() => this.places.autocomplete(p.q, p.sessionToken)) };
  }

  @Get('places/:id')
  @RequirePermissions('sites.write')
  async place(@Param('id') id: string, @Query() query: unknown) {
    this.guard();
    const p = q.parse(query);
    const r = await this.wrap(() =>
      this.places.details(z.string().min(3).max(300).parse(id), p.sessionToken),
    );
    if (!r) throw new HttpException({ code: 'no_location', message: 'Địa điểm không có tọa độ' }, 422);
    return r;
  }
}
