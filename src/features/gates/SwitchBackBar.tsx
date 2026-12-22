import { useProfile } from '../../state/session';
import { useEffect } from 'react';
import { Pressable, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { switchBack, useSwitchBack } from '../../state/switch-account';
import { Icon, Txt } from '../../ui/primitives';

/** Shown while an administrator is inside an employee's account: one tap goes back. */
export function SwitchBackBar() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const info = useSwitchBack((s) => s.info);
  const load = useSwitchBack((s) => s.load);
  const cache = useQueryClient();
  const profile = useProfile();
  useEffect(() => { if (profile) void load(profile.id); }, [load, profile]);
  if (!info || info.target_id !== profile?.id) return null;
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', top: insets.top + 6, start: 12, end: 12, alignItems: 'center' }}>
      <Pressable onPress={async () => { await switchBack(); cache.clear(); router.replace('/users' as Href); }}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#1B1416', borderWidth: 1, borderColor: 'rgba(255,255,255,0.2)', borderRadius: 20, paddingHorizontal: 14, paddingVertical: 8 }}>
        <Icon name="log-out" size={16} color="#fff" />
        <Txt v="small" color="#fff">{t('You are signed in as {{name}}', { name: info.target_name })} · {t('Back to my account')}</Txt>
      </Pressable>
    </View>
  );
}
