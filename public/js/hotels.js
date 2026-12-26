/* SW Hotels - Hotels Listing & Detail + Live Booking Calculator */

let currentHotel = null;
let selectedRoom = null;
let appliedDiscount = null;

document.addEventListener('DOMContentLoaded', () => {
  const isDetailPage = Boolean(document.getElementById('hotel-detail-root'));
  renderNavbar('hotels');
  renderFooter();

  if (isDetailPage) {
    initHotelDetail();
  } else {
    initHotelsList();
  }
});

// ================= HOTELS LIST PAGE =================
async function initHotelsList() {
  const params = new URLSearchParams(window.location.search);
  const searchEl = document.getElementById('filter-search');
  const cityEl = document.getElementById('filter-city');
  const priceEl = document.getElementById('filter-price');
  const sortEl = document.getElementById('filter-sort');

  if (params.get('search')) searchEl.value = params.get('search');

  const fetchAndRender = async () => {
    const q = new URLSearchParams();
    if (searchEl.value.trim()) q.set('search', searchEl.value.trim());
    if (cityEl.value && cityEl.value !== 'all') q.set('city', cityEl.value);
    if (Number(priceEl.value) > 0) q.set('maxPrice', priceEl.value);
    if (sortEl.value) q.set('sort', sortEl.value);

    const grid = document.getElementById('hotels-list-grid');
    const countEl = document.getElementById('results-count');
    try {
      const { hotels, cities } = await SW.api(`/api/hotels?${q.toString()}`);

      // Populate cities dropdown once
      if (cityEl.options.length === 1 && Array.isArray(cities)) {
        cities.forEach((c) => {
          const opt = document.createElement('option');
          opt.value = c;
          opt.textContent = c;
          cityEl.appendChild(opt);
        });
        if (params.get('city')) {
          cityEl.value = params.get('city');
        }
      }

      countEl.textContent = `Showing ${hotels.length} luxury ${hotels.length === 1 ? 'property' : 'properties'}`;

      if (!hotels.length) {
        grid.innerHTML = `
          <div class="col-span-full glass-card rounded-3xl p-12 text-center">
            <h3 class="font-serif-luxury text-2xl font-bold mb-2">No properties match your filters</h3>
            <p class="text-slate-500 dark:text-slate-400 text-sm mb-5">Try clearing your city or budget filter to view all SW Hotels.</p>
            <button onclick="location.href='/hotels'" class="btn-gold px-5 py-2.5 rounded-full text-sm">Reset Filters</button>
          </div>`;
        return;
      }

      const dateQs = new URLSearchParams();
      if (params.get('check_in')) dateQs.set('check_in', params.get('check_in'));
      if (params.get('check_out')) dateQs.set('check_out', params.get('check_out'));
      const suffix = dateQs.toString() ? `?${dateQs.toString()}` : '';

      grid.innerHTML = hotels
        .map(
          (h) => `
        <a href="/hotel/${encodeURIComponent(h.slug)}${suffix}" class="group glass-card rounded-3xl overflow-hidden luxury-hover flex flex-col">
          <div class="relative aspect-[16/10] overflow-hidden bg-slate-900">
            <img src="${SW.escapeHtml(h.image_url)}" alt="${SW.escapeHtml(h.name)}" class="w-full h-full object-cover zoom-img" loading="lazy">
            <div class="absolute inset-0 bg-gradient-to-t from-slate-950/75 via-transparent to-transparent"></div>
            <span class="absolute top-3.5 left-3.5 px-3 py-1 rounded-full text-xs font-semibold bg-slate-950/75 text-white backdrop-blur-md">${SW.escapeHtml(h.city)}</span>
            <span class="absolute bottom-3.5 right-3.5 px-2.5 py-1 rounded-lg text-xs font-bold bg-slate-950/80 text-amber-300 border border-amber-400/30">★ ${Number(h.rating).toFixed(1)}</span>
          </div>
          <div class="p-6 flex-1 flex flex-col justify-between gap-4">
            <div>
              <h2 class="font-serif-luxury text-xl font-bold group-hover:text-amber-600 dark:group-hover:text-amber-300 transition-colors">${SW.escapeHtml(h.name)}</h2>
              <p class="text-xs text-slate-500 dark:text-slate-400 mt-1">${SW.escapeHtml(h.address)}</p>
              <p class="text-sm text-slate-600 dark:text-slate-400 mt-3 line-clamp-2 leading-relaxed">${SW.escapeHtml(h.description)}</p>
              <div class="flex flex-wrap gap-1.5 mt-4">
                ${h.amenities.slice(0, 3).map((a) => `<span class="px-2.5 py-0.5 rounded-full text-[11px] bg-slate-200/70 dark:bg-slate-800 text-slate-700 dark:text-slate-300">${SW.escapeHtml(a)}</span>`).join('')}
                <span class="px-2.5 py-0.5 rounded-full text-[11px] bg-amber-500/15 text-amber-700 dark:text-amber-300">${h.rooms_count} Room Types</span>
              </div>
            </div>
            <div class="pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <span class="text-[11px] text-slate-500 block">From</span>
                <span class="text-lg font-extrabold text-amber-600 dark:text-amber-300">${h.min_price ? SW.formatINR(h.min_price) : 'Call'}</span>
                <span class="text-xs text-slate-500">/night</span>
              </div>
              <span class="btn-gold px-4 py-2 rounded-full text-xs">View Rooms</span>
            </div>
          </div>
        </a>
      `
        )
        .join('');
    } catch (err) {
      grid.innerHTML = `<p class="col-span-full text-center text-rose-500 py-10">${SW.escapeHtml(err.message)}</p>`;
    }
  };

  // Pre-set city param if present by fetching once first
  await fetchAndRender();
  if (params.get('city')) {
    cityEl.value = params.get('city');
    await fetchAndRender();
  }

  let debounce;
  searchEl.addEventListener('input', () => {
    clearTimeout(debounce);
    debounce = setTimeout(fetchAndRender, 250);
  });
  cityEl.addEventListener('change', fetchAndRender);
  priceEl.addEventListener('change', fetchAndRender);
  sortEl.addEventListener('change', fetchAndRender);
}

