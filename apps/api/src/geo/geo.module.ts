import { Module } from '@nestjs/common';
import { GeoController } from './geo.controller.js';
import { GooglePlaces } from './places.js';

@Module({
  controllers: [GeoController],
  providers: [{ provide: GooglePlaces, useFactory: () => new GooglePlaces() }],
})
export class GeoModule {}
