/* SW Hotels - Shared Responsive Header (with SVG Logo + Theme Toggle) & Footer */

function getSWLogoHTML(compact = false) {
  return `
    <span class="inline-flex items-center gap-2.5 select-none">
      <svg class="${compact ? 'w-9 h-9' : 'w-10 h-10'} shrink-0" viewBox="0 0 64 64" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id="navSwGold" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#FDE68A"/>
            <stop offset="50%" stop-color="#D4AF37"/>
            <stop offset="100%" stop-color="#B45309"/>
          </linearGradient>
          <linearGradient id="navSwBg" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#1E293B"/>
            <stop offset="100%" stop-color="#090D16"/>
          </linearGradient>
        </defs>
        <rect width="64" height="64" rx="16" fill="url(#navSwBg)"/>
        <rect x="3" y="3" width="58" height="58" rx="13" stroke="url(#navSwGold)" stroke-width="1.6" stroke-opacity="0.72"/>
        <path d="M16 44V26C16 17.1634 23.1634 10 32 10C40.8366 10 48 17.1634 48 26V44" stroke="url(#navSwGold)" stroke-width="1.8" stroke-linecap="round" stroke-opacity="0.4"/>
        <path d="M32 14L35 19H29L32 14Z" fill="url(#navSwGold)"/>
        <text x="32" y="42" text-anchor="middle" font-family="Georgia, 'Times New Roman', serif" font-weight="700" font-size="22" letter-spacing="1" fill="url(#navSwGold)">SW</text>
        <line x1="20" y1="48" x2="44" y2="48" stroke="url(#navSwGold)" stroke-width="1.6" stroke-linecap="round"/>
      </svg>
      <span class="flex flex-col leading-none">
        <span class="font-serif-luxury text-lg sm:text-xl font-bold tracking-[0.12em] text-gold-gradient">SW HOTELS</span>
        <span class="text-[9px] tracking-[0.3em] uppercase text-slate-500 dark:text-slate-400 mt-1">Luxury Stays</span>
      </span>
    </span>
  `;
}

