/* SW Hotels - Admin Control Center Controller */

let adminHotels = [];
let adminRooms = [];
let adminDiscounts = [];
let adminBookings = [];
let adminBlogs = [];

document.addEventListener('DOMContentLoaded', async () => {
  renderNavbar();
  renderFooter();

  if (!SW.isAdmin()) {
    SW.toast('Please sign in with an Admin account.', 'error');
    setTimeout(() => {
      window.location.href = '/login';
    }, 600);
    return;
  }

  // Verify admin token with backend
  try {
    const { user } = await SW.api('/api/auth/me');
    if (user.role !== 'admin') throw new Error('Admin access required.');
  } catch (err) {
    SW.clearSession();
    window.location.href = '/login';
    return;
  }

  // Tabs
  document.querySelectorAll('.admin-tab').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  // Booking filters
  let bkTimer;
  document.getElementById('bk-filter-search').addEventListener('input', () => {
    clearTimeout(bkTimer);
    bkTimer = setTimeout(loadBookings, 200);
  });
  document.getElementById('bk-filter-status').addEventListener('change', loadBookings);

  // Forms
  document.getElementById('hotel-form').addEventListener('submit', saveHotel);
  document.getElementById('room-form').addEventListener('submit', saveRoom);
  document.getElementById('discount-form').addEventListener('submit', saveDiscount);
  document.getElementById('admin-booking-form').addEventListener('submit', saveAdminBooking);
  document.getElementById('blog-form').addEventListener('submit', saveBlog);
  document.getElementById('ab-hotel').addEventListener('change', populateAdminBookingRooms);
  SW.bindNumericContact(document.getElementById('ab-contact'), document.getElementById('ab-contact-counter'));

  await refreshAll();
});

function switchTab(tab) {
  document.querySelectorAll('.admin-tab').forEach((b) => {
    const active = b.dataset.tab === tab;
    b.className = active
      ? 'admin-tab shrink-0 px-4 py-2.5 rounded-xl text-sm font-semibold bg-amber-500 text-slate-950 transition'
      : 'admin-tab shrink-0 px-4 py-2.5 rounded-xl text-sm font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800 transition';
  });
  document.querySelectorAll('.admin-panel').forEach((p) => p.classList.add('hidden'));
  const target = document.getElementById(`tab-${tab}`);
  if (target) target.classList.remove('hidden');
}
window.switchTab = switchTab;

function closeModal(id) {
  const el = document.getElementById(id);
  el.classList.add('hidden');
  el.classList.remove('flex');
}
window.closeModal = closeModal;

function openModal(id) {
  const el = document.getElementById(id);
  el.classList.remove('hidden');
  el.classList.add('flex');
}

async function refreshAll() {
  await Promise.all([loadOverview(), loadHotels(), loadRooms(), loadDiscounts(), loadBookings(), loadBlogs(), loadUsers()]);
}

// ================= OVERVIEW =================
async function loadOverview() {
  try {
    const { stats, recentBookings } = await SW.api('/api/admin/stats');
    document.getElementById('kpi-grid').innerHTML = [
      { label: 'Total Revenue', val: SW.formatINR(stats.totalRevenue), color: 'text-amber-600 dark:text-amber-300' },
      { label: 'Total Bookings', val: stats.totalBookings, sub: `${stats.activeBookings} active`, color: 'text-emerald-600 dark:text-emerald-400' },
      { label: 'Hotels / Rooms', val: `${stats.totalHotels} / ${stats.totalRoomInventory}`, sub: `${stats.totalRooms} room types`, color: 'text-sky-600 dark:text-sky-400' },
      { label: 'Active Discounts', val: stats.activeDiscounts, sub: `${stats.totalUsers} guests`, color: 'text-violet-600 dark:text-violet-400' }
    ]
      .map(
        (k) => `
      <div class="glass-card rounded-2xl p-5">
        <p class="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">${k.label}</p>
        <p class="text-2xl sm:text-3xl font-extrabold mt-2 ${k.color}">${k.val}</p>
        ${k.sub ? `<p class="text-xs text-slate-500 mt-1">${k.sub}</p>` : ''}
      </div>`
      )
      .join('');

    document.getElementById('overview-bookings-table').innerHTML = renderBookingsTableHTML(recentBookings, false);
  } catch (err) {
    SW.toast(err.message, 'error');
  }
}

