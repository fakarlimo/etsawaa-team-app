// Adds the release signing config (values come from env at build time, never stored in the repo)
// and keeps the one APK small: real phone CPUs only, native libraries and JavaScript compressed.
const { withAppBuildGradle, withGradleProperties, withProjectBuildGradle } = require('expo/config-plugins');

// The build machine has the complete NDK r27.0 (r27.1 download was cut off and the disk is nearly full).
const NDK = '27.0.12077973';

module.exports = function withReleaseSigning(config) {
  config = withProjectBuildGradle(config, (c) => {
    if (!c.modResults.contents.includes('ndkVersion =')) {
      c.modResults.contents = c.modResults.contents.replace('buildscript {', `buildscript {\n  ext { ndkVersion = '${NDK}' }`);
    }
    return c;
  });
  config = withAppBuildGradle(config, (c) => {
    let g = c.modResults.contents;
    if (!g.includes('ETSAWAA_STORE_FILE')) {
      g = g.replace(
        /signingConfigs \{\s*debug \{/,
        `signingConfigs {
        release {
            if (System.getenv('ETSAWAA_STORE_FILE')) {
                storeFile file(System.getenv('ETSAWAA_STORE_FILE'))
                storePassword System.getenv('ETSAWAA_STORE_PASS')
                keyAlias System.getenv('ETSAWAA_KEY_ALIAS')
                keyPassword System.getenv('ETSAWAA_KEY_PASS')
            }
        }
        debug {`,
      );
      g = g.replace(
        /(release \{\s*\/\/ Caution![\s\S]*?)signingConfig signingConfigs\.debug/,
        '$1signingConfig System.getenv(\'ETSAWAA_STORE_FILE\') ? signingConfigs.release : signingConfigs.debug',
      );
    }
    c.modResults.contents = g;
    return c;
  });
  return withGradleProperties(config, (c) => {
    const set = (key, value) => {
      const i = c.modResults.findIndex((p) => p.type === 'property' && p.key === key);
      if (i >= 0) c.modResults[i].value = value;
      else c.modResults.push({ type: 'property', key, value });
    };
    set('reactNativeArchitectures', 'armeabi-v7a,arm64-v8a');
    // One APK for every phone (owner, 2026-12-25). Compressing these halves the file; the phone unpacks them itself.
    set('expo.useLegacyPackaging', 'true');
    set('android.enableBundleCompression', 'true');
    set('android.enableMinifyInReleaseBuilds', 'true');
    set('android.enableShrinkResourcesInReleaseBuilds', 'true');
    // Low-RAM build machine: one modest JVM, two workers, Kotlin compiles inside Gradle.
    set('org.gradle.jvmargs', '-Xmx2048m -XX:MaxMetaspaceSize=512m -XX:+HeapDumpOnOutOfMemoryError');
    set('org.gradle.workers.max', '2');
    set('org.gradle.parallel', 'false');
    set('kotlin.compiler.execution.strategy', 'in-process');
    return c;
  });
};
