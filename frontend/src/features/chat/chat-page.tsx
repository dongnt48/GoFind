import { ConfirmationCard, type Confirmations } from './confirmation-card';
import { LivePlan } from '../evaluation/plans';
import { useState, useEffect, useRef } from 'react';
import { useIsMutating, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowUp,
  ArrowUpRight,
  BedDouble,
  ChevronDown,
  Clock3,
  PanelLeft,
  House,
  LoaderCircle,
  MapPin,
  MessageCircle,
  Plus,
  RotateCcw,
  Wallet,
  X,
} from 'lucide-react';
import * as api from '../../api';
import { SearchCards } from './search-cards';
import './chat-layout.css';

const filters = [
  {
    icon: MapPin,
    label: 'Khu vực',
    values: ['Bình Thạnh', 'Phú Nhuận', 'Quận 1', 'Thủ Đức', 'Gò Vấp', 'Cầu Giấy'],
  },
  {
    icon: Wallet,
    label: 'Ngân sách',
    values: ['Dưới 5 triệu', 'Dưới 8 triệu', 'Dưới 12 triệu', 'Dưới 15 triệu'],
  },
  {
    icon: BedDouble,
    label: 'Phòng ngủ',
    values: ['Studio', '1 phòng ngủ', '2 phòng ngủ', '3 phòng ngủ'],
  },
];
const fromHash = (hash: string) => (/^#[0-9a-f-]{36}$/.test(hash) ? hash.slice(1) : '');

export function ChatPage({ actor }: { actor: string }) {
  const location = useLocation();
  const navigate = useNavigate();
  const client = useQueryClient();
  const id = fromHash(location.hash);
  const [draft, setDraft] = useState('');
  const [menu, setMenu] = useState(-1);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const sidebarToggle = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const switching = useIsMutating({ mutationKey: ['evaluation-identity'] }) > 0;
  const list = useQuery({ queryKey: ['conversations', actor], queryFn: () => api.conversations(actor), enabled: !switching });
  const thread = useQuery({
    queryKey: ['conversation', actor, id],
    queryFn: () => api.history(id, actor),
    enabled: !!id && list.isSuccess && !switching,
  });
  const confirmations = useQuery({
    queryKey: ['confirmations', actor, id],
    queryFn: () => api.request<Confirmations>('confirmations/conversation/' + id, undefined, actor),
    enabled: !!id && thread.isSuccess && !switching,
  });
  function closeSidebar() {
    setSidebarOpen(false);
    if (sidebarOpen) sidebarToggle.current?.focus();
  }
  function openChat(next = '') {
    closeSidebar();
    navigate({ pathname: '/', hash: next ? '#' + next : '' });
    setDraft('');
    setMenu(-1);
  }
  const post = useMutation({
    mutationFn: api.send,
    onSuccess(data, variables) {
      client.invalidateQueries({ queryKey: ['conversations', variables.actor] });
      client.invalidateQueries({ queryKey: ['confirmations', variables.actor, data.conversationId] });
      client.invalidateQueries({ queryKey: ['search-brief', variables.actor] });
      const active = client.getQueryData<api.ViewerIdentity>(['evaluation-identity']);
      if (!active || api.chatIdentityKey(active) !== variables.actor || client.isMutating({ mutationKey: ['evaluation-identity'] })) return;
      if (window.location.pathname !== '/' || (variables.id ?? '') !== fromHash(window.location.hash))
        return;
      const next = data.conversationId;
      client.setQueryData<api.Conversation>(['conversation', variables.actor, next], (prev) => ({
        id: next,
        messages: [...(prev?.messages ?? []), ...data.messages],
      }));
      if (!variables.id) openChat(next);
      setDraft('');
    },
  });
  const resetAll = useMutation({
    mutationFn: api.resetEvaluation,
    async onSuccess() {
      setConfirmReset(false);
      post.reset();
      client.setQueryData(['evaluation-identity'], { role: 'renter', owner_id: null });
      client.removeQueries({ queryKey: ['conversation'] });
      client.removeQueries({ queryKey: ['conversations'] });
      client.removeQueries({ queryKey: ['search-brief'] });
      client.removeQueries({ queryKey: ['confirmations'] });
      client.removeQueries({ queryKey: ['evaluation-runs'] });
      client.removeQueries({ queryKey: ['evaluation-clock'] });
      client.removeQueries({ queryKey: ['dataset-record'], type: 'inactive' });
      openChat('');
      await Promise.all([
        client.invalidateQueries({ queryKey: ['evaluation-identity'] }),
        client.invalidateQueries({ queryKey: ['evaluation-owners'] }),
        client.invalidateQueries({ queryKey: ['conversations'] }),
        client.invalidateQueries({ queryKey: ['dataset-records'] }),
      ]);
    },
  });
  useEffect(() => {
    const close = () => setMenu(-1);
    document.addEventListener('click', close);
    return () => {
      document.removeEventListener('click', close);
    };
  }, []);
  useEffect(() => {
    setDraft('');
    setMenu(-1);
  }, [id]);
  useEffect(() => {
    if (switching) setSidebarOpen(false);
  }, [switching]);
  useEffect(() => {
    if (id) bottom.current?.scrollIntoView({ block: 'end' });
  }, [id, thread.data, post.isPending]);
  useEffect(() => {
    if (input.current) {
      input.current.style.height = 'auto';
      input.current.style.height = input.current.scrollHeight + 'px';
    }
  }, [draft]);
  const busy = switching || post.isPending || resetAll.isPending || (!!id && thread.isLoading);
  function fill(value: string) {
    setDraft(value);
    setMenu(-1);
    input.current?.focus();
  }
  function pick(value: string, index: number) {
    const pieces = draft.split(', ').filter((t) => t && !filters[index].values.includes(t));
    fill([...pieces, value].join(', '));
  }
  function submit() {
    if (!busy && draft.trim() && list.isSuccess && (!id || thread.isSuccess)) {
      setMenu(-1);
      post.mutate({ id: id || undefined, text: draft.trim(), actor });
    }
  }
  const failure = list.error || thread.error || post.error || resetAll.error;
  return (
    <div className={'chat-layout' + (sidebarOpen ? ' sidebar-open' : '')} onKeyDown={(event) => {
      if (event.key === 'Escape') {
        setMenu(-1);
        setConfirmReset(false);
        closeSidebar();
      }
    }}>
      {sidebarOpen && <div className="chat-sidebar-backdrop" aria-hidden="true" onClick={closeSidebar} />}
      <aside className="chat-sidebar" id="chat-sidebar" aria-labelledby="chat-history-title">
        <div className="chat-sidebar-actions">
          <button className="chat-new" disabled={busy} onClick={() => {
            post.reset();
            setConfirmReset(false);
            openChat();
            input.current?.focus();
          }}>
            <Plus size={18} /> Phiên mới
          </button>
          <button className="chat-sidebar-close" aria-label="Đóng lịch sử" onClick={closeSidebar}>
            <X size={18} />
          </button>
        </div>
        <button
          type="button"
          className="chat-reset-trigger"
          disabled={busy || confirmReset}
          onClick={() => setConfirmReset(true)}
        >
          <RotateCcw size={15} /> Reset toàn bộ
        </button>
        {confirmReset && (
          <section className="chat-reset-confirm" aria-label="Xác nhận reset toàn bộ">
            <strong>Reset toàn bộ trạng thái?</strong>
            <p>Xóa hội thoại, Search Brief, lịch hẹn, nhật ký đánh giá, đồng hồ và vai hiện tại (giữ nguyên cấu hình model/API key).</p>
            <div className="chat-reset-confirm-actions">
              <button type="button" disabled={resetAll.isPending} onClick={() => setConfirmReset(false)}>Hủy</button>
              <button type="button" className="danger" disabled={resetAll.isPending} onClick={() => resetAll.mutate()}>
                Xác nhận reset
              </button>
            </div>
          </section>
        )}
        <h2 id="chat-history-title">Lịch sử trò chuyện</h2>
        <div className="chat-history">
          {switching || list.isLoading ? <p>Đang tải…</p> : list.isError ? (
            <button onClick={() => list.refetch()}>Tải lại lịch sử</button>
          ) : !list.data?.length ? <p>Chưa có cuộc trò chuyện nào.</p> : (
            <ul>
              {list.data.map((session) => (
                <li key={session.id}>
                  <button
                    className="chat-history-item"
                    aria-current={session.id === id ? 'true' : undefined}
                    title={session.title}
                    disabled={busy && session.id !== id}
                    onClick={() => {
                      if (session.id === id) return closeSidebar();
                      post.reset();
                      openChat(session.id);
                    }}
                  >
                    <MessageCircle size={17} />
                    <span>
                      <strong>{session.title}</strong>
                      <small><Clock3 size={12} /> {new Date(session.updatedAt).toLocaleDateString('vi-VN')} · {session.turns} lượt</small>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </aside>
      <div className="shell chat-content">
        <button
          ref={sidebarToggle}
          className="chat-sidebar-toggle"
          aria-expanded={sidebarOpen}
          aria-controls="chat-sidebar"
          onClick={() => setSidebarOpen(true)}
        >
          <PanelLeft size={18} /> Lịch sử
        </button>
        <main className={id ? 'active' : 'welcome'}>
          {!id ? (
            <section className="hero text-center">
              <img src="/neighborhood.svg" alt="" />
              <h1>
                Bạn muốn <em>tìm nhà</em> ở đâu?
              </h1>
              <p>Chia sẻ khu vực, ngân sách và những điều bạn cần ở căn nhà mới.</p>
            </section>
          ) : (
            <section className="thread" aria-label="Nội dung trò chuyện" aria-live="polite">
              {thread.isLoading && <p>Đang tải hội thoại…</p>}
              {!switching && thread.data?.messages.map((m) => (
                <article key={m.id} className={m.sender}>
                  {m.sender === 'assistant' && <img src="/mark.svg" alt="GoFind" />}
                  {m.sender === 'assistant' ? (
                    <div className="assistant-content">
                      <p>{m.text}</p>
                      {m.chatDetails?.question?.choices && m.turn === thread.data?.messages.at(-1)?.turn && (
                        <div className="chat-quick-replies" aria-label="Lựa chọn trả lời">
                          {m.chatDetails.question.choices.map((choice) => (
                            <button key={choice.id} disabled={busy} onClick={() => {
                              setMenu(-1);
                              post.mutate({ id, actor, text: choice.reply, choiceId: choice.id, choiceTurn: m.turn });
                            }}>{choice.label}</button>
                          ))}
                        </div>
                      )}
                      {m.searchResult && <SearchCards result={m.searchResult} />}
                      {confirmations.data?.cards.filter(card => card.turn === m.turn).map(card => (
                        <ConfirmationCard key={card.id} card={card} options={confirmations.data!.options}
                          actor={actor} conversation={id} disabled={busy} />
                      ))}
                      {(m.chatDetails?.planVersion || m.chatDetails?.selected_listing || !!m.chatDetails?.assumptions.length) && (
                        <div className="chat-meta-links">
                          {m.chatDetails?.planVersion && (
                            <Link className="chat-brief-link" to={'/evaluation/plans#' + m.chatDetails.planVersion}>
                              Xem kế hoạch · v{m.chatDetails.planVersion}
                            </Link>
                          )}
                          {m.chatDetails?.selected_listing && (
                            <Link className="chat-selected-listing" to={'/listings/record/' + encodeURIComponent(m.chatDetails.selected_listing.id)}>
                              <House size={15} /> Xem {m.chatDetails.selected_listing.title} ({m.chatDetails.selected_listing.id})
                              <ArrowUpRight size={14} />
                            </Link>
                          )}
                          {!!m.chatDetails?.assumptions.length && (
                            <Link className="chat-brief-link" to="/search-brief">Chỉnh tiêu chí đã nhớ</Link>
                          )}
                        </div>
                      )}
                    </div>
                  ) : <p>{m.text}</p>}
                </article>
              ))}
              {post.isPending && <LivePlan />}
              <div ref={bottom} />
            </section>
          )}
          <div className="editor">
            {!id && post.isPending && <LivePlan />}
            {failure && (
              <div role="alert">
                {failure.message.includes('fetch') ? 'Không kết nối được tới máy chủ.' : failure.message}
                {(list.error || thread.error) && (
                  <button onClick={() => window.location.reload()}>Thử lại</button>
                )}
              </div>
            )}
            <div className="composer">
              <textarea
                rows={1}
                ref={input}
                aria-label="Tin nhắn"
                maxLength={2000}
                disabled={busy}
                placeholder={
                  id ? 'Nhập tin nhắn…' : 'Ví dụ: Căn hộ 2 phòng ngủ ở Bình Thạnh, dưới 12 triệu…'
                }
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    submit();
                  }
                }}
              />
              <div className="toolbar flex items-center">
                {filters.map(({ icon: Icon, label, values }, i) => (
                  <div key={label} className="filter">
                    <button
                      className="choice"
                      disabled={busy}
                      aria-expanded={menu === i}
                      onClick={(e) => {
                        e.stopPropagation();
                        setMenu(menu === i ? -1 : i);
                      }}
                    >
                      <Icon size={16} />
                      {label}
                      <ChevronDown className="chev" size={13} />
                    </button>
                    {menu === i && (
                      <div className="options">
                        {values.map((v) => (
                          <button key={v} onClick={() => pick(v, i)}>
                            {v}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
                <button
                  aria-label="Gửi tin nhắn"
                  className="send"
                  disabled={busy || !draft.trim() || !list.isSuccess || (!!id && !thread.isSuccess)}
                  onClick={submit}
                >
                  {busy ? <LoaderCircle size={21} className="animate-spin" /> : <ArrowUp size={23} />}
                </button>
              </div>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
