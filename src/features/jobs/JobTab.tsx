import { useTranslation } from 'react-i18next';
import { errorText } from '../../portal/lib/api';
import { mergeJob, useAcknowledgeJob, useEmployeeJob, useMyJob } from '../../portal/lib/job-descriptions';
import { useTheme } from '../../theme/ThemeProvider';
import { toast } from '../../ui/Overlays';
import { Bone, Button, Card, Empty, Icon, Row as HRow, Txt } from '../../ui/primitives';
import { JobView, longDate } from './JobParts';

/** The job description inside a profile: mine with "I have read it", or an employee's for administrators. */
export function JobTab({ id, name, own }: { id: string; name: string; own: boolean }) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const mine = useMyJob(own);
  const theirs = useEmployeeJob(own ? null : id);
  const query = own ? mine : theirs;
  const ack = useAcknowledgeJob();
  if (query.isPending) return <Bone style={{ height: 220, borderRadius: 24, backgroundColor: c.card }} />;
  const state = query.data;
  const job = state ? mergeJob(state, i18n.language === 'en' ? 'en' : 'ar') : null;
  if (query.isError && !String((query.error as Error)?.message).includes('NOT_FOUND')) {
    return <><Empty icon="circle-alert" title={t('Something went wrong')} /><Button kind="soft" title={t('Retry')} onPress={() => void query.refetch()} /></>;
  }
  if (!state || !job) return <Empty icon="briefcase" title={t(own ? 'Your job description has not been written yet.' : 'No job description yet')} />;
  const read = async () => {
    try { await ack.mutateAsync(undefined); toast(t('Thank you. We recorded that you read it.')); }
    catch (error) { toast(errorText(error)); }
  };
  return (
    <JobView job={job} name={own ? undefined : name}
      actions={state.last_read && !state.needs_read ? <HRow gap={6}><Icon name="circle-check" size={16} color={c.ok} /><Txt v="small" color={c.onHero}>{t('Read on {{date}}', { date: longDate(state.last_read, i18n.language) })}</Txt></HRow> : null}
      notice={own && state.needs_read ? (
        <Card style={{ backgroundColor: c.warnSoft }}>
          <Txt v="small">{t(state.last_read ? 'Your job description was updated. Please read it again, then press “I have read it”.' : 'Please read your job description, then press “I have read it” at the end of the page.')}</Txt>
          <Button small icon="circle-check" title={t('I have read it')} disabled={ack.isPending} onPress={() => void read()} />
        </Card>
      ) : null} />
  );
}
