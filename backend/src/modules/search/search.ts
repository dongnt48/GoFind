import { Prisma } from '@prisma/client';
import { listingListSelect, listingRecord } from '../dataset/dataset-records';
import { redact } from '../../privacy';
import type { CriteriaValues } from '../memory/brief';
import { calendarDayDifference, extractBudget, foldVietnamese, normalizeVietnameseDate, vietnamDate } from './normalization';

export const searchSelect = {
  ...listingListSelect,
  ownerId: true,
  addressHint: true,
  lat: true,
  lng: true,
  postedAt: true,
  viewingSlots: {
    where: { isOpen: true },
    select: { id: true, startsAt: true },
    orderBy: { startsAt: 'asc' as const },
  },
} satisfies Prisma.ListingSelect;

type SearchRow = Prisma.ListingGetPayload<{ select: typeof searchSelect }>;
type Place = { name: string; aliases: string[]; lat: number; lng: number };
export type Pet = 'cat' | 'dog' | 'both' | 'any';
export type SearchCriteria = {
  areas: string[];
  budget: { value: number; inclusive: boolean } | null;
  bedrooms: number | null;
  pet: Pet | null;
  destination: { requested: string; place: Place | null } | null;
  viewingDate: string | null;
  limit: number;
};

const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const normalized = (value: string) => foldVietnamese(value).replace(/[^a-z0-9]+/g, ' ').trim().replace(/\bq (\d+)\b/g, 'q$1');
const within = (text: string, phrase: string) => !!phrase && new RegExp('(?:^| )' + escapeRegex(phrase) + '(?: |$)').test(text);

function areaMatches(text: string, areas: string[]) {
  const value = normalized(text);
  return areas.filter((area) => {
    const name = normalized(area);
    const district = name.match(/^quan (\d+)$/);
    return within(value, name) || !!(district && within(value, 'q' + district[1]));
  });
}

function splitDestination(text: string, places: Place[]) {
  const folded = foldVietnamese(text);
  const marker = /\b(?:(?:khoang cach|quang duong|duong di|di chuyen|so sanh)(?:\s+(?:khoang cach|quang duong|duong di|di chuyen|tu nha|tu (?:moi )?can(?: ho)?))*\s+(?:den|toi)|cach|gan)\s+/.exec(folded);
  if (!marker) return { searchText: text, destination: undefined };
  const start = marker.index + marker[0].length;
  const requested = text.slice(start).split(/[,;!?\n]|\.(?:\s+(?=\D)|$)|\s+(?:(?:rồi|và|sau đó)\s+(?:đặt|soạn|tìm|chọn|gửi)|(?:vào|lúc)\s+(?:thứ|ngày|chủ nhật|\d)|(?:tối đa|dưới|ngân sách|\d+\s*(?:phòng ngủ|PN)))/iu)[0].trim();
  const key = normalized(requested).replace(/\s+(?:giup minh|giup toi|nhe|duoc khong|bao xa|bao nhieu km)$/, '');
  const matches = places.flatMap((place) => [place.name, ...place.aliases].map((alias) => ({ place, alias: normalized(alias) })))
    .filter(({ alias }) => key === alias)
    .sort((a, b) => b.alias.length - a.alias.length);
  const place = matches[0]?.place ?? null;
  return {
    // Prevent a destination such as Quận 1 from becoming a rental-area filter.
    searchText: text.slice(0, marker.index) + ' ' + text.slice(start + requested.length),
    destination: requested ? { requested: redact(requested).slice(0, 120), place } : undefined,
  };
}

function rooms(text: string) {
  const value = foldVietnamese(text);
  if (/\bstudio\b/.test(value)) return 0;
  const number = '(\\d+|mot|hai|ba|bon|nam)';
  const match = value.match(new RegExp(`\\b${number}\\s*(?:phong\\s*ngu|pn)\\b`)) ??
    value.match(new RegExp(`\\b(?:so\\s+phong(?:\\s+ngu)?|phong\\s+ngu)\\s+(?:thanh|la|con|len|xuong)\\s*${number}\\b`));
  if (!match) return undefined;
  const words: Record<string, number> = { mot: 1, hai: 2, ba: 3, bon: 4, nam: 5 };
  return words[match[1]] ?? Number(match[1]);
}

