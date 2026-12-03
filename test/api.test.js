import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createApp, laoClock } from '../src/app.js';
import { SCHEDULES } from '../src/data.js';

// ເວລາຄົງທີ່: 2026-03-10 08:00 ເວລາລາວ (01:00 UTC)
const NOW = Date.parse('2026-03-10T01:00:00Z');
const TODAY = '2026-03-10';
const TOMORROW = '2026-03-11';
const ADMIN = 'secret-key';

let server;
let base;

before(async () => {
  const app = createApp({ adminKey: ADMIN, now: () => NOW });
  await new Promise((r) => { server = app.listen(0, r); });
  base = `http://127.0.0.1:${server.address().port}/api`;
});
after(() => server.close());

async function req(path, { method = 'GET', body, headers = {} } = {}) {
  const res = await fetch(base + path, {
    method,
    headers: { 'content-type': 'application/json', ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, data: await res.json() };
}

const sched = SCHEDULES.find((s) => s.busType === 'vip' && s.departTime >= '12:00');
const booking = (over = {}) => ({
  scheduleId: sched.id, date: TOMORROW, seats: ['S01', 'S02'],
  name: 'ສົມພອນ ແກ້ວມະນີ', phone: '020 5555 1234', paymentMethod: 'bcel_qr', ...over,
});

test('laoClock uses UTC+7', () => {
  assert.deepEqual(laoClock(Date.parse('2026-03-10T18:30:00Z')), { date: '2026-03-11', minutes: 90 });
});

test('meta lists cities, routes and payment methods', async () => {
  const { status, data } = await req('/meta');
  assert.equal(status, 200);
  assert.equal(data.today, TODAY);
  assert.ok(data.cities.length >= 5);
  assert.ok(data.routes.length > 0);
  assert.ok(data.paymentMethods.some((p) => p.id === 'cash'));
});

test('search returns trips for a route sorted by time', async () => {
  const { status, data } = await req(`/trips?${new URLSearchParams({ from: sched.from, to: sched.to, date: TOMORROW })}`);
  assert.equal(status, 200);
  assert.ok(data.trips.length > 0);
  assert.ok(data.trips.every((t) => t.from === sched.from && t.to === sched.to && t.bookable));
  const times = data.trips.map((t) => t.departTime);
  assert.deepEqual(times, [...times].sort());
});

test('trips already departed today are not bookable', async () => {
  const early = SCHEDULES.find((s) => s.departTime <= '08:00');
  const { data } = await req(`/trips/${early.id}?date=${TODAY}`);
  assert.equal(data.trip.bookable, false);
  const r = await req('/bookings', { method: 'POST', body: booking({ scheduleId: early.id, date: TODAY, seats: [] }) });
  assert.equal(r.status, 400);
});

test('booking a seat, then the same seat again conflicts', async () => {
  const r1 = await req('/bookings', { method: 'POST', body: booking() });
  assert.equal(r1.status, 201);
  assert.match(r1.data.booking.code, /^CP[A-Z2-9]{6}$/);
  assert.equal(r1.data.booking.total, sched.price * 2);
  assert.equal(r1.data.booking.phone, '02055551234');
  assert.equal(r1.data.booking.status, 'pending');

  const detail = await req(`/trips/${sched.id}?date=${TOMORROW}`);
  assert.deepEqual(detail.data.takenSeats.sort(), ['S01', 'S02']);
  assert.equal(detail.data.trip.availableSeats, detail.data.trip.totalSeats - 2);

  const r2 = await req('/bookings', { method: 'POST', body: booking({ seats: ['S02', 'S03'] }) });
  assert.equal(r2.status, 409);
  assert.deepEqual(r2.data.seats, ['S02']);
  // ບ່ອນ S03 ຕ້ອງບໍ່ຖືກຈອງເພາະທັງການຈອງລົ້ມເຫຼວ
  const after2 = await req(`/trips/${sched.id}?date=${TOMORROW}`);
  assert.ok(!after2.data.takenSeats.includes('S03'));
});

test('validation rejects bad input', async () => {
  for (const bad of [
    { seats: ['Z99'] },
    { seats: ['S10', 'S11', 'S12', 'S13', 'S14', 'S15', 'S16'] },
    { name: 'x' },
    { phone: 'abc' },
    { email: 'not-an-email' },
    { paymentMethod: 'bitcoin' },
    { date: '2025-01-01' },
    { scheduleId: 'nope' },
  ]) {
    const r = await req('/bookings', { method: 'POST', body: booking({ seats: ['S20'], ...bad }) });
    assert.equal(r.status, 400, JSON.stringify(bad));
  }
});

test('lookup needs the matching phone, and cancel frees seats', async () => {
  const { data } = await req('/bookings', { method: 'POST', body: booking({ seats: ['S05'] }) });
  const code = data.booking.code;
  assert.equal((await req(`/bookings/${code}?phone=0209999999`)).status, 404);
  const ok = await req(`/bookings/${code.toLowerCase()}?phone=02055551234`);
  assert.equal(ok.status, 200);
  assert.equal(ok.data.trip.scheduleId, sched.id);

  const c = await req(`/bookings/${code}/cancel`, { method: 'POST', body: { phone: '02055551234' } });
  assert.equal(c.status, 200);
  assert.equal(c.data.booking.status, 'cancelled');
  const detail = await req(`/trips/${sched.id}?date=${TOMORROW}`);
  assert.ok(!detail.data.takenSeats.includes('S05'));
  // ຈອງບ່ອນເກົ່າໄດ້ອີກ
  assert.equal((await req('/bookings', { method: 'POST', body: booking({ seats: ['S05'] }) })).status, 201);
});

test('admin endpoints require the key and can mark paid', async () => {
  assert.equal((await req('/admin/bookings')).status, 401);
  assert.equal((await req('/admin/bookings', { headers: { 'x-admin-key': 'wrong' } })).status, 401);
  const list = await req(`/admin/bookings?date=${TOMORROW}`, { headers: { 'x-admin-key': ADMIN } });
  assert.equal(list.status, 200);
  const pending = list.data.bookings.find((b) => b.booking.status === 'pending');
  const r = await req(`/admin/bookings/${pending.booking.code}/status`, {
    method: 'POST', body: { status: 'paid' }, headers: { 'x-admin-key': ADMIN },
  });
  assert.equal(r.status, 200);
  assert.equal(r.data.booking.status, 'paid');
  // ລູກຄ້າຍົກເລີກເອງບໍ່ໄດ້ຫຼັງຈ່າຍແລ້ວ
  const c = await req(`/bookings/${pending.booking.code}/cancel`, { method: 'POST', body: { phone: pending.booking.phone } });
  assert.equal(c.status, 400);
});

test('admin is disabled when no key is configured', async () => {
  const app = createApp({ now: () => NOW });
  const s = await new Promise((r) => { const x = app.listen(0, () => r(x)); });
  const res = await fetch(`http://127.0.0.1:${s.address().port}/api/admin/bookings`, { headers: { 'x-admin-key': '' } });
  assert.equal(res.status, 401);
  s.close();
});
