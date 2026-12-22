// app.json holds the settings; this file only adds Firebase (call rings on Android) when its file is present.
// google-services.json is not in git: the Android workflow writes it from the GOOGLE_SERVICES_JSON secret.
const { existsSync } = require('fs');
const { join } = require('path');
const process = require('process');

module.exports = ({ config }) => {
  const file = join(process.cwd(), 'google-services.json');
  if (!existsSync(file)) return config;
  return { ...config, android: { ...config.android, googleServicesFile: './google-services.json' } };
};
