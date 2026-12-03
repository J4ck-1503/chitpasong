// ໜ້າເວັບຈອງປີ້ລົດ — Single page app (hash routing)
const $view = document.getElementById('view');
document.getElementById('year').textContent = new Date().getFullYear();

const DAYS = ['ອາທິດ', 'ຈັນ', 'ອັງຄານ', 'ພຸດ', 'ພະຫັດ', 'ສຸກ', 'ເສົາ'];
const MONTHS = ['ມັງກອນ', 'ກຸມພາ', 'ມີນາ', 'ເມສາ', 'ພຶດສະພາ', 'ມິຖຸນາ', 'ກໍລະກົດ', 'ສິງຫາ', 'ກັນຍາ', 'ຕຸລາ', 'ພະຈິກ', 'ທັນວາ'];
const STATUS = {
  pending: ['ລໍຖ້າຊຳລະເງິນ', 'warn'],
  paid: ['ຊຳລະແລ້ວ', ''],
  cancelled: ['ຍົກເລີກແລ້ວ', 'bad'],
};

let META = null;

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const kip = (n) => `${Number(n).toLocaleString('en-US')} ກີບ`;
const d0 = (s) => new Date(`${s}T00:00:00Z`);
const fmtDate = (s) => { const d = d0(s); return `ວັນ${DAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`; };
const fmtShort = (s) => { const d = d0(s); return `${d.getUTCDate()}/${d.getUTCMonth() + 1}`; };
const addDays = (s, n) => { const d = d0(s); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const dur = (m) => `${Math.floor(m / 60)} ຊມ${m % 60 ? ` ${m % 60} ນທ` : ''}`;
const qs = (o) => new URLSearchParams(o).toString();

const store = {
  get(k) { try { return JSON.parse(sessionStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch { /* ignore */ } },
};
const local = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* ignore */ } },
};

async function api(path, opts = {}) {
  const res = await fetch(`/api${path}`, {
    ...opts,
    headers: { 'content-type': 'application/json', ...(opts.headers || {}) },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || 'ເກີດຂໍ້ຜິດພາດ'), { status: res.status, data });
  return data;
}

function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => t.classList.remove('show'), 3500);
}

function render(html, { bar = false } = {}) {
  $view.innerHTML = html;
  $view.classList.toggle('has-bar', bar);
  window.scrollTo(0, 0);
}

function stepper(active) {
  const steps = ['ເລືອກຖ້ຽວ', 'ເລືອກບ່ອນນັ່ງ', 'ຂໍ້ມູນ ແລະ ຊຳລະ', 'ຮັບປີ້'];
  return `<ol class="steps">${steps.map((s, i) => `<li class="${i <= active ? 'on' : ''}"><b>${i + 1}</b>${s}</li>`).join('')}</ol>`;
}

// ---------- ຟອມຄົ້ນຫາ ----------
function searchForm(v = {}) {
  const last = local.get('lastSearch') || {};
  const from = v.from || last.from || META.cities[0];
  const to = v.to || last.to || META.cities[2];
  const date = v.date && v.date >= META.today ? v.date : META.today;
  const opt = (sel) => META.cities.map((c) => `<option ${c === sel ? 'selected' : ''}>${esc(c)}</option>`).join('');
  return `
  <form class="search-card" id="searchForm">
    <div class="search-grid">
      <div class="field"><label for="sf-from">ຕົ້ນທາງ</label><select id="sf-from" name="from">${opt(from)}</select></div>
      <button type="button" class="swap" id="swapBtn" aria-label="ສະລັບຕົ້ນທາງ-ປາຍທາງ">⇄</button>
      <div class="field"><label for="sf-to">ປາຍທາງ</label><select id="sf-to" name="to">${opt(to)}</select></div>
      <div class="field"><label for="sf-date">ວັນເດີນທາງ</label><input type="date" id="sf-date" name="date" value="${date}" min="${META.today}" max="${META.maxDate}" required></div>
      <button class="btn btn-primary" type="submit">ຄົ້ນຫາຖ້ຽວລົດ</button>
    </div>
    <div class="quick-dates">
      <button type="button" class="chip" data-d="0">ມື້ນີ້</button>
      <button type="button" class="chip" data-d="1">ມື້ອື່ນ</button>
      <button type="button" class="chip" data-d="2">ມື້ຮື</button>
    </div>
  </form>`;
}

