/* SW Hotels - Dark-First Theme Switcher & Scroll Reveal Animations */

const SW_THEME_KEY = 'sw_hotels_theme';

function applyTheme(theme) {
  const html = document.documentElement;
  if (theme === 'light') {
    html.classList.remove('dark');
  } else {
    html.classList.add('dark');
  }
  localStorage.setItem(SW_THEME_KEY, theme);
  document.querySelectorAll('[data-theme-label]').forEach((el) => {
    el.textContent = theme === 'dark' ? 'Dark' : 'Light';
  });
}

function initTheme() {
  const saved = localStorage.getItem(SW_THEME_KEY) || 'dark';
  applyTheme(saved);
}

function toggleTheme() {
  const isDark = document.documentElement.classList.contains('dark');
  applyTheme(isDark ? 'light' : 'dark');
}

function initScrollReveals() {
  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.12, rootMargin: '0px 0px -40px 0px' }
  );

  document.querySelectorAll('.reveal').forEach((el) => observer.observe(el));
}

window.toggleTheme = toggleTheme;
window.initScrollReveals = initScrollReveals;
initTheme();
document.addEventListener('DOMContentLoaded', () => {
  applyTheme(localStorage.getItem(SW_THEME_KEY) || 'dark');
  initScrollReveals();
});
