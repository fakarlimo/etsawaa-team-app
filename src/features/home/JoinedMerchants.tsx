import { Pressable, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { dateText } from '../../portal/lib/domain';
import { useTheme } from '../../theme/ThemeProvider';
import { Sheet } from '../../ui/Overlays';
import { Card, Icon, Row as HRow, Txt } from '../../ui/primitives';
import type { JoinedMerchant } from './teamStats';

/** One employee's joined merchants by where they stand on Etsawaa (owner 2026-12-29). A merchant opens its own page. */
export function JoinedMerchantsSheet({ name, list, month, onClose }: { name: string; list: JoinedMerchant[] | null; month: string; onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const format = new Intl.NumberFormat(i18n.language === 'ar' ? 'ar-EG' : 'en-GB');
  const all = list ?? [];
  const groups = [
    { key: 'accepted', icon: 'circle-check', color: c.ok, title: 'On Etsawaa', note: 'Joined, and the store on Etsawaa is accepted.', rows: all.filter((m) => m.joined && m.site === 'accepted') },
    { key: 'review', icon: 'clock-3', color: c.warn, title: 'Store on Etsawaa, not accepted yet', note: 'Joined, and the store on Etsawaa is still under review.', rows: all.filter((m) => m.joined && m.site === 'review') },
    { key: 'none', icon: 'circle-x', color: c.brand, title: 'Joined in Hug only', note: 'Marked as joined in Hug, but no store was found for it on Etsawaa.', rows: all.filter((m) => m.joined && m.site === 'none') },
    { key: 'store', icon: 'store', color: c.inkMuted, title: 'Store on Etsawaa, not joined in Hug', note: 'A store on Etsawaa was found for it, but its status in Hug is not joined. It is not counted.', rows: all.filter((m) => !m.joined) },
  ].filter((g) => g.rows.length);
  const open = (id: string) => { onClose(); router.push(`/merchants/${id}` as Href); };
  return (
    <Sheet visible={!!list} onClose={onClose} title={t('Merchants of {{name}}', { name })}>
      <Txt v="small" color={c.inkMuted}>{t('Merchants who joined in {{month}}.', { month })}</Txt>
      {groups.map((g) => (
        <Card key={g.key} style={{ gap: 6 }}>
          <HRow gap={8}><Icon name={g.icon} size={20} color={g.color} /><Txt v="bodyBold" style={{ flex: 1 }}>{t(g.title)}</Txt><Txt v="bodyBold" color={c.inkMuted}>{format.format(g.rows.length)}</Txt></HRow>
          <Txt v="xs" color={c.inkMuted}>{t(g.note)}</Txt>
          <View>
            {g.rows.map((m, i) => (
              <Pressable key={m.business_id} accessibilityRole="link" onPress={() => open(m.business_id)}
                style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, paddingVertical: 8, borderTopWidth: i ? 1 : 0, borderTopColor: c.line, opacity: pressed ? 0.6 : 1 })}>
                <View style={{ flex: 1, alignItems: 'flex-start' }}><Txt v="body" lines={2}>{m.name}</Txt></View>
                {m.joined_on ? <Txt v="xs" color={c.inkMuted}>{dateText(m.joined_on, i18n.language)}</Txt> : null}
                <Icon name="chevron-forward" size={16} color={c.inkFaint} />
              </Pressable>
            ))}
          </View>
        </Card>
      ))}
    </Sheet>
  );
}
