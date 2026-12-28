/* T17 RunTracker — ô nhập ngày dùng chung, LUÔN hiển thị và gõ theo dd/mm/yyyy, kèm lịch chọn ngày tiếng Việt riêng.
 *
 * Vì sao: ô <input type="date"> gốc hiển thị theo ngôn ngữ của Windows/WebView2 (máy đặt vùng English (United States)
 * ra mm/dd/yyyy, kể cả trong bảng lịch bật lên) và phát sự kiện "change" ở MỖI phím gõ năm (0002 → 0020 → 0202 → 2026)
 * → hộp "Copy" từng sinh 4 ngày lỗi.
 *
 * Cách làm: giữ nguyên ô gốc (cùng id/name, .value vẫn là yyyy-mm-dd → mọi mã cũ, FormData, sự kiện input/change chạy
 * y nguyên) nhưng ẩn đi; đặt trước nó một ô chữ dd/mm/yyyy và nút 📅 mở bảng lịch tự vẽ (không dùng bảng lịch của
 * hệ điều hành). Ô gốc chỉ nhận giá trị — và chỉ phát input/change — khi đã có một ngày HỢP LỆ, năm đủ 4 chữ số,
 * nằm trong min/max. Ô chữ đang chứa ngày sai → viền đỏ + chặn gửi form (setCustomValidity), không âm thầm giữ ngày cũ.
 * Gán .value bằng mã → ô chữ tự cập nhật. Tự nâng cấp mọi ô ngày có sẵn và ô sinh ra sau (hộp thoại) nhờ MutationObserver.
 * Ngày chỉ tính bằng số y/m/d (không qua Date theo UTC) → không lệch ngày vì múi giờ, kể cả giao thừa.
 */
