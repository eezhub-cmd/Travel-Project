/** node:sqlite implementation of Db for local development and tests. */
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Db } from '../src/platform';

const norm = (params: unknown[]) => params.map((p) => (p === undefined ? null : typeof p === 'boolean' ? (p ? 1 : 0) : p)) as any[];

export class NodeDb implements Db {
  readonly raw: DatabaseSync;
  constructor(file = ':memory:', migrationsDir = join(import.meta.dirname, '..', 'migrations')) {
    this.raw = new DatabaseSync(file);
    this.raw.exec('PRAGMA foreign_keys = ON;');
    for (const f of readdirSync(migrationsDir).filter((x) => x.endsWith('.sql')).sort()) this.raw.exec(readFileSync(join(migrationsDir, f), 'utf8'));
  }
  async all<T>(sql: string, ...params: unknown[]) { return this.raw.prepare(sql).all(...norm(params)) as T[]; }
  async first<T>(sql: string, ...params: unknown[]) { return (this.raw.prepare(sql).get(...norm(params)) as T) ?? null; }
  async run(sql: string, ...params: unknown[]) { const r = this.raw.prepare(sql).run(...norm(params)); return { changes: Number(r.changes) }; }
  async batch(stmts: { sql: string; params: unknown[] }[]) {
    this.raw.exec('BEGIN');
    try { for (const s of stmts) this.raw.prepare(s.sql).run(...norm(s.params)); this.raw.exec('COMMIT'); }
    catch (e) { this.raw.exec('ROLLBACK'); throw e; }
  }
}
