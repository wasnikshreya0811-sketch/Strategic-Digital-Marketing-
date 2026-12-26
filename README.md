# SW Hotels — Full-Stack Luxury Hotel Booking Platform

A modern, mobile-friendly, **dark-first** hotel booking web application built with **HTML, Tailwind CSS, JavaScript, Node.js, Express, and SQLite (`sql.js`)** — ready for one-click deployment on **Render**.

## Key Features
- **Brand Identity & Logo**: Custom **SW Hotels** SVG emblem, wordmark, and favicon (`public/images/logo.svg`, `public/images/favicon.svg`) plus cohesive bespoke SVG visuals for hotels, suites, and technical blog posts.
- **Dark Theme by Default**: Instant light/dark mode toggle persisted in `localStorage`.
- **Smooth UI/UX & Animations**: Glassmorphic cards, scroll reveal transitions, hover elevation, responsive mobile navigation drawer, skeleton loaders, and toast notifications.
- **Users & Security**:
  - Guest registration with `name`, `email`, `contact` (**strictly 10 digits**), `address`, and `password` (**SHA-256 hashed**).
  - Signed HMAC-SHA256 bearer tokens for session authentication.
- **Admin Control Center** (`/admin`):
  - **Add / Edit / Delete Hotels**
  - **Add / Edit / Delete Rooms & Prices**
  - **Add / Edit / Delete Discounts & Promo Codes**
  - **View Bookings, Update Status & Manually Add Bookings**
  - Bonus: **Publish / Delete Technical Blogs** & view registered users.
- **Technical Blogs & SEO**:
  - Dedicated `/blogs` hub and `/blog/:slug` article pages with 3 in-depth technical articles and bespoke cover illustrations.
  - Unique `<title>`, `<meta name="description">`, `<meta name="keywords">`, Open Graph tags, Twitter Cards, canonical URLs, JSON-LD structured data (`Hotel`, `BlogPosting`), server-side meta injection, `/robots.txt`, and dynamic `/sitemap.xml`.

## Default Credentials
| Role | Email | Password |
| :--- | :--- | :--- |
| **Admin** | `shreya@gmail.com` | `shreya123` |
| **Sample Guest** | `aarav.mehta@example.com` | `guest123` |

## Active Promo Codes (Seeded)
- `SWWELCOME20` — 20% off (min ₹5,000, max ₹4,000 off)
- `WEEKEND15` — 15% off (min ₹10,000, max ₹5,000 off)
- `LUXE2500` — Flat ₹2,500 off (min ₹15,000)

## Local Setup
Requires **Node.js 18+**:
```bash
npm install
npm start
```
Open `http://localhost:3000`.

## Deploy on Render
This repository includes a ready-to-use `render.yaml` Blueprint:
1. Push this project to GitHub.
2. In **Render Dashboard**, click **New → Web Service** (or **New → Blueprint**).
3. Connect the repository:
   - **Build Command**: `npm install`
   - **Start Command**: `npm start`
   - **Health Check Path**: `/api/health`
4. Optional environment variables:
   - `SITE_URL`: Your final Render/custom domain URL (e.g. `https://sw-hotels.onrender.com`) so `sitemap.xml` and `robots.txt` emit exact canonical URLs.
   - `DB_PATH`: Defaults to `./data/sw_hotels.db` (attach a Render Persistent Disk at `/data` if you want database edits to persist across redeploys).

## Post-Launch SEO Checklist (Google & Bing)
> Technical SEO foundations are already built in, though search ranking speed depends on indexing, domain authority, content freshness, and backlinks.
1. Verify your deployed domain in **Google Search Console** and **Bing Webmaster Tools**.
2. Submit `https://<your-domain>/sitemap.xml` in both consoles.
3. Request indexing for `/`, `/hotels`, and each `/blog/...` article URL.
4. Keep publishing helpful technical/hospitality articles from `/admin` — new posts automatically join `/sitemap.xml`.
