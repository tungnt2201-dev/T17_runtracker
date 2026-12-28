'use strict';
/* Nghiệm thu trên Chromium THẬT (Playwright): ngày dd/mm/yyyy và cuộn lịch hai chiều bằng con lăn / bàn di thật.
 * Chạy: npm run build && node scripts/qa-browser.js [thư-mục-kết-quả]
 * Cần playwright (npm i -g playwright && npx playwright install chromium) — KHÔNG phải phụ thuộc của app.
 * Kết quả: <out>/qa-report.json, ảnh chụp *.png, video cuộn *.webm. Thoát mã 1 nếu có mục trượt. */
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { chromium } = require('playwright');

const ROOT = path.join(__dirname, '..');
const OUT = path.resolve(process.argv[2] || path.join(ROOT, '.tmp/qa'));
fs.mkdirSync(OUT, { recursive: true });
const HTML = fs.readFileSync(path.join(ROOT, 'dist/web/T17_runtracker.html'));
const results = []; let failed = 0;
const ok = (name, pass, detail) => { results.push({ name, pass: !!pass, detail }); if (!pass) failed++; console.log(`${pass ? '✓' : '✗'} ${name}${detail != null ? ' — ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) : ''}`); };
const wait = ms => new Promise(r => setTimeout(r, ms));

/* ---- FIT tổng hợp (theo cấu trúc tests/fit-decoder.test.js), thời điểm bắt đầu tuỳ chọn ---- */
const FITCRC = [0x0000, 0xCC01, 0xD801, 0x1400, 0xF001, 0x3C00, 0x2800, 0xE401, 0xA001, 0x6C00, 0x7800, 0xB401, 0x5000, 0x9C01, 0x8801, 0x4400];
function crc16(b, s, e) { let c = 0; for (let i = s; i < e; i++) { let t = FITCRC[c & 0xF]; c = (c >> 4) & 0x0FFF; c = c ^ t ^ FITCRC[b[i] & 0xF]; t = FITCRC[c & 0xF]; c = (c >> 4) & 0x0FFF; c = c ^ t ^ FITCRC[(b[i] >> 4) & 0xF]; } return c; }
function buildFit(startUtcMs, tzHours = 7, totalSec = 1800, speed = 3) {
  const T = { enum: 0x00, u8: 0x02, u16: 0x84, u32: 0x86 }, SIZE = { 0: 1, 2: 1, 0x84: 2, 0x86: 4 };
  const bytes = [], defs = {};
  const push = (type, v) => { for (let i = 0; i < SIZE[type]; i++) bytes.push((v >>> (8 * i)) & 255); };
  const define = (l, g, f) => { defs[l] = f; bytes.push(0x40 | l, 0, 0, g & 255, g >> 8, f.length); for (const [n, t] of f) bytes.push(n, SIZE[t], t); };
  const msg = (l, v) => { bytes.push(l); defs[l].forEach(([, t], i) => push(t, v[i])); };
  const t0 = Math.round(startUtcMs / 1000) - 631065600;
  define(0, 0, [[0, T.enum], [4, T.u32]]); msg(0, [4, t0]);
  define(1, 21, [[253, T.u32], [0, T.enum], [1, T.enum]]); define(2, 20, [[253, T.u32], [5, T.u32], [3, T.u8], [6, T.u16]]);
  msg(1, [t0, 0, 0]); let dist = 0;
  for (let s = 0; s <= totalSec; s += 5) { if (s) dist += speed * 5; msg(2, [t0 + s, Math.round(dist * 100), 140 + (s % 20), speed * 1000]); }
  msg(1, [t0 + totalSec, 0, 4]);
  define(3, 19, [[253, T.u32], [2, T.u32], [7, T.u32], [8, T.u32], [9, T.u32], [15, T.u8]]); msg(3, [t0 + totalSec, t0, totalSec * 1000, totalSec * 1000, Math.round(dist * 100), 148]);
  define(4, 18, [[253, T.u32], [2, T.u32], [5, T.enum], [7, T.u32], [8, T.u32], [9, T.u32], [11, T.u16], [16, T.u8], [17, T.u8]]); msg(4, [t0 + totalSec, t0, 1, totalSec * 1000, totalSec * 1000, Math.round(dist * 100), 400, 148, 165]);
  define(5, 34, [[253, T.u32], [5, T.u32]]); msg(5, [t0 + totalSec, t0 + totalSec + tzHours * 3600]);
  const data = Uint8Array.from(bytes), body = new Uint8Array(14 + data.length + 2), hv = new DataView(body.buffer);
  body[0] = 14; body[1] = 0x20; hv.setUint16(2, 2195, true); hv.setUint32(4, data.length, true); body.set([46, 70, 73, 84], 8); body.set(data, 14);
  hv.setUint16(14 + data.length, crc16(body, 0, 14 + data.length), true); return Buffer.from(body);
}