// ================= HOTEL DETAIL PAGE =================
async function initHotelDetail() {
  const root = document.getElementById('hotel-detail-root');
  const params = new URLSearchParams(window.location.search);
  const pathParts = window.location.pathname.split('/').filter(Boolean);
  const identifier = params.get('id') || params.get('slug') || (pathParts[0] === 'hotel' && pathParts[1] ? decodeURIComponent(pathParts[1]) : '');

  if (!identifier) {
    root.innerHTML = `<div class="glass-card rounded-3xl p-12 text-center"><h1 class="font-serif-luxury text-2xl font-bold mb-3">Hotel not specified</h1><a href="/hotels" class="btn-gold px-6 py-2.5 rounded-full text-sm">Browse Hotels</a></div>`;
    return;
  }

  try {
    const { hotel, discounts } = await SW.api(`/api/hotels/${encodeURIComponent(identifier)}`);
    currentHotel = hotel;
    document.title = `${hotel.name} — ${hotel.city} | SW Hotels`;

    root.innerHTML = `
      <div class="mb-5 text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2">
        <a href="/" class="hover:text-amber-500">Home</a> /
        <a href="/hotels" class="hover:text-amber-500">Hotels</a> /
        <span class="text-slate-800 dark:text-slate-200 font-medium">${SW.escapeHtml(hotel.name)}</span>
      </div>

      <!-- Hero Banner -->
      <div class="relative rounded-3xl overflow-hidden shadow-2xl mb-10 border border-slate-200 dark:border-amber-500/20">
        <div class="aspect-[21/9] min-h-[260px] bg-slate-900">
          <img src="${SW.escapeHtml(hotel.image_url)}" alt="${SW.escapeHtml(hotel.name)}" class="w-full h-full object-cover">
        </div>
        <div class="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/35 to-transparent"></div>
        <div class="absolute bottom-0 left-0 right-0 p-6 sm:p-10 text-white">
          <div class="flex flex-wrap items-center gap-2.5 mb-3">
            <span class="px-3 py-1 rounded-full text-xs font-bold bg-amber-500/25 text-amber-300 border border-amber-400/40 backdrop-blur-sm">${'★'.repeat(hotel.star_class || 5)} Luxury</span>
            <span class="px-3 py-1 rounded-full text-xs font-semibold bg-slate-950/70 backdrop-blur-sm">★ ${Number(hotel.rating).toFixed(1)} Guest Rating</span>
            <span class="px-3 py-1 rounded-full text-xs font-semibold bg-slate-950/70 backdrop-blur-sm">${SW.escapeHtml(hotel.city)}, ${SW.escapeHtml(hotel.country)}</span>
          </div>
          <h1 class="font-serif-luxury text-3xl sm:text-5xl font-bold">${SW.escapeHtml(hotel.name)}</h1>
          <p class="text-sm text-slate-200/90 mt-2">${SW.escapeHtml(hotel.address)}</p>
        </div>
      </div>

      <!-- Overview & Active Discounts -->
      <div class="grid grid-cols-1 lg:grid-cols-3 gap-8 mb-14">
        <div class="lg:col-span-2 glass-card rounded-3xl p-6 sm:p-8 space-y-6">
          <div>
            <h2 class="font-serif-luxury text-2xl font-bold mb-3">About this Sanctuary</h2>
            <p class="text-slate-600 dark:text-slate-300 leading-relaxed">${SW.escapeHtml(hotel.description)}</p>
          </div>
          <div>
            <h3 class="text-xs font-bold uppercase tracking-[0.2em] text-amber-600 dark:text-amber-300 mb-3">Property Amenities</h3>
            <div class="flex flex-wrap gap-2">
              ${hotel.amenities
                .map(
                  (a) =>
                    `<span class="px-3 py-1.5 rounded-full text-xs font-medium bg-slate-100 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700">${SW.escapeHtml(a)}</span>`
                )
                .join('')}
            </div>
          </div>
        </div>

        <div class="glass-card rounded-3xl p-6 sm:p-7 flex flex-col justify-between gap-5">
          <div>
            <h3 class="text-xs font-bold uppercase tracking-[0.2em] text-amber-600 dark:text-amber-300 mb-3">Applicable Promo Codes</h3>
            ${
              discounts && discounts.length
                ? `<div class="space-y-3">
                  ${discounts
                    .slice(0, 3)
                    .map(
                      (d) => `
                    <div class="p-3.5 rounded-xl bg-slate-100 dark:bg-slate-900/80 border border-dashed border-amber-500/40 flex items-center justify-between gap-2">
                      <div>
                        <code class="text-xs font-bold text-amber-700 dark:text-amber-300">${SW.escapeHtml(d.code)}</code>
                        <p class="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">${d.discount_type === 'percent' ? `${d.value}% off` : `${SW.formatINR(d.value)} off`} · Min ${SW.formatINR(d.min_amount)}</p>
                      </div>
                      <button type="button" onclick="navigator.clipboard?.writeText('${SW.escapeHtml(d.code)}'); SW.toast('Copied ${SW.escapeHtml(d.code)}!', 'success');" class="text-[11px] font-semibold text-amber-600 dark:text-amber-300 hover:underline">Copy</button>
                    </div>`
                    )
                    .join('')}
                </div>`
                : `<p class="text-sm text-slate-500">No active promo codes for this property.</p>`
            }
          </div>
          <a href="#rooms-section" class="btn-gold w-full py-3 rounded-xl text-sm text-center">Choose a Room</a>
        </div>
      </div>

      <!-- Rooms & Prices -->
      <section id="rooms-section" class="scroll-mt-24">
        <h2 class="font-serif-luxury text-3xl font-bold mb-7">Available Rooms &amp; Suites</h2>
        ${
          hotel.rooms && hotel.rooms.length
            ? `<div class="grid grid-cols-1 lg:grid-cols-2 gap-7">
              ${hotel.rooms
                .map(
                  (r) => `
                <article class="glass-card rounded-3xl overflow-hidden flex flex-col luxury-hover">
                  <div class="relative aspect-[16/9] bg-slate-900 overflow-hidden">
                    <img src="${SW.escapeHtml(r.image_url)}" alt="${SW.escapeHtml(r.name)}" class="w-full h-full object-cover zoom-img" loading="lazy">
                    <span class="absolute top-3.5 left-3.5 px-3 py-1 rounded-full text-xs font-bold bg-slate-950/75 text-amber-300 border border-amber-400/35">${SW.escapeHtml(r.room_type)}</span>
                    <span class="absolute top-3.5 right-3.5 px-2.5 py-1 rounded-full text-[11px] font-semibold ${r.available ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/30' : 'bg-rose-500/25 text-rose-200 border border-rose-400/30'} backdrop-blur-sm">${r.available ? `${r.total_rooms} Units` : 'Unavailable'}</span>
                  </div>
                  <div class="p-6 flex-1 flex flex-col justify-between gap-5">
                    <div>
                      <div class="flex items-start justify-between gap-3">
                        <h3 class="font-serif-luxury text-2xl font-bold">${SW.escapeHtml(r.name)}</h3>
                      </div>
                      <p class="text-xs text-slate-500 dark:text-slate-400 mt-1">Up to ${r.capacity} Guests · ${r.size_sqft} sq.ft</p>
                      <p class="text-sm text-slate-600 dark:text-slate-300 mt-3 leading-relaxed">${SW.escapeHtml(r.description)}</p>
                      <div class="flex flex-wrap gap-1.5 mt-4">
                        ${r.amenities.map((a) => `<span class="px-2.5 py-0.5 rounded-full text-[11px] bg-slate-200/70 dark:bg-slate-800 text-slate-700 dark:text-slate-300">${SW.escapeHtml(a)}</span>`).join('')}
                      </div>
                    </div>
                    <div class="pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
                      <div>
                        <span class="text-2xl font-extrabold text-amber-600 dark:text-amber-300">${SW.formatINR(r.price_per_night)}</span>
                        <span class="text-xs text-slate-500"> / night</span>
                      </div>
                      <button type="button" ${r.available ? '' : 'disabled'} onclick="openBookingModal(${r.id})" class="btn-gold px-6 py-2.5 rounded-full text-sm ${r.available ? '' : 'opacity-40 cursor-not-allowed'}">
                        ${r.available ? 'Book Now' : 'Sold Out'}
                      </button>
                    </div>
                  </div>
                </article>
              `
                )
                .join('')}
            </div>`
            : `<div class="glass-card rounded-2xl p-10 text-center text-slate-500">No rooms configured yet for this hotel.</div>`
        }
      </section>
    `;

    bindBookingModalEvents();
  } catch (err) {
    root.innerHTML = `<div class="glass-card rounded-3xl p-12 text-center"><h1 class="font-serif-luxury text-2xl font-bold text-rose-500 mb-3">${SW.escapeHtml(err.message)}</h1><a href="/hotels" class="btn-gold px-6 py-2.5 rounded-full text-sm">Back to Hotels</a></div>`;
  }
}