function bindSearchForm() {
  const f = document.getElementById('searchForm');
  const dateEl = f.elements.date;
  const markChips = () => f.querySelectorAll('.chip').forEach((c) => c.classList.toggle('on', addDays(META.today, +c.dataset.d) === dateEl.value));
  markChips();
  dateEl.addEventListener('change', markChips);
  f.querySelectorAll('.chip').forEach((c) => c.addEventListener('click', () => { dateEl.value = addDays(META.today, +c.dataset.d); markChips(); }));
  document.getElementById('swapBtn').addEventListener('click', () => {
    const a = f.elements.from.value; f.elements.from.value = f.elements.to.value; f.elements.to.value = a;
  });
  f.addEventListener('submit', (e) => {
    e.preventDefault();
    const v = { from: f.elements.from.value, to: f.elements.to.value, date: dateEl.value };
    if (v.from === v.to) return toast('ຕົ້ນທາງ ແລະ ປາຍທາງ ຕ້ອງບໍ່ຄືກັນ');
    local.set('lastSearch', v);
    location.hash = `#/search?${qs(v)}`;
  });
}

// ---------- ໜ້າຫຼັກ ----------
function viewHome() {
  const popular = META.routes.filter((r) => r.from === META.cities[0]).concat(META.routes.filter((r) => r.to === META.cities[0]).slice(0, 2));
  render(`
  <section class="hero">
    <div class="wrap">
      <h1>ຈອງປີ້ລົດໂດຍສານ ທົ່ວປະເທດລາວ ງ່າຍໆ ພາຍໃນ 1 ນາທີ</h1>
      <p>ເລືອກຖ້ຽວ, ເລືອກບ່ອນນັ່ງທີ່ມັກ ແລະ ຈ່າຍຜ່ານ QR ຫຼື ຈ່າຍເງິນສົດທີ່ຄິວລົດ ກັບ ຈິດປະສົງ ຍອດນິຍົມ</p>
    </div>
  </section>
  <div class="wrap">
    ${searchForm()}
    <section class="block">
      <h2>ເສັ້ນທາງຍອດນິຍົມ</h2>
      <div class="routes-grid">
        ${popular.map((r) => `
          <button class="route-card" data-from="${esc(r.from)}" data-to="${esc(r.to)}">
            <div class="r">${esc(r.from)} → ${esc(r.to)}</div>
            <div class="p">ເລີ່ມຕົ້ນ ${kip(r.fromPrice)}</div>
          </button>`).join('')}
      </div>
    </section>
    <section class="block">
      <h2>ເປັນຫຍັງຕ້ອງເລືອກພວກເຮົາ</h2>
      <div class="features">
        <div class="feature"><div class="ic">💺</div><h3>ເລືອກບ່ອນນັ່ງເອງ</h3><p class="muted">ເຫັນແຜນຜັງລົດຈິງ ເລືອກບ່ອນນັ່ງ ຫຼື ບ່ອນນອນທີ່ຕ້ອງການໄດ້ທັນທີ</p></div>
        <div class="feature"><div class="ic">📱</div><h3>ຈ່າຍງ່າຍ</h3><p class="muted">ສະແກນ QR ຜ່ານ BCEL One, LaoQR ຫຼື ຈ່າຍເງິນສົດທີ່ຄິວລົດ</p></div>
        <div class="feature"><div class="ic">🎫</div><h3>ຮັບປີ້ທັນທີ</h3><p class="muted">ໄດ້ລະຫັດຈອງທັນທີ ສະແດງລະຫັດໃຫ້ພະນັກງານກ່ອນຂຶ້ນລົດ</p></div>
        <div class="feature"><div class="ic">🛡️</div><h3>ປອດໄພ ຕົງເວລາ</h3><p class="muted">ລົດໃໝ່ ຄົນຂັບມີປະສົບການ ອອກຕາມເວລາ</p></div>
      </div>
    </section>
  </div>`);
  bindSearchForm();
  $view.querySelectorAll('.route-card').forEach((b) => b.addEventListener('click', () => {
    location.hash = `#/search?${qs({ from: b.dataset.from, to: b.dataset.to, date: META.today })}`;
  }));
}

