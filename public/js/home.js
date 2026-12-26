/* SW Hotels - Home Page Controller */

document.addEventListener('DOMContentLoaded', async () => {
  renderNavbar('home');
  renderFooter();

  // Initialize hero dates
  const checkIn = document.getElementById('hero-checkin');
  const checkOut = document.getElementById('hero-checkout');
  if (checkIn && checkOut) {
    checkIn.min = SW.todayISO(0);
    checkIn.value = SW.todayISO(2);
    checkOut.min = SW.todayISO(1);
    checkOut.value = SW.todayISO(4);
    checkIn.addEventListener('change', () => {
      if (checkOut.value <= checkIn.value) {
        const d = new Date(`${checkIn.value}T00:00:00`);
        d.setDate(d.getDate() + 2);
        checkOut.value = d.toISOString().slice(0, 10);
      }
      checkOut.min = checkIn.value;
    });
  }

  const searchForm = document.getElementById('hero-search-form');
  if (searchForm) {
    searchForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const params = new URLSearchParams();
      const city = document.getElementById('hero-city').value;
      if (city && city !== 'all') params.set('city', city);
      if (checkIn.value) params.set('check_in', checkIn.value);
      if (checkOut.value) params.set('check_out', checkOut.value);
      window.location.href = `/hotels?${params.toString()}`;
    });
  }

  // Load Featured Hotels, Discounts & Blogs in parallel
  loadFeaturedHotels();
  loadOffers();
  loadBlogsPreview();
});

async function loadFeaturedHotels() {
  const grid = document.getElementById('featured-hotels-grid');
  if (!grid) return;
  try {
    const { hotels } = await SW.api('/api/hotels?featured=1');
    const list = hotels.slice(0, 4);
    if (list.length === 0) {
      grid.innerHTML = `<p class="col-span-full text-center text-slate-500 py-10">No hotels listed yet.</p>`;
      return;
    }

    grid.innerHTML = list
      .map(
        (h, i) => `
      <a href="/hotel/${encodeURIComponent(h.slug)}" class="group glass-card rounded-3xl overflow-hidden luxury-hover flex flex-col reveal is-visible" style="animation-delay:${i * 0.06}s;">
        <div class="relative aspect-[16/10] overflow-hidden bg-slate-900">
          <img src="${SW.escapeHtml(h.image_url)}" alt="${SW.escapeHtml(h.name)} in ${SW.escapeHtml(h.city)}" class="w-full h-full object-cover zoom-img" loading="lazy">
          <div class="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-transparent to-transparent"></div>
          <div class="absolute top-4 left-4 flex items-center gap-2">
            <span class="px-3 py-1 rounded-full text-xs font-semibold bg-slate-950/75 text-amber-300 border border-amber-400/35 backdrop-blur-md">
              ${'★'.repeat(h.star_class || 5)}
            </span>
            <span class="px-3 py-1 rounded-full text-xs font-semibold bg-slate-950/70 text-white backdrop-blur-md">
              ${SW.escapeHtml(h.city)}
            </span>
          </div>
          <div class="absolute bottom-4 right-4 px-3 py-1.5 rounded-xl bg-slate-950/80 border border-white/15 text-xs font-bold text-white backdrop-blur-md">
            ★ ${Number(h.rating).toFixed(1)}
          </div>
        </div>
        <div class="p-6 flex-1 flex flex-col justify-between gap-4">
          <div>
            <h3 class="font-serif-luxury text-2xl font-bold group-hover:text-amber-600 dark:group-hover:text-amber-300 transition-colors">${SW.escapeHtml(h.name)}</h3>
            <p class="text-sm text-slate-600 dark:text-slate-400 mt-2 line-clamp-2 leading-relaxed">${SW.escapeHtml(h.description)}</p>
            <div class="flex flex-wrap gap-1.5 mt-4">
              ${h.amenities
                .slice(0, 4)
                .map(
                  (a) =>
                    `<span class="px-2.5 py-1 rounded-full text-[11px] font-medium bg-slate-200/70 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300">${SW.escapeHtml(a)}</span>`
                )
                .join('')}
            </div>
          </div>
          <div class="pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <div>
              <span class="text-xs text-slate-500 dark:text-slate-400 block">Starting from</span>
              <span class="text-xl font-extrabold text-amber-600 dark:text-amber-300">${h.min_price ? SW.formatINR(h.min_price) : 'Call'}</span>
              <span class="text-xs text-slate-500"> / night</span>
            </div>
            <span class="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-white group-hover:text-amber-500 transition">
              View Suites
              <svg class="w-4 h-4 transition-transform group-hover:translate-x-1" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.2"><path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7"/></svg>
            </span>
          </div>
        </div>
      </a>
    `
      )
      .join('');
  } catch (err) {
    grid.innerHTML = `<p class="col-span-full text-center text-rose-500 py-8">${SW.escapeHtml(err.message)}</p>`;
  }
}

