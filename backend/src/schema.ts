import { exec } from './db';

export function initSchema(): void {
  exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      name TEXT,
      address TEXT,
      lat REAL,
      lng REAL,
      diet TEXT DEFAULT 'nonveg',
      allergens TEXT DEFAULT '[]',
      default_budget INTEGER DEFAULT 500,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS restaurants (
      id TEXT PRIMARY KEY,
      name TEXT, city TEXT, cuisine TEXT, description TEXT,
      lat REAL, lng REAL, rating REAL,
      open_hours TEXT, is_open INTEGER, price_band INTEGER
    );

    CREATE TABLE IF NOT EXISTS dishes (
      id TEXT PRIMARY KEY,
      restaurant_id TEXT,
      name TEXT, veg_type TEXT, jain_friendly INTEGER,
      spice_level INTEGER, allergens TEXT,
      price REAL, prep_minutes INTEGER, rating REAL
    );

    CREATE TABLE IF NOT EXISTS carts (
      id TEXT PRIMARY KEY,
      user_id TEXT UNIQUE,
      restaurant_id TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS cart_items (
      id TEXT PRIMARY KEY,
      cart_id TEXT,
      dish_id TEXT,
      quantity INTEGER DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS confirmation_tokens (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      cart_snapshot TEXT,
      total REAL,
      expires_at TEXT,
      used INTEGER DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      restaurant_id TEXT,
      items TEXT,
      total REAL,
      status TEXT DEFAULT 'PLACED',
      delivery_address TEXT,
      placed_at TEXT DEFAULT (datetime('now')),
      estimated_delivery TEXT
    );
  `);
}
