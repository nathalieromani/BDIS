// Entry point: node src/server.js (npm start).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { mkdirSync } from 'node:fs';
import { openDb, registerConfig } from './db.js';
import { loadCurrentConfig, loadScenarioConfig, runtimeFor } from './config.js';
import { createApp } from './app.js';

const root = new URL('../', import.meta.url);
const envFile = process.env.BDIS_ENV_FILE || fileURLToPath(new URL('.env', root));
try { process.loadEnvFile(envFile); } catch { /* checked below */ }

const password = process.env.RESEARCHER_PASSWORD;
if (!password || password.length < 12 || password === 'change-me-to-a-long-password') {
  console.error(`Refusing to start: RESEARCHER_PASSWORD is missing, too short (< 12 characters) or still the example value.
Set it in ${envFile} (run "npm run setup" to create one).`);
  process.exit(1);
}

const appVersion = JSON.parse(readFileSync(new URL('package.json', root), 'utf8')).version;
const dbFile = process.env.BDIS_DB || fileURLToPath(new URL('data/bdis.db', root));
mkdirSync(new URL('.', `file://${dbFile}`), { recursive: true });
const db = openDb(dbFile);
const config = loadCurrentConfig(process.env.BDIS_CONFIG_DIR);
const runtime = runtimeFor(config);
registerConfig(db, config, appVersion, runtime);
const scenarioConfig = loadScenarioConfig(process.env.BDIS_CONFIG_DIR);
registerConfig(db, scenarioConfig, appVersion, runtimeFor(scenarioConfig));
const app = createApp({ db, config, scenarioConfig, appVersion, researcherPassword: password, cookieSecure: process.env.COOKIE_SECURE === '1' });
if (process.env.TRUST_PROXY === '1') app.set('trust proxy', 1);
const port = Number(process.env.PORT || 3000);
app.listen(port, process.env.HOST || '127.0.0.1', () => {
  console.log(`BDIS app ${appVersion}, config ${config.versionId}${config.researchOpen ? '' : ' (PROVISIONAL values: research mode locked, test sessions only)'}`);
  console.log(`Participant page: http://localhost:${port}/   Researcher area: http://localhost:${port}/researcher`);
});
