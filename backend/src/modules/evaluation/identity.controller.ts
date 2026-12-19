import { BadRequestException, Body, Controller, Get, Headers, HttpCode, Post, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { browserUser } from '../../privacy';
import { DatasetService } from '../dataset/dataset.service';
import { Evaluation } from '../planning/evaluation';
import { IdentityService } from './identity.service';
import { ClockService } from './clock.service';

@Controller('api/evaluation')
export class IdentityController {
  constructor(
    private readonly identity: IdentityService,
    private readonly clock: ClockService,
    private readonly datasets: DatasetService,
    private readonly evaluation: Evaluation,
  ) {}

  @Post('reset')
  @HttpCode(200)
  async reset(@Headers('x-confirm-reset') confirmed?: string) {
    if (confirmed !== 'true') throw new BadRequestException('Cần xác nhận reset toàn bộ.');
    await this.datasets.resetState();
    this.clock.resetAll();
    this.identity.resetAll();
    return { ok: true };
  }

  @Get('identity')
  async current(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return this.identity.currentValidated(browserUser(req, res), await this.datasets.ownerIds());
  }

  @Post('identity')
  async select(@Req() req: Request, @Res({ passthrough: true }) res: Response, @Body() body: unknown) {
    return this.identity.select(browserUser(req, res), body, await this.datasets.ownerIds());
  }

  @Get('owners')
  owners() {
    return this.datasets.owners();
  }

  @Get('clock')
  currentClock(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return this.clock.current(browserUser(req, res));
  }

  @Post('clock')
  selectClock(@Req() req: Request, @Res({ passthrough: true }) res: Response, @Body() body: unknown) {
    return this.clock.select(browserUser(req, res), body);
  }
}
