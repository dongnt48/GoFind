type Message = { id: string; sender: 'assistant' | 'user'; text: string; turn: number; searchResult?: SearchResult | null; chatDetails?: ChatDetails | null };
export type Conversation = { id: string; messages: Message[] };
type Summary = { id: string; title: string; updatedAt: string; turns: number };
type Reply = { conversationId: string; turn: number; mode: 'mock' | 'model' | 'fallback'; messages: Message[] };

export async function request<T>(path: string, body?: object, chatIdentity?: string): Promise<T> {
  const response = await fetch('/api/' + path, {
    ...(body && {
      method: 'POST',
      body: JSON.stringify(body),
    }),
    headers: {
      ...(body && { 'Content-Type': 'application/json' }),
      ...(chatIdentity && { 'X-Chat-Identity': encodeURIComponent(chatIdentity) }),
    },
    signal: AbortSignal.timeout(55000),
  });
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new Error(data?.message ?? 'Không thể kết nối. Vui lòng thử lại.');
  }
  return response.json();
}
export const conversations = (actor: string) => request<Summary[]>('conversations', undefined, actor);
export const history = (id: string, actor: string) => request<Conversation>('conversations/' + encodeURIComponent(id), undefined, actor);
export const send = ({ id, text, actor, choiceId, choiceTurn }: { id?: string; text: string; actor: string; choiceId?: string; choiceTurn?: number }) =>
  request<Reply>('chat', { conversationId: id, text, choiceId, choiceTurn }, actor);

type ChatDetails = {
  question?: { kind: string; text: string; choices: { id: string; label: string; reply: string }[] };
  selected_listing?: ListingRecord;
  assumptions: string[];
  choice_turn: number; planVersion?: number;
};

export type BriefValues = {
  areas: string[];
  budget: { value: number; inclusive: boolean };
  bedrooms: number;
  pet: 'cat' | 'dog' | 'both' | 'any' | 'none';
};
export type BriefField = keyof BriefValues;
export type BriefEntry<T> = {
  value: T | null;
  status: 'confirmed' | 'inferred' | 'missing' | 'stale';
  source: 'chat' | 'manual' | 'inference' | 'clarification' | null;
  confirmed_at: string | null;
  updated_at: string | null;
};
export type SearchBrief = {
  version: number;
  last_search_at: string | null;
  criteria: { [K in BriefField]: BriefEntry<BriefValues[K]> };
};
export const getSearchBrief = (actor: string) => request<SearchBrief>('search-brief', undefined, actor);
export const updateSearchBrief = ({ actor, ...body }: { actor: string; field: BriefField; value: BriefValues[BriefField] | null; version: number }) =>
  request<SearchBrief>('search-brief', body, actor);

type DatasetCounts = { places: number; listings: number; viewingSlots: number };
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
export type ListingScope = 'catalogue' | 'evaluation';
type PlaceRecord = {
  id: string;
  name: string;
  aliases: string[];
  lat: number;
  lng: number;
};
type ListingRecord = {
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
type SearchListing = ListingRecord & {
  price_stale: boolean;
  distance_km: number | null;
  viewing_slots: string[];
  reasons: string[];
};
export type SearchResult = {
  criteria: {
    areas: string[];
    budget: { value: number; inclusive: boolean } | null;
    bedrooms: number | null;
    pet: 'cat' | 'dog' | 'both' | 'any' | null;
    destination: { requested: string; name: string | null } | null;
    viewing_date: string | null;
    limit: number;
  };
  as_of: string;
  total: number;
  duplicates_removed: number;
  listings: SearchListing[];
};
type ListingDetail = ListingRecord & {
  viewer: ViewerIdentity & { is_own_listing: boolean };
  address_hint: string;
  lat: number;
  lng: number;
  description: string;
  contact: { owner_id: string; name: string; phone: string };
  viewing_slots: string[];
  posted_at: string;
};
export type RecordPage<T> = { items: T[]; total: number; page: number; pageSize: number };

function recordEndpoint(kind: RecordKind, scope: ListingScope) {
  return scope === 'catalogue' && kind === 'listings' ? 'listings' : 'datasets/' + kind;
}

export function listDatasetRecords(kind: RecordKind, page: number, scope: ListingScope = 'evaluation') {
  return request<RecordPage<ListingDetail | PlaceRecord>>(recordEndpoint(kind, scope) + '?page=' + page);
}
export const getDatasetRecord = (kind: RecordKind, id: string, scope: ListingScope = 'evaluation') =>
  request<ListingDetail | PlaceRecord>(recordEndpoint(kind, scope) + '/' + encodeURIComponent(id));
export const createDatasetRecord = (kind: RecordKind, body: object, scope: ListingScope = 'evaluation') =>
  request<DatasetAppend>(recordEndpoint(kind, scope), body);

export type ViewerIdentity =
  { role: 'guest' | 'renter'; owner_id: null } | { role: 'owner'; owner_id: string };
export function chatIdentityKey(viewer: ViewerIdentity) {
  return viewer.role === 'owner' ? 'owner:' + viewer.owner_id : viewer.role;
}
export type OwnerOption = { id: string; name: string };

export const currentIdentity = () => request<ViewerIdentity>('evaluation/identity');
export const selectIdentity = (
  selection: { role: 'guest' | 'renter' } | { role: 'owner'; owner_id: string },
) => request<ViewerIdentity>('evaluation/identity', selection);
export const evaluationOwners = () => request<OwnerOption[]>('evaluation/owners');

type EvaluationClock = { now: string; timezone: 'Asia/Ho_Chi_Minh'; fixed: boolean };
export const currentClock = () => request<EvaluationClock>('evaluation/clock');
export const selectClock = (now: string | null) => request<EvaluationClock>('evaluation/clock', { now });

export async function resetEvaluation(): Promise<{ ok: boolean }> {
  const response = await fetch('/api/evaluation/reset', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Confirm-Reset': 'true' },
    body: '{}',
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new Error(data?.message ?? 'Không thể reset toàn bộ. Vui lòng thử lại.');
  }
  try {
    for (const key of Object.keys(sessionStorage)) {
      if (key.startsWith('gofind:')) sessionStorage.removeItem(key);
    }
  } catch { /* Ignore storage restrictions. */ }
  window.dispatchEvent(new Event('gofind:reset'));
  return response.json();
}
