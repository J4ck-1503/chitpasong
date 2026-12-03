// ຂໍ້ມູນເລີ່ມຕົ້ນ: ເສັ້ນທາງ, ປະເພດລົດ ແລະ ຕາຕະລາງລົດອອກ.
// ລາຄາ ແລະ ເວລາທັງໝົດແມ່ນຕົວຢ່າງ — ແກ້ໄຂໃຫ້ກົງກັບຂໍ້ມູນຈິງຂອງບໍລິສັດໄດ້ທີ່ນີ້.

// ຮູບແບບບ່ອນນັ່ງ: ແຕ່ລະຊັ້ນ (deck) ມີແຖວ, ແຕ່ລະແຖວເປັນລາຍການເລກບ່ອນນັ່ງ (null = ທາງຍ່າງ)
function grid(prefix, rows, pattern, start = 1) {
  // pattern ເຊັ່ນ [1,0,1,0,1] — 1 = ບ່ອນນັ່ງ, 0 = ທາງຍ່າງ
  const out = [];
  let n = start;
  for (let r = 0; r < rows; r++) {
    out.push(pattern.map((p) => (p ? `${prefix}${String(n++).padStart(2, '0')}` : null)));
  }
  return out;
}

export const BUS_TYPES = {
  sleeper: {
    id: 'sleeper',
    name: 'ລົດນອນ VIP (2 ຊັ້ນ)',
    short: 'ລົດນອນ',
    amenities: ['ແອ', 'ຜ້າຫົ່ມ', 'ນ້ຳດື່ມ', 'WiFi', 'ຫ້ອງນ້ຳ'],
    decks: [
      { name: 'ຊັ້ນລຸ່ມ', rows: grid('A', 6, [1, 0, 1, 0, 1]) },
      { name: 'ຊັ້ນເທິງ', rows: grid('B', 6, [1, 0, 1, 0, 1]) },
    ],
  },
  vip: {
    id: 'vip',
    name: 'ລົດ VIP ບ່ອນນັ່ງ 2+1',
    short: 'VIP',
    amenities: ['ແອ', 'ເບາະເອນໄດ້', 'ນ້ຳດື່ມ', 'ສາກໄຟ USB'],
    decks: [{ name: 'ບ່ອນນັ່ງ', rows: grid('S', 8, [1, 1, 0, 1]) }],
  },
  van: {
    id: 'van',
    name: 'ລົດຕູ້ 15 ບ່ອນ',
    short: 'ລົດຕູ້',
    amenities: ['ແອ', 'ນ້ຳດື່ມ'],
    decks: [{ name: 'ບ່ອນນັ່ງ', rows: grid('V', 5, [1, 1, 1]) }],
  },
};

export function seatList(busTypeId) {
  return BUS_TYPES[busTypeId].decks.flatMap((d) => d.rows.flat().filter(Boolean));
}

export const CITIES = [
  'ນະຄອນຫຼວງວຽງຈັນ',
  'ວັງວຽງ',
  'ຫຼວງພະບາງ',
  'ອຸດົມໄຊ',
  'ໂພນສະຫວັນ',
  'ທ່າແຂກ',
  'ສະຫວັນນະເຂດ',
  'ປາກເຊ',
];

