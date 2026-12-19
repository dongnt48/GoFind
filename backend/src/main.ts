import 'reflect-metadata';
import { Body, Controller, Get, Module, Param, Post, Req, Res } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DatasetController } from './modules/dataset/dataset.controller';
import { DatasetService } from './modules/dataset/dataset.service';
import type { Request, Response } from 'express';
import cookieParser from 'cookie-parser';
import { ChatService } from './chat.service';
import { browserUser } from './privacy';

@Controller('api')
class ChatController {
  constructor(private readonly chat: ChatService) {}

  @Get('health')
  health() {
    return this.chat.health();
  }

  @Get('conversations')
  list(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return this.chat.list(browserUser(req, res));
  }

  @Get('conversations/:id')
  history(@Req() req: Request, @Res({ passthrough: true }) res: Response, @Param('id') id: string) {
    return this.chat.history(browserUser(req, res), id);
  }

  @Post('chat')
  send(@Req() req: Request, @Res({ passthrough: true }) res: Response, @Body() body: unknown) {
    return this.chat.send(browserUser(req, res), body);
  }
}

@Module({ controllers: [ChatController, DatasetController], providers: [ChatService, DatasetService] })
class AppModule {}

async function main() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  app.useBodyParser('text', { limit: '5mb' });
  app.use(cookieParser());
  app.enableShutdownHooks();
  await app.listen(Number(process.env.PORT || 8080), '0.0.0.0');
}
void main();
