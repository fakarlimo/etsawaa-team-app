import { useTeamLabel } from '../../portal/lib/team-names';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Pressable, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { rpc } from '../../portal/lib/api';
import type { Row } from '../../portal/lib/domain';
import { useTheme } from '../../theme/ThemeProvider';
import { font } from '../../theme/tokens';
import { AdminShield, showsAdminBadge } from '../../ui/AdminBadge';
import { SearchField } from '../../ui/controls';
import { Sheet } from '../../ui/Overlays';
import { Card, Row as HRow, Txt } from '../../ui/primitives';
import { PersonAvatar } from '../team/parts';

const ITEM = 64;

/**
 * Own profile, above the composer: one row of colleagues that fits the width (never scrolls or wraps),
 * then "+N / Show all". An employee sees their team; an administrator sees everyone.
 * Only active people who are not suspended.
 */
export function ColleaguesStrip({ person, admin }: { person: Row; admin: boolean }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  // team_profile_colleagues: my teams (members and leaders), or everyone for an administrator;
  // active, working and not suspended. Each person carries their team names.
  const q = useQuery({ queryKey: ['profile-colleagues', person.id], queryFn: () => rpc<Row[]>('team_profile_colleagues', {}) });
  const [width, setWidth] = useState(0);
  const [open, setOpen] = useState(false);
  const people = q.data ?? [];
  if (!people.length) return null;
  // Like the website: 4 or fewer colleagues show as cards (photo, name, job title), with no "Show all".
  if (people.length <= 4) return (
    <Card style={{ gap: 8 }}>
      <Txt v="h3">{t(admin ? 'All colleagues' : 'Your team colleagues')} <Txt v="small" color={c.inkMuted}>({people.length})</Txt></Txt>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {people.map((p) => (
          <Pressable key={p.id} onPress={() => router.push(`/people/${p.id}` as Href)}
            style={{ flexBasis: '48%', flexGrow: 1, alignItems: 'center', gap: 4, padding: 12, borderRadius: 18, backgroundColor: c.cardAlt }}>
            <PersonAvatar person={p} size={64} story={p.id} />
            <HRow gap={4} style={{ maxWidth: '100%' }}>
              {showsAdminBadge(p) ? <AdminShield size={14} /> : null}
              <Txt v="small" lines={1} style={{ fontFamily: font.bold, flexShrink: 1 }}>{p.full_name}</Txt>
            </HRow>
            {p.job_title ? <Txt v="xs" lines={1} color={c.inkMuted}>{t(p.job_title)}</Txt> : null}
          </Pressable>
        ))}
      </View>
    </Card>
  );
  const fit = Math.max(1, Math.floor((width + 6) / (ITEM + 6)));
  const shown = people.length <= fit ? people : people.slice(0, fit - 1);
  const more = people.length - shown.length;
  return (
    <Card style={{ gap: 8 }}>
      <Txt v="h3">{t(admin ? 'All colleagues' : 'Your team colleagues')} <Txt v="small" color={c.inkMuted}>({people.length})</Txt></Txt>
      <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ flexDirection: 'row', gap: 6 }}>
        {width ? shown.map((p) => (
          <Pressable key={p.id} onPress={() => router.push(`/people/${p.id}` as Href)} style={{ width: ITEM, alignItems: 'center', gap: 4 }}>
            <PersonAvatar person={p} size={48} story={p.id} />
            <HRow gap={3} style={{ maxWidth: ITEM }}>
              {showsAdminBadge(p) ? <AdminShield size={13} /> : null}
              <Txt v="xs" lines={1} style={{ fontFamily: font.bold, flexShrink: 1 }}>{String(p.full_name || '').split(/\s+/)[0]}</Txt>
            </HRow>
          </Pressable>
        )) : null}
        {width && more > 0 ? (
          <Pressable onPress={() => setOpen(true)} style={{ width: ITEM, alignItems: 'center', gap: 4 }}>
            <View style={{ width: 48, height: 48, borderRadius: 24, borderWidth: 1, borderStyle: 'dashed', borderColor: c.inkFaint, alignItems: 'center', justifyContent: 'center' }}>
              <Txt v="small" color={c.inkMuted} style={{ fontFamily: font.heavy }}>+{more}</Txt>
            </View>
            <Txt v="xs" lines={1} style={{ fontFamily: font.bold }}>{t('Show all')}</Txt>
          </Pressable>
        ) : null}
      </View>
      {more === 0 && people.length > 1 ? <Pressable onPress={() => setOpen(true)}><Txt v="small" color={c.blue}>{t('Show all')}</Txt></Pressable> : null}
      <AllColleagues visible={open} onClose={() => setOpen(false)} people={people} />
    </Card>
  );
}

/** Everyone grouped by team ("No team" last), with a search on name or job title. */
function AllColleagues({ visible, onClose, people }: { visible: boolean; onClose: () => void; people: Row[] }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const teamLabel = useTeamLabel();
  const [search, setSearch] = useState('');
  const q = search.trim().toLowerCase();
  const found = people.filter((p) => !q || `${p.full_name} ${t(p.job_title || '')}`.toLowerCase().includes(q));
  const groups = new Map<string, Row[]>();
  for (const p of found) {
    const teams: string[] = (p.teams ?? []).map((x: Row) => String(x.name));
    for (const k of teams.length ? teams : ['']) groups.set(k, [...(groups.get(k) || []), p]);
  }
  const keys = [...groups.keys()].sort((a, b) => (a ? (b ? a.localeCompare(b) : -1) : 1));
  return (
    <Sheet visible={visible} onClose={onClose} title={t('All colleagues')}>
      <SearchField value={search} onChange={setSearch} placeholder={t('Search by name or job title')} />
      {!found.length ? <Txt v="small" color={c.inkMuted}>{t('No colleagues found')}</Txt> : null}
      {keys.map((k) => (
        <View key={k || 'none'} style={{ gap: 6 }}>
          <Txt v="bodyBold" color={c.inkMuted}>{teamLabel(k) || t('No team')} ({groups.get(k)!.length})</Txt>
          {groups.get(k)!.map((p) => (
            <Pressable key={`${k}-${p.id}`} onPress={() => { onClose(); router.push(`/people/${p.id}` as Href); }}>
              <HRow gap={10}>
                <PersonAvatar person={p} size={40} story={p.id} />
                <View style={{ flex: 1 }}>
                  <HRow gap={5}><Txt v="body" lines={1} style={{ flexShrink: 1 }}>{p.full_name}</Txt>{showsAdminBadge(p) ? <AdminShield size={15} /> : null}</HRow>
                  {p.job_title ? <Txt v="xs" color={c.inkMuted} lines={1}>{t(p.job_title)}</Txt> : null}
                </View>
              </HRow>
            </Pressable>
          ))}
        </View>
      ))}
    </Sheet>
  );
}
