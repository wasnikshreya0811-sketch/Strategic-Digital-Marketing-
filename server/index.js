const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { initDB, queryAll, queryOne, run, hashPassword, slugify } = require('./db');
const { signToken, requireAuth, optionalAuth, requireAdmin } = require('./middleware/auth');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path.resolve(__dirname, '../public');

// Security & parsing middleware
app.disable('x-powered-by');
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true }));

function getSiteUrl(req) {
  if (process.env.SITE_URL && process.env.SITE_URL.trim()) {
    return process.env.SITE_URL.trim().replace(/\/+$/, '');
  }
  const proto = req.headers['x-forwarded-proto'] || req.protocol || 'http';
  const host = req.headers['x-forwarded-host'] || req.get('host') || `localhost:${PORT}`;
  return `${proto}://${host}`;
}

function escapeHtmlAttr(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function safeJsonParse(value, fallback = []) {
  if (Array.isArray(value)) return value;
  try {
    const parsed = JSON.parse(value || '[]');
    return Array.isArray(parsed) ? parsed : fallback;
  } catch (err) {
    return fallback;
  }
}

function normalizeAmenities(input) {
  if (Array.isArray(input)) {
    return input.map((item) => String(item).trim()).filter(Boolean);
  }
  if (typeof input === 'string') {
    const trimmed = input.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[')) {
      return safeJsonParse(trimmed, []);
    }
    return trimmed.split(',').map((item) => item.trim()).filter(Boolean);
  }
  return [];
}

function normalizeContact(contact) {
  return String(contact || '').replace(/\D/g, '');
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || '').trim());
}