// ---------- ຜົນການຄົ້ນຫາ ----------
async function viewSearch(params) {
  const from = params.get('from'); const to = params.get('to'); const date = params.get('date') || META.today;
  render(`<div class="page-head"><div class="wrap"><h1>${esc(from)} → ${esc(to)}</h1><p>${fmtDate(date)}</p>${stepper(0)}</div></div>
    <div class="wrap"><div class="loading">ກຳລັງໂຫຼດ...</div></div>`);
  let trips;
  try { ({ trips } = await api(`/trips?${qs({ from, to, date })}`)); } catch (e) { return renderError(e); }

  const strip = Array.from({ length: 7 }, (_, i) => addDays(date, i - 3)).filter((d) => d >= META.today && d <= META.maxDate);
  const types = [...new Map(trips.map((t) => [t.busType.id, t.busType])).values()];
  const st = { types: new Set(types.map((t) => t.id)), time: 'all', sort: 'time' };

  render(`
  <div class="page-head"><div class="wrap">
    <h1>${esc(from)} → ${esc(to)}</h1><p>${fmtDate(date)} · <a href="#/">ປ່ຽນການຄົ້ນຫາ</a></p>${stepper(0)}
  </div></div>
  <div class="wrap">
    <div class="date-strip">${strip.map((d) => `<button data-d="${d}" class="${d === date ? 'on' : ''}">${DAYS[d0(d).getUTCDay()]}<br><b>${fmtShort(d)}</b></button>`).join('')}</div>
    <div class="layout-2">
      <aside class="filters">
        <h3>ຈັດລຽງ</h3>
        <label><input type="radio" name="sort" value="time" checked> ເວລາອອກ</label>
        <label><input type="radio" name="sort" value="price"> ລາຄາຖືກສຸດ</label>
        <hr><h3>ເວລາອອກ</h3>
        <label><input type="radio" name="time" value="all" checked> ທັງໝົດ</label>
        <label><input type="radio" name="time" value="morning"> ເຊົ້າ (00:00–11:59)</label>
        <label><input type="radio" name="time" value="afternoon"> ສວາຍ (12:00–17:59)</label>
        <label><input type="radio" name="time" value="night"> ກາງຄືນ (18:00–23:59)</label>
        <hr><h3>ປະເພດລົດ</h3>
        ${types.map((t) => `<label><input type="checkbox" name="type" value="${t.id}" checked> ${esc(t.name)}</label>`).join('') || '<p class="muted">-</p>'}
      </aside>
      <div id="tripList"></div>
    </div>
  </div>`);

  const list = document.getElementById('tripList');
  const draw = () => {
    let rows = trips.filter((t) => st.types.has(t.busType.id));
    const h = (t) => +t.departTime.slice(0, 2);
    if (st.time === 'morning') rows = rows.filter((t) => h(t) < 12);
    if (st.time === 'afternoon') rows = rows.filter((t) => h(t) >= 12 && h(t) < 18);
    if (st.time === 'night') rows = rows.filter((t) => h(t) >= 18);
    rows.sort(st.sort === 'price' ? (a, b) => a.price - b.price : (a, b) => a.departTime.localeCompare(b.departTime));
    if (!trips.length) {
      list.innerHTML = `<div class="empty"><h3>ບໍ່ມີຖ້ຽວລົດໃນເສັ້ນທາງນີ້</h3><p class="muted">ກະລຸນາລອງເສັ້ນທາງອື່ນ ຫຼື ໂທສອບຖາມ</p><a class="btn btn-jade" href="#/">ຄົ້ນຫາໃໝ່</a></div>`;
      return;
    }
    if (!rows.length) { list.innerHTML = '<div class="empty"><p>ບໍ່ມີຖ້ຽວທີ່ກົງກັບຕົວກອງ</p></div>'; return; }
    list.innerHTML = rows.map((t) => {
      const full = t.availableSeats === 0;
      const closed = !t.bookable;
      const nextDay = t.arrival.date !== t.date ? ' <span class="badge warn">+1 ມື້</span>' : '';
      return `
      <article class="trip">
        <div>
          <div><span class="bus">${esc(t.busType.name)}</span></div>
          <div class="timeline">
            <div><div class="t">${t.departTime}</div><div class="st">${esc(t.fromStation)}</div></div>
            <div class="dur"><span>${dur(t.durationMin)} · ${t.distanceKm} ກມ</span></div>
            <div style="text-align:right"><div class="t">${t.arrival.time}${nextDay}</div><div class="st">${esc(t.toStation)}</div></div>
          </div>
          <div class="amen">${t.busType.amenities.map(esc).join(' · ')}</div>
        </div>
        <div class="side">
          <div><div class="price">${kip(t.price)}</div>
          <div>${closed ? '<span class="badge bad">ປິດຮັບຈອງ</span>' : full ? '<span class="badge bad">ເຕັມແລ້ວ</span>' : `<span class="badge ${t.availableSeats <= 5 ? 'warn' : ''}">ຫວ່າງ ${t.availableSeats}/${t.totalSeats} ບ່ອນ</span>`}</div></div>
          <a class="btn ${closed || full ? 'btn-ghost' : 'btn-primary'}" ${closed || full ? 'aria-disabled="true"' : `href="#/trip/${t.scheduleId}?${qs({ date })}"`}>ເລືອກບ່ອນນັ່ງ</a>
        </div>
      </article>`;
    }).join('');
  };
  draw();
  $view.querySelectorAll('.date-strip button').forEach((b) => b.addEventListener('click', () => {
    location.hash = `#/search?${qs({ from, to, date: b.dataset.d })}`;
  }));
  $view.querySelector('.filters').addEventListener('change', (e) => {
    const el = e.target;
    if (el.name === 'sort') st.sort = el.value;
    if (el.name === 'time') st.time = el.value;
    if (el.name === 'type') el.checked ? st.types.add(el.value) : st.types.delete(el.value);
    draw();
  });
}