// ================= HOTELS =================
async function loadHotels() {
  const { hotels } = await SW.api('/api/hotels');
  adminHotels = hotels;
  const container = document.getElementById('admin-hotels-list');
  if (!hotels.length) {
    container.innerHTML = `<div class="col-span-full glass-card rounded-2xl p-10 text-center text-slate-500">No hotels yet. Add your first property!</div>`;
    return;
  }
  container.innerHTML = hotels
    .map(
      (h) => `
    <div class="glass-card rounded-2xl overflow-hidden flex flex-col sm:flex-row">
      <img src="${SW.escapeHtml(h.image_url)}" alt="${SW.escapeHtml(h.name)}" class="w-full sm:w-44 h-40 sm:h-auto object-cover bg-slate-900 shrink-0">
      <div class="p-5 flex-1 flex flex-col justify-between gap-3">
        <div>
          <div class="flex items-center justify-between gap-2">
            <span class="text-xs font-semibold text-amber-600 dark:text-amber-300">${SW.escapeHtml(h.city)} · ★ ${h.rating}</span>
            ${h.featured ? '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-300">Featured</span>' : ''}
          </div>
          <h3 class="font-bold text-lg mt-1">${SW.escapeHtml(h.name)}</h3>
          <p class="text-xs text-slate-500 mt-1">${h.rooms_count} Room Types · From ${h.min_price ? SW.formatINR(h.min_price) : 'N/A'}</p>
        </div>
        <div class="flex flex-wrap gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
          <button type="button" onclick="openHotelModal(${h.id})" class="px-3 py-1.5 rounded-lg text-xs font-semibold border border-amber-500/40 text-amber-600 dark:text-amber-300 hover:bg-amber-500/10">Edit</button>
          <a href="/hotel/${encodeURIComponent(h.slug)}" target="_blank" class="px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700 hover:border-amber-500/40">View</a>
          <button type="button" onclick="deleteHotel(${h.id})" class="px-3 py-1.5 rounded-lg text-xs font-semibold text-rose-500 border border-rose-500/30 hover:bg-rose-500/10 ml-auto">Delete</button>
        </div>
      </div>
    </div>`
    )
    .join('');

  populateHotelDropdowns();
}

function populateHotelDropdowns() {
  const opts = adminHotels.map((h) => `<option value="${h.id}">${SW.escapeHtml(h.name)} (${SW.escapeHtml(h.city)})</option>`).join('');
  document.getElementById('rf-hotel').innerHTML = opts;
  document.getElementById('ab-hotel').innerHTML = opts;
  document.getElementById('df-hotel').innerHTML = `<option value="">All Hotels</option>${opts}`;
}

function openHotelModal(id = null) {
  document.getElementById('hotel-form').reset();
  document.getElementById('hf-id').value = id || '';
  if (id) {
    const h = adminHotels.find((x) => x.id === id);
    if (!h) return;
    document.getElementById('hotel-modal-title').textContent = 'Edit Hotel';
    document.getElementById('hf-name').value = h.name;
    document.getElementById('hf-city').value = h.city;
    document.getElementById('hf-country').value = h.country;
    document.getElementById('hf-rating').value = h.rating;
    document.getElementById('hf-stars').value = h.star_class;
    document.getElementById('hf-address').value = h.address;
    document.getElementById('hf-image').value = h.image_url;
    document.getElementById('hf-amenities').value = h.amenities.join(', ');
    document.getElementById('hf-desc').value = h.description;
    document.getElementById('hf-featured').checked = Boolean(h.featured);
  } else {
    document.getElementById('hotel-modal-title').textContent = 'Add New Hotel';
    document.getElementById('hf-image').value = '/images/hotel-obsidian.svg';
    document.getElementById('hf-featured').checked = true;
  }
  openModal('hotel-modal');
}
window.openHotelModal = openHotelModal;