function daysBetween(checkIn, checkOut) {
  const start = new Date(`${checkIn}T00:00:00Z`);
  const end = new Date(`${checkOut}T00:00:00Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return 0;
  const diff = Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
  return diff;
}

function formatHotel(row) {
  if (!row) return null;
  const rooms = queryAll('SELECT * FROM rooms WHERE hotel_id = ? ORDER BY price_per_night ASC', [row.id]).map(formatRoom);
  const minPrice = rooms.length > 0 ? Math.min(...rooms.map((r) => Number(r.price_per_night))) : null;
  return {
    ...row,
    rating: Number(row.rating),
    star_class: Number(row.star_class),
    featured: Boolean(row.featured),
    amenities: safeJsonParse(row.amenities, []),
    rooms_count: rooms.length,
    min_price: minPrice,
    rooms
  };
}

function formatRoom(row) {
  if (!row) return null;
  return {
    ...row,
    price_per_night: Number(row.price_per_night),
    capacity: Number(row.capacity),
    total_rooms: Number(row.total_rooms),
    size_sqft: Number(row.size_sqft),
    available: Boolean(row.available),
    amenities: safeJsonParse(row.amenities, [])
  };
}

function formatBlog(row, includeContent = true) {
  if (!row) return null;
  const base = {
    id: row.id,
    title: row.title,
    slug: row.slug,
    category: row.category,
    excerpt: row.excerpt,
    image_url: row.image_url,
    author_name: row.author_name,
    author_role: row.author_role,
    read_time: row.read_time,
    meta_title: row.meta_title,
    meta_description: row.meta_description,
    meta_keywords: row.meta_keywords,
    tags: safeJsonParse(row.tags, []),
    published: Boolean(row.published),
    created_at: row.created_at
  };
  if (includeContent) {
    base.content_html = row.content_html;
  }
  return base;
}

function evaluateDiscount(code, subtotal, hotelId) {
  const cleanCode = String(code || '').trim().toUpperCase();
  if (!cleanCode) return { valid: false, error: 'Please enter a discount code.' };
  const discount = queryOne('SELECT * FROM discounts WHERE UPPER(code) = ?', [cleanCode]);
  if (!discount) return { valid: false, error: 'Invalid discount code.' };
  if (!discount.active) return { valid: false, error: 'This discount code is currently inactive.' };

  const today = new Date().toISOString().slice(0, 10);
  if (discount.valid_from && today < discount.valid_from) {
    return { valid: false, error: `This code becomes active on ${discount.valid_from}.` };
  }
  if (discount.valid_until && today > discount.valid_until) {
    return { valid: false, error: 'This discount code has expired.' };
  }
  if (Number(discount.usage_limit) > 0 && Number(discount.used_count) >= Number(discount.usage_limit)) {
    return { valid: false, error: 'This discount code has reached its usage limit.' };
  }
  if (discount.hotel_id && hotelId && Number(discount.hotel_id) !== Number(hotelId)) {
    return { valid: false, error: 'This discount code is valid only for a specific SW Hotels property.' };
  }
  if (subtotal < Number(discount.min_amount)) {
    return {
      valid: false,
      error: `Minimum booking amount of ₹${Number(discount.min_amount).toLocaleString('en-IN')} required for ${discount.code}.`
    };
  }

  let amount = 0;
  if (discount.discount_type === 'percent') {
    amount = Math.round((subtotal * Number(discount.value)) / 100);
    if (Number(discount.max_discount) > 0) {
      amount = Math.min(amount, Number(discount.max_discount));
    }
  } else {
    amount = Math.round(Number(discount.value));
  }
  amount = Math.min(amount, subtotal);

  return {
    valid: true,
    discount: {
      id: discount.id,
      code: discount.code,
      title: discount.title,
      discount_type: discount.discount_type,
      value: Number(discount.value),
      max_discount: Number(discount.max_discount),
      min_amount: Number(discount.min_amount)
    },
    discount_amount: amount,
    final_amount: Math.max(0, subtotal - amount)
  };
}

function generateBookingRef() {
  const num = crypto.randomInt(100000, 999999);
  return `SW-${num}`;
}

function safeUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    contact: row.contact,
    address: row.address,
    role: row.role,
    created_at: row.created_at
  };
}

// ======================= HEALTH CHECK =======================
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'SW Hotels API',
    timestamp: new Date().toISOString()
  });
});

// ======================= AUTH ROUTES =======================
app.post('/api/auth/register', (req, res) => {
  const name = String(req.body.name || '').trim();
  const email = String(req.body.email || '').trim().toLowerCase();
  const contact = normalizeContact(req.body.contact);
  const address = String(req.body.address || '').trim();
  const password = String(req.body.password || '');

  if (name.length < 2) {
    return res.status(400).json({ error: 'Please enter your full name (at least 2 characters).' });
  }
  if (!isValidEmail(email)) {
    return res.status(400).json({ error: 'Please enter a valid email address.' });
  }
  if (!/^\d{10}$/.test(contact)) {
    return res.status(400).json({ error: 'Contact number must be exactly 10 digits.' });
  }
  if (address.length < 4) {
    return res.status(400).json({ error: 'Please provide your address.' });
  }
  if (password.length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters long.' });
  }

  const existing = queryOne('SELECT id FROM users WHERE email = ?', [email]);
  if (existing) {
    return res.status(409).json({ error: 'An account with this email already exists.' });
  }

  const passwordHash = hashPassword(password);
  const result = run(
    `INSERT INTO users (name, email, contact, address, password_hash, role)
     VALUES (?, ?, ?, ?, ?, 'user')`,
    [name, email, contact, address, passwordHash]
  );

  const user = queryOne('SELECT * FROM users WHERE id = ?', [result.lastInsertRowid]);
  const token = signToken({ id: user.id, email: user.email, role: user.role, name: user.name });
  res.status(201).json({
    message: 'Account created successfully.',
    token,
    user: safeUser(user)
  });
});

app.post('/api/auth/login', (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');

  if (!isValidEmail(email) || !password) {
    return res.status(400).json({ error: 'Please enter both email and password.' });
  }

  const user = queryOne('SELECT * FROM users WHERE email = ?', [email]);
  if (!user) {
    return res.status(401).json({ error: 'Invalid email or password.' });
  }

  const passwordHash = hashPassword(password);
  const hashBuf = Buffer.from(passwordHash);
  const storedBuf = Buffer.from(user.password_hash);
  if (hashBuf.length !== storedBuf.length || !crypto.timingSafeEqual(hashBuf, storedBuf)) {
    return res.status(401).json({ error: 'Invalid email or password.' });
  }

  const token = signToken({ id: user.id, email: user.email, role: user.role, name: user.name });
  res.json({
    message: 'Signed in successfully.',
    token,
    user: safeUser(user)
  });
});

app.get('/api/auth/me', requireAuth, (req, res) => {
  const user = queryOne('SELECT * FROM users WHERE id = ?', [req.user.id]);
  if (!user) {
    return res.status(404).json({ error: 'Account not found.' });
  }
  res.json({ user: safeUser(user) });
});

app.put('/api/auth/me', requireAuth, (req, res) => {
  const name = String(req.body.name || '').trim();
  const contact = normalizeContact(req.body.contact);
  const address = String(req.body.address || '').trim();

  if (name.length < 2) {
    return res.status(400).json({ error: 'Name must be at least 2 characters.' });
  }
  if (!/^\d{10}$/.test(contact)) {
    return res.status(400).json({ error: 'Contact number must be exactly 10 digits.' });
  }

  run('UPDATE users SET name = ?, contact = ?, address = ? WHERE id = ?', [
    name,
    contact,
    address,
    req.user.id
  ]);
  const updated = queryOne('SELECT * FROM users WHERE id = ?', [req.user.id]);
  res.json({ message: 'Profile updated successfully.', user: safeUser(updated) });
});

// ======================= PUBLIC HOTELS & ROOMS =======================
app.get('/api/hotels', (req, res) => {
  const search = String(req.query.search || '').trim().toLowerCase();
  const city = String(req.query.city || '').trim().toLowerCase();
  const featured = req.query.featured === '1' || req.query.featured === 'true';
  const minRating = Number(req.query.minRating || 0);
  const maxPrice = Number(req.query.maxPrice || 0);
  const sort = String(req.query.sort || 'featured');

  let rows = queryAll('SELECT * FROM hotels ORDER BY featured DESC, rating DESC, id DESC').map(formatHotel);

  if (search) {
    rows = rows.filter(
      (h) =>
        h.name.toLowerCase().includes(search) ||
        h.city.toLowerCase().includes(search) ||
        h.description.toLowerCase().includes(search) ||
        h.amenities.some((a) => a.toLowerCase().includes(search))
    );
  }
  if (city && city !== 'all') {
    rows = rows.filter((h) => h.city.toLowerCase() === city);
  }
  if (featured) {
    rows = rows.filter((h) => h.featured);
  }
  if (minRating > 0) {
    rows = rows.filter((h) => h.rating >= minRating);
  }
  if (maxPrice > 0) {
    rows = rows.filter((h) => h.min_price !== null && h.min_price <= maxPrice);
  }

  if (sort === 'price_asc') {
    rows.sort((a, b) => (a.min_price || 999999) - (b.min_price || 999999));
  } else if (sort === 'price_desc') {
    rows.sort((a, b) => (b.min_price || 0) - (a.min_price || 0));
  } else if (sort === 'rating') {
    rows.sort((a, b) => b.rating - a.rating);
  }

  const cities = [...new Set(queryAll('SELECT DISTINCT city FROM hotels ORDER BY city ASC').map((c) => c.city))];
  res.json({ hotels: rows, cities });
});

app.get('/api/hotels/:idOrSlug', (req, res) => {
  const param = req.params.idOrSlug;
  const hotelRow = /^\d+$/.test(param)
    ? queryOne('SELECT * FROM hotels WHERE id = ?', [Number(param)])
    : queryOne('SELECT * FROM hotels WHERE slug = ?', [param]);

  if (!hotelRow) {
    return res.status(404).json({ error: 'Hotel not found.' });
  }
  const hotel = formatHotel(hotelRow);
  const today = new Date().toISOString().slice(0, 10);
  const applicableDiscounts = queryAll(
    `SELECT id, code, title, description, discount_type, value, min_amount, max_discount, valid_until
     FROM discounts
     WHERE active = 1 AND valid_from <= ? AND valid_until >= ? AND (hotel_id IS NULL OR hotel_id = ?)
     ORDER BY value DESC`,
    [today, today, hotel.id]
  );
  res.json({ hotel, discounts: applicableDiscounts });
});

app.get('/api/rooms', (req, res) => {
  const hotelId = req.query.hotel_id ? Number(req.query.hotel_id) : null;
  const sql = hotelId
    ? `SELECT r.*, h.name AS hotel_name, h.city AS hotel_city FROM rooms r JOIN hotels h ON h.id = r.hotel_id WHERE r.hotel_id = ? ORDER BY r.price_per_night ASC`
    : `SELECT r.*, h.name AS hotel_name, h.city AS hotel_city FROM rooms r JOIN hotels h ON h.id = r.hotel_id ORDER BY h.name ASC, r.price_per_night ASC`;
  const rows = hotelId ? queryAll(sql, [hotelId]) : queryAll(sql);
  res.json({ rooms: rows.map(formatRoom) });
});

// ======================= DISCOUNTS (PUBLIC) =======================
app.get('/api/discounts', (req, res) => {
  const today = new Date().toISOString().slice(0, 10);
  const rows = queryAll(
    `SELECT d.id, d.code, d.title, d.description, d.discount_type, d.value, d.min_amount, d.max_discount,
            d.hotel_id, h.name AS hotel_name, d.valid_from, d.valid_until
     FROM discounts d
     LEFT JOIN hotels h ON h.id = d.hotel_id
     WHERE d.active = 1 AND d.valid_until >= ?
     ORDER BY d.id DESC`,
    [today]
  );
  res.json({ discounts: rows });
});

app.post('/api/discounts/validate', (req, res) => {
  const code = String(req.body.code || '').trim();
  const subtotal = Number(req.body.subtotal || 0);
  const hotelId = req.body.hotel_id ? Number(req.body.hotel_id) : null;

  if (subtotal <= 0) {
    return res.status(400).json({ error: 'Booking subtotal must be greater than zero.' });
  }
  const result = evaluateDiscount(code, subtotal, hotelId);
  if (!result.valid) {
    return res.status(400).json({ valid: false, error: result.error });
  }
  res.json(result);
});

// ======================= BOOKINGS (USER) =======================
function createBookingInternal(payload, creatorRole, creatorUserId) {
  const hotelId = Number(payload.hotel_id);
  const roomId = Number(payload.room_id);
  const checkIn = String(payload.check_in || '').trim();
  const checkOut = String(payload.check_out || '').trim();
  const guestsCount = Math.max(1, Number(payload.guests_count || 1));
  const guestName = String(payload.guest_name || '').trim();
  const guestEmail = String(payload.guest_email || '').trim().toLowerCase();
  const guestContact = normalizeContact(payload.guest_contact);
  const guestAddress = String(payload.guest_address || '').trim();
  const specialRequests = String(payload.special_requests || '').trim();
  const discountCode = String(payload.discount_code || '').trim().toUpperCase();

  if (!hotelId || !roomId) {
    return { status: 400, error: 'Please select a hotel and room.' };
  }
  if (guestName.length < 2) {
    return { status: 400, error: 'Please enter guest full name.' };
  }
  if (!isValidEmail(guestEmail)) {
    return { status: 400, error: 'Please enter a valid guest email.' };
  }
  if (!/^\d{10}$/.test(guestContact)) {
    return { status: 400, error: 'Guest contact number must be exactly 10 digits.' };
  }

  const nights = daysBetween(checkIn, checkOut);
  if (nights <= 0) {
    return { status: 400, error: 'Check-out date must be after check-in date.' };
  }
  if (nights > 90) {
    return { status: 400, error: 'Maximum online stay length is 90 nights.' };
  }

  const room = queryOne('SELECT * FROM rooms WHERE id = ? AND hotel_id = ?', [roomId, hotelId]);
  if (!room) {
    return { status: 404, error: 'Selected room does not exist for this hotel.' };
  }
  if (!room.available && creatorRole !== 'admin') {
    return { status: 400, error: 'This room is currently unavailable for booking.' };
  }
  if (guestsCount > Number(room.capacity)) {
    return { status: 400, error: `This room accommodates up to ${room.capacity} guests.` };
  }

  // Overlap availability check
  const overlapRow = queryOne(
    `SELECT COUNT(*) AS overlapping
     FROM bookings
     WHERE room_id = ? AND status != 'cancelled' AND check_in < ? AND check_out > ?`,
    [roomId, checkOut, checkIn]
  );
  if (overlapRow && Number(overlapRow.overlapping) >= Number(room.total_rooms)) {
    return { status: 409, error: 'No rooms of this type are available for the selected dates.' };
  }

  const roomPrice = Number(room.price_per_night);
  const subtotal = Math.round(roomPrice * nights);
  let appliedCode = null;
  let discountAmount = 0;

  if (discountCode) {
    const discEval = evaluateDiscount(discountCode, subtotal, hotelId);
    if (!discEval.valid) {
      return { status: 400, error: discEval.error };
    }
    appliedCode = discEval.discount.code;
    discountAmount = discEval.discount_amount;
    run('UPDATE discounts SET used_count = used_count + 1 WHERE id = ?', [discEval.discount.id], false);
  }

  const totalAmount = Math.max(0, subtotal - discountAmount);
  let bookingRef = generateBookingRef();
  while (queryOne('SELECT id FROM bookings WHERE booking_ref = ?', [bookingRef])) {
    bookingRef = generateBookingRef();
  }

  const allowedStatuses = ['confirmed', 'checked_in', 'completed', 'cancelled'];
  const status = creatorRole === 'admin' && allowedStatuses.includes(payload.status) ? payload.status : 'confirmed';
  const allowedPayments = ['paid', 'pending', 'refunded'];
  const paymentStatus = creatorRole === 'admin' && allowedPayments.includes(payload.payment_status) ? payload.payment_status : 'paid';

  let linkedUserId = creatorUserId || null;
  if (creatorRole === 'admin') {
    if (payload.user_id) {
      linkedUserId = Number(payload.user_id);
    } else {
      const matchedUser = queryOne('SELECT id FROM users WHERE email = ?', [guestEmail]);
      linkedUserId = matchedUser ? matchedUser.id : null;
    }
  }

  const result = run(
    `INSERT INTO bookings (
      booking_ref, user_id, guest_name, guest_email, guest_contact, guest_address,
      hotel_id, room_id, check_in, check_out, nights, guests_count,
      room_price, subtotal, discount_code, discount_amount, total_amount,
      status, payment_status, special_requests, created_by
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      bookingRef,
      linkedUserId,
      guestName,
      guestEmail,
      guestContact,
      guestAddress,
      hotelId,
      roomId,
      checkIn,
      checkOut,
      nights,
      guestsCount,
      roomPrice,
      subtotal,
      appliedCode,
      discountAmount,
      totalAmount,
      status,
      paymentStatus,
      specialRequests,
      creatorRole
    ]
  );

  const created = queryOne(
    `SELECT b.*, h.name AS hotel_name, h.city AS hotel_city, h.image_url AS hotel_image,
            r.name AS room_name, r.room_type AS room_type
     FROM bookings b
     JOIN hotels h ON h.id = b.hotel_id
     JOIN rooms r ON r.id = b.room_id
     WHERE b.id = ?`,
    [result.lastInsertRowid]
  );

  return { status: 201, booking: created };
}

