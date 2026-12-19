import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { Prisma, PrismaClient } from '@prisma/client';
import { z } from 'zod';
import type { ChatActor } from '../evaluation/identity.service';
import { ClockService } from '../evaluation/clock.service';
import { type Brief, type Field, fields, readBrief, setCriterion, values } from './brief';

const edit = z.strictObject({ field: z.enum(fields), value: z.unknown(), version: z.number().int().nonnegative() });

export async function ensureUser(tx: Prisma.TransactionClient, actor: ChatActor) {
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(107603, hashtext(${actor.id}))::text`;
  if (actor.role !== 'owner') {
    await tx.user.createMany({
      data: [{ id: actor.id, displayName: actor.role === 'guest' ? 'Khách' : 'Người dùng', role: actor.role }],
      skipDuplicates: true,
    });
  }
  const user = await tx.user.findUnique({ where: { id: actor.id }, select: { role: true } });
  if (user?.role !== actor.role) throw new ConflictException('Danh tính người dùng không còn hợp lệ.');
}

export async function readUserBrief(tx: Prisma.TransactionClient, actor: ChatActor, now: Date) {
  const row = await tx.searchBrief.findFirst({ where: { userId: actor.id, user: { role: actor.role } } });
  return readBrief(row, now);
}

/** The version prevents overlapping chat turns and edits from silently overwriting criteria. */
export async function writeBrief(tx: Prisma.TransactionClient, actor: ChatActor, brief: Brief) {
  const data = { criteria: brief.criteria, lastSearchAt: brief.last_search_at, updatedAt: new Date() };
  if (brief.version === 0) {
    const { count } = await tx.searchBrief.createMany({ data: [{ userId: actor.id, ...data }], skipDuplicates: true });
    if (count === 1) return { ...brief, version: 1 };
  } else {
    const { count } = await tx.searchBrief.updateMany({
      where: { userId: actor.id, version: brief.version },
      data: { ...data, version: { increment: 1 } },
    });
    if (count === 1) return { ...brief, version: brief.version + 1 };
  }
  throw new ConflictException('Tiêu chí đã thay đổi. Hãy tải lại và thử lại.');
}

@Injectable()
export class BriefService {
  private readonly db = new PrismaClient();

  constructor(private readonly clock: ClockService) {}

  onModuleDestroy() {
    return this.db.$disconnect();
  }

  read(actor: ChatActor) {
    return readUserBrief(this.db, actor, this.clock.now(actor.browserId));
  }

  change(actor: ChatActor, body: unknown) {
    const parsed = edit.safeParse(body);
    if (!parsed.success) throw new BadRequestException('Tiêu chí hoặc phiên bản không hợp lệ.');
    const { field, value, version } = parsed.data;
    const normalized = values[field as Field].nullable().safeParse(value);
    if (!normalized.success) throw new BadRequestException('Giá trị tiêu chí không hợp lệ.');
    const now = this.clock.now(actor.browserId);
    return this.db.$transaction(async (tx) => {
      await ensureUser(tx, actor);
      const brief = await readUserBrief(tx, actor, now);
      if (brief.version !== version) throw new ConflictException('Tiêu chí đã thay đổi. Hãy tải lại và thử lại.');
      setCriterion(brief.criteria, field, normalized.data, 'manual', now);
      brief.last_search_at = null;
      return writeBrief(tx, actor, brief);
    });
  }
}
