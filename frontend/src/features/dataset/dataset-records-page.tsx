import { useSearchParams, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Plus, ChevronLeft, ChevronRight, ArrowUpRight } from 'lucide-react';
import { listDatasetRecords, type RecordKind } from '../../api';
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

export function DatasetRecordsPage({ kind }: { kind: RecordKind }) {
  const [params, setParams] = useSearchParams();
  const rawPage = Number(params.get('page') ?? 1);
  const page = Number.isSafeInteger(rawPage) && rawPage > 0 ? rawPage : 1;
  const query = useQuery({
    queryKey: ['dataset-records', kind, page],
    queryFn: () => listDatasetRecords(kind, page),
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
          <p>{query.isSuccess ? total + ' bản ghi trong hệ thống' : 'Dữ liệu trong PostgreSQL'}</p>
        </div>
        <Link className="record-primary" to={recordPath(kind) + '/create'}>
          <Plus size={17} /> {listings ? 'Tạo tin đăng' : 'Tạo địa điểm'}
        </Link>
      </div>
      <section className="records-card" aria-label={heading}>
        {query.isLoading && <p className="records-empty">Đang tải dữ liệu…</p>}
        {query.isError && (
          <p className="records-empty" role="alert">
            {query.error.message} <button onClick={() => query.refetch()}>Thử lại</button>
          </p>
        )}
        {query.isSuccess && (
          <>
            <div className="records-table-scroll">
              <table className="records-table">
                <thead>
                  <tr>
                    {(listings
                      ? [
                          'ID / Tin đăng',
                          'Khu vực',
                          'Giá thuê',
                          'Phòng ngủ',
                          'Thú cưng',
                          'Trạng thái',
                          '',
                        ]
                      : ['ID / Địa điểm', 'Bí danh', 'Vĩ độ', 'Kinh độ', '']
                    ).map((label, index) => (
                      <th key={index}>{label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {query.data.items.map((row) => (
                    <tr key={row.id}>
                      <td>
                        <Link className="record-title" to={recordPath(kind, row.id)}>
                          {'title' in row ? row.title : row.name}
                        </Link>
                        <small>{row.id}</small>
                      </td>
                      {'title' in row ? (
                        <>
                          <td>{row.area}</td>
                          <td className="record-price">{money(row.price_vnd)}</td>
                          <td>{row.bedrooms}</td>
                          <td>{petLabels[row.pet_policy] ?? row.pet_policy}</td>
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
                          <td>{row.aliases.join(', ') || '—'}</td>
                          <td>{row.lat}</td>
                          <td>{row.lng}</td>
                        </>
                      )}
                      <td>
                        <Link
                          className="record-detail-link"
                          aria-label={'Chi tiết ' + row.id}
                          to={recordPath(kind, row.id)}
                        >
                          <ArrowUpRight size={17} />
                        </Link>
                      </td>
                    </tr>
                  ))}
                  {!query.data.items.length && (
                    <tr>
                      <td colSpan={listings ? 7 : 5} className="records-empty">
                        {total
                          ? 'Trang này không có bản ghi.'
                          : 'Chưa có dữ liệu. Hãy tạo bản ghi hoặc dùng Import.'}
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