async function saveHotel(e) {
  e.preventDefault();
  const id = document.getElementById('hf-id').value;
  const payload = {
    name: document.getElementById('hf-name').value.trim(),
    city: document.getElementById('hf-city').value.trim(),
    country: document.getElementById('hf-country').value.trim(),
    rating: Number(document.getElementById('hf-rating').value),
    star_class: Number(document.getElementById('hf-stars').value),
    address: document.getElementById('hf-address').value.trim(),
    image_url: document.getElementById('hf-image').value.trim(),
    amenities: document.getElementById('hf-amenities').value,
    description: document.getElementById('hf-desc').value.trim(),
    featured: document.getElementById('hf-featured').checked
  };
  try {
    await SW.api(id ? `/api/admin/hotels/${id}` : '/api/admin/hotels', {
      method: id ? 'PUT' : 'POST',
      body: JSON.stringify(payload)
    });
    SW.toast(id ? 'Hotel updated!' : 'Hotel added!', 'success');
    closeModal('hotel-modal');
    await Promise.all([loadHotels(), loadOverview()]);
  } catch (err) {
    SW.toast(err.message, 'error');
  }
}

async function deleteHotel(id) {
  if (!confirm('Delete this hotel and all its rooms/bookings?')) return;
  try {
    await SW.api(`/api/admin/hotels/${id}`, { method: 'DELETE' });
    SW.toast('Hotel deleted.', 'info');
    await refreshAll();
  } catch (err) {
    SW.toast(err.message, 'error');
  }
}
window.deleteHotel = deleteHotel;

// ================= ROOMS =================
async function loadRooms() {
  const { rooms } = await SW.api('/api/rooms');
  adminRooms = rooms;
  const wrap = document.getElementById('admin-rooms-table');
  if (!rooms.length) {
    wrap.innerHTML = `<p class="p-8 text-center text-slate-500">No rooms configured yet.</p>`;
    return;
  }
  wrap.innerHTML = `
    <table class="w-full text-sm text-left">
      <thead class="text-xs uppercase tracking-wider bg-slate-100 dark:bg-slate-900/90 text-slate-500">
        <tr>
          <th class="px-5 py-3.5">Room</th>
          <th class="px-5 py-3.5">Hotel</th>
          <th class="px-5 py-3.5">Type</th>
          <th class="px-5 py-3.5">Price/Night</th>
          <th class="px-5 py-3.5">Capacity</th>
          <th class="px-5 py-3.5">Units</th>
          <th class="px-5 py-3.5">Status</th>
          <th class="px-5 py-3.5 text-right">Actions</th>
        </tr>
      </thead>
      <tbody class="divide-y divide-slate-200 dark:divide-slate-800">
        ${rooms
          .map(
            (r) => `
          <tr class="hover:bg-slate-50 dark:hover:bg-slate-800/40">
            <td class="px-5 py-3.5 font-semibold">${SW.escapeHtml(r.name)}</td>
            <td class="px-5 py-3.5 text-slate-500 dark:text-slate-400">${SW.escapeHtml(r.hotel_name)}</td>
            <td class="px-5 py-3.5">${SW.escapeHtml(r.room_type)}</td>
            <td class="px-5 py-3.5 font-bold text-amber-600 dark:text-amber-300">${SW.formatINR(r.price_per_night)}</td>
            <td class="px-5 py-3.5">${r.capacity}</td>
            <td class="px-5 py-3.5">${r.total_rooms}</td>
            <td class="px-5 py-3.5"><span class="px-2 py-0.5 rounded-full text-[11px] font-semibold ${r.available ? 'bg-emerald-500/15 text-emerald-500' : 'bg-rose-500/15 text-rose-500'}">${r.available ? 'Available' : 'Hidden'}</span></td>
            <td class="px-5 py-3.5 text-right space-x-2 whitespace-nowrap">
              <button type="button" onclick="openRoomModal(${r.id})" class="text-xs font-semibold text-amber-600 dark:text-amber-300 hover:underline">Edit</button>
              <button type="button" onclick="deleteRoom(${r.id})" class="text-xs font-semibold text-rose-500 hover:underline">Delete</button>
            </td>
          </tr>`
          )
          .join('')}
      </tbody>
    </table>`;
}

