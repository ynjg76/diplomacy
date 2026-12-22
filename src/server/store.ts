// Where the world is kept between restarts. Two stores share one small interface:
//  - FileStore: data/world.json on disk (the original prototype, no setup needed)
//  - PgStore:   Postgres (Supabase), schema `oathbound`, see supabase/migrations/
// The game itself always works on one in-memory Db object; a store only loads it at boot and
// writes changes back after the game calls save().
import fs from 'node:fs';
import path from 'node:path';
import type { Db } from '../shared/game.ts';
export { PgStore } from './pgstore.ts';

export interface Store {
  readonly label: string;
  load(): Promise<Db | null>;
  /** Writes the current state. Calls are serialised by the caller-facing wrapper below. */
  save(db: Db): Promise<void>;
  close(): Promise<void>;
}

export class FileStore implements Store {
  readonly label: string;
  private file: string;
  constructor(dir: string) {
    fs.mkdirSync(dir, { recursive: true });
    this.file = path.join(dir, 'world.json');
    this.label = this.file;
  }
  async load() { return fs.existsSync(this.file) ? (JSON.parse(fs.readFileSync(this.file, 'utf8')) as Db) : null; }
  async save(db: Db) {
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify({ ...db, purge: undefined })); // purge is only for the Postgres store
    fs.renameSync(tmp, this.file);
  }
  async close() {}
}

/** Debounces game saves and makes sure two writes never overlap. */
export function saver(store: Store, getDb: () => Db, delayMs = 300) {
  let timer: NodeJS.Timeout | null = null;
  let chain: Promise<void> = Promise.resolve();
  const flush = () => {
    if (timer) { clearTimeout(timer); timer = null; }
    chain = chain.then(() => store.save(getDb())).catch((e) => { console.error('save failed', e); });
    return chain;
  };
  return {
    schedule: () => { if (!timer) timer = setTimeout(flush, delayMs); },
    flush,
  };
}