app.post('/api/bookings', optionalAuth, (req, res) => {
  const payload = { ...req.body };
  if (req.user) {
    const u = queryOne('SELECT * FROM users WHERE id = ?', [req.user.id]);
    if (u) {
      payload.guest_name = payload.guest_name || u.name;
      payload.guest_email = payload.guest_email || u.email;
      payload.guest_contact = payload.guest_contact || u.contact;
      payload.guest_address = payload.guest_address || u.address;
    }
  }
  const result = createBookingInternal(payload, 'user', req.user ? req.user.id : null);
  if (result.error) {
    return res.status(result.status).json({ error: result.error });
  }
  res.status(201).json({
    message: 'Booking confirmed successfully!',
    booking: result.booking
  });
});

app.get('/api/bookings/my', requireAuth, (req, res) => {
  const bookings = queryAll(
    `SELECT b.*, h.name AS hotel_name, h.city AS hotel_city, h.image_url AS hotel_image,
            r.name AS room_name, r.room_type AS room_type
     FROM bookings b
     JOIN hotels h ON h.id = b.hotel_id
     JOIN rooms r ON r.id = b.room_id
     WHERE b.user_id = ? OR LOWER(b.guest_email) = LOWER(?)
     ORDER BY b.created_at DESC, b.id DESC`,
    [req.user.id, req.user.email]
  );
  res.json({ bookings });
});

