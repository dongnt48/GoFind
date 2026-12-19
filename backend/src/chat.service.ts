import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Prisma, PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { redact } from './privacy';

const input = z.strictObject({
  conversationId: z.uuid().optional(),
  text: z.string().trim().min(1).max(2000),
});

const reply = z.strictObject({ mode: z.literal('mock'), text: z.string().min(1).max(2400) });
const messageFields = { id: true, turn: true, sender: true, text: true, createdAt: true };

@Injectable()
export class ChatService {
  private db = new PrismaClient();
  private assistantURL = process.env.AI_SERVICE_URL ?? 'http://localhost:8081';

  async onModuleDestroy() {
    await this.db.$disconnect();
  }

  async health() {
    await this.db.$queryRaw`SELECT 1`;
    return { status: 'ok' };
  }

  async list(userId: string) {
    const records = await this.db.conversation.findMany({
      where: { userId },
      select: {
        id: true,
        messages: {
          where: { sender: 'user' },
          select: { text: true, createdAt: true, turn: true },
          orderBy: { turn: 'desc' },
          take: 1,
        },
      },
    });
    return records
      .flatMap(({ id, messages: [latest] }) =>
        latest
          ? [
              {
                id,
                title: latest.text.slice(0, 80),
                updatedAt: latest.createdAt,
                turns: latest.turn,
              },
            ]
          : [],
      )
      .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
  }

  async history(userId: string, id: string) {
    if (!z.uuid().safeParse(id).success) throw new BadRequestException();
    const conversation = await this.db.conversation.findFirst({
      where: { id, userId },
      select: {
        id: true,
        messages: {
          select: messageFields,
          orderBy: [{ turn: 'asc' }, { sender: 'desc' }],
        },
      },
    });
    if (!conversation) throw new NotFoundException('Không tìm thấy cuộc trò chuyện.');
    return conversation;
  }

  private async askAssistant(body: object) {
    try {
      const result = await fetch(this.assistantURL + '/respond', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(8000),
        redirect: 'error',
      });
      if (!result.ok) throw new Error();
      return reply.parse(await result.json());
    } catch {
      throw new ServiceUnavailableException('Trợ lý đang bận. Bạn thử gửi lại nhé.');
    }
  }

  async send(userId: string, raw: unknown) {
    const parsed = input.safeParse(raw);
    if (!parsed.success) throw new BadRequestException('Tin nhắn cần từ 1 đến 2.000 ký tự.');
    const text = redact(parsed.data.text);
    const id = parsed.data.conversationId ?? randomUUID();
    const previous = parsed.data.conversationId
      ? await this.db.conversation.findFirst({
          where: { id, userId },
          select: {
            messages: {
              where: { sender: 'user' },
              orderBy: { turn: 'desc' },
              take: 6,
              select: { text: true, turn: true },
            },
          },
        })
      : null;
    if (parsed.data.conversationId && !previous)
      throw new NotFoundException('Không tìm thấy cuộc trò chuyện.');

    const turn = (previous?.messages[0]?.turn ?? 0) + 1;
    const answer = await this.askAssistant({
      conversationId: id,
      turn,
      text,
      context: previous?.messages.map((m) => m.text) ?? [],
    });
    const messages = [
      { id: randomUUID(), sender: 'user', text, turn, conversationId: id },
      { id: randomUUID(), sender: 'assistant', text: redact(answer.text), turn, conversationId: id },
    ];
    // No open transaction while waiting for AI. The unique constraint rejects racing turns.
    try {
      await this.db.$transaction(async (tx) => {
        if (!previous) {
          await tx.user.createMany({
            data: [{ id: userId, displayName: 'Người thuê', role: 'renter' }],
            skipDuplicates: true,
          });
          await tx.conversation.create({ data: { id, userId } });
        }
        await tx.message.createMany({ data: messages });
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')
        throw new ConflictException('Đã có tin mới. Hãy tải lại cuộc trò chuyện.');
      throw e;
    }
    return { conversationId: id, turn, mode: answer.mode, messages };
  }
}