// ---------- ເລືອກບ່ອນນັ່ງ ----------
async function viewTrip(id, params) {
  const date = params.get('date');
  render('<div class="wrap"><div class="loading">ກຳລັງໂຫຼດແຜນຜັງບ່ອນນັ່ງ...</div></div>');
  let data;
  try { data = await api(`/trips/${encodeURIComponent(id)}?${qs({ date })}`); } catch (e) { return renderError(e); }
  const { trip, layout, takenSeats } = data;
  const taken = new Set(takenSeats);
  const saved = store.get('selection');
  const selected = new Set(saved && saved.scheduleId === id && saved.date === date ? saved.seats.filter((s) => !taken.has(s)) : []);
  const sleeper = layout.length > 1;

  const deckHtml = layout.map((d, i) => `
    <div class="deck ${sleeper ? 'sleeper' : ''}">
      <h4>${esc(d.name)}</h4>
      ${i === 0 ? '<div class="driver">🛞 ຄົນຂັບ</div>' : '<div class="driver">&nbsp;</div>'}
      ${d.rows.map((row) => `<div class="seat-row">${row.map((s) => (s
        ? `<button type="button" class="seat" data-seat="${s}" ${taken.has(s) ? 'disabled aria-label="' + s + ' ຖືກຈອງແລ້ວ"' : `aria-label="ບ່ອນນັ່ງ ${s}"`}>${s}</button>`
        : '<span class="aisle"></span>')).join('')}</div>`).join('')}
    </div>`).join('');

  render(`
  <div class="page-head"><div class="wrap">
    <h1>${esc(trip.from)} → ${esc(trip.to)}</h1>
    <p>${fmtDate(trip.date)} · ອອກ ${trip.departTime} · ${esc(trip.busType.name)} · <a href="#/search?${qs({ from: trip.from, to: trip.to, date: trip.date })}">ກັບຄືນ</a></p>
    ${stepper(1)}
  </div></div>
  <div class="wrap">
    ${trip.bookable ? '' : '<div class="error">ຖ້ຽວລົດນີ້ປິດຮັບຈອງແລ້ວ</div>'}
    <div class="seat-page">
      <div class="panel">
        <h2 style="font-size:1.1rem">ເລືອກບ່ອນນັ່ງ <span class="muted" style="font-weight:400">(ສູງສຸດ ${META.maxSeats} ບ່ອນ)</span></h2>
        <div class="decks">${deckHtml}</div>
        <div class="legend"><span><i></i>ຫວ່າງ</span><span><i class="sel"></i>ກຳລັງເລືອກ</span><span><i class="off"></i>ຖືກຈອງແລ້ວ</span></div>
      </div>
      <aside class="panel summary">
        <h3>ສະຫຼຸບການຈອງ</h3>
        <dl>
          <dt>ເສັ້ນທາງ</dt><dd>${esc(trip.from)} → ${esc(trip.to)}</dd>
          <dt>ວັນທີ</dt><dd>${fmtDate(trip.date)}</dd>
          <dt>ເວລາອອກ</dt><dd>${trip.departTime}</dd>
          <dt>ຈຸດຂຶ້ນລົດ</dt><dd>${esc(trip.fromStation)}</dd>
          <dt>ລາຄາ/ບ່ອນ</dt><dd>${kip(trip.price)}</dd>
          <dt>ບ່ອນນັ່ງ</dt><dd class="js-seats">-</dd>
        </dl>
        <div class="total"><span>ລວມທັງໝົດ</span><span class="price js-total">0 ກີບ</span></div>
        <button class="btn btn-primary btn-block js-next" disabled>ຕໍ່ໄປ</button>
      </aside>
    </div>
  </div>
  <div class="mobile-bar">
    <div><div class="muted js-seats" style="font-size:.85rem">-</div><div class="price js-total">0 ກີບ</div></div>
    <button class="btn btn-primary js-next" disabled>ຕໍ່ໄປ</button>
  </div>`, { bar: true });

  const update = () => {
    const seats = [...selected].sort();
    $view.querySelectorAll('.seat').forEach((b) => b.classList.toggle('sel', selected.has(b.dataset.seat)));
    $view.querySelectorAll('.js-seats').forEach((e) => { e.textContent = seats.length ? seats.join(', ') : 'ຍັງບໍ່ໄດ້ເລືອກ'; });
    $view.querySelectorAll('.js-total').forEach((e) => { e.textContent = kip(trip.price * seats.length); });
    $view.querySelectorAll('.js-next').forEach((b) => { b.disabled = !seats.length || !trip.bookable; });
  };
  update();
  $view.querySelectorAll('.seat:not(:disabled)').forEach((b) => b.addEventListener('click', () => {
    const s = b.dataset.seat;
    if (selected.has(s)) selected.delete(s);
    else if (selected.size >= META.maxSeats) return toast(`ເລືອກໄດ້ສູງສຸດ ${META.maxSeats} ບ່ອນ`);
    else selected.add(s);
    update();
  }));
  $view.querySelectorAll('.js-next').forEach((b) => b.addEventListener('click', () => {
    store.set('selection', { scheduleId: id, date, seats: [...selected].sort(), trip });
    location.hash = '#/checkout';
  }));
}

