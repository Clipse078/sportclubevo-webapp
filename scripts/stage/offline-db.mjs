import { createRequire } from "node:module";
import { readFileSync } from "node:fs";

const { PGlite } = createRequire(import.meta.url)("@electric-sql/pglite");

export async function disposable(schema, ...migrations) {
  const db = await PGlite.create();
  try {
    await db.exec(schema);
    for (const migration of migrations) {
      const path = new URL(`../../prisma/migrations/${migration}/migration.sql`, import.meta.url);
      await db.exec(readFileSync(path, "utf8"));
    }
    return db;
  } catch (error) {
    await db.close();
    throw error;
  }
}

// Preserve bound parameters for the application's plain tagged SQL queries.
// No Prisma connection or database URLs are involved.
export function bind(db) {
  function run(parts, ...values) {
    const sql = parts.reduce((s, part, i) => s + (i ? "$" + i : "") + part, "");
    return db.query(sql, values);
  }
  return {
    $queryRaw: async (...args) => (await run(...args)).rows,
    $executeRaw: async (...args) => (await run(...args)).affectedRows,
  };
}