(function (root) {
'use strict';
const C = () => root.T17Core;
const desc = Object.getOwnPropertyDescriptor(root.HTMLInputElement.prototype, 'value');
const DOW = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
const MSG_BAD = 'Ngày không hợp lệ — nhập dd/mm/yyyy, ví dụ 28/12/2026';
const pad = n => String(n).padStart(2, '0');
const todayYmd = () => C().ymd(new Date());
const daysIn = (y, m) => new Date(y, m, 0).getDate(); // m: 1–12 (giờ địa phương, chỉ lấy số ngày)

/* ---------- bảng lịch tự vẽ (một bảng dùng chung cho cả trang) ---------- */
let pop = null, popFor = null, popY = 0, popM = 0;
function closePicker(refocus) {
  if (!pop) return;
  const f = popFor; pop.remove(); pop = null; popFor = null;
  document.removeEventListener('mousedown', outside, true);
  document.removeEventListener('keydown', popKey, true);
  root.removeEventListener('resize', reposition); document.removeEventListener('scroll', reposition, true);
  if (refocus && f && f._t17Text) f._t17Text.focus();
}
function outside(e) { if (pop && !pop.contains(e.target) && !(popFor && popFor._t17Wrap.contains(e.target))) closePicker(false); }
function popKey(e) { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); closePicker(true); } }
function reposition() {
  if (!pop || !popFor) return;
  if (!popFor.isConnected) { closePicker(false); return; }
  const r = popFor._t17Wrap.getBoundingClientRect();
  const w = pop.offsetWidth, h = pop.offsetHeight, vw = root.innerWidth, vh = root.innerHeight;
  let top = r.bottom + 4; if (top + h > vh - 6 && r.top - h - 4 > 6) top = r.top - h - 4;
  pop.style.top = Math.max(6, top) + 'px'; pop.style.left = Math.max(6, Math.min(r.left, vw - w - 6)) + 'px';
}
function inRange(native, v) { const mn = native.min, mx = native.max; return !(C().isYmd(mn) && v < mn) && !(C().isYmd(mx) && v > mx); }
function drawPicker() {
  const native = popFor, sel = desc.get.call(native), today = todayYmd();
  const first = (new Date(popY, popM - 1, 1).getDay() + 6) % 7, n = daysIn(popY, popM);
  let cells = '';
  for (let i = 0; i < first; i++) cells += '<span></span>';
  for (let d = 1; d <= n; d++) {
    const v = `${popY}-${pad(popM)}-${pad(d)}`, ok = inRange(native, v);
    cells += `<button type="button" data-v="${v}" class="${v === sel ? 'sel' : ''}${v === today ? ' today' : ''}"${ok ? '' : ' disabled'}>${d}</button>`;
  }
  pop.innerHTML = `<div class="t17-cal-head"><button type="button" data-nav="-12" title="Năm trước">«</button><button type="button" data-nav="-1" title="Tháng trước">‹</button>`
    + `<b>Tháng ${pad(popM)}/${popY}</b><button type="button" data-nav="1" title="Tháng sau">›</button><button type="button" data-nav="12" title="Năm sau">»</button></div>`
    + `<div class="t17-cal-dow">${DOW.map(x => `<span>${x}</span>`).join('')}</div><div class="t17-cal-grid">${cells}</div>`
    + `<div class="t17-cal-foot"><button type="button" data-today${inRange(native, today) ? '' : ' disabled'}>Hôm nay ${C().formatDmy(today)}</button><button type="button" data-close>Đóng</button></div>`;
}
function openPicker(native) {
  if (pop && popFor === native) { closePicker(true); return; }
  closePicker(false);
  const cur = desc.get.call(native) || C().parseDmy(native._t17Text.value) || todayYmd();
  popY = +cur.slice(0, 4); popM = +cur.slice(5, 7); popFor = native;
  pop = document.createElement('div'); pop.className = 't17-cal'; pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-label', 'Chọn ngày');
  pop.addEventListener('mousedown', e => e.preventDefault()); // giữ con trỏ ở ô chữ
  pop.addEventListener('click', e => {
    e.stopPropagation();
    const b = e.target.closest('button'); if (!b || b.disabled) return;
    if (b.dataset.nav) { const k = popM - 1 + (+b.dataset.nav); popY += Math.floor(k / 12); popM = ((k % 12) + 12) % 12 + 1; drawPicker(); return; }
    if (b.hasAttribute('data-close')) { closePicker(true); return; }
    const v = b.hasAttribute('data-today') ? todayYmd() : b.dataset.v; if (!v) return;
    const f = popFor; f._t17Commit(v); f._t17Show(); closePicker(true);
  });
  drawPicker(); document.body.appendChild(pop); reposition();
  document.addEventListener('mousedown', outside, true); document.addEventListener('keydown', popKey, true);
  root.addEventListener('resize', reposition); document.addEventListener('scroll', reposition, true);
}

