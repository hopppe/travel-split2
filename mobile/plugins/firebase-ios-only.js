// @react-native-firebase/app's config plugin, iOS half only. Firebase is kept on
// iOS just to recognise people updating from the 1.x Swift app; Android ships
// without the Firebase SDK (see react-native.config.js). Android's google-services.json
// is only used by expo-notifications for FCM push.
const { withPlugins } = require('@expo/config-plugins');
const path = require('path');
// Deep path on purpose: the package's "exports" don't expose the per-platform halves.
const ios = require(path.join(path.dirname(require.resolve('@react-native-firebase/app/package.json')), 'plugin/build/ios'));

module.exports = (config, props) =>
  withPlugins(config, [ios.withFirebaseAppDelegate, ios.withIosGoogleServicesFile, [ios.withIosDisableSPM, props]]);