function petPreference(text: string): Pet | null | undefined {
  const value = foldVietnamese(text);
  if (/\b(?:khong (?:co|nuoi)|khong can nuoi)\s+(?:thu cung|cho|meo)\b/.test(value)) return null;
  const cat = /\b(?:nuoi|co|cho nuoi)\s+(?:\d+\s+|mot\s+|hai\s+)?(?:be\s+|con\s+|chu\s+)?meo\b|\bmeo\s+(?:duoc|ok)\b/.test(value);
  const dog = /\b(?:nuoi|co|cho nuoi)\s+(?:\d+\s+|mot\s+|hai\s+)?(?:be\s+|con\s+|chu\s+)?cho\b|\bcho\s+(?:duoc|ok)\b/.test(value);
  if (/\b(?:cho va meo|meo va cho|cho,\s*meo|meo,\s*cho)\b/.test(value) || (cat && dog)) return 'both';
  if (cat) return 'cat';
  if (dog) return 'dog';
  if (/\b(?:nuoi|co)\s+thu cung\b/.test(value)) return 'any';
}

function unknownArea(text: string) {
  const match = text.match(/(?:^|\s)(?:ở|tại|khu vực)\s+([^,;.!?\n]+?)(?=\s+(?:tối đa|dưới|ngân sách|giá|có|cho|\d+\s*(?:phòng|pn)|với|thuê)|[,;.!?\n]|$)/iu);
  const area = match?.[1].trim();
  return area && !/^(đâu|gần đây|đó|này)$/iu.test(area) ? area : undefined;
}

export function parseSearch(text: string, areas: string[], places: Place[], now: Date) {
  const { searchText, destination } = splitDestination(text, places);
  const knownAreas = areaMatches(searchText, areas);
  const otherArea = knownAreas.length ? undefined : unknownArea(searchText);
  const folded = foldVietnamese(searchText);
  const limit = folded.match(/\btop\s*(\d{1,2})\b/) ??
    folded.match(/\b(?:chon|tim|goi y|so sanh|liet ke)(?:\s+cho (?:minh|toi))?\s+(\d{1,2})\s*(?:can|nha)\b/);
  const ordinalPattern = /\bcan\s+thu\s*(\d+|nhat|mot|hai|ba|tu|bon|nam|sau|bay|tam|chin|muoi)\b/;
  const ordinal = ordinalPattern.exec(foldVietnamese(text));
  const ordinalNames: Record<string, number> = { nhat: 1, mot: 1, hai: 2, ba: 3, tu: 4, bon: 4, nam: 5, sau: 6, bay: 7, tam: 8, chin: 9, muoi: 10 };
  const bedrooms = rooms(searchText);
  const pet = petPreference(searchText);
  const criteria: Partial<CriteriaValues> = {
    areas: knownAreas.length ? knownAreas : otherArea ? [otherArea] : undefined,
    budget: extractBudget(searchText),
    bedrooms: bedrooms !== undefined && bedrooms <= 100 ? bedrooms : undefined,
    pet: pet === null ? 'none' : pet,
  };
  return {
    criteria,
    wantsSearch: /\b(?:tim|thue|can ho|goi y|so sanh|can nao|top)\b/.test(folded) ||
      Object.values(criteria).some((value) => value !== undefined) || !!destination,
    destination: destination ?? null,
    viewingDate: normalizeVietnameseDate(foldVietnamese(text).replace(ordinalPattern, ''), now) ?? null,
    referenceIndex: ordinal ? (ordinalNames[ordinal[1]] ?? Number(ordinal[1])) - 1 : undefined,
    limit: limit ? Math.max(1, Math.min(10, Number(limit[1]))) : 3,
  };
}

function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const rad = Math.PI / 180;
  const hav = Math.sin((b.lat - a.lat) * rad / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin((b.lng - a.lng) * rad / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(Math.min(1, hav)));
}

export function matchesPet(policy: string, pet: Pet | null) {
  if (!pet) return true;
  if (policy === 'all_ok') return true;
  return (pet === 'cat' && policy === 'cat_ok') || (pet === 'dog' && policy === 'dog_ok') ||
    (pet === 'any' && ['cat_ok', 'dog_ok'].includes(policy));
}