function openRoomModal(id = null) {
  populateHotelDropdowns();
  document.getElementById('room-form').reset();
  document.getElementById('rf-id').value = id || '';
  if (id) {
    const r = adminRooms.find((x) => x.id === id);
    if (!r) return;
    document.getElementById('room-modal-title').textContent = 'Edit Room & Price';
    document.getElementById('rf-hotel').value = r.hotel_id;
    document.getElementById('rf-name').value = r.name;
    document.getElementById('rf-type').value = r.room_type;
    document.getElementById('rf-price').value = r.price_per_night;
    document.getElementById('rf-capacity').value = r.capacity;
    document.getElementById('rf-total').value = r.total_rooms;
    document.getElementById('rf-size').value = r.size_sqft;
    document.getElementById('rf-image').value = r.image_url;
    document.getElementById('rf-amenities').value = r.amenities.join(', ');
    document.getElementById('rf-desc').value = r.description;
    document.getElementById('rf-available').checked = Boolean(r.available);
  } else {
    document.getElementById('room-modal-title').textContent = 'Add Room & Price';
    document.getElementById('rf-image').value = '/images/room-deluxe.svg';
    document.getElementById('rf-available').checked = true;
  }
  openModal('room-modal');
}
window.openRoomModal = openRoomModal;

async function saveRoom(e) {
  e.preventDefault();
  const id = document.getElementById('rf-id').value;
  const payload = {
    hotel_id: Number(document.getElementById('rf-hotel').value),
    name: document.getElementById('rf-name').value.trim(),
    room_type: document.getElementById('rf-type').value,
    price_per_night: Number(document.getElementById('rf-price').value),
    capacity: Number(document.getElementById('rf-capacity').value),
    total_rooms: Number(document.getElementById('rf-total').value),
    size_sqft: Number(document.getElementById('rf-size').value),
    image_url: document.getElementById('rf-image').value.trim(),
    amenities: document.getElementById('rf-amenities').value,
    description: document.getElementById('rf-desc').value.trim(),
    available: document.getElementById('rf-available').checked
  };
  try {
    await SW.api(id ? `/api/admin/rooms/${id}` : '/api/admin/rooms', {
      method: id ? 'PUT' : 'POST',
      body: JSON.stringify(payload)
    });
    SW.toast(id ? 'Room updated!' : 'Room added!', 'success');
    closeModal('room-modal');
    await Promise.all([loadRooms(), loadHotels(), loadOverview()]);
  } catch (err) {
    SW.toast(err.message, 'error');
  }
}

async function deleteRoom(id) {
  if (!confirm('Delete this room?')) return;
  try {
    await SW.api(`/api/admin/rooms/${id}`, { method: 'DELETE' });
    SW.toast('Room deleted.', 'info');
    await Promise.all([loadRooms(), loadHotels(), loadOverview()]);
  } catch (err) {
    SW.toast(err.message, 'error');
  }
}
window.deleteRoom = deleteRoom;

