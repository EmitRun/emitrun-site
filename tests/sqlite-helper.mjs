import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";

export function sqliteDb({ fileColumns = true, quota = true } = {}) {
  const sql = new DatabaseSync(":memory:");
  sql.exec("CREATE TABLE submissions (id TEXT PRIMARY KEY, role TEXT, payload_json TEXT, contact TEXT, region TEXT, created_at TEXT)");
  if (fileColumns) sql.exec(readFileSync(new URL("../migrations/0002_intake_files.sql", import.meta.url), "utf8"));
  if (quota) sql.exec(readFileSync(new URL("../migrations/0003_r2_zero_cost_guard.sql", import.meta.url), "utf8"));
  const db = {
    sql,
    failOn: null,
    get rows() {
      return sql.prepare("SELECT * FROM submissions ORDER BY rowid").all().map((r) => ({ ...r, payload: JSON.parse(r.payload_json) }));
    },
    prepare(query) {
      return {
        bind(...args) {
          const check = () => {
            if (db.failOn && db.failOn(query)) throw new Error("D1 unavailable");
            return sql.prepare(query);
          };
          return {
            async run() {
              const r = check().run(...args);
              return { success: true, meta: { changes: Number(r.changes) } };
            },
            async first() {
              const r = check().get(...args);
              return r ? { ...r } : null;
            },
            async all() {
              return { success: true, results: check().all(...args).map((r) => ({ ...r })) };
            }
          };
        }
      };
    }
  };
  return db;
}