async function loadOffers() {
  const grid = document.getElementById('offers-grid');
  if (!grid) return;
  try {
    const { discounts } = await SW.api('/api/discounts');
    if (!discounts.length) {
      grid.innerHTML = `<p class="col-span-full text-sm text-slate-500">Check back soon for new seasonal offers.</p>`;
      return;
    }
    grid.innerHTML = discounts
      .slice(0, 3)
      .map(
        (d) => `
      <div class="rounded-2xl p-5 bg-slate-100 dark:bg-slate-900/90 border border-dashed border-amber-500/50 flex flex-col justify-between gap-4 hover:border-amber-400 transition">
        <div>
          <div class="flex items-center justify-between gap-2 mb-2">
            <span class="text-xs font-bold uppercase tracking-wider text-amber-600 dark:text-amber-300">
              ${d.discount_type === 'percent' ? `${d.value}% OFF` : `${SW.formatINR(d.value)} OFF`}
            </span>
            <span class="text-[11px] text-slate-500 dark:text-slate-400">Valid till ${SW.formatDate(d.valid_until)}</span>
          </div>
          <h3 class="font-bold text-base">${SW.escapeHtml(d.title)}</h3>
          <p class="text-xs text-slate-600 dark:text-slate-400 mt-1.5 leading-relaxed">${SW.escapeHtml(d.description)}</p>
        </div>
        <div class="flex items-center justify-between gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
          <code class="px-3 py-1.5 rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-300 font-mono text-xs font-bold tracking-wider">${SW.escapeHtml(d.code)}</code>
          <button type="button" onclick="copyCode('${SW.escapeHtml(d.code)}')" class="text-xs font-semibold text-slate-700 dark:text-slate-200 hover:text-amber-500 transition">
            Copy Code
          </button>
        </div>
      </div>
    `
      )
      .join('');
  } catch (err) {
    grid.innerHTML = '';
  }
}

function copyCode(code) {
  if (navigator.clipboard) {
    navigator.clipboard.writeText(code).catch(() => {});
  }
  SW.toast(`Promo code ${code} copied! Apply it at checkout.`, 'success');
}
window.copyCode = copyCode;

async function loadBlogsPreview() {
  const grid = document.getElementById('home-blogs-grid');
  if (!grid) return;
  try {
    const { blogs } = await SW.api('/api/blogs');
    grid.innerHTML = blogs
      .slice(0, 3)
      .map(
        (b) => `
      <a href="/blog/${encodeURIComponent(b.slug)}" class="group glass-card rounded-2xl overflow-hidden luxury-hover flex flex-col">
        <div class="aspect-[16/9] overflow-hidden bg-slate-900">
          <img src="${SW.escapeHtml(b.image_url)}" alt="${SW.escapeHtml(b.title)}" class="w-full h-full object-cover zoom-img" loading="lazy">
        </div>
        <div class="p-6 flex-1 flex flex-col justify-between gap-4">
          <div>
            <div class="flex items-center justify-between text-xs mb-3">
              <span class="px-2.5 py-0.5 rounded-full font-semibold bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/25">${SW.escapeHtml(b.category)}</span>
              <span class="text-slate-500 dark:text-slate-400">${SW.escapeHtml(b.read_time)}</span>
            </div>
            <h3 class="font-bold text-lg leading-snug group-hover:text-amber-600 dark:group-hover:text-amber-300 transition-colors">${SW.escapeHtml(b.title)}</h3>
            <p class="text-sm text-slate-600 dark:text-slate-400 mt-2.5 line-clamp-2 leading-relaxed">${SW.escapeHtml(b.excerpt)}</p>
          </div>
          <span class="text-xs font-semibold text-amber-600 dark:text-amber-300 inline-flex items-center gap-1.5">
            Read Article
            <svg class="w-3.5 h-3.5 transition-transform group-hover:translate-x-1" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.4"><path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7"/></svg>
          </span>
        </div>
      </a>
    `
      )
      .join('');
  } catch (err) {
    grid.innerHTML = '';
  }
}
