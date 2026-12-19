import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Clock3, LoaderCircle } from 'lucide-react';
import { currentClock, selectClock } from '../../api';

function vietnamLocalInput(instant: string) {
  return new Date(Date.parse(instant) + 7 * 3_600_000).toISOString().slice(0, 16);
}

export function ClockCard() {
  const client = useQueryClient();
  const clock = useQuery({ queryKey: ['evaluation-clock'], queryFn: currentClock });
  const [draft, setDraft] = useState<string | null>(null);
  const value = draft ?? (clock.data ? vietnamLocalInput(clock.data.now) : '');
  const mutation = useMutation({
    mutationFn: selectClock,
    onSuccess(data) {
      client.setQueryData(['evaluation-clock'], data);
      setDraft(null);
    },
  });
  const ready = clock.isSuccess && !mutation.isPending;

  return (
    <section className="evaluation-card evaluation-clock">
      <div className="identity-icon"><Clock3 size={23} /></div>
      <h2>Thời điểm đánh giá</h2>
      <p>Giờ Việt Nam (UTC+7). Dùng để tính ngày tương đối, tuổi giá và lịch xem nhà.</p>
      <div className="identity-summary" aria-live="polite">
        <span>{clock.data?.fixed ? 'Thời điểm đã đặt' : 'Thời điểm hệ thống'}</span>
        <strong>{clock.data ? new Date(clock.data.now).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }) : '—'}</strong>
      </div>
      <label className="owner-field">
        <span>Ngày và giờ tại Việt Nam</span>
        <input type="datetime-local" value={value} disabled={!ready} onChange={(event) => setDraft(event.target.value)} />
      </label>
      <div className="clock-actions">
        <button className="apply-identity" disabled={!ready || !value} onClick={() => mutation.mutate(value + ':00+07:00')}>
          {mutation.isPending && <LoaderCircle size={16} className="animate-spin" />} Đặt thời điểm
        </button>
        <button className="clock-reset" disabled={!ready || !clock.data.fixed} onClick={() => mutation.mutate(null)}>Dùng giờ thực</button>
      </div>
      {(clock.isError || mutation.isError) && <p className="evaluation-error" role="alert">{mutation.error?.message ?? 'Không tải được đồng hồ.'}</p>}
    </section>
  );
}
