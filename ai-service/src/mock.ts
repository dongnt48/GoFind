import { Annotation, END, START, StateGraph } from '@langchain/langgraph';

// Local intake only. No provider, external tools, inventory or transaction calls.
const State = Annotation.Root({
  messages: Annotation<string[]>(),
  criteria: Annotation<string[]>(),
  question: Annotation<string>(),
  answer: Annotation<string>(),
});

const districts =
  /bình thạnh|phú nhuận|thủ đức|quận\s*\d{1,2}|gò vấp|bình tân|tân phú|tân bình|bình chánh|nhà bè|hóc môn|hà nội|đà nẵng|cầu giấy|tây hồ/iu;
const rent = /(?:dưới|tối đa|khoảng|tầm|không quá)?\s*\d{1,3}(?:[.,]\d+)?\s*(?:triệu|tr|củ)/iu;
const rooms = /\d+\s*(?:phòng ngủ|pn)|studio/iu;

function intake({ messages }: typeof State.State) {
  const latest = (rule: RegExp) => messages.map((s) => s.match(rule)?.[0]?.trim()).find(Boolean);
  const area = latest(districts);
  const budget = latest(rent);
  const layout = latest(rooms);
  const pet = latest(/(?:nuôi|có)\s+(?:chó|mèo)/iu);
  const question = !area
    ? 'Bạn muốn thuê ở quận hoặc khu vực nào?'
    : !budget
      ? 'Bạn dự định chi tối đa bao nhiêu tiền thuê mỗi tháng?'
      : !layout
        ? 'Bạn cần căn hộ có mấy phòng ngủ?'
        : '';
  const criteria = [
    layout?.toLowerCase() ?? 'nhà',
    area && 'ở ' + area,
    budget?.toLowerCase(),
    pet && 'cho ' + pet.toLowerCase().replace(/^có /, 'nuôi '),
  ].filter((v): v is string => !!v);
  return { criteria: criteria.length === 1 && !layout ? [] : criteria, question };
}

function compose({ messages, criteria, question }: typeof State.State) {
  if (/đặt lịch|gửi tin|liên hệ chủ/iu.test(messages[0])) {
    return {
      answer: 'Chế độ mô phỏng chưa hỗ trợ đặt lịch hoặc gửi tin. Mình chưa liên hệ với chủ nhà.',
    };
  }
  if (!criteria.length) {
    return { answer: 'Chào bạn! Mình có thể giúp bạn phác thảo nhu cầu thuê nhà. ' + question };
  }
  const [layout, ...details] = criteria;
  const summary = 'Bạn đang tìm ' + layout + (details.length ? ' ' + details.join(', ') : '') + '.';
  return {
    answer: summary + '\n\n' + (question || 'Đây là bản mô phỏng. Mình chưa tra cứu tin đăng thực tế.'),
  };
}

const graph = new StateGraph(State)
  .addNode('intake', intake)
  .addNode('compose', compose)
  .addEdge(START, 'intake')
  .addEdge('intake', 'compose')
  .addEdge('compose', END)
  .compile();

export async function respond(text: string, context: string[]) {
  return (await graph.invoke({ messages: [text, ...context] })).answer;
}