/* ---- dữ liệu mẫu hư cấu: ~2 năm bài chạy (quá khứ có kết quả), có tuần giao năm 28/12/2026–03/01/2027 ---- */
const SEED = `(() => { const C = T17Core, today = C.ymd(new Date()); let n = 0;
  for (let i = -700; i < 90; i++) { if ((i % 7 + 7) % 7 === 3) continue; const d = C.addDaysYmd(today, i); const l = ensureDate(d); l.d.workouts = l.d.workouts || [];
    const km = 6 + ((i * 7) % 9); l.d.workouts.push({ id: genId(), workoutName: (i % 7 === 0 ? 'Long run ' : 'Easy ') + km + 'km', workoutType: i % 7 === 0 ? 'Long' : 'Easy', planKm: km, planMinutes: km * 6, description: 'Chạy nhẹ ' + km + ' km', actual: i < -2 && i % 5 ? { status: 'done', km, minutes: km * 6 - 1 } : null }); n++; }
  db.bodyMetrics = [0, 30, 60, 90].map((k, j) => ({ id: 'qa-b' + j, date: C.addDaysYmd(today, -k), time: '', weightKg: 70 - j * 0.6, bodyFatPct: 18 - j * 0.3 })); db.weeks.sort((a, b) => a.days[0].date.localeCompare(b.days[0].date)); saveDb(); currentWeek = findCurrentWeek(); navigateCalendar(); return n; })()`;

const VIS = `(() => { const c = document.getElementById('calendarWrap'), top = c.getBoundingClientRect().top + document.getElementById('dayHeads').offsetHeight;
  const bs = [...document.querySelectorAll('#days .week-block')]; const b = bs.find(b => b.getBoundingClientRect().bottom > top + 40);
  const mons = bs.map(x => x.dataset.weekMon); return { mon: b && b.dataset.weekMon, range: b && b.querySelector('.week-range').textContent, off: b ? Math.round(b.getBoundingClientRect().top - top) : null, st: Math.round(c.scrollTop), n: bs.length, mons }; })()`;

function contiguous(mons) { for (let i = 1; i < mons.length; i++) { const a = new Date(mons[i - 1] + 'T12:00:00Z'), b = new Date(mons[i] + 'T12:00:00Z'); if ((b - a) / 864e5 !== 7) return false; if (new Date(mons[i] + 'T12:00:00Z').getUTCDay() !== 1) return false; } return new Set(mons).size === mons.length; }

async function pointAt(p, kind) { // toạ độ trong vùng nhìn: trên thẻ bài / vùng trống / thanh tuần
  return p.evaluate(kind => { const c = document.getElementById('calendarWrap').getBoundingClientRect();
    const inside = r => r.top > c.top + 60 && r.bottom < c.bottom - 10 && r.left >= c.left - 1;
    if (kind === 'card') { const el = [...document.querySelectorAll('#days .workout-card')].find(x => inside(x.getBoundingClientRect())); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }
    if (kind === 'bar') { const el = [...document.querySelectorAll('#days .week-bar')].find(x => { const r = x.getBoundingClientRect(); return r.top >= c.top + 30 && r.bottom < c.bottom - 10; }); const r = el.getBoundingClientRect(); return { x: r.left + 60, y: r.top + r.height / 2 }; }
    const col = [...document.querySelectorAll('#days .day-col')].find(x => inside(x.getBoundingClientRect()) || x.getBoundingClientRect().bottom > c.top + 200); const r = col.getBoundingClientRect(); return { x: r.left + r.width / 2, y: Math.min(c.bottom - 15, r.bottom - 8) };
  }, kind);
}
async function wheel(p, dy, n, gap = 60) { for (let i = 0; i < n; i++) { await p.mouse.wheel(0, dy); await wait(gap); } await wait(260); }