app.patch('/api/bookings/:id/cancel', requireAuth, (req, res) => {
  const bookingId = Number(req.params.id);
  const booking = queryOne('SELECT * FROM bookings WHERE id = ?', [bookingId]);
  if (!booking) {
    return res.status(404).json({ error: 'Booking not found.' });
  }
  const isOwner =
    (booking.user_id && Number(booking.user_id) === Number(req.user.id)) ||
    String(booking.guest_email).toLowerCase() === String(req.user.email).toLowerCase();
  if (!isOwner && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Not authorized to cancel this booking.' });
  }
  if (booking.status === 'cancelled') {
    return res.status(400).json({ error: 'Booking is already cancelled.' });
  }
  run("UPDATE bookings SET status = 'cancelled', payment_status = 'refunded' WHERE id = ?", [bookingId]);
  const updated = queryOne('SELECT * FROM bookings WHERE id = ?', [bookingId]);
  res.json({ message: 'Booking cancelled successfully.', booking: updated });
});

// ======================= PUBLIC BLOGS =======================
app.get('/api/blogs', (req, res) => {
  const category = String(req.query.category || '').trim().toLowerCase();
  const search = String(req.query.search || '').trim().toLowerCase();
  let rows = queryAll('SELECT * FROM blogs WHERE published = 1 ORDER BY id DESC').map((r) => formatBlog(r, false));
  const categories = [...new Set(rows.map((b) => b.category))];

  if (category && category !== 'all') {
    rows = rows.filter((b) => b.category.toLowerCase() === category);
  }
  if (search) {
    rows = rows.filter(
      (b) =>
        b.title.toLowerCase().includes(search) ||
        b.excerpt.toLowerCase().includes(search) ||
        b.tags.some((t) => t.toLowerCase().includes(search))
    );
  }
  res.json({ blogs: rows, categories });
});

app.get('/api/blogs/:slug', (req, res) => {
  const row = queryOne('SELECT * FROM blogs WHERE slug = ? AND published = 1', [req.params.slug]);
  if (!row) {
    return res.status(404).json({ error: 'Article not found.' });
  }
  const related = queryAll('SELECT * FROM blogs WHERE published = 1 AND id != ? ORDER BY id DESC LIMIT 3', [row.id]).map((r) =>
    formatBlog(r, false)
  );
  res.json({ blog: formatBlog(row, true), related });
});

// ======================= NEWSLETTER =======================
app.post('/api/subscribe', (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  if (!isValidEmail(email)) {
    return res.status(400).json({ error: 'Please enter a valid email address.' });
  }
  const existing = queryOne('SELECT id FROM subscribers WHERE email = ?', [email]);
  if (existing) {
    return res.json({ message: 'You are already subscribed to SW Hotels updates.' });
  }
  run('INSERT INTO subscribers (email) VALUES (?)', [email]);
  res.status(201).json({ message: 'Subscribed! Exclusive offers will arrive in your inbox.' });
});

// ======================= ADMIN ROUTES =======================
app.get('/api/admin/stats', requireAdmin, (req, res) => {
  const totalHotels = queryOne('SELECT COUNT(*) AS count FROM hotels').count;
  const totalRooms = queryOne('SELECT COUNT(*) AS count FROM rooms').count;
  const totalRoomInventory = queryOne('SELECT COALESCE(SUM(total_rooms), 0) AS total FROM rooms').total;
  const totalUsers = queryOne("SELECT COUNT(*) AS count FROM users WHERE role = 'user'").count;
  const totalBookings = queryOne('SELECT COUNT(*) AS count FROM bookings').count;
  const activeBookings = queryOne("SELECT COUNT(*) AS count FROM bookings WHERE status IN ('confirmed', 'checked_in')").count;
  const totalRevenue = queryOne("SELECT COALESCE(SUM(total_amount), 0) AS total FROM bookings WHERE status != 'cancelled'").total;
  const activeDiscounts = queryOne('SELECT COUNT(*) AS count FROM discounts WHERE active = 1').count;
  const totalBlogs = queryOne('SELECT COUNT(*) AS count FROM blogs').count;

  const recentBookings = queryAll(
    `SELECT b.*, h.name AS hotel_name, r.name AS room_name
     FROM bookings b
     JOIN hotels h ON h.id = b.hotel_id
     JOIN rooms r ON r.id = b.room_id
     ORDER BY b.id DESC LIMIT 6`
  );

  res.json({
    stats: {
      totalHotels: Number(totalHotels),
      totalRooms: Number(totalRooms),
      totalRoomInventory: Number(totalRoomInventory),
      totalUsers: Number(totalUsers),
      totalBookings: Number(totalBookings),
      activeBookings: Number(activeBookings),
      totalRevenue: Number(totalRevenue),
      activeDiscounts: Number(activeDiscounts),
      totalBlogs: Number(totalBlogs)
    },
    recentBookings
  });
});

