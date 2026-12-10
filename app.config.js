// Extends app.json. APP_VERSION (set by GitHub Actions from the tag) sets the version, and the
// versionCode follows from it: 1.8.5 -> 10805. Android only installs an update with a higher
// versionCode, so it must always go up with the version (also for the in-app update).
// VERSION_CODE can still override it.
function versieCode(versie) {
  const [a = 0, b = 0, c = 0] = String(versie).split('.').map(Number);
  return a * 10000 + b * 100 + c;
}

module.exports = ({ config }) => {
  const version = process.env.APP_VERSION || config.version;
  return {
    ...config,
    version,
    android: {
      ...config.android,
      versionCode: Number(process.env.VERSION_CODE || versieCode(version)),
    },
  };
};