async function scrollSuite(p, tag) {
  const vis = () => p.evaluate(VIS);
  let v = await vis();
  const todayMon = await p.evaluate('T17Core.mondayYmd(T17Core.ymd(new Date()))');
  ok(`[${tag}] mở app: tuần đang nhìn = tuần hiện tại`, v.mon === todayMon, v.range);
  ok(`[${tag}] mở app: đã nạp sẵn tuần trước tuần hiện tại`, v.mons.indexOf(todayMon) >= 3, { index: v.mons.indexOf(todayMon) });
  for (const kind of ['card', 'empty', 'bar']) {
    await p.evaluate('document.getElementById("todayBtn").click()'); await wait(200);
    const pt = await pointAt(p, kind); await p.mouse.move(pt.x, pt.y);
    const a = await vis(); await wheel(p, -100, 3); const b = await vis();
    ok(`[${tag}] con trỏ trên ${kind === 'card' ? 'thẻ bài' : kind === 'bar' ? 'thanh tiêu đề tuần' : 'vùng trống'}: lăn lên 3 nấc → thấy tuần cũ hơn`, b.mon < a.mon || (b.mon === a.mon && b.off > a.off + 200), { truoc: a.range, sau: b.range, st: [a.st, b.st] });
    await wheel(p, 100, 3); const c2 = await vis();
    ok(`[${tag}] (${kind}) lăn xuống 3 nấc → về lại tuần hiện tại`, c2.mon === a.mon && Math.abs(c2.off - a.off) < 30, { sau: c2.range, off: c2.off });
  }
  // xuống tương lai
  await wheel(p, 100, 25); v = await vis();
  ok(`[${tag}] lăn xuống tiếp → tới các tuần tương lai`, v.mon > todayMon, v.range);
  // 20 vòng lên/xuống
  let locked = 0, bad = 0, maxN = 0; const seen = [];
  for (let k = 0; k < 20; k++) {
    const a = await vis(); await wheel(p, -120, 12, 40); const b = await vis(); await wheel(p, 120, 12, 40); const c3 = await vis();
    if (!(b.mon < a.mon || b.off > a.off + 300)) locked++; if (!(c3.mon > b.mon || c3.off < b.off - 300)) locked++;
    for (const x of [a, b, c3]) { if (!contiguous(x.mons)) bad++; maxN = Math.max(maxN, x.n); }
    seen.push(b.mon);
  }
  const nodes = await p.evaluate('document.getElementsByTagName("*").length');
  ok(`[${tag}] 20 vòng lên/xuống: không lần nào bị khoá`, locked === 0, { locked });
  ok(`[${tag}] 20 vòng: tuần luôn liên tiếp T2–CN, không trùng/không sót`, bad === 0, { bad });
  ok(`[${tag}] 20 vòng: DOM không phình (≤ 16 tuần)`, maxN <= 16, { maxN, nodes });
  // về sâu quá khứ
  await p.evaluate('document.getElementById("todayBtn").click()'); await wait(200);
  let pt = await pointAt(p, 'card'); await p.mouse.move(pt.x, pt.y);
  const t0 = Date.now(); await wheel(p, -120, 160, 25); const deep = await vis();
  const weeksBack = Math.round((new Date(todayMon) - new Date(deep.mon)) / 6048e5);
  ok(`[${tag}] lăn lên liên tục 160 nấc → về quá khứ xa (≥ 20 tuần), không cần nút ‹`, weeksBack >= 20, { weeksBack, range: deep.range, ms: Date.now() - t0 });
  ok(`[${tag}] DOM vẫn ≤ 16 tuần sau khi về xa`, deep.n <= 16 && contiguous(deep.mons), { n: deep.n });
  // chạm đúng mép trên rồi lăn: phải có chuyển động nhìn thấy
  await p.evaluate('document.getElementById("calendarWrap").scrollTop = 0'); await wait(20);
  const e0 = await vis(); await p.mouse.wheel(0, -100); await wait(80); const e1 = await vis();
  ok(`[${tag}] đang ở mép trên, lăn 1 nấc → nội dung dịch xuống thấy được (tuần cũ hiện ra)`, e1.mon < e0.mon || e1.off > e0.off + 50, { truoc: [e0.range, e0.off], sau: [e1.range, e1.off] });
  // bàn di: nhiều sự kiện nhỏ
  await p.evaluate('document.getElementById("todayBtn").click()'); await wait(200);
  pt = await pointAt(p, 'empty'); await p.mouse.move(pt.x, pt.y);
  const g0 = await vis(); await wheel(p, -12, 120, 12); const g1 = await vis();
  ok(`[${tag}] bàn di (120 sự kiện × 12 px lên) → cuộn mượt về tuần trước`, g1.mon < g0.mon, { truoc: g0.range, sau: g1.range });
  await wheel(p, 12, 120, 12); const g2 = await vis();
  ok(`[${tag}] bàn di xuống → quay lại`, g2.mon >= g0.mon || Math.abs(g2.off - g0.off) < 60, g2.range);
}