// ================= DISCOUNTS =================
async function loadDiscounts() {
  const { discounts } = await SW.api('/api/admin/discounts');
  adminDiscounts = discounts;
  const grid = document.getElementById('admin-discounts-grid');
  if (!discounts.length) {
    grid.innerHTML = `<div class="col-span-full glass-card rounded-2xl p-10 text-center text-slate-500">No discounts created yet.</div>`;
    return;
  }
  grid.innerHTML = discounts
    .map(
      (d) => `
    <div class="glass-card rounded-2xl p-5 flex flex-col justify-between gap-4 border-dashed border ${d.active ? 'border-amber-500/45' : 'border-slate-500/30 opacity-65'}">
      <div>
        <div class="flex items-center justify-between gap-2 mb-2">
          <code class="px-2.5 py-1 rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-300 font-mono text-xs font-bold">${SW.escapeHtml(d.code)}</code>
          <span class="text-[11px] font-bold ${d.active ? 'text-emerald-500' : 'text-slate-400'}">${d.active ? 'ACTIVE' : 'PAUSED'}</span>
        </div>
        <h3 class="font-bold text-base">${SW.escapeHtml(d.title)}</h3>
        <p class="text-sm font-extrabold text-amber-600 dark:text-amber-300 mt-1">${d.discount_type === 'percent' ? `${d.value}% OFF` : `${SW.formatINR(d.value)} OFF`}</p>
        <p class="text-xs text-slate-500 mt-1">Min: ${SW.formatINR(d.min_amount)} · Valid till ${SW.formatDate(d.valid_until)}</p>
        <p class="text-[11px] text-slate-400 mt-1">${d.hotel_name ? SW.escapeHtml(d.hotel_name) : 'All Properties'} · Used ${d.used_count}x</p>
      </div>
      <div class="flex items-center gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
        <button type="button" onclick="openDiscountModal(${d.id})" class="px-3 py-1.5 rounded-lg text-xs font-semibold border border-amber-500/40 text-amber-600 dark:text-amber-300">Edit</button>
        <button type="button" onclick="deleteDiscount(${d.id})" class="px-3 py-1.5 rounded-lg text-xs font-semibold text-rose-500 border border-rose-500/30 ml-auto">Delete</button>
      </div>
    </div>`
    )
    .join('');
}

function openDiscountModal(id = null) {
  populateHotelDropdowns();
  document.getElementById('discount-form').reset();
  document.getElementById('df-id').value = id || '';
  if (id) {
    const d = adminDiscounts.find((x) => x.id === id);
    if (!d) return;
    document.getElementById('discount-modal-title').textContent = 'Edit Discount';
    document.getElementById('df-code').value = d.code;
    document.getElementById('df-title').value = d.title;
    document.getElementById('df-type').value = d.discount_type;
    document.getElementById('df-value').value = d.value;
    document.getElementById('df-min').value = d.min_amount;
    document.getElementById('df-max').value = d.max_discount;
    document.getElementById('df-hotel').value = d.hotel_id || '';
    document.getElementById('df-from').value = d.valid_from;
    document.getElementById('df-until').value = d.valid_until;
    document.getElementById('df-desc').value = d.description || '';
    document.getElementById('df-active').checked = Boolean(d.active);
  } else {
    document.getElementById('discount-modal-title').textContent = 'Add Discount Code';
    document.getElementById('df-from').value = SW.todayISO(0);
    document.getElementById('df-until').value = SW.todayISO(180);
    document.getElementById('df-active').checked = true;
  }
  openModal('discount-modal');
}
window.openDiscountModal = openDiscountModal;

async function saveDiscount(e) {
  e.preventDefault();
  const id = document.getElementById('df-id').value;
  const payload = {
    code: document.getElementById('df-code').value.trim().toUpperCase(),
    title: document.getElementById('df-title').value.trim(),
    discount_type: document.getElementById('df-type').value,
    value: Number(document.getElementById('df-value').value),
    min_amount: Number(document.getElementById('df-min').value || 0),
    max_discount: Number(document.getElementById('df-max').value || 0),
    hotel_id: document.getElementById('df-hotel').value ? Number(document.getElementById('df-hotel').value) : null,
    valid_from: document.getElementById('df-from').value,
    valid_until: document.getElementById('df-until').value,
    description: document.getElementById('df-desc').value.trim(),
    active: document.getElementById('df-active').checked
  };
  try {
    await SW.api(id ? `/api/admin/discounts/${id}` : '/api/admin/discounts', {
      method: id ? 'PUT' : 'POST',
      body: JSON.stringify(payload)
    });
    SW.toast(id ? 'Discount updated!' : 'Discount added!', 'success');
    closeModal('discount-modal');
    await Promise.all([loadDiscounts(), loadOverview()]);
  } catch (err) {
    SW.toast(err.message, 'error');
  }
}

