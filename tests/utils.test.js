'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../src/core/utils.js');

test('parseDurationInput: mọi cách gõ thời gian', () => {
  assert.equal(C.parseDurationInput('66:30').minutes, 66.5);
  assert.equal(C.parseDurationInput('1:06:30').minutes, 66.5);
  assert.equal(C.parseDurationInput("66'30\"").minutes, 66.5);
  assert.equal(C.parseDurationInput("1h06'30\"").minutes, 66.5);
  assert.equal(C.parseDurationInput('45').minutes, 45);
  assert.equal(C.parseDurationInput('45,5').minutes, 45.5);
  assert.equal(C.parseDurationInput('').minutes, '');
  assert.equal(C.parseDurationInput('1:75:00').ok, false);
  assert.equal(C.parseDurationInput('abc').ok, false);
});

test('pace / paceToSec / secToPace / formatDurationClock', () => {
  assert.equal(C.pace(10, 50), '5:00/km');
  assert.equal(C.pace(0, 50), '');
  assert.equal(C.paceToSec('5:30'), 330);
  assert.equal(C.paceToSec('5,5'), 330);
  assert.equal(C.secToPace(330), '5:30');
  assert.equal(C.formatDurationClock(66.5), '1:06:30');
  assert.equal(C.formatDurationClock(0.08 * 6), '0:29');
});

test('ngày: thứ Hai đầu tuần, cộng ngày, Excel serial', () => {
  assert.equal(C.mondayYmd('2026-10-20'), '2026-10-19');
  assert.equal(C.mondayYmd('2026-10-25'), '2026-10-19');
  assert.equal(C.addDaysYmd('2026-12-31', 1), '2027-01-01');
  assert.equal(C.excelYmd(46315), '2026-10-20');
  assert.equal(C.excelYmd('20/10/2026'), '2026-10-20');
});

test('totalsOf: cự ly 0,08 km không bị làm tròn', () => {
  const st = { warmup: null, groups: [{ repeats: 10, steps: [{ activity: 'run', mode: 'distance', value: 0.08, paceFrom: '4:00', paceTo: '4:00' }] }], cooldown: null };
  const t = C.totalsOf(st);
  assert.ok(Math.abs(t.km - 0.8) < 1e-9);
  assert.ok(Math.abs(t.minutes - 3.2) < 1e-9);
});

test('segmentHeight: sửa lỗi chia đôi HR khi chỉ có HR min (bug v1.8.9)', () => {
  const onlyMin = C.segmentHeight({ activity: 'run', intensity: 'easy', hrFrom: 160, hrTo: '' });
  const both = C.segmentHeight({ activity: 'run', intensity: 'easy', hrFrom: 160, hrTo: 160 });
  assert.equal(onlyMin, both);
  assert.ok(onlyMin > 60);
});

test('storageAdvice: dưới 4 MB không cảnh báo; gần đầy gợi ý exe + ảnh/FIT', () => {
  const C = require('../src/core/utils.js');
  assert.equal(C.storageAdvice({ chars: 3_900_000 }), null);
  const w = C.storageAdvice({ chars: 4_200_000, imageChars: 1_200_000, fitChars: 2_000_000 });
  assert.equal(w.level, 'warn'); assert.match(w.text, /4,0 \/ 5,0 MB/); assert.match(w.text, /\.exe/); assert.match(w.text, /ảnh bài tập.*1,1 MB/); assert.match(w.text, /FIT.*1,9 MB/);
  assert.equal(C.storageAdvice({ chars: 5_100_000 }).level, 'full');
});

test('ngày dd/mm/yyyy: formatDmy / parseDmy / maskDmy', () => {
  assert.equal(C.formatDmy('2026-12-09'), '09/12/2026'); assert.equal(C.formatDmy(''), ''); assert.equal(C.formatDmy('09/12/2026'), '');
  assert.equal(C.parseDmy('09/12/2026'), '2026-12-09'); assert.equal(C.parseDmy('9/12/2026'), '2026-12-09');
  assert.equal(C.parseDmy('09-12-2026'), '2026-12-09'); assert.equal(C.parseDmy('09.12.2026'), '2026-12-09'); assert.equal(C.parseDmy('09122026'), '2026-12-09');
  for (const bad of ['12/09/2', '12/09/20', '12/09/202', '12/09/0202', '31/02/2026', '29/02/2027', '00/01/2026', '01/13/2026', '', 'abc']) assert.equal(C.parseDmy(bad), '', bad);
  assert.equal(C.parseDmy('29/02/2028'), '2028-02-29');
  // gõ dần từng phím: chỉ khi đủ 4 chữ số năm mới thành ngày hợp lệ (đúng MỘT lần)
  let txt = '', valid = [];
  for (const ch of '12092026') { txt = C.maskDmy(txt + ch); const v = C.parseDmy(txt); if (v) valid.push(v); }
  assert.equal(txt, '12/09/2026'); assert.deepEqual(valid, ['2026-09-12']);
  assert.equal(C.maskDmy('9/'), '09/'); assert.equal(C.maskDmy('12/9/'), '12/09/'); assert.equal(C.maskDmy('12/09/20261'), '12/09/2026');
  assert.equal(C.maskDmy('ab12x0'), '12/0');
});

test('formatDmyTime: dd/mm/yyyy HH:mm theo giờ máy', () => {
  assert.equal(C.formatDmyTime(new Date(2026, 11, 31, 23, 5)), '31/12/2026 23:05');
  assert.equal(C.formatDmyTime(new Date('x')), ''); assert.equal(C.formatDmyTime(null), '');
});
