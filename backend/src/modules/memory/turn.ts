import { intent } from '@gofind/assistant-contract';
import { ConflictException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { z } from 'zod';
import type { DatasetService } from '../dataset/dataset.service';
import { listingRecord } from '../dataset/dataset-records';
import { foldVietnamese, vietnamDate } from '../search/normalization';
import { parseSearch, type SearchCriteria } from '../search/search';
import { type Brief, type CriteriaValues, type Field, fields, sameValue, setCriterion, values } from './brief';

const choiceSchema = z.object({ id: z.string(), label: z.string(), reply: z.string() });
const pendingSchema = z.object({
  question: z.object({
    kind: z.enum(['missing', 'reference', 'ambiguous_value', 'ambiguous_intent', 'conflict']),
    text: z.string(),
    choices: z.array(choiceSchema),
  }),
  version: z.number().int(),
  turn: z.number().int(),
  planVersion: z.number().int().positive().optional(),
  referenceIds: z.array(z.string()).optional(),
  action: z.enum(['view', 'draft']).optional(),
  reviewField: z.enum(fields).optional(),
  candidate: z.unknown().optional(),
  viewingDate: z.iso.date().optional(),
});
type Pending = z.infer<typeof pendingSchema>;
type Question = Pending['question'];
type Choice = Question['choices'][number];

const choice = (id: string, label: string, reply = label): Choice => ({ id, label, reply });
const question = (kind: Question['kind'], text: string, choices: Choice[] = []): Question => ({ kind, text, choices });
const money = (amount: number) => amount % 1_000_000 === 0 ? `${amount / 1_000_000} triệu` : amount.toLocaleString('vi-VN') + ' đ';
const budgetLabel = (budget: CriteriaValues['budget']) => (budget.inclusive ? 'tối đa ' : 'dưới ') + money(budget.value);
const dayLabel = (date: string) => date.split('-').reverse().join('/');
const hourLabel = (date: Date) => date.toLocaleTimeString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit' });
const required = ['areas', 'budget', 'bedrooms'] as const;
const labels: Record<Field, string> = { areas: 'khu vực', budget: 'ngân sách', bedrooms: 'số phòng ngủ', pet: 'thú cưng' };
const petLabel = { cat: 'nuôi mèo', dog: 'nuôi chó', both: 'nuôi chó và mèo', any: 'nuôi thú cưng', none: 'không nuôi thú cưng' };
function fieldLabel(field: Field, value: CriteriaValues[Field]) {
  switch (field) {
    case 'areas': return (value as CriteriaValues['areas']).join(', ');
    case 'budget': return budgetLabel(value as CriteriaValues['budget']);
    case 'bedrooms': return value === 0 ? 'Studio' : `${value} phòng ngủ`;
    case 'pet': return petLabel[value as CriteriaValues['pet']];
  }
}

export type ConversationMemory = {
  lastResultIds: string[];
  selectedListingId: string | null;
  pendingQuestion: unknown;
};

type TurnInput = { text: string; choiceId?: string; choiceTurn?: number };
export async function prepareTurn(
  db: Prisma.TransactionClient, dataset: DatasetService, brief: Brief, session: ConversationMemory,
  input: TurnInput, now: Date, turn: number,
) {
  const parsedPending = pendingSchema.safeParse(session.pendingQuestion);
  const pending = parsedPending.success && parsedPending.data.version === brief.version ? parsedPending.data : undefined;
  const answer = input.choiceId ? pending?.question.choices.find((item) => item.id === input.choiceId) : undefined;
  if (input.choiceId && (!answer || pending?.turn !== input.choiceTurn)) {
    throw new ConflictException('Câu hỏi đã thay đổi. Hãy tải lại cuộc trò chuyện.');
  }

  const text = answer?.reply ?? input.text;
  const folded = foldVietnamese(text);
  const options = await dataset.searchOptions(db);
  const parsed = parseSearch(text, options.areas, options.places, now);
  const { criteria } = brief;
  const apply = <K extends Field>(field: K, value: CriteriaValues[K], source: 'chat' | 'inference' | 'clarification') => {
    const before = { ...criteria[field] };
    const previous = criteria[field];
    if (source === 'inference' && previous.status === 'inferred' && sameValue(previous.value, value)) return;
    setCriterion(criteria, field, value, source, now);
    if (!sameValue(criteria[field], before)) {
      if (!sameValue(before.value, value) || before.status === 'stale') brief.last_search_at = null;
    }
  };

  let followUp: Question | undefined;
  let reviewField: Field | undefined;
  let candidate: unknown;
  const fuzzyBudget = /\b(?:hon|tren|duoi|tam|khoang)\s+(?:mot\s+)?chuc\s*(?:trieu|cu)\b|\b(?:re re|vua tui tien|ngan sach linh hoat)\b|\b\d+(?:[.,]\d+)?\s*(?:[-–—]|den|toi)\s*\d+(?:[.,]\d+)?\s*(?:trieu|cu|ty|toi|tr)\b/.test(folded);
  const approximate = /\b(?:tam|khoang|uoc chung|xap xi)\s*\d/.test(folded);
  const resolving = pending?.reviewField;
  let resolvedReview = false;
  const newReviewValue = resolving && !(resolving === 'budget' && (approximate || fuzzyBudget))
    ? parsed.criteria[resolving] : undefined;
  if (resolving && (answer?.id === 'keep' || answer?.id === 'accept' || /^(?:giu|xac nhan|dung|dong y|doi)(?:\b|$)/.test(folded) || newReviewValue !== undefined)) {
    const keep = answer?.id === 'keep' || /^giu\b/.test(folded);
    const accept = answer?.id === 'accept' || /^(?:doi|dong y|dung|xac nhan)\b/.test(folded);
    const value = keep ? criteria[resolving].value : newReviewValue ?? (accept ? pending.candidate ?? criteria[resolving].value : undefined);
    const validated = values[resolving].safeParse(value);
    if (validated.success) {
      apply(resolving, validated.data, 'clarification');
      resolvedReview = true;
    }
  }

  if (fuzzyBudget) {
    followUp = question('ambiguous_value', 'Bạn muốn đặt trần ngân sách chính xác bao nhiêu mỗi tháng?');
  }
  const explicitChange: Record<Field, RegExp> = {
    budget: /\b(?:doi|thay doi|cap nhat)\s+(?:ngan sach|gia|muc gia)\b/,
    areas: /\b(?:doi|thay doi|cap nhat)\s+khu vuc\b/,
    bedrooms: /\b(?:doi|thay doi|cap nhat)\s+(?:so\s+)?phong(?:\s+ngu)?\b/,
    pet: /\b(?:doi|thay doi|cap nhat)\s+(?:dieu kien\s+)?thu cung\b/,
  };
  for (const field of ['budget', 'areas', 'bedrooms', 'pet'] as const) {
    if (field === resolving && resolvedReview) continue;
    const parsedValue = values[field].safeParse(parsed.criteria[field]);
    if (!parsedValue.success || (field === 'budget' && fuzzyBudget)) continue;
    const value = parsedValue.data;
    const previous = criteria[field];
    const approximateField = field === 'budget' && approximate;
    if (previous.status === 'confirmed' && previous.value !== null && !sameValue(previous.value, value) && !explicitChange[field].test(folded)) {
      if (!followUp) {
        reviewField = field;
        candidate = value;
        const oldLabel = fieldLabel(field, previous.value);
        const newLabel = fieldLabel(field, value);
        followUp = question('conflict', `Bạn muốn giữ ${labels[field]} ${oldLabel} hay đổi sang ${newLabel}?`, [
          choice('keep', `Giữ ${oldLabel}`, 'Giữ tiêu chí cũ'),
          choice('accept', `Đổi sang ${newLabel}`, 'Đổi sang tiêu chí mới'),
        ]);
      }
      continue;
    }
    if (sameValue(previous.value, value) && previous.status === 'confirmed') continue;
    apply(field, value, approximateField ? 'inference' : 'chat');
  }

  const wantsNew = /\b(?:can|tin)(?:\s+(?:nao|dang))?\s+moi\b/.test(folded);
  const { referenceIndex } = parsed;
  const priorIds = pending?.referenceIds ?? session.lastResultIds;
  const typedListing = priorIds.find((id) => foldVietnamese(id) === folded ||
    folded.includes('can ' + foldVietnamese(id) + ' ') || folded.endsWith('can ' + foldVietnamese(id)));
  const namedListing = /\bchon can\s+(?!thu\b|do\b|nay\b|kia\b|tot nhat\b)[a-z\d]/.test(folded);
  const reference = !!typedListing || namedListing || referenceIndex !== undefined ||
    /\b(?:can do|can nay|can kia|can tot nhat|chon can)\b/.test(folded) || answer?.id.startsWith('listing:');
  const wantsView = /\b(?:dat lich|xem nha|xem can|lich trong|lich xem)\b/.test(folded);
  const wantsDraft = /\b(?:soan|viet)\s+(?:san\s+)?(?:nhap\s+)?tin(?:\s+nhan)?\b/.test(folded);
  const sends = /\b(?:gui tin|nhan tin|gui luon)\b/.test(folded) && !wantsDraft;
  const ambiguousIntent = /\blien he\b/.test(folded) && !/\bso lien he\b/.test(folded) &&
    !sends && !wantsDraft && !wantsView && !parsed.wantsSearch;
  const usesPendingAction = !!(answer || reference || parsed.viewingDate || /^(?:luc\s+)?\d{1,2}(?:[:h]|\s+gio)/.test(folded));
  const action = wantsView ? 'view' : wantsDraft || (sends && !ambiguousIntent) ? 'draft' : usesPendingAction ? pending?.action : undefined;
  const viewingDate = parsed.viewingDate ?? (usesPendingAction ? pending?.viewingDate : null) ?? null;

  const usable = <K extends Field>(field: K): CriteriaValues[K] | null => {
    const entry = criteria[field];
    return (entry.status === 'confirmed' || entry.status === 'inferred') ? entry.value as CriteriaValues[K] : null;
  };
  const pet = usable('pet');
  const searchCriteria: SearchCriteria = {
    areas: (usable('areas') ?? []).map((area) =>
      options.areas.find((available) => foldVietnamese(available) === foldVietnamese(area)) ?? area),
    budget: usable('budget'),
    bedrooms: usable('bedrooms'),
    pet: pet === 'none' ? null : pet,
    destination: parsed.destination,
    viewingDate,
    limit: parsed.limit,
  };
  const missingField = required.find((field) => usable(field) === null);
  const assumptionLines: string[] = [];
  const notes: string[] = [];
  let result: Awaited<ReturnType<DatasetService['search']>> | undefined;
  let lastResultIds = session.lastResultIds;
  let selectedListingId = session.selectedListingId;
  let selected: ReturnType<typeof listingRecord> | undefined;
  let bookingSlotId: string | undefined;

  // Prepare read-only results even if a clarification is still needed.
  const explicitSearch = /\b(?:tim|so sanh|top|goi y|liet ke|can nao)\b/.test(folded);
  const wantsSearch = wantsNew || explicitSearch || ((!reference && !action && !ambiguousIntent && !sends) &&
    (parsed.wantsSearch || !!followUp || resolvedReview));
  const previousSearch = brief.last_search_at;
  const newerThan = wantsNew && previousSearch ? new Date(previousSearch) : undefined;
  if (wantsSearch) {
    result = await dataset.search(db, searchCriteria, now, newerThan);
    lastResultIds = result.listings.map(({ id }) => id);
    if (criteria.budget.status === 'inferred' && searchCriteria.budget) {
      assumptionLines.push(`Tạm dùng ngân sách ${budgetLabel(searchCriteria.budget)}. Bạn có thể chỉnh trong Search Brief.`);
    } else if (missingField) {
      assumptionLines.push('Kết quả tạm thời dùng các tiêu chí đã có. Bạn có thể bổ sung trong Search Brief.');
    }
    if (wantsNew) {
      if (!newerThan) assumptionLines.push('Chưa có mốc tìm trước cho bộ tiêu chí này. Mình hiển thị kết quả hiện tại để tạo mốc mới.');
    }
  }

  const directId = answer?.id.startsWith('listing:') ? answer.id.slice('listing:'.length) : typedListing;
  const best = /\bcan tot nhat\b/.test(folded);
  const referencedId = directId ?? (referenceIndex !== undefined ? priorIds[referenceIndex] :
    best ? (result?.listings[0]?.id ?? priorIds[0]) :
    namedListing ? undefined : selectedListingId ?? (priorIds.length === 1 ? priorIds[0] : undefined));
  const needsListing = reference || !!action;
  if (needsListing && !followUp) {
    const ids = [...new Set([...(referencedId ? [referencedId] : []), ...priorIds, ...lastResultIds])].slice(0, 21);
    const rows = await dataset.activeListings(db, ids);
    const row = rows.find(({ id }) => id === referencedId);
    if (!row) {
      const candidates = (priorIds.length ? priorIds : lastResultIds).flatMap((id) => {
        const item = rows.find((listing) => listing.id === id);
        return item ? [choice('listing:' + id, `${redactedTitle(listingRecord(item).title)} · ${id}`, 'Chọn căn ' + id)] : [];
      });
      followUp = question('reference', action === 'view' ? 'Bạn muốn đặt lịch xem căn nào?' : 'Bạn đang nhắc tới căn nào?', candidates);
      selectedListingId = null;
    } else {
      selected = listingRecord(row);
      selectedListingId = row.id;
      notes.push(`Bạn đang chọn ${selected.title} (${selected.id}).`);
      if (action === 'view') {
        const slots = row.viewingSlots.map(({ startsAt }) => startsAt).filter((slot) => slot > now);
        const requestedSlot = answer?.id.startsWith('slot:') ? answer.id.slice(5) : undefined;
        const typedHour = /(?:\bluc\s+|^)(\d{1,2})(?::([0-5]\d)|\s*h\s*([0-5]\d)?|\s+gio)\b/.exec(folded);
        const sameDay = viewingDate ? slots.filter((slot) => vietnamDate(slot) === viewingDate) : [];
        const selectedSlot = slots.find((slot) => slot.toISOString() === requestedSlot) ??
          (typedHour ? sameDay.find((slot) => hourLabel(slot) === `${typedHour[1].padStart(2, '0')}:${typedHour[2] ?? typedHour[3] ?? '00'}`) : undefined);
        if (selectedSlot) {
          bookingSlotId = row.viewingSlots.find(slot => slot.startsAt.getTime() === selectedSlot.getTime())?.id;
          notes.push(`Khung giờ ${hourLabel(selectedSlot)} ngày ${dayLabel(vietnamDate(selectedSlot))} còn trống.`);
        } else if (viewingDate && sameDay.length) {
          followUp = question('missing', `Bạn muốn xem căn này lúc mấy giờ ngày ${dayLabel(viewingDate)}?`,
            sameDay.slice(0, 6).map((slot) => choice('slot:' + slot.toISOString(), hourLabel(slot), 'Lúc ' + hourLabel(slot))));
        } else if (slots.length) {
          if (viewingDate) notes.push(`Căn này hết lịch trống ngày ${dayLabel(viewingDate)}.`);
          followUp = question('missing', 'Bạn muốn xem căn này vào ngày nào?',
            [...new Set(slots.map(vietnamDate))].slice(0, 5).map((day) => choice('date:' + day, dayLabel(day), day)));
        } else {
          notes.push('Căn này chưa có lịch xem còn trống.');
        }

      }
    }
  }

  if (!followUp && ambiguousIntent) {
    followUp = question('ambiguous_intent', 'Bạn muốn soạn tin nhắn nháp hay chuẩn bị lịch xem nhà?', [
      choice('draft', 'Soạn tin nháp', 'Soạn tin nhắn'), choice('view', 'Chuẩn bị lịch xem', 'Đặt lịch xem nhà'),
    ]);
  }
  if (!followUp && wantsSearch && missingField) {
    const available = missingField === 'areas' ? undefined : await dataset.searchChoices(db, searchCriteria);
    const prompts = {
      areas: ['Bạn muốn thuê ở khu vực nào?', options.areas.filter((area) => values.areas.safeParse([area]).success).slice(0, 6).map((area) => choice('area:' + area, area, 'Khu vực ' + area))],
      budget: ['Bạn dự định chi tối đa bao nhiêu mỗi tháng?', available?.budgets.map((budget) => choice('budget:' + budget, money(budget), 'Tối đa ' + budget + ' VND')) ?? []],
      bedrooms: ['Bạn cần căn có mấy phòng ngủ?', available?.bedrooms.map((bedrooms) => choice('bedrooms:' + bedrooms, bedrooms === 0 ? 'Studio' : bedrooms + ' phòng ngủ')) ?? []],
    } satisfies Record<typeof missingField, [string, Choice[]]>;
    const [prompt, choices] = prompts[missingField];
    followUp = question('missing', prompt, choices);
  }
  if (!followUp && wantsSearch && criteria.budget.status === 'inferred' && searchCriteria.budget) {
    reviewField = 'budget';
    candidate = searchCriteria.budget;
    followUp = question('missing', `Bạn xác nhận ngân sách ${budgetLabel(searchCriteria.budget)}?`,
      [choice('accept', 'Xác nhận ngân sách', 'Xác nhận ngân sách')]);
  }
  if (!followUp && resolving && !resolvedReview && !explicitSearch && !action && !reference) {
    followUp = pending?.question;
    reviewField = resolving;
    candidate = pending?.candidate;
  }

  if (result && !missingField && !fuzzyBudget && !reviewField && criteria.budget.status !== 'inferred') {
    if (!previousSearch || Date.parse(previousSearch) <= now.getTime()) brief.last_search_at = now.toISOString();
  }
  if (wantsView || action === 'view' || sends) notes.push('Mình chưa thực hiện đặt lịch hoặc gửi tin.');
  if (fuzzyBudget && followUp?.kind === 'ambiguous_value') {
    const available = await dataset.searchChoices(db, searchCriteria);
    followUp.choices = available.budgets.map((budget) => choice('budget:' + budget, money(budget), 'Tối đa ' + budget + ' VND'));
  }
  const nextPending = followUp ? {
    question: followUp, version: brief.version, turn, reviewField, candidate,
    action: followUp.kind === 'conflict' ? undefined : action,
    viewingDate: viewingDate ?? undefined,
    referenceIds: followUp.kind === 'reference' ? (priorIds.length ? priorIds : lastResultIds) : undefined,
  } satisfies Pending : null;
  const assistantIntent = result ? (newerThan ? intent.newListings : intent.search) : intent.greeting;
  return { text, viewing: action === 'view', drafting: wantsDraft || action === 'draft',
    bookingSlotId, resumedPlanVersion: pending?.planVersion && (answer || usesPendingAction || resolvedReview || parsed.wantsSearch)
      ? pending.planVersion : undefined,
    commitment: wantsView || action === 'view' || sends, comparing: !!parsed.destination || /\bso sanh\b/.test(folded),
    intent: assistantIntent, result, notes, assumptions: assumptionLines, question: followUp, selected, lastResultIds, selectedListingId, nextPending };
}

function redactedTitle(title: string) {
  return title.slice(0, 120);
}