app.get('/api/admin/users', requireAdmin, (req, res) => {
  const users = queryAll('SELECT id, name, email, contact, address, role, created_at FROM users ORDER BY id DESC');
  res.json({ users });
});

// Admin Hotels CRUD
app.post('/api/admin/hotels', requireAdmin, (req, res) => {
  const name = String(req.body.name || '').trim();
  const city = String(req.body.city || '').trim();
  const country = String(req.body.country || 'India').trim();
  const address = String(req.body.address || '').trim();
  const description = String(req.body.description || '').trim();
  const rating = Math.min(5, Math.max(1, Number(req.body.rating || 4.8)));
  const starClass = Math.min(5, Math.max(1, Number(req.body.star_class || 5)));
  const imageUrl = String(req.body.image_url || '/images/hotel-obsidian.svg').trim();
  const amenities = normalizeAmenities(req.body.amenities);
  const featured = req.body.featured ? 1 : 0;

  if (!name || !city || !address || !description) {
    return res.status(400).json({ error: 'Name, city, address, and description are required.' });
  }

  let slug = slugify(`${name}-${city}`);
  if (!slug) slug = `hotel-${Date.now()}`;
  const existing = queryOne('SELECT id FROM hotels WHERE slug = ?', [slug]);
  if (existing) slug = `${slug}-${Date.now().toString().slice(-4)}`;

  const result = run(
    `INSERT INTO hotels (name, slug, city, country, address, description, rating, star_class, image_url, amenities, featured)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [name, slug, city, country, address, description, rating, starClass, imageUrl, JSON.stringify(amenities), featured]
  );

  const created = formatHotel(queryOne('SELECT * FROM hotels WHERE id = ?', [result.lastInsertRowid]));
  res.status(201).json({ message: 'Hotel added successfully.', hotel: created });
});

app.put('/api/admin/hotels/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const existing = queryOne('SELECT * FROM hotels WHERE id = ?', [id]);
  if (!existing) return res.status(404).json({ error: 'Hotel not found.' });

  const name = String(req.body.name ?? existing.name).trim();
  const city = String(req.body.city ?? existing.city).trim();
  const country = String(req.body.country ?? existing.country).trim();
  const address = String(req.body.address ?? existing.address).trim();
  const description = String(req.body.description ?? existing.description).trim();
  const rating = Math.min(5, Math.max(1, Number(req.body.rating ?? existing.rating)));
  const starClass = Math.min(5, Math.max(1, Number(req.body.star_class ?? existing.star_class)));
  const imageUrl = String(req.body.image_url ?? existing.image_url).trim();
  const amenities = req.body.amenities !== undefined ? normalizeAmenities(req.body.amenities) : safeJsonParse(existing.amenities);
  const featured = req.body.featured !== undefined ? (req.body.featured ? 1 : 0) : existing.featured;

  run(
    `UPDATE hotels SET name = ?, city = ?, country = ?, address = ?, description = ?, rating = ?, star_class = ?, image_url = ?, amenities = ?, featured = ?
     WHERE id = ?`,
    [name, city, country, address, description, rating, starClass, imageUrl, JSON.stringify(amenities), featured, id]
  );

  res.json({ message: 'Hotel updated successfully.', hotel: formatHotel(queryOne('SELECT * FROM hotels WHERE id = ?', [id])) });
});

app.delete('/api/admin/hotels/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const existing = queryOne('SELECT id FROM hotels WHERE id = ?', [id]);
  if (!existing) return res.status(404).json({ error: 'Hotel not found.' });
  run('DELETE FROM hotels WHERE id = ?', [id]);
  res.json({ message: 'Hotel deleted successfully.' });
});

// Admin Rooms CRUD
app.post('/api/admin/rooms', requireAdmin, (req, res) => {
  const hotelId = Number(req.body.hotel_id);
  const name = String(req.body.name || '').trim();
  const roomType = String(req.body.room_type || 'Deluxe').trim();
  const pricePerNight = Number(req.body.price_per_night);
  const capacity = Math.max(1, Number(req.body.capacity || 2));
  const totalRooms = Math.max(1, Number(req.body.total_rooms || 5));
  const sizeSqft = Math.max(100, Number(req.body.size_sqft || 420));
  const description = String(req.body.description || '').trim();
  const amenities = normalizeAmenities(req.body.amenities);
  const imageUrl = String(req.body.image_url || '/images/room-deluxe.svg').trim();
  const available = req.body.available === false || req.body.available === 0 ? 0 : 1;

  if (!hotelId || !queryOne('SELECT id FROM hotels WHERE id = ?', [hotelId])) {
    return res.status(400).json({ error: 'Please select a valid hotel.' });
  }
  if (!name || !Number.isFinite(pricePerNight) || pricePerNight <= 0) {
    return res.status(400).json({ error: 'Room name and a positive nightly price are required.' });
  }

  const result = run(
    `INSERT INTO rooms (hotel_id, name, room_type, price_per_night, capacity, total_rooms, size_sqft, description, amenities, image_url, available)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [hotelId, name, roomType, pricePerNight, capacity, totalRooms, sizeSqft, description, JSON.stringify(amenities), imageUrl, available]
  );

  const created = queryOne(
    `SELECT r.*, h.name AS hotel_name, h.city AS hotel_city FROM rooms r JOIN hotels h ON h.id = r.hotel_id WHERE r.id = ?`,
    [result.lastInsertRowid]
  );
  res.status(201).json({ message: 'Room added successfully.', room: formatRoom(created) });
});

app.put('/api/admin/rooms/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const existing = queryOne('SELECT * FROM rooms WHERE id = ?', [id]);
  if (!existing) return res.status(404).json({ error: 'Room not found.' });

  const hotelId = Number(req.body.hotel_id ?? existing.hotel_id);
  const name = String(req.body.name ?? existing.name).trim();
  const roomType = String(req.body.room_type ?? existing.room_type).trim();
  const pricePerNight = Number(req.body.price_per_night ?? existing.price_per_night);
  const capacity = Math.max(1, Number(req.body.capacity ?? existing.capacity));
  const totalRooms = Math.max(1, Number(req.body.total_rooms ?? existing.total_rooms));
  const sizeSqft = Math.max(100, Number(req.body.size_sqft ?? existing.size_sqft));
  const description = String(req.body.description ?? existing.description).trim();
  const amenities = req.body.amenities !== undefined ? normalizeAmenities(req.body.amenities) : safeJsonParse(existing.amenities);
  const imageUrl = String(req.body.image_url ?? existing.image_url).trim();
  const available = req.body.available !== undefined ? (req.body.available ? 1 : 0) : existing.available;

  run(
    `UPDATE rooms SET hotel_id = ?, name = ?, room_type = ?, price_per_night = ?, capacity = ?, total_rooms = ?, size_sqft = ?, description = ?, amenities = ?, image_url = ?, available = ?
     WHERE id = ?`,
    [hotelId, name, roomType, pricePerNight, capacity, totalRooms, sizeSqft, description, JSON.stringify(amenities), imageUrl, available, id]
  );

  const updated = queryOne(
    `SELECT r.*, h.name AS hotel_name, h.city AS hotel_city FROM rooms r JOIN hotels h ON h.id = r.hotel_id WHERE r.id = ?`,
    [id]
  );
  res.json({ message: 'Room updated successfully.', room: formatRoom(updated) });
});

