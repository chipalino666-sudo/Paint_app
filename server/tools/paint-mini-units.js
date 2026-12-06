'use strict';

/*
 * Единицы: в граммах только автоэмали.
 * Лаки, отвердители и растворители возвращаем в килограммы
 * (ранее общая конвертация перевела их в граммы).
 *
 *   node tools/paint-mini-units.js          — показать
 *   node tools/paint-mini-units.js apply    — применить
 */

const dbFile = process.argv[3] || '/opt/paint/server/data/paint.db';
const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync(dbFile);

const apply = process.argv[2] === 'apply';

const CATEGORIES = ['clear', 'hardener', 'thinner'];

const rows = db.prepare(`
  SELECT code, name, category, unit, stock, min_stock
    FROM materials
   WHERE unit = 'г' AND category IN (${CATEGORIES.map(() => '?').join(',')})
   ORDER BY category, name
`).all(...CATEGORIES);

console.log('к переводу в килограммы:', rows.length);

for (const row of rows) {
  const kg = row.stock === null ? null : Math.round((Number(row.stock) / 1000) * 1000) / 1000;
  const min = row.min_stock ? Math.round((Number(row.min_stock) / 1000) * 1000) / 1000 : row.min_stock;
  console.log(`  ${row.code} | ${row.category} | ${row.stock} г → ${kg} кг | ${row.name}`);
}

if (!apply) {
  console.log('\nчтобы применить — запустите с параметром apply');
  process.exit(0);
}

const codes = rows.map((row) => row.code);
const marks = codes.map(() => '?').join(',');

// Резервная копия затронутых значений — на случай отката
const backupFile = '/opt/paint/server/data/units-backup-' + new Date().toISOString().slice(0, 10).replace(/-/g, '') + '.json';
const backup = {
  created_at: new Date().toISOString(),
  materials: rows,
  norms: db.prepare(`SELECT id, code, qty, unit FROM norms WHERE code IN (${marks})`).all(...codes),
  norm_items: db.prepare(`SELECT id, code, qty, unit FROM norm_items WHERE code IN (${marks})`).all(...codes)
};

try {
  require('node:fs').writeFileSync(backupFile, JSON.stringify(backup, null, 2));
  console.log('резервная копия:', backupFile);
} catch (error) {
  console.log('не смог записать резервную копию:', error.message);
}

db.exec('BEGIN');

try {
  const updateMaterial = db.prepare("UPDATE materials SET unit = 'кг', stock = ?, min_stock = ? WHERE code = ?");

  for (const row of rows) {
    const kg = row.stock === null ? null : Math.round((Number(row.stock) / 1000) * 1000) / 1000;
    const min = row.min_stock ? Math.round((Number(row.min_stock) / 1000) * 1000) / 1000 : row.min_stock;
    updateMaterial.run(kg, min, row.code);
  }

  // Нормы на работы: тоже в килограммах, иначе списание умножит граммы на кг
  const normsUpdated = db.prepare(`UPDATE norms SET qty = qty / 1000.0, unit = 'кг' WHERE code IN (${marks}) AND unit = 'г'`).run(...codes);
  const itemsUpdated = db.prepare(`UPDATE norm_items SET qty = qty / 1000.0, unit = 'кг' WHERE code IN (${marks}) AND unit = 'г'`).run(...codes);

  db.exec('COMMIT');

  console.log('\nприменено материалов:', rows.length);
  console.log('норм пересчитано:', normsUpdated.changes, '| норм по деталям:', itemsUpdated.changes);
} catch (error) {
  db.exec('ROLLBACK');
  console.log('ошибка, откатили:', error.message);
  process.exit(1);
}

console.log('\n=== проверка ===');
for (const r of db.prepare('SELECT category, unit, COUNT(*) AS n FROM materials GROUP BY category, unit ORDER BY category, unit').all()) {
  console.log(`  ${r.category} | ${r.unit} | ${r.n}`);
}

for (const r of db.prepare("SELECT code, name, unit, stock FROM materials WHERE category IN ('clear','hardener','thinner') ORDER BY category, name LIMIT 6").all()) {
  console.log(`  пример: ${r.name} — ${r.stock} ${r.unit}`);
}
