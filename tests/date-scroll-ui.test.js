'use strict';
/* v2.6.2 — ô ngày dd/mm/yyyy dùng chung, cửa sổ cuộn lịch, tự kết nối lại khi lõi exe không phản hồi (jsdom). */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM, VirtualConsole } = require('jsdom');

const ROOT = path.join(__dirname, '..');
const wait = ms => new Promise(r => setTimeout(r, ms));
function open(file, setup) {
  const errors = [];
  const vc = new VirtualConsole(); vc.on('jsdomError', e => errors.push(e.message)); vc.on('error', e => errors.push(String(e)));
  const html = fs.readFileSync(path.join(ROOT, file), 'utf8').replace('<script src="js/neutralino.js"></script>', '').replace(/<script src="https:\/\/cdnjs[^"]+"><\/script>/, '');
  const dom = new JSDOM(html, { runScripts: 'dangerously', url: 'http://localhost/', virtualConsole: vc, pretendToBeVisual: true, beforeParse(w) {
    w.TextEncoder = TextEncoder; w.TextDecoder = TextDecoder; w.DecompressionStream = DecompressionStream;
    w.alert = m => errors.push('alert: ' + m); w.confirm = () => true; w.prompt = () => ''; w.scrollTo = () => {};
    w.HTMLElement.prototype.scrollIntoView = () => {};
    setup && setup(w);
  } });
  return { w: dom.window, doc: dom.window.document, errors };
}
const dialog = doc => { const d = [...doc.querySelectorAll('.ui-dialog')].pop(); assert.ok(d, 'có hộp thoại'); return d; };
function typeInto(w, el, str) {
  el.focus();
  for (const ch of str) { el.value += ch; el.dispatchEvent(new w.InputEvent('input', { bubbles: true, inputType: 'insertText', data: ch })); }
}
const backspace = (w, el, n) => { for (let i = 0; i < n; i++) { el.value = el.value.slice(0, -1); el.dispatchEvent(new w.InputEvent('input', { bubbles: true, inputType: 'deleteContentBackward' })); } };

test('mọi ô ngày hiển thị dd/mm/yyyy; .value vẫn là yyyy-mm-dd; gán bằng mã → ô chữ cập nhật', async () => {
  const { w, doc, errors } = open('dist/web/T17_runtracker.html'); await wait(300);
  const natives = [...doc.querySelectorAll('input[type="date"]')];
  assert.ok(natives.length >= 5);
  for (const n of natives) assert.ok(n._t17Text, 'ô ' + (n.id || n.name) + ' đã được nâng cấp');
  const lib = doc.getElementById('libraryDate');
  lib.value = '2026-12-09';
  assert.equal(lib._t17Text.value, '09/12/2026');
  typeInto(w, lib._t17Text, '0'); // gõ thêm ký tự sai → không đổi .value
  assert.equal(lib.value, '2026-12-09');
  lib._t17Text.value = ''; typeInto(w, lib._t17Text, '01012027');
  assert.equal(lib._t17Text.value, '01/01/2027'); assert.equal(lib.value, '2027-01-01');
  assert.deepEqual(errors, []);
});

test('hộp “Copy”: gõ 12/09/2026 chỉ sinh ĐÚNG MỘT ngày; sửa trong lúc gõ thì thay chứ không thêm', async () => {
  const { w, doc, errors } = open('dist/web/T17_runtracker.html'); await wait(300);
  const pr = w.T17UI.uiDates({ title: 'Copy', suggestions: [] }); await wait(10);
  const d = dialog(doc); const txt = d.querySelector('[name="pick"]')._t17Text; assert.ok(txt);
  assert.equal(doc.activeElement === txt || doc.activeElement === d.querySelector('[name="pick"]'), true);
  let changes = 0; d.querySelector('[name="pick"]').addEventListener('change', () => changes++);
  typeInto(w, txt, '12092026');
  assert.equal(changes, 1, 'chỉ một lần change');
  let chips = [...d.querySelectorAll('.ui-chip')].map(x => x.textContent.replace('×', ''));
  assert.deepEqual(chips, ['12/09/2026']);
  backspace(w, txt, 1); typeInto(w, txt, '7'); // sửa năm 2026 → 2027 trong cùng lần gõ
  chips = [...d.querySelectorAll('.ui-chip')].map(x => x.textContent.replace('×', ''));
  assert.deepEqual(chips, ['12/09/2027']);
  txt.dispatchEvent(new w.Event('blur')); txt.blur();
  txt.value = ''; typeInto(w, txt, '10122026'); txt.blur();
  chips = [...d.querySelectorAll('.ui-chip')].map(x => x.textContent.replace('×', ''));
  assert.deepEqual(chips, ['12/09/2027', '10/12/2026'].sort((a, b) => a.split('/').reverse().join().localeCompare(b.split('/').reverse().join())));
  d.querySelector('form').requestSubmit ? d.querySelector('form').requestSubmit() : d.querySelector('form').dispatchEvent(new w.Event('submit', { cancelable: true }));
  assert.deepEqual(JSON.parse(JSON.stringify(await pr)), ['2026-12-10', '2027-09-12']);
  assert.deepEqual(errors, []);
});

