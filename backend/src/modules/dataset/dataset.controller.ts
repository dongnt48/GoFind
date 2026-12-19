import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { DatasetService } from './dataset.service';
import { IdentityService } from '../evaluation/identity.service';
import { browserUser } from '../../privacy';
import type { Request, Response } from 'express';
import { validateDataset } from './dataset.schema';

@Controller('api/datasets')
export class DatasetController {
  constructor(
    private readonly datasets: DatasetService,
    private readonly identity: IdentityService,
  ) {}

  @Get('summary')
  summary() {
    return this.datasets.summary();
  }

  @Post('validate')
  @HttpCode(200)
  validate(@Body() body: unknown) {
    return validateDataset(body);
  }

  @Post('append')
  @HttpCode(200)
  append(@Body() body: unknown) {
    return this.datasets.append(body);
  }

  @Post('replace')
  @HttpCode(200)
  async replace(@Body() body: unknown, @Headers('x-confirm-replace') confirmed?: string) {
    if (confirmed !== 'true') throw new BadRequestException('Cần xác nhận thay thế dữ liệu.');
    const result = await this.datasets.replace(body);
    if (result.valid) {
      this.identity.pruneOwners(await this.datasets.ownerIds());
    }
    return result;
  }

  @Get('listings')
  listings(
    @Query('page') page: string | undefined,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const viewer = this.identity.current(browserUser(req, res));
    return this.datasets.listRecords('listings', this.pageNumber(page), viewer, false);
  }

  @Get('places')
  places(@Query('page') page?: string) {
    return this.datasets.listRecords('places', this.pageNumber(page));
  }

  @Get('listings/:id')
  listing(
    @Param('id') id: string,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const viewer = this.identity.current(browserUser(req, res));
    return this.datasets.detail('listings', id, viewer);
  }

  @Get('places/:id')
  place(@Param('id') id: string) {
    return this.datasets.detail('places', id);
  }

  @Post('listings')
  createListing(@Body() body: unknown) {
    return this.datasets.createRecord('listings', body);
  }

  @Post('places')
  createPlace(@Body() body: unknown) {
    return this.datasets.createRecord('places', body);
  }

  private pageNumber(value?: string) {
    if (value === undefined) return 1;
    const page = Number(value);
    if (!Number.isSafeInteger(page) || page < 1 || page > 107374182)
      throw new BadRequestException('Số trang không hợp lệ.');
    return page;
  }
}
