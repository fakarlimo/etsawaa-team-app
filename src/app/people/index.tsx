import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { FlashList } from '@shopify/flash-list';
import { useTranslation } from 'react-i18next';
import { useTeamDirectory } from '../../portal/lib/api';
import { useTheme } from '../../theme/ThemeProvider';
import { Screen } from '../../ui/Screen';
import { Empty, Icon, Txt } from '../../ui/primitives';
import { SearchField } from '../../ui/controls';
import { PersonAvatar } from '../../features/team/parts';

/** All colleagues; a tap opens the profile. */
export default function People() {
  const { t } = useTranslation();
  const { c } = useTheme();
  const q = useTeamDirectory();
  const [search, setSearch] = useState('');
  const rows = (q.data ?? []).filter((p) => !search.trim() || `${p.full_name} ${p.job_title ?? ''} ${p.team ?? ''}`.toLowerCase().includes(search.trim().toLowerCase()));
  return (
    <Screen title={t('menu.colleagues')} loading={q.isPending} scroll={false} top={<SearchField value={search} onChange={setSearch} placeholder={t('Search colleagues')} />}>
      <FlashList data={rows} keyExtractor={(p) => p.id} contentContainerStyle={{ paddingBottom: 40 }}
        ListEmptyComponent={q.isPending ? null : <Empty icon="users" title={t('No results')} />}
        renderItem={({ item }) => (
          <Pressable onPress={() => router.push(`/people/${item.id}` as Href)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 }}>
            <PersonAvatar person={item} size={46} />
            <View style={{ flex: 1 }}><Txt v="bodyBold">{item.full_name}</Txt>{item.job_title || item.team ? <Txt v="xs" color={c.inkMuted}>{[item.job_title ? t(item.job_title) : '', item.team].filter(Boolean).join(' · ')}</Txt> : null}</View>
            <Icon name="chevron-left" size={16} color={c.inkFaint} />
          </Pressable>
        )} />
    </Screen>
  );
}
