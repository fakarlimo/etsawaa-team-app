// Android background blur for meeting cameras: adds native/android/EtsawaaBlur.java to the app,
// the ML Kit selfie segmentation library, and registers the effect when the app starts.
// (iPhone: scripts/patch-webrtc.js copies native/ios/LKRNEtsawaaBlur.m into the WebRTC pod.)
const fs = require('fs');
const path = require('path');
const { withAppBuildGradle, withDangerousMod, withMainApplication } = require('expo/config-plugins');

const MLKIT = "implementation 'com.google.mlkit:segmentation-selfie:16.0.0-beta6'";

module.exports = function withBackgroundBlur(config) {
  config = withDangerousMod(config, ['android', async (c) => {
    const pkg = (c.android?.package || 'com.etsawaa.mail').split('.');
    const dir = path.join(c.modRequest.platformProjectRoot, 'app', 'src', 'main', 'java', ...pkg);
    fs.mkdirSync(dir, { recursive: true });
    const src = fs.readFileSync(path.join(c.modRequest.projectRoot, 'native', 'android', 'EtsawaaBlur.java'), 'utf8');
    fs.writeFileSync(path.join(dir, 'EtsawaaBlur.java'), src.replace(/^package [\w.]+;/m, `package ${pkg.join('.')};`));
    return c;
  }]);
  config = withAppBuildGradle(config, (c) => {
    if (!c.modResults.contents.includes('segmentation-selfie')) {
      c.modResults.contents = c.modResults.contents.replace(/\ndependencies \{/, `\ndependencies {\n    ${MLKIT}`);
    }
    return c;
  });
  config = withMainApplication(config, (c) => {
    if (!c.modResults.contents.includes('EtsawaaBlur.register()')) {
      c.modResults.contents = c.modResults.contents.replace(/super\.onCreate\(\)\n/, 'super.onCreate()\n    EtsawaaBlur.register()\n');
    }
    return c;
  });
  return config;
};
