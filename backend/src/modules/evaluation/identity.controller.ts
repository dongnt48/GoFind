import { Body, Controller, Get, Post, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { browserUser } from '../../privacy';
import { OWNER } from './owners';
import { IdentityService } from './identity.service';
import { ClockService } from './clock.service';

@Controller('api/evaluation')
export class IdentityController {
  constructor(
    private readonly identity: IdentityService,
    private readonly clock: ClockService,
  ) {}

  @Get('identity')
  current(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return this.identity.current(browserUser(req, res));
  }

  @Post('identity')
  select(@Req() req: Request, @Res({ passthrough: true }) res: Response, @Body() body: unknown) {
    return this.identity.select(browserUser(req, res), body);
  }

  @Get('owners')
  owners() {
    return [OWNER];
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
