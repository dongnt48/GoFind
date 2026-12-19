import { BadRequestException, Body, Controller, Get, Injectable, Post, Req, Res } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import type { Request, Response } from 'express';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { browserUser, redact } from '../../privacy';
import { callSchema, complete, type Call, type Connection } from './provider';
import { execute, plan, step } from './graph';

const label = z.string().trim().min(1).max(120).regex(/^[\w.\-/:]+$/).refine(value => redact(value) === value);
const modelLabel = z.string().trim().min(1).max(120).regex(/^[\w.\-/:@+ ]+$/).refine(value => redact(value) === value);
const keySchema = z.string().regex(/^[!-~]{1,2000}$/);
const settings = z.strictObject({
  task_id: label,
  base_url: z.string().max(500),
  model: modelLabel,
  key: z.union([keySchema, z.literal('')]).optional(),
});
type Session = { run_id: string; task_id: string; connection?: Connection };
type Entry = {
  run_id: string; model: string; provider_host: string; task_id: string; turn: number;
  conversation_id: string; duration_ms: number; status: string; plan: ReturnType<typeof plan>; calls: Call[];
};
const count = z.int().nonnegative();
export const exportSchema = z.object({
  run_id: z.string(), model: z.string(), provider_host: z.string(),
  tasks: z.array(z.object({
    task_id: z.string(), duration_ms: count, plan: z.object({ steps: z.array(z.object({ id: z.string() })) }),
    subtasks: z.array(z.object({ id: z.string(), status: z.string(), tokens_used: count, token_budget: count })),
    calls: z.array(callSchema), totals: z.object({ calls: count, input_tokens: count, output_tokens: count, total_tokens: count }),
  })),
});

function report(entries: Entry[]) {
  const { run_id, model, provider_host } = entries[0];
  const tasks = Array.from(new Set(entries.map(e => e.task_id)), task_id => {
    const turns = entries.filter(e => e.task_id === task_id);
    const calls = turns.flatMap(e => e.calls);
    const subtasks = turns.flatMap(e => e.plan.steps.map(({ id, status, tokens_used, token_budget }) =>
      ({ id, status, tokens_used, token_budget, turn: e.turn, version: e.plan.version })));
    const input_tokens = calls.reduce((n, c) => n + c.input_tokens, 0);
    const output_tokens = calls.reduce((n, c) => n + c.output_tokens, 0);
    return { task_id, duration_ms: turns.reduce((n, e) => n + e.duration_ms, 0),
      plan: turns.at(-1)!.plan,
      turns: turns.map(({ turn, status, duration_ms, conversation_id, plan, calls }) =>
        ({ turn, status, duration_ms, conversation_id, plan, call_ids: calls.map(c => c.call_id) })),
      subtasks, calls,
      totals: { calls: calls.length, input_tokens, output_tokens, total_tokens: input_tokens + output_tokens,
        cached_input_tokens: calls.reduce((n, c) => n + c.cached_input_tokens, 0) } };
  });
  const data = { run_id, model, provider_host, tasks };
  exportSchema.parse(data);
  return data;
}

@Injectable()
export class Evaluation {
  private sessions = new Map<string, Session>();
  private db = new PrismaClient();
  onModuleDestroy() { return this.db.$disconnect(); }

  session(browser: string): Session {
    let current = this.sessions.get(browser);
    if (!current) {
      current = { run_id: randomUUID(), task_id: 'T1' };
      this.sessions.set(browser, current);
    }
    return current;
  }

  publicSettings(browser: string) {
    const { run_id, task_id, connection } = this.session(browser);
    return { run_id, task_id, base_url: connection?.base_url ?? '', model: connection?.model ?? 'mock', connected: !!connection };
  }

  configure(browser: string, body: unknown) {
    const parsed = settings.safeParse(body);
    if (!parsed.success) throw new BadRequestException('Kiểm tra URL, tên model, mã nhiệm vụ và khóa.');
    const { task_id, model, base_url } = parsed.data;
    const url = URL.parse(base_url);
    if (!url || (url.protocol !== 'https:' && !(url.protocol === 'http:' &&
        ['localhost', '127.0.0.1', 'host.docker.internal', '[::1]'].includes(url.hostname))) ||
        url.username || url.password || url.search || url.hash || redact(url.href) !== url.href)
      throw new BadRequestException('Dùng HTTPS hoặc HTTP cục bộ, bỏ thông tin đăng nhập và tham số URL.');
    const normalizedBaseUrl = url.href.replace(/\/+$/, '').replace(/\/chat\/completions$/i, '');
    const existing = this.session(browser).connection;
    let key = parsed.data.key ?? '';
    if (!key) {
      if (!existing) throw new BadRequestException('Hãy nhập API Key cho lần kết nối đầu tiên.');
      if (existing.base_url !== normalizedBaseUrl) {
        throw new BadRequestException('Đổi Base URL cần nhập lại API Key để không gửi khóa cũ sang đích khác.');
      }
      key = existing.key;
    }
    if ([model, task_id, url.href].some(value => value.includes(key))) {
      throw new BadRequestException('Kiểm tra URL, tên model, mã nhiệm vụ và khóa.');
    }
    this.sessions.set(browser, { task_id, run_id: randomUUID(), connection: {
      key, model, base_url: normalizedBaseUrl,
    } });
    return this.publicSettings(browser);
  }