/* ---------- nâng cấp một ô ngày ---------- */
function enhance(native) {
  if (!native || native._t17Text || native.type !== 'date' || !native.parentNode) return;
  const doc = native.ownerDocument; if (!doc || !doc.defaultView) return; // trang đã đóng
  const wrap = doc.createElement('span'); wrap.className = 't17-date';
  const text = doc.createElement('input');
  text.type = 'text'; text.className = 't17-date-text'; text.placeholder = 'dd/mm/yyyy'; text.inputMode = 'numeric'; text.maxLength = 10; text.autocomplete = 'off';
  text.setAttribute('aria-label', native.getAttribute('aria-label') || 'Ngày (dd/mm/yyyy)');
  if (native.required) { text.required = true; native.required = false; }
  if (native.disabled) text.disabled = true;
  if (native.title) text.title = native.title;
  native.parentNode.insertBefore(wrap, native);
  wrap.appendChild(text);
  const btn = doc.createElement('button'); btn.type = 'button'; btn.className = 't17-date-pick'; btn.tabIndex = -1; btn.title = 'Chọn trên lịch'; btn.textContent = '📅';
  btn.addEventListener('mousedown', e => e.preventDefault());
  btn.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); if (text.disabled || native.disabled) return; openPicker(native); });
  wrap.appendChild(btn);
  wrap.appendChild(native);
  native.classList.add('t17-date-native'); native.tabIndex = -1; native.setAttribute('aria-hidden', 'true');
  native._t17Text = text; native._t17Wrap = wrap;

  const setBad = bad => { text.classList.toggle('invalid', bad); text.setCustomValidity(bad ? MSG_BAD : ''); text.title = bad ? MSG_BAD : (native.title || ''); };
  const show = () => { text.value = C().formatDmy(desc.get.call(native)); setBad(false); };
  // Gán .value bằng mã (vd. libraryDate.value = …) → ô chữ cập nhật theo.
  Object.defineProperty(native, 'value', { configurable: true, get() { return desc.get.call(this); }, set(v) { desc.set.call(this, v); show(); } });
  const commit = ymd => {
    if (desc.get.call(native) === ymd) return;
    desc.set.call(native, ymd);
    native.dispatchEvent(new doc.defaultView.Event('input', { bubbles: true }));
    native.dispatchEvent(new doc.defaultView.Event('change', { bubbles: true }));
  };
  native._t17Commit = commit; native._t17Show = show;
  const parse = v => { const y = C().parseDmy(v); return y && inRange(native, y) ? y : ''; };
  text.addEventListener('input', e => {
    const deleting = /^delete/.test(e.inputType || '');
    if (!deleting) { const m = C().maskDmy(text.value); if (m !== text.value) { text.value = m; try { text.setSelectionRange(m.length, m.length); } catch (err) { /* ignore */ } } }
    const v = text.value.trim();
    if (!v) { setBad(false); commit(''); return; }
    const ymd = parse(v);
    if (ymd) { setBad(false); commit(ymd); }
    else if (v.length >= 10) setBad(true);            // gõ đủ mà sai (31/04/2027, 29/02/2027) → báo ngay
    else text.setCustomValidity(MSG_BAD);             // đang gõ dở: chưa tô đỏ nhưng không cho gửi form
    if (pop && popFor === native && ymd) { popY = +ymd.slice(0, 4); popM = +ymd.slice(5, 7); drawPicker(); }
  });
  text.addEventListener('blur', () => {
    const v = text.value.trim();
    if (!v) { setBad(false); return; }
    const ymd = parse(v);
    if (ymd) { commit(ymd); show(); } else setBad(true);
  });
  text.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' && e.altKey) { e.preventDefault(); openPicker(native); return; } // Alt+↓ mở lịch
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;                                  // ↑ / ↓ tăng / giảm 1 ngày
    const cur = parse(text.value) || desc.get.call(native); if (!cur) return;
    const next = C().addDaysYmd(cur, e.key === 'ArrowUp' ? 1 : -1); if (!inRange(native, next)) return;
    e.preventDefault(); commit(next); show();
  });
  // Mã cũ tự phát input/change trên ô gốc → hiện lại dd/mm/yyyy.
  native.addEventListener('input', show); native.addEventListener('change', show);
  native.addEventListener('focus', () => text.focus());
  // Mã cũ đổi disabled của ô gốc → ô chữ theo.
  try { new doc.defaultView.MutationObserver(() => { text.disabled = native.disabled; }).observe(native, { attributes: true, attributeFilter: ['disabled'] }); } catch (e) { /* ignore */ }
  show();
}

function upgrade(scope) {
  const host = scope || document;
  if (host.matches && host.matches('input[type="date"]')) enhance(host);
  if (host.querySelectorAll) host.querySelectorAll('input[type="date"]').forEach(enhance);
}

function start() {
  upgrade(document);
  try {
    new MutationObserver(list => {
      if (!root.document) return;
      for (const m of list) for (const n of m.addedNodes) if (n.nodeType === 1) upgrade(n);
      if (popFor && !popFor.isConnected) closePicker(false); // hộp thoại chứa ô đã đóng
    }).observe(document.documentElement, { childList: true, subtree: true });
  } catch (e) { /* trình duyệt quá cũ: vẫn dùng ô gốc */ }
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();

root.T17DateInput = { upgrade, enhance, openPicker, closePicker };
})(typeof globalThis !== 'undefined' ? globalThis : this);