function getSelectedNights() {
  const ci = document.getElementById('bk-checkin').value;
  const co = document.getElementById('bk-checkout').value;
  if (!ci || !co) return 0;
  const diff = Math.round((new Date(`${co}T00:00:00Z`) - new Date(`${ci}T00:00:00Z`)) / 86400000);
  return Math.max(0, diff);
}

function refreshPriceSummary() {
  if (!selectedRoom) return;
  const nights = getSelectedNights();
  const effectiveNights = nights > 0 ? nights : 0;
  const subtotal = Math.round(selectedRoom.price_per_night * effectiveNights);

  document.getElementById('sum-nights-label').textContent = `${selectedRoom.name} × ${effectiveNights} ${effectiveNights === 1 ? 'night' : 'nights'}`;
  document.getElementById('sum-subtotal').textContent = SW.formatINR(subtotal);

  let discountAmt = 0;
  const discRow = document.getElementById('sum-discount-row');
  if (appliedDiscount && subtotal >= appliedDiscount.min_amount) {
    discountAmt = appliedDiscount.discount_type === 'percent'
      ? Math.round((subtotal * appliedDiscount.value) / 100)
      : Math.round(appliedDiscount.value);
    if (appliedDiscount.max_discount > 0 && appliedDiscount.discount_type === 'percent') {
      discountAmt = Math.min(discountAmt, appliedDiscount.max_discount);
    }
    discountAmt = Math.min(discountAmt, subtotal);
    discRow.classList.remove('hidden');
    discRow.classList.add('flex');
    document.getElementById('sum-discount-code').textContent = appliedDiscount.code;
    document.getElementById('sum-discount-amount').textContent = `-${SW.formatINR(discountAmt)}`;
  } else {
    discRow.classList.add('hidden');
    discRow.classList.remove('flex');
  }

  document.getElementById('sum-total').textContent = SW.formatINR(Math.max(0, subtotal - discountAmt));
}

