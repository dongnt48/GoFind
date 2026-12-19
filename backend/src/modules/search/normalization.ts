const DAY_MS = 86_400_000;
const VIETNAM_OFFSET = 7 * 3_600_000;

export function foldVietnamese(value: string) {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/đ/g, 'd');
}

export function vietnamDate(now: Date) {
  return new Date(now.getTime() + VIETNAM_OFFSET).toISOString().slice(0, 10);
}

export function calendarDayDifference(from: string, to: string) {
  return (Date.parse(to) - Date.parse(from)) / DAY_MS;
}

function validDate(year: number, month: number, day: number) {
  const iso = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const date = new Date(iso + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === iso ? iso : undefined;
}

/** Calendar dates use Vietnamese local days and Monday-based weeks. */
export function normalizeVietnameseDate(input: string, now: Date): string | undefined {
  const text = foldVietnamese(input);
  const today = vietnamDate(now);
  const base = Date.parse(today);
  const current = new Date(base);
  const iso = text.match(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/);
  if (iso) return validDate(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  const local = text.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?\b/);
  if (local) return validDate(Number(local[3] ?? current.getUTCFullYear()), Number(local[2]), Number(local[1]));
  const relative = text.match(/\b(hom nay|ngay mai|ngay kia|hom qua)\b/);
  if (relative) {
    const offsets = { 'hom nay': 0, 'ngay mai': 1, 'ngay kia': 2, 'hom qua': -1 } as const;
    return new Date(base + offsets[relative[1] as keyof typeof offsets] * DAY_MS).toISOString().slice(0, 10);
  }
  const weekday = text.match(/\b(thu\s*(?:[2-7]|hai|ba|tu|nam|sau|bay)|chu nhat)\b(?:\s+(tuan sau|tuan nay|tuan toi|nay|toi))?/);
  if (!weekday) return undefined;
  const names: Record<string, number> = { hai: 1, ba: 2, tu: 3, nam: 4, sau: 5, bay: 6 };
  const name = weekday[1].replace(/^thu\s*/, '');
  const target = name === 'chu nhat' ? 7 : (names[name] ?? Number(name) - 1);
  const currentDay = current.getUTCDay() || 7;
  let offset = target - currentDay;
  if (weekday[2] === 'tuan sau' || weekday[2] === 'tuan toi') offset += 7;
  else if (weekday[2] !== 'tuan nay' && offset < 0) offset += 7;
  return new Date(base + offset * DAY_MS).toISOString().slice(0, 10);
}

const amountPattern = /\b(\d+(?:[.,]\d+)*)\s*(ty|ti|toi|trieu|tr|cu|nghin|ngan|k|vnd|dong|d)(?![a-z])(?:\s*(\d{1,3})(?![\d.,/:-]|\s*(?:phong|pn|can|gio|ngay|m2)\b)(?:\s*(trieu|tr|cu|nghin|ngan|k|vnd|dong|d)(?![a-z]))?)?/;
const units: Record<string, number> = {
  ty: 1e9, ti: 1e9, toi: 1e9, trieu: 1e6, tr: 1e6, cu: 1e6,
  nghin: 1e3, ngan: 1e3, k: 1e3, vnd: 1, dong: 1, d: 1,
};

function parseNumber(value: string) {
  if (/^\d{1,3}(?:[.,]\d{3})+$/.test(value)) return Number(value.replace(/[.,]/g, ''));
  return Number(value.replace(',', '.'));
}

/** Returns VND, including Vietnamese shorthand such as 1 tỏi 2 or 12tr5. */
export function normalizeVietnameseMoney(input: string): number | undefined {
  const text = foldVietnamese(input).trim();
  if (/^-\s*\d/.test(text)) return undefined;
  const match = text.match(amountPattern);
  if (!match) {
    if (!/^\d+(?:[.,]\d{3})*$/.test(text)) return undefined;
    const amount = parseNumber(text);
    return Number.isSafeInteger(amount) && amount > 0 ? amount : undefined;
  }
  const unit = units[match[2]];
  const main = unit > 1 && !/^\d{1,3}(?:\.\d{3})+$/.test(match[1])
    ? Number(match[1].replace(',', '.')) : parseNumber(match[1]);
  const tail = match[3] && unit > 1
    ? match[4] ? Number(match[3]) * units[match[4]] : Number('0.' + match[3]) * unit
    : 0;
  const result = Math.round(main * unit + tail);
  return Number.isSafeInteger(result) && result > 0 ? result : undefined;
}

export function extractBudget(input: string) {
  const text = foldVietnamese(input);
  const match = text.match(amountPattern) ?? text.match(/\b(?:ngan sach|toi da|duoi|khong qua|gia thue)\s*(\d{6,}|\d{1,3}(?:[.,]\d{3})+)\b/);
  if (!match) {
    const amount = /^\s*(?:\d{6,}|\d{1,3}(?:[.,]\d{3}){2,})\s*$/.test(text)
      ? normalizeVietnameseMoney(text) : undefined;
    return amount ? { value: amount, inclusive: true } : undefined;
  }
  const amount = normalizeVietnameseMoney(match[0]) ?? normalizeVietnameseMoney(match[1]);
  if (amount === undefined) return undefined;
  const before = text.slice(0, match.index ?? 0);
  if (/(?:^|[^\d])-\s*$/.test(before)) return undefined;
  const exclusive = /\b(?:duoi|thap hon|nho hon)\s*$/.test(before);
  return { value: amount, inclusive: !exclusive };
}
