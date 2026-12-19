import { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useLocation } from 'react-router-dom';
import { request } from '../../api';
import './plans.css';

type Config = { task_id: string; model: string; base_url: string; connected: boolean; run_id: string };
type Step = { id: string; goal: string; status: string; agent: string; depends_on: string[]; tokens_used: number; token_budget: number; duration_ms: number };
type Call = { call_id: string; subtask_id: string; input_tokens: number; cached_input_tokens: number; output_tokens: number; usage_source: string; status: string; retry_of: string | null; latency_ms: number };
type Turn = { turn: number; status: string; call_ids: string[]; plan: { version: number; resumes?: number; steps: Step[]; confirmation_results?: { card_id: string; action: 'book' | 'send'; status: string }[] } };
type Task = { task_id: string; calls: Call[]; turns: Turn[]; totals: { calls: number; total_tokens: number; cached_input_tokens: number } };
type Run = { run_id: string; model: string; provider_host: string; tasks: Task[] };
const statuses: Record<string, string> = {
  cancelled: 'Đã hủy', continued: 'Đã tiếp tục', done: 'Hoàn tất', waiting: 'Chờ xác nhận', error: 'Lỗi', fallback: 'Dùng kết quả dự phòng',
  running: 'Đang chạy', started: 'Đã gửi', pending: 'Đang chờ', superseded: 'Đã đổi đầu vào', success: 'Thành công',
};
function useRuns(live: boolean) {
  return useQuery({ queryKey: ['evaluation-runs'], queryFn: () => request<Run[]>('evaluation/runs'),
    refetchInterval: query => {
      const running = query.state.data?.some(run => run.tasks.some(task => task.turns.some(turn => turn.status === 'running')));
      return live || running ? 800 : 6000;
    } });
}

export function LivePlan() {
  const { data } = useRuns(true);
  const current = data?.[0]?.tasks.flatMap(task => task.turns).filter(t => t.status === 'running').at(-1);
  return <Link to="/evaluation/plans" className="chat-brief-link">
    {current?.plan.steps.filter(step => step.status === 'running').map(step => step.goal).join(' · ') || 'Đang lập kế hoạch…'}
  </Link>;
}

function Settings({ config }: { config: Config }) {
  const client = useQueryClient();
  const form = useRef<HTMLFormElement>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(action: string) {
    const data = new FormData(form.current!);
    const key = form.current!.querySelector<HTMLInputElement>('input[type=password]')!;
    key.value = '';
    setBusy(true);
    setMessage('');
    try {
      if (action === 'probe') {
        const result = await request<{ ok: boolean }>('evaluation/probe', {});
        setMessage(result.ok ? 'Kết nối thành công' : 'Kết nối thất bại. Kiểm tra URL, model và khóa.');
      } else {
        const body = action === 'task' ? { task_id: data.get('task_id') } :
          action === 'model' ? Object.fromEntries(data) : {};
        const next = await request<Config>('evaluation/' + action, body);
        client.setQueryData(['model-settings'], next);
        setMessage(action === 'clear-key' ? 'Đã xóa khóa' : 'Đã lưu');
      }
    } catch (error) { setMessage((error as Error).message); }
    finally {
      setBusy(false);
      client.invalidateQueries({ queryKey: ['evaluation-runs'] });
    }
  }
  return <form ref={form} className="plan-box" onSubmit={event => { event.preventDefault(); void submit('model'); }}>
    <h2>Cài đặt model</h2>
    <fieldset disabled={busy} key={config.run_id}>
      <label>Mã nhiệm vụ<input name="task_id" required defaultValue={config.task_id} /></label>
      <button type="button" onClick={() => submit('task')}>Lưu mã</button>
      <label>Base URL<input name="base_url" type="url" required defaultValue={config.base_url} placeholder="https://api.example.com/v1" /></label>
      <label>Model<input name="model" required defaultValue={config.connected ? config.model : ''} /></label>
      <label>API Key<input name="key" type="password" required autoComplete="off" placeholder={config.connected ? '••••••••' : 'Nhập khóa'} /></label>
      <button className="primary">Lưu cấu hình</button>
      <button type="button" disabled={!config.connected} onClick={() => submit('probe')}>Kiểm tra kết nối</button>
      <button type="button" disabled={!config.connected} onClick={() => submit('clear-key')}>Xóa khóa</button>
    </fieldset>
    <p role="status">{busy ? 'Đang xử lý…' : message}</p>
    <small>{config.connected ? 'Đang dùng ' + config.model + ' · ' + config.base_url : 'Đang dùng mock'} · {config.task_id}</small>
  </form>;
}

