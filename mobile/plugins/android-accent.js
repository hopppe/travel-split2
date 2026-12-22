const { withAndroidColors, withAndroidStyles, AndroidConfig } = require('expo/config-plugins');

const { Colors, Styles } = AndroidConfig;

/** Orange buttons in Android's own dialogs and date picker (they are teal by default). */
module.exports = function withAndroidAccent(config, { color }) {
  config = withAndroidColors(config, (c) => {
    c.modResults = Colors.assignColorValue(c.modResults, { name: 'colorAccent', value: color });
    return c;
  });
  return withAndroidStyles(config, (c) => {
    c.modResults = Styles.assignStylesValue(c.modResults, { add: true, name: 'colorAccent', value: '@color/colorAccent', parent: Styles.getAppThemeGroup() });
    return c;
  });
};