async function deleteDiscount(id) {
  if (!confirm('Delete this discount code?')) return;
  try {
    await SW.api(`/api/admin/discounts/${id}`, { method: 'DELETE' });
    SW.toast('Discount deleted.', 'info');
    await Promise.all([loadDiscounts(), loadOverview()]);
  } catch (err) {
    SW.toast(err.message, 'error');
  }
}
window.deleteDiscount = deleteDiscount;

// ================= BOOKINGS =================
async function loadBookings() {
  const search = document.getElementById('bk-filter-search').value.trim();
  const status = document.getElementById('bk-filter-status').value;
  const q = new URLSearchParams();
  if (search) q.set('search', search);
  if (status && status !== 'all') q.set('status', status);

  const { bookings } = await SW.api(`/api/admin/bookings?${q.toString()}`);
  adminBookings = bookings;
  document.getElementById('admin-bookings-table').innerHTML = renderBookingsTableHTML(bookings, true);
}

function renderBookingsTableHTML(bookings, withControls) {
  if (!bookings || !bookings.length) {
    return `<p class="p-8 text-center text-slate-500 text-sm">No bookings found.</p>`;
  }
  return `
    <table class="w-full text-sm text-left">
      <thead class="text-xs uppercase tracking-wider bg-slate-100 dark:bg-slate-900/90 text-slate-500">
        <tr>
          <th class="px-4 py-3">Ref</th>
          <th class="px-4 py-3">Guest</th>
          <th class="px-4 py-3">Hotel &amp; Room</th>
          <th class="px-4 py-3">Dates</th>
          <th class="px-4 py-3">Total</th>
          <th class="px-4 py-3">Status</th>
          ${withControls ? '<th class="px-4 py-3 text-right">Update</th>' : ''}
        </tr>
      </thead>
      <tbody class="divide-y divide-slate-200 dark:divide-slate-800">
        ${bookings
          .map(
            (b) => `
          <tr class="hover:bg-slate-50 dark:hover:bg-slate-800/40">
            <td class="px-4 py-3 font-mono text-xs font-bold text-amber-600 dark:text-amber-300">${SW.escapeHtml(b.booking_ref)}</td>
            <td class="px-4 py-3">
              <div class="font-semibold">${SW.escapeHtml(b.guest_name)}</div>
              <div class="text-xs text-slate-500">${SW.escapeHtml(b.guest_contact)}</div>
            </td>
            <td class="px-4 py-3">
              <div class="font-medium">${SW.escapeHtml(b.hotel_name)}</div>
              <div class="text-xs text-slate-500">${SW.escapeHtml(b.room_name)}</div>
            </td>
            <td class="px-4 py-3 text-xs whitespace-nowrap">${SW.formatDate(b.check_in)} → ${SW.formatDate(b.check_out)}</td>
            <td class="px-4 py-3 font-bold">${SW.formatINR(b.total_amount)}${b.discount_code ? `<div class="text-[10px] text-emerald-500">${SW.escapeHtml(b.discount_code)}</div>` : ''}</td>
            <td class="px-4 py-3">${SW.statusBadge(b.status)}</td>
            ${
              withControls
                ? `<td class="px-4 py-3 text-right whitespace-nowrap">
                  <select onchange="updateBookingStatus(${b.id}, this.value)" class="rounded-lg text-xs px-2 py-1 bg-slate-100 dark:bg-slate-900 border border-slate-300 dark:border-slate-700">
                    <option value="confirmed" ${b.status === 'confirmed' ? 'selected' : ''}>Confirmed</option>
                    <option value="checked_in" ${b.status === 'checked_in' ? 'selected' : ''}>Checked In</option>
                    <option value="completed" ${b.status === 'completed' ? 'selected' : ''}>Completed</option>
                    <option value="cancelled" ${b.status === 'cancelled' ? 'selected' : ''}>Cancelled</option>
                  </select>
                  <button type="button" onclick="deleteBooking(${b.id})" class="ml-2 text-xs text-rose-500 hover:underline">Del</button>
                </td>`
                : ''
            }
          </tr>`
          )
          .join('')}
      </tbody>
    </table>`;
}

