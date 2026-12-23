import { useEffect, useState } from 'react';
import { AppState, View } from 'react-native';
import * as Updates from 'expo-updates';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../theme/ThemeProvider';
import { Popup } from '../../ui/Overlays';
import { Button, Icon, Txt } from '../../ui/primitives';
import { useCalls } from '../calls/callStore';
import { useMeetingCall } from '../meetings/meetingCall';

/**
 * Over-the-air updates (JavaScript and screens only, same installed version). The app checks
 * apps.etsawaa.com/team-app/updates when it opens and when it comes back, downloads a new update
 * in the background, then offers "Restart to update". Publishing: scripts/ota-publish.mjs.
 */
const CHECK_EVERY = 30 * 60 * 1000;

export function OtaUpdate() {
  const { t } = useTranslation();
  const { c } = useTheme();
  const { isUpdatePending } = Updates.useUpdates();
  const [later, setLater] = useState(false);
  // Never restart in the middle of a meeting or a call; the offer waits until the call is over.
  const inMeeting = useMeetingCall((s) => !!s.call?.room);
  const inCall = useCalls((s) => !!s.active) || inMeeting;

  useEffect(() => {
    if (!Updates.isEnabled) return;
    let last = Date.now(); // The launch check runs on its own (checkAutomatically: ON_LOAD).
    const check = async () => {
      if (Date.now() - last < CHECK_EVERY) return;
      last = Date.now();
      try {
        const found = await Updates.checkForUpdateAsync();
        if (found.isAvailable) await Updates.fetchUpdateAsync();
      } catch { /* Offline or the server is busy: try again later. */ }
    };
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') void check(); });
    return () => sub.remove();
  }, []);

  if (!Updates.isEnabled || !isUpdatePending || later || inCall) return null;
  return (
    <Popup visible onClose={() => setLater(true)}>
      <View style={{ alignItems: 'center', gap: 10 }}>
        <View style={{ width: 56, height: 56, borderRadius: 18, backgroundColor: c.brandSoft, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="refresh-cw" size={26} color={c.brand} />
        </View>
        <Txt v="h2" center>{t('An update is ready')}</Txt>
        <Txt v="small" center color={c.inkMuted}>{t('Restart the app to use the latest changes. It takes a few seconds.')}</Txt>
      </View>
      <Button icon="refresh-cw" title={t('Restart to update')} onPress={() => { void Updates.reloadAsync().catch(() => undefined); }} />
      <Button kind="ghost" title={t('Later')} onPress={() => setLater(true)} />
    </Popup>
  );
}
