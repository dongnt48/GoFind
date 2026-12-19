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
import { createCards, resumeClarification, type Proposal } from './modules/actions/confirmations';
import { Evaluation } from './modules/planning/evaluation';
import { execute, plan, step, type StepId } from './modules/planning/graph';
import { complete } from './modules/planning/provider';
import { redact } from './privacy';
import { DatasetService } from './modules/dataset/dataset.service';
import { ClockService } from './modules/evaluation/clock.service';
import { assistantSearchContext } from './modules/search/search';
import { ensureUser, readUserBrief, writeBrief } from './modules/memory/brief-store';
import { prepareTurn } from './modules/memory/turn';
import { sameValue } from './modules/memory/brief';
import type { ChatActor } from './modules/evaluation/identity.service';

const input = z.strictObject({
  conversationId: z.uuid().optional(),
  text: z.string().trim().min(1).max(2000),
  choiceId: z.string().min(1).max(2000).optional(),
  choiceTurn: z.number().int().positive().optional(),
}).refine(({ conversationId, choiceId, choiceTurn }) => (!choiceId && !choiceTurn) || !!(conversationId && choiceId && choiceTurn));

const reply = z.strictObject({ mode: z.literal('mock'), text: z.string().min(1).max(2400) });
const messageFields = { id: true, turn: true, sender: true, text: true, createdAt: true, searchResult: true, chatDetails: true };

@Injectable()
export class ChatService {
  private db = new PrismaClient();
  private assistantURL = process.env.AI_SERVICE_URL ?? 'http://localhost:8081';

  constructor(private readonly datasets: DatasetService, private readonly clock: ClockService, private readonly evaluation: Evaluation = new Evaluation()) {}

  async onModuleDestroy() {
    await this.db.$disconnect();
    await this.evaluation.onModuleDestroy();
  }

  async health() {
    await this.db.$queryRaw`SELECT 1`;
    return { status: 'ok' };
  }

