import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { FlashList } from '@shopify/flash-list';
import { useTranslation } from 'react-i18next';
import { useTeamDirectory } from '../../portal/lib/api';
import { sortStaff } from '../../portal/lib/staff-order';
import { useTeamLabel } from '../../portal/lib/team-names';
import { useTheme } from '../../theme/ThemeProvider';
import { Screen } from '../../ui/Screen';
import { Empty, Icon, Txt } from '../../ui/primitives';
import { SearchField } from '../../ui/controls';
import { PersonAvatar } from '../../features/team/parts';
import { SuspendedToggle, useStaffPicker } from '../../features/staff/SuspendedToggle';

/** All colleagues; a tap opens the profile. */
export default function People() {
  const { t } = useTranslation();
  const { c } = useTheme();
  const q = useTeamDirectory();
  const [search, setSearch] = useState('');
  const teamLabel = useTeamLabel();
  const picker = useStaffPicker(sortStaff(q.data ?? []), []);
  const rows = picker.people.filter((p) => !search.trim() || `${p.full_name} ${p.job_title ?? ''} ${p.team ?? ''}`.toLowerCase().includes(search.trim().toLowerCase()));
  return (
    <Screen title={t('menu.colleagues')} loading={q.isPending} scroll={false} below={<View style={{ gap: 6 }}><SearchField value={search} onChange={setSearch} placeholder={t('Search colleagues')} /><SuspendedToggle count={picker.count} show={picker.show} onToggle={picker.onToggle} /></View>}>
      <FlashList data={rows} keyExtractor={(p) => p.id} contentContainerStyle={{ paddingTop: 16, paddingHorizontal: 16, paddingBottom: 40 }}
        ListEmptyComponent={q.isPending ? null : <Empty icon="users" title={t('No results')} />}
        renderItem={({ item }) => (
          <Pressable onPress={() => router.push(`/people/${item.id}` as Href)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 }}>
            <PersonAvatar person={item} size={46} story={item.id} />
            <View style={{ flex: 1 }}><Txt v="bodyBold">{item.full_name}</Txt>{item.job_title || item.team ? <Txt v="xs" color={c.inkMuted}>{[item.job_title ? t(item.job_title) : '', teamLabel(item.team)].filter(Boolean).join(' · ')}</Txt> : null}</View>
            <Icon name="chevron-forward" size={16} color={c.inkFaint} />
          </Pressable>
        )} />
    </Screen>
  );
}