function populateAdminBookingRooms() {
  const hotelId = Number(document.getElementById('ab-hotel').value);
  const rooms = adminRooms.filter((r) => Number(r.hotel_id) === hotelId);
  document.getElementById('ab-room').innerHTML = rooms.length
    ? rooms.map((r) => `<option value="${r.id}">${SW.escapeHtml(r.name)} (${SW.formatINR(r.price_per_night)}/n)</option>`).join('')
    : '<option value="">No rooms for this hotel</option>';
}

function openAdminBookingModal() {
  populateHotelDropdowns();
  populateAdminBookingRooms();
  document.getElementById('admin-booking-form').reset();
  document.getElementById('ab-checkin').value = SW.todayISO(0);
  document.getElementById('ab-checkout').value = SW.todayISO(2);
  document.getElementById('ab-contact-counter').textContent = '0/10 digits';
  openModal('admin-booking-modal');
}
window.openAdminBookingModal = openAdminBookingModal;

async function saveAdminBooking(e) {
  e.preventDefault();
  const contact = document.getElementById('ab-contact').value.trim();
  if (!/^\d{10}$/.test(contact)) {
    SW.toast('Guest contact number must be exactly 10 digits.', 'error');
    return;
  }
  try {
    const res = await SW.api('/api/admin/bookings', {
      method: 'POST',
      body: JSON.stringify({
        hotel_id: Number(document.getElementById('ab-hotel').value),
        room_id: Number(document.getElementById('ab-room').value),
        check_in: document.getElementById('ab-checkin').value,
        check_out: document.getElementById('ab-checkout').value,
        guests_count: Number(document.getElementById('ab-guests').value),
        guest_name: document.getElementById('ab-name').value.trim(),
        guest_email: document.getElementById('ab-email').value.trim(),
        guest_contact: contact,
        guest_address: document.getElementById('ab-address').value.trim(),
        discount_code: document.getElementById('ab-promo').value.trim(),
        status: document.getElementById('ab-status').value,
        payment_status: document.getElementById('ab-payment').value
      })
    });
    SW.toast(`Booking ${res.booking.booking_ref} added!`, 'success');
    closeModal('admin-booking-modal');
    await Promise.all([loadBookings(), loadOverview()]);
  } catch (err) {
    SW.toast(err.message, 'error');
  }
}