  task(browser: string, body: unknown) {
    const parsed = z.strictObject({ task_id: label }).safeParse(body);
    const session = this.session(browser);
    if (!parsed.success || (session.connection && parsed.data.task_id.includes(session.connection.key)))
      throw new BadRequestException('Mã nhiệm vụ không hợp lệ.');
    session.task_id = parsed.data.task_id;
    return this.publicSettings(browser);
  }

  clear(browser: string) {
    this.sessions.set(browser, { task_id: this.session(browser).task_id, run_id: randomUUID() });
    return this.publicSettings(browser);
  }

  resetAll() {
    this.sessions.clear();
  }

  async logs(browser: string) {
    const rows = await this.db.$queryRaw<{snapshot: Entry}[]>`SELECT snapshot FROM business.execution_log WHERE browser_id = ${browser} ORDER BY sequence`;
    const runs = new Map<string, Entry[]>();
    for (const { snapshot } of rows) {
      if (!runs.has(snapshot.run_id)) runs.set(snapshot.run_id, []);
      runs.get(snapshot.run_id)!.push(snapshot);
    }
    return Array.from(runs.values(), report).reverse();
  }

  async begin(browser: string, conversation_id: string, turn: number, steps: ReturnType<typeof step>[]) {
    const { connection, task_id, run_id } = this.session(browser);
    const started = Date.now();
    const entry: Entry = {
      run_id, task_id, model: connection?.model ?? 'mock',
      provider_host: connection ? new URL(connection.base_url).host : 'local',
      conversation_id, turn, duration_ms: 0, status: 'running', plan: plan(steps, 1), calls: [],
    };
    const [row] = await this.db.$queryRaw<{sequence: bigint}[]>`INSERT INTO business.execution_log(browser_id, snapshot)
      VALUES (${browser}, ${JSON.stringify(entry)}::jsonb) RETURNING sequence`;
    const version = Number(row.sequence);
    entry.plan.version = version;
    async function save(db: import('@prisma/client').Prisma.TransactionClient) {
      entry.duration_ms = Date.now() - started;
      await db.$executeRaw`UPDATE business.execution_log SET snapshot = ${JSON.stringify(entry)}::jsonb WHERE sequence = ${row.sequence}`;
    }
    const persist = () => save(this.db);
    return {
      entry, persist, connection,
      active: () => this.session(browser).run_id === run_id,
      finish: async (status: string, tx?: import('@prisma/client').Prisma.TransactionClient) => {
        entry.status = status;
        if (tx) await save(tx);
        else await persist();
      },
    };
  }

  async probe(browser: string) {
    if (!this.session(browser).connection) throw new BadRequestException('Hãy nhập khóa trước.');
    const job = await this.begin(browser, randomUUID(), 0, [step('probe', [], true)]);
    if (!job.connection) {
      await job.finish('error');
      throw new BadRequestException('Hãy nhập khóa trước.');
    }
    const connection = job.connection;
    let ok = false;
    await execute(job.entry.plan.steps, async item => {
      ok = await complete(connection, item, 0, [], job.entry.calls, job.persist, job.active) === true;
      if (!ok) item.status = 'error';
      return { ok };
    }, job.persist).catch(() => { ok = false; });
    await job.finish(ok ? 'done' : 'error');
    return { ok };
  }
}

@Controller('api/evaluation')
export class EvaluationController {
  constructor(private readonly evaluation: Evaluation) {}
  @Get('model')
  read(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return this.evaluation.publicSettings(browserUser(req, res));
  }
  @Post('model')
  configure(@Req() req: Request, @Res({ passthrough: true }) res: Response, @Body() body: unknown) {
    return this.evaluation.configure(browserUser(req, res), body);
  }
  @Post('task')
  task(@Req() req: Request, @Res({ passthrough: true }) res: Response, @Body() body: unknown) {
    return this.evaluation.task(browserUser(req, res), body);
  }
  @Post('clear-key')
  clear(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return this.evaluation.clear(browserUser(req, res));
  }
  @Post('probe')
  probe(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return this.evaluation.probe(browserUser(req, res));
  }
  @Get('runs')
  logs(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return this.evaluation.logs(browserUser(req, res));
  }
}