function duplicateKey(row: SearchRow) {
  // Prefer an explicit unit identifier when available. Free text titles and descriptions may differ.
  const address = normalized(row.addressHint ?? '');
  const unit = address.match(/\b(?:can|phong|unit)(?: gia lap)?\s+([a-z]*\d+[a-z]*)\b/)?.[1];
  return JSON.stringify([row.ownerId, normalized(row.area), row.lat, row.lng, row.bedrooms, Number(row.sizeM2), unit ?? address]);
}

export function rankListings(rows: SearchRow[], criteria: SearchCriteria, now: Date, newerThan?: Date) {
  const groups = new Map<string, SearchRow>();
  const existingGroups = new Set<string>();
  const newest = [...rows].sort((a, b) => b.priceUpdatedAt.getTime() - a.priceUpdatedAt.getTime() ||
    b.postedAt.getTime() - a.postedAt.getTime() || a.id.localeCompare(b.id));
  for (const row of newest) {
    const key = duplicateKey(row);
    if (!groups.has(key)) groups.set(key, row);
    if (newerThan && row.postedAt <= newerThan) existingGroups.add(key);
  }
  const today = vietnamDate(now);
  const allowed = [...groups.entries()].filter(([key, row]) => {
    if (newerThan && (existingGroups.has(key) || row.postedAt > now)) return false;
    const budget = criteria.budget;
    return (!budget || (budget.inclusive ? Number(row.priceVnd) <= budget.value : Number(row.priceVnd) < budget.value)) &&
      matchesPet(row.petPolicy, criteria.pet);
  }).map(([, row]) => row);
  const place = criteria.destination?.place;
  const candidates = allowed.map((row) => {
    const priceStale = calendarDayDifference(row.priceUpdatedAt.toISOString().slice(0, 10), today) > 30;
    const distance = place ? distanceKm(row, place) : null;
    const viewingSlots = row.viewingSlots.map(({ startsAt }) => startsAt)
      .filter((startsAt) => startsAt > now && (!criteria.viewingDate || vietnamDate(startsAt) === criteria.viewingDate))
      .slice(0, 6).map((startsAt) => startsAt.toISOString());
    return { row, priceStale, distance, viewingSlots };
  });
  candidates.sort((a, b) => Number(a.priceStale) - Number(b.priceStale) ||
    (criteria.viewingDate ? Number(!a.viewingSlots.length) - Number(!b.viewingSlots.length) : 0) ||
    (place ? a.distance! - b.distance! : 0) || Number(a.row.priceVnd - b.row.priceVnd) ||
    Number(b.row.sizeM2) - Number(a.row.sizeM2) || a.row.id.localeCompare(b.row.id));
  return {
    criteria: {
      areas: criteria.areas.map((area) => redact(area)), budget: criteria.budget, bedrooms: criteria.bedrooms, pet: criteria.pet,
      destination: criteria.destination ? { requested: criteria.destination.requested, name: place ? redact(place.name) : null } : null,
      viewing_date: criteria.viewingDate, limit: criteria.limit,
    },
    as_of: now.toISOString(),
    total: candidates.length,
    duplicates_removed: rows.length - groups.size,
    listings: candidates.slice(0, criteria.limit).map(({ row, priceStale, distance, viewingSlots }) => ({
      ...listingRecord(row),
      price_stale: priceStale,
      distance_km: distance === null ? null : Math.round(distance * 100) / 100,
      viewing_slots: viewingSlots,
      reasons: [
        ...(priceStale ? ['Giá cần xác minh'] : ['Giá cập nhật trong 30 ngày']),
        'Phù hợp bộ lọc hiện tại',
        ...(criteria.viewingDate && viewingSlots.length ? ['Có lịch trống ngày yêu cầu'] : []),
      ],
    })),
  };
}

type SearchResult = ReturnType<typeof rankListings>;

// The assistant receives only normalized criteria and counts. No listing title, description,
// contact fields, or owner-dependent data are needed to compose the search response.
export function assistantSearchContext(result: SearchResult) {
  return { criteria: result.criteria, total: result.total, returned: result.listings.length };
}
