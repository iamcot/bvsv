import { Module } from '@nestjs/common';
import { MenuBadgesController } from './menu-badges.controller.js';
import { MenuBadgesService } from './menu-badges.service.js';

@Module({ controllers: [MenuBadgesController], providers: [MenuBadgesService] })
export class MenuBadgesModule {}
