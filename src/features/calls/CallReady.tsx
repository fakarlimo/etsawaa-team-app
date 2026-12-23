import { useEffect, useState } from 'react';
import { AppState, Linking } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../theme/ThemeProvider';
import { Button, Card, Icon, Row, Txt } from '../../ui/primitives';
import { callsNative } from '../../../modules/etsawaa-calls';

/** Shown only when a phone setting stops calls from ringing outside the app. */
export function CallReady() {
  const { t } = useTranslation();
  const { c } = useTheme();
  const [problem, setProblem] = useState<'notifications' | 'screen' | null>(null);
  useEffect(() => {
    let alive = true;
    const check = async () => {
      const allowed = (await callsNative?.notificationsAllowed?.().catch(() => true)) ?? true;
      if (alive) setProblem(!allowed ? 'notifications' : callsNative?.canFullScreen?.() === false ? 'screen' : null);
    };
    void check();
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') void check(); });
    return () => { alive = false; sub.remove(); };
  }, []);
  if (!problem) return null;
  return (
    <Card>
      <Row gap={10}>
        <Icon name="bell-off" size={20} color={c.brand} />
        <Txt v="small" style={{ flex: 1 }}>{t(problem === 'notifications' ? 'calls.allowNotifications' : 'calls.allowFullScreen')}</Txt>
      </Row>
      <Button small title={t('calls.openPhoneSettings')} onPress={() => problem === 'screen' ? callsNative?.openFullScreenSettings?.() : void Linking.openSettings()} />
    </Card>
  );
}
