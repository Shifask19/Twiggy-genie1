import dotenv from 'dotenv';
dotenv.config();

import express from 'express';
import cors from 'cors';
import { openDatabase } from './db';
import { initSchema } from './schema';
import { seedDatabase } from './seed';
import { startOrderSimulator } from './simulator';
import authRouter from './routes/auth';
import evalRouter from './routes/eval';
import restaurantsRouter from './routes/restaurants';
import cartRouter from './routes/cart';
import ordersRouter from './routes/orders';

const app = express();
const PORT = parseInt(process.env.PORT ?? '3001', 10);

app.use(cors({ origin: '*', credentials: true }));
app.use(express.json());

app.use('/api/auth', authRouter);
app.use('/api/eval', evalRouter);
app.use('/api/restaurants', restaurantsRouter);
app.use('/api/cart', cartRouter);
app.use('/api/orders', ordersRouter);
app.get('/health', (_req, res) => res.json({ status: 'ok', timestamp: new Date().toISOString() }));

(async () => {
  await openDatabase();
  initSchema();
  seedDatabase();
  startOrderSimulator();
  app.listen(PORT, () => console.log(`[backend] Running on http://localhost:${PORT}`));
})();

export default app;
