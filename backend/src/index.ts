import dotenv from 'dotenv';
dotenv.config();

import express, { Request, Response } from 'express';
import cors from 'cors';
import jwt from 'jsonwebtoken';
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
const JWT_SECRET = process.env.JWT_SECRET ?? 'twiggy-dev-secret-change-in-production';

app.use(cors({ origin: '*', credentials: true }));
app.use(express.json());

// Commerce API
app.use('/api/auth', authRouter);
app.use('/api/eval', evalRouter);
app.use('/api/restaurants', restaurantsRouter);
app.use('/api/cart', cartRouter);
app.use('/api/orders', ordersRouter);
app.get('/health', (_req: Request, res: Response) =>
  res.json({ status: 'ok', service: 'twiggy-genie', timestamp: new Date().toISOString() })
);

// MCP endpoint — served on the same port at /mcp
app.all('/mcp', async (req: Request, res: Response) => {
  const h = req.headers.authorization;
  if (!h?.startsWith('Bearer ')) {
    res.status(401).json({ jsonrpc: '2.0', error: { code: -32001, message: 'Missing Authorization header' }, id: null });
    return;
  }
  let userId: string;
  try {
    const p = jwt.verify(h.slice(7), JWT_SECRET) as any;
    userId = p.userId;
  } catch {
    res.status(401).json({ jsonrpc: '2.0', error: { code: -32001, message: 'Invalid or expired token' }, id: null });
    return;
  }

  try {
    // Lazy-load MCP SDK to keep startup fast
    const { McpServer } = await import('@modelcontextprotocol/sdk/server/mcp.js' as any);
    const { StreamableHTTPServerTransport } = await import('@modelcontextprotocol/sdk/server/streamableHttp.js' as any);
    const { registerMcpTools } = await import('./mcp-tools');

    const server = new McpServer({ name: 'twiggy-genie', version: '1.0.0' });
    registerMcpTools(server, userId);

    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    res.on('close', () => { transport.close(); server.close(); });

    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (e: any) {
    console.error('[mcp] error:', e?.message);
    if (!res.headersSent) {
      res.status(500).json({ jsonrpc: '2.0', error: { code: -32603, message: 'Internal error' }, id: null });
    }
  }
});

(async () => {
  await openDatabase();
  initSchema();
  seedDatabase();
  startOrderSimulator();
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[twiggy] Running on http://0.0.0.0:${PORT}`);
    console.log(`[twiggy] MCP endpoint: http://0.0.0.0:${PORT}/mcp`);
  });
})();

export default app;
