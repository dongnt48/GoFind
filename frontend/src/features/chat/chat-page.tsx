import { useState, useEffect, useRef } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocation, useNavigate } from 'react-router-dom';
import { AppHeader } from '../../components/app-header';
import {
  ArrowUp,
  ArrowUpRight,
  BedDouble,
  ChevronDown,
  Clock3,
  FlaskConical,
  History,
  House,
  LoaderCircle,
  MapPin,
  MessageCircle,
  PawPrint,
  Plus,
  Wallet,
  X,
} from 'lucide-react';
import * as api from '../../api';

const shortcuts = [
  { icon: House, title: 'Studio giá tốt', text: 'Mình muốn thuê studio dưới 7 triệu mỗi tháng.' },
  {
    icon: BedDouble,
    title: 'Căn hộ 2 phòng ngủ',
    text: 'Mình cần thuê căn hộ 2 phòng ngủ ở Bình Thạnh.',
  },
  { icon: PawPrint, title: 'Cho nuôi thú cưng', text: 'Mình muốn thuê nhà cho nuôi mèo ở Phú Nhuận.' },
];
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

export function ChatPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const client = useQueryClient();
  const id = fromHash(location.hash);
  const [draft, setDraft] = useState('');
  const [menu, setMenu] = useState(-1);
  const historyDialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const list = useQuery({ queryKey: ['conversations'], queryFn: api.conversations });
  const thread = useQuery({
    queryKey: ['conversation', id],
    queryFn: () => api.history(id),
    enabled: !!id && list.isSuccess,
  });
  function openChat(next = '') {
    historyDialog.current?.close();
    navigate({ pathname: '/', hash: next ? '#' + next : '' });
    setDraft('');
    setMenu(-1);
  }
  const post = useMutation({
    mutationFn: api.send,
    onSuccess(data, variables) {
      client.invalidateQueries({ queryKey: ['conversations'] });
      if (window.location.pathname !== '/' || (variables.id ?? '') !== fromHash(window.location.hash))
        return;
      const next = data.conversationId;
      client.setQueryData<api.Conversation>(['conversation', next], (prev) => ({
        id: next,
        messages: [...(prev?.messages ?? []), ...data.messages],
      }));
      if (!variables.id) openChat(next);
      setDraft('');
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
    if (id) bottom.current?.scrollIntoView({ block: 'end' });
  }, [id, thread.data, post.isPending]);
  useEffect(() => {
    if (input.current) {
      input.current.style.height = 'auto';
      input.current.style.height = input.current.scrollHeight + 'px';
    }
  }, [draft]);
  const busy = post.isPending || (!!id && thread.isLoading);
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
      post.mutate({ id: id || undefined, text: draft.trim() });
    }
  }
  const failure = list.error || thread.error || post.error;
  return (
    <div
      className="shell"
      onKeyDown={(e) => {
        if (e.key === 'Escape') setMenu(-1);
      }}
    >
      <AppHeader chatPath={id ? '/#' + id : '/'}>
        <div className="badge">
          <FlaskConical size={15} />
          Mô phỏng
        </div>
        <button
          aria-label="Lịch sử"
          className="history"
          disabled={busy}
          onClick={() => {
            list.refetch();
            historyDialog.current?.showModal();
          }}
        >
          <History size={18} />
          <span>Lịch sử</span>
        </button>
        <button
          className="new"
          aria-label="Phiên mới"
          disabled={busy}
          onClick={() => {
            post.reset();
            openChat();
            input.current?.focus();
          }}
        >
          <Plus size={18} />
          <span>Phiên mới</span>
        </button>
      </AppHeader>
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
            {thread.data?.messages.map((m) => (
              <article key={m.id} className={m.sender}>
                {m.sender === 'assistant' && <img src="/mark.svg" alt="GoFind" />}
                <p>{m.text}</p>
              </article>
            ))}
            {post.isPending && <p>Đang trả lời…</p>}
            <div ref={bottom} />
          </section>
        )}
        <div className="editor">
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
          {!id && (
            <div className="suggestions">
              {shortcuts.map(({ icon: Icon, title, text }) => (
                <button disabled={busy} key={title} onClick={() => fill(text)}>
                  <span>
                    <Icon size={18} />
                  </span>
                  {title}
                  <ArrowUpRight size={15} />
                </button>
              ))}
            </div>
          )}
        </div>
      </main>
      <footer>Đang dùng chế độ mô phỏng. GoFind chưa tra cứu tin đăng thực tế.</footer>
      <dialog
        ref={historyDialog}
        aria-label="Lịch sử trò chuyện"
        onClick={(e) => {
          if (e.target === historyDialog.current) historyDialog.current.close();
        }}
      >
        <div className="panel">
          <div className="flex items-center justify-between">
            <h2>Lịch sử trò chuyện</h2>
            <button aria-label="Đóng" onClick={() => historyDialog.current?.close()}>
              <X size={20} />
            </button>
          </div>
          {!list.data?.length && (
            <p>
              {list.error
                ? 'Không tải được lịch sử.'
                : list.isLoading
                  ? 'Đang tải…'
                  : 'Chưa có cuộc trò chuyện nào.'}
            </p>
          )}
          {list.data?.map((s) => (
            <button
              key={s.id}
              className="item"
              onClick={() => {
                post.reset();
                openChat(s.id);
              }}
            >
              <MessageCircle size={18} />
              <span>
                {s.title}
                <small>
                  <Clock3 size={12} />
                  {new Date(s.updatedAt).toLocaleString('vi-VN')} · {s.turns} lượt
                </small>
              </span>
            </button>
          ))}
        </div>
      </dialog>
    </div>
  );
}