function openBookingModal(roomId) {
  if (!currentHotel) return;
  selectedRoom = currentHotel.rooms.find((r) => r.id === roomId);
  if (!selectedRoom) return;
  appliedDiscount = null;

  document.getElementById('modal-room-title').textContent = selectedRoom.name;
  document.getElementById('modal-hotel-subtitle').textContent = `${currentHotel.name} · ${currentHotel.city} · ${SW.formatINR(selectedRoom.price_per_night)} / night`;

  const params = new URLSearchParams(window.location.search);
  const ci = document.getElementById('bk-checkin');
  const co = document.getElementById('bk-checkout');
  ci.min = SW.todayISO(0);
  ci.value = params.get('check_in') || SW.todayISO(2);
  co.min = SW.todayISO(1);
  co.value = params.get('check_out') || SW.todayISO(4);

  const guestsSelect = document.getElementById('bk-guests');
  guestsSelect.innerHTML = '';
  for (let i = 1; i <= selectedRoom.capacity; i++) {
    const opt = document.createElement('option');
    opt.value = i;
    opt.textContent = `${i} ${i === 1 ? 'Guest' : 'Guests'}`;
    guestsSelect.appendChild(opt);
  }

  const user = SW.getUser();
  if (user) {
    document.getElementById('bk-name').value = user.name || '';
    document.getElementById('bk-email').value = user.email || '';
    document.getElementById('bk-contact').value = user.contact || '';
    document.getElementById('bk-address').value = user.address || '';
  }

  document.getElementById('bk-promo').value = '';
  document.getElementById('promo-feedback').classList.add('hidden');
  SW.bindNumericContact(document.getElementById('bk-contact'), document.getElementById('bk-contact-counter'));

  const modal = document.getElementById('booking-modal');
  modal.classList.remove('hidden');
  modal.classList.add('flex');
  refreshPriceSummary();
}
window.openBookingModal = openBookingModal;

