// Extends app.json. On GitHub Actions, APP_VERSION and VERSION_CODE set the
// version so every release is a real update (Android needs a higher versionCode).
module.exports = ({ config }) => ({
  ...config,
  version: process.env.APP_VERSION || config.version,
  android: {
    ...config.android,
    versionCode: Number(process.env.VERSION_CODE || config.android?.versionCode || 1),
  },
});