function renderNavbar(activePage = '') {
  const header = document.getElementById('sw-navbar');
  if (!header) return;

  const user = window.SW ? SW.getUser() : null;
  const linkClass = (name) =>
    `text-sm font-medium transition-colors ${
      activePage === name
        ? 'text-amber-600 dark:text-amber-300'
        : 'text-slate-600 dark:text-slate-300 hover:text-amber-600 dark:hover:text-amber-300'
    }`;

  const authDesktop = user
    ? `
      <div class="flex items-center gap-2.5">
        ${
          user.role === 'admin'
            ? `<a href="/admin" class="px-3.5 py-2 rounded-full text-xs font-semibold bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/35 hover:bg-amber-500/25 transition">Admin Panel</a>`
            : `<a href="/dashboard" class="px-3.5 py-2 rounded-full text-xs font-semibold border border-slate-300 dark:border-slate-700 hover:border-amber-500/50 transition">My Bookings</a>`
        }
        <button onclick="SW.clearSession(); window.location.href='/';" class="px-3 py-2 rounded-full text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-rose-500 transition">Logout</button>
      </div>
    `
    : `
      <div class="flex items-center gap-2.5">
        <a href="/login" class="px-4 py-2 rounded-full text-sm font-medium text-slate-700 dark:text-slate-200 hover:text-amber-600 dark:hover:text-amber-300 transition">Sign In</a>
        <a href="/register" class="btn-gold px-4 py-2 rounded-full text-sm">Join Free</a>
      </div>
    `;

  const authMobile = user
    ? `
      ${
        user.role === 'admin'
          ? `<a href="/admin" class="block px-4 py-3 rounded-xl font-semibold bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">Admin Panel</a>`
          : `<a href="/dashboard" class="block px-4 py-3 rounded-xl font-semibold border border-slate-300 dark:border-slate-700">My Bookings (${SW.escapeHtml(user.name)})</a>`
      }
      <button onclick="SW.clearSession(); window.location.href='/';" class="w-full text-left px-4 py-3 rounded-xl font-medium text-rose-500 hover:bg-rose-500/10">Logout</button>
    `
    : `
      <a href="/login" class="block text-center px-4 py-3 rounded-xl font-semibold border border-slate-300 dark:border-slate-700">Sign In</a>
      <a href="/register" class="block text-center btn-gold px-4 py-3 rounded-xl">Create Account</a>
    `;

  header.className = 'glass-nav sticky top-0 z-50 transition-all duration-300';
  header.innerHTML = `
    <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-20 flex items-center justify-between gap-4">
      <a href="/" class="shrink-0" aria-label="SW Hotels Home">
        ${getSWLogoHTML()}
      </a>

      <nav class="hidden md:flex items-center gap-8" aria-label="Main Navigation">
        <a href="/" class="${linkClass('home')}">Home</a>
        <a href="/hotels" class="${linkClass('hotels')}">Hotels &amp; Suites</a>
        <a href="/#offers" class="text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-amber-600 dark:hover:text-amber-300 transition-colors">Offers</a>
        <a href="/blogs" class="${linkClass('blogs')}">Tech Blogs</a>
      </nav>

      <div class="flex items-center gap-2 sm:gap-3">
        <!-- Light / Dark Mode Toggle -->
        <button
          id="theme-toggle-btn"
          type="button"
          onclick="toggleTheme()"
          aria-label="Toggle light and dark theme"
          class="inline-flex items-center justify-center w-10 h-10 rounded-full border border-slate-300 dark:border-amber-500/25 bg-white/70 dark:bg-slate-900/70 text-slate-700 dark:text-amber-300 hover:border-amber-500 transition"
          title="Switch Light / Dark Theme"
        >
          <!-- Sun (shown in dark mode) -->
          <svg class="w-5 h-5 hidden dark:block" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8">
            <path stroke-linecap="round" stroke-linejoin="round" d="M12 3v2m0 14v2m9-9h-2M5 12H3m15.364-6.364l-1.414 1.414M7.05 16.95l-1.414 1.414m12.728 0l-1.414-1.414M7.05 7.05L5.636 5.636M16 12a4 4 0 11-8 0 4 4 0 018 0z"/>
          </svg>
          <!-- Moon (shown in light mode) -->
          <svg class="w-5 h-5 block dark:hidden" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8">
            <path stroke-linecap="round" stroke-linejoin="round" d="M21 12.79A9 9 0 1111.21 3 7 7 0 0021 12.79z"/>
          </svg>
        </button>

        <div class="hidden md:flex items-center gap-2.5">${authDesktop}</div>

        <!-- Mobile Menu Button -->
        <button
          id="mobile-menu-btn"
          type="button"
          aria-label="Open menu"
          class="md:hidden inline-flex items-center justify-center w-10 h-10 rounded-full border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200"
        >
          <svg class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
            <path stroke-linecap="round" stroke-linejoin="round" d="M4 6h16M4 12h16M4 18h16"/>
          </svg>
        </button>
      </div>
    </div>

    <!-- Mobile Drawer -->
    <div id="mobile-menu" class="hidden md:hidden border-t border-slate-200 dark:border-amber-500/15 bg-white dark:bg-[#080d1a] px-4 py-5 space-y-2.5 shadow-2xl">
      <a href="/" class="block px-4 py-2.5 rounded-xl font-medium ${activePage === 'home' ? 'bg-amber-500/10 text-amber-600 dark:text-amber-300' : ''}">Home</a>
      <a href="/hotels" class="block px-4 py-2.5 rounded-xl font-medium ${activePage === 'hotels' ? 'bg-amber-500/10 text-amber-600 dark:text-amber-300' : ''}">Hotels &amp; Suites</a>
      <a href="/#offers" class="block px-4 py-2.5 rounded-xl font-medium">Exclusive Offers</a>
      <a href="/blogs" class="block px-4 py-2.5 rounded-xl font-medium ${activePage === 'blogs' ? 'bg-amber-500/10 text-amber-600 dark:text-amber-300' : ''}">Technical Blogs</a>
      <div class="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">${authMobile}</div>
    </div>
  `;

  const btn = document.getElementById('mobile-menu-btn');
  const menu = document.getElementById('mobile-menu');
  if (btn && menu) {
    btn.addEventListener('click', () => {
      menu.classList.toggle('hidden');
    });
  }
}

