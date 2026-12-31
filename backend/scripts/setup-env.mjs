import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const at = (p) => fileURLToPath(new URL(`../../${p}`, import.meta.url));
if (existsSync(at('.env'))) {
  console.log('.env already exists; nothing changed.');
} else {
  const text = readFileSync(at('.env.example'), 'utf8')
    .replace(/^JWT_SECRET=$/m, `JWT_SECRET=${randomBytes(48).toString('base64url')}`)
    .replace(/^DATA_KEY=$/m, `DATA_KEY=${randomBytes(32).toString('hex')}`);
  writeFileSync(at('.env'), text);
  console.log('Created .env with new random secrets.');
}