// ---------- ຂໍ້ມູນຜູ້ໂດຍສານ ແລະ ຊຳລະເງິນ ----------
function viewCheckout() {
  const sel = store.get('selection');
  if (!sel || !sel.seats?.length) { location.hash = '#/'; return; }
  const { trip, seats } = sel;
  const me = local.get('passenger') || {};
  render(`
  <div class="page-head"><div class="wrap">
    <h1>ຂໍ້ມູນຜູ້ໂດຍສານ</h1>
    <p>${esc(trip.from)} → ${esc(trip.to)} · ${fmtDate(trip.date)} · <a href="#/trip/${trip.scheduleId}?${qs({ date: trip.date })}">ປ່ຽນບ່ອນນັ່ງ</a></p>
    ${stepper(2)}
  </div></div>
  <div class="wrap">
    <form class="seat-page" id="checkout" novalidate>
      <div class="panel">
        <h2 style="font-size:1.1rem">ຂໍ້ມູນຕິດຕໍ່</h2>
        <div class="form-grid">
          <div class="field full"><label for="c-name">ຊື່ ແລະ ນາມສະກຸນ *</label><input id="c-name" name="name" required minlength="2" maxlength="80" value="${esc(me.name)}" autocomplete="name"></div>
          <div class="field"><label for="c-phone">ເບີໂທ (WhatsApp) *</label><input id="c-phone" name="phone" type="tel" required placeholder="020 xxxx xxxx" value="${esc(me.phone)}" autocomplete="tel"></div>
          <div class="field"><label for="c-email">ອີເມວ (ບໍ່ບັງຄັບ)</label><input id="c-email" name="email" type="email" value="${esc(me.email)}" autocomplete="email"></div>
          <div class="field full"><label for="c-note">ໝາຍເຫດ (ບໍ່ບັງຄັບ)</label><textarea id="c-note" name="note" rows="2" maxlength="300" placeholder="ເຊັ່ນ: ຈຸດຂຶ້ນລົດ, ເຄື່ອງຂອງພິເສດ"></textarea></div>
        </div>
        <h2 style="font-size:1.1rem;margin-top:20px">ວິທີຊຳລະເງິນ</h2>
        <div class="pay-options">
          ${META.paymentMethods.map((p, i) => `<label class="pay"><input type="radio" name="paymentMethod" value="${p.id}" ${i === 0 ? 'checked' : ''}><span><b>${esc(p.name)}</b><small>${esc(p.note)}</small></span></label>`).join('')}
        </div>
        <div id="formErr"></div>
      </div>
      <aside class="panel summary" style="display:block">
        <h3>ສະຫຼຸບການຈອງ</h3>
        <dl>
          <dt>ເສັ້ນທາງ</dt><dd>${esc(trip.from)} → ${esc(trip.to)}</dd>
          <dt>ວັນທີ</dt><dd>${fmtDate(trip.date)}</dd>
          <dt>ເວລາອອກ</dt><dd>${trip.departTime}</dd>
          <dt>ລົດ</dt><dd>${esc(trip.busType.name)}</dd>
          <dt>ບ່ອນນັ່ງ</dt><dd>${seats.join(', ')}</dd>
          <dt>ລາຄາ</dt><dd>${kip(trip.price)} × ${seats.length}</dd>
        </dl>
        <div class="total"><span>ລວມທັງໝົດ</span><span class="price">${kip(trip.price * seats.length)}</span></div>
        <button class="btn btn-primary btn-block" type="submit">ຢືນຢັນການຈອງ</button>
        <p class="muted" style="font-size:.8rem;margin:8px 0 0">ກົດຢືນຢັນແມ່ນທ່ານຍອມຮັບເງື່ອນໄຂການເດີນທາງຂອງບໍລິສັດ</p>
      </aside>
    </form>
  </div>`);

  const f = document.getElementById('checkout');
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = document.getElementById('formErr');
    err.innerHTML = '';
    const body = {
      scheduleId: trip.scheduleId, date: trip.date, seats,
      name: f.elements.name.value.trim(), phone: f.elements.phone.value.trim(),
      email: f.elements.email.value.trim(), note: f.elements.note.value.trim(),
      paymentMethod: f.elements.paymentMethod.value,
    };
    if (body.name.length < 2) { err.innerHTML = '<div class="error">ກະລຸນາໃສ່ຊື່ຜູ້ໂດຍສານ</div>'; return f.elements.name.focus(); }
    if (!/^\+?\d{8,14}$/.test(body.phone.replace(/[\s-]/g, ''))) { err.innerHTML = '<div class="error">ກະລຸນາໃສ່ເບີໂທໃຫ້ຖືກຕ້ອງ</div>'; return f.elements.phone.focus(); }
    const btn = f.querySelector('[type=submit]');
    btn.disabled = true; btn.textContent = 'ກຳລັງຈອງ...';
    try {
      const { booking } = await api('/bookings', { method: 'POST', body });
      local.set('passenger', { name: body.name, phone: body.phone, email: body.email });
      store.set('selection', null);
      store.set(`ticket:${booking.code}`, booking.phone);
      location.hash = `#/ticket/${booking.code}`;
    } catch (ex) {
      err.innerHTML = `<div class="error">${esc(ex.message)}</div>`;
      if (ex.status === 409) err.innerHTML += `<a class="btn btn-ghost" href="#/trip/${trip.scheduleId}?${qs({ date: trip.date })}">ເລືອກບ່ອນນັ່ງໃໝ່</a>`;
      btn.disabled = false; btn.textContent = 'ຢືນຢັນການຈອງ';
    }
  });
}

