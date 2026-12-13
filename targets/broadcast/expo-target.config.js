/** iPhone screen sharing in meetings: a ReplayKit broadcast extension that streams frames to the app. */
/** @type {import('@bacons/apple-targets/app.plugin').ConfigFunction} */
module.exports = () => ({
  type: 'broadcast-upload',
  name: 'EtsawaaBroadcast',
  displayName: 'Etsawaa',
  bundleIdentifier: '.broadcast',
  deploymentTarget: '15.1',
  frameworks: ['ReplayKit'],
  entitlements: { 'com.apple.security.application-groups': ['group.com.etsawaa.team'] },
});
