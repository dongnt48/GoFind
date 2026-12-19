import { useEffect, type ReactNode } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useIsMutating, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { currentIdentity, getDatasetRecord, type RecordKind, type ListingScope } from '../../api';
import { recordPath } from './dataset-layout';
import { money, petLabels, statusLabel } from './dataset-records-page';

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="detail-field">
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}
const localTime = (value: string) =>
  new Date(value).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });

export function DatasetDetailPage({ kind, scope = 'evaluation' }: { kind: RecordKind; scope?: ListingScope }) {
  const { id = '' } = useParams();
  const client = useQueryClient();
  const identity = useQuery({ queryKey: ['evaluation-identity'], queryFn: currentIdentity, refetchOnMount: false });
  const switching = useIsMutating({ mutationKey: ['evaluation-identity'] }) > 0;
  const viewer = identity.data;
  const query = useQuery({
    queryKey: ['dataset-record', kind, id, scope, viewer?.role, viewer?.owner_id],
    queryFn: () => getDatasetRecord(kind, id, scope),
    enabled: !!viewer && !switching,
    gcTime: 0,
    refetchOnWindowFocus: true,
  });
  const loaded = query.data;
  const viewerMismatch = !!(loaded && 'viewer' in loaded &&
    (loaded.viewer.role !== viewer?.role || loaded.viewer.owner_id !== viewer?.owner_id));
  useEffect(() => {
    if (viewerMismatch && !switching) client.invalidateQueries({ queryKey: ['evaluation-identity'] });
  }, [viewerMismatch, switching, client]);
  const data = switching || viewerMismatch || query.isFetching || query.isError ? undefined : loaded;
  return (
    <>
      <Link className="record-back" to={recordPath(kind, undefined, scope)}>
        <ArrowLeft size={18} /> Quay lại danh sách
      </Link>
      {(switching || viewerMismatch || query.isFetching) && <p className="records-empty">Đang tải chi tiết…</p>}
      {query.isError && (
        <p className="records-empty" role="alert">
          {query.error.message}
        </p>
      )}
      {data && (
        <>
          <div className="dataset-section-heading">
            <div>
              <h2>{'title' in data ? data.title : data.name}</h2>
              <p>Mã bản ghi {data.id}</p>
            </div>
          </div>
          {'title' in data ? (
            <div className="dataset-grid">
              <section className="dataset-card">
                <h2>Thông tin tin đăng</h2>
                <dl className="record-detail-fields">
                  <Field label="Khu vực">{data.area}</Field>
                  <Field label="Giá thuê">{money(data.price_vnd)}/tháng</Field>
                  <Field label="Phòng ngủ">{data.bedrooms}</Field>
                  <Field label="Diện tích">{data.size_m2} m²</Field>
                  <Field label="Thú cưng">{petLabels[data.pet_policy] ?? data.pet_policy}</Field>
                  <Field label="Trạng thái">{statusLabel(data.status)}</Field>
                  <Field label="Ngày cập nhật giá">{data.price_updated_at}</Field>
                  <Field label="Ngày đăng">{localTime(data.posted_at)}</Field>
                  <Field label="Địa chỉ gợi ý">{data.address_hint || '—'}</Field>
                  <Field label="Tọa độ">
                    {data.lat}, {data.lng}
                  </Field>
                  <Field label="Mô tả">{data.description || '—'}</Field>
                </dl>
              </section>
              <div className="record-stack">
                <section className="dataset-card">
                  <h2>Thông tin liên hệ</h2>
                  <div className="record-viewer">
                    Vai đang xem: <strong>{data.viewer.role}</strong>
                    {data.viewer.role === 'owner' && (
                      <div>
                        {data.viewer.owner_id} ·{' '}
                        {data.viewer.is_own_listing ? 'Chủ của tin này' : 'Không phải chủ của tin này'}
                      </div>
                    )}
                  </div>
                  <dl className="record-detail-fields">
                    <Field label="Mã chủ nhà">{data.contact.owner_id}</Field>
                    <Field label="Tên">{data.contact.name}</Field>
                    <Field label="Số điện thoại">{data.contact.phone}</Field>
                  </dl>
                </section>
                <section className="dataset-card">
                  <h2>Khung giờ xem nhà</h2>
                  <ul className="record-slots">
                    {data.viewing_slots.length ? (
                      data.viewing_slots.map((slot) => <li key={slot}>{localTime(slot)}</li>)
                    ) : (
                      <li>Chưa có lịch xem</li>
                    )}
                  </ul>
                </section>
              </div>
            </div>
          ) : (
            <section className="dataset-card">
              <h2>Thông tin địa điểm</h2>
              <dl className="record-detail-fields">
                <Field label="Tên địa điểm">{data.name}</Field>
                <Field label="Bí danh">{data.aliases.join(', ') || '—'}</Field>
                <Field label="Vĩ độ">{data.lat}</Field>
                <Field label="Kinh độ">{data.lng}</Field>
              </dl>
            </section>
          )}
        </>
      )}
    </>
  );
}
