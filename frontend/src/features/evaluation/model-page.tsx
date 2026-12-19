import { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Activity, KeyRound } from 'lucide-react';
import { Link } from 'react-router-dom';
import { request } from '../../api';
import './evaluation.css';
import './plans.css';

export type ModelConfig = {
  task_id: string;
  model: string;
  base_url: string;
  connected: boolean;
  run_id: string;
};

export function useModelSettings() {
  return useQuery({
    queryKey: ['model-settings'],
    queryFn: () => request<ModelConfig>('evaluation/model'),
  });
}

function normalizeBaseUrl(raw: string) {
  const parsed = URL.parse(raw.trim());
  if (!parsed) return raw.trim().replace(/\/+$/, '').replace(/\/chat\/completions$/i, '');
  return parsed.href.replace(/\/+$/, '').replace(/\/chat\/completions$/i, '');
}

function ConnectionCard({ config }: { config: ModelConfig }) {
  const client = useQueryClient();
  const form = useRef<HTMLFormElement>(null);
  const [urlDraft, setUrlDraft] = useState<string | null>(null);
  const [taskDraft, setTaskDraft] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [isError, setIsError] = useState(false);
  const [busy, setBusy] = useState(false);
  const currentUrl = urlDraft ?? config.base_url;
  const currentTask = taskDraft ?? config.task_id;
  const canReuseKey = config.connected && normalizeBaseUrl(currentUrl) === config.base_url;

  async function runAction(action: 'model' | 'task' | 'probe' | 'clear-key') {
    if (!form.current || busy) return;
    const data = new FormData(form.current);
    const keyInput = form.current.querySelector<HTMLInputElement>('input[type=password]');
    const rawKey = keyInput?.value ?? '';
    if (action !== 'task' && keyInput) keyInput.value = '';
    setBusy(true);
    setMessage('');
    setIsError(false);
    try {
      if (action === 'probe') {
        const result = await request<{ ok: boolean }>('evaluation/probe', {});
        setIsError(!result.ok);
        setMessage(result.ok ? 'Kết nối thành công tới model đã cấu hình.' : 'Kết nối thất bại. Kiểm tra lại Base URL, tên model và API Key.');
      } else if (action === 'task') {
        const next = await request<ModelConfig>('evaluation/task', { task_id: currentTask.trim() });
        client.setQueryData(['model-settings'], next);
        setTaskDraft(null);
        setMessage('Đã cập nhật mã nhiệm vụ thành ' + next.task_id + '.');
      } else if (action === 'clear-key') {
        const next = await request<ModelConfig>('evaluation/clear-key', {});
        client.setQueryData(['model-settings'], next);
        setUrlDraft(null);
        setMessage('Đã xóa khóa khỏi RAM và chuyển về chế độ mock.');
      } else {
        const next = await request<ModelConfig>('evaluation/model', {
          task_id: currentTask.trim() || config.task_id,
          base_url: String(data.get('base_url') ?? ''),
          model: String(data.get('model') ?? ''),
          key: rawKey,
        });
        client.setQueryData(['model-settings'], next);
        setUrlDraft(null);
        setTaskDraft(null);
        setMessage(
          rawKey
            ? 'Đã lưu cấu hình model và khóa mới trong RAM. Bấm “Kiểm tra kết nối” để xác minh.'
            : `Đã đổi sang model ${next.model}.`,
        );
      }
    } catch (error) {
      setIsError(true);
      setMessage((error as Error).message);
    } finally {
      setBusy(false);
      void client.invalidateQueries({ queryKey: ['evaluation-runs'] });
    }
  }

  return (
    <form
      ref={form}
      className="evaluation-card model-card"
      onSubmit={(event) => {
        event.preventDefault();
        void runAction('model');
      }}
    >
      <div className="identity-icon"><KeyRound size={21} /></div>
      <h2>Cấu hình Model & Nhiệm vụ (BYOK)</h2>
      <p className="model-hint">
        Tương thích chuẩn OpenAI Chat Completions. API Key chỉ giữ trong RAM của Backend, luôn che trên giao diện và chỉ gửi tới đúng Base URL bạn nhập.
      </p>

      <div className="identity-summary" aria-live="polite">
        <span>Trạng thái hiện tại · Nhiệm vụ {config.task_id}</span>
        <strong>{config.connected ? `${config.model} · ${config.base_url}` : 'Chế độ Mock (chưa nhập API Key)'}</strong>
      </div>

      <fieldset disabled={busy} key={config.run_id} className="model-fields">
        <div className="owner-field">
          <span>Mã nhiệm vụ đánh giá</span>
          <div className="model-inline-row" style={{ marginTop: 0 }}>
            <input
              name="task_id"
              aria-label="Mã nhiệm vụ"
              required
              value={currentTask}
              placeholder="Ví dụ: T1"
              onChange={(event) => setTaskDraft(event.target.value)}
            />
            <button
              type="button"
              className="clock-reset model-inline-btn"
              disabled={!currentTask.trim()}
              onClick={() => void runAction('task')}
            >
              Lưu mã
            </button>
          </div>
        </div>
        <label className="owner-field">
          <span>Base URL (OpenAI Chat Completions)</span>
          <input
            name="base_url"
            type="url"
            required
            value={currentUrl}
            onChange={(event) => setUrlDraft(event.target.value)}
            placeholder="https://api.xah.io/v1 hoặc https://api.openai.com/v1"
          />
        </label>
        <label className="owner-field">
          <span>Tên model</span>
          <input
            name="model"
            required
            defaultValue={config.connected ? config.model : ''}
            placeholder="Ví dụ: deepseek-v4.1-flash, gpt-5.5, qwen3.8-27b"
          />
        </label>
        <label className="owner-field">
          <span>API Key {canReuseKey ? '(để trống nếu giữ khóa hiện tại)' : ''}</span>
          <input
            name="key"
            type="password"
            required={!canReuseKey}
            autoComplete="off"
            placeholder={
              canReuseKey
                ? '•••••••• (đang có sẵn khóa trong RAM — để trống để giữ nguyên)'
                : config.connected
                  ? 'Bạn đã đổi Base URL — vui lòng nhập lại API Key'
                  : 'Nhập API Key của giám khảo'
            }
          />
        </label>

        <div className="model-actions">
          <button type="submit" className="apply-identity">Lưu cấu hình</button>
          <button type="button" className="clock-reset" disabled={!config.connected} onClick={() => void runAction('probe')}>
            Kiểm tra kết nối
          </button>
          <button type="button" className="clock-reset danger-outline" disabled={!config.connected} onClick={() => void runAction('clear-key')}>
            Xóa khóa
          </button>
        </div>
      </fieldset>

      {(busy || message) && (
        <p className={isError ? 'evaluation-error' : 'model-feedback'} role={isError ? 'alert' : 'status'}>
          {busy ? 'Đang xử lý…' : message}
        </p>
      )}
    </form>
  );
}

export function ModelSettingsPage({ chatPath }: { chatPath: string }) {
  const settings = useModelSettings();
  return (
    <div className="shell evaluation-shell">
      <main className="evaluation-page model-settings-page">
        <div className="model-top-links">
          <Link to={chatPath}>← Quay lại trò chuyện</Link>
          <Link to="/evaluation/plans">
            <Activity size={15} /> Xem Nhật ký Log →
          </Link>
        </div>
        <div className="evaluation-heading">
          <h1>Cài đặt model</h1>
        </div>
        {settings.isError && <p className="evaluation-error" role="alert">Không tải được cấu hình model.</p>}
        {settings.data && <ConnectionCard config={settings.data} />}
      </main>
    </div>
  );
}
