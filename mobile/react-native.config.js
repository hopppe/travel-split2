// Firebase is only used on iOS, to recognise people updating from the 1.x Swift app.
// Android has no 1.x users, so it ships without Firebase.
module.exports = {
  dependencies: {
    '@react-native-firebase/app': { platforms: { android: null } },
    '@react-native-firebase/auth': { platforms: { android: null } },
  },
};
