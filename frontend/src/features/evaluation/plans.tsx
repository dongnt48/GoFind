import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download, SlidersHorizontal } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { request } from '../../api';
import { useModelSettings } from './model-page';
import './plans.css';

type Budget = { input_tokens: number; output_tokens: number; calls: number; time_ms: number };
type Step = {
  id: string;
  goal: string;
  status: string;
  agent: string;
  allowed_tools?: string[];
  inputs?: string[];
  output_schema?: Record<string, unknown>;
  depends_on: string[];
  done_when?: string;
  budget?: Budget;
  needs_confirmation?: boolean;
  on_failure?: { retries: number; fallback: string; replan: string; ask_when: string };
  tokens_used: number;
  token_budget: number;
  duration_ms: number;
};
type Call = {
  call_id: string;
  turn: number;
  agent: string;
  subtask_id: string;
  purpose: string;
  input_tokens: number;
  cached_input_tokens: number;
  output_tokens: number;
  usage_source: string;
  status: string;
  retry_of: string | null;
  latency_ms: number;
};
type Turn = {
  turn: number;
  status: string;
  duration_ms?: number;
  conversation_id?: string;
  call_ids: string[];
  plan: {
    version: number;
    resumes?: number;
    budget?: Budget;
    parallel?: string[][];
    joins?: string[];
    near_limit?: string;
    risks?: string[];
    replan_when?: string;
    steps: Step[];
    confirmation_results?: { card_id: string; action: 'book' | 'send'; status: string }[];
  };
};
type Task = {
  task_id: string;
  duration_ms?: number;
  calls: Call[];
  turns: Turn[];
  totals: { calls: number; input_tokens?: number; output_tokens?: number; total_tokens: number; cached_input_tokens: number };
};
type Run = { run_id: string; model: string; provider_host: string; tasks: Task[] };

const statuses: Record<string, string> = {
  cancelled: 'Đã hủy',
  continued: 'Đã tiếp tục',
  done: 'Hoàn tất',
  waiting: 'Chờ xác nhận',
  error: 'Lỗi',
  fallback: 'Dùng kết quả dự phòng',
  running: 'Đang chạy',
  started: 'Đã gửi',
  pending: 'Đang chờ',
  superseded: 'Đã đổi đầu vào',
  success: 'Thành công',
};

function useRuns(live: boolean) {
  return useQuery({
    queryKey: ['evaluation-runs'],
    queryFn: () => request<Run[]>('evaluation/runs'),
    refetchInterval: (query) => {
      const running = query.state.data?.some((run) =>
        run.tasks.some((task) => task.turns.some((turn) => turn.status === 'running')),
      );
      return live || running ? 800 : 6000;
    },
  });
}

export function LivePlan() {
  const { data } = useRuns(true);
  const current = data?.[0]?.tasks
    .flatMap((task) => task.turns)
    .filter((t) => t.status === 'running')
    .at(-1);
  return (
    <Link to="/evaluation/plans" className="chat-brief-link">
      {current?.plan.steps
        .filter((step) => step.status === 'running')
        .map((step) => step.goal)
        .join(' · ') || 'Đang lập kế hoạch…'}
    </Link>
  );
}

