import {
  BadRequestException, Body, ConflictException, Controller, Get, Injectable, NotFoundException,
  Param, Post, Req, Res, Headers,
} from '@nestjs/common';
import { Prisma, PrismaClient } from '@prisma/client';
import { createHash, randomBytes } from 'node:crypto';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { browserUser, maskPhone, redact } from '../../privacy';
import { ClockService } from '../evaluation/clock.service';
import { IdentityService, type ChatActor } from '../evaluation/identity.service';
import { execute, step } from '../planning/graph';

const basic = { listing_id: z.string().min(1).max(200), recipient_id: z.string().min(1).max(200) };
const payloadSchema = z.discriminatedUnion('action', [
  z.strictObject({ ...basic, action: z.literal('book'), slot_id: z.uuid(), starts_at: z.iso.datetime() }),
  z.strictObject({ ...basic, action: z.literal('send'), message_body: z.string().trim().min(1).max(2000) }),
]);
type Payload = z.infer<typeof payloadSchema>;
export type Proposal = { action: 'book'; listing_id: string; slot_id: string } |
  { action: 'send'; listing_id: string; message_body: string };
type Card = {
  id: string; user_id: string; conversation_id: string; action: 'book' | 'send';
  listing_id: string; slot_id: string | null; message_body: string | null;
  status: 'pending' | 'revoked' | 'used'; expires_at: Date; origin_turn: number;
  plan_version: bigint | null; used_at: Date | null; payload_hash: Uint8Array;
};
type Context = { conversationId: string; turn: number; planVersion: number };
const duration = 5 * 60_000;
const hash = (value: string) => createHash('sha256').update(value).digest();
const digest = (actor: string, conversation: string, payload: Payload) =>
  hash(JSON.stringify([actor, conversation, payload.action, payload.listing_id, payload.recipient_id,
    payload.action === 'book' ? [payload.slot_id, payload.starts_at] : payload.message_body]));
const token = () => randomBytes(32).toString('hex');
const expires = () => new Date(Date.now() + duration);
const parsePayload = (input: unknown) => {
  const p = payloadSchema.safeParse(input);
  if (!p.success) throw new BadRequestException('Tham số xác nhận không hợp lệ.');
  // The displayed draft is the exact safe message that will be sent.
  if (p.data.action === 'send' && redact(p.data.message_body) !== p.data.message_body)
    throw new BadRequestException('Hãy bỏ số điện thoại, email hoặc khóa khỏi nội dung tin nhắn.');
  return p.data;
};
const conflict = () => new ConflictException('Thẻ xác nhận đã thay đổi, hết hạn hoặc khung giờ không còn trống. Hãy tải lại và chọn lại.');

async function resolvePayload(tx: Prisma.TransactionClient, proposal: Proposal, now: Date): Promise<Payload> {
  const listing = await tx.listing.findFirst({
    where: { id: proposal.listing_id, status: 'active' },
    select: { ownerId: true, viewingSlots: { where: { isOpen: true, startsAt: { gt: now } }, select: { id: true, startsAt: true } } },
  });
  if (!listing) throw conflict();
  const basic = { listing_id: proposal.listing_id, recipient_id: listing.ownerId };
  if (proposal.action === 'send') return parsePayload({ ...basic, action: 'send', message_body: proposal.message_body });
  const slot = listing.viewingSlots.find(s => s.id === proposal.slot_id);
  if (!slot) throw conflict();
  return { ...basic, action: 'book', slot_id: slot.id, starts_at: slot.startsAt.toISOString() };
}

async function insertCard(tx: Prisma.TransactionClient, actor: ChatActor, ctx: Context, payload: Payload, supersedes: string | null = null) {
  const id = (await tx.$queryRaw<{id: string}[]>`INSERT INTO business.confirmations
    (user_id, conversation_id, action, listing_id, slot_id, message_body, token_hash, payload_hash, expires_at, origin_turn, plan_version, supersedes)
    VALUES (${actor.id}, ${ctx.conversationId}::uuid, ${payload.action}, ${payload.listing_id},
      ${payload.action === 'book' ? payload.slot_id : null}::uuid, ${payload.action === 'send' ? payload.message_body : null},
      ${hash(token())}, ${digest(actor.id, ctx.conversationId, payload)}, ${expires()}, ${ctx.turn}, ${ctx.planVersion}, ${supersedes}::uuid)
    RETURNING id`)[0].id;
  return id;
}

