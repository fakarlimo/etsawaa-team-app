import { useEffect, useState } from 'react';
import { AppState, Linking, Platform, View } from 'react-native';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import Storage from 'expo-sqlite/kv-store';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../theme/ThemeProvider';
import { Popup } from '../../ui/Overlays';
import { Button, Icon, Txt } from '../../ui/primitives';

/**
 * "A new version is available": the app reads latest.json on apps.etsawaa.com when it opens
 * (and when it comes back after a few hours) and offers the download. Publishing a release =
 * upload the signed APK and update latest.json there (see scripts/publish-update.md).
 */
const LATEST_URL = 'https://apps.etsawaa.com/team-app/latest.json';
const CHECK_EVERY = 6 * 60 * 60 * 1000;
const SNOOZE = 24 * 60 * 60 * 1000;

/** `android` runs on every phone; `android64` and `android32` are the smaller files for one kind of phone. */
type Latest = { version: string; build: number; android?: string; android64?: string; android32?: string; ios?: string; notes_ar?: string; notes_en?: string; required?: boolean };

/** This install's build number (iOS buildNumber / Android versionCode from app.json). */
function installedBuild() {
  // The native build number: an over-the-air update replaces the app config but not the installed build.
  const cfg = Constants.expoConfig;
  return Number(Constants.nativeBuildVersion) || Number(Platform.OS === 'ios' ? cfg?.ios?.buildNumber : cfg?.android?.versionCode) || 0;
}

/** The smallest file this phone can install. */
function downloadLink(latest: Latest) {
  if (Platform.OS === 'ios') return latest.ios;
  const cpus = Device.supportedCpuArchitectures ?? [];
  if (cpus.includes('arm64-v8a')) return latest.android64 || latest.android;
  return (cpus.includes('armeabi-v7a') && latest.android32) || latest.android;
}

async function fetchLatest(): Promise<Latest | null> {
  try {
    const res = await fetch(`${LATEST_URL}?t=${Date.now()}`, { headers: { 'Cache-Control': 'no-cache' } });
    if (!res.ok) return null;
    const data = (await res.json()) as Latest;
    return typeof data?.build === 'number' && data.version ? data : null;
  } catch { return null; }
}

export function UpdateCheck() {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const [latest, setLatest] = useState<Latest | null>(null);

  useEffect(() => {
    let last = 0;
    const check = async () => {
      if (Date.now() - last < CHECK_EVERY) return;
      last = Date.now();
      const next = await fetchLatest();
      if (!next || next.build <= installedBuild()) return;
      if (!downloadLink(next)) return;
      const snoozed = Number(await Storage.getItem(`update-snooze:${next.build}`)) || 0;
      if (!next.required && Date.now() - snoozed < SNOOZE) return;
      setLatest(next);
    };
    void check();
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') void check(); });
    return () => sub.remove();
  }, []);

  if (!latest) return null;
  const link = downloadLink(latest);
  const notes = i18n.language === 'en' ? latest.notes_en || latest.notes_ar : latest.notes_ar || latest.notes_en;
  const later = () => { void Storage.setItem(`update-snooze:${latest.build}`, String(Date.now())); setLatest(null); };
  return (
    <Popup visible locked={latest.required} onClose={later}>
      <View style={{ alignItems: 'center', gap: 10 }}>
        <View style={{ width: 56, height: 56, borderRadius: 18, backgroundColor: c.brandSoft, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="download" size={26} color={c.brand} />
        </View>
        <Txt v="h2" center>{t('A new version of the app is available')}</Txt>
        <Txt v="small" center color={c.inkMuted}>{t('Version {{version}}', { version: latest.version })}</Txt>
      </View>
      {notes ? <Txt v="body" style={{ lineHeight: 24 }}>{notes}</Txt> : null}
      <Txt v="small" color={c.inkMuted}>{t(Platform.OS === 'ios' ? 'Open the apps page and install the new version.' : 'Download the new version, then open the file to install it over the current app. Your data stays.')}</Txt>
      <Button icon="download" title={t('Update now')} onPress={() => { if (link) void Linking.openURL(link); }} />
      {latest.required ? null : <Button kind="ghost" title={t('Later')} onPress={later} />}
    </Popup>
  );
}
