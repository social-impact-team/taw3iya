// Starts the built app on an empty test database with sample content. Run from backend/.
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import mongoose from 'mongoose';

const uri = process.env.MONGODB_URI;
if (new URL(uri).pathname !== '/taw3iya_e2e') throw new Error('Refusing to clear a database that is not taw3iya_e2e');
await mongoose.connect(uri);
await mongoose.connection.dropDatabase();
await mongoose.disconnect();
rmSync(process.env.DEV_FILES_DIR, { recursive: true, force: true });
const run = (file, ...args) => execFileSync(process.execPath, [`dist/${file}.js`, ...args], { stdio: 'inherit' });
const out = execFileSync(process.execPath, ['dist/scripts/create-owner.js', '--email', 'owner@taw3iya.test', '--name', 'Nadia Propriétaire', '--lang', 'fr'], { encoding: 'utf8' });
mkdirSync(process.env.DEV_FILES_DIR, { recursive: true });
writeFileSync(`${process.env.DEV_FILES_DIR}/owner-link.txt`, /http\S+#token=\S+/.exec(out)[0]);
run('scripts/seed', '--demo');
await import(new URL('../backend/dist/src/server.js', import.meta.url));