// ເສັ້ນທາງ (ສ້າງທັງສອງທິດທາງອັດຕະໂນມັດ)
const ROUTE_DEFS = [
  { a: 'ນະຄອນຫຼວງວຽງຈັນ', b: 'ວັງວຽງ', km: 150, min: 150, stations: ['ສະຖານີລົດເມສາຍເໜືອ', 'ສະຖານີລົດວັງວຽງ'],
    trips: [['06:30', 'van', 120000], ['09:00', 'van', 120000], ['13:30', 'van', 120000], ['16:00', 'vip', 150000]] },
  { a: 'ນະຄອນຫຼວງວຽງຈັນ', b: 'ຫຼວງພະບາງ', km: 340, min: 420, stations: ['ສະຖານີລົດເມສາຍເໜືອ', 'ສະຖານີລົດສາຍໃຕ້ ຫຼວງພະບາງ'],
    trips: [['07:00', 'vip', 250000], ['09:30', 'van', 220000], ['19:30', 'sleeper', 300000]] },
  { a: 'ນະຄອນຫຼວງວຽງຈັນ', b: 'ອຸດົມໄຊ', km: 580, min: 720, stations: ['ສະຖານີລົດເມສາຍເໜືອ', 'ສະຖານີລົດອຸດົມໄຊ'],
    trips: [['17:00', 'sleeper', 330000]] },
  { a: 'ນະຄອນຫຼວງວຽງຈັນ', b: 'ໂພນສະຫວັນ', km: 400, min: 540, stations: ['ສະຖານີລົດເມສາຍເໜືອ', 'ສະຖານີລົດໂພນສະຫວັນ'],
    trips: [['07:30', 'vip', 230000], ['19:00', 'sleeper', 280000]] },
  { a: 'ນະຄອນຫຼວງວຽງຈັນ', b: 'ທ່າແຂກ', km: 340, min: 360, stations: ['ສະຖານີລົດເມສາຍໃຕ້', 'ສະຖານີລົດທ່າແຂກ'],
    trips: [['08:00', 'vip', 180000], ['13:00', 'vip', 180000]] },
  { a: 'ນະຄອນຫຼວງວຽງຈັນ', b: 'ສະຫວັນນະເຂດ', km: 470, min: 480, stations: ['ສະຖານີລົດເມສາຍໃຕ້', 'ສະຖານີລົດສະຫວັນນະເຂດ'],
    trips: [['08:30', 'vip', 220000], ['20:00', 'sleeper', 260000]] },
  { a: 'ນະຄອນຫຼວງວຽງຈັນ', b: 'ປາກເຊ', km: 670, min: 660, stations: ['ສະຖານີລົດເມສາຍໃຕ້', 'ສະຖານີລົດປາກເຊ (ກມ 2)'],
    trips: [['08:00', 'vip', 280000], ['20:30', 'sleeper', 350000]] },
  { a: 'ຫຼວງພະບາງ', b: 'ວັງວຽງ', km: 190, min: 240, stations: ['ສະຖານີລົດສາຍໃຕ້ ຫຼວງພະບາງ', 'ສະຖານີລົດວັງວຽງ'],
    trips: [['09:00', 'van', 150000], ['14:00', 'van', 150000]] },
];

export const SCHEDULES = [];
ROUTE_DEFS.forEach((r, ri) => {
  for (const [dir, from, to, fromStation, toStation] of [
    ['f', r.a, r.b, r.stations[0], r.stations[1]],
    ['r', r.b, r.a, r.stations[1], r.stations[0]],
  ]) {
    r.trips.forEach(([time, bus, price], ti) => {
      SCHEDULES.push({
        id: `R${ri + 1}${dir}${ti + 1}`,
        from,
        to,
        fromStation,
        toStation,
        departTime: time,
        durationMin: r.min,
        distanceKm: r.km,
        busType: bus,
        price,
      });
    });
  }
});

export const PAYMENT_METHODS = [
  { id: 'bcel_qr', name: 'BCEL One (ສະແກນ QR)', note: 'ສະແກນ QR ແລ້ວສົ່ງສະລິບ — ພະນັກງານຈະຢືນຢັນການຈ່າຍ' },
  { id: 'ldb_qr', name: 'LDB Trust / LaoQR', note: 'ສະແກນ LaoQR ຈາກທະນາຄານໃດກໍໄດ້' },
  { id: 'cash', name: 'ຈ່າຍເງິນສົດທີ່ຄິວລົດ', note: 'ກະລຸນາມາຮອດກ່ອນລົດອອກຢ່າງໜ້ອຍ 30 ນາທີ' },
];

export const MAX_SEATS_PER_BOOKING = 6;
