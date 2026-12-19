import { useState } from 'react';
import { FileJson, LoaderCircle, MapPin, CalendarDays, House } from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  appendDataset,
  replaceDataset,
  type DatasetReplace,
  datasetSummary,
  validateDataset,
  type DatasetAppend,
  type DatasetValidation,
} from '../../api';

export function DatasetImportPage() {
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<DatasetValidation | DatasetAppend | DatasetReplace | null>(null);
  const [error, setError] = useState('');
  const [pending, setPending] = useState<'validate' | 'append' | 'replace' | null>(null);
  const [confirmReplace, setConfirmReplace] = useState(false);
  const queryClient = useQueryClient();
  const summary = useQuery({
    queryKey: ['dataset-summary'],
    queryFn: datasetSummary,
  });

  async function processFile(action: 'validate' | 'append' | 'replace') {
    if (!file || pending) return;
    setConfirmReplace(false);
    setPending(action);
    setResult(null);
    setError('');
    try {
      const outcome =
        action === 'validate'
          ? await validateDataset(file)
          : action === 'append'
            ? await appendDataset(file)
            : await replaceDataset(file);
      setResult(outcome);
      if (outcome.valid && 'totals' in outcome) {
        await queryClient.cancelQueries({ queryKey: ['dataset-summary'] });
        queryClient.setQueryData(['dataset-summary'], outcome.totals);
        await queryClient.invalidateQueries({ queryKey: ['dataset-records'] });
        await queryClient.invalidateQueries({ queryKey: ['dataset-record'] });
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không thể xử lý file.');
    } finally {
      setPending(null);
    }
  }

  return (
    <>
      <div className="dataset-section-heading">
        <div>
          <h2>Import dữ liệu</h2>
          <p>Kiểm tra file và nhập thêm hoặc thay thế bộ dữ liệu.</p>
        </div>
      </div>
      <section className="dataset-inventory" aria-label="Dữ liệu hiện tại" aria-live="polite">
        {[
          { label: 'Địa điểm', icon: MapPin, value: summary.data?.places },
          { label: 'Tin đăng', icon: House, value: summary.data?.listings },
          { label: 'Lịch xem', icon: CalendarDays, value: summary.data?.viewingSlots },
        ].map(({ label, icon: Icon, value }) => (
          <div className="inventory-card" key={label}>
            <span>
              <Icon size={18} /> {label}
            </span>
            <strong>{value === undefined ? '—' : value}</strong>
          </div>
        ))}
        {summary.isError && (
          <p role="alert">
            Không tải được số liệu. <button onClick={() => summary.refetch()}>Thử lại</button>
          </p>
        )}
      </section>
      <div className="dataset-grid">
        <section className="dataset-card" aria-label="Nhập dữ liệu">
          <h2>Nạp file JSON</h2>
          <p className="dataset-description">
            File chứa places và listings, tối đa 5 MB. Nạp thêm giữ nguyên bản ghi có ID đã tồn tại.
          </p>
          <label className="dataset-picker">
            <FileJson size={21} />
            <span>Chọn file JSON</span>
            <input
              type="file"
              accept=".json,application/json"
              disabled={!!pending}
              onChange={(event) => {
                const selected = event.target.files?.[0] ?? null;
                setFile(selected);
                setConfirmReplace(false);
                setResult(null);
                setError(selected && selected.size > 5 * 1024 * 1024 ? 'File vượt quá 5 MB.' : '');
              }}
            />
          </label>
          <div className="dataset-actions">
            <button
              className="dataset-submit secondary"
              disabled={!file || !!pending || file.size > 5 * 1024 * 1024}
              onClick={() => processFile('validate')}
            >
              {pending === 'validate' && <LoaderCircle size={17} className="animate-spin" />} Kiểm tra
              file
            </button>
            <button
              className="dataset-submit"
              disabled={!file || !!pending || file.size > 5 * 1024 * 1024}
              onClick={() => processFile('append')}
            >
              {pending === 'append' && <LoaderCircle size={17} className="animate-spin" />} Nạp thêm
            </button>
          </div>
          <button
            className="dataset-replace-trigger"
            disabled={!file || !!pending || file.size > 5 * 1024 * 1024 || confirmReplace}
            onClick={() => {
              setConfirmReplace(true);
              setResult(null);
              setError('');
            }}
          >
            {pending === 'replace' && <LoaderCircle size={17} className="animate-spin" />} Thay thế dữ
            liệu
          </button>
          {confirmReplace && (
            <section className="dataset-replace-confirm" aria-label="Xác nhận thay thế dữ liệu">
              <strong>Xóa bộ dữ liệu hiện tại?</strong>
              <p>
                Bộ tin mới sẽ thay thế toàn bộ tin đăng, địa điểm và lịch xem. Lịch hẹn, tin gửi mô phỏng
                và thẻ xác nhận liên quan bộ cũ sẽ bị xóa. Lịch sử chat và nhu cầu đã nhớ được giữ lại.
              </p>
              <p>File mới: {file?.name}</p>
              <div className="dataset-confirm-actions">
                <button onClick={() => setConfirmReplace(false)}>Hủy</button>
                <button className="dataset-danger" onClick={() => processFile('replace')}>
                  Xóa cũ và nạp mới
                </button>
              </div>
            </section>
          )}
        </section>
        <section className="dataset-card" aria-label="Kết quả xử lý">
          <h2>Kết quả xử lý</h2>
          <div aria-live="polite">
            {!error && !result && !pending && (
              <p className="dataset-empty">Chọn file JSON và thao tác để xem kết quả tại đây.</p>
            )}
            {pending && (
              <div className="dataset-empty flex items-center gap-2">
                <LoaderCircle className="animate-spin" size={18} /> Đang xử lý file…
              </div>
            )}

            {error && (
              <div className="dataset-result invalid" role="alert">
                {error}
              </div>
            )}
            {result?.valid && 'counts' in result && (
              <div className="dataset-result success">
                <strong>File hợp lệ</strong>
                <div>
                  {result.counts.places} địa điểm · {result.counts.listings} tin đăng
                </div>
              </div>
            )}
            {result?.valid && 'inserted' in result && (
              <div className="dataset-result success">
                <strong>{'removed' in result ? 'Đã thay thế dữ liệu' : 'Đã nạp thêm dữ liệu'}</strong>
                {'removed' in result && (
                  <div>
                    Đã xóa {result.removed.places} địa điểm và {result.removed.listings} tin đăng cũ.
                  </div>
                )}
                <div>
                  Đã thêm {result.inserted.places} địa điểm, {result.inserted.listings} tin đăng,{' '}
                  {result.inserted.viewingSlots} lịch xem.
                </div>
                {!('removed' in result) && (
                  <div>
                    Bỏ qua {result.skipped.places} địa điểm và {result.skipped.listings} tin đăng đã tồn
                    tại.
                  </div>
                )}
              </div>
            )}
            {result && !result.valid && (
              <div className="dataset-result invalid">
                <strong>File có {result.errorCount} lỗi</strong>
                <ul>
                  {result.errors.map((issue, index) => (
                    <li key={index}>
                      <code>{issue.path}</code>
                      <div>{issue.message}</div>
                    </li>
                  ))}
                </ul>
                {result.errorCount > result.errors.length && <div>Hiển thị 100 lỗi đầu tiên.</div>}
              </div>
            )}
          </div>
        </section>
      </div>
    </>
  );
}
