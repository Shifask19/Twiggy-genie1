/**
 * start-all.ts — runs both the Commerce API and MCP server in one process.
 * Used for Railway deployment where a single dyno hosts both.
 * Commerce API: PORT (default 3001)
 * MCP Server: MCP_PORT (default 3002)
 */
import dotenv from 'dotenv';
dotenv.config();

import express from 'express';
import cors from 'cors';
import { openDatabase } from './db';
import { initSchema } from './schema';
import { seedDatabase } from './seed';
import { startOrderSimulator } from './simulator';

// Backend routes
import authRouter from './routes/auth';
import evalRouter from './routes/eval';
import restaurantsRouter from './routes/restaurants';
import cartRouter from './routes/cart';
import ordersRouter from './routes/orders';

// MCP
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import jwt from 'jsonwebtoken';
import { get } from './db';

const PORT = parseInt(process.env.PORT ?? '3001', 10);
const JWT_SECRET = process.env.JWT_SECRET ?? 'twiggy-dev-secret-change-in-production';

(async () => {
  await openDatabase();
  initSchema();
  seedDatabase();
  startOrderSimulator();

  const app = express();
  app.use(cors({ origin: '*', credentials: true }));
  app.use(express.json());

  // Commerce API routes
  app.use('/api/auth', authRouter);
  app.use('/api/eval', evalRouter);
  app.use('/api/restaurants', restaurantsRouter);
  app.use('/api/cart', cartRouter);
  app.use('/api/orders', ordersRouter);
  app.get('/health', (_req, res) => res.json({ status: 'ok', timestamp: new Date().toISOString() }));

  // MCP endpoint on same server (different path)
  app.all('/mcp', async (req, res) => {
    const h = req.headers.authorization;
    if (!h?.startsWith('Bearer ')) {
      res.status(401).json({ jsonrpc: '2.0', error: { code: -32001, message: 'Missing Authorization' }, id: null });
      return;
    }
    let userId: string;
    try {
      const p = jwt.verify(h.slice(7), JWT_SECRET) as any;
      userId = p.userId;
    } catch {
      res.status(401).json({ jsonrpc: '2.0', error: { code: -32001, message: 'Invalid token' }, id: null });
      return;
    }

    // Dynamically import MCP tools to avoid circular deps
    const { registerTools } = await import('../mcp/tools');
    const { McpServer: MCP } = await import('@modelcontextprotocol/sdk/server/mcp.js');
    const { StreamableHTTPServerTransport: Transport } = await import('@modelcontextprotocol/sdk/server/streamableHttp.js');

    const server = new MCP({ name: 'twiggy-genie', version: '1.0.0' });
    registerTools(server, userId);
    const transport = new Transport({ sessionIdGenerator: undefined });
    res.on('close', () => { transport.close(); server.close(); });
    try {
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch (e) {
      if (!res.headersSent) res.status(500).json({ jsonrpc: '2.0', error: { code: -32603, message: 'Internal error' }, id: null });
    }
  });

  app.listen(PORT, () => {
    console.log(`[twiggy] Commerce API + MCP running on http://0.0.0.0:${PORT}`);
    console.log(`[twiggy] MCP endpoint: http://0.0.0.0:${PORT}/mcp`);
  });
})();
