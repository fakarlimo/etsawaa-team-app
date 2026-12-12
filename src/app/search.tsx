import { useState } from 'react';
import { View } from 'react-native';
import { router, type Href } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { useProfile } from '../state/session';
import { supabase, useRows } from '../portal/lib/api';
import { statusLabel } from '../portal/lib/status-labels';
import { STATUS, type StatusKey } from '../theme/tokens';
import { Screen } from '../ui/Screen';
import { Button, Empty, IconBox, StatusPill, Tag, Txt } from '../ui/primitives';
import { ListRow, SearchField } from '../ui/controls';

const ROUTE: Record<string, string> = { merchant: 'merchants', shipping: 'shipping', packaging: 'packaging' };

/** Search records by name, like the search box at the top of the website. Opens the record directly. */
export default function SearchPage() {
  const { t } = useTranslation();
  const [q, setQ] = useState('');
  const ready = q.trim().length >= 2;
  const term = q.trim();
  const business = useQuery({
    queryKey: ['rows', 'business_records', 'search', useProfile()?.id, term], enabled: ready,
    queryFn: async ({ signal }) => {
      const pattern = term.replace(/[\\%_]/g, '\\$&');
      const { data, error } = await supabase.from('business_records').select('id,name,status,kind')
        .eq('archived', false).ilike('name', `%${pattern}%`).order('name').order('id').limit(30).abortSignal(signal);
      if (error) throw error;
      return data;
    },
  });
  const rules = useRows('status_filter_visibility').data ?? [];
  const hits = business.data ?? [];
  return (
    <Screen title={t('Search records…')} below={<SearchField value={q} onChange={setQ} placeholder={t('Search records…')} />}>
      <View style={{ gap: 8 }}>
        {hits.map((b) => (
          <ListRow key={b.id} leading={<IconBox name={b.kind === 'merchant' ? 'store' : b.kind === 'shipping' ? 'truck' : 'package'} tone="blue" />} title={b.name}
            sub={t(b.kind === 'merchant' ? 'Merchants' : b.kind === 'shipping' ? 'Shipping' : 'Packaging')}
            trailing={b.status in STATUS ? <StatusPill status={b.status as StatusKey} label={t(statusLabel(b.kind, b.status, rules))} /> : <Tag text={t(statusLabel(b.kind, b.status, rules))} />}
            onPress={() => router.push(`/${ROUTE[b.kind]}/${b.id}` as Href)} />
        ))}
        {business.isLoading && <Txt center>{t('Loading')}</Txt>}
        {business.isError && <><Txt center>{t('Something went wrong')}</Txt><Button title={t('Retry')} onPress={() => void business.refetch()} /></>}
        {ready && business.isSuccess && !hits.length ? <Empty icon="search-x" title={t('No matching results')} /> : null}
        {!ready ? <Txt v="small" center>{t('search.hint')}</Txt> : null}
      </View>
    </Screen>
  );
}