function Execution({ turn, calls }: { turn: Turn; calls: Call[] }) {
  const { steps, version } = turn.plan;
  const total = steps.reduce((n, s) => n + s.tokens_used, 0);
  const limit = steps.reduce((n, s) => n + s.token_budget, 0);
  return <details open className="execution">
    <summary>{turn.turn ? 'Lượt ' + turn.turn : 'Kiểm tra kết nối'} · v{version} · {statuses[turn.status]} · {total}/{limit} token</summary>
    {turn.plan.resumes && <small>Tiếp tục kế hoạch v{turn.plan.resumes}</small>}
    {steps.map(s => <div className="plan-step" key={s.id}>
      <div><strong>{s.goal}</strong><small>{s.agent} / {s.id} {s.depends_on.length ? ' ← ' + s.depends_on.join(', ') : ''}</small></div>
      <div>{statuses[s.status]}<small>{s.tokens_used}/{s.token_budget} token · {s.duration_ms} ms</small></div>
    </div>)}
    {turn.plan.confirmation_results?.map(r => <p key={r.card_id}>{r.action === 'book' ? 'Đã đặt lịch' : 'Đã gửi tin mô phỏng'}<small>Thẻ {r.card_id} · 0 token</small></p>)}
    {calls.filter(c => turn.call_ids.includes(c.call_id)).map(c => <p key={c.call_id}>{c.subtask_id} · {statuses[c.status]} · {c.input_tokens} vào ({c.cached_input_tokens} cache) + {c.output_tokens} ra · {c.usage_source} · {c.latency_ms} ms
      <small>{c.call_id} {c.retry_of && '↩ ' + c.retry_of}</small></p>)}
  </details>;
}

function download(run: Run) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(run, null, 2)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'gofind-' + run.run_id + '.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function PlansPage({ chatPath }: { chatPath: string }) {
  const settings = useQuery({ queryKey: ['model-settings'], queryFn: () => request<Config>('evaluation/model') });
  const logs = useRuns(false);
  const version = Number(useLocation().hash.slice(1));
  const [selection, setSelection] = useState('');
  const runs = logs.data ?? [];
  const run = runs.find(r => r.run_id === selection) ?? runs.find(r => r.tasks.some(t => t.turns.some(e => e.plan.version === version))) ?? runs[0];
  return <main className="plans-page">
    <Link to={chatPath}>← Quay lại trò chuyện</Link>
    <h1>Kế hoạch và token</h1>
    <div className="plans-grid">
      <section>{settings.data && <Settings config={settings.data} />}</section>
      <section className="plan-box">
        <h2>Nhật ký thực thi</h2>
        {(settings.isError || logs.isError) && <p role="alert">Không tải được dữ liệu đánh giá.</p>}
        {run ? <>
          <select aria-label="Lần đánh giá" value={run.run_id} onChange={event => setSelection(event.target.value)}>
            {runs.map(r => <option key={r.run_id} value={r.run_id}>{r.model} · {r.provider_host} · {r.run_id.slice(0, 8)}</option>)}
          </select>
          <button onClick={() => download(run)}>Xuất JSON</button>
          {run.tasks.map(task => {
            const agents = new Map<string, number>();
            for (const s of task.turns.flatMap(t => t.plan.steps)) {
              const name = s.agent + '/' + s.id;
              agents.set(name, (agents.get(name) ?? 0) + s.tokens_used);
            }
            return <section key={task.task_id}>
              <h3>{task.task_id} · {task.totals.calls} lần gọi · {task.totals.total_tokens} token</h3>
              <small>{Array.from(agents, ([name, n]) => name + ' ' + n).join(' · ')}</small>
              {task.turns.slice().reverse().map(t => <div key={t.plan.version} className={t.plan.version === version ? 'focused-plan' : ''}><Execution turn={t} calls={task.calls} /></div>)}
            </section>;
          })}
        </> : <p>Gửi tin nhắn hoặc kiểm tra kết nối để xem nhật ký.</p>}
      </section>
    </div>
  </main>;
}
