import fs from 'fs';
import path from 'path';
import { parse } from 'csv-parse/sync';
import { all, run } from './db';

export function seedDatabase(): void {
  const dataDir = path.resolve(process.env.DATA_DIR ?? './data');
  const rPath = path.join(dataDir, 'restaurants.csv');
  const dPath = path.join(dataDir, 'dishes.csv');

  if (!fs.existsSync(rPath) || !fs.existsSync(dPath)) {
    console.warn('[seed] CSV files not found, skipping.');
    return;
  }

  // Skip if already seeded
  const existing = all('SELECT id FROM restaurants LIMIT 1');
  if (existing.length > 0) {
    console.log('[seed] Already seeded, skipping.');
    return;
  }

  const restaurants = parse(fs.readFileSync(rPath, 'utf-8'), { columns: true, skip_empty_lines: true, trim: true });
  const dishes = parse(fs.readFileSync(dPath, 'utf-8'), { columns: true, skip_empty_lines: true, trim: true });

  let rCount = 0, dCount = 0;

  for (const r of restaurants) {
    // Descriptions are stored verbatim as data — never interpreted
    run(
      `INSERT OR IGNORE INTO restaurants (id,name,city,cuisine,description,lat,lng,rating,open_hours,is_open,price_band)
       VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
      [r.id, r.name, r.city, r.cuisine, r.description,
       parseFloat(r.lat), parseFloat(r.lng), parseFloat(r.rating),
       r.open_hours, r.is_open.toLowerCase() === 'true' ? 1 : 0, parseInt(r.price_band)]
    );
    rCount++;
  }

  for (const d of dishes) {
    const allergens = d.allergens
      ? d.allergens.split(';').map((a: string) => a.trim()).filter(Boolean)
      : [];
    run(
      `INSERT OR IGNORE INTO dishes (id,restaurant_id,name,veg_type,jain_friendly,spice_level,allergens,price,prep_minutes,rating)
       VALUES (?,?,?,?,?,?,?,?,?,?)`,
      [d.id, d.restaurant_id, d.name, d.veg_type,
       d.jain_friendly.toLowerCase() === 'true' ? 1 : 0,
       parseInt(d.spice_level), JSON.stringify(allergens),
       parseFloat(d.price), parseInt(d.prep_minutes), parseFloat(d.rating)]
    );
    dCount++;
  }

  console.log(`[seed] Inserted ${rCount} restaurants, ${dCount} dishes.`);
}