app.delete('/api/admin/rooms/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const existing = queryOne('SELECT id FROM rooms WHERE id = ?', [id]);
  if (!existing) return res.status(404).json({ error: 'Room not found.' });
  run('DELETE FROM rooms WHERE id = ?', [id]);
  res.json({ message: 'Room deleted successfully.' });
});

// Admin Discounts CRUD
app.get('/api/admin/discounts', requireAdmin, (req, res) => {
  const rows = queryAll(
    `SELECT d.*, h.name AS hotel_name
     FROM discounts d
     LEFT JOIN hotels h ON h.id = d.hotel_id
     ORDER BY d.id DESC`
  );
  res.json({ discounts: rows });
});

app.post('/api/admin/discounts', requireAdmin, (req, res) => {
  const code = String(req.body.code || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  const title = String(req.body.title || '').trim();
  const description = String(req.body.description || '').trim();
  const discountType = req.body.discount_type === 'fixed' ? 'fixed' : 'percent';
  const value = Number(req.body.value);
  const minAmount = Math.max(0, Number(req.body.min_amount || 0));
  const maxDiscount = Math.max(0, Number(req.body.max_discount || 0));
  const hotelId = req.body.hotel_id ? Number(req.body.hotel_id) : null;
  const today = new Date().toISOString().slice(0, 10);
  const nextYear = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const validFrom = String(req.body.valid_from || today).trim();
  const validUntil = String(req.body.valid_until || nextYear).trim();
  const usageLimit = Math.max(0, Number(req.body.usage_limit || 0));
  const active = req.body.active === false || req.body.active === 0 ? 0 : 1;

  if (!code || code.length < 3) {
    return res.status(400).json({ error: 'Discount code must be at least 3 alphanumeric characters.' });
  }
  if (!title || !Number.isFinite(value) || value <= 0) {
    return res.status(400).json({ error: 'Title and a positive discount value are required.' });
  }
  if (discountType === 'percent' && value > 90) {
    return res.status(400).json({ error: 'Percentage discount cannot exceed 90%.' });
  }
  if (queryOne('SELECT id FROM discounts WHERE UPPER(code) = ?', [code])) {
    return res.status(409).json({ error: `Discount code ${code} already exists.` });
  }

  const result = run(
    `INSERT INTO discounts (code, title, description, discount_type, value, min_amount, max_discount, hotel_id, valid_from, valid_until, usage_limit, active)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [code, title, description, discountType, value, minAmount, maxDiscount, hotelId, validFrom, validUntil, usageLimit, active]
  );

  const created = queryOne('SELECT d.*, h.name AS hotel_name FROM discounts d LEFT JOIN hotels h ON h.id = d.hotel_id WHERE d.id = ?', [
    result.lastInsertRowid
  ]);
  res.status(201).json({ message: 'Discount created successfully.', discount: created });
});

app.put('/api/admin/discounts/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const existing = queryOne('SELECT * FROM discounts WHERE id = ?', [id]);
  if (!existing) return res.status(404).json({ error: 'Discount not found.' });

  const code = String(req.body.code ?? existing.code).trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  const title = String(req.body.title ?? existing.title).trim();
  const description = String(req.body.description ?? existing.description).trim();
  const discountType = (req.body.discount_type ?? existing.discount_type) === 'fixed' ? 'fixed' : 'percent';
  const value = Number(req.body.value ?? existing.value);
  const minAmount = Math.max(0, Number(req.body.min_amount ?? existing.min_amount));
  const maxDiscount = Math.max(0, Number(req.body.max_discount ?? existing.max_discount));
  const hotelId = req.body.hotel_id !== undefined ? (req.body.hotel_id ? Number(req.body.hotel_id) : null) : existing.hotel_id;
  const validFrom = String(req.body.valid_from ?? existing.valid_from).trim();
  const validUntil = String(req.body.valid_until ?? existing.valid_until).trim();
  const usageLimit = Math.max(0, Number(req.body.usage_limit ?? existing.usage_limit));
  const active = req.body.active !== undefined ? (req.body.active ? 1 : 0) : existing.active;

  run(
    `UPDATE discounts SET code = ?, title = ?, description = ?, discount_type = ?, value = ?, min_amount = ?, max_discount = ?, hotel_id = ?, valid_from = ?, valid_until = ?, usage_limit = ?, active = ?
     WHERE id = ?`,
    [code, title, description, discountType, value, minAmount, maxDiscount, hotelId, validFrom, validUntil, usageLimit, active, id]
  );

  const updated = queryOne('SELECT d.*, h.name AS hotel_name FROM discounts d LEFT JOIN hotels h ON h.id = d.hotel_id WHERE d.id = ?', [id]);
  res.json({ message: 'Discount updated successfully.', discount: updated });
});

app.delete('/api/admin/discounts/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  if (!queryOne('SELECT id FROM discounts WHERE id = ?', [id])) {
    return res.status(404).json({ error: 'Discount not found.' });
  }
  run('DELETE FROM discounts WHERE id = ?', [id]);
  res.json({ message: 'Discount deleted successfully.' });
});

// Admin Bookings View / Add / Update / Delete
app.get('/api/admin/bookings', requireAdmin, (req, res) => {
  const status = String(req.query.status || '').trim().toLowerCase();
  const search = String(req.query.search || '').trim().toLowerCase();

  let bookings = queryAll(
    `SELECT b.*, h.name AS hotel_name, h.city AS hotel_city, r.name AS room_name, r.room_type AS room_type
     FROM bookings b
     JOIN hotels h ON h.id = b.hotel_id
     JOIN rooms r ON r.id = b.room_id
     ORDER BY b.id DESC`
  );

  if (status && status !== 'all') {
    bookings = bookings.filter((b) => b.status === status);
  }
  if (search) {
    bookings = bookings.filter(
      (b) =>
        b.booking_ref.toLowerCase().includes(search) ||
        b.guest_name.toLowerCase().includes(search) ||
        b.guest_email.toLowerCase().includes(search) ||
        b.guest_contact.includes(search) ||
        b.hotel_name.toLowerCase().includes(search)
    );
  }

  res.json({ bookings });
});

app.post('/api/admin/bookings', requireAdmin, (req, res) => {
  const result = createBookingInternal(req.body, 'admin', null);
  if (result.error) {
    return res.status(result.status).json({ error: result.error });
  }
  res.status(201).json({
    message: 'Booking created successfully by Admin.',
    booking: result.booking
  });
});

app.patch('/api/admin/bookings/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const existing = queryOne('SELECT * FROM bookings WHERE id = ?', [id]);
  if (!existing) return res.status(404).json({ error: 'Booking not found.' });

  const allowedStatuses = ['confirmed', 'checked_in', 'completed', 'cancelled'];
  const allowedPayments = ['paid', 'pending', 'refunded'];

  const status = allowedStatuses.includes(req.body.status) ? req.body.status : existing.status;
  const paymentStatus = allowedPayments.includes(req.body.payment_status) ? req.body.payment_status : existing.payment_status;
  const specialRequests = req.body.special_requests !== undefined ? String(req.body.special_requests) : existing.special_requests;

  run('UPDATE bookings SET status = ?, payment_status = ?, special_requests = ? WHERE id = ?', [
    status,
    paymentStatus,
    specialRequests,
    id
  ]);

  const updated = queryOne(
    `SELECT b.*, h.name AS hotel_name, r.name AS room_name
     FROM bookings b JOIN hotels h ON h.id = b.hotel_id JOIN rooms r ON r.id = b.room_id WHERE b.id = ?`,
    [id]
  );
  res.json({ message: 'Booking updated successfully.', booking: updated });
});

app.delete('/api/admin/bookings/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  if (!queryOne('SELECT id FROM bookings WHERE id = ?', [id])) {
    return res.status(404).json({ error: 'Booking not found.' });
  }
  run('DELETE FROM bookings WHERE id = ?', [id]);
  res.json({ message: 'Booking deleted successfully.' });
});

// Admin Blogs CRUD (bonus content management)
app.get('/api/admin/blogs', requireAdmin, (req, res) => {
  const blogs = queryAll('SELECT * FROM blogs ORDER BY id DESC').map((r) => formatBlog(r, true));
  res.json({ blogs });
});

app.post('/api/admin/blogs', requireAdmin, (req, res) => {
  const title = String(req.body.title || '').trim();
  const category = String(req.body.category || 'Engineering').trim();
  const excerpt = String(req.body.excerpt || '').trim();
  const contentHtml = String(req.body.content_html || '').trim();
  const imageUrl = String(req.body.image_url || '/images/blog-cloud-booking.svg').trim();
  const authorName = String(req.body.author_name || 'SW Engineering Team').trim();
  const authorRole = String(req.body.author_role || 'Technical Writer').trim();
  const readTime = String(req.body.read_time || '6 min read').trim();
  const metaTitle = String(req.body.meta_title || `${title} | SW Hotels Blog`).trim();
  const metaDescription = String(req.body.meta_description || excerpt).trim();
  const metaKeywords = String(req.body.meta_keywords || category).trim();
  const tags = normalizeAmenities(req.body.tags);

  if (!title || !excerpt || !contentHtml) {
    return res.status(400).json({ error: 'Title, excerpt, and article content are required.' });
  }
  let slug = slugify(title);
  if (queryOne('SELECT id FROM blogs WHERE slug = ?', [slug])) {
    slug = `${slug}-${Date.now().toString().slice(-4)}`;
  }

  const result = run(
    `INSERT INTO blogs (title, slug, category, excerpt, content_html, image_url, author_name, author_role, read_time, meta_title, meta_description, meta_keywords, tags, published)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
    [title, slug, category, excerpt, contentHtml, imageUrl, authorName, authorRole, readTime, metaTitle, metaDescription, metaKeywords, JSON.stringify(tags)]
  );
  res.status(201).json({
    message: 'Blog article published.',
    blog: formatBlog(queryOne('SELECT * FROM blogs WHERE id = ?', [result.lastInsertRowid]), true)
  });
});

app.delete('/api/admin/blogs/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  if (!queryOne('SELECT id FROM blogs WHERE id = ?', [id])) {
    return res.status(404).json({ error: 'Blog post not found.' });
  }
  run('DELETE FROM blogs WHERE id = ?', [id]);
  res.json({ message: 'Blog post deleted.' });
});

