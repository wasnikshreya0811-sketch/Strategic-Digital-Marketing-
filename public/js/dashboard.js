/* SW Hotels - Guest Dashboard Controller */

document.addEventListener('DOMContentLoaded', async () => {
  renderNavbar();
  renderFooter();

  if (!SW.getToken()) {
    window.location.href = '/login';
    return;
  }

  try {
    const { user } = await SW.api('/api/auth/me');
    SW.setSession(SW.getToken(), user);
    document.getElementById('dash-greeting').textContent = `Welcome, ${user.name}`;
    document.getElementById('prof-name').value = user.name;
    document.getElementById('prof-email').value = user.email;
    document.getElementById('prof-contact').value = user.contact;
    document.getElementById('prof-address').value = user.address || '';
    SW.bindNumericContact(document.getElementById('prof-contact'), document.getElementById('prof-contact-counter'));
  } catch (err) {
    SW.clearSession();
    window.location.href = '/login';
    return;
  }

  document.getElementById('profile-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const contact = document.getElementById('prof-contact').value.trim();
    if (!/^\d{10}$/.test(contact)) {
      SW.toast('Contact number must be exactly 10 digits.', 'error');
      return;
    }
    try {
      const res = await SW.api('/api/auth/me', {
        method: 'PUT',
        body: JSON.stringify({
          name: document.getElementById('prof-name').value.trim(),
          contact,
          address: document.getElementById('prof-address').value.trim()
        })
      });
      SW.setSession(SW.getToken(), res.user);
      SW.toast('Profile updated!', 'success');
    } catch (err) {
      SW.toast(err.message, 'error');
    }
  });

  loadMyBookings();
});

async function loadMyBookings() {
  const list = document.getElementById('my-bookings-list');
  try {
    const { bookings } = await SW.api('/api/bookings/my');
    if (!bookings.length) {
      list.innerHTML = `
        <div class="glass-card rounded-3xl p-10 text-center">
          <h3 class="font-serif-luxury text-xl font-bold mb-2">No reservations yet</h3>
          <p class="text-sm text-slate-500 dark:text-slate-400 mb-5">Discover our luxury stays and save 20% with code <strong>SWWELCOME20</strong>.</p>
          <a href="/hotels" class="btn-gold px-5 py-2.5 rounded-full text-sm">Browse Hotels</a>
        </div>`;
      return;
    }

    list.innerHTML = bookings
      .map(
        (b) => `
      <div class="glass-card rounded-2xl p-5 flex flex-col sm:flex-row gap-5">
        <img src="${SW.escapeHtml(b.hotel_image || '/images/hotel-obsidian.svg')}" alt="${SW.escapeHtml(b.hotel_name)}" class="w-full sm:w-36 h-28 rounded-xl object-cover shrink-0 bg-slate-900">
        <div class="flex-1 min-w-0 flex flex-col justify-between gap-3">
          <div class="flex flex-wrap items-start justify-between gap-2">
            <div>
              <span class="text-xs font-mono font-bold text-amber-600 dark:text-amber-300">${SW.escapeHtml(b.booking_ref)}</span>
              <h3 class="font-bold text-lg leading-snug">${SW.escapeHtml(b.hotel_name)}</h3>
              <p class="text-xs text-slate-500 dark:text-slate-400">${SW.escapeHtml(b.room_name)} · ${b.guests_count} Guests</p>
            </div>
            ${SW.statusBadge(b.status)}
          </div>
          <div class="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-200 dark:border-slate-800 text-xs">
            <span class="text-slate-600 dark:text-slate-300">${SW.formatDate(b.check_in)} → ${SW.formatDate(b.check_out)} (${b.nights}n)</span>
            <div class="flex items-center gap-3">
              <span class="text-base font-extrabold text-amber-600 dark:text-amber-300">${SW.formatINR(b.total_amount)}</span>
              ${
                b.status === 'confirmed'
                  ? `<button type="button" onclick="cancelMyBooking(${b.id})" class="px-3 py-1 rounded-full text-xs font-semibold text-rose-500 border border-rose-500/30 hover:bg-rose-500/10 transition">Cancel</button>`
                  : ''
              }
            </div>
          </div>
        </div>
      </div>
    `
      )
      .join('');
  } catch (err) {
    list.innerHTML = `<p class="text-rose-500">${SW.escapeHtml(err.message)}</p>`;
  }
}

async function cancelMyBooking(id) {
  if (!confirm('Are you sure you want to cancel this booking?')) return;
  try {
    await SW.api(`/api/bookings/${id}/cancel`, { method: 'PATCH' });
    SW.toast('Booking cancelled.', 'info');
    loadMyBookings();
  } catch (err) {
    SW.toast(err.message, 'error');
  }
}
window.cancelMyBooking = cancelMyBooking;