export async function createCards(tx: Prisma.TransactionClient, actor: ChatActor, ctx: Context, proposals: Proposal[], now: Date) {
  for (const proposal of proposals) {
    const payload = await resolvePayload(tx, proposal, now);
    const replaced = await tx.$queryRaw<Pick<Card, 'plan_version'>[]>`UPDATE business.confirmations
      SET status = 'revoked' WHERE user_id = ${actor.id} AND conversation_id = ${ctx.conversationId}::uuid
        AND action = ${proposal.action} AND status = 'pending' RETURNING plan_version`;
    for (const card of replaced) await resumePlan(tx, card);
    await insertCard(tx, actor, ctx, payload);
  }
}

// Resume metadata stays in PostgreSQL. Raw tokens are never serialized into a plan.
export async function resumePlan(tx: Prisma.TransactionClient, card: Pick<Card, 'plan_version'>) {
  if (!card.plan_version) return;
  await tx.$queryRaw`SELECT sequence FROM business.execution_log WHERE sequence = ${card.plan_version} FOR UPDATE`;
  const [counts] = await tx.$queryRaw<{ pending: number; used: number }[]>`SELECT
    count(*) FILTER (WHERE status = 'pending')::int AS pending,
    count(*) FILTER (WHERE status = 'used')::int AS used
    FROM business.confirmations WHERE plan_version = ${card.plan_version}`;
  const [question] = await tx.$queryRaw<{waiting: boolean}[]>`SELECT EXISTS (
    SELECT 1 FROM business.conversations WHERE pending_question->>'planVersion' = ${String(card.plan_version)}
  ) AS waiting`;
  if (counts.pending || question.waiting) return;
  const status = counts.used ? 'done' : 'cancelled';
  await tx.$executeRaw`UPDATE business.execution_log SET snapshot =
    jsonb_set(jsonb_set(snapshot, '{status}', to_jsonb(${status}::text)),
      '{plan,steps}', (SELECT jsonb_agg(CASE WHEN step->>'id' = 'confirm'
      THEN jsonb_set(step, '{status}', to_jsonb(${status}::text)) ELSE step END ORDER BY ordinal)
      FROM jsonb_array_elements(snapshot->'plan'->'steps') WITH ORDINALITY AS x(step, ordinal)))
    WHERE sequence = ${card.plan_version} AND snapshot->>'status' = 'waiting'`;
}

export async function resumeClarification(tx: Prisma.TransactionClient, version: number) {
  await tx.$queryRaw`SELECT sequence FROM business.execution_log WHERE sequence = ${version} FOR UPDATE`;
  await tx.$executeRaw`UPDATE business.execution_log SET snapshot =
    jsonb_set(jsonb_set(snapshot, '{status}', '"continued"'::jsonb), '{plan,steps}',
      (SELECT jsonb_agg(CASE WHEN step->>'status' = 'waiting'
        THEN jsonb_set(step, '{status}', '"continued"'::jsonb) ELSE step END ORDER BY ordinal)
        FROM jsonb_array_elements(snapshot->'plan'->'steps') WITH ORDINALITY AS x(step, ordinal)))
    WHERE sequence = ${version} AND snapshot->>'status' = 'waiting'
      AND NOT EXISTS (SELECT 1 FROM business.confirmations WHERE plan_version = ${version} AND status = 'pending')`;
}

@Injectable()
export class ConfirmationService {
  private readonly db = new PrismaClient();
  constructor(private readonly clock: ClockService) {}
  onModuleDestroy() { return this.db.$disconnect(); }

  private async conversation(tx: Prisma.TransactionClient, actor: ChatActor, id: string) {
    if (!z.uuid().safeParse(id).success) throw new BadRequestException('Phiên không hợp lệ.');
    const ctx = await tx.conversation.findFirst({ where: { id, userId: actor.id, user: { role: actor.role } },
      select: { lastResultIds: true, selectedListingId: true } });
    if (!ctx) throw new NotFoundException('Không tìm thấy cuộc trò chuyện.');
    return ctx;
  }

  private async locked(tx: Prisma.TransactionClient, actor: ChatActor, id: string) {
    if (!z.uuid().safeParse(id).success) throw new BadRequestException('Thẻ không hợp lệ.');
    await tx.$queryRaw`SELECT pg_advisory_xact_lock_shared(77180203)::text`;
    const [card] = await tx.$queryRaw<Card[]>`SELECT * FROM business.confirmations WHERE id = ${id}::uuid AND user_id = ${actor.id} FOR UPDATE`;
    if (!card) throw new NotFoundException('Không tìm thấy thẻ xác nhận.');
    await this.conversation(tx, actor, card.conversation_id);
    if (card.status !== 'pending') throw conflict();
    return card;
  }

