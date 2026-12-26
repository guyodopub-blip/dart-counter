/**
 * Small UI helpers: HTML escaping, toast, modal dialogs, sparkline.
 */
import { t } from './i18n.js';

/** Escape user-provided text before inserting it in HTML templates. */
export const esc = (v) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Format a number for display, "–" when empty. */
export const fmt = (v, digits = 2) =>
  v === null || v === undefined || (typeof v === 'number' && !Number.isFinite(v)) ? '–'
    : typeof v === 'number' ? (Number.isInteger(v) ? String(v) : v.toFixed(digits)) : esc(v);

let toastTimer;
/** Brief message at the bottom of the screen. kind: 'info' | 'good' | 'bad' */
export function toast(msg, kind = 'info', ms = 1600) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.className = `toast show ${kind}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.className = 'toast'; }, ms);
}

/**
 * Modal dialog. `buttons` = [{ label, value, kind }]. Resolves with the clicked value
 * (or null when dismissed). If `input` is given, resolves with the input text instead.
 * A button may carry trusted `html` instead of `label`; layout 'list' stacks buttons vertically (language picker).
 */
export function modal({ title, body = '', buttons = [{ label: t('btn.ok'), value: true, kind: 'primary' }], input = null, layout = '' }) {
  const dlg = document.getElementById('modal');
  dlg.innerHTML = `
    <form method="dialog" class="modal-inner">
      <h2>${esc(title)}</h2>
      ${body ? `<div class="modal-body">${body}</div>` : ''}
      ${input ? `<input class="input" name="v" maxlength="24" value="${esc(input.value || '')}" placeholder="${esc(input.placeholder || '')}" autocomplete="off">` : ''}
      <div class="modal-actions ${layout}">
        ${buttons.map((b, i) => `<button class="btn ${b.kind || ''}" value="${i}">${b.html ?? esc(b.label)}</button>`).join('')}
      </div>
    </form>`;
  return new Promise((resolve) => {
    dlg.onclose = () => {
      const idx = dlg.returnValue;
      const b = buttons[Number(idx)];
      if (!b || idx === '') return resolve(null);
      if (input) return resolve(b.value ? dlg.querySelector('input').value : null);
      resolve(b.value);
    };
    dlg.returnValue = '';
    dlg.showModal();
    const field = dlg.querySelector('input');
    if (field) { field.focus(); field.select(); }
  });
}

export const confirmBox = (title, body, okLabel = t('btn.confirm'), danger = false) =>
  modal({ title, body, buttons: [{ label: t('btn.cancel'), value: false }, { label: okLabel, value: true, kind: danger ? 'danger' : 'primary' }] });

/** Tiny inline SVG trend line (values oldest → newest). */
export function sparkline(values, w = 140, h = 36) {
  const v = values.filter((x) => Number.isFinite(x));
  if (v.length < 2) return `<span class="muted small">${esc(t('spark.empty'))}</span>`;
  const lo = Math.min(...v), hi = Math.max(...v), span = hi - lo || 1;
  const pts = v.map((y, i) => `${((i / (v.length - 1)) * (w - 6) + 3).toFixed(1)},${(h - 4 - ((y - lo) / span) * (h - 8)).toFixed(1)}`);
  const last = pts[pts.length - 1].split(',');
  return `<svg class="spark" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${esc(t('spark.aria', { lo, hi }))}">
    <polyline points="${pts.join(' ')}" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
    <circle cx="${last[0]}" cy="${last[1]}" r="3" fill="currentColor"/></svg>`;
}

/** Vibrate briefly on supported phones (Android). Silently ignored elsewhere. */
export const buzz = (ms = 12) => { try { navigator.vibrate?.(ms); } catch { /* ignore */ } };
