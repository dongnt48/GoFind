import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CalendarCheck, CheckCircle2, Mail, Pencil } from 'lucide-react';
import { request } from '../../api';
import './confirmation-card.css';

type Base = { listing_id: string; recipient_id: string };
type Payload = Base & ({ action: 'book'; slot_id: string; starts_at: string } | { action: 'send'; message_body: string });
type Option = {
  id: string; title: string; recipient_id: string; recipient_name: string; recipient_phone: string;
  slots: { id: string; starts_at: string }[];
};
export type Confirmation = {
  id: string; turn: number; status: 'pending' | 'used' | 'revoked'; title: string;
  recipient_name: string; recipient_phone: string; payload: Payload; used_at: string | null;
};
export type Confirmations = { options: Option[]; cards: Confirmation[] };
const time = (value: string) => new Date(value).toLocaleString('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
});

export function ConfirmationCard({ card, options, actor, conversation, disabled }: {
  card: Confirmation; options: Option[]; actor: string; conversation: string; disabled: boolean;
}) {
  const client = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(card.payload);
  const book = card.payload.action === 'book';
  const current = options.find(o => o.id === draft.listing_id);
  const available = card.payload.action === 'send' ? !!options.find(o => o.id === card.payload.listing_id) :
    options.some(o => o.id === card.payload.listing_id && o.slots.some(s => s.id === (card.payload as Extract<Payload, {action:'book'}>).slot_id));
  const valid = !!current && (draft.action === 'send' ? !!draft.message_body.trim() :
    current.slots.some(s => s.id === draft.slot_id));
  const operation = useMutation({
    mutationFn: async (action: 'edit' | 'cancel' | 'commit') => {
      const path = 'confirmations/' + card.id + '/';
      if (action === 'edit') return request(path + 'edit', draft, actor);
      if (action === 'cancel') return request(path + 'cancel', {}, actor);
      const { token } = await request<{token: string}>(path + 'token', card.payload, actor);
      return request(path + 'commit', { token, payload: card.payload }, actor);
    },
    onSettled: () => {
      client.invalidateQueries({ queryKey: ['confirmations', actor, conversation] });
      client.invalidateQueries({ queryKey: ['evaluation-runs'] });
    },
    onSuccess: () => setEditing(false),
    onError: (_error, action) => {
      if (action === 'commit' && book) {
        setDraft(card.payload);
        setEditing(true);
      }
    },
  });
  const busy = disabled || operation.isPending;
  function selectListing(id: string) {
    const next = options.find(o => o.id === id);
    if (!next) return;
    const base = { listing_id: next.id, recipient_id: next.recipient_id };
    if (draft.action === 'send') setDraft({ ...draft, ...base });
    else setDraft({ ...draft, ...base, slot_id: '', starts_at: '' });
  }
  return <section className="confirmation-card" aria-label={book ? 'Thẻ đặt lịch xem nhà' : 'Thẻ gửi tin nhắn'}>
    <div className="confirmation-heading">
      {book ? <CalendarCheck size={20} /> : <Mail size={20} />}
      <strong>{book ? 'Đặt lịch xem nhà' : 'Gửi tin nhắn cho chủ nhà'}</strong>
      <span className={'confirmation-status ' + card.status}>
        {card.status === 'used' ? <><CheckCircle2 size={14} /> Đã xác nhận</> : card.status === 'revoked' ? 'Đã hủy' : 'Chờ xác nhận'}
      </span>
    </div>
    {editing && card.status === 'pending' ? <div className="confirmation-fields">
      <label>Căn hộ<select value={draft.listing_id} disabled={busy} onChange={e => selectListing(e.target.value)}>
        {options.map(o => <option key={o.id} value={o.id}>{o.title} · {o.id}</option>)}
      </select></label>
      {current && <p>Người nhận: {current.recipient_name} ({current.recipient_id}) · {current.recipient_phone}</p>}
      {draft.action === 'book' ? <label>Giờ xem nhà (UTC+7)
        <select value={valid ? draft.slot_id : ''} disabled={busy} onChange={e => {
          const slot = current?.slots.find(s => s.id === e.target.value);
          setDraft({ ...draft, slot_id: slot?.id ?? '', starts_at: slot?.starts_at ?? '' });
        }}>
          <option value="">Chọn giờ còn trống</option>
          {current?.slots.map(s => <option key={s.id} value={s.id}>{time(s.starts_at)}</option>)}
        </select></label> : <label>Nội dung tin nhắn
          <textarea rows={4} maxLength={2000} value={draft.message_body} disabled={busy}
            onChange={e => setDraft({ ...draft, message_body: e.target.value })} />
        </label>}
      <div className="confirmation-actions">
        <button type="button" className="primary" disabled={busy || !valid} onClick={() => operation.mutate('edit')}>Lưu thay đổi</button>
        <button type="button" disabled={busy} onClick={() => { setDraft(card.payload); setEditing(false); operation.reset(); }}>Bỏ sửa</button>
      </div>
    </div> : <>
      <dl>
        <dt>Căn hộ</dt><dd>{card.title} ({card.payload.listing_id})</dd>
        <dt>Người nhận</dt><dd>{card.recipient_name} ({card.payload.recipient_id}) · {card.recipient_phone}</dd>
        {card.payload.action === 'book' ? <><dt>Giờ xem nhà (UTC+7)</dt><dd>{time(card.payload.starts_at)}</dd></> :
          <><dt>Nội dung tin nhắn</dt><dd className="confirmation-message">{card.payload.message_body}</dd></>}
      </dl>
      {card.status === 'pending' && <>
        {!available && <p role="status">Thông tin hoặc khung giờ đã thay đổi. Hãy chọn lại trong thẻ.</p>}
        <div className="confirmation-actions">
          <button type="button" className="primary" disabled={busy || !available} onClick={() => operation.mutate('commit')}>
            {book ? 'Xác nhận đặt lịch' : 'Xác nhận gửi tin'}
          </button>
          <button type="button" disabled={busy} onClick={() => { operation.reset(); setDraft(card.payload); setEditing(true); }}><Pencil size={14} /> Sửa thẻ</button>
          <button type="button" disabled={busy} onClick={() => operation.mutate('cancel')}>Hủy</button>
        </div>
      </>}
      {card.status === 'used' && <p className="confirmation-success">{book ? 'Đã đặt lịch thành công.' : 'Đã gửi tin mô phỏng thành công.'}</p>}
    </>}
    {operation.isError && <p role="alert">{operation.error.message}</p>}
    {operation.isPending && <p role="status">Đang xử lý…</p>}
  </section>;
}
