import { useEffect, useState } from 'react';
import { AppState, Linking, Platform, View } from 'react-native';
import Constants from 'expo-constants';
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

type Latest = { version: string; build: number; android?: string; ios?: string; notes_ar?: string; notes_en?: string; required?: boolean };

/** This install's build number (iOS buildNumber / Android versionCode from app.json). */
function installedBuild() {
  // The native build number: an over-the-air update replaces the app config but not the installed build.
  const cfg = Constants.expoConfig;
  return Number(Constants.nativeBuildVersion) || Number(Platform.OS === 'ios' ? cfg?.ios?.buildNumber : cfg?.android?.versionCode) || 0;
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
      const link = Platform.OS === 'ios' ? next.ios : next.android;
      if (!link) return;
      const snoozed = Number(await Storage.getItem(`update-snooze:${next.build}`)) || 0;
      if (!next.required && Date.now() - snoozed < SNOOZE) return;
      setLatest(next);
    };
    void check();
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') void check(); });
    return () => sub.remove();
  }, []);

  if (!latest) return null;
  const link = Platform.OS === 'ios' ? latest.ios : latest.android;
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