  async list(actor: ChatActor) {
    const records = await this.db.conversation.findMany({
      where: { userId: actor.id, user: { role: actor.role } },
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

  async history(actor: ChatActor, id: string) {
    if (!z.uuid().safeParse(id).success) throw new BadRequestException();
    const conversation = await this.db.conversation.findFirst({
      where: { id, userId: actor.id, user: { role: actor.role } },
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

  async send(actor: ChatActor, raw: unknown, retry = true): Promise<object> {
    const parsed = input.safeParse(raw);
    if (!parsed.success) throw new BadRequestException('Tin nhắn cần từ 1 đến 2.000 ký tự.');
    const { conversationId, choiceId, choiceTurn } = parsed.data;
    const id = conversationId ?? randomUUID();
    const now = this.clock.now(actor.browserId);
    const last = conversationId ? await this.db.conversation.findFirst({
      where: { id, userId: actor.id, user: { role: actor.role } },
      select: { messages: { orderBy: { turn: 'desc' }, take: 1, select: { turn: true } } },
    }) : null;
    if (conversationId && !last) throw new NotFoundException('Không tìm thấy cuộc trò chuyện.');
    const turn = (last?.messages[0]?.turn ?? 0) + 1;
    const job = await this.evaluation.begin(actor.browserId, id, turn, [step('prepare', [])]);
    const { entry, persist, connection } = job;
    let obsolete = false;
    try {
      const prepare = () => this.db.$transaction(async (tx) => {
        const revision = await tx.catalogueRevision.findUniqueOrThrow({ where: { singleton: true } });
        const previous = conversationId ? await tx.conversation.findFirst({
          where: { id, userId: actor.id, user: { role: actor.role } },
          select: {
            lastResultIds: true, selectedListingId: true, pendingQuestion: true,
            messages: { orderBy: { turn: 'desc' }, take: 1, select: { turn: true } },
          },
        }) : null;
        if (conversationId && !previous) throw new NotFoundException('Không tìm thấy cuộc trò chuyện.');
        if ((previous?.messages[0]?.turn ?? 0) + 1 !== turn) throw new ConflictException('Hãy tải lại hội thoại.');
        const original = await readUserBrief(tx, actor, now);
        const brief = structuredClone(original);
        const state = await prepareTurn(tx, this.datasets, brief, previous ?? {
          lastResultIds: [], selectedListingId: null, pendingQuestion: null,
        }, { text: redact(parsed.data.text), choiceId, choiceTurn }, now, turn);
        return { brief, changed: !sameValue(brief, original), revision: revision.version, state, turn };
      }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });

      let prepared!: Awaited<ReturnType<typeof prepare>>;
      let failure: unknown;
      await execute(entry.plan.steps, async () => {
        try {
          prepared = await prepare();
          return { listings: prepared.state.result?.listings ?? [], selected_id: prepared.state.selected?.id ?? null,
            question: prepared.state.question?.text ?? null };
        } catch (error) { failure = error; throw error; }
      }, persist).catch(error => { throw failure ?? error; });
      const { brief, changed, state } = prepared;
      const { result, selected } = state;
      const steps = entry.plan.steps;
      const branches: StepId[] = [];
      const branch = (name: StepId, dependency: StepId) => {
        steps.push(step(name, [dependency]));
        branches.push(name);
      };
      if (result) branch('search', 'prepare');
      if (state.comparing && result) branch('compare', 'search');
      if (selected) {
        branch('select', result ? 'search' : 'prepare');
        if (state.viewing) branch('slots', 'select');
        if (state.drafting) branch('draft', 'select');
      }
      if (state.question) branch('clarify', state.viewing && selected ? 'slots' : 'prepare');
      const useModel = !!connection && !!result?.listings.length && (!state.question || (state.viewing && !!selected));
      steps.push(step('compose', branches.length ? branches : ['prepare'], useModel));
      if (state.commitment || state.drafting) steps.push(step('confirm', ['compose']));
      entry.plan = plan(steps, entry.plan.version, state.resumedPlanVersion);
      let comparison = '';
      let draft = '';
      let answer = { mode: 'mock', text: '' };
      await execute(steps, async item => {
        switch (item.id) {
          case 'search': {
            const listings = result!.listings;
            if (listings.some(row => row.status !== 'active') || listings.length > result!.criteria.limit)
              throw new Error('Invalid search results');
            state.lastResultIds = listings.map(row => row.id);
            return { listings };
          }
          case 'compare': {
            comparison = 'So sánh nhanh:\n' + result!.listings.map((row, i) => '• Căn ' + (i + 1) + ': ' +
              row.price_vnd.toLocaleString('vi-VN') + ' đ' + (row.distance_km === null ? '' : ' · cách ' + row.distance_km + ' km')).join('\n');
            return { text: comparison };
          }
          case 'select':
            if (selected?.status !== 'active') throw new Error('Listing unavailable');
            state.selectedListingId = selected.id;
            return { selected_id: selected.id };
          case 'slots': {
            const [row] = await this.datasets.activeListings(this.db, [selected!.id]);
            if (!row) {
              obsolete = true;
              throw new Error('Listing unavailable');
            }
            const open = row.viewingSlots.filter(slot => slot.startsAt > now);
            for (const option of state.question?.choices ?? []) {
              if (option.id.startsWith('slot:') && !open.some(slot => slot.startsAt.toISOString() === option.id.slice(5))) {
                obsolete = true;
                throw new Error('Slot unavailable');
              }
            }
            return { available: open.length };
          }
          case 'draft':
            const preferences = brief.criteria.pet;
            const pet = preferences.status === 'confirmed' ? {
              cat: ' Mình có nuôi mèo.', dog: ' Mình có nuôi chó.', both: ' Mình có nuôi chó và mèo.',
              any: ' Mình có nuôi thú cưng.', none: '',
            }[preferences.value ?? 'none'] : '';
            const budget = brief.criteria.budget;
            const price = budget.status === 'confirmed' && budget.value
              ? ' Ngân sách của mình ' + (budget.value.inclusive ? 'tối đa ' : 'dưới ') + budget.value.value.toLocaleString('vi-VN') + ' đ/tháng.' : '';
            draft = 'Tin nhắn nháp: Chào anh/chị, mình quan tâm căn ' + selected!.id + '.' + price + pet +
              ' Anh/chị cho mình hỏi căn còn trống và có thể xem khi nào ạ?';
            return { text: draft };
          case 'clarify':
            return { question: state.question?.text };
          case 'confirm':
            return { waiting: true };
          case 'compose': {
            if (result || (!state.notes.length && !state.question)) {
              answer = await this.askAssistant({ conversationId: id, turn, text: redact(state.text), intent: state.intent,
                ...(result && { search: assistantSearchContext(result) }) });
            }
            if (useModel && result && connection) {
              const candidates = result.listings.map(row => ({ price: row.price_vnd, distance: row.distance_km, space: row.size_m2 }));
              const highlight = await complete(connection, item, turn, candidates, entry.calls, persist, job.active);
              if (highlight && highlight !== true) {
                const fact = candidates[highlight.index];
                const facts = {
                  price: `có mức giá tốt (${fact.price.toLocaleString('vi-VN')} đ/tháng)`,
                  space: `có diện tích rộng rãi (${fact.space} m²)`,
                  distance: `gần điểm bạn cần đến nhất (${fact.distance} km đường thẳng)`,
                };
                answer = { mode: 'model', text: [answer.text, `Điểm đáng chú ý là căn ${highlight.index + 1} ${facts[highlight.reason]}.`].filter(Boolean).join(' ') };
              } else answer.mode = 'fallback';
            }
            const summaryBlock = [answer.text, state.notes.join(' ')].filter(Boolean).join('\n');
            const detailBlock = [comparison, draft].filter(Boolean).join('\n\n');
            answer.text = [summaryBlock, detailBlock].filter(Boolean).join('\n\n');
            return { text: answer.text };
          }
        }
      }, persist).catch(() => { throw new ServiceUnavailableException('Kế hoạch bị gián đoạn. Hãy thử lại.'); });
      const proposals: Proposal[] = [];
      if (selected && state.bookingSlotId) proposals.push({ action: 'book', listing_id: selected.id, slot_id: state.bookingSlotId });
      if (selected && draft) proposals.push({ action: 'send', listing_id: selected.id, message_body: redact(draft.replace(/^Tin nhắn nháp: /, '')) });
      const cardNotice = proposals.length > 1
        ? 'Bạn kiểm tra hai thẻ bên dưới và xác nhận riêng từng hành động nhé.'
        : proposals.length === 1
          ? 'Bạn kiểm tra thẻ xác nhận bên dưới trước khi thực hiện nhé.'
          : '';
      const answerText = [answer.text, cardNotice, state.question?.text].filter(Boolean).join('\n\n');
      const chatDetails = { question: state.question, selected_listing: state.selected, assumptions: state.assumptions,
        choice_turn: turn, planVersion: entry.plan.version };
      const messages = [
        { id: randomUUID(), sender: 'user', text: redact(state.text), turn, conversationId: id },
        { id: randomUUID(), sender: 'assistant', text: redact(answerText), turn, conversationId: id, searchResult: state.result, chatDetails },
      ];

      try {
        await this.db.$transaction(async (tx) => {
          // Don't publish a prepared result after a dataset replacement or a competing brief edit.
          await tx.$queryRaw`SELECT pg_advisory_xact_lock_shared(77180203)::text`;
          const revision = await tx.catalogueRevision.findUniqueOrThrow({ where: { singleton: true } });
          if (revision.version !== prepared.revision) obsolete = true;
          if (obsolete) throw new ConflictException('Bộ tin đã thay đổi. Hãy tìm lại.');
          await ensureUser(tx, actor);
          const latest = await readUserBrief(tx, actor, now);
          if (latest.version !== brief.version) obsolete = true;
          if (obsolete) throw new ConflictException('Tiêu chí đã thay đổi. Hãy thử lại.');
          const saved = changed ? await writeBrief(tx, actor, brief) : brief;
          const data = {
            lastResultIds: state.lastResultIds,
            selectedListingId: state.selectedListingId,
            pendingQuestion: state.nextPending
              ? JSON.parse(JSON.stringify({ ...state.nextPending, version: saved.version, planVersion: entry.plan.version })) as Prisma.InputJsonObject
              : Prisma.DbNull,
          };
          if (conversationId) await tx.conversation.update({ where: { id }, data });
          else await tx.conversation.create({ data: { id, userId: actor.id, ...data } });
          await tx.message.createMany({ data: messages });
          await createCards(tx, actor, { conversationId: id, turn, planVersion: entry.plan.version }, proposals, now);
          if (state.resumedPlanVersion) await resumeClarification(tx, state.resumedPlanVersion);
          await job.finish(state.commitment || state.drafting || state.question ? 'waiting' : answer.mode === 'fallback' ? 'fallback' : 'done', tx);
        });
      } catch (e) {
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')
          throw new ConflictException('Đã có tin mới. Hãy tải lại cuộc trò chuyện.');
        throw e;
      }
      return { conversationId: id, turn, mode: answer.mode, messages };
    } catch (error) {
      await job.finish(obsolete ? 'superseded' : 'error');
      if (obsolete && retry && !choiceId && job.active()) return this.send(actor, raw, false);
      throw error;
    }
  }
}
