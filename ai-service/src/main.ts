import 'reflect-metadata';
import { BadRequestException, Body, Controller, Get, Module, Post } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { z } from 'zod';
import { respond } from './mock';

const request = z.strictObject({
  conversationId: z.uuid(),
  turn: z.number().int().positive(),
  text: z.string().trim().min(1).max(2400),
  context: z.array(z.string().max(2400)).max(6),
});

@Controller()
class AssistantController {
  @Get('health')
  health() {
    return { status: 'ok', mode: 'mock' };
  }

  @Post('respond')
  async reply(@Body() body: unknown) {
    const input = request.safeParse(body);
    if (!input.success) throw new BadRequestException();
    const { text, context } = input.data;
    return { mode: 'mock', text: await respond(text, context) };
  }
}

@Module({ controllers: [AssistantController] })
class AppModule {}

async function main() {
  const app = await NestFactory.create(AppModule);
  app.enableShutdownHooks();
  await app.listen(Number(process.env.PORT || 8081), '0.0.0.0');
}

void main();