function renderFooter() {
  const footer = document.getElementById('sw-footer');
  if (!footer) return;
  const year = new Date().getFullYear();

  footer.className = 'mt-24 border-t border-slate-200 dark:border-amber-500/15 bg-slate-100/80 dark:bg-[#04070f]';
  footer.innerHTML = `
    <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
      <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-10">
        <div class="space-y-4">
          <a href="/">${getSWLogoHTML(true)}</a>
          <p class="text-sm leading-relaxed text-slate-600 dark:text-slate-400">
            Architectural luxury hotels engineered for seamless modern stays across Mumbai, Goa, Shimla, and Jaipur.
          </p>
          <div class="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
            <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
              <span class="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span> Instant Confirmation
            </span>
          </div>
        </div>

        <div>
          <h3 class="font-semibold text-sm tracking-wider uppercase text-amber-700 dark:text-amber-300 mb-4">Explore</h3>
          <ul class="space-y-2.5 text-sm text-slate-600 dark:text-slate-400">
            <li><a href="/" class="hover:text-amber-600 dark:hover:text-amber-300 transition">Home</a></li>
            <li><a href="/hotels" class="hover:text-amber-600 dark:hover:text-amber-300 transition">Browse Hotels</a></li>
            <li><a href="/#offers" class="hover:text-amber-600 dark:hover:text-amber-300 transition">Discounts &amp; Offers</a></li>
            <li><a href="/blogs" class="hover:text-amber-600 dark:hover:text-amber-300 transition">Engineering Blogs</a></li>
          </ul>
        </div>

        <div>
          <h3 class="font-semibold text-sm tracking-wider uppercase text-amber-700 dark:text-amber-300 mb-4">Guests &amp; SEO</h3>
          <ul class="space-y-2.5 text-sm text-slate-600 dark:text-slate-400">
            <li><a href="/login" class="hover:text-amber-600 dark:hover:text-amber-300 transition">Sign In</a></li>
            <li><a href="/register" class="hover:text-amber-600 dark:hover:text-amber-300 transition">Create Account</a></li>
            <li><a href="/dashboard" class="hover:text-amber-600 dark:hover:text-amber-300 transition">My Bookings</a></li>
            <li><a href="/sitemap.xml" class="hover:text-amber-600 dark:hover:text-amber-300 transition">XML Sitemap</a></li>
          </ul>
        </div>

        <div>
          <h3 class="font-semibold text-sm tracking-wider uppercase text-amber-700 dark:text-amber-300 mb-4">Stay Updated</h3>
          <p class="text-sm text-slate-600 dark:text-slate-400 mb-3">Get exclusive promo codes and new tech articles.</p>
          <form id="footer-newsletter-form" class="flex gap-2">
            <input type="email" required placeholder="Your email" class="sw-input !py-2.5 !text-sm flex-1" aria-label="Email for newsletter">
            <button type="submit" class="btn-gold px-4 py-2.5 rounded-xl text-sm shrink-0">Join</button>
          </form>
        </div>
      </div>

      <div class="mt-12 pt-8 border-t border-slate-200 dark:border-slate-800/80 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
        <p>© ${year} SW Hotels. All rights reserved.</p>
        <p>Built with Node.js, SQLite &amp; Tailwind CSS · Default Dark Mode</p>
      </div>
    </div>
  `;

  const form = document.getElementById('footer-newsletter-form');
  if (form) {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const input = form.querySelector('input[type="email"]');
      try {
        const res = await SW.api('/api/subscribe', {
          method: 'POST',
          body: JSON.stringify({ email: input.value })
        });
        SW.toast(res.message || 'Subscribed successfully!', 'success');
        input.value = '';
      } catch (err) {
        SW.toast(err.message, 'error');
      }
    });
  }
}

window.renderNavbar = renderNavbar;
window.renderFooter = renderFooter;
window.getSWLogoHTML = getSWLogoHTML;
