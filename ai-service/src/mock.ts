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
  text: Annotation<string>(),
  search: Annotation<SearchContext | null>(),
  question: Annotation<string>(),
  answer: Annotation<string>(),
});

function intake({ search }: typeof State.State) {
  const criteria = search?.criteria;
  const question = !criteria?.areas.length
    ? 'Bạn muốn thuê ở quận hoặc khu vực nào?'
    : !criteria.budget
      ? 'Bạn dự định chi tối đa bao nhiêu tiền thuê mỗi tháng?'
      : criteria.bedrooms === null
        ? 'Bạn cần căn hộ có mấy phòng ngủ?'
        : '';
  return { question };
}

function formatMoney(value: number) {
  if (value >= 1_000_000_000) return `${(value / 1_000_000_000).toLocaleString('vi-VN')} tỷ`;
  if (value >= 1_000_000) return `${(value / 1_000_000).toLocaleString('vi-VN')} triệu`;
  return value.toLocaleString('vi-VN') + ' đ';
}

function compose({ text, search, question }: typeof State.State) {
  const commitment = /đặt lịch|gửi tin|liên hệ chủ/iu.test(text);
  if (!search) {
    return { answer: commitment
      ? 'Chế độ mô phỏng chưa hỗ trợ đặt lịch hoặc gửi tin. Mình chưa liên hệ với chủ nhà.'
      : 'Chào bạn! Mình có thể giúp bạn tìm nhà. ' + question };
  }
  const { criteria, total, returned } = search;
  const pets = { cat: 'nuôi mèo', dog: 'nuôi chó', both: 'nuôi chó và mèo', any: 'nuôi thú cưng' };
  const details = [
    criteria.bedrooms === null ? 'nhà' : criteria.bedrooms === 0 ? 'studio' : `${criteria.bedrooms} phòng ngủ`,
    criteria.areas.length && 'ở ' + criteria.areas.join(' hoặc '),
    criteria.budget && `${criteria.budget.inclusive ? 'tối đa' : 'dưới'} ${formatMoney(criteria.budget.value)}`,
    criteria.pet && pets[criteria.pet],
  ].filter(Boolean).join(', ');
  const lines = [`Bạn đang tìm ${details}.`, total
    ? `Có ${total} căn phù hợp. Mình đã chọn ${returned} căn theo giá cập nhật, ${criteria.viewing_date ? 'lịch trống, ' : ''}${criteria.destination?.name ? 'khoảng cách, ' : ''}giá thuê và diện tích.`
    : 'Chưa tìm thấy căn phù hợp với các tiêu chí hiện tại trong bộ dữ liệu.'];
  if (criteria.destination) lines.push(criteria.destination.name
    ? `Khoảng cách tới ${criteria.destination.name} là ước tính đường thẳng từ tọa độ.`
    : `Chưa có dữ liệu tọa độ cho ${criteria.destination.requested}.`);
  if (criteria.viewing_date) lines.push(`Ngày xem nhà được hiểu là ${criteria.viewing_date} theo giờ Việt Nam.`);
  if (commitment) lines.push('Mình chưa thực hiện đặt lịch hoặc gửi tin.');
  if (question) lines.push(question);
  return { answer: lines.join('\n\n') };
}

const graph = new StateGraph(State)
  .addNode('intake', intake)
  .addNode('compose', compose)
  .addEdge(START, 'intake')
  .addEdge('intake', 'compose')
  .addEdge('compose', END)
  .compile();

export async function respond(text: string, search: SearchContext | null) {
  return (await graph.invoke({ text, search })).answer;
}
