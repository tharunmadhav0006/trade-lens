import { config, ensureRuntimeDirs } from './core/config.js';
import { initDb } from './db/database.js';
import { createApp } from './app.js';

ensureRuntimeDirs();
const db = initDb(config.databasePath);
const app = createApp(db);

app.listen(config.port, config.host, () => {
  console.log(`TradeLedger API running on http://${config.host}:${config.port}`);
  console.log(`Database: ${config.databasePath}`);
});

