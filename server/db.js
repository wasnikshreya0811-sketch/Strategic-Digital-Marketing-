const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const initSqlJs = require('sql.js');

const DB_FILE = path.resolve(process.env.DB_PATH || './data/sw_hotels.db');
let db = null;

function hashPassword(plainPassword) {
  return crypto.createHash('sha256').update(String(plainPassword)).digest('hex');
}

function slugify(text) {
  return String(text || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

function persist() {
  if (!db) return;
  const dir = path.dirname(DB_FILE);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const binary = db.export();
  const buffer = Buffer.from(binary);
  const tmpFile = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmpFile, buffer);
  fs.renameSync(tmpFile, DB_FILE);
}

function queryAll(sql, params = []) {
  const stmt = db.prepare(sql);
  try {
    stmt.bind(params);
    const rows = [];
    while (stmt.step()) {
      rows.push(stmt.getAsObject());
    }
    return rows;
  } finally {
    stmt.free();
  }
}

function queryOne(sql, params = []) {
  const rows = queryAll(sql, params);
  return rows.length > 0 ? rows[0] : null;
}

function run(sql, params = [], shouldPersist = true) {
  db.run(sql, params);
  const lastIdRow = queryOne('SELECT last_insert_rowid() AS id');
  const changesRow = queryOne('SELECT changes() AS changes');
  if (shouldPersist) {
    persist();
  }
  return {
    lastInsertRowid: lastIdRow ? Number(lastIdRow.id) : 0,
    changes: changesRow ? Number(changesRow.changes) : 0
  };
}

function createSchema() {
  db.run('PRAGMA foreign_keys = ON;');

  db.run(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      contact TEXT NOT NULL,
      address TEXT NOT NULL DEFAULT '',
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS hotels (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      city TEXT NOT NULL,
      country TEXT NOT NULL DEFAULT 'India',
      address TEXT NOT NULL,
      description TEXT NOT NULL,
      rating REAL NOT NULL DEFAULT 4.8,
      star_class INTEGER NOT NULL DEFAULT 5,
      image_url TEXT NOT NULL,
      amenities TEXT NOT NULL DEFAULT '[]',
      featured INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS rooms (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      hotel_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      room_type TEXT NOT NULL,
      price_per_night REAL NOT NULL,
      capacity INTEGER NOT NULL DEFAULT 2,
      total_rooms INTEGER NOT NULL DEFAULT 5,
      size_sqft INTEGER NOT NULL DEFAULT 420,
      description TEXT NOT NULL DEFAULT '',
      amenities TEXT NOT NULL DEFAULT '[]',
      image_url TEXT NOT NULL,
      available INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (hotel_id) REFERENCES hotels(id) ON DELETE CASCADE
    );
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS discounts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE COLLATE NOCASE,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      discount_type TEXT NOT NULL CHECK(discount_type IN ('percent', 'fixed')),
      value REAL NOT NULL,
      min_amount REAL NOT NULL DEFAULT 0,
      max_discount REAL NOT NULL DEFAULT 0,
      hotel_id INTEGER,
      valid_from TEXT NOT NULL,
      valid_until TEXT NOT NULL,
      usage_limit INTEGER NOT NULL DEFAULT 0,
      used_count INTEGER NOT NULL DEFAULT 0,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (hotel_id) REFERENCES hotels(id) ON DELETE SET NULL
    );
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS bookings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      booking_ref TEXT NOT NULL UNIQUE,
      user_id INTEGER,
      guest_name TEXT NOT NULL,
      guest_email TEXT NOT NULL,
      guest_contact TEXT NOT NULL,
      guest_address TEXT NOT NULL DEFAULT '',
      hotel_id INTEGER NOT NULL,
      room_id INTEGER NOT NULL,
      check_in TEXT NOT NULL,
      check_out TEXT NOT NULL,
      nights INTEGER NOT NULL,
      guests_count INTEGER NOT NULL DEFAULT 1,
      room_price REAL NOT NULL,
      subtotal REAL NOT NULL,
      discount_code TEXT,
      discount_amount REAL NOT NULL DEFAULT 0,
      total_amount REAL NOT NULL,
      status TEXT NOT NULL DEFAULT 'confirmed',
      payment_status TEXT NOT NULL DEFAULT 'paid',
      special_requests TEXT NOT NULL DEFAULT '',
      created_by TEXT NOT NULL DEFAULT 'user',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
      FOREIGN KEY (hotel_id) REFERENCES hotels(id) ON DELETE CASCADE,
      FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE CASCADE
    );
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS blogs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      category TEXT NOT NULL,
      excerpt TEXT NOT NULL,
      content_html TEXT NOT NULL,
      image_url TEXT NOT NULL,
      author_name TEXT NOT NULL,
      author_role TEXT NOT NULL DEFAULT 'SW Hotels Engineering',
      read_time TEXT NOT NULL DEFAULT '7 min read',
      meta_title TEXT NOT NULL,
      meta_description TEXT NOT NULL,
      meta_keywords TEXT NOT NULL,
      tags TEXT NOT NULL DEFAULT '[]',
      published INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS subscribers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  // Performance & SEO lookup indexes
  db.run('CREATE INDEX IF NOT EXISTS idx_hotels_city ON hotels(city);');
  db.run('CREATE INDEX IF NOT EXISTS idx_rooms_hotel ON rooms(hotel_id);');
  db.run('CREATE INDEX IF NOT EXISTS idx_bookings_user ON bookings(user_id);');
  db.run('CREATE INDEX IF NOT EXISTS idx_bookings_hotel ON bookings(hotel_id);');
  db.run('CREATE INDEX IF NOT EXISTS idx_blogs_slug ON blogs(slug);');
}

function seedData() {
  // Always ensure the required Admin account exists
  const adminEmail = 'shreya@gmail.com';
  const existingAdmin = queryOne('SELECT id FROM users WHERE email = ?', [adminEmail]);
  if (!existingAdmin) {
    run(
      `INSERT INTO users (name, email, contact, address, password_hash, role)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        'Shreya',
        adminEmail,
        '9876543210',
        'SW Hotels Corporate HQ, Marine Drive, Mumbai',
        hashPassword('shreya123'),
        'admin'
      ],
      false
    );
  }

  // Seed a sample guest user
  const guestEmail = 'aarav.mehta@example.com';
  let guestUser = queryOne('SELECT id FROM users WHERE email = ?', [guestEmail]);
  if (!guestUser) {
    const res = run(
      `INSERT INTO users (name, email, contact, address, password_hash, role)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        'Aarav Mehta',
        guestEmail,
        '9820456123',
        '14 Sea View Apartments, Bandra West, Mumbai',
        hashPassword('guest123'),
        'user'
      ],
      false
    );
    guestUser = { id: res.lastInsertRowid };
  }

  // Seed Hotels if empty
  const hotelCount = queryOne('SELECT COUNT(*) AS count FROM hotels').count;
  if (hotelCount === 0) {
    const hotels = [
      {
        name: 'SW Obsidian Grand Mumbai',
        slug: 'sw-obsidian-grand-mumbai',
        city: 'Mumbai',
        country: 'India',
        address: 'Plot 42, Worli Sea Face, Mumbai 400018',
        description:
          'An architectural glass-and-marble sanctuary overlooking the Arabian Sea. Featuring rooftop infinity dining, AI-enabled suite climate control, ultra-fast fiber workspaces, and a private twilight wellness spa designed for modern executives and luxury travelers.',
        rating: 4.9,
        star_class: 5,
        image_url: '/images/hotel-obsidian.svg',
        amenities: JSON.stringify(['Infinity Pool', 'Rooftop Dining', 'Spa & Sauna', 'High-Speed WiFi', 'Smart Rooms', 'Valet Parking', 'Executive Lounge', 'Fitness Studio']),
        featured: 1
      },
      {
        name: 'SW Azure Cliff Resort Goa',
        slug: 'sw-azure-cliff-resort-goa',
        city: 'Goa',
        country: 'India',
        address: 'Vagator Cliffside Promenade, North Goa 403509',
        description:
          'Perched above dramatic coastal cliffs in North Goa, SW Azure blends sunset horizon infinity pools with tranquil minimalist villas. Enjoy curated coastal gastronomy, private beach access, and seamless keyless mobile check-in.',
        rating: 4.8,
        star_class: 5,
        image_url: '/images/hotel-azure.svg',
        amenities: JSON.stringify(['Oceanfront Pool', 'Private Beach', 'Sunset Bar', 'Spa & Ayurveda', 'Free WiFi', 'Airport Shuttle', 'Breakfast Included']),
        featured: 1
      },
      {
        name: 'SW Summit Glass Lodge Shimla',
        slug: 'sw-summit-glass-lodge-shimla',
        city: 'Shimla',
        country: 'India',
        address: 'Mashobra Pine Ridge, Shimla 171007',
        description:
          'A contemporary cedar-and-glass alpine retreat surrounded by misty Himalayan pines. Experience heated mountain-view decks, fireplace suites, eco-optimized IoT heating, and curated stargazing evenings.',
        rating: 4.9,
        star_class: 5,
        image_url: '/images/hotel-summit.svg',
        amenities: JSON.stringify(['Mountain View', 'Heated Deck', 'Fireplace Lounge', 'Organic Bistro', 'Smart Heating', 'EV Charging', 'Free WiFi']),
        featured: 1
      },
      {
        name: 'SW Royal Meridian Jaipur',
        slug: 'sw-royal-meridian-jaipur',
        city: 'Jaipur',
        country: 'India',
        address: 'Amer Heritage Corridor, Jaipur 302002',
        description:
          'Where timeless Rajasthani architectural arches meet quiet dark-luxury modernity. Featuring reflecting courtyard pools, grand banquet suites, heritage courtyard dining, and bespoke concierge itineraries.',
        rating: 4.7,
        star_class: 5,
        image_url: '/images/hotel-royal.svg',
        amenities: JSON.stringify(['Courtyard Pool', 'Heritage Dining', 'Spa Retreat', 'Concierge', 'Free WiFi', 'Event Hall', 'Airport Transfer']),
        featured: 1
      }
    ];

    for (const h of hotels) {
      run(
        `INSERT INTO hotels (name, slug, city, country, address, description, rating, star_class, image_url, amenities, featured)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [h.name, h.slug, h.city, h.country, h.address, h.description, h.rating, h.star_class, h.image_url, h.amenities, h.featured],
        false
      );
    }
  }

  // Seed Rooms if empty
  const roomCount = queryOne('SELECT COUNT(*) AS count FROM rooms').count;
  if (roomCount === 0) {
    const obsidian = queryOne('SELECT id FROM hotels WHERE slug = ?', ['sw-obsidian-grand-mumbai']);
    const azure = queryOne('SELECT id FROM hotels WHERE slug = ?', ['sw-azure-cliff-resort-goa']);
    const summit = queryOne('SELECT id FROM hotels WHERE slug = ?', ['sw-summit-glass-lodge-shimla']);
    const royal = queryOne('SELECT id FROM hotels WHERE slug = ?', ['sw-royal-meridian-jaipur']);

    const rooms = [
      { hotel_id: obsidian.id, name: 'Obsidian Deluxe King', room_type: 'Deluxe', price: 8500, capacity: 2, total: 12, size: 420, desc: 'Refined city-facing sanctuary with smart lighting scenes, plush king bedding, rainfall shower, and ergonomic workspace.', amenities: ['King Bed', 'City View', 'Smart TV', 'WiFi 6', 'Mini Bar'], img: '/images/room-deluxe.svg' },
      { hotel_id: obsidian.id, name: 'Arabian Sea Executive Suite', room_type: 'Suite', price: 15900, capacity: 3, total: 6, size: 740, desc: 'Corner panoramic suite with separate living salon, espresso bar, soaking tub, and complimentary executive lounge access.', amenities: ['Sea View', 'Living Lounge', 'Lounge Access', 'Bathtub', 'Butler Service'], img: '/images/room-suite.svg' },
      { hotel_id: obsidian.id, name: 'Skyline Presidential Penthouse', room_type: 'Penthouse', price: 32500, capacity: 4, total: 2, size: 1450, desc: 'Double-height private residence crowning the tower with wraparound skyline terrace, dining lounge, and dedicated concierge.', amenities: ['Panoramic View', 'Private Terrace', 'Dining Room', 'Personal Concierge', 'Chauffeur'], img: '/images/room-penthouse.svg' },

      { hotel_id: azure.id, name: 'Coastal Horizon Room', room_type: 'Deluxe', price: 7900, capacity: 2, total: 10, size: 440, desc: 'Sunlit minimalist coastal suite opening onto a private breeze balcony with serene garden and partial ocean views.', amenities: ['Balcony', 'King Bed', 'Rain Shower', 'Breakfast', 'Free WiFi'], img: '/images/room-deluxe.svg' },
      { hotel_id: azure.id, name: 'Sunset Cliff Pool Suite', room_type: 'Suite', price: 18500, capacity: 3, total: 5, size: 820, desc: 'Uninterrupted Arabian Sea views from your private plunge terrace, crafted with natural stone and warm brass accents.', amenities: ['Plunge Pool', 'Ocean View', 'King Bed', 'Cabana Access', 'Room Service'], img: '/images/room-suite.svg' },

      { hotel_id: summit.id, name: 'Pine Valley Glass Room', room_type: 'Deluxe', price: 6800, capacity: 2, total: 8, size: 410, desc: 'Floor-to-ceiling thermal glass framing Himalayan pine ridges, equipped with adaptive IoT radiant floor heating.', amenities: ['Pine View', 'Heated Floor', 'Queen Bed', 'Tea Lounge', 'WiFi'], img: '/images/room-deluxe.svg' },
      { hotel_id: summit.id, name: 'Himalayan Fireplace Suite', room_type: 'Suite', price: 14200, capacity: 4, total: 4, size: 780, desc: 'Vaulted cedar suite centered around a minimalist hearth, panoramic balcony, and deeply restorative alpine bedding.', amenities: ['Fireplace', 'Mountain Deck', 'King Bed', 'Soaking Tub', 'Breakfast'], img: '/images/room-suite.svg' },

      { hotel_id: royal.id, name: 'Courtyard Heritage Deluxe', room_type: 'Deluxe', price: 7200, capacity: 2, total: 10, size: 450, desc: 'Graceful arched interiors overlooking our illuminated reflecting courtyard with curated artisan decor and modern comforts.', amenities: ['Courtyard View', 'King Bed', 'Smart Lighting', 'Free WiFi', 'Breakfast'], img: '/images/room-deluxe.svg' },
      { hotel_id: royal.id, name: 'Maharaja Modern Penthouse', room_type: 'Penthouse', price: 24500, capacity: 4, total: 2, size: 1280, desc: 'Expansive heritage-modern residence with private dining pavilion, butler pantry, and twilight rooftop terrace views.', amenities: ['Private Terrace', 'Dining Salon', 'Royal Tub', 'Butler Service', 'Airport Pickup'], img: '/images/room-penthouse.svg' }
    ];

    for (const r of rooms) {
      run(
        `INSERT INTO rooms (hotel_id, name, room_type, price_per_night, capacity, total_rooms, size_sqft, description, amenities, image_url, available)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
        [r.hotel_id, r.name, r.room_type, r.price, r.capacity, r.total, r.size, r.desc, JSON.stringify(r.amenities), r.img],
        false
      );
    }
  }

  // Seed Discounts if empty
  const discountCount = queryOne('SELECT COUNT(*) AS count FROM discounts').count;
  if (discountCount === 0) {
    const today = new Date();
    const validFrom = today.toISOString().slice(0, 10);
    const nextYear = new Date(today.getFullYear() + 1, today.getMonth(), today.getDate()).toISOString().slice(0, 10);

    const discounts = [
      {
        code: 'SWWELCOME20',
        title: 'Welcome Privilege — 20% Off',
        description: 'Enjoy 20% off your stay across any SW Hotels flagship property (up to ₹4,000 savings).',
        discount_type: 'percent',
        value: 20,
        min_amount: 5000,
        max_discount: 4000,
        hotel_id: null,
        valid_from: validFrom,
        valid_until: nextYear,
        usage_limit: 500
      },
      {
        code: 'WEEKEND15',
        title: 'Luxury Escape — 15% Off',
        description: 'Save 15% on curated weekend bookings of ₹10,000 or more with complimentary late checkout.',
        discount_type: 'percent',
        value: 15,
        min_amount: 10000,
        max_discount: 5000,
        hotel_id: null,
        valid_from: validFrom,
        valid_until: nextYear,
        usage_limit: 300
      },
      {
        code: 'LUXE2500',
        title: 'Flat ₹2,500 Suite Credit',
        description: 'Instant ₹2,500 credit on bookings above ₹15,000 for suites and penthouses.',
        discount_type: 'fixed',
        value: 2500,
        min_amount: 15000,
        max_discount: 2500,
        hotel_id: null,
        valid_from: validFrom,
        valid_until: nextYear,
        usage_limit: 200
      }
    ];

    for (const d of discounts) {
      run(
        `INSERT INTO discounts (code, title, description, discount_type, value, min_amount, max_discount, hotel_id, valid_from, valid_until, usage_limit, active)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
        [d.code, d.title, d.description, d.discount_type, d.value, d.min_amount, d.max_discount, d.hotel_id, d.valid_from, d.valid_until, d.usage_limit],
        false
      );
    }
  }

  // Seed sample bookings if empty
  const bookingCount = queryOne('SELECT COUNT(*) AS count FROM bookings').count;
  if (bookingCount === 0) {
    const obsidian = queryOne('SELECT id FROM hotels WHERE slug = ?', ['sw-obsidian-grand-mumbai']);
    const suite = queryOne('SELECT id, price_per_night FROM rooms WHERE hotel_id = ? AND room_type = ?', [obsidian.id, 'Suite']);
    const azure = queryOne('SELECT id FROM hotels WHERE slug = ?', ['sw-azure-cliff-resort-goa']);
    const cliffRoom = queryOne('SELECT id, price_per_night FROM rooms WHERE hotel_id = ? LIMIT 1', [azure.id]);

    if (obsidian && suite) {
      const subtotal = suite.price_per_night * 2;
      const disc = Math.round(subtotal * 0.2);
      const d1 = new Date();
      d1.setDate(d1.getDate() + 5);
      const d2 = new Date();
      d2.setDate(d2.getDate() + 7);
      run(
        `INSERT INTO bookings (booking_ref, user_id, guest_name, guest_email, guest_contact, guest_address, hotel_id, room_id, check_in, check_out, nights, guests_count, room_price, subtotal, discount_code, discount_amount, total_amount, status, payment_status, special_requests, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          'SW-104821',
          guestUser.id,
          'Aarav Mehta',
          guestEmail,
          '9820456123',
          '14 Sea View Apartments, Bandra West, Mumbai',
          obsidian.id,
          suite.id,
          d1.toISOString().slice(0, 10),
          d2.toISOString().slice(0, 10),
          2,
          2,
          suite.price_per_night,
          subtotal,
          'SWWELCOME20',
          Math.min(disc, 4000),
          subtotal - Math.min(disc, 4000),
          'confirmed',
          'paid',
          'High floor preferred with late check-in around 9 PM.',
          'user'
        ],
        false
      );
    }

    if (azure && cliffRoom) {
      const subtotal = cliffRoom.price_per_night * 3;
      const d1 = new Date();
      d1.setDate(d1.getDate() + 12);
      const d2 = new Date();
      d2.setDate(d2.getDate() + 15);
      run(
        `INSERT INTO bookings (booking_ref, user_id, guest_name, guest_email, guest_contact, guest_address, hotel_id, room_id, check_in, check_out, nights, guests_count, room_price, subtotal, discount_code, discount_amount, total_amount, status, payment_status, special_requests, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          'SW-104822',
          null,
          'Priya Nair',
          'priya.nair@example.com',
          '9911223344',
          'Indiranagar, Bengaluru',
          azure.id,
          cliffRoom.id,
          d1.toISOString().slice(0, 10),
          d2.toISOString().slice(0, 10),
          3,
          2,
          cliffRoom.price_per_night,
          subtotal,
          null,
          0,
          subtotal,
          'checked_in',
          'paid',
          'Airport shuttle requested for morning arrival.',
          'admin'
        ],
        false
      );
    }
  }

  // Seed 3 Rich Technical Blogs if empty
  const blogCount = queryOne('SELECT COUNT(*) AS count FROM blogs').count;
  if (blogCount === 0) {
    const blogs = [
      {
        title: 'Building a Low-Latency Hotel Booking Engine with Node.js, SQLite & Distributed Caching',
        slug: 'low-latency-hotel-booking-engine-nodejs-sqlite',
        category: 'Backend Architecture',
        excerpt:
          'How modern hospitality platforms achieve sub-50ms room searches, prevent double bookings with transactional SQLite queries, and deploy effortlessly on cloud platforms like Render.',
        image_url: '/images/blog-cloud-booking.svg',
        author_name: 'SW Engineering Team',
        author_role: 'Principal Systems Architect',
        read_time: '8 min read',
        meta_title: 'Building a Low-Latency Hotel Booking Engine with Node.js & SQLite | SW Hotels Tech Blog',
        meta_description:
          'Deep technical guide to building a fast, reliable hotel reservation engine using Node.js, Express, SQLite transactions, indexing, HMAC-SHA256 auth, and edge caching.',
        meta_keywords:
          'hotel booking engine architecture, Node.js SQLite booking system, prevent double booking SQL, Render deployment Node.js, low latency reservation API',
        tags: JSON.stringify(['Node.js', 'SQLite', 'System Design', 'Render', 'Performance']),
        content_html: `
          <p class="lead">Every millisecond of latency in a hotel booking flow directly impacts conversion. When travelers compare dates, room tiers, and promo codes across properties, a reservation API must return consistent availability in under 50ms while guaranteeing that two guests never reserve the same final suite.</p>

          <h2>1. Why Node.js + SQLite Excels for Boutique Hospitality Chains</h2>
          <p>Conventional wisdom often pushes teams toward heavyweight distributed databases before they have outgrown a single well-tuned node. With SQLite running in-process alongside Node.js, network round-trip overhead between application and database drops to <strong>zero microseconds</strong>. For a multi-property hotel platform handling thousands of searches and daily reservations, that translates directly into crisp UI responsiveness and dramatically simpler cloud hosting on platforms like Render.</p>
          <ul>
            <li><strong>Zero-network reads:</strong> Queries execute straight against memory-mapped pages inside the Node process.</li>
            <li><strong>Pure WASM portability:</strong> Using WebAssembly-backed SQLite (<code>sql.js</code>) removes brittle C++ native compilation failures across Windows, macOS, and Linux containers.</li>
            <li><strong>Atomic file persistence:</strong> Writing to a temporary file and atomically renaming prevents database corruption during unexpected restarts.</li>
          </ul>

          <h2>2. Preventing Double Bookings with Date-Overlap SQL Checks</h2>
          <p>The single most critical invariant in hospitality software is inventory integrity. When a booking request arrives for room <code>R</code> covering <code>[check_in, check_out)</code>, two stays overlap if and only if the existing check-in is before the requested check-out <em>and</em> the existing check-out is after the requested check-in:</p>
          <pre><code>SELECT COUNT(*) AS overlapping
FROM bookings
WHERE room_id = ?
  AND status != 'cancelled'
  AND check_in &lt; ?
  AND check_out &gt; ?;</code></pre>
          <p>If <code>overlapping &lt; room.total_rooms</code>, the reservation proceeds cleanly. Indexing <code>(room_id, status, check_in, check_out)</code> turns this validation into a sub-millisecond B-tree scan even across hundreds of thousands of bookings.</p>

          <h2>3. Layered Caching for Search &amp; SEO Content</h2>
          <p>Room inventory changes occasionally, whereas hotel descriptions, amenities, and technical blog content change rarely. Splitting traffic into two tiers keeps origin CPU virtually flat:</p>
          <div class="table-wrap">
            <table>
              <thead>
                <tr><th>Endpoint Type</th><th>TTL / Strategy</th><th>Expected Latency</th></tr>
              </thead>
              <tbody>
                <tr><td>Hotel catalog &amp; SEO pages</td><td>CDN / Stale-while-revalidate (5 min)</td><td>12–28 ms</td></tr>
                <tr><td>Blog articles &amp; sitemap.xml</td><td>Cache-Control public (1 hour)</td><td>8–18 ms</td></tr>
                <tr><td>Live room availability &amp; checkout</td><td>Always uncached, transactional</td><td>22–48 ms</td></tr>
              </tbody>
            </table>
          </div>

          <h2>4. Stateless HMAC-SHA256 Authentication &amp; Role Guards</h2>
          <p>Rather than storing session blobs on disk, issuing compact signed bearer tokens with Node's native <code>crypto.createHmac('sha256', secret)</code> and verifying signatures with <code>crypto.timingSafeEqual</code> protects admin endpoints against tampering and timing attacks with zero external dependency bloat.</p>

          <h2>5. Production Deployment Checklist for Render</h2>
          <p>To keep deployments repeatable and search-engine friendly, configure a <code>render.yaml</code> blueprint defining <code>startCommand: npm start</code>, a lightweight <code>/api/health</code> readiness probe, server-side <code>PORT</code> binding on <code>0.0.0.0</code>, and automatic <code>robots.txt</code> + dynamic <code>sitemap.xml</code> routes so Google and Bing discover new hotels and blog posts immediately.</p>
        `
      },
      {
        title: 'AI-Powered Personalization in Modern Hospitality: Dynamic Pricing & Smart Concierge Systems',
        slug: 'ai-personalization-dynamic-pricing-smart-hospitality',
        category: 'AI & Data Engineering',
        excerpt:
          'Explore how machine learning pipelines optimize hotel room pricing in real time, tailor suite recommendations ethically, and power sub-second AI guest concierge experiences.',
        image_url: '/images/blog-ai-hospitality.svg',
        author_name: 'SW Data Science Lab',
        author_role: 'Head of Applied AI',
        read_time: '7 min read',
        meta_title: 'AI Personalization & Dynamic Hotel Pricing Architecture | SW Hotels Blog',
        meta_description:
          'Learn how luxury hotels leverage machine learning for dynamic pricing, RevPAR forecasting, and AI-driven concierge personalization while protecting guest privacy.',
        meta_keywords:
          'AI in hospitality, hotel dynamic pricing algorithm, smart concierge NLP, RevPAR optimization ML, hospitality data architecture',
        tags: JSON.stringify(['AI / ML', 'Dynamic Pricing', 'Personalization', 'Hospitality Tech']),
        content_html: `
          <p class="lead">Luxury hospitality has always been defined by anticipation—knowing a guest prefers a quiet high floor, late arrival check-in, or an extra espresso pod before they ask. Today, lightweight machine learning pipelines allow modern hotel groups to deliver that intuition reliably across every digital touchpoint.</p>

          <h2>1. The Three Signals Behind Dynamic Room Pricing</h2>
          <p>Static seasonal rate tables leave both occupancy and revenue on the table. Modern revenue management systems evaluate pricing continuously using three primary feature groups:</p>
          <ul>
            <li><strong>Internal pacing curves:</strong> Current occupancy percentage vs. historical 30/60/90-day booking lead times for each room class.</li>
            <li><strong>Local demand elasticity:</strong> Nearby conferences, holidays, flight arrival trends, and coastal/mountain weather forecasts.</li>
            <li><strong>Price sensitivity tiers:</strong> Separating early-bird leisure planners from last-minute corporate travelers.</li>
          </ul>
          <pre><code>// Simplified yield-management adjustment formula
function computeSuggestedRate(baseRate, occupancyRatio, leadDays) {
  const demandMultiplier = 0.85 + Math.pow(occupancyRatio, 1.8) * 0.65;
  const urgencyBoost = leadDays &lt;= 3 &amp;&amp; occupancyRatio &gt; 0.65 ? 1.12 : 1.0;
  const bounded = Math.min(Math.max(demandMultiplier * urgencyBoost, 0.8), 1.65);
  return Math.round((baseRate * bounded) / 100) * 100;
}</code></pre>

          <h2>2. Targeted Discount Codes Without Margin Erosion</h2>
          <p>Blanket sitewide discounts often cannibalize guests who were already willing to pay full rate. Pairing promo rules—such as <em>minimum booking amount</em>, <em>percentage caps</em>, and <em>room-category scoping</em>—with AI segmentation ensures offers like <code>WEEKEND15</code> or <code>LUXE2500</code> unlock incremental bookings rather than discounting peak demand.</p>

          <h2>3. Hybrid AI Concierge Architecture</h2>
          <p>Successful digital concierges combine deterministic hotel APIs with natural-language understanding. Rather than letting a language model hallucinate checkout policies or room prices, tool-calling routes structured queries directly to authoritative SQL tables:</p>
          <ol>
            <li><strong>Intent Router:</strong> Classifies requests into booking lookup, amenity FAQ, local itinerary, or human escalation.</li>
            <li><strong>Grounded Retrieval:</strong> Fetches live room rates, spa hours, and active coupon eligibility from the database.</li>
            <li><strong>Human Handoff:</strong> Passes VIP or nuanced requests straight to front-desk staff with structured context.</li>
          </ol>

          <h2>4. Privacy-First Guest Profiles</h2>
          <p>Trust is non-negotiable in luxury travel. Encrypting sensitive credentials with strong cryptographic digests, minimizing retained PII, and clearly surfacing preference toggles ensures personalization always feels respectful rather than intrusive.</p>
        `
      },
      {
        title: 'Smart Room IoT Architecture: Cutting Hotel Energy Waste with MQTT, Edge Gateways & Digital Twins',
        slug: 'smart-room-iot-architecture-mqtt-energy-efficiency',
        category: 'IoT & Cloud Infrastructure',
        excerpt:
          'A practical engineering blueprint for connecting hotel HVAC, ambient lighting, and occupancy sensors via MQTT and local edge gateways to cut energy usage by up to 31%.',
        image_url: '/images/blog-smart-iot.svg',
        author_name: 'SW Infrastructure Team',
        author_role: 'Cloud & IoT Engineer',
        read_time: '6 min read',
        meta_title: 'Smart Hotel Room IoT Architecture with MQTT & Edge Gateways | SW Hotels',
        meta_description:
          'Discover how modern hotels build resilient smart room IoT networks using MQTT brokers, local edge failover, zero-trust TLS security, and digital twin telemetry.',
        meta_keywords:
          'smart hotel IoT architecture, MQTT hospitality energy savings, edge gateway smart room, sustainable hotel technology, IoT security TLS',
        tags: JSON.stringify(['IoT', 'MQTT', 'Edge Computing', 'Sustainability', 'Security']),
        content_html: `
          <p class="lead">Unoccupied guest rooms frequently account for over 40% of a hotel's avoidable HVAC and lighting expenditure. Modern smart-room platforms solve this without compromising comfort—by turning every suite into a quiet, edge-autonomous system that responds the instant a guest checks in.</p>

          <h2>1. Why Local Edge Gateways Matter More Than the Cloud</h2>
          <p>A bedroom light switch must never fail because an upstream ISP dropped a packet. Best-in-class hotel IoT architectures place a compact edge gateway on each floor running a local MQTT broker (such as Mosquitto or EMQX). Cloud synchronization is asynchronous and strictly non-blocking:</p>
          <ul>
            <li><strong>Sub-30ms actuation:</strong> Lighting scenes, drapes, and thermostat presets react locally over Zigbee/Thread.</li>
            <li><strong>Offline resilience:</strong> Rooms remain fully operational even during total internet outages.</li>
            <li><strong>Bandwidth efficiency:</strong> Aggregated telemetry deltas are compressed before reaching the central cloud dashboard.</li>
          </ul>

          <h2>2. Clean MQTT Topic Taxonomy</h2>
          <p>Well-structured hierarchical topics make property-wide observability and access control effortless:</p>
          <pre><code>sw-hotels/{propertyId}/floor/{floorNo}/room/{roomNo}/telemetry/climate
sw-hotels/{propertyId}/floor/{floorNo}/room/{roomNo}/telemetry/occupancy
sw-hotels/{propertyId}/floor/{floorNo}/room/{roomNo}/command/scene
sw-hotels/{propertyId}/floor/{floorNo}/room/{roomNo}/status/battery</code></pre>
          <p>Using QoS 1 for commands and retained messages for current scene state guarantees mobile apps and front-desk tablets always display accurate room status on reconnect.</p>

          <h2>3. Pre-Cooling Triggered by Reservation State</h2>
          <p>When a guest transitions a booking from <code>confirmed</code> to <code>checked_in</code> via the SW Hotels admin panel or digital kiosk, an event hooks into the room's digital twin to ramp ambient temperature smoothly from eco-standby (26°C) to preferred comfort (22°C) and activate warm welcome cove lighting—saving energy for the previous 18 hours while maximizing arrival delight.</p>

          <h2>4. Zero-Trust Device Security Checklist</h2>
          <p>Every room sensor and gateway should operate on an isolated VLAN with mutual TLS (mTLS) client certificates, strict ACLs per topic prefix, automated signed OTA firmware updates, and zero outbound public internet exposure.</p>

          <p><strong>Measured impact:</strong> Across pilot smart-suite deployments, occupancy-coupled HVAC setbacks combined with daylight-harvesting lighting deliver an average <strong>24%–31% reduction in per-room kilowatt-hour consumption</strong> without a single guest comfort complaint.</p>
        `
      }
    ];

    for (const b of blogs) {
      run(
        `INSERT INTO blogs (title, slug, category, excerpt, content_html, image_url, author_name, author_role, read_time, meta_title, meta_description, meta_keywords, tags, published)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
        [
          b.title,
          b.slug,
          b.category,
          b.excerpt,
          b.content_html,
          b.image_url,
          b.author_name,
          b.author_role,
          b.read_time,
          b.meta_title,
          b.meta_description,
          b.meta_keywords,
          b.tags
        ],
        false
      );
    }
  }

  persist();
}

async function initDB() {
  if (db) return db;
  const SQL = await initSqlJs();
  const dir = path.dirname(DB_FILE);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  if (fs.existsSync(DB_FILE)) {
    const fileBuffer = fs.readFileSync(DB_FILE);
    db = new SQL.Database(fileBuffer);
  } else {
    db = new SQL.Database();
  }
  createSchema();
  seedData();
  return db;
}

module.exports = {
  initDB,
  queryAll,
  queryOne,
  run,
  persist,
  hashPassword,
  slugify,
  DB_FILE
};
