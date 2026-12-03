import express from 'express';
import path from 'node:path';
import { timingSafeEqual } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createStore, SeatConflictError } from './store.js';
import {
  BUS_TYPES, CITIES, SCHEDULES, PAYMENT_METHODS, MAX_SEATS_PER_BOOKING, seatList,
} from './data.js';

const PUBLIC_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const LAO_OFFSET_MIN = 7 * 60; // ເວລາລາວ UTC+7
const MAX_DAYS_AHEAD = 60;
const STATUSES = ['pending', 'paid', 'cancelled'];

// ວັນທີ ແລະ ນາທີປັດຈຸບັນ ຕາມເວລາລາວ
export function laoClock(nowMs) {
  const d = new Date(nowMs + LAO_OFFSET_MIN * 60000);
  return {
    date: d.toISOString().slice(0, 10),
    minutes: d.getUTCHours() * 60 + d.getUTCMinutes(),
  };
}

function addDays(date, n) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function toMin(hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

function arrival(date, departTime, durationMin) {
  const total = toMin(departTime) + durationMin;
  const dayOffset = Math.floor(total / 1440);
  const m = total % 1440;
  return {
    date: addDays(date, dayOffset),
    time: `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`,
  };
}

const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));

export function createApp({ dbPath = ':memory:', adminKey = '', now = () => Date.now() } = {}) {
  const store = createStore(dbPath);
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '20kb' }));

  // ກວດວ່າຖ້ຽວລົດນີ້ຍັງຈອງໄດ້ບໍ (ບໍ່ແມ່ນມື້ຜ່ານມາ ແລະ ລົດຍັງບໍ່ອອກ)
  function bookable(schedule, date) {
    const { date: today, minutes } = laoClock(now());
    if (!isDate(date) || date < today || date > addDays(today, MAX_DAYS_AHEAD)) return false;
    if (date === today && toMin(schedule.departTime) - 30 <= minutes) return false; // ປິດຮັບຈອງ 30 ນາທີກ່ອນອອກ
    return true;
  }

  function tripView(s, date, takenCount) {
    const bus = BUS_TYPES[s.busType];
    const total = seatList(s.busType).length;
    return {
      scheduleId: s.id,
      date,
      from: s.from,
      to: s.to,
      fromStation: s.fromStation,
      toStation: s.toStation,
      departTime: s.departTime,
      arrival: arrival(date, s.departTime, s.durationMin),
      durationMin: s.durationMin,
      distanceKm: s.distanceKm,
      price: s.price,
      busType: { id: bus.id, name: bus.name, short: bus.short, amenities: bus.amenities },
      totalSeats: total,
      availableSeats: total - takenCount,
      bookable: bookable(s, date),
    };
  }

  const api = express.Router();

  api.get('/meta', (req, res) => {
    const { date } = laoClock(now());
    const pairs = new Map();
    for (const s of SCHEDULES) {
      const k = `${s.from}|${s.to}`;
      if (!pairs.has(k)) pairs.set(k, { from: s.from, to: s.to, fromPrice: s.price });
      else pairs.get(k).fromPrice = Math.min(pairs.get(k).fromPrice, s.price);
    }
    res.json({
      today: date,
      maxDate: addDays(date, MAX_DAYS_AHEAD),
      cities: CITIES,
      routes: [...pairs.values()],
      paymentMethods: PAYMENT_METHODS,
      maxSeats: MAX_SEATS_PER_BOOKING,
    });
  });

  api.get('/trips', (req, res) => {
    const { from, to, date } = req.query;
    if (!from || !to || !isDate(date)) return res.status(400).json({ error: 'ກະລຸນາເລືອກຕົ້ນທາງ, ປາຍທາງ ແລະ ວັນທີ' });
    const counts = store.takenCountsByDate(date);
    const trips = SCHEDULES.filter((s) => s.from === from && s.to === to)
      .map((s) => tripView(s, date, counts.get(s.id) || 0))
      .sort((a, b) => a.departTime.localeCompare(b.departTime));
    res.json({ trips });
  });

  api.get('/trips/:scheduleId', (req, res) => {
    const s = SCHEDULES.find((x) => x.id === req.params.scheduleId);
    const { date } = req.query;
    if (!s || !isDate(date)) return res.status(404).json({ error: 'ບໍ່ພົບຖ້ຽວລົດນີ້' });
    const taken = store.takenSeats(s.id, date);
    res.json({
      trip: tripView(s, date, taken.length),
      layout: BUS_TYPES[s.busType].decks,
      takenSeats: taken,
    });
  });

  api.post('/bookings', (req, res) => {
    const b = req.body || {};
    const s = SCHEDULES.find((x) => x.id === b.scheduleId);
    if (!s) return res.status(400).json({ error: 'ບໍ່ພົບຖ້ຽວລົດນີ້' });
    if (!bookable(s, b.date)) return res.status(400).json({ error: 'ຖ້ຽວລົດນີ້ປິດຮັບຈອງແລ້ວ ຫຼື ວັນທີບໍ່ຖືກຕ້ອງ' });

    const valid = new Set(seatList(s.busType));
    const seats = Array.isArray(b.seats) ? [...new Set(b.seats)] : [];
    if (!seats.length || seats.some((x) => !valid.has(x))) return res.status(400).json({ error: 'ກະລຸນາເລືອກບ່ອນນັ່ງ' });
    if (seats.length > MAX_SEATS_PER_BOOKING) {
      return res.status(400).json({ error: `ຈອງໄດ້ສູງສຸດ ${MAX_SEATS_PER_BOOKING} ບ່ອນຕໍ່ຄັ້ງ` });
    }

    const name = String(b.name || '').trim();
    const phone = String(b.phone || '').replace(/[\s-]/g, '');
    const email = String(b.email || '').trim();
    const note = String(b.note || '').trim().slice(0, 300);
    if (name.length < 2 || name.length > 80) return res.status(400).json({ error: 'ກະລຸນາໃສ່ຊື່ຜູ້ໂດຍສານ' });
    if (!/^\+?\d{8,14}$/.test(phone)) return res.status(400).json({ error: 'ເບີໂທບໍ່ຖືກຕ້ອງ' });
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: 'ອີເມວບໍ່ຖືກຕ້ອງ' });
    if (!PAYMENT_METHODS.some((p) => p.id === b.paymentMethod)) {
      return res.status(400).json({ error: 'ກະລຸນາເລືອກວິທີຊຳລະເງິນ' });
    }

    try {
      const booking = store.createBooking({
        scheduleId: s.id, date: b.date, seats, name, phone, email, note,
        paymentMethod: b.paymentMethod, total: s.price * seats.length,
      });
      res.status(201).json({ booking, trip: tripView(s, b.date, 0) });
    } catch (e) {
      if (e instanceof SeatConflictError) {
        return res.status(409).json({ error: `ບ່ອນນັ່ງ ${e.seats.join(', ')} ຖືກຈອງແລ້ວ ກະລຸນາເລືອກບ່ອນອື່ນ`, seats: e.seats });
      }
      throw e;
    }
  });

  function withTrip(booking) {
    const s = SCHEDULES.find((x) => x.id === booking.scheduleId);
    return { booking, trip: s ? tripView(s, booking.date, 0) : null };
  }

  // ກວດສອບປີ້ ຕ້ອງໃຊ້ທັງລະຫັດຈອງ ແລະ ເບີໂທ
  function findOwned(req) {
    const code = String(req.params.code || '').toUpperCase();
    const phone = String(req.body?.phone ?? req.query.phone ?? '').replace(/[\s-]/g, '');
    const booking = store.getBooking(code);
    return booking && phone && booking.phone === phone ? booking : null;
  }

  api.get('/bookings/:code', (req, res) => {
    const booking = findOwned(req);
    if (!booking) return res.status(404).json({ error: 'ບໍ່ພົບການຈອງ ກະລຸນາກວດລະຫັດຈອງ ແລະ ເບີໂທ' });
    res.json(withTrip(booking));
  });

  api.post('/bookings/:code/cancel', (req, res) => {
    const booking = findOwned(req);
    if (!booking) return res.status(404).json({ error: 'ບໍ່ພົບການຈອງ' });
    if (booking.status !== 'pending') {
      return res.status(400).json({ error: 'ຍົກເລີກອອນລາຍໄດ້ສະເພາະການຈອງທີ່ຍັງບໍ່ໄດ້ຊຳລະ — ກະລຸນາຕິດຕໍ່ບໍລິສັດ' });
    }
    res.json(withTrip(store.setStatus(booking.code, 'cancelled')));
  });

  // ---- ຜູ້ດູແລລະບົບ ----
  function requireAdmin(req, res, next) {
    const given = Buffer.from(String(req.get('x-admin-key') || ''));
    const want = Buffer.from(adminKey);
    if (!adminKey || given.length !== want.length || !timingSafeEqual(given, want)) {
      return res.status(401).json({ error: 'ລະຫັດຜູ້ດູແລບໍ່ຖືກຕ້ອງ' });
    }
    next();
  }

  api.get('/admin/bookings', requireAdmin, (req, res) => {
    const date = isDate(req.query.date) ? req.query.date : null;
    const status = STATUSES.includes(req.query.status) ? req.query.status : null;
    res.json({ bookings: store.listBookings({ date, status }).map(withTrip) });
  });

  api.post('/admin/bookings/:code/status', requireAdmin, (req, res) => {
    const status = req.body?.status;
    if (!STATUSES.includes(status)) return res.status(400).json({ error: 'ສະຖານະບໍ່ຖືກຕ້ອງ' });
    const current = store.getBooking(String(req.params.code).toUpperCase());
    if (!current) return res.status(404).json({ error: 'ບໍ່ພົບການຈອງ' });
    if (current.status === 'cancelled') return res.status(400).json({ error: 'ການຈອງນີ້ຖືກຍົກເລີກແລ້ວ' });
    res.json(withTrip(store.setStatus(current.code, status)));
  });

  api.use((req, res) => res.status(404).json({ error: 'not found' }));
  // eslint-disable-next-line no-unused-vars
  api.use((err, req, res, next) => {
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'ຂໍ້ມູນບໍ່ຖືກຕ້ອງ' });
    console.error(err);
    res.status(500).json({ error: 'ເກີດຂໍ້ຜິດພາດ ກະລຸນາລອງໃໝ່' });
  });

  app.use('/api', api);
  app.use(express.static(PUBLIC_DIR));
  app.get('/admin', (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'admin.html')));
  app.get('*', (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'index.html')));

  app.locals.store = store;
  return app;
}
