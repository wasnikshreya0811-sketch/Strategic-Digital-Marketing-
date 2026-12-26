/* SW Hotels - Shared API Client, Auth Helpers, Formatting & Toast System */

const SW_TOKEN_KEY = 'sw_hotels_token';
const SW_USER_KEY = 'sw_hotels_user';

const SW = {
  getToken() {
    try {
      return localStorage.getItem(SW_TOKEN_KEY) || '';
    } catch {
      return '';
    }
  },

  getUser() {
    try {
      const raw = localStorage.getItem(SW_USER_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  },

  setSession(token, user) {
    localStorage.setItem(SW_TOKEN_KEY, token);
    localStorage.setItem(SW_USER_KEY, JSON.stringify(user));
  },

  clearSession() {
    localStorage.removeItem(SW_TOKEN_KEY);
    localStorage.removeItem(SW_USER_KEY);
  },

  isAdmin() {
    const user = SW.getUser();
    return Boolean(user && user.role === 'admin' && SW.getToken());
  },

  async api(path, options = {}) {
    const headers = {
      'Content-Type': 'application/json',
      ...(options.headers || {})
    };
    const token = SW.getToken();
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const res = await fetch(path, {
      ...options,
      headers
    });

    const text = await res.text();
    let data = {};
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      data = { error: 'Unexpected server response.' };
    }

    if (!res.ok) {
      const err = new Error(data.error || `Request failed (${res.status})`);
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  },

  escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  },

  formatINR(value) {
    const num = Number(value || 0);
    return `₹${num.toLocaleString('en-IN')}`;
  },

  formatDate(dateStr) {
    if (!dateStr) return '—';
    const d = new Date(dateStr.includes('T') ? dateStr : `${dateStr}T00:00:00`);
    if (Number.isNaN(d.getTime())) return dateStr;
    return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  },

  todayISO(offsetDays = 0) {
    const d = new Date();
    d.setDate(d.getDate() + offsetDays);
    return d.toISOString().slice(0, 10);
  },

  statusBadge(status) {
    const map = {
      confirmed: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border-emerald-500/30',
      checked_in: 'bg-sky-500/15 text-sky-600 dark:text-sky-300 border-sky-500/30',
      completed: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
      cancelled: 'bg-rose-500/15 text-rose-600 dark:text-rose-300 border-rose-500/30',
      paid: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border-emerald-500/30',
      pending: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
      refunded: 'bg-slate-500/15 text-slate-600 dark:text-slate-300 border-slate-500/30'
    };
    const label = String(status || '').replace(/_/g, ' ').toUpperCase();
    const cls = map[status] || map.pending;
    return `<span class="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold tracking-wide border ${cls}">${SW.escapeHtml(label)}</span>`;
  },

  toast(message, type = 'success') {
    let root = document.getElementById('sw-toast-root');
    if (!root) {
      root = document.createElement('div');
      root.id = 'sw-toast-root';
      document.body.appendChild(root);
    }

    const styles = {
      success: 'bg-emerald-950/95 border-emerald-500/50 text-emerald-100',
      error: 'bg-rose-950/95 border-rose-500/50 text-rose-100',
      info: 'bg-slate-900/95 border-amber-500/50 text-amber-100'
    };
    const icon =
      type === 'success'
        ? '<svg class="w-5 h-5 text-emerald-400 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"/></svg>'
        : type === 'error'
          ? '<svg class="w-5 h-5 text-rose-400 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>'
          : '<svg class="w-5 h-5 text-amber-400 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>';

    const el = document.createElement('div');
    el.className = `sw-toast flex items-center gap-3 px-4 py-3 rounded-xl border backdrop-blur-md shadow-2xl text-sm font-medium ${styles[type] || styles.info}`;
    el.innerHTML = `${icon}<span>${SW.escapeHtml(message)}</span>`;
    root.appendChild(el);

    setTimeout(() => {
      el.style.transition = 'opacity 0.25s ease, transform 0.25s ease';
      el.style.opacity = '0';
      el.style.transform = 'translateY(8px)';
      setTimeout(() => el.remove(), 260);
    }, 3800);
  },

  bindNumericContact(inputEl, counterEl) {
    if (!inputEl) return;
    const update = () => {
      const cleaned = inputEl.value.replace(/\D/g, '').slice(0, 10);
      if (inputEl.value !== cleaned) inputEl.value = cleaned;
      if (counterEl) {
        counterEl.textContent = `${cleaned.length}/10 digits`;
        counterEl.className =
          cleaned.length === 10
            ? 'text-xs text-emerald-500 font-medium'
            : 'text-xs text-slate-400';
      }
    };
    inputEl.addEventListener('input', update);
    update();
  }
};

window.SW = SW;
