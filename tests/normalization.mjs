// Run in Backend container: node --input-type=module < tests/normalization.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { normalizeVietnameseMoney, extractBudget, normalizeVietnameseDate, vietnamDate, calendarDayDifference } = require('./dist/modules/search/normalization.js');

test('Vietnamese money normalization is deterministic and handles major units and shorthand', () => {
  const cases = [
    ['10 củ', 10_000_000], ['1 tỏi 2', 1_200_000_000], ['12,5 triệu', 12_500_000],
    ['12tr5', 12_500_000], ['1.200.000 đ', 1_200_000], ['1 tỷ 50 triệu', 1_050_000_000],
    ['12 triệu 500 nghìn', 12_500_000], ['5.5tr', 5_500_000], ['12000000', 12_000_000],
  ];
  for (const [input, expected] of cases) assert.equal(normalizeVietnameseMoney(input), expected, input);
  assert.equal(normalizeVietnameseMoney('hơn chục triệu'), undefined);
  assert.equal(normalizeVietnameseMoney('-10 củ'), undefined);
  assert.equal(extractBudget('tối đa -10 triệu'), undefined);
  assert.deepEqual(extractBudget('dưới 12 triệu 2PN'), { value: 12_000_000, inclusive: false });
  assert.deepEqual(extractBudget('tối đa 10 củ, 2 phòng ngủ'), { value: 10_000_000, inclusive: true });
  assert.deepEqual(extractBudget('tối đa 12000000'), { value: 12_000_000, inclusive: true });
});

test('Vietnamese date normalization uses local calendar days and Monday-based weeks', () => {
  const friday = new Date('2026-12-18T09:30:00+07:00');
  assert.equal(normalizeVietnameseDate('thứ 7 này', friday), '2026-12-19');
  assert.equal(normalizeVietnameseDate('thứ bảy tuần sau', friday), '2026-12-26');
  assert.equal(normalizeVietnameseDate('chủ nhật tuần này', friday), '2026-12-20');
  assert.equal(normalizeVietnameseDate('ngày mai', friday), '2026-12-19');
  assert.equal(normalizeVietnameseDate('31/02/2026', friday), undefined);
  assert.equal(normalizeVietnameseDate('29/02/2028', friday), '2028-02-29');
  const sunday = new Date('2026-12-20T23:59:00+07:00');
  assert.equal(normalizeVietnameseDate('thứ 2 tuần sau', sunday), '2026-12-21');
  assert.equal(normalizeVietnameseDate('thứ 7 tuần sau', sunday), '2026-12-26');
  assert.equal(normalizeVietnameseDate('ngày mai', new Date('2026-12-31T23:00:00+07:00')), '2027-01-01');
  assert.equal(vietnamDate(new Date('2026-12-18T17:00:00Z')), '2026-12-19');
  assert.equal(calendarDayDifference('2026-11-18', '2026-12-18'), 30);
  assert.equal(calendarDayDifference('2026-11-18', '2026-12-19'), 31);
});
