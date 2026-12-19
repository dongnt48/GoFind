import { useState, type FormEvent, type ReactNode } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Plus, X, LoaderCircle } from 'lucide-react';
import { createDatasetRecord, evaluationOwners, type RecordKind, type ListingScope, type OwnerOption } from '../../api';
import { recordPath } from './dataset-layout';

function FormField({
  label,
  children,
  wide = false,
}: {
  label: string;
  children: ReactNode;
  wide?: boolean;
}) {
  return (
    <label className={'record-form-field' + (wide ? ' wide' : '')}>
      <span>{label}</span>
      {children}
    </label>
  );
}
function vietnamTime() {
  return new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 16);
}
function withOffset(value: string) {
  return value + (value.length === 16 ? ':00+07:00' : '+07:00');
}

export function DatasetCreatePage({ kind, scope = 'evaluation', owner }: { kind: RecordKind; scope?: ListingScope; owner?: OwnerOption }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [pending, setPending] = useState(false);
  const [issues, setIssues] = useState<{ path: string; message: string }[]>([]);
  const [slots, setSlots] = useState<string[]>([]);
  const [id] = useState(() => (kind === 'listings' ? 'L-' : 'P-') + crypto.randomUUID().slice(0, 8));
  const owners = useQuery({ queryKey: ['evaluation-owners'], queryFn: evaluationOwners, enabled: kind === 'listings' });
  const ownerId = owner?.id ?? owners.data?.[0]?.id ?? '';
  const ownerName = owner?.name || owners.data?.find(({ id }) => id === ownerId)?.name || '';
  const isListing = kind === 'listings';
  const now = vietnamTime();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const values = new FormData(event.currentTarget);
    const text = (name: string) => String(values.get(name) ?? '').trim();
    const number = (name: string) => Number(text(name));
    const coordinates = { lat: number('lat'), lng: number('lng') };
    const record = isListing
      ? {
          id: text('id'),
          title: text('title'),
          area: text('area'),
          address_hint: text('address_hint'),
          ...coordinates,
          price_vnd: number('price_vnd'),
          price_updated_at: text('price_updated_at'),
          bedrooms: number('bedrooms'),
          size_m2: number('size_m2'),
          pet_policy: text('pet_policy'),
          description: text('description'),
          contact: {
            owner_id: text('owner_id'),
            name: text('contact_name'),
            phone: text('contact_phone'),
          },
          viewing_slots: values.getAll('viewing_slots').map(String).filter(Boolean).map(withOffset),
          posted_at: withOffset(text('posted_at')),
          status: text('status'),
        }
      : {
          id: text('id'),
          name: text('name'),
          aliases: text('aliases')
            .split(',')
            .map((alias) => alias.trim())
            .filter(Boolean),
          ...coordinates,
        };
    setPending(true);
    setIssues([]);
    try {
      const result = await createDatasetRecord(kind, record, scope);
      if (!result.valid) {
        setIssues(result.errors);
        return;
      }
      await queryClient.invalidateQueries({ queryKey: ['dataset-records'] });
      await queryClient.invalidateQueries({ queryKey: ['evaluation-owners'] });
      await queryClient.invalidateQueries({ queryKey: ['dataset-record', kind, record.id] });
      navigate(recordPath(kind, record.id, scope));
    } catch (error) {
      setIssues([
        { path: '', message: error instanceof Error ? error.message : 'Không thể tạo bản ghi.' },
      ]);
    } finally {
      setPending(false);
    }
  }
  return (
    <>
      <Link className="record-back" to={recordPath(kind, undefined, scope)}>
        <ArrowLeft size={18} /> Quay lại danh sách
      </Link>
      <div className="dataset-section-heading">
        <div>
          <h2>{isListing ? 'Tạo tin đăng' : 'Tạo địa điểm'}</h2>
          <p>Nhập thông tin mẫu để thêm bản ghi vào dataset.</p>
        </div>
      </div>
      <form onSubmit={submit} className="record-create-form">
        <fieldset disabled={pending} className="dataset-card">
          <h2>Thông tin chung</h2>
          <div className="record-form-grid">
            <FormField label="ID">
              <input name="id" required defaultValue={id} />
            </FormField>
            {isListing ? (
              <FormField label="Khu vực">
                <input name="area" required placeholder="Bình Thạnh" />
              </FormField>
            ) : (
              <FormField label="Tên địa điểm">
                <input name="name" required />
              </FormField>
            )}
            {isListing ? (
              <>
                <FormField wide label="Tiêu đề">
                  <input name="title" required />
                </FormField>
                <FormField wide label="Địa chỉ gợi ý">
                  <input name="address_hint" />
                </FormField>
              </>
            ) : (
              <FormField wide label="Bí danh (phân tách bằng dấu phẩy)">
                <input name="aliases" placeholder="quận 1, q1" />
              </FormField>
            )}
            <FormField label="Vĩ độ">
              <input name="lat" type="number" min="-90" max="90" step="any" required />
            </FormField>
            <FormField label="Kinh độ">
              <input name="lng" type="number" min="-180" max="180" step="any" required />
            </FormField>
            {isListing && (
              <>
                <FormField label="Giá thuê (VND/tháng)">
                  <input type="number" name="price_vnd" min="1" step="1" required />
                </FormField>
                <FormField label="Ngày cập nhật giá">
                  <input type="date" name="price_updated_at" required defaultValue={now.slice(0, 10)} />
                </FormField>
                <FormField label="Số phòng ngủ">
                  <input type="number" name="bedrooms" min="0" step="1" defaultValue={2} required />
                </FormField>
                <FormField label="Diện tích (m²)">
                  <input
                    type="number"
                    name="size_m2"
                    min="0.01"
                    max="99999999.99"
                    step="0.01"
                    required
                  />
                </FormField>
                <FormField label="Chính sách thú cưng">
                  <select name="pet_policy" defaultValue="unknown">
                    <option value="unknown">Chưa rõ</option>
                    <option value="cat_ok">Cho nuôi mèo</option>
                    <option value="dog_ok">Cho nuôi chó</option>
                    <option value="all_ok">Cho nuôi thú cưng</option>
                    <option value="none">Không cho nuôi</option>
                  </select>
                </FormField>
                <FormField label="Trạng thái">
                  <select name="status">
                    <option value="active">Đang đăng</option>
                    <option value="inactive">Ngừng đăng</option>
                  </select>
                </FormField>
                <FormField wide label="Ngày đăng (giờ Việt Nam)">
                  <input type="datetime-local" name="posted_at" required defaultValue={now} />
                </FormField>
                <FormField wide label="Mô tả">
                  <textarea name="description" rows={4} />
                </FormField>
              </>
            )}
          </div>
        </fieldset>
        {isListing && (
          <>
            <fieldset disabled={pending} className="dataset-card">
              <h2>Thông tin liên hệ</h2>
              <div className="record-form-grid">
                <FormField label="Mã chủ nhà">
                  <input name="owner_id" readOnly={!!owner} defaultValue={owner ? undefined : ownerId} value={owner ? ownerId : undefined} required />
                </FormField>
                <FormField label="Tên chủ nhà">
                  <input name="contact_name" required readOnly={!!owner} defaultValue={owner ? undefined : ownerName} value={owner ? ownerName : undefined} />
                </FormField>
                <FormField wide label="Số điện thoại">
                  <input type="tel" name="contact_phone" required placeholder="Số điện thoại giả lập" />
                </FormField>
              </div>
            </fieldset>
            <fieldset disabled={pending} className="dataset-card">
              <h2>Lịch xem (giờ Việt Nam)</h2>
              {slots.map((key) => (
                <div key={key} className="record-slot-input">
                  <input
                    type="datetime-local"
                    name="viewing_slots"
                    aria-label="Khung giờ xem"
                    required
                  />
                  <button
                    type="button"
                    aria-label="Bỏ khung giờ"
                    onClick={() => setSlots((previous) => previous.filter((item) => item !== key))}
                  >
                    <X size={17} />
                  </button>
                </div>
              ))}
              <button
                type="button"
                className="record-add-slot"
                onClick={() => setSlots((previous) => [...previous, crypto.randomUUID()])}
              >
                <Plus size={16} /> Thêm khung giờ
              </button>
            </fieldset>
          </>
        )}
        {issues.length > 0 && (
          <div className="dataset-result invalid" role="alert">
            <strong>Không thể tạo bản ghi</strong>
            <ul>
              {issues.map((issue, i) => (
                <li key={i}>
                  {issue.path && <code>{issue.path}</code>} {issue.message}
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="record-form-actions">
          <Link className="record-secondary" to={recordPath(kind, undefined, scope)}>
            Hủy
          </Link>
          <button className="record-primary" type="submit" disabled={pending}>
            {pending && <LoaderCircle size={17} className="animate-spin" />} Lưu bản ghi
          </button>
        </div>
      </form>
    </>
  );
}
