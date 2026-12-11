'use strict';

const { loadEnvFile, loadConfig } = require('./lib/config');
const { createApp } = require('./lib/app');

loadEnvFile();
const config = loadConfig();
const app = createApp(config);

app.listen(config.port, config.host, () => {
  console.log(`${config.applicationName} listening on http://${config.host}:${config.port} (${config.dataMode}, auth ${config.authMode})`);
});