async function updateBookingStatus(id, status) {
  try {
    await SW.api(`/api/admin/bookings/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status })
    });
    SW.toast(`Status updated to ${status.replace('_', ' ')}.`, 'success');
    await Promise.all([loadBookings(), loadOverview()]);
  } catch (err) {
    SW.toast(err.message, 'error');
  }
}
window.updateBookingStatus = updateBookingStatus;

async function deleteBooking(id) {
  if (!confirm('Permanently delete this booking?')) return;
  try {
    await SW.api(`/api/admin/bookings/${id}`, { method: 'DELETE' });
    SW.toast('Booking deleted.', 'info');
    await Promise.all([loadBookings(), loadOverview()]);
  } catch (err) {
    SW.toast(err.message, 'error');
  }
}
window.deleteBooking = deleteBooking;

// ================= BLOGS =================
async function loadBlogs() {
  const { blogs } = await SW.api('/api/admin/blogs');
  adminBlogs = blogs;
  document.getElementById('admin-blogs-grid').innerHTML = blogs
    .map(
      (b) => `
    <div class="glass-card rounded-2xl overflow-hidden flex flex-col">
      <img src="${SW.escapeHtml(b.image_url)}" alt="${SW.escapeHtml(b.title)}" class="w-full h-36 object-cover bg-slate-900">
      <div class="p-4 flex-1 flex flex-col justify-between gap-3">
        <div>
          <span class="text-[11px] font-semibold text-amber-600 dark:text-amber-300">${SW.escapeHtml(b.category)}</span>
          <h3 class="font-bold text-sm mt-1 line-clamp-2">${SW.escapeHtml(b.title)}</h3>
        </div>
        <div class="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-slate-800 text-xs">
          <a href="/blog/${encodeURIComponent(b.slug)}" target="_blank" class="text-amber-600 dark:text-amber-300 font-semibold hover:underline">Read</a>
          <button type="button" onclick="deleteBlog(${b.id})" class="text-rose-500 hover:underline">Delete</button>
        </div>
      </div>
    </div>`
    )
    .join('');
}

function openBlogModal() {
  document.getElementById('blog-form').reset();
  openModal('blog-modal');
}
window.openBlogModal = openBlogModal;

async function saveBlog(e) {
  e.preventDefault();
  try {
    await SW.api('/api/admin/blogs', {
      method: 'POST',
      body: JSON.stringify({
        title: document.getElementById('blf-title').value.trim(),
        category: document.getElementById('blf-cat').value.trim(),
        image_url: document.getElementById('blf-img').value,
        excerpt: document.getElementById('blf-excerpt').value.trim(),
        meta_keywords: document.getElementById('blf-keywords').value.trim(),
        content_html: document.getElementById('blf-content').value.trim(),
        tags: document.getElementById('blf-keywords').value.trim()
      })
    });
    SW.toast('Blog published & added to sitemap!', 'success');
    closeModal('blog-modal');
    loadBlogs();
  } catch (err) {
    SW.toast(err.message, 'error');
  }
}

async function deleteBlog(id) {
  if (!confirm('Delete this blog post?')) return;
  try {
    await SW.api(`/api/admin/blogs/${id}`, { method: 'DELETE' });
    SW.toast('Blog deleted.', 'info');
    loadBlogs();
  } catch (err) {
    SW.toast(err.message, 'error');
  }
}
window.deleteBlog = deleteBlog;

// ================= USERS =================
async function loadUsers() {
  const { users } = await SW.api('/api/admin/users');
  document.getElementById('admin-users-table').innerHTML = `
    <table class="w-full text-sm text-left">
      <thead class="text-xs uppercase tracking-wider bg-slate-100 dark:bg-slate-900/90 text-slate-500">
        <tr>
          <th class="px-5 py-3">Name</th>
          <th class="px-5 py-3">Email</th>
          <th class="px-5 py-3">Contact</th>
          <th class="px-5 py-3">Address</th>
          <th class="px-5 py-3">Role</th>
        </tr>
      </thead>
      <tbody class="divide-y divide-slate-200 dark:divide-slate-800">
        ${users
          .map(
            (u) => `
          <tr>
            <td class="px-5 py-3 font-semibold">${SW.escapeHtml(u.name)}</td>
            <td class="px-5 py-3 text-slate-500">${SW.escapeHtml(u.email)}</td>
            <td class="px-5 py-3 font-mono text-xs">${SW.escapeHtml(u.contact)}</td>
            <td class="px-5 py-3 text-xs text-slate-500 max-w-xs truncate">${SW.escapeHtml(u.address || '—')}</td>
            <td class="px-5 py-3"><span class="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${u.role === 'admin' ? 'bg-amber-500/20 text-amber-400' : 'bg-slate-500/15 text-slate-400'}">${SW.escapeHtml(u.role)}</span></td>
          </tr>`
          )
          .join('')}
      </tbody>
    </table>`;
}
