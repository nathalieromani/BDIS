// Creates .env with a random researcher password if it does not exist yet.
import { existsSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
const file = new URL('../.env', import.meta.url);
const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 22 || (major === 22 && minor < 13)) console.warn(`Node ${process.versions.node} is too old: install Node 22.13 or later.`);
if (existsSync(file)) console.log('.env already exists; not changed.');
else {
  writeFileSync(file, `RESEARCHER_PASSWORD=${randomBytes(18).toString('base64url')}\nPORT=3000\nCOOKIE_SECURE=0\n`, { mode: 0o600 });
  console.log('Created .env with a random researcher password (open .env to read or change it).');
}
console.log('Start the app with: npm start');
