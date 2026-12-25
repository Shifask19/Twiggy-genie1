/**
 * db.ts — synchronous SQLite wrapper around sql.js
 * sql.js is pure WebAssembly; no native compilation needed.
 */
import path from 'path';
import fs from 'fs';
import initSqlJs, { Database, SqlJsStatic } from 'sql.js';

const DB_PATH = path.resolve(process.env.DB_PATH ?? './data/twiggy.db');

let _sql: SqlJsStatic;
let _db: Database;

/** Must be awaited once at startup before any other DB call. */
export async function openDatabase(): Promise<Database> {
  if (_db) return _db;
  _sql = await initSqlJs();

  const dir = path.dirname(DB_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

  if (fs.existsSync(DB_PATH)) {
    const buf = fs.readFileSync(DB_PATH);
    _db = new _sql.Database(buf);
  } else {
    _db = new _sql.Database();
  }

  // Persist to disk after every mutating operation
  patchForPersistence(_db);
  return _db;
}

/** Flush in-memory DB to disk. */
export function persist(): void {
  if (!_db) return;
  const data = _db.export();
  fs.writeFileSync(DB_PATH, Buffer.from(data));
}

/** Wrap run/exec to auto-persist. */
function patchForPersistence(db: Database): void {
  const origRun = db.run.bind(db);
  db.run = (...args: Parameters<typeof db.run>) => {
    const result = origRun(...args);
    persist();
    return result;
  };
}

export function getDb(): Database {
  if (!_db) throw new Error('Database not initialised — await openDatabase() first');
  return _db;
}

// ── Thin synchronous helpers that mimic better-sqlite3's API ─────────────────

export interface Row { [col: string]: string | number | null | Uint8Array }

/** Execute a SELECT and return all rows as plain objects. */
export function all(sql: string, params: (string | number | null)[] = []): Row[] {
  const db = getDb();
  const stmt = db.prepare(sql);
  stmt.bind(params);
  const rows: Row[] = [];
  while (stmt.step()) rows.push(stmt.getAsObject() as Row);
  stmt.free();
  return rows;
}

/** Execute a SELECT and return the first row or undefined. */
export function get(sql: string, params: (string | number | null)[] = []): Row | undefined {
  return all(sql, params)[0];
}

/** Execute an INSERT/UPDATE/DELETE. Returns the DB instance. */
export function run(sql: string, params: (string | number | null)[] = []): void {
  const db = getDb();
  db.run(sql, params);
}

/** Execute raw DDL/multi-statement SQL. */
export function exec(sql: string): void {
  const db = getDb();
  db.run(sql);
}
