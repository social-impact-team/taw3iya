// npm run use-atlas
// Asks for the Atlas database password, checks it, copies the local data if Atlas is empty, then switches .env.
// The password goes only into .env. The local database is left as it is.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';

const file = process.env.ENV_FILE ?? fileURLToPath(new URL('../../.env', import.meta.url));
const stop = (message) => { console.error(`\n${message}`); process.exit(1); };
const lines = readFileSync(file, 'utf8').split(/\r?\n/);
const active = lines.findIndex((l) => l.startsWith('MONGODB_URI='));
const waiting = lines.findIndex((l) => /^#?\s*MONGODB_URI=.*<db_password>/.test(l));
if (waiting < 0) stop('Nothing to do: .env has no Atlas line waiting for a password.');

function askHidden(question) {
  const { stdin, stdout } = process;
  if (!stdin.isTTY) return Promise.resolve(readFileSync(0, 'utf8').trim());
  stdout.write(question);
  stdin.setRawMode(true).setEncoding('utf8').resume();
  return new Promise((done) => {
    let value = '';
    stdin.on('data', (chunk) => {
      for (const c of chunk) {
        if (c === '\u0003') { stdout.write('\n'); process.exit(1); }
        if (c === '\r' || c === '\n') { stdin.setRawMode(false).pause(); stdout.write('\n'); done(value.trim()); return; }
        if (c === '\b' || c === '\u007f') { if (value) { value = value.slice(0, -1); stdout.write('\b \b'); } } else { value += c; stdout.write('*'); }
      }
    });
  });
}
const password = await askHidden('Atlas password of the database user (hidden while you type or paste): ');
if (!password) stop('No password entered. Nothing was changed.');
const target = lines[waiting].replace(/^#?\s*MONGODB_URI=/, '').replace('<db_password>', () => encodeURIComponent(password));

console.log('Connecting to Atlas...');
const atlas = await mongoose.createConnection(target, { serverSelectionTimeoutMS: 15_000 }).asPromise().catch((e) => stop(
  /auth/i.test(e.message) ? 'Atlas refused this password. Set a new one under Database Access > Edit > Edit Password, wait a minute, and run this again. Nothing was changed.'
    : 'Atlas did not answer. Check the internet connection, and that your address is allowed under Network Access. Nothing was changed.'));

// Sign-ins and temporary records are not copied: people simply sign in again.
const COLLECTIONS = ['settings', 'categories', 'campaigns', 'media', 'posts', 'reactions', 'savedposts', 'comments', 'dailymetrics', 'analyticsevents', 'activitylogs', 'users'];
const source = active >= 0 ? lines[active].slice('MONGODB_URI='.length) : '';
if (source.includes('127.0.0.1')) {
  const used = await Promise.all(COLLECTIONS.map((c) => atlas.db.collection(c).findOne({}, { projection: { _id: 1 } })));
  if (used.some(Boolean)) console.log('Atlas already has data, so nothing was copied.');
  else {
    const local = await mongoose.createConnection(source, { serverSelectionTimeoutMS: 5000 }).asPromise().catch(() => stop('The local database is not running, so its data cannot be copied. Start `npm run dev` in another terminal and run this again. Nothing was changed.'));
    const session = await atlas.startSession();
    // All or nothing: a lost connection leaves Atlas empty, so the command can be run again.
    await session.withTransaction(async () => {
      for (const name of COLLECTIONS) {
        const docs = await local.db.collection(name).find().toArray();
        if (docs.length) await atlas.db.collection(name).insertMany(docs, { session });
        if (docs.length) console.log(`  ${name}: ${docs.length} copied`);
      }
    }).catch((e) => stop(`Copying failed (${e.codeName ?? e.name}). Nothing was changed.`));
    await session.endSession();
    await local.close();
  }
}
await atlas.close();
if (active >= 0) lines[active] = `# ${lines[active]}`;
lines[waiting] = `MONGODB_URI=${target}`;
writeFileSync(file, lines.join('\n'));
console.log('\nDone. The app now uses Atlas. Restart it: press Ctrl+C where `npm run dev` is running, then run it again.');
process.exit(0);