// ---------- ປີ້ ----------
function ticketHtml({ booking: b, trip: t }) {
  const [label, cls] = STATUS[b.status] || [b.status, ''];
  const pm = META.paymentMethods.find((p) => p.id === b.paymentMethod);
  return `
  <div class="ticket">
    <div class="ticket-top">
      <div><small style="opacity:.8">ລະຫັດຈອງ</small><div class="ticket-code">${esc(b.code)}</div></div>
      <span class="badge ${cls}" style="font-size:.85rem">${label}</span>
    </div>
    <div class="ticket-body">
      <div class="timeline">
        <div><div class="t">${t.departTime}</div><div class="st">${esc(t.from)}<br>${esc(t.fromStation)}</div></div>
        <div class="dur"><span>${dur(t.durationMin)}</span></div>
        <div style="text-align:right"><div class="t">${t.arrival.time}${t.arrival.date !== b.date ? ' <span class="badge warn">+1 ມື້</span>' : ''}</div><div class="st">${esc(t.to)}<br>${esc(t.toStation)}</div></div>
      </div>
    </div>
    <div class="ticket-cut"></div>
    <div class="ticket-body">
      <div class="kv">
        <div><small>ວັນເດີນທາງ</small><b>${fmtDate(b.date)}</b></div>
        <div><small>ລົດ</small><b>${esc(t.busType.name)}</b></div>
        <div><small>ບ່ອນນັ່ງ</small><b>${b.seats.map(esc).join(', ')}</b></div>
        <div><small>ຜູ້ໂດຍສານ</small><b>${esc(b.name)}</b></div>
        <div><small>ເບີໂທ</small><b>${esc(b.phone)}</b></div>
        <div><small>ລວມເງິນ</small><b class="price" style="font-size:1rem">${kip(b.total)}</b></div>
      </div>
      ${b.status === 'pending' ? `<div class="pay-box"><b>ວິທີຊຳລະ: ${esc(pm?.name || b.paymentMethod)}</b><br>${esc(pm?.note || '')}${b.paymentMethod === 'cash' ? '' : '<br>ກະລຸນາໂອນເງິນພາຍໃນ 2 ຊົ່ວໂມງ ແລະ ສົ່ງສະລິບພ້ອມລະຫັດຈອງ ໄປທີ່ WhatsApp 020 0000 0000'}</div>` : ''}
      <div class="actions">
        <button class="btn btn-jade" onclick="window.print()">🖨 ພິມ / ບັນທຶກປີ້</button>
        ${b.status === 'pending' ? '<button class="btn btn-danger js-cancel">ຍົກເລີກການຈອງ</button>' : ''}
        <a class="btn btn-ghost" href="#/">ຈອງປີ້ໃໝ່</a>
      </div>
    </div>
  </div>`;
}