  private check(card: Card, actor: ChatActor, payload: Payload) {
    if (!digest(actor.id, card.conversation_id, payload).equals(Buffer.from(card.payload_hash))) throw conflict();
  }

  async list(actor: ChatActor, conversation: string) {
    return this.db.$transaction(async tx => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock_shared(77180203)::text`;
      const context = await this.conversation(tx, actor, conversation);
      const cards = await tx.$queryRaw<Card[]>`SELECT c.* FROM business.confirmations c
        WHERE c.conversation_id = ${conversation}::uuid AND c.user_id = ${actor.id}
        AND NOT EXISTS (SELECT 1 FROM business.confirmations newer WHERE newer.supersedes = c.id)
        ORDER BY c.origin_turn, c.action, c.id`;
      const ids = [...new Set([...cards.map(c => c.listing_id), ...context.lastResultIds,
        ...(context.selectedListingId ? [context.selectedListingId] : [])])];
      const now = this.clock.now(actor.browserId);
      const listings = await tx.listing.findMany({ where: { id: { in: ids } }, select: {
        id: true, title: true, ownerId: true, contactName: true, contactPhone: true, status: true,
        viewingSlots: { orderBy: { startsAt: 'asc' }, select: { id: true, startsAt: true, isOpen: true } },
      } });
      const options = listings.filter(l => l.status === 'active').map(l => ({
        id: l.id, title: redact(l.title), recipient_id: l.ownerId, recipient_name: redact(l.contactName),
        recipient_phone: maskPhone(l.contactPhone),
        slots: l.viewingSlots.filter(s => s.isOpen && s.startsAt > now).map(s => ({ id: s.id, starts_at: s.startsAt.toISOString() })),
      }));
      return { options, cards: cards.flatMap(c => {
        const listing = listings.find(l => l.id === c.listing_id);
        if (!listing) return [];
        const basic = { listing_id: c.listing_id, recipient_id: listing.ownerId };
        const payload = c.action === 'send' ? { ...basic, action: 'send' as const, message_body: c.message_body! } :
          { ...basic, action: 'book' as const, slot_id: c.slot_id!, starts_at: listing.viewingSlots.find(s => s.id === c.slot_id)!.startsAt.toISOString() };
        return [{ id: c.id, turn: c.origin_turn, status: c.status, expires_at: c.expires_at, used_at: c.used_at,
          title: redact(listing.title), recipient_name: redact(listing.contactName), recipient_phone: maskPhone(listing.contactPhone), payload }];
      }) };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  }

  async issue(actor: ChatActor, id: string, body: unknown) {
    const payload = parsePayload(body);
    return this.db.$transaction(async tx => {
      const card = await this.locked(tx, actor, id);
      this.check(card, actor, payload);
      const verified = await resolvePayload(tx, payload, this.clock.now(actor.browserId));
      this.check(card, actor, verified);
      const raw = token(), until = expires();
      await tx.$executeRaw`UPDATE business.confirmations SET token_hash = ${hash(raw)}, expires_at = ${until} WHERE id = ${id}::uuid`;
      return { token: raw, expires_at: until };
    });
  }

  async edit(actor: ChatActor, id: string, body: unknown) {
    const payload = parsePayload(body);
    return this.db.$transaction(async tx => {
      const card = await this.locked(tx, actor, id);
      const ctx = await this.conversation(tx, actor, card.conversation_id);
      if (card.action !== payload.action || ![card.listing_id, ctx.selectedListingId, ...ctx.lastResultIds].includes(payload.listing_id))
        throw new BadRequestException('Căn hoặc hành động không thuộc thẻ này.');
      const verified = await resolvePayload(tx, payload, this.clock.now(actor.browserId));
      if (!digest(actor.id, card.conversation_id, verified).equals(digest(actor.id, card.conversation_id, payload))) throw conflict();
      await tx.$executeRaw`UPDATE business.confirmations SET status = 'revoked' WHERE id = ${id}::uuid`;
      const nextId = await insertCard(tx, actor, { conversationId: card.conversation_id, turn: card.origin_turn,
        planVersion: Number(card.plan_version) }, verified, card.id);
      return { id: nextId };
    });
  }

  async cancel(actor: ChatActor, id: string) {
    return this.db.$transaction(async tx => {
      const card = await this.locked(tx, actor, id);
      await tx.$executeRaw`UPDATE business.confirmations SET status = 'revoked' WHERE id = ${id}::uuid`;
      await resumePlan(tx, card);
      return { status: 'revoked' };
    });
  }

  async commit(actor: ChatActor, id: string, body: unknown) {
    const input = z.strictObject({ token: z.string().regex(/^[a-f0-9]{64}$/), payload: payloadSchema }).safeParse(body);
    if (!input.success) throw new BadRequestException('Cần token và tham số xác nhận hợp lệ.');
    const payload = parsePayload(input.data.payload);
    try {
      return await this.db.$transaction(async tx => {
        const card = await this.locked(tx, actor, id);
        this.check(card, actor, payload);
        if (card.expires_at <= new Date()) throw conflict();
        const verified = await resolvePayload(tx, payload, this.clock.now(actor.browserId));
        this.check(card, actor, verified);
        // Resume the waiting confirmation with only the transaction-scoped commit function.
        await execute([step('commit_action', [])], async () => {
          const [committed] = await tx.$queryRaw<{id: string}[]>`SELECT business.commit_action(
            ${actor.id}, ${hash(input.data.token)}, ${digest(actor.id, card.conversation_id, payload)}, ${this.clock.now(actor.browserId)}) AS id`;
          if (committed.id !== card.id) throw conflict();
          return { committed: true };
        }, async () => {});
        await tx.$executeRaw`UPDATE business.execution_log SET snapshot =
          jsonb_set(snapshot, '{plan,confirmation_results}',
            coalesce(snapshot->'plan'->'confirmation_results', '[]'::jsonb) ||
              jsonb_build_array(jsonb_build_object('card_id', ${card.id}::text, 'action', ${card.action}::text, 'status', 'done')))
          WHERE sequence = ${card.plan_version}`;
        await resumePlan(tx, card);
        return { id: card.id, status: 'used', action: card.action };
      });
    } catch (error) {
      if (error instanceof BadRequestException || error instanceof NotFoundException || error instanceof ConflictException) throw error;
      throw conflict();
    }
  }

  async audit(actor: ChatActor) {
    return this.db.$queryRaw`SELECT id::text, confirmation_id, event, details, created_at
      FROM business.audit_logs WHERE actor_id = ${actor.id} ORDER BY id DESC`;
  }
}

@Controller('api/confirmations')
export class ConfirmationController {
  constructor(private readonly service: ConfirmationService, private readonly identity: IdentityService) {}
  private actor(req: Request, res: Response, expected?: string) {
    return this.identity.chatActor(browserUser(req, res), expected);
  }
  @Get('audit')
  audit(@Req() req: Request, @Res({ passthrough: true }) res: Response, @Headers('x-chat-identity') expected?: string) {
    return this.service.audit(this.actor(req, res, expected));
  }
  @Get('conversation/:id')
  list(@Param('id') id: string, @Req() req: Request, @Res({ passthrough: true }) res: Response, @Headers('x-chat-identity') expected?: string) {
    return this.service.list(this.actor(req, res, expected), id);
  }
  @Post(':id/token')
  issue(@Param('id') id: string, @Req() req: Request, @Res({ passthrough: true }) res: Response, @Body() body: unknown, @Headers('x-chat-identity') expected?: string) {
    return this.service.issue(this.actor(req, res, expected), id, body);
  }
  @Post(':id/edit')
  edit(@Param('id') id: string, @Req() req: Request, @Res({ passthrough: true }) res: Response, @Body() body: unknown, @Headers('x-chat-identity') expected?: string) {
    return this.service.edit(this.actor(req, res, expected), id, body);
  }
  @Post(':id/cancel')
  cancel(@Param('id') id: string, @Req() req: Request, @Res({ passthrough: true }) res: Response, @Headers('x-chat-identity') expected?: string) {
    return this.service.cancel(this.actor(req, res, expected), id);
  }
  @Post(':id/commit')
  commit(@Param('id') id: string, @Req() req: Request, @Res({ passthrough: true }) res: Response, @Body() body: unknown, @Headers('x-chat-identity') expected?: string) {
    return this.service.commit(this.actor(req, res, expected), id, body);
  }
}
