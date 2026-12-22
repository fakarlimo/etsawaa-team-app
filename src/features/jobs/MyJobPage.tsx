import { RefreshControl, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { errorText } from '../../portal/lib/api';
import { mergeJob, useAcknowledgeJob, useMyJob } from '../../portal/lib/job-descriptions';
import { useTheme } from '../../theme/ThemeProvider';
import { font } from '../../theme/tokens';
import { toast } from '../../ui/Overlays';
import { Bone, Button, Card, Empty, Icon, Row as HRow, Txt } from '../../ui/primitives';
import { Screen } from '../../ui/Screen';
import { JobView, longDate } from './JobParts';

/** /my-job: the person's job description (same as the website's MyJobPage). */
export function MyJobPage() {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const query = useMyJob();
  const ack = useAcknowledgeJob();
  const title = t('My job description');
  if (query.isPending) return <Screen title={title}><Bone style={{ height: 180, borderRadius: 24 }} /><Bone style={{ height: 240, borderRadius: 20 }} /></Screen>;
  if (query.isError || !query.data) return <Screen title={title}><Empty icon="circle-alert" title={t('Something went wrong')} /><Button title={t('Retry')} onPress={() => void query.refetch()} /></Screen>;
  const state = query.data;
  const job = mergeJob(state, i18n.language === 'en' ? 'en' : 'ar');
  if (!job) return <Screen title={title}><Empty icon="briefcase" title={t('Your job description has not been written yet.')} text={t('The administration will add it soon, and you will get a notification.')} /></Screen>;
  const read = async () => {
    try { await ack.mutateAsync(undefined); toast(t('Thank you. We recorded that you read it.')); }
    catch (error) { toast(errorText(error)); }
  };
  const status = state.needs_read
    ? <Button small kind="soft" icon="circle-check" title={t('I have read it')} disabled={ack.isPending} onPress={() => void read()} style={{ alignSelf: 'flex-start', marginTop: 4 }} />
    : state.last_read ? <HRow gap={6} style={{ marginTop: 4 }}><Icon name="circle-check" size={16} color={c.onHero} /><Txt v="small" color={c.onHero} style={{ fontFamily: font.bold }}>{t('Read on {{date}}', { date: longDate(state.last_read, i18n.language) })}</Txt></HRow> : null;
  const notice = state.needs_read ? (
    <Card style={{ backgroundColor: c.warnSoft }}>
      <HRow gap={8} style={{ alignItems: 'flex-start' }}>
        <Icon name="bell-ring" size={18} color="#B45309" />
        <Txt v="small" color={c.ink} style={{ flex: 1, lineHeight: 22 }}>{state.last_read ? t('Your job description was updated. Please read it again, then press “I have read it”.')
          : t('Please read your job description, then press “I have read it” at the end of the page.')}</Txt>
      </HRow>
    </Card>
  ) : null;
  return (
    <Screen title={title} scroll={false}
      footer={state.needs_read ? <Button icon="circle-check" title={t('I have read it')} disabled={ack.isPending} onPress={() => void read()} /> : undefined}>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 40 }}
        refreshControl={<RefreshControl refreshing={query.isRefetching} onRefresh={() => void query.refetch()} />}>
        <View><JobView job={job} actions={status} notice={notice} /></View>
      </ScrollView>
    </Screen>
  );
}
