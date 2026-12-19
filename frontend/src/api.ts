export type Message = { id: string; sender: 'assistant' | 'user'; text: string; turn: number };
export type Conversation = { id: string; messages: Message[] };
export type Summary = { id: string; title: string; updatedAt: string; turns: number };
type Reply = { conversationId: string; turn: number; mode: 'mock'; messages: Message[] };

async function request<T>(path: string, body?: object): Promise<T> {
  const response = await fetch('/api/' + path, {
    ...(body && {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new Error(data?.message ?? 'Không thể kết nối. Vui lòng thử lại.');
  }
  return response.json();
}
export const conversations = () => request<Summary[]>('conversations');
export const history = (id: string) => request<Conversation>('conversations/' + encodeURIComponent(id));
export const send = ({ id, text }: { id?: string; text: string }) =>
  request<Reply>('chat', { conversationId: id, text });

export type DatasetCounts = { places: number; listings: number; viewingSlots: number };
type DatasetError = { valid: false; errorCount: number; errors: { path: string; message: string }[] };
export type DatasetValidation =
  { valid: true; counts: Omit<DatasetCounts, 'viewingSlots'> } | DatasetError;
export type DatasetAppend =
  | {
      valid: true;
      inserted: DatasetCounts;
      skipped: Omit<DatasetCounts, 'viewingSlots'>;
      totals: DatasetCounts;
    }
  | DatasetError;

export type DatasetReplace =
  (Extract<DatasetAppend, { valid: true }> & { removed: DatasetCounts }) | DatasetError;

export const datasetSummary = () => request<DatasetCounts>('datasets/summary');

async function sendDataset<T>(action: 'validate' | 'append' | 'replace', file: File): Promise<T> {
  const response = await fetch('/api/datasets/' + action, {
    method: 'POST',
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      ...(action === 'replace' && { 'X-Confirm-Replace': 'true' }),
    },
    body: file,
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) {
    throw new Error(
      response.status === 413 ? 'File vượt quá 5 MB.' : 'Không thể xử lý file. Vui lòng thử lại.',
    );
  }
  return response.json();
}

export const validateDataset = (file: File) => sendDataset<DatasetValidation>('validate', file);
export const appendDataset = (file: File) => sendDataset<DatasetAppend>('append', file);

export const replaceDataset = (file: File) => sendDataset<DatasetReplace>('replace', file);

export type RecordKind = 'listings' | 'places';
export type PlaceRecord = {
  id: string;
  name: string;
  aliases: string[];
  lat: number;
  lng: number;
};
export type ListingRecord = {
  id: string;
  title: string;
  area: string;
  price_vnd: number;
  price_updated_at: string;
  bedrooms: number;
  size_m2: number;
  pet_policy: string;
  status: string;
};
export type ListingDetail = ListingRecord & {
  address_hint: string;
  lat: number;
  lng: number;
  description: string;
  contact: { owner_id: string; name: string; phone: string };
  viewing_slots: string[];
  posted_at: string;
};
export type RecordPage<T> = { items: T[]; total: number; page: number; pageSize: number };

export function listDatasetRecords(kind: RecordKind, page: number) {
  return request<RecordPage<ListingRecord | PlaceRecord>>('datasets/' + kind + '?page=' + page);
}
export const getDatasetRecord = (kind: RecordKind, id: string) =>
  request<ListingDetail | PlaceRecord>('datasets/' + kind + '/' + encodeURIComponent(id));
export const createDatasetRecord = (kind: RecordKind, body: object) =>
  request<DatasetAppend>('datasets/' + kind, body);