test('lịch: cửa sổ tối đa 12 tuần; cuộn lên nạp tuần trước, cuộn xuống dời cửa sổ (không vẽ dồn mãi)', async () => {
  const { w, doc, errors } = open('dist/web/T17_runtracker.html'); await wait(300);
  const mons = () => [...doc.querySelectorAll('#days .week-block')].map(b => w.eval(`weekMon(${b.dataset.weekIndex})`));
  const m0 = mons(); assert.equal(m0.length, 6);
  w.eval('shiftCalendar(-1)'); await wait(40);
  let m = mons(); assert.equal(m.length, 10); assert.equal(m[4], m0[0], 'tuần đầu cũ vẫn trong cửa sổ, 4 tuần trước được thêm phía trên');
  for (let i = 0; i < 6; i++) { w.eval('shiftCalendar(1)'); await wait(40); }
  m = mons(); assert.equal(m.length, 12, 'không quá 12 tuần');
  for (let i = 1; i < m.length; i++) assert.equal(w.eval(`T17Core.addDaysYmd(${JSON.stringify(m[i - 1])},7)`), m[i], 'các tuần liên tiếp');
  assert.ok(m[0] > m0[0]);
  // sửa một bài (preserveScroll) → giữ nguyên cửa sổ
  w.eval('render({preserveScroll:true})'); assert.deepEqual(mons(), m);
  // nút "Hôm nay" → về tuần hiện tại
  doc.getElementById('todayBtn').click(); await wait(20);
  assert.equal(mons().length, 6);
  assert.deepEqual(errors, []);
});

function fakeNeutralino(files, handlers, opt = {}) {
  const nf = p => Object.assign(new Error('NE_FS_NOPATHE ' + p), { code: 'NE_FS_NOPATHE' });
  const hang = () => new Promise(() => {});
  return {
    init: async () => {}, events: { on: (n, f) => { handlers[n] = f; } }, app: { exit: async () => { handlers.exited = true; } },
    os: { getPath: async () => opt.hang ? hang() : 'C:/Users/u/AppData/Roaming', showSaveDialog: async () => '', open: async () => {}, execCommand: async () => {} },
    filesystem: {
      getStats: async p => { if ([...files.keys()].some(k => k === p || k.startsWith(p + '/')) || files.dirs.has(p)) return {}; throw nf(p); },
      createDirectory: async p => { files.dirs.add(p); }, writeFile: async (p, d) => { if (opt.hang) return hang(); files.set(p, d); },
      readFile: async p => { if (!files.has(p)) throw nf(p); return files.get(p); }, remove: async p => { files.delete(p); },
      copy: async (a, b) => { files.set(b, files.get(a)); }, writeBinaryFile: async () => {},
      readDirectory: async d => [...files.keys()].filter(k => k.startsWith(d + '/')).map(k => ({ entry: k.slice(d.length + 1), type: 'FILE' })),
    },
  };
}

test('exe: lõi không phản hồi (máy ngủ / để lâu) → không treo, cất tạm thay đổi, tự nạp lại; lần mở sau ghi bù ra file', async () => {
  const files = new Map(); files.dirs = new Set(); const handlers = {}; const opt = { hang: false };
  let store = null; const reloads = [];
  const setup = w => { w.NL_PORT = 1; w.NL_PATH = 'C:/Apps/T17'; w.NL_OS = 'Windows'; w.Neutralino = fakeNeutralino(files, handlers, opt); if (store) for (const [k, v] of store) w.localStorage.setItem(k, v); };
  let app = open('resources/index.html', setup); await wait(800);
  assert.deepEqual(app.errors, []);
  const main = 'C:/Apps/T17/data/t17-runtracker.json';
  assert.ok(files.has(main));
  const P = app.w.T17Platform; P._cfg.nativeTimeoutMs = 150; P._cfg.pingTimeoutMs = 100; P._reload = () => reloads.push(1);
  assert.equal(typeof handlers.serverOffline, 'function', 'lắng nghe mất kết nối');
  // lõi "chết": mọi lệnh treo
  opt.hang = true;
  app.w.eval("db.weeks[0].days[0].workouts.push({id:'kk',workoutName:'Thêm lúc mất kết nối',planKm:4,planMinutes:25,actual:null});saveDb()");
  await wait(1500);
  assert.doesNotMatch(files.get(main), /Thêm lúc mất kết nối/);
  assert.equal(reloads.length, 1, 'tự nạp lại trang để kết nối lại');
  assert.ok(app.doc.querySelector('.t17-reconnect'), 'có thông báo đang kết nối lại');
  const stash = JSON.parse(app.w.localStorage.getItem('t17-recover-v1')); assert.match(stash.json, /Thêm lúc mất kết nối/);
  // mở lại (lõi đã sống) → ghi bù ra file, dùng dữ liệu cất tạm, xoá bản cất tạm
  store = Object.entries({ 't17-recover-v1': app.w.localStorage.getItem('t17-recover-v1') }); opt.hang = false;
  app = open('resources/index.html', setup); await wait(900);
  assert.match(files.get(main), /Thêm lúc mất kết nối/);
  assert.ok(app.w.eval("db.weeks.some(w=>w.days.some(d=>d.workouts.some(x=>x.id==='kk')))"));
  assert.equal(app.w.localStorage.getItem('t17-recover-v1'), null);
  assert.match(app.doc.getElementById('supportBox').textContent, /khôi phục/);
});

test('exe: kiểm tra kết nối khi quay lại sau thời gian yên lặng (ping treo → khôi phục)', async () => {
  const files = new Map(); files.dirs = new Set(); const handlers = {}; const opt = { hang: false }; const reloads = [];
  const app = open('resources/index.html', w => { w.NL_PORT = 1; w.NL_PATH = 'C:/Apps/T17'; w.NL_OS = 'Windows'; w.Neutralino = fakeNeutralino(files, handlers, opt); });
  await wait(800);
  const P = app.w.T17Platform; P._cfg.pingTimeoutMs = 80; P._reload = () => reloads.push(1);
  assert.equal(await P.ping(), true);
  opt.hang = true;
  assert.equal(await P.ping(), false); await wait(800);
  assert.equal(reloads.length, 1);
});
