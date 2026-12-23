// Over-the-air update for the team app (self-hosted, free): builds the JavaScript bundles and
// writes an expo-updates manifest per platform into ota-out/<runtime>/<platform>/manifest.json,
// with the files under ota-out/<runtime>/files/. Upload ota-out/ to the VPS folder
// /opt/supabase/volumes/proxy/caddy/team-app/updates/ (see scripts/publish-update.md).
// Only screens and JavaScript can ship this way; a native change (new library, permission,
// app.json plugin) needs a new APK/IPA and a new version.
import { execSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, extname, join } from 'node:path';

const BASE = 'https://apps.etsawaa.com/team-app/updates';
const root = process.cwd();
const dist = join(root, 'dist-ota');
const out = join(root, 'ota-out');

const config = JSON.parse(execSync('npx expo config --json --type public', { encoding: 'utf8' }));
// runtimeVersion policy "appVersion". OTA_RUNTIME=3.4.0 publishes the same bundle for older installs
// (iPhones stay on 3.4.0: 3.5.0 only added Android call rings).
const runtime = process.env.OTA_RUNTIME || config.version;
config.version = runtime; // older installs keep showing their own version in Settings
if (!/^\d+\.\d+\.\d+$/.test(runtime)) throw new Error(`Unexpected runtime version ${runtime}`);

// OTA_REUSE=1 uses the bundles of the run just before (same code, next runtime) instead of building again.
if (!process.env.OTA_REUSE) {
  rmSync(dist, { recursive: true, force: true });
  execSync(`npx expo export --platform ios --platform android --output-dir dist-ota`, { stdio: 'inherit' });
}
const metadata = JSON.parse(readFileSync(join(dist, 'metadata.json'), 'utf8'));

const types = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', ttf: 'font/ttf', otf: 'font/otf', json: 'application/json', mp3: 'audio/mpeg', wav: 'audio/wav', mp4: 'video/mp4' };
const files = join(out, runtime, 'files');
const asset = (path, ext, contentType) => {
  const data = readFileSync(join(dist, path));
  const target = join(files, path);
  mkdirSync(dirname(target), { recursive: true });
  cpSync(join(dist, path), target);
  return {
    hash: createHash('sha256').update(data).digest('base64url'),
    key: createHash('md5').update(data).digest('hex'),
    contentType,
    ...(ext ? { fileExtension: `.${ext}` } : {}),
    url: `${BASE}/${runtime}/files/${path.replace(/\\/g, '/')}`,
  };
};

const createdAt = new Date().toISOString();
for (const platform of ['ios', 'android']) {
  const meta = metadata.fileMetadata[platform];
  if (!meta) throw new Error(`No ${platform} bundle`);
  const manifest = {
    id: randomUUID(),
    createdAt,
    runtimeVersion: runtime,
    launchAsset: asset(meta.bundle, '', 'application/javascript'),
    assets: meta.assets.map((a) => asset(a.path, a.ext, types[a.ext] || 'application/octet-stream')),
    metadata: {},
    extra: { expoClient: config },
  };
  delete manifest.launchAsset.fileExtension;
  const dir = join(out, runtime, platform);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'manifest.json'), JSON.stringify(manifest));
  console.log(`${platform}: update ${manifest.id}, ${manifest.assets.length} assets`);
}
if (!existsSync(join(out, runtime))) throw new Error('Nothing written');
console.log(`Ready: ota-out/${runtime} (runtime ${runtime}). Upload it, then delete dist-ota/ and ota-out/.`);
