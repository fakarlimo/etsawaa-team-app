// The IPA signer (apps.etsawaa.com) renames the app to `<id>.<team>`, the broadcast extension to
// `<app id>.broadcast` and the app group to `group.<app id>`. Static Info.plist values cannot know
// that name, so WebRTC works it out from the running bundle. Runs after every npm install.
const fs = require('fs');
const path = require('path');
const dir = path.join(__dirname, '..', 'node_modules', '@livekit', 'react-native-webrtc', 'ios', 'RCTWebRTC');
const edits = [
  ['LKRNScreenCaptureController.m', 'return infoDictionary[kRTCAppGroupIdentifier];',
    'return infoDictionary[kRTCAppGroupIdentifier] ?: [@"group." stringByAppendingString:[[NSBundle mainBundle] bundleIdentifier]]; /* etsawaa-patch */'],
  ['LKRNScreenCapturePickerViewManager.m', 'return infoDictionary[kRTCScreenSharingExtension];',
    'return infoDictionary[kRTCScreenSharingExtension] ?: [[[NSBundle mainBundle] bundleIdentifier] stringByAppendingString:@".broadcast"]; /* etsawaa-patch */'],
];
for (const [file, from, to] of edits) {
  const p = path.join(dir, file);
  if (!fs.existsSync(p)) { console.warn(`patch-webrtc: ${file} not found`); continue; }
  const s = fs.readFileSync(p, 'utf8');
  if (s.includes('etsawaa-patch')) continue;
  if (!s.includes(from)) throw new Error(`patch-webrtc: ${file} changed upstream; update scripts/patch-webrtc.js`);
  fs.writeFileSync(p, s.replace(from, to));
  console.log(`patch-webrtc: patched ${file}`);
}
