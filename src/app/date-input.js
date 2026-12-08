/* T17 RunTracker — ô nhập ngày dùng chung, LUÔN hiển thị và gõ theo dd/mm/yyyy.
 *
 * Vì sao: ô <input type="date"> gốc hiển thị theo ngôn ngữ của Windows/WebView (có máy ra mm/dd/yyyy) và phát
 * sự kiện "change" ở MỖI phím gõ năm (0002 → 0020 → 0202 → 2026) → hộp "Copy" sinh ra 4 ngày lỗi.
 *
 * Cách làm: giữ nguyên ô gốc (cùng id/name, .value vẫn là yyyy-mm-dd như cũ → mọi mã cũ chạy y nguyên) nhưng ẩn đi;
 * đặt trước nó một ô chữ dd/mm/yyyy và nút 📅 mở lịch của ô gốc. Ô gốc chỉ nhận giá trị (và chỉ phát input/change)
 * khi người dùng gõ xong một ngày HỢP LỆ, năm đủ 4 chữ số. Gán .value bằng mã → ô chữ tự cập nhật.
 * Tự nâng cấp mọi ô ngày có trong trang và ô sinh ra sau (hộp thoại) nhờ MutationObserver.
 */
(function (root) {
'use strict';
const C = () => root.T17Core;
const desc = Object.getOwnPropertyDescriptor(root.HTMLInputElement.prototype, 'value');
const canPick = typeof root.HTMLInputElement.prototype.showPicker === 'function';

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
  if (canPick) {
    const btn = doc.createElement('button'); btn.type = 'button'; btn.className = 't17-date-pick'; btn.tabIndex = -1; btn.title = 'Chọn trên lịch'; btn.textContent = '📅';
    btn.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); if (text.disabled) return; try { native.showPicker(); } catch (err) { text.focus(); } });
    wrap.appendChild(btn);
  }
  wrap.appendChild(native);
  native.classList.add('t17-date-native'); native.tabIndex = -1; native.setAttribute('aria-hidden', 'true');
  native._t17Text = text;

  const show = () => { text.value = C().formatDmy(desc.get.call(native)); text.classList.remove('invalid'); };
  // Gán .value bằng mã (vd. libraryDate.value = …) → ô chữ cập nhật theo.
  Object.defineProperty(native, 'value', { configurable: true, get() { return desc.get.call(this); }, set(v) { desc.set.call(this, v); show(); } });
  const commit = ymd => {
    if (desc.get.call(native) === ymd) return;
    desc.set.call(native, ymd);
    native.dispatchEvent(new doc.defaultView.Event('input', { bubbles: true }));
    native.dispatchEvent(new doc.defaultView.Event('change', { bubbles: true }));
  };
  text.addEventListener('input', e => {
    const deleting = /^delete/.test(e.inputType || '');
    if (!deleting) { const m = C().maskDmy(text.value); if (m !== text.value) { text.value = m; try { text.setSelectionRange(m.length, m.length); } catch (err) { /* ignore */ } } }
    const v = text.value.trim();
    if (!v) { text.classList.remove('invalid'); commit(''); return; }
    const ymd = C().parseDmy(v);
    if (ymd) { text.classList.remove('invalid'); commit(ymd); }
  });
  text.addEventListener('blur', () => {
    const v = text.value.trim();
    if (!v) return;
    const ymd = C().parseDmy(v);
    if (ymd) { commit(ymd); show(); } else text.classList.add('invalid');
  });
  text.addEventListener('keydown', e => { // ↑ / ↓ tăng / giảm 1 ngày
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    const cur = C().parseDmy(text.value) || desc.get.call(native); if (!cur) return;
    e.preventDefault(); commit(C().addDaysYmd(cur, e.key === 'ArrowUp' ? 1 : -1)); show();
  });
  // Chọn trên lịch (ô gốc tự phát input/change) → hiện lại dd/mm/yyyy.
  native.addEventListener('input', show); native.addEventListener('change', show);
  native.addEventListener('focus', () => text.focus());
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
    new MutationObserver(list => { if (!root.document) return; for (const m of list) for (const n of m.addedNodes) if (n.nodeType === 1) upgrade(n); })
      .observe(document.documentElement, { childList: true, subtree: true });
  } catch (e) { /* trình duyệt quá cũ: vẫn dùng ô gốc */ }
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();

root.T17DateInput = { upgrade, enhance };
})(typeof globalThis !== 'undefined' ? globalThis : this);
