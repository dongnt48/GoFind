import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { step } from './graph';

export type Connection = { base_url: string; model: string; key: string };
const tokens = z.int().nonnegative();
export const callSchema = z.object({
  call_id: z.uuid(), turn: tokens, agent: z.string(), subtask_id: z.string(), purpose: z.string(),
  input_tokens: tokens, cached_input_tokens: tokens, output_tokens: tokens,
  usage_source: z.enum(['estimated', 'provider']), retry_of: z.uuid().nullable(),
  latency_ms: tokens, status: z.enum(['started', 'success', 'error']),
});
export type Call = z.infer<typeof callSchema>;
const usage = z.object({
  prompt_tokens: tokens, completion_tokens: tokens,
  prompt_cache_hit_tokens: tokens.nullish(),
  prompt_tokens_details: z.object({ cached_tokens: tokens.nullish() }).nullish(),
});
const pick = z.strictObject({ index: z.int().nonnegative(), reason: z.enum(['price', 'distance', 'space']) });
export type PickResult = z.infer<typeof pick>;
type Candidate = { price: number; distance: number | null; space: number };
const estimate = (text: string) => Math.ceil(Buffer.byteLength(text) / 3);
function parseJsonPayload(raw: unknown) {
  if (typeof raw !== 'string') throw new Error();
  const stripped = raw.trim().replace(/^```(?:json)?\s*|\s*```$/gi, '').trim();
  return JSON.parse(stripped);
}

export async function complete(connection: Connection, item: ReturnType<typeof step>, turn: number,
  candidates: Candidate[], calls: Call[], save: () => Promise<void>, active: () => boolean) {
  const probe = item.id === 'probe';
  const useMaxCompletion = /^(?:o[134]\b|o[134]-|gpt-5)/i.test(connection.model);
  const tokenLimit = useMaxCompletion ? 256 : 128;
  const schema = z.toJSONSchema(pick);
  const body = JSON.stringify({
    model: connection.model, stream: false,
    ...(useMaxCompletion ? { max_completion_tokens: tokenLimit } : { max_tokens: tokenLimit }),
    messages: [{ role: 'user', content: probe ? 'Return JSON {"ok":true}.' :
      'Choose one rental highlight. Use zero-based index and its best measurable attribute. ' + JSON.stringify(candidates) }],
    ...(probe ? { response_format: { type: 'json_object' } } : {
      tools: [{ type: 'function', function: { name: 'highlight', description: 'Pick one verified rental fact',
        parameters: { type: 'object', properties: schema.properties, required: schema.required, additionalProperties: false } } }],
      tool_choice: { type: 'function', function: { name: 'highlight' } },
    }),
  });
  const start = Date.now();
  let retry: string | null = null;
  for (let attempt = 0; attempt < item.budget.calls; attempt++) {
    const remaining = item.budget.time_ms - (Date.now() - start) - 200;
    if (remaining < 200 || !active() || calls.reduce((sum, c) => sum + c.input_tokens, 0) + Buffer.byteLength(body) > item.budget.input_tokens ||
        calls.reduce((sum, c) => sum + c.output_tokens, 0) + tokenLimit > item.budget.output_tokens) break;
    const record: Call = {
      call_id: randomUUID(), turn, agent: item.agent, subtask_id: item.id, purpose: probe ? 'connection' : 'highlight',
      retry_of: retry, input_tokens: estimate(body), cached_input_tokens: 0, output_tokens: 0,
      latency_ms: 0, status: 'started', usage_source: 'estimated',
    };
    calls.push(record);
    await save();
    if (!active()) { calls.pop(); break; }
    const sent = Date.now();
    let retryable = true;
    try {
      const response = await fetch(connection.base_url + '/chat/completions', {
        method: 'POST', body, redirect: 'manual', signal: AbortSignal.timeout(Math.min(18000, remaining)),
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + connection.key },
      });
      retryable = response.ok || response.status === 429 || response.status >= 500;
      const data = await response.json();
      const stats = usage.safeParse(data?.usage);
      const message = data?.choices?.[0]?.message;
      if (stats.success) {
        record.input_tokens = stats.data.prompt_tokens;
        record.cached_input_tokens = Math.min(
          stats.data.prompt_tokens,
          stats.data.prompt_tokens_details?.cached_tokens ?? stats.data.prompt_cache_hit_tokens ?? 0,
        );
        record.output_tokens = stats.data.completion_tokens;
        record.usage_source = 'provider';
      } else record.output_tokens = message ? estimate(JSON.stringify(message)) : 0;
      if (!response.ok || !active()) throw new Error();
      if (probe) {
        z.strictObject({ ok: z.literal(true) }).parse(parseJsonPayload(message?.content));
        record.status = 'success';
        return true;
      }
      const tool = message?.tool_calls?.[0]?.function;
      if (message?.tool_calls?.length !== 1 || tool?.name !== 'highlight') throw new Error();
      const result = pick.parse(parseJsonPayload(tool.arguments));
      if (candidates[result.index]?.[result.reason] == null) throw new Error();
      record.status = 'success';
      return result;
    } catch {
      record.status = 'error';
      retry = record.call_id;
      if (!retryable) break;
    } finally {
      record.latency_ms = Date.now() - sent;
      item.tokens_used += record.input_tokens + record.output_tokens;
      await save();
    }
  }
  item.status = 'fallback';
  return false;
}