// ======================= SEO: ROBOTS & SITEMAP =======================
app.get('/robots.txt', (req, res) => {
  const siteUrl = getSiteUrl(req);
  res.type('text/plain').send(
    `User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /dashboard\nDisallow: /api/admin/\n\nSitemap: ${siteUrl}/sitemap.xml\n`
  );
});

app.get('/sitemap.xml', (req, res) => {
  const siteUrl = getSiteUrl(req);
  const today = new Date().toISOString().slice(0, 10);
  const hotels = queryAll('SELECT slug, created_at FROM hotels ORDER BY id DESC');
  const blogs = queryAll('SELECT slug, created_at FROM blogs WHERE published = 1 ORDER BY id DESC');

  const urls = [
    { loc: `${siteUrl}/`, priority: '1.0', changefreq: 'daily', lastmod: today },
    { loc: `${siteUrl}/hotels`, priority: '0.9', changefreq: 'daily', lastmod: today },
    { loc: `${siteUrl}/blogs`, priority: '0.9', changefreq: 'weekly', lastmod: today },
    { loc: `${siteUrl}/login`, priority: '0.3', changefreq: 'monthly', lastmod: today },
    { loc: `${siteUrl}/register`, priority: '0.4', changefreq: 'monthly', lastmod: today },
    ...hotels.map((h) => ({
      loc: `${siteUrl}/hotel/${h.slug}`,
      priority: '0.8',
      changefreq: 'weekly',
      lastmod: (h.created_at || today).slice(0, 10)
    })),
    ...blogs.map((b) => ({
      loc: `${siteUrl}/blog/${b.slug}`,
      priority: '0.8',
      changefreq: 'monthly',
      lastmod: (b.created_at || today).slice(0, 10)
    }))
  ];

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls
  .map(
    (u) => `  <url>
    <loc>${escapeHtmlAttr(u.loc)}</loc>
    <lastmod>${u.lastmod}</lastmod>
    <changefreq>${u.changefreq}</changefreq>
    <priority>${u.priority}</priority>
  </url>`
  )
  .join('\n')}
</urlset>`;

  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.type('application/xml').send(xml);
});

// ======================= SEO SSR META INJECTION =======================
function injectSeoTags(html, meta) {
  const safeTitle = escapeHtmlAttr(meta.title);
  const safeDesc = escapeHtmlAttr(meta.description);
  const safeKeywords = escapeHtmlAttr(meta.keywords);
  const safeUrl = escapeHtmlAttr(meta.url);
  const safeImage = escapeHtmlAttr(meta.image);

  let out = html
    .replace(/<title>.*?<\/title>/is, `<title>${safeTitle}</title>`)
    .replace(/<meta name="description" content=".*?"\s*\/?>/i, `<meta name="description" content="${safeDesc}">`)
    .replace(/<meta name="keywords" content=".*?"\s*\/?>/i, `<meta name="keywords" content="${safeKeywords}">`)
    .replace(/<link rel="canonical" href=".*?"\s*\/?>/i, `<link rel="canonical" href="${safeUrl}">`)
    .replace(/<meta property="og:title" content=".*?"\s*\/?>/i, `<meta property="og:title" content="${safeTitle}">`)
    .replace(/<meta property="og:description" content=".*?"\s*\/?>/i, `<meta property="og:description" content="${safeDesc}">`)
    .replace(/<meta property="og:url" content=".*?"\s*\/?>/i, `<meta property="og:url" content="${safeUrl}">`)
    .replace(/<meta property="og:image" content=".*?"\s*\/?>/i, `<meta property="og:image" content="${safeImage}">`);

  if (meta.jsonLd) {
    out = out.replace(
      '</head>',
      `<script type="application/ld+json">${JSON.stringify(meta.jsonLd)}</script>\n</head>`
    );
  }
  return out;
}

// Static assets (CSS, JS, images, etc.)
app.use(express.static(PUBLIC_DIR, { extensions: ['html'] }));

// Clean SEO page routes
app.get('/hotel/:slugOrId', (req, res) => {
  const filePath = path.join(PUBLIC_DIR, 'hotel.html');
  let html = fs.readFileSync(filePath, 'utf8');
  const param = req.params.slugOrId;
  const row = /^\d+$/.test(param)
    ? queryOne('SELECT * FROM hotels WHERE id = ?', [Number(param)])
    : queryOne('SELECT * FROM hotels WHERE slug = ?', [param]);

  if (row) {
    const siteUrl = getSiteUrl(req);
    const hotel = formatHotel(row);
    const url = `${siteUrl}/hotel/${hotel.slug}`;
    html = injectSeoTags(html, {
      title: `${hotel.name} in ${hotel.city} | Book Luxury Suites — SW Hotels`,
      description: `${hotel.description.slice(0, 155)}`,
      keywords: `${hotel.name}, luxury hotel ${hotel.city}, SW Hotels ${hotel.city}, boutique hotel booking`,
      url,
      image: hotel.image_url.startsWith('http') ? hotel.image_url : `${siteUrl}${hotel.image_url}`,
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'Hotel',
        name: hotel.name,
        description: hotel.description,
        image: hotel.image_url.startsWith('http') ? hotel.image_url : `${siteUrl}${hotel.image_url}`,
        url,
        starRating: { '@type': 'Rating', ratingValue: hotel.star_class },
        aggregateRating: { '@type': 'AggregateRating', ratingValue: hotel.rating, reviewCount: 128 },
        address: {
          '@type': 'PostalAddress',
          streetAddress: hotel.address,
          addressLocality: hotel.city,
          addressCountry: hotel.country
        },
        priceRange: hotel.min_price ? `₹${hotel.min_price}+` : '₹₹₹'
      }
    });
  }
  res.send(html);
});

app.get('/blog/:slug', (req, res) => {
  const filePath = path.join(PUBLIC_DIR, 'blog.html');
  let html = fs.readFileSync(filePath, 'utf8');
  const row = queryOne('SELECT * FROM blogs WHERE slug = ? AND published = 1', [req.params.slug]);
  if (row) {
    const siteUrl = getSiteUrl(req);
    const url = `${siteUrl}/blog/${row.slug}`;
    const image = row.image_url.startsWith('http') ? row.image_url : `${siteUrl}${row.image_url}`;
    html = injectSeoTags(html, {
      title: row.meta_title || `${row.title} | SW Hotels Tech Blog`,
      description: row.meta_description || row.excerpt,
      keywords: row.meta_keywords,
      url,
      image,
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'BlogPosting',
        headline: row.title,
        description: row.excerpt,
        image,
        url,
        datePublished: row.created_at,
        dateModified: row.created_at,
        author: { '@type': 'Person', name: row.author_name },
        publisher: {
          '@type': 'Organization',
          name: 'SW Hotels',
          logo: { '@type': 'ImageObject', url: `${siteUrl}/images/logo.svg` }
        }
      }
    });
  }
  res.send(html);
});

const PAGE_ROUTES = {
  '/': 'index.html',
  '/hotels': 'hotels.html',
  '/hotel': 'hotel.html',
  '/blogs': 'blogs.html',
  '/blog': 'blog.html',
  '/login': 'login.html',
  '/register': 'register.html',
  '/dashboard': 'dashboard.html',
  '/admin': 'admin.html'
};

Object.entries(PAGE_ROUTES).forEach(([route, file]) => {
  app.get(route, (req, res) => {
    res.sendFile(path.join(PUBLIC_DIR, file));
  });
});

// API 404
app.use('/api/*', (req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

// Global Error Handler
app.use((err, req, res, next) => {
  console.error('Server Error:', err);
  res.status(500).json({ error: 'An unexpected server error occurred.' });
});

async function startServer() {
  try {
    await initDB();
    app.listen(PORT, '0.0.0.0', () => {
      console.log(`SW Hotels server running on http://localhost:${PORT}`);
      console.log('Admin account ready: shreya@gmail.com');
    });
  } catch (err) {
    console.error('Failed to initialize SW Hotels server:', err);
    process.exit(1);
  }
}

startServer();
