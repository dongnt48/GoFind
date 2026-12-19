import { useSearchParams, Link } from 'react-router-dom';
import { useIsMutating, useQuery } from '@tanstack/react-query';
import { Plus, ChevronLeft, ChevronRight, ArrowUpRight } from 'lucide-react';
import { currentIdentity, listDatasetRecords, type RecordKind, type ListingScope } from '../../api';
import { recordPath } from './dataset-layout';

export const petLabels: Record<string, string> = {
  none: 'Không cho nuôi',
  cat_ok: 'Cho nuôi mèo',
  dog_ok: 'Cho nuôi chó',
  all_ok: 'Cho nuôi thú cưng',
  unknown: 'Chưa rõ',
};
export const statusLabel = (status: string) =>
  status === 'active' ? 'Đang đăng' : status === 'inactive' ? 'Ngừng đăng' : status;
export const money = (value: number) => new Intl.NumberFormat('vi-VN').format(value) + ' đ';

const formatSlot = (iso: string) =>
  new Date(iso).toLocaleString('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

export function DatasetRecordsPage({ kind, scope = 'evaluation' }: { kind: RecordKind; scope?: ListingScope }) {
  const { data: viewer } = useQuery({ queryKey: ['evaluation-identity'], queryFn: currentIdentity, refetchOnMount: false });
  const switching = useIsMutating({ mutationKey: ['evaluation-identity'] }) > 0;
  const evaluation = scope === 'evaluation';
  const canCreate = evaluation || kind === 'places' || viewer?.role === 'owner';
  const [params, setParams] = useSearchParams();
  const rawPage = Number(params.get('page') ?? 1);
  const page = Number.isSafeInteger(rawPage) && rawPage > 0 ? rawPage : 1;
  const query = useQuery({
    queryKey: ['dataset-records', kind, page, scope, viewer?.role, viewer?.owner_id],
    queryFn: () => listDatasetRecords(kind, page, scope),
    enabled: !!viewer && !switching,
    gcTime: 0,
  });
  const listings = kind === 'listings';
  const heading = listings ? 'Danh sách tin đăng' : 'Danh sách địa điểm';
  const total = query.data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / (query.data?.pageSize ?? 20)));
  function go(next: number) {
    setParams(next === 1 ? {} : { page: String(next) });
  }
  return (
    <>
      <div className="dataset-section-heading">
        <div>
          <h2>{heading}</h2>
          <p>{query.isSuccess && !switching ? total + ' bản ghi' : 'Đang tải dữ liệu'}</p>
        </div>
        {canCreate && !switching && <Link className="record-primary" to={recordPath(kind, undefined, scope) + '/create'}>
          <Plus size={17} /> {listings ? 'Tạo tin đăng' : 'Tạo địa điểm'}
        </Link>}
      </div>
      <section className="records-card" aria-label={heading}>
        {(query.isLoading || switching) && <p className="records-empty">Đang tải dữ liệu…</p>}
        {query.isError && (
          <p className="records-empty" role="alert">
            {query.error.message} <button onClick={() => query.refetch()}>Thử lại</button>
          </p>
        )}
        {query.isSuccess && !switching && (
          <>
            <div className="records-table-scroll">
              <table className="records-table records-single-line">
                <thead>
                  <tr>
                    {(listings
                      ? [
                          'ID',
                          'Tiêu đề',
                          'Khu vực',
                          'Địa chỉ gợi ý',
                          'Vĩ độ',
                          'Kinh độ',
                          'Giá thuê',
                          'Cập nhật giá',
                          'Phòng ngủ',
                          'Diện tích',
                          'Thú cưng',
                          'Mô tả',
                          'Owner ID',
                          'Tên liên hệ',
                          'Số điện thoại',
                          'Lịch xem',
                          'Ngày đăng',
                          'Trạng thái',
                          '',
                        ]
                      : ['ID', 'Địa điểm', 'Bí danh', 'Vĩ độ', 'Kinh độ', '']
                    ).map((label, index) => (
                      <th key={index}>{label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {query.data.items.map((row) => (
                    <tr key={row.id}>
                      <td>
                        <Link className="record-id-link" to={recordPath(kind, row.id, scope)}>
                          {row.id}
                        </Link>
                      </td>
                      {'title' in row ? (
                        <>
                          <td title={row.title}>
                            <Link className="record-title-inline" to={recordPath(kind, row.id, scope)}>
                              {row.title}
                            </Link>
                          </td>
                          <td>{row.area}</td>
                          <td className="record-ellipsis" title={row.address_hint || ''}>{row.address_hint || '—'}</td>
                          <td>{row.lat}</td>
                          <td>{row.lng}</td>
                          <td className="record-price">{money(row.price_vnd)}</td>
                          <td>{row.price_updated_at}</td>
                          <td>{row.bedrooms}</td>
                          <td>{row.size_m2} m²</td>
                          <td>{petLabels[row.pet_policy] ?? row.pet_policy}</td>
                          <td className="record-ellipsis" title={row.description || ''}>{row.description || '—'}</td>
                          <td><code>{row.contact.owner_id}</code></td>
                          <td>{row.contact.name}</td>
                          <td><code>{row.contact.phone}</code></td>
                          <td className="record-ellipsis" title={row.viewing_slots.map(formatSlot).join(', ')}>
                            {row.viewing_slots.length ? row.viewing_slots.map(formatSlot).join(', ') : '—'}
                          </td>
                          <td>{formatSlot(row.posted_at)}</td>
                          <td>
                            <span
                              className={
                                'record-status ' + (row.status === 'active' ? 'active-record' : '')
                              }
                            >
                              {statusLabel(row.status)}
                            </span>
                          </td>
                        </>
                      ) : (
                        <>
                          <td>
                            <Link className="record-title-inline" to={recordPath(kind, row.id, scope)}>
                              {row.name}
                            </Link>
                          </td>
                          <td>{row.aliases.join(', ') || '—'}</td>
                          <td>{row.lat}</td>
                          <td>{row.lng}</td>
                        </>
                      )}
                      <td>
                        <Link
                          className="record-detail-link"
                          aria-label={'Chi tiết ' + row.id}
                          to={recordPath(kind, row.id, scope)}
                        >
                          <ArrowUpRight size={17} />
                        </Link>
                      </td>
                    </tr>
                  ))}
                  {!query.data.items.length && (
                    <tr>
                      <td colSpan={listings ? 19 : 6} className="records-empty">
                        {total
                          ? 'Trang này không có bản ghi.'
                          : evaluation ? 'Chưa có dữ liệu. Hãy tạo bản ghi hoặc dùng Import.' : 'Chưa có tin đăng.'}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <div className="records-pagination">
              <span>
                Trang {page} / {pages}
              </span>
              <button aria-label="Trang trước" disabled={page <= 1} onClick={() => go(page - 1)}>
                <ChevronLeft size={18} />
              </button>
              <button aria-label="Trang sau" disabled={page >= pages} onClick={() => go(page + 1)}>
                <ChevronRight size={18} />
              </button>
            </div>
          </>
        )}
      </section>
    </>
  );
}
