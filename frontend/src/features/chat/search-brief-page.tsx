import { useState, type FormEvent } from 'react';
import { useIsMutating, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { Link } from 'react-router-dom';
import { getSearchBrief, updateSearchBrief, type BriefField, type BriefValues, type SearchBrief } from '../../api';
import './search-brief.css';

const labels = { areas: 'Khu vực', budget: 'Ngân sách', bedrooms: 'Phòng ngủ', pet: 'Thú cưng' } as const;
const statuses = { confirmed: 'Đã xác nhận', inferred: 'Suy luận', missing: 'Chưa có', stale: 'Cần xác nhận lại' };
const sources = { chat: 'Trò chuyện', manual: 'Chỉnh trong Search Brief', inference: 'Ước lượng', clarification: 'Trả lời làm rõ' };
const pets = { none: 'Không nuôi', cat: 'Nuôi mèo', dog: 'Nuôi chó', both: 'Nuôi chó và mèo', any: 'Chưa xác định loài' } as const;

function CriterionForm({
  field, brief, busy, save,
}: {
  field: BriefField;
  brief: SearchBrief;
  busy: boolean;
  save: (field: BriefField, value: BriefValues[BriefField] | null) => void;
}) {
  const entry = brief.criteria[field];
  const [draft, setDraft] = useState(() => {
    if (field === 'areas') return brief.criteria.areas.value?.join(', ') ?? '';
    if (field === 'budget') return String(brief.criteria.budget.value?.value ?? '');
    return String(entry.value ?? '');
  });
  const [inclusive, setInclusive] = useState(brief.criteria.budget.value?.inclusive ?? true);
  const [error, setError] = useState('');
  function submit(event: FormEvent) {
    event.preventDefault();
    const text = draft.trim();
    const areas = text.split(',').map((area) => area.trim()).filter(Boolean);
    if (!text || (field === 'areas' && !areas.length)) {
      setError('Nhập giá trị hoặc dùng nút Xóa.');
      return;
    }
    if ((field === 'budget' || field === 'bedrooms') && !/^\d+$/.test(text)) {
      setError('Nhập một số nguyên.');
      return;
    }
    setError('');
    const value = field === 'areas' ? [...new Set(areas)] :
      field === 'budget' ? { value: Number(text), inclusive } :
      field === 'bedrooms' ? Number(text) : text as BriefValues['pet'];
    save(field, value);
  }

  return (
    <form className="brief-card" onSubmit={submit}>
      <div className="brief-card-title">
        <h2>{labels[field]}</h2>
        <span className={'brief-status ' + entry.status}>{statuses[entry.status]}</span>
      </div>
      <label>
        <span>{field === 'budget' ? 'Mức thuê mỗi tháng (VND)' : field === 'areas' ? 'Tên khu vực, phân cách bằng dấu phẩy' : labels[field]}</span>
        {field === 'pet' ? (
          <select value={draft} onChange={(event) => setDraft(event.target.value)} disabled={busy}>
            <option value="">Chọn điều kiện thú cưng</option>
            {Object.entries(pets).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        ) : (
          <input value={draft} maxLength={field === 'areas' ? 1000 : 16} inputMode={field === 'areas' ? 'text' : 'numeric'}
            onChange={(event) => setDraft(event.target.value)} disabled={busy} />
        )}
      </label>
      {field === 'budget' && (
        <label className="brief-budget-mode">
          <input type="checkbox" checked={inclusive} onChange={(event) => setInclusive(event.target.checked)} disabled={busy} />
          Chấp nhận căn có giá đúng bằng ngân sách
        </label>
      )}
      {entry.source && <p className="brief-meta">Nguồn: {sources[entry.source]}{entry.confirmed_at &&
        ` · Xác nhận ${new Date(entry.confirmed_at).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}`}</p>}
      {error && <p role="alert">{error}</p>}
      <div className="brief-actions">
        <button className="brief-save" disabled={busy} type="submit">Lưu {labels[field].toLowerCase()}</button>
        <button className="brief-delete" disabled={busy || entry.status === 'missing'} type="button"
          onClick={() => save(field, null)}>Xóa {labels[field].toLowerCase()}</button>
      </div>
    </form>
  );
}

export function SearchBriefPage({ actor, chatPath }: { actor: string; chatPath: string }) {
  const client = useQueryClient();
  const key = ['search-brief', actor];
  const switching = useIsMutating({ mutationKey: ['evaluation-identity'] }) > 0;
  const brief = useQuery({ queryKey: key, queryFn: () => getSearchBrief(actor), enabled: !switching });
  const change = useMutation({
    mutationFn: updateSearchBrief,
    onSuccess: (next) => client.setQueryData(key, next),
    onError: () => client.invalidateQueries({ queryKey: key }),
  });

  return (
    <div className="shell brief-shell">
      <main className="brief-page">
        <Link className="brief-back" to={chatPath}><ArrowLeft size={18} /> Quay lại trò chuyện</Link>
        <h1>Search Brief</h1>
        <p>Tiêu chí tìm nhà được lưu theo người dùng và dùng lại khi mở phiên mới.</p>
        {(switching || brief.isLoading) && <p>Đang tải tiêu chí…</p>}
        {brief.isError && <div role="alert">{brief.error.message}<button onClick={() => brief.refetch()}>Thử lại</button></div>}
        {change.isError && <p role="alert">{change.error.message}</p>}
        {!switching && brief.data && (
          <div className="brief-grid">
            {(Object.keys(labels) as BriefField[]).map((field) => (
              <CriterionForm key={field + ':' + JSON.stringify(brief.data.criteria[field])}
                field={field} brief={brief.data} busy={change.isPending}
                save={(field, value) => change.mutate({ field, value, actor, version: brief.data.version })} />
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
