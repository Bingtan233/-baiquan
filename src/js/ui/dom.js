// DOM 小工具。
export const byId = (id) => document.getElementById(id);

export function formatClock(seconds) {
  return `${Number(seconds).toFixed(1)} 秒`;
}

export function setText(element, text) {
  if (element) element.textContent = text;
}

export function escapeHTML(text) {
  return String(text).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}
