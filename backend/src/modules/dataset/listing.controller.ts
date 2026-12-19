import { BadRequestException, Body, Controller, Get, Param, Post, Query, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { browserUser } from '../../privacy';
import { IdentityService } from '../evaluation/identity.service';
import { DatasetService } from './dataset.service';

@Controller('api/listings')
export class ListingController {
  constructor(private readonly datasets: DatasetService, private readonly identity: IdentityService) {}

  @Get()
  list(@Req() req: Request, @Res({ passthrough: true }) res: Response, @Query('page') value = '1') {
    const page = Number(value);
    if (!Number.isSafeInteger(page) || page < 1 || page > 107374182) {
      throw new BadRequestException('Số trang không hợp lệ.');
    }
    return this.datasets.listRecords('listings', page, this.identity.current(browserUser(req, res)));
  }

  @Get(':id')
  detail(@Param('id') id: string, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const viewer = this.identity.current(browserUser(req, res));
    return this.datasets.detail('listings', id, viewer, true);
  }

  @Post()
  create(@Body() body: unknown, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return this.datasets.createOwnedListing(body, this.identity.current(browserUser(req, res)));
  }
}
