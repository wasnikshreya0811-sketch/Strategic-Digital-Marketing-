/* SW Hotels - Technical Blogs Hub & SEO Article Reader */

document.addEventListener('DOMContentLoaded', () => {
  renderNavbar('blogs');
  renderFooter();

  if (document.getElementById('blog-article-root')) {
    loadBlogArticle();
  } else {
    initBlogsHub();
  }
});

async function initBlogsHub() {
  let activeCategory = 'all';
  const grid = document.getElementById('blogs-grid');
  const catWrap = document.getElementById('blog-categories');
  const searchInput = document.getElementById('blog-search');

  const fetchBlogs = async () => {
    const q = new URLSearchParams();
    if (activeCategory !== 'all') q.set('category', activeCategory);
    if (searchInput.value.trim()) q.set('search', searchInput.value.trim());

    try {
      const { blogs, categories } = await SW.api(`/api/blogs?${q.toString()}`);

      if (catWrap.children.length === 1 && Array.isArray(categories)) {
        categories.forEach((c) => {
          const btn = document.createElement('button');
          btn.dataset.cat = c;
          btn.className = 'cat-pill px-4 py-2 rounded-full text-xs font-semibold bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-amber-500/20 transition';
          btn.textContent = c;
          catWrap.appendChild(btn);
        });
        catWrap.querySelectorAll('.cat-pill').forEach((btn) => {
          btn.addEventListener('click', () => {
            activeCategory = btn.dataset.cat;
            catWrap.querySelectorAll('.cat-pill').forEach((b) => {
              const active = b.dataset.cat === activeCategory;
              b.className = active
                ? 'cat-pill px-4 py-2 rounded-full text-xs font-semibold bg-amber-500 text-slate-950 transition'
                : 'cat-pill px-4 py-2 rounded-full text-xs font-semibold bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-amber-500/20 transition';
            });
            fetchBlogs();
          });
        });
      }

      if (!blogs.length) {
        grid.innerHTML = `<div class="col-span-full glass-card rounded-3xl p-12 text-center text-slate-500">No articles matched your search.</div>`;
        return;
      }

      grid.innerHTML = blogs
        .map(
          (b) => `
        <article class="group glass-card rounded-3xl overflow-hidden luxury-hover flex flex-col">
          <a href="/blog/${encodeURIComponent(b.slug)}" class="block aspect-[16/9] overflow-hidden bg-slate-900">
            <img src="${SW.escapeHtml(b.image_url)}" alt="${SW.escapeHtml(b.title)}" class="w-full h-full object-cover zoom-img" loading="lazy">
          </a>
          <div class="p-6 flex-1 flex flex-col justify-between gap-5">
            <div>
              <div class="flex items-center justify-between gap-2 text-xs mb-3">
                <span class="px-2.5 py-1 rounded-full font-semibold bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/25">${SW.escapeHtml(b.category)}</span>
                <span class="text-slate-500 dark:text-slate-400">${SW.escapeHtml(b.read_time)}</span>
              </div>
              <a href="/blog/${encodeURIComponent(b.slug)}">
                <h2 class="font-serif-luxury text-xl font-bold leading-snug group-hover:text-amber-600 dark:group-hover:text-amber-300 transition-colors">${SW.escapeHtml(b.title)}</h2>
              </a>
              <p class="text-sm text-slate-600 dark:text-slate-400 mt-3 line-clamp-3 leading-relaxed">${SW.escapeHtml(b.excerpt)}</p>
              <div class="flex flex-wrap gap-1.5 mt-4">
                ${(b.tags || []).slice(0, 3).map((t) => `<span class="px-2 py-0.5 rounded-md text-[11px] bg-slate-200/70 dark:bg-slate-800 text-slate-600 dark:text-slate-300">#${SW.escapeHtml(t)}</span>`).join('')}
              </div>
            </div>
            <div class="pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <span class="text-xs text-slate-500">${SW.formatDate(b.created_at)}</span>
              <a href="/blog/${encodeURIComponent(b.slug)}" class="text-xs font-bold text-amber-600 dark:text-amber-300 hover:underline inline-flex items-center gap-1">
                Read full post
                <svg class="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.4"><path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7"/></svg>
              </a>
            </div>
          </div>
        </article>
      `
        )
        .join('');
    } catch (err) {
      grid.innerHTML = `<p class="col-span-full text-center text-rose-500">${SW.escapeHtml(err.message)}</p>`;
    }
  };

  await fetchBlogs();
  let t;
  searchInput.addEventListener('input', () => {
    clearTimeout(t);
    t = setTimeout(fetchBlogs, 250);
  });
}

async function loadBlogArticle() {
  const root = document.getElementById('blog-article-root');
  const params = new URLSearchParams(window.location.search);
  const parts = window.location.pathname.split('/').filter(Boolean);
  const slug = params.get('slug') || (parts[0] === 'blog' && parts[1] ? decodeURIComponent(parts[1]) : '');

  if (!slug) {
    root.innerHTML = `<div class="glass-card rounded-3xl p-12 text-center"><h1 class="font-serif-luxury text-2xl font-bold mb-4">Article not found</h1><a href="/blogs" class="btn-gold px-6 py-2.5 rounded-full text-sm">All Blogs</a></div>`;
    return;
  }

  try {
    const { blog, related } = await SW.api(`/api/blogs/${encodeURIComponent(slug)}`);
    document.title = blog.meta_title || `${blog.title} | SW Hotels`;

    root.innerHTML = `
      <div class="mb-6 text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2">
        <a href="/" class="hover:text-amber-500">Home</a> /
        <a href="/blogs" class="hover:text-amber-500">Blogs</a> /
        <span class="truncate text-slate-800 dark:text-slate-200">${SW.escapeHtml(blog.category)}</span>
      </div>

      <article class="animate-fade-up">
        <div class="flex flex-wrap items-center gap-3 mb-4">
          <span class="px-3 py-1 rounded-full text-xs font-bold bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/25">${SW.escapeHtml(blog.category)}</span>
          <span class="text-xs text-slate-500 dark:text-slate-400">${SW.escapeHtml(blog.read_time)}</span>
          <span class="text-xs text-slate-500 dark:text-slate-400">· Published ${SW.formatDate(blog.created_at)}</span>
        </div>

        <h1 class="font-serif-luxury text-3xl sm:text-5xl font-bold leading-tight">${SW.escapeHtml(blog.title)}</h1>

        <div class="flex flex-wrap items-center justify-between gap-4 mt-6 pb-6 border-b border-slate-200 dark:border-slate-800">
          <div class="flex items-center gap-3">
            <div class="w-10 h-10 rounded-full bg-amber-500/20 border border-amber-500/40 text-amber-600 dark:text-amber-300 flex items-center justify-center font-bold text-sm">SW</div>
            <div>
              <p class="text-sm font-bold">${SW.escapeHtml(blog.author_name)}</p>
              <p class="text-xs text-slate-500 dark:text-slate-400">${SW.escapeHtml(blog.author_role)}</p>
            </div>
          </div>
          <button type="button" onclick="navigator.clipboard?.writeText(location.href); SW.toast('Article link copied!', 'success');" class="px-4 py-2 rounded-full text-xs font-semibold border border-slate-300 dark:border-slate-700 hover:border-amber-500 transition">
            Copy Share Link
          </button>
        </div>

        <figure class="my-8 rounded-3xl overflow-hidden border border-slate-200 dark:border-amber-500/20 shadow-2xl bg-slate-900">
          <img src="${SW.escapeHtml(blog.image_url)}" alt="${SW.escapeHtml(blog.title)}" class="w-full h-auto object-cover">
        </figure>

        <div class="glass-card rounded-3xl p-6 sm:p-10 blog-prose">
          ${blog.content_html}
        </div>

        <div class="flex flex-wrap gap-2 mt-8">
          ${(blog.tags || []).map((t) => `<span class="px-3 py-1 rounded-full text-xs font-medium bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-300">#${SW.escapeHtml(t)}</span>`).join('')}
        </div>
      </article>

      <!-- CTA Box -->
      <div class="mt-14 rounded-3xl p-8 glass-card border border-amber-500/30 flex flex-col sm:flex-row items-center justify-between gap-6">
        <div>
          <h3 class="font-serif-luxury text-2xl font-bold">Experience SW Hotels In Person</h3>
          <p class="text-sm text-slate-600 dark:text-slate-400 mt-1">Use code <code class="px-2 py-0.5 rounded bg-amber-500/15 text-amber-600 dark:text-amber-300 font-bold">SWWELCOME20</code> for 20% off your stay.</p>
        </div>
        <a href="/hotels" class="btn-gold px-6 py-3 rounded-full text-sm shrink-0">Explore Suites</a>
      </div>

      ${
        related && related.length
          ? `<section class="mt-16">
            <h2 class="font-serif-luxury text-2xl font-bold mb-6">More Technical Articles</h2>
            <div class="grid grid-cols-1 md:grid-cols-2 gap-6">
              ${related
                .map(
                  (r) => `
                <a href="/blog/${encodeURIComponent(r.slug)}" class="glass-card rounded-2xl overflow-hidden luxury-hover flex flex-col">
                  <div class="aspect-[16/9] bg-slate-900 overflow-hidden"><img src="${SW.escapeHtml(r.image_url)}" alt="${SW.escapeHtml(r.title)}" class="w-full h-full object-cover zoom-img"></div>
                  <div class="p-5">
                    <span class="text-xs font-semibold text-amber-600 dark:text-amber-300">${SW.escapeHtml(r.category)}</span>
                    <h3 class="font-bold text-base mt-1 leading-snug">${SW.escapeHtml(r.title)}</h3>
                  </div>
                </a>`
                )
                .join('')}
            </div>
          </section>`
          : ''
      }
    `;
  } catch (err) {
    root.innerHTML = `<div class="glass-card rounded-3xl p-12 text-center"><h1 class="font-serif-luxury text-2xl font-bold text-rose-500 mb-3">${SW.escapeHtml(err.message)}</h1><a href="/blogs" class="btn-gold px-6 py-2.5 rounded-full text-sm">Back to Blogs</a></div>`;
  }
}
