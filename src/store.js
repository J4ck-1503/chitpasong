import { DatabaseSync } from 'node:sqlite';
import { randomInt } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export class SeatConflictError extends Error {
  constructor(seats) {
    super('seats already taken');
    this.seats = seats;
  }
}

export function createStore(dbPath = ':memory:') {
  if (dbPath !== ':memory:') fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS bookings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      schedule_id TEXT NOT NULL,
      travel_date TEXT NOT NULL,
      seats TEXT NOT NULL,
      passenger_name TEXT NOT NULL,
      phone TEXT NOT NULL,
      email TEXT,
      note TEXT,
      payment_method TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      total INTEGER NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS seat_holds (
      schedule_id TEXT NOT NULL,
      travel_date TEXT NOT NULL,
      seat TEXT NOT NULL,
      booking_id INTEGER NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
      PRIMARY KEY (schedule_id, travel_date, seat)
    );
    CREATE INDEX IF NOT EXISTS idx_bookings_trip ON bookings(schedule_id, travel_date);
  `);

  const q = {
    taken: db.prepare('SELECT seat FROM seat_holds WHERE schedule_id = ? AND travel_date = ?'),
    takenCounts: db.prepare(
      'SELECT schedule_id, COUNT(*) AS n FROM seat_holds WHERE travel_date = ? GROUP BY schedule_id'
    ),
    codeExists: db.prepare('SELECT 1 FROM bookings WHERE code = ?'),
    insertBooking: db.prepare(`
      INSERT INTO bookings (code, schedule_id, travel_date, seats, passenger_name, phone, email, note,
                            payment_method, status, total, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`),
    insertHold: db.prepare(
      'INSERT INTO seat_holds (schedule_id, travel_date, seat, booking_id) VALUES (?, ?, ?, ?)'
    ),
    byCode: db.prepare('SELECT * FROM bookings WHERE code = ?'),
    setStatus: db.prepare('UPDATE bookings SET status = ? WHERE code = ?'),
    releaseHolds: db.prepare('DELETE FROM seat_holds WHERE booking_id = ?'),
    list: db.prepare(`
      SELECT * FROM bookings
      WHERE (? IS NULL OR travel_date = ?) AND (? IS NULL OR status = ?)
      ORDER BY created_at DESC LIMIT 500`),
  };

  function tx(fn) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const out = fn();
      db.exec('COMMIT');
      return out;
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
  }

  function newCode() {
    for (;;) {
      let c = 'CP';
      for (let i = 0; i < 6; i++) c += CODE_CHARS[randomInt(CODE_CHARS.length)];
      if (!q.codeExists.get(c)) return c;
    }
  }

  function rowToBooking(r) {
    if (!r) return null;
    return {
      code: r.code,
      scheduleId: r.schedule_id,
      date: r.travel_date,
      seats: JSON.parse(r.seats),
      name: r.passenger_name,
      phone: r.phone,
      email: r.email,
      note: r.note,
      paymentMethod: r.payment_method,
      status: r.status,
      total: r.total,
      createdAt: r.created_at,
    };
  }

  return {
    takenSeats(scheduleId, date) {
      return q.taken.all(scheduleId, date).map((r) => r.seat);
    },
    takenCountsByDate(date) {
      const m = new Map();
      for (const r of q.takenCounts.all(date)) m.set(r.schedule_id, r.n);
      return m;
    },
    createBooking(b) {
      return tx(() => {
        const taken = new Set(q.taken.all(b.scheduleId, b.date).map((r) => r.seat));
        const clash = b.seats.filter((s) => taken.has(s));
        if (clash.length) throw new SeatConflictError(clash);
        const code = newCode();
        const createdAt = new Date().toISOString();
        const { lastInsertRowid } = q.insertBooking.run(
          code, b.scheduleId, b.date, JSON.stringify(b.seats), b.name, b.phone,
          b.email || null, b.note || null, b.paymentMethod, b.total, createdAt
        );
        for (const s of b.seats) q.insertHold.run(b.scheduleId, b.date, s, lastInsertRowid);
        return rowToBooking(q.byCode.get(code));
      });
    },
    getBooking(code) {
      return rowToBooking(q.byCode.get(code));
    },
    setStatus(code, status) {
      return tx(() => {
        const row = q.byCode.get(code);
        if (!row) return null;
        q.setStatus.run(status, code);
        if (status === 'cancelled') q.releaseHolds.run(row.id);
        return rowToBooking(q.byCode.get(code));
      });
    },
    listBookings({ date = null, status = null } = {}) {
      return q.list.all(date, date, status, status).map(rowToBooking);
    },
    close() {
      db.close();
    },
  };
}
