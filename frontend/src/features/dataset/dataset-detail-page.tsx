import type { ReactNode } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { getDatasetRecord, type RecordKind } from '../../api';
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

export function DatasetDetailPage({ kind }: { kind: RecordKind }) {
  const { id = '' } = useParams();
  const query = useQuery({
    queryKey: ['dataset-record', kind, id],
    queryFn: () => getDatasetRecord(kind, id),
  });
  const data = query.data;
  return (
    <>
      <Link className="record-back" to={recordPath(kind)}>
        <ArrowLeft size={18} /> Quay lại danh sách
      </Link>
      {query.isLoading && <p className="records-empty">Đang tải chi tiết…</p>}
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
