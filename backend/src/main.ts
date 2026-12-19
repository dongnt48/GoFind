import 'reflect-metadata';
import { Body, Controller, Get, Headers, HttpCode, Module, Param, Post, Req, Res } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DatasetController } from './modules/dataset/dataset.controller';
import { ListingController } from './modules/dataset/listing.controller';
import { DatasetService } from './modules/dataset/dataset.service';
import { IdentityController } from './modules/evaluation/identity.controller';
import { IdentityService } from './modules/evaluation/identity.service';
import { ClockService } from './modules/evaluation/clock.service';
import type { Request, Response } from 'express';
import cookieParser from 'cookie-parser';
import { ConfirmationController, ConfirmationService } from './modules/actions/confirmations';
import { Evaluation, EvaluationController } from './modules/planning/evaluation';
import { BriefService } from './modules/memory/brief-store';
import { ChatService } from './chat.service';
import { browserUser } from './privacy';

@Controller('api')
class ChatController {
  constructor(private readonly chat: ChatService, private readonly identity: IdentityService, private readonly briefs: BriefService) {}

  @Get('search-brief')
  brief(@Req() req: Request, @Res({ passthrough: true }) res: Response, @Headers('x-chat-identity') expected?: string) {
    return this.briefs.read(this.identity.chatActor(browserUser(req, res), expected));
  }

  @Post('search-brief')
  @HttpCode(200)
  editBrief(@Req() req: Request, @Res({ passthrough: true }) res: Response, @Body() body: unknown, @Headers('x-chat-identity') expected?: string) {
    return this.briefs.change(this.identity.chatActor(browserUser(req, res), expected), body);
  }

  @Get('health')
  health() {
    return this.chat.health();
  }

  @Get('conversations')
  list(@Req() req: Request, @Res({ passthrough: true }) res: Response, @Headers('x-chat-identity') expected?: string) {
    return this.chat.list(this.identity.chatActor(browserUser(req, res), expected));
  }

  @Get('conversations/:id')
  history(@Req() req: Request, @Res({ passthrough: true }) res: Response, @Param('id') id: string, @Headers('x-chat-identity') expected?: string) {
    return this.chat.history(this.identity.chatActor(browserUser(req, res), expected), id);
  }

  @Post('chat')
  send(@Req() req: Request, @Res({ passthrough: true }) res: Response, @Body() body: unknown, @Headers('x-chat-identity') expected?: string) {
    return this.chat.send(this.identity.chatActor(browserUser(req, res), expected), body);
  }
}

@Module({
  controllers: [ConfirmationController, EvaluationController, ChatController, DatasetController, ListingController, IdentityController],
  providers: [ConfirmationService, Evaluation, BriefService, ChatService, DatasetService, IdentityService, ClockService],
})
class AppModule {}

async function main() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  app.useBodyParser('text', { limit: '5mb' });
  app.use(cookieParser());
  app.enableShutdownHooks();
  await app.listen(Number(process.env.PORT || 8080), '0.0.0.0');
}
void main();
