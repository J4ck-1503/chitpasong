import { createApp } from './src/app.js';

const port = Number(process.env.PORT) || 3000;
const adminKey = process.env.ADMIN_KEY || '';
const app = createApp({
  dbPath: process.env.DB_PATH || 'data/chitpasong.db',
  adminKey,
});

app.listen(port, () => {
  console.log(`ຈິດປະສົງ ຍອດນິຍົມ — ເປີດທີ່ http://localhost:${port}`);
  if (!adminKey) console.warn('ຄຳເຕືອນ: ຍັງບໍ່ໄດ້ຕັ້ງ ADMIN_KEY — ໜ້າຜູ້ດູແລ (/admin) ຈະໃຊ້ບໍ່ໄດ້');
});