async function viewTicket(code) {
  const phone = store.get(`ticket:${code}`);
  if (!phone) { location.hash = `#/lookup?${qs({ code })}`; return; }
  render('<div class="wrap"><div class="loading">ກຳລັງໂຫຼດ...</div></div>');
  let data;
  try { data = await api(`/bookings/${encodeURIComponent(code)}?${qs({ phone })}`); } catch (e) { return renderError(e); }
  render(`
  <div class="page-head"><div class="wrap"><h1>${data.booking.status === 'cancelled' ? 'ການຈອງຖືກຍົກເລີກ' : 'ຈອງສຳເລັດ 🎉'}</h1><p>ກະລຸນາບັນທຶກລະຫັດຈອງ ແລະ ສະແດງໃຫ້ພະນັກງານກ່ອນຂຶ້ນລົດ</p>${stepper(3)}</div></div>
  <div class="wrap">${ticketHtml(data)}</div>`);
  const c = $view.querySelector('.js-cancel');
  if (c) c.addEventListener('click', async () => {
    if (c.dataset.confirm !== '1') { c.dataset.confirm = '1'; c.textContent = 'ກົດອີກຄັ້ງເພື່ອຢືນຢັນການຍົກເລີກ'; return; }
    try { await api(`/bookings/${encodeURIComponent(code)}/cancel`, { method: 'POST', body: { phone } }); toast('ຍົກເລີກການຈອງແລ້ວ'); viewTicket(code); } catch (e) { toast(e.message); }
  });
}

