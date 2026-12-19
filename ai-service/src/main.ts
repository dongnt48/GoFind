import 'reflect-metadata';
import { intent } from '@gofind/assistant-contract';
import { BadRequestException, Body, Controller, Get, Module, Post } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { z } from 'zod';
import { respond, searchContextSchema } from './mock';

const request = z.strictObject({
  conversationId: z.uuid(),
  turn: z.number().int().positive(),
  text: z.string().trim().min(1).max(2400),
  intent: z.enum(intent),
  search: searchContextSchema.optional(),
}).refine((input) => (input.intent === intent.greeting) === !input.search);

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
    return { mode: 'mock', text: await respond(input.data.intent, input.data.search ?? null) };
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
