/**
 * Shared read-only view of the backend's sql.js database file.
 * The MCP server opens the same DB file the backend writes.
 * We reload from disk on each request to stay fresh (file is small).
 */
import path from 'path';
import fs from 'fs';
import initSqlJs, { Database, SqlJsStatic } from 'sql.js';

const DB_PATH = path.resolve(process.env.DB_PATH ?? '../backend/data/twiggy.db');

let _sql: SqlJsStatic | null = null;

export async function getDb(): Promise<Database> {
  if (!_sql) _sql = await initSqlJs();
  if (!fs.existsSync(DB_PATH)) throw new Error(`DB not found at ${DB_PATH} — start backend first`);
  const buf = fs.readFileSync(DB_PATH);
  return new _sql.Database(buf);
}

export function persistDb(db: Database): void {
  const data = db.export();
  const dir = path.dirname(DB_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(DB_PATH, Buffer.from(data));
}

export type Row = { [col: string]: string | number | null | Uint8Array };

export function dbAll(db: Database, sql: string, params: any[] = []): Row[] {
  const stmt = db.prepare(sql);
  stmt.bind(params);
  const rows: Row[] = [];
  while (stmt.step()) rows.push(stmt.getAsObject() as Row);
  stmt.free();
  return rows;
}

export function dbGet(db: Database, sql: string, params: any[] = []): Row | undefined {
  return dbAll(db, sql, params)[0];
}

export function dbRun(db: Database, sql: string, params: any[] = []): void {
  db.run(sql, params);
  persistDb(db);
}