function closeBookingModal() {
  const modal = document.getElementById('booking-modal');
  modal.classList.add('hidden');
  modal.classList.remove('flex');
}
window.closeBookingModal = closeBookingModal;

function bindBookingModalEvents() {
  const ci = document.getElementById('bk-checkin');
  const co = document.getElementById('bk-checkout');
  if (ci) ci.addEventListener('change', refreshPriceSummary);
  if (co) co.addEventListener('change', refreshPriceSummary);

  const applyBtn = document.getElementById('apply-promo-btn');
  if (applyBtn) {
    applyBtn.addEventListener('click', async () => {
      const code = document.getElementById('bk-promo').value.trim().toUpperCase();
      const fb = document.getElementById('promo-feedback');
      const nights = getSelectedNights();
      if (!selectedRoom || nights <= 0) {
        SW.toast('Select valid check-in and check-out dates first.', 'error');
        return;
      }
      if (!code) {
        appliedDiscount = null;
        fb.classList.add('hidden');
        refreshPriceSummary();
        return;
      }
      try {
        const res = await SW.api('/api/discounts/validate', {
          method: 'POST',
          body: JSON.stringify({
            code,
            subtotal: selectedRoom.price_per_night * nights,
            hotel_id: currentHotel.id
          })
        });
        appliedDiscount = res.discount;
        fb.textContent = `✓ ${res.discount.code} applied! You save ${SW.formatINR(res.discount_amount)}.`;
        fb.className = 'text-xs mt-1.5 text-emerald-500 font-semibold';
        refreshPriceSummary();
      } catch (err) {
        appliedDiscount = null;
        fb.textContent = err.message;
        fb.className = 'text-xs mt-1.5 text-rose-500 font-medium';
        refreshPriceSummary();
      }
    });
  }

  const form = document.getElementById('booking-form');
  if (form) {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = document.getElementById('confirm-booking-btn');
      const contact = document.getElementById('bk-contact').value.trim();
      if (!/^\d{10}$/.test(contact)) {
        SW.toast('Please enter a valid 10-digit contact number.', 'error');
        return;
      }
      if (getSelectedNights() <= 0) {
        SW.toast('Check-out date must be after check-in date.', 'error');
        return;
      }
      btn.disabled = true;
      btn.textContent = 'Confirming...';
      try {
        const res = await SW.api('/api/bookings', {
          method: 'POST',
          body: JSON.stringify({
            hotel_id: currentHotel.id,
            room_id: selectedRoom.id,
            check_in: document.getElementById('bk-checkin').value,
            check_out: document.getElementById('bk-checkout').value,
            guests_count: Number(document.getElementById('bk-guests').value),
            guest_name: document.getElementById('bk-name').value.trim(),
            guest_email: document.getElementById('bk-email').value.trim(),
            guest_contact: contact,
            guest_address: document.getElementById('bk-address').value.trim(),
            discount_code: appliedDiscount ? appliedDiscount.code : '',
            special_requests: document.getElementById('bk-requests').value.trim()
          })
        });
        SW.toast(`Confirmed! Ref: ${res.booking.booking_ref}`, 'success');
        closeBookingModal();
        setTimeout(() => {
          if (SW.getUser()) {
            window.location.href = SW.isAdmin() ? '/admin' : '/dashboard';
          }
        }, 1200);
      } catch (err) {
        SW.toast(err.message, 'error');
      } finally {
        btn.disabled = false;
        btn.textContent = 'Confirm Reservation';
      }
    });
  }
}
