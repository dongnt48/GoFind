import { intent, type Intent } from '@gofind/assistant-contract';
import { Annotation, END, START, StateGraph } from '@langchain/langgraph';
import { z } from 'zod';

export const searchContextSchema = z.strictObject({
  criteria: z.strictObject({
    areas: z.array(z.string()),
    budget: z.strictObject({ value: z.number().int().positive(), inclusive: z.boolean() }).nullable(),
    bedrooms: z.number().int().nonnegative().nullable(),
    pet: z.enum(['cat', 'dog', 'both', 'any']).nullable(),
    destination: z.strictObject({ requested: z.string(), name: z.string().nullable() }).nullable(),
    viewing_date: z.iso.date().nullable(),
    limit: z.number().int().min(1).max(10),
  }),
  total: z.number().int().nonnegative(),
  returned: z.number().int().nonnegative(),
});
type SearchContext = z.infer<typeof searchContextSchema>;

const State = Annotation.Root({
  requestedIntent: Annotation<Intent>(),
  search: Annotation<SearchContext | null>(),
  answer: Annotation<string>(),
});

function formatMoney(value: number) {
  if (value >= 1_000_000_000) return `${(value / 1_000_000_000).toLocaleString('vi-VN')} tỷ`;
  if (value >= 1_000_000) return `${(value / 1_000_000).toLocaleString('vi-VN')} triệu`;
  return value.toLocaleString('vi-VN') + ' đ';
}

function compose({ requestedIntent, search }: typeof State.State) {
  if (!search) return { answer: 'Chào bạn! Mình có thể giúp bạn tìm nhà.' };
  const { criteria, total, returned } = search;
  const pets = { cat: 'nuôi mèo', dog: 'nuôi chó', both: 'nuôi chó và mèo', any: 'nuôi thú cưng' };
  const details = [
    criteria.bedrooms === null ? 'nhà' : criteria.bedrooms === 0 ? 'studio' : `${criteria.bedrooms} phòng ngủ`,
    criteria.areas.length && 'ở ' + criteria.areas.join(' hoặc '),
    criteria.budget && `${criteria.budget.inclusive ? 'tối đa' : 'dưới'} ${formatMoney(criteria.budget.value)}`,
    criteria.pet && pets[criteria.pet],
  ].filter(Boolean).join(', ');
  const category = requestedIntent === intent.newListings ? 'căn mới' : 'căn';
  const formatDay = (iso: string) => iso.split('-').reverse().join('/');
  const notes: string[] = [];
  if (criteria.destination) {
    notes.push(
      criteria.destination.name
        ? `khoảng cách tới ${criteria.destination.name} là ước tính đường thẳng từ tọa độ`
        : `Chưa có dữ liệu tọa độ cho ${criteria.destination.requested}`,
    );
  }
  if (criteria.viewing_date) notes.push(`ngày xem dự kiến ${formatDay(criteria.viewing_date)}`);
  const suffix = notes.length ? ` (${notes.join('; ')})` : '';
  const lead = total
    ? `Theo nhu cầu tìm ${details}, hiện có ${total} ${category} phù hợp — mình đã chọn ra ${returned} căn tốt nhất${suffix}.`
    : requestedIntent === intent.newListings
      ? `Với nhu cầu tìm ${details}: Chưa có căn mới phù hợp kể từ lần tìm trước${suffix}.`
      : `Với nhu cầu tìm ${details}: Chưa tìm thấy căn phù hợp trong bộ dữ liệu${suffix}.`;
  return { answer: lead };
}

const graph = new StateGraph(State)
  .addNode('compose', compose)
  .addEdge(START, 'compose')
  .addEdge('compose', END)
  .compile();

export async function respond(requestedIntent: Intent, search: SearchContext | null) {
  return (await graph.invoke({ requestedIntent, search })).answer;
}
