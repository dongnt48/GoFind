import { Annotation, END, START, StateGraph } from '@langchain/langgraph';
import { z } from 'zod';

const rentalFact = z.object({ id: z.string(), price_vnd: z.int().positive(), distance_km: z.number().nonnegative().nullable(), size_m2: z.number().positive() });
const definitions = {
  prepare: ['Đọc Brief, giải nghĩa yêu cầu và tra dữ liệu phù hợp', 'prepare', z.object({ listings: z.array(rentalFact), selected_id: z.string().nullable(), question: z.string().nullable() })],
  search: ['Kiểm tra tin active và lưu thứ tự thẻ', 'catalogue.verify', z.object({ listings: z.array(rentalFact) })],
  select: ['Kiểm tra căn đang chọn và trạng thái tin', 'catalogue.active', z.object({ selected_id: z.string().min(1) })],
  compare: ['So sánh giá và khoảng cách đã tính', 'compare', z.object({ text: z.string() })],
  slots: ['Đối chiếu khung giờ xem còn mở', 'calendar.read', z.object({ available: z.int().nonnegative() })],
  draft: ['Soạn nháp theo căn đã chọn', 'draft', z.object({ text: z.string().min(1) })],
  clarify: ['Kiểm tra câu hỏi và các lựa chọn', 'clarify', z.object({ question: z.string().min(1) })],
  compose: ['Tổng hợp kết quả và điểm đáng chú ý', 'compose', z.object({ text: z.string() })],
  probe: ['Kiểm tra phản hồi JSON của model', 'probe', z.object({ ok: z.boolean() })],
  commit_action: ['Thực hiện cam kết đã xác nhận', 'business.commit_action', z.object({ committed: z.literal(true) })],
  confirm: ['Chờ xác nhận trước khi đặt lịch hoặc gửi tin', 'wait', z.object({ waiting: z.literal(true) })],
} as const;
export type StepId = keyof typeof definitions;
export function step(id: StepId, depends_on: StepId[], model = false) {
  const [goal, tool, schema] = definitions[id];
  const calls = model ? (id === 'probe' ? 1 : 2) : 0;
  const budget = { input_tokens: calls * 4096, output_tokens: calls * 256, calls, time_ms: calls ? calls * 20000 : 9000 };
  return {
    id, goal, agent: model ? 'assistant' : 'code', allowed_tools: [tool], depends_on,
    inputs: id === 'commit_action' ? ['confirmed_card'] : id === 'probe' ? ['model_config'] : id === 'prepare' ? ['brief', 'turn', 'catalogue', 'conversation'] :
      [...new Set(['prepare.output', ...depends_on.map(dep => dep + '.output')])],
    output_schema: z.toJSONSchema(schema), done_when: 'validate:' + id,
    budget, needs_confirmation: id === 'confirm',
    on_failure: { retries: Math.max(0, calls - 1), fallback: model ? 'deterministic' : 'stop',
      replan: 'brief_or_catalogue_changed', ask_when: 'required_input_missing' },
    status: 'pending', tokens_used: 0, token_budget: budget.input_tokens + budget.output_tokens,
    duration_ms: 0,
  };
}
type Step = ReturnType<typeof step>;
export function levels(steps: Step[]) {
  const done = new Set<StepId>();
  const groups: StepId[][] = [];
  if (new Set(steps.map(s => s.id)).size !== steps.length) throw new Error('Duplicate step');
  for (const item of steps) {
    if (!Object.hasOwn(definitions, item.id) || item.allowed_tools.length !== 1 ||
        item.allowed_tools[0] !== definitions[item.id][1] || item.done_when !== 'validate:' + item.id)
      throw new Error('Invalid tool or condition');
  }
  while (done.size < steps.length) {
    const ready = steps.filter(s => !done.has(s.id) && s.depends_on.every(dep => done.has(dep))).map(s => s.id);
    if (!ready.length) throw new Error('Missing dependency or cycle');
    groups.push(ready);
    ready.forEach(id => done.add(id));
  }
  return groups;
}
export function validateOutput(id: StepId, result: unknown) {
  return definitions[id][2].parse(result);
}

export function plan(steps: Step[], version: number, resumes?: number) {
  const groups = levels(steps);
  const budget = { input_tokens: 0, output_tokens: 0, calls: 0, time_ms: 0 };
  for (const item of steps) {
    for (const key of Object.keys(budget) as (keyof typeof budget)[]) budget[key] += item.budget[key];
  }
  return { version, resumes, steps, budget, parallel: groups.filter(group => group.length > 1),
    joins: steps.filter(s => s.depends_on.length > 1).map(s => s.id),
    near_limit: 'Dừng gọi model, trả dữ liệu đã kiểm tra bằng code',
    risks: ['Giá hoặc lịch thay đổi', 'Kết quả model sai schema', 'Cam kết cần xác nhận'],
    replan_when: 'Brief hoặc bộ tin thay đổi trước khi lưu lượt' };
}

export async function execute(steps: Step[], run: (step: Step) => Promise<unknown>, save: () => Promise<void>) {
  const groups = levels(steps).map(group => group.filter(id => steps.find(s => s.id === id)?.status === 'pending')).filter(group => group.length);
  const state = Annotation.Root({ index: Annotation<number>() });
  const graph = new StateGraph(state).addNode('ready', async ({ index }) => {
    const batch = steps.filter(s => groups[index].includes(s.id));
    for (const item of batch) item.status = 'running';
    await save();
    await Promise.all(batch.map(async item => {
      const start = Date.now();
      try {
        validateOutput(item.id, await run(item));
        if (Date.now() - start > item.budget.time_ms) throw new Error('Step timeout');
        if (item.status === 'running') item.status = item.needs_confirmation ? 'waiting' : 'done';
      } catch {
        item.status = 'error';
      } finally {
        item.duration_ms = Date.now() - start;
      }
    }));
    await save();
    if (batch.some(s => s.status === 'error')) throw new Error('Plan stopped');
    return { index: index + 1 };
  }).addEdge(START, 'ready').addConditionalEdges('ready', ({ index }) => index < groups.length ? 'ready' : END).compile();
  await graph.invoke({ index: 0 });
}
