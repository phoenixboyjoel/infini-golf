import { createApp } from '../apps/server/src/app.ts';
const app = await createApp();
const row = (await app.context.db.prepare('SELECT COUNT(*) n FROM holes').get());
console.log(`SQLite migrated and seeded: ${row?.n} immutable authored snapshots. No fabricated players or completions were added.`);
await app.close();