function Execution({ turn, calls }: { turn: Turn; calls: Call[] }) {
  const { plan } = turn;
  const { steps, version } = plan;
  const total = steps.reduce((n, s) => n + s.tokens_used, 0);
  const limit = steps.reduce((n, s) => n + s.token_budget, 0);
  const turnCalls = calls.filter((c) => turn.call_ids.includes(c.call_id));
  return (
    <details open className="execution">
      <summary>
        {turn.turn ? 'Lượt ' + turn.turn : 'Kiểm tra kết nối'} · Kế hoạch v{version} · {statuses[turn.status] ?? turn.status} · {total}/{limit} token
        {turn.duration_ms !== undefined && ` · ${turn.duration_ms} ms`}
      </summary>
      {plan.resumes && <small>Tiếp tục từ kế hoạch v{plan.resumes}</small>}

      <div className="plan-meta-grid">
        {plan.budget && (
          <div>
            <span>Ngân sách tổng:</span> {plan.budget.input_tokens} vào / {plan.budget.output_tokens} ra · {plan.budget.calls} call · {plan.budget.time_ms} ms
          </div>
        )}
        {!!plan.parallel?.length && (
          <div>
            <span>Nhánh song song:</span> {plan.parallel.map((group) => `[${group.join(', ')}]`).join(' · ')}
          </div>
        )}
        {!!plan.joins?.length && (
          <div>
            <span>Điểm đồng bộ:</span> {plan.joins.join(', ')}
          </div>
        )}
        {plan.near_limit && (
          <div>
            <span>Khi sắp vượt:</span> {plan.near_limit}
          </div>
        )}
        {!!plan.risks?.length && (
          <div>
            <span>Rủi ro:</span> {plan.risks.join(' · ')}
          </div>
        )}
        {plan.replan_when && (
          <div>
            <span>Lập lại kế hoạch khi:</span> {plan.replan_when}
          </div>
        )}
      </div>

      <div className="log-table-scroll">
        <table className="log-table log-single-line">
          <thead>
            <tr>
              <th>Bước ID</th>
              <th>Mục tiêu</th>
              <th>Agent</th>
              <th>Allowed tools</th>
              <th>Depends on</th>
              <th>Inputs</th>
              <th>Done when</th>
              <th>Xác nhận</th>
              <th>Ngân sách (In / Out / Calls / Time)</th>
              <th>On failure</th>
              <th>Output schema</th>
              <th>Token đã dùng</th>
              <th>Thời gian</th>
              <th>Trạng thái</th>
            </tr>
          </thead>
          <tbody>
            {steps.map((s) => (
              <tr key={s.id}>
                <td><code>{s.id}</code></td>
                <td className="log-ellipsis" title={s.goal}><strong>{s.goal}</strong></td>
                <td><code>{s.agent}</code></td>
                <td><code>{s.allowed_tools?.join(', ') || '—'}</code></td>
                <td>{s.depends_on.length ? s.depends_on.join(', ') : '—'}</td>
                <td className="log-ellipsis" title={s.inputs?.join(', ') || ''}>{s.inputs?.join(', ') || '—'}</td>
                <td><code>{s.done_when || '—'}</code></td>
                <td>{s.needs_confirmation ? 'Có' : 'Không'}</td>
                <td>
                  {s.budget
                    ? `${s.budget.input_tokens} / ${s.budget.output_tokens} / ${s.budget.calls} / ${s.budget.time_ms} ms`
                    : '—'}
                </td>
                <td
                  className="log-ellipsis"
                  title={s.on_failure ? `retries=${s.on_failure.retries}, fallback=${s.on_failure.fallback}, replan=${s.on_failure.replan}, ask_when=${s.on_failure.ask_when}` : ''}
                >
                  {s.on_failure
                    ? `retries=${s.on_failure.retries}, fallback=${s.on_failure.fallback}, replan=${s.on_failure.replan}, ask=${s.on_failure.ask_when}`
                    : '—'}
                </td>
                <td>
                  {s.output_schema ? (
                    <details className="step-schema">
                      <summary>Xem JSON</summary>
                      <pre>{JSON.stringify(s.output_schema, null, 2)}</pre>
                    </details>
                  ) : '—'}
                </td>
                <td>{s.tokens_used}/{s.token_budget}</td>
                <td>{s.duration_ms} ms</td>
                <td>
                  <span className={'step-badge status-' + s.status}>{statuses[s.status] ?? s.status}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {!!turnCalls.length && (
        <div className="log-table-scroll">
          <table className="log-table log-single-line calls-table">
            <thead>
              <tr>
                <th>Call ID</th>
                <th>Retry of</th>
                <th>Turn</th>
                <th>Agent</th>
                <th>Subtask</th>
                <th>Mục đích</th>
                <th>Token vào</th>
                <th>Cached</th>
                <th>Token ra</th>
                <th>Nguồn usage</th>
                <th>Độ trễ</th>
                <th>Trạng thái</th>
              </tr>
            </thead>
            <tbody>
              {turnCalls.map((c) => (
                <tr key={c.call_id}>
                  <td><code>{c.call_id}</code></td>
                  <td>{c.retry_of ? <code>{c.retry_of}</code> : '—'}</td>
                  <td>{c.turn}</td>
                  <td><code>{c.agent}</code></td>
                  <td><code>{c.subtask_id}</code></td>
                  <td>{c.purpose}</td>
                  <td>{c.input_tokens}</td>
                  <td>{c.cached_input_tokens}</td>
                  <td>{c.output_tokens}</td>
                  <td><code>{c.usage_source}</code></td>
                  <td>{c.latency_ms} ms</td>
                  <td>
                    <span className={'step-badge status-' + c.status}>{statuses[c.status] ?? c.status}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {plan.confirmation_results?.map((r) => (
        <p className="plan-call-log" key={r.card_id}>
          {r.action === 'book' ? 'Đã đặt lịch hẹn' : 'Đã gửi tin mô phỏng'} · Thẻ {r.card_id} · status: {r.status} · 0 token
        </p>
      ))}
    </details>
  );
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
  const settings = useModelSettings();
  const logs = useRuns(false);
  const version = Number(useLocation().hash.slice(1));
  const [selection, setSelection] = useState('');
  const runs = logs.data ?? [];
  const run =
    runs.find((r) => r.run_id === selection) ??
    runs.find((r) => r.tasks.some((t) => t.turns.some((e) => e.plan.version === version))) ??
    runs[0];

  return (
    <main className="plans-page">
      <div className="plans-topbar">
        <Link to={chatPath}>← Quay lại trò chuyện</Link>
        <Link className="plans-settings-link" to="/evaluation/model">
          <SlidersHorizontal size={15} />
          {settings.data
            ? `${settings.data.connected ? settings.data.model : 'Chế độ mock'} · Mã ${settings.data.task_id} · Cài đặt model`
            : 'Cài đặt model'}
        </Link>
      </div>

      <h1>Nhật ký thực thi &amp; Kế hoạch nhiệm vụ</h1>

      <section className="plan-box">
        {logs.isError && <p role="alert">Không tải được nhật ký thực thi.</p>}
        {run ? (
          <>
            <div className="plans-toolbar">
              <label className="plans-run-picker">
                <span>Đợt đánh giá (Run):</span>
                <select
                  aria-label="Lần đánh giá"
                  value={run.run_id}
                  onChange={(event) => setSelection(event.target.value)}
                >
                  {runs.map((r) => (
                    <option key={r.run_id} value={r.run_id}>
                      {r.model} · {r.provider_host} · {r.run_id.slice(0, 8)}
                    </option>
                  ))}
                </select>
              </label>
              <button type="button" className="primary" onClick={() => download(run)}>
                <Download size={15} /> Xuất nhật ký JSON
              </button>
            </div>

            {run.tasks.map((task) => {
              const agents = new Map<string, number>();
              for (const s of task.turns.flatMap((t) => t.plan.steps)) {
                const name = s.agent + '/' + s.id;
                agents.set(name, (agents.get(name) ?? 0) + s.tokens_used);
              }
              return (
                <section className="task-group" key={task.task_id}>
                  <h3>
                    Nhiệm vụ {task.task_id} · {task.totals.calls} lần gọi model · {task.totals.total_tokens} token
                    {task.totals.input_tokens !== undefined && ` (${task.totals.input_tokens} vào / ${task.totals.output_tokens} ra, ${task.totals.cached_input_tokens} cached)`}
                    {task.duration_ms !== undefined && ` · ${task.duration_ms} ms`}
                  </h3>
                  <small>
                    Theo agent/module: {Array.from(agents, ([name, n]) => `${name}: ${n} token`).join(' · ')}
                  </small>
                  {task.turns
                    .slice()
                    .reverse()
                    .map((t) => (
                      <div key={t.plan.version} className={t.plan.version === version ? 'focused-plan' : ''}>
                        <Execution turn={t} calls={task.calls} />
                      </div>
                    ))}
                </section>
              );
            })}
          </>
        ) : (
          <div className="plans-empty">
            <p>Chưa có kế hoạch hoặc nhật ký thực thi nào.</p>
            <small>
              Hãy gửi một yêu cầu ở màn hình <Link to={chatPath}>Trợ lý AI</Link> để xem đồ thị bước (DAG) và thống kê token, hoặc mở{' '}
              <Link to="/evaluation/model">Cài đặt model</Link> để nhập API Key và kiểm tra kết nối.
            </small>
          </div>
        )}
      </section>
    </main>
  );
}