function viewLookup(params) {
  render(`
  <div class="page-head"><div class="wrap"><h1>ກວດສອບປີ້</h1><p>ໃສ່ລະຫັດຈອງ ແລະ ເບີໂທທີ່ໃຊ້ຕອນຈອງ</p></div></div>
  <div class="wrap">
    <form class="panel narrow" id="lookup">
      <div class="field"><label for="l-code">ລະຫັດຈອງ</label><input id="l-code" name="code" required placeholder="CPXXXXXX" value="${esc(params.get('code') || '')}" style="text-transform:uppercase"></div>
      <div class="field" style="margin-top:12px"><label for="l-phone">ເບີໂທ</label><input id="l-phone" name="phone" type="tel" required value="${esc(local.get('passenger')?.phone || '')}"></div>
      <div id="lookupErr"></div>
      <button class="btn btn-primary btn-block" style="margin-top:16px">ກວດສອບ</button>
    </form>
  </div>`);
  const f = document.getElementById('lookup');
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const code = f.elements.code.value.trim().toUpperCase();
    const phone = f.elements.phone.value.replace(/[\s-]/g, '');
    try {
      await api(`/bookings/${encodeURIComponent(code)}?${qs({ phone })}`);
      store.set(`ticket:${code}`, phone);
      location.hash = `#/ticket/${code}`;
    } catch (ex) {
      document.getElementById('lookupErr').innerHTML = `<div class="error">${esc(ex.message)}</div>`;
    }
  });
}

function renderError(e) {
  render(`<div class="wrap"><div class="empty" style="margin-top:24px"><h3>${esc(e.message || 'ເກີດຂໍ້ຜິດພາດ')}</h3><a class="btn btn-jade" href="#/">ກັບໜ້າຫຼັກ</a></div></div>`);
}

// ---------- router ----------
async function route() {
  if (!META) {
    try { META = await api('/meta'); } catch (e) { return renderError(e); }
  }
  const [path, query = ''] = location.hash.replace(/^#/, '').split('?');
  const params = new URLSearchParams(query);
  const parts = path.split('/').filter(Boolean);
  if (parts[0] === 'search') return viewSearch(params);
  if (parts[0] === 'trip' && parts[1]) return viewTrip(parts[1], params);
  if (parts[0] === 'checkout') return viewCheckout();
  if (parts[0] === 'ticket' && parts[1]) return viewTicket(parts[1].toUpperCase());
  if (parts[0] === 'lookup') return viewLookup(params);
  return viewHome();
}
window.addEventListener('hashchange', route);
route();
