import './build.mjs';
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { readFile, mkdir, readdir } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { Readable } from 'node:stream';
import { createD1 } from './sqlite-d1.mjs';
const { default: worker } = await import('../dist/server/index.js');

const port = Number(process.env.MSBA_PREVIEW_PORT || 4186);
const local = new URL('../.dev/', import.meta.url);
await mkdir(local, { recursive: true });
const db = new DatabaseSync(new URL('reviews.sqlite', local).pathname);
db.exec(`PRAGMA foreign_keys = ON;
  PRAGMA busy_timeout = 5000;
  CREATE TABLE IF NOT EXISTS local_schema_migrations (name TEXT PRIMARY KEY);`);
const migrations = new URL('../drizzle/', import.meta.url);
const files = (await readdir(migrations)).filter(file => /^\d+_.+\.sql$/.test(file)).sort();
for (const file of files) {
  const sql = await readFile(new URL(file, migrations), 'utf8');
  db.exec('BEGIN IMMEDIATE');
  try {
    if (!db.prepare('SELECT name FROM local_schema_migrations WHERE name = ?').get(file)) {
      const existingReviews = file === '0000_community_reviews.sql' &&
        db.prepare("SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = 'reviews'").get();
      if (!existingReviews) db.exec(sql);
      db.prepare('INSERT INTO local_schema_migrations (name) VALUES (?)').run(file);
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
const env = {
  DB: createD1(db),
  AUTH_CODE_SECRET: randomBytes(32).toString('hex'),
  async AUTH_SEND({ code }) {
    console.log(`Local test verification code: ${code}`);
  },
};
createServer(async (incoming, outgoing) => {
  try {
    const hostname = incoming.headers.host === `localhost:${port}` ? 'localhost' : '127.0.0.1';
    const origin = `http://${hostname}:${port}`;
    const url = new URL(incoming.url, origin);
    const request = new Request(url, {
      method: incoming.method,
      headers: incoming.headers,
      ...(['GET', 'HEAD'].includes(incoming.method) ? {} : { body: Readable.toWeb(incoming), duplex: 'half' }),
    });
    const response = await worker.fetch(request, env);
    outgoing.writeHead(response.status, Object.fromEntries(response.headers));
    if (response.body) Readable.fromWeb(response.body).pipe(outgoing);
    else outgoing.end();
  } catch (error) {
    console.error(error);
    outgoing.writeHead(500).end('Local preview error');
  }
}).listen(port, '127.0.0.1', () => console.log(`Local: http://127.0.0.1:${port}/`));