(async () => {
  const srv = http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); r.end(HTML); }).listen(0);
  const url = `http://127.0.0.1:${srv.address().port}/T17_runtracker.html`;
  const ver = require(path.join(ROOT, 'package.json')).version;
  ok('bản web đã build cùng phiên bản mã nguồn', HTML.includes(ver), 'v' + ver);

  for (const cfg of [
    { tag: 'vi-VN · Asia/Ho_Chi_Minh', locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh', args: [] },
    { tag: 'en-US · America/New_York · cuộn mượt', locale: 'en-US', timezoneId: 'America/New_York', args: ['--enable-smooth-scrolling', '--lang=en-US'] },
  ]) {
    const b = await chromium.launch({ args: cfg.args });
    const video = cfg.locale === 'vi-VN';
    const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, locale: cfg.locale, timezoneId: cfg.timezoneId, acceptDownloads: true, ...(video ? { recordVideo: { dir: OUT, size: { width: 1440, height: 900 } } } : {}) });
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.goto(url); await wait(700);
    ok(`[${cfg.tag}] ngôn ngữ trình duyệt`, true, await p.evaluate('navigator.language + " · " + Intl.DateTimeFormat().resolvedOptions().timeZone + " · native Date: " + new Date(2026,11,28).toLocaleDateString()'));
    const n = await p.evaluate(SEED); await wait(400);
    ok(`[${cfg.tag}] nạp dữ liệu mẫu hư cấu`, n > 600, n + ' bài');
    const tag = cfg.tag.split(' ·')[0];

    /* ========== NGÀY ========== */
    // Workout Builder — gõ phím thật
    await p.evaluate('void openBuilder(T17Core.ymd(new Date()))'); await wait(250);
    const bt = p.locator('#builderDate').locator('xpath=preceding-sibling::input[1]');
    await bt.click({ clickCount: 3 }); await p.keyboard.press('Backspace'); await p.keyboard.type('24012027', { delay: 30 });
    let r = await p.evaluate('[document.getElementById("builderDate").value, document.getElementById("builderDate")._t17Text.value]');
    ok(`[${tag}] gõ 24012027 → 24/01/2027 (ngày 24 tháng 1, không đảo)`, r[0] === '2027-01-24' && r[1] === '24/01/2027', r);
    for (const [txt, want] of [['29022028', '2028-02-29'], ['29022027', null], ['31042027', null], ['28122026', '2026-12-28']]) {
      await bt.click({ clickCount: 3 }); await p.keyboard.press('Backspace'); await p.keyboard.type(txt, { delay: 20 }); await p.keyboard.press('Tab');
      r = await p.evaluate('(n => [n.value, n._t17Text.value, n._t17Text.classList.contains("invalid"), n._t17Text.validity.valid])(document.getElementById("builderDate"))');
      ok(`[${tag}] ${txt.replace(/(\d\d)(\d\d)(\d{4})/, '$1/$2/$3')} → ${want ? 'hợp lệ' : 'bị từ chối (viền đỏ, chặn lưu)'}`, want ? r[0] === want && !r[2] && r[3] : r[2] && !r[3] && r[0] !== '2027-02-29', r);
    }
    // bảng lịch tự vẽ
    await p.locator('#builderDate').locator('xpath=preceding-sibling::button[1]').click(); await wait(100);
    r = await p.evaluate('(() => { const c = document.querySelector(".t17-cal"); return c && [c.querySelector(".t17-cal-head b").textContent, [...c.querySelectorAll(".t17-cal-dow span")].map(x => x.textContent).join(" ")]; })()');
    ok(`[${tag}] bấm 📅 → bảng lịch tiếng Việt (tháng mm/yyyy, tuần bắt đầu T2)`, r && r[0] === 'Tháng 12/2026' && r[1] === 'T2 T3 T4 T5 T6 T7 CN', r);
    await p.locator('.t17-cal [data-nav="1"]').click(); await p.locator('.t17-cal-grid button[data-v="2027-01-15"]').click(); await wait(60);
    r = await p.evaluate('[document.getElementById("builderDate").value, document.getElementById("builderDate")._t17Text.value, !!document.querySelector(".t17-cal")]');
    ok(`[${tag}] chọn 15 trên lịch tháng 01/2027 → 15/01/2027`, r[0] === '2027-01-15' && r[1] === '15/01/2027' && !r[2], r);
    await p.locator('#builderDate').locator('xpath=preceding-sibling::button[1]').click(); await wait(60);
    await p.screenshot({ path: path.join(OUT, `date-builder-${cfg.locale}.png`), clip: await p.evaluate('(() => { const a = document.querySelector("#builderDate").closest(".field").getBoundingClientRect(), c = document.querySelector(".t17-cal").getBoundingClientRect(); const x = Math.min(a.left, c.left) - 10, y = a.top - 10; return { x, y, width: Math.max(a.right, c.right) - x + 10, height: c.bottom - y + 10 }; })()') });
    await p.keyboard.press('Escape'); await p.evaluate('closeBuilder()'); await wait(100);

    // Copy bài sang nhiều ngày — gõ từng phím năm
    await p.evaluate('document.getElementById("todayBtn").click()'); await wait(150);
    await p.evaluate('(() => { const c = document.getElementById("calendarWrap").getBoundingClientRect(); const b = [...document.querySelectorAll("#days [data-copy-wi]")].find(x => { const r = x.closest(".workout-card").getBoundingClientRect(); return r.top > c.top + 50 && r.bottom < c.bottom; }); b.click(); })()'); await wait(200);
    await p.keyboard.type('12092026', { delay: 45 });
    let chips = await p.$$eval('.ui-chip', xs => xs.map(x => x.textContent.replace('×', '').trim()));
    ok(`[${tag}] hộp Copy: gõ 12092026 từng phím → đúng 1 ngày 12/09/2026, không có 0002/0020/0202`, chips.filter(x => x.endsWith('/2026') && x.startsWith('12/09')).length === 1 && !chips.some(x => /\/0\d{3}$/.test(x)), chips);
    await p.keyboard.press('Enter'); await p.keyboard.press('Control+A'); await p.keyboard.type('03012027', { delay: 30 }); await p.keyboard.press('Enter');
    chips = await p.$$eval('.ui-chip', xs => xs.map(x => x.textContent.replace('×', '').trim()));
    ok(`[${tag}] hộp Copy: thêm ngày thứ hai 03/01/2027 (qua năm)`, chips.includes('03/01/2027') && chips.includes('12/09/2026') && chips.every(x => /^\d{2}\/\d{2}\/\d{4}$/.test(x)), chips);
    await p.locator('.ui-dialog-sheet').screenshot({ path: path.join(OUT, `date-copy-${cfg.locale}.png`) });
    const before = await p.evaluate('db.weeks.flatMap(w => w.days).filter(d => d.date === "2026-09-12" || d.date === "2027-01-03").reduce((s, d) => s + d.workouts.length, 0)');
    await p.locator('.ui-dialog-sheet button[type="submit"]').click(); await wait(250);
    const after = await p.evaluate('db.weeks.flatMap(w => w.days).filter(d => d.date === "2026-09-12" || d.date === "2027-01-03").reduce((s, d) => s + d.workouts.length, 0)');
    const junk = await p.evaluate('db.weeks.flatMap(w => w.days).filter(d => d.date < "2000").length');
    ok(`[${tag}] bấm Copy → bài vào đúng 2 ngày, không sinh ngày rác`, after === before + 2 && junk === 0, { before, after, junk });

    // Quét mọi chỗ có ô ngày / hiển thị ngày
    const scan = async where => p.evaluate(where => {
      const vis = el => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 2 && r.height > 2 && s.visibility !== 'hidden' && s.opacity !== '0' && el.offsetParent !== null; };
      const nativeVisible = [...document.querySelectorAll('input[type="date"]')].filter(vis).map(x => x.id || x.name);
      const texts = [...document.querySelectorAll('.t17-date-text')].filter(vis).map(x => x.value);
      const badText = texts.filter(v => v && !/^\d{2}\/\d{2}\/\d{4}$/.test(v));
      const body = document.body.innerText;
      const iso = (body.match(/\b(19|20)\d{2}-\d{2}-\d{2}\b/g) || []);
      const mdy = (body.match(/\b(0?[1-9]|1[0-2])\/(1[3-9]|2\d|3[01])\/(19|20)\d{2}\b/g) || []);
      const where2 = []; if (iso.length || mdy.length) { const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n; while ((n = w.nextNode())) if (/\b(19|20)\d{2}-\d{2}-\d{2}\b|\b(0?[1-9]|1[0-2])\/(1[3-9]|2\d|3[01])\/(19|20)\d{2}\b/.test(n.textContent) && n.parentElement.offsetParent) where2.push(n.parentElement.outerHTML.slice(0, 200)); }
      return { where, inputs: texts.length, nativeVisible, badText, iso: iso.slice(0, 5), mdy: mdy.slice(0, 5), at: where2.slice(0, 3) };
    }, where);
    const report = s => ok(`[${tag}] ${s.where}: ${s.inputs} ô ngày, không có mm/dd/yyyy hay yyyy-mm-dd`, !s.nativeVisible.length && !s.badText.length && !s.mdy.length && !s.iso.length, s);
    report(await scan('Lịch tập'));
    await p.evaluate('void openBuilder(T17Core.ymd(new Date()))'); await wait(200); report(await scan('Workout Builder')); await p.evaluate('closeBuilder()');
    await p.evaluate('document.getElementById("railLibrary").click()'); await wait(200); report(await scan('Thư viện')); await p.evaluate('closeLibraryModal()');
    await p.evaluate('document.getElementById("railProfile").click()'); await wait(200);
    await p.evaluate('(n => { n.value = "1990-12-28"; })(document.getElementById("pfBirth"))'); report(await scan('Hồ sơ (ngày sinh)'));
    await p.evaluate('document.getElementById("pfCancel").click()'); await wait(100);
    await p.evaluate('void document.getElementById("railBody").click()'); await wait(200); await p.evaluate('document.getElementById("bdAdd").click()'); await wait(200);
    report(await scan('Chỉ số cơ thể › nhập số đo')); await p.keyboard.press('Escape'); await wait(100); await p.keyboard.press('Escape'); await p.evaluate('document.querySelectorAll(".modal.open,.modal.show").forEach(m => m.classList.remove("open","show"))'); await wait(100);
    await p.evaluate('void T17UI.uiDateRange({ title: "Xuất Excel", from: "2026-12-01", to: "2027-01-31" })'); await wait(150); report(await scan('Hộp chọn khoảng ngày (xuất Excel/JSON)')); await p.keyboard.press('Escape'); await wait(100);
    await p.evaluate('void (T17FitnessUI.assignDialog && T17FitnessUI.assignDialog())'); await wait(200); report(await scan('Giao bài fitness')); await p.keyboard.press('Escape'); await wait(100);
    await p.evaluate('document.getElementById("tabLog").click()'); await wait(300); report(await scan('Training Log (lọc từ/đến ngày)'));
    await p.evaluate('document.getElementById("tabAnalytics").click()'); await wait(300); report(await scan('Analytics › Tập luyện'));
    await p.evaluate('document.querySelector("#anSub [data-sub=body]").click()'); await wait(300); report(await scan('Analytics › Cơ thể (mốc A/B)'));
    await p.evaluate('document.getElementById("tabCalendar").click()'); await wait(300);

    // FIT: nhập nhiều file, một file giao năm (23:30 ngày 31/12/2026 giờ VN) — ngày không được lệch theo múi giờ máy
    const fitA = buildFit(Date.UTC(2026, 11, 31, 16, 30)), fitB = buildFit(Date.UTC(2026, 11, 21, 23, 0));
    fs.writeFileSync(path.join(OUT, 'qa-giao-nam.fit'), fitA); fs.writeFileSync(path.join(OUT, 'qa-tuan-truoc.fit'), fitB);
    const vBefore = await p.evaluate(VIS);
    await p.setInputFiles('#fitImportFile', [path.join(OUT, 'qa-giao-nam.fit'), path.join(OUT, 'qa-tuan-truoc.fit')]); await wait(1500);
    r = await p.evaluate('(() => { const out = []; for (const w of db.weeks) for (const d of w.days) for (const x of d.workouts) if (x.actual && x.actual.fitImport && /qa-/.test(x.actual.fitImport.filename || "")) out.push(d.date + " " + x.actual.fitImport.filename); return out.sort(); })()');
    ok(`[${tag}] nhập 2 FIT cùng lúc: buổi 23:30 ngày 31/12/2026 (+07) vẫn là ngày 31/12/2026`, r.length === 2 && r[0].startsWith('2026-12-22') && r[1].startsWith('2026-12-31'), r);
    await p.evaluate('document.querySelectorAll("#fitBatchModal, #fitModal").forEach(m => m.classList.remove("open","show"))'); await p.keyboard.press('Escape'); await wait(150);
    report(await scan('Sau khi nhập nhiều FIT'));
    // JSON sao lưu: ngày giữ nguyên
    const dl = p.waitForEvent('download'); await p.evaluate('backup()'); const file = await (await dl).path();
    const back = JSON.parse(fs.readFileSync(file, 'utf8'));
    const datesNow = await p.evaluate('db.weeks.flatMap(w => w.days.filter(d => d.workouts.length).map(d => d.date + ":" + d.workouts.length)).join(",")');
    const datesFile = back.weeks.flatMap(w => w.days.filter(d => d.workouts.length).map(d => d.date + ':' + d.workouts.length)).join(',');
    ok(`[${tag}] Sao lưu JSON: ngày trong file = ngày trong app (yyyy-mm-dd, không đổi)`, datesNow === datesFile && /^\d{4}-\d{2}-\d{2}/.test(back.weeks[0].days[0].date), { soNgay: datesNow.split(',').length });

    /* ========== CUỘN LỊCH ========== */
    await p.evaluate('document.getElementById("todayBtn").click()'); await wait(250);
    await scrollSuite(p, tag);
    // tuần giao năm
    await p.evaluate('document.getElementById("todayBtn").click()'); await wait(200);
    r = await p.evaluate(`[...document.querySelectorAll('#days .week-block')].map(b => b.querySelector('.week-range').textContent).filter(t => t.includes('/12/2026 –') && t.includes('/01/2027'))`);
    ok(`[${tag}] tuần giao năm hiển thị đúng 28/12/2026 – 03/01/2027`, r.includes('28/12/2026 – 03/01/2027'), r);
    // sửa một bài ở tuần cũ → vẫn đứng đúng chỗ
    let pt = await pointAt(p, 'card'); await p.mouse.move(pt.x, pt.y); await wheel(p, -120, 30, 30);
    const e0 = await p.evaluate(VIS);
    await p.evaluate('(() => { const c = document.getElementById("calendarWrap").getBoundingClientRect(); const el = [...document.querySelectorAll("#days .workout-card[data-open-wi]")].find(x => { const r = x.getBoundingClientRect(); return r.top > c.top + 80 && r.bottom < c.bottom - 20 && !x.classList.contains("fitness"); }); el.click(); })()'); await wait(300);
    await p.evaluate('(() => { const k = document.getElementById("actualKm"); k.value = "9.9"; k.dispatchEvent(new Event("input", { bubbles: true })); document.getElementById("actualForm").requestSubmit(); })()'); await wait(400);
    const e1 = await p.evaluate(VIS);
    ok(`[${tag}] đang xem tuần cũ, mở bài → sửa → lưu: vẫn ở đúng tuần đang xem`, e1.mon === e0.mon && Math.abs(e1.off - e0.off) < 5, { truoc: [e0.range, e0.off], sau: [e1.range, e1.off] });
    // Xem tổng quan tuần cũ
    await p.evaluate('(() => { const c = document.getElementById("calendarWrap").getBoundingClientRect(); const b = [...document.querySelectorAll("#days [data-select-week]")].find(x => { const r = x.getBoundingClientRect(); return r.top > c.top + 50 && r.bottom < c.bottom; }); b.click(); })()'); await wait(250);
    const e2 = await p.evaluate(VIS);
    ok(`[${tag}] bấm “Xem tổng quan” ở tuần cũ: lịch không cuộn về đầu`, e2.mon === e1.mon && Math.abs(e2.off - e1.off) < 5, { sau: e2.range });
    // nút ‹ › Hôm nay
    await p.evaluate('document.getElementById("todayBtn").click()'); await wait(200); const n0 = await p.evaluate(VIS);
    await p.evaluate('document.getElementById("prevWeek").click()'); await wait(200); const n1 = await p.evaluate(VIS);
    await p.evaluate('document.getElementById("nextWeek").click(); document.getElementById("nextWeek").click()'); await wait(200); const n2 = await p.evaluate(VIS);
    const addW = (m, k) => p.evaluate(`T17Core.addDaysYmd(${JSON.stringify(m)}, ${k * 7})`);
    ok(`[${tag}] nút ‹ / › / Hôm nay vẫn đúng`, n1.mon === await addW(n0.mon, -1) && n2.mon === await addW(n0.mon, 1), [n0.range, n1.range, n2.range]);
    // dải bấm ▲ ở đầu lịch
    await p.evaluate('document.getElementById("todayBtn").click()'); await wait(150);
    await p.evaluate('document.getElementById("calendarWrap").scrollTop = 0'); await wait(30); const s0 = await p.evaluate(VIS);
    await p.evaluate('document.querySelector("#days .load-top").click()'); await wait(150); const s1 = await p.evaluate(VIS);
    ok(`[${tag}] bấm dải ▲ ở đầu lịch → hiện 4 tuần trước`, s1.mon === await addW(s0.mon, -4), [s0.range, s1.range]);
    // đổi người dùng rồi quay lại → cuộn vẫn chạy
    const hasUsers = await p.evaluate('!!(window.T17UserUI && T17Platform.createUser)');
    if (hasUsers) {
      await p.evaluate('(async () => { const u = await T17Platform.createUser("QA phụ"); await T17UserUI.switchTo(u.id); })()').catch(() => {}); await wait(600);
      const u1 = await p.evaluate(VIS); pt = await pointAt(p, 'empty'); await p.mouse.move(pt.x, pt.y); await wheel(p, -100, 6); const u2 = await p.evaluate(VIS);
      ok(`[${tag}] người dùng mới (lịch trống): lăn lên vẫn về tuần trước`, u2.mon < u1.mon, [u1.range, u2.range]);
      await p.evaluate('(async () => { await T17UserUI.switchTo("main"); })()').catch(() => {}); await wait(600);
      const u3 = await p.evaluate(VIS); await wheel(p, -100, 6); const u4 = await p.evaluate(VIS);
      ok(`[${tag}] quay lại người dùng chính: tuần hiện tại, lăn lên vẫn chạy`, u4.mon < u3.mon, [u3.range, u4.range]);
    }
    // hiệu năng vẽ lại
    const perf = await p.evaluate('(() => { const t = []; for (let i = 0; i < 10; i++) { const a = performance.now(); shiftCalendar(i % 2 ? 1 : -1); t.push(performance.now() - a); } t.sort((a, b) => a - b); return { median: Math.round(t[5]), max: Math.round(t[9]), weeks: db.weeks.length }; })()');
    ok(`[${tag}] nạp thêm 4 tuần (dữ liệu ~2 năm): đủ nhanh (< 60 ms trung vị)`, perf.median < 60, perf);
    ok(`[${tag}] không có lỗi JavaScript trên trang`, errs.length === 0, errs);

    if (video) { // quay video ngắn: lăn lên rồi xuống ở tuần hiện tại
      await p.evaluate('document.getElementById("todayBtn").click()'); await wait(500);
      pt = await pointAt(p, 'card'); await p.mouse.move(pt.x, pt.y); await wheel(p, -100, 18, 110); await wait(400); await wheel(p, 100, 18, 110); await wait(400);
      await p.screenshot({ path: path.join(OUT, 'calendar-scroll.png') });
    }
    const vp = video ? await p.video().path() : null;
    await ctx.close(); await b.close();
    if (vp) fs.renameSync(vp, path.join(OUT, 'calendar-scroll.webm'));
  }
  srv.close();
  fs.writeFileSync(path.join(OUT, 'qa-report.json'), JSON.stringify({ version: require(path.join(ROOT, 'package.json')).version, at: new Date().toISOString(), failed, results }, null, 1));
  console.log(failed ? `\n✗ ${failed} mục trượt` : '\n✓ Mọi mục đạt'); process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
