import dotenv from 'dotenv';
dotenv.config();

import express, { Request, Response } from 'express';
import cors from 'cors';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { verifyToken } from './auth';
import { registerTools } from './tools';

const app = express();
const PORT = parseInt(process.env.PORT ?? '3002', 10);

app.use(cors({ origin: '*', credentials: true }));
app.use(express.json());

app.get('/health', (_req: Request, res: Response) => {
  res.json({ status: 'ok', service: 'twiggy-mcp', timestamp: new Date().toISOString() });
});

app.all('/mcp', async (req: Request, res: Response) => {
  const h = req.headers.authorization;
  if (!h?.startsWith('Bearer ')) {
    res.status(401).json({ jsonrpc: '2.0', error: { code: -32001, message: 'Missing Authorization header' }, id: null });
    return;
  }
  let userId: string;
  try {
    const p = verifyToken(h.slice(7));
    userId = p.userId;
  } catch {
    res.status(401).json({ jsonrpc: '2.0', error: { code: -32001, message: 'Invalid or expired token' }, id: null });
    return;
  }

  const server = new McpServer({ name: 'twiggy-genie', version: '1.0.0' });
  registerTools(server, userId);

  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  res.on('close', () => { transport.close(); server.close(); });

  try {
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (e) {
    console.error('[mcp] error:', e);
    if (!res.headersSent) res.status(500).json({ jsonrpc: '2.0', error: { code: -32603, message: 'Internal error' }, id: null });
  }
});

app.listen(PORT, () => {
  console.log(`[mcp] Running at http://localhost:${PORT}/mcp`);
  console.log(`[mcp] DB path: ${process.env.DB_PATH ?? '../backend/data/twiggy.db'}`);
});
