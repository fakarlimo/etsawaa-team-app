import { useMemo, useRef, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { usePreventRemove } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { errorText } from '../../portal/lib/api';
import {
  blankTeamJob, cleanOwnJob, cleanTeamJob, hasOwnChanges, mergeJob, useEmployeeJob, useJobOverview, useRemindJob,
  pick, useSaveEmployeeJob, useSaveTeamJob, useTeamJob, type JobLang, type JobState, type OwnJob, type TeamJob, type TeamRecord,
} from '../../portal/lib/job-descriptions';
import { sortStaff } from '../../portal/lib/staff-order';
import { useTheme } from '../../theme/ThemeProvider';
import { font } from '../../theme/tokens';
import { confirmAction } from '../../ui/confirm';
import { CheckCircle, Chips, ToggleRow } from '../../ui/controls';
import { toast } from '../../ui/Overlays';
import { Bone, Button, Card, Empty, Icon, Row as HRow, Tag, Txt } from '../../ui/primitives';
import { Screen } from '../../ui/Screen';
import { SuspendedToggle } from '../staff/SuspendedToggle';
import { JobView, LangField, LangSwitch, SectionsEditor, longDate, number } from './JobParts';

/* Same as the website's JobDescriptionsPage (fbc04e4): overview with teams and employees, then an editor for either. */
type View_ = { kind: 'list' } | { kind: 'team'; id: string } | { kind: 'employee'; id: string };
type Tab = 'teams' | 'people';

export function JobDescriptionsPage() {
  const [view, setView] = useState<View_>({ kind: 'list' });
  const [tab, setTab] = useState<Tab>('teams');
  const back = () => setView({ kind: 'list' });
  if (view.kind === 'team') return <TeamEditor team={view.id} onClose={back} />;
  if (view.kind === 'employee') return <EmployeeEditor employee={view.id} onClose={back} />;
  return <Overview tab={tab} setTab={setTab} open={setView} />;
}

const readState = (p: JobState) => (!mergeJob(p) ? 'none' : p.needs_read ? 'unread' : 'read');

function Loading({ title }: { title: string }) {
  return <Screen title={title}><Bone style={{ height: 90, borderRadius: 20 }} /><Bone style={{ height: 160, borderRadius: 20 }} /><Bone style={{ height: 160, borderRadius: 20 }} /></Screen>;
}
function Failed({ title, retry }: { title: string; retry: () => void }) {
  const { t } = useTranslation();
  return <Screen title={title}><Empty icon="circle-alert" title={t('Something went wrong')} /><Button title={t('Retry')} onPress={retry} /></Screen>;
}

function useRemind() {
  const { t } = useTranslation();
  const remind = useRemindJob();
  const send = async (p: JobState) => {
    try { await remind.mutateAsync(p.employee_id); toast(t('A reminder was sent to {{name}}.', { name: p.full_name })); }
    catch (error) { toast(errorText(error)); }
  };
  return { send, busy: remind.isPending };
}

function Overview({ tab, setTab, open }: { tab: Tab; setTab: (tab: Tab) => void; open: (view: View_) => void }) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const query = useJobOverview();
  const remind = useRemind();
  const [showSuspended, setShowSuspended] = useState(false);
  const title = t('Job descriptions');
  if (query.isPending) return <Loading title={title} />;
  if (query.isError || !query.data) return <Failed title={title} retry={() => void query.refetch()} />;
  const { teams } = query.data;
  const people = sortStaff(query.data.people);
  const active = people.filter((p) => p.active !== false);
  const suspended = people.length - active.length;
  const shown = showSuspended ? people : active;
  const n = (value: number) => number(value, i18n.language);
  const withJob = active.filter((p) => readState(p) !== 'none');
  const unread = withJob.filter((p) => p.needs_read);
  const stats: [string, string, string][] = [
    ['Teams with a description', `${n(teams.filter((x) => x.updated_at).length)} / ${n(teams.length)}`, 'users'],
    ['Employees with a description', `${n(withJob.length)} / ${n(active.length)}`, 'briefcase'],
    ['Read the latest version', n(withJob.length - unread.length), 'circle-check'],
    ['Not read yet', n(unread.length), 'clock-3'],
  ];
  return (
    <Screen title={title} scroll={false}>
      <ScrollView contentContainerStyle={{ gap: 12, padding: 16, paddingBottom: insets.bottom + 40 }}
        refreshControl={<RefreshControl refreshing={query.isRefetching} onRefresh={() => void query.refetch()} />}>
        <Txt v="small" color={c.inkMuted} style={{ marginTop: 8, marginHorizontal: 8 }}>{t('Write one description for each team. Every member gets it, and you can add tasks for one person.')}</Txt>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {stats.map(([label, value, icon]) => (
            <Card key={label} style={{ flexBasis: '47%', flexGrow: 1, gap: 4 }}>
              <Icon name={icon} size={18} color={c.brand} />
              <Txt v="xs" color={c.inkMuted}>{t(label)}</Txt>
              <Txt v="h2">{value}</Txt>
            </Card>
          ))}
        </View>
        <Chips<Tab> bleed={false} value={tab} onChange={setTab} items={[{ key: 'teams', label: t('Teams') }, { key: 'people', label: t('Employees') }]} />
        {tab === 'teams' ? <>
          {!teams.length ? <Txt v="small" color={c.inkMuted}>{t('There are no teams yet. Add a team from the Teams page first.')}</Txt> : null}
          {teams.map((team) => {
            const members = active.filter((p) => p.team_id === team.id);
            const waiting = members.filter((p) => p.needs_read).length;
            return (
              <Card key={team.id} style={{ gap: 8 }}>
                <HRow gap={8}>
                  <Txt v="h3" style={{ flex: 1 }}>{i18n.language === 'en' && team.name_en ? team.name_en : team.name}</Txt>
                  <Tag text={t(team.updated_at ? 'Written' : 'Not written yet')} tone={team.updated_at ? 'ok' : 'warn'} />
                </HRow>
                {team.title ? <Txt v="body" color={c.inkMuted}>{i18n.language === 'en' && team.title_en ? team.title_en : team.title}</Txt> : null}
                <HRow gap={6} style={{ flexWrap: 'wrap' }}>
                  <Tag text={t('{{count}} members', { count: members.length, value: n(members.length) })} />
                  {team.updated_at ? <Tag text={t('{{count}} sections', { count: team.sections, value: n(team.sections) })} /> : null}
                  {team.updated_at ? <Tag text={t('Updated {{date}}', { date: longDate(team.updated_at, i18n.language) })} /> : null}
                  {waiting > 0 ? <Tag tone="warn" text={t('{{count}} not read yet', { count: waiting, value: n(waiting) })} /> : null}
                </HRow>
                <Button small kind={team.updated_at ? 'soft' : 'primary'} icon="pencil-line" style={{ alignSelf: 'flex-start' }}
                  title={t(team.updated_at ? 'Edit the description' : 'Write the description')} onPress={() => open({ kind: 'team', id: team.id })} />
              </Card>
            );
          })}
        </> : <>
          <View style={{ alignItems: 'flex-start' }}><SuspendedToggle count={suspended} show={showSuspended} onToggle={() => setShowSuspended(!showSuspended)} /></View>
          {shown.map((p) => {
            const job = mergeJob(p, i18n.language === 'en' ? 'en' : 'ar');
            const state = readState(p);
            const own = p.own?.content;
            return (
              <Card key={p.employee_id} style={{ gap: 8, opacity: p.active === false ? 0.6 : 1 }} onPress={() => open({ kind: 'employee', id: p.employee_id })}>
                <View>
                  <Txt v="bodyBold">{p.full_name}</Txt>
                  <Txt v="xs" color={c.inkMuted}>{job?.title || p.job_title || '—'} · {(i18n.language === 'en' && p.team_name_en) || p.team_name || t('No team')}</Txt>
                </View>
                <HRow gap={6} style={{ flexWrap: 'wrap' }}>
                  <Tag tone={!job ? 'gray' : hasOwnChanges(own) ? 'blue' : 'gray'}
                    text={t(!job ? 'No description' : own?.sections?.length ? 'Team description + own tasks' : hasOwnChanges(own) ? 'Team description, changed for them' : 'Team description')} />
                  {state !== 'none' ? <Tag tone={state === 'read' ? 'ok' : 'warn'}
                    text={state === 'read' ? t('Read {{date}}', { date: longDate(p.last_read!, i18n.language) }) : t('Not read yet')} /> : null}
                </HRow>
                <HRow gap={8}>
                  {state === 'unread' && p.active !== false ? <Button small kind="ghost" icon="bell-ring" title={t('Remind')} disabled={remind.busy} onPress={() => void remind.send(p)} /> : null}
                  <Button small kind="soft" icon="pencil-line" title={t('Edit')} onPress={() => open({ kind: 'employee', id: p.employee_id })} />
                </HRow>
              </Card>
            );
          })}
        </>}
      </ScrollView>
    </Screen>
  );
}

/** Leaving with unsaved changes asks first (back gesture, Cancel and the back link). */
function useLeave(changed: boolean, onClose: () => void) {
  const closing = useRef(false);
  usePreventRemove(changed, ({ repeat }) => {
    void confirmAction({ title: 'Discard your changes?', message: 'Nothing you changed will be saved.', confirmLabel: 'Discard', danger: true })
      .then((ok) => { if (ok) repeat(); });
  });
  return async () => {
    if (closing.current) return;
    if (changed && !(await confirmAction({ title: 'Discard your changes?', message: 'Nothing you changed will be saved.', confirmLabel: 'Discard', danger: true }))) return;
    closing.current = true;
    onClose();
  };
}

function EditFooter({ changed, saving, reread, setReread, rereadLabel, preview, setPreview, onCancel, onSave }: {
  changed: boolean; saving: boolean; reread: boolean; setReread: (v: boolean) => void; rereadLabel?: string;
  preview: boolean; setPreview: (v: boolean) => void; onCancel: () => void; onSave: () => void;
}) {
  const { t } = useTranslation();
  return (
    <View style={{ gap: 8 }}>
      {rereadLabel ? <ToggleRow label={t(rereadLabel)} value={reread} onChange={setReread} /> : null}
      <HRow gap={8}>
        <Button kind="ghost" title={t('Cancel')} onPress={onCancel} />
        <Button kind="soft" icon={preview ? 'pencil-line' : 'eye'} title={t(preview ? 'Back to editing' : 'Preview')} onPress={() => setPreview(!preview)} />
        <Button title={t(saving ? 'Saving…' : 'Save')} style={{ flex: 1 }} disabled={saving || !changed} onPress={onSave} />
      </HRow>
    </View>
  );
}

function EditBanner({ text }: { text: string }) {
  const { c } = useTheme();
  return <Card style={{ backgroundColor: c.blueSoft }}><HRow gap={8}><Icon name="pencil-line" size={18} color={c.blue} /><Txt v="small" color={c.blue} style={{ flex: 1, fontFamily: font.bold }}>{text}</Txt></HRow></Card>;
}

function TeamEditor({ team, onClose }: { team: string; onClose: () => void }) {
  const { t } = useTranslation();
  const query = useTeamJob(team);
  if (query.isPending) return <Loading title={t('Job descriptions')} />;
  if (query.isError || !query.data) return <Failed title={t('Job descriptions')} retry={() => void query.refetch()} />;
  return <TeamForm record={query.data} onClose={onClose} />;
}

function TeamForm({ record, onClose }: { record: TeamRecord; onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const [lang, setLang] = useState<JobLang>(i18n.language === 'en' ? 'en' : 'ar');
  const insets = useSafeAreaInsets();
  const save = useSaveTeamJob();
  const [draft, setDraft] = useState<TeamJob>(() => (record.content ? JSON.parse(JSON.stringify(record.content)) as TeamJob : blankTeamJob(record.team_name)));
  const [reread, setReread] = useState(true);
  const [preview, setPreview] = useState(false);
  const [saved, setSaved] = useState(false);
  const original = useMemo(() => JSON.stringify(draft), []); // eslint-disable-line react-hooks/exhaustive-deps
  const changed = !saved && (JSON.stringify(draft) !== original || !record.updated_at);
  const leave = useLeave(changed, onClose);
  const submit = async () => {
    const { doc, problem } = cleanTeamJob(draft);
    if (problem) { toast(t(problem)); return; }
    try {
      await save.mutateAsync({ team: record.team_id, content: doc, expected: record.updated_at, reread: !!record.updated_at && reread });
      toast(t('The job description was saved.'));
      setSaved(true);
      setTimeout(onClose, 0);
    } catch (error) { toast(errorText(error)); }
  };
  const banner = t(record.updated_at ? 'Editing the description of {{name}}' : 'New description for {{name}}', { name: record.team_name });
  return (
    <Screen title={t('Job descriptions')} scroll={false}
      footer={<EditFooter changed={changed} saving={save.isPending} reread={reread} setReread={setReread}
        rereadLabel={record.updated_at ? 'Ask the team to read it again' : undefined} preview={preview} setPreview={setPreview}
        onCancel={() => void leave()} onSave={() => void submit()} />}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 12, padding: 16, paddingBottom: insets.bottom + 40 }}>
        <BackLink onPress={() => void leave()} />
        <EditBanner text={banner} />
        <LangSwitch lang={lang} setLang={setLang} />
        {preview ? <JobView job={mergeJob({ team: { content: cleanTeamJob(draft).doc, updated_at: '', reread_at: '' }, own: null, team_name: record.team_name, job_title: '' }, lang)!} /> : <>
          <Card style={{ gap: 10 }}>
            <LangField row={draft} field="title" lang={lang} onChange={setDraft} label="Job title" max={120} />
            <LangField row={draft} field="reports_to" lang={lang} onChange={setDraft} label="Reports to" max={120} placeholder={t('For example: the team leader')} />
            <LangField row={draft} field="purpose" lang={lang} onChange={setDraft} label="Purpose of the job" area max={2000} placeholder={t('One or two sentences on why this job exists.')} />
          </Card>
          <SectionsEditor key={lang} lang={lang} sections={draft.sections} onChange={(sections) => setDraft({ ...draft, sections })} />
        </>}
      </ScrollView>
    </Screen>
  );
}

function BackLink({ onPress }: { onPress: () => void }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', paddingVertical: 4 }}>
      <Icon name="arrow-right" size={16} color={c.blue} /><Txt v="small" color={c.blue} style={{ fontFamily: font.bold }}>{t('Back to job descriptions')}</Txt>
    </Pressable>
  );
}

function EmployeeEditor({ employee, onClose }: { employee: string; onClose: () => void }) {
  const { t } = useTranslation();
  const query = useEmployeeJob(employee);
  if (query.isPending) return <Loading title={t('Job descriptions')} />;
  if (query.isError || !query.data) return <Failed title={t('Job descriptions')} retry={() => void query.refetch()} />;
  return <EmployeeForm state={query.data} onClose={onClose} />;
}

function EmployeeForm({ state, onClose }: { state: JobState; onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const save = useSaveEmployeeJob();
  const remind = useRemind();
  const [draft, setDraft] = useState<OwnJob>(() => ({ title: '', hidden: [], sections: [], ...JSON.parse(JSON.stringify(state.own?.content ?? {})) as OwnJob }));
  const [lang, setLang] = useState<JobLang>(i18n.language === 'en' ? 'en' : 'ar');
  const [reread, setReread] = useState(false);
  const [preview, setPreview] = useState(false);
  const [saved, setSaved] = useState(false);
  const original = useMemo(() => JSON.stringify(draft), []); // eslint-disable-line react-hooks/exhaustive-deps
  const changed = !saved && JSON.stringify(draft) !== original;
  const leave = useLeave(changed, onClose);
  const team = state.team?.content;
  const hidden = new Set(draft.hidden ?? []);
  const first = state.full_name.split(' ')[0];
  const submit = async () => {
    const { doc, problem } = cleanOwnJob(draft, team?.sections);
    if (problem) { toast(t(problem)); return; }
    try {
      await save.mutateAsync({ employee: state.employee_id, content: doc, expected: state.own?.updated_at ?? null, reread });
      toast(t('The job description was saved.'));
      setSaved(true);
      setTimeout(onClose, 0);
    } catch (error) { toast(errorText(error)); }
  };
  const merged = mergeJob({ ...state, own: { content: cleanOwnJob(draft, team?.sections).doc, updated_at: '', reread_at: '' } }, lang);
  return (
    <Screen title={t('Job descriptions')} scroll={false}
      footer={<EditFooter changed={changed} saving={save.isPending} reread={reread} setReread={setReread} rereadLabel="Ask them to read it again"
        preview={preview} setPreview={setPreview} onCancel={() => void leave()} onSave={() => void submit()} />}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 12, padding: 16, paddingBottom: insets.bottom + 40 }}>
        <BackLink onPress={() => void leave()} />
        <EditBanner text={t('Job description of {{name}}', { name: state.full_name })} />
        <LangSwitch lang={lang} setLang={setLang} />
        {preview ? (merged ? <JobView job={merged} name={state.full_name} /> : <Empty icon="briefcase" title={t('Nothing to show yet.')} />) : <>
          <Card style={{ gap: 10 }}>
            <HRow gap={8}>
              <View style={{ flex: 1 }}>
                <Txt v="bodyBold">{state.full_name}</Txt>
                <Txt v="xs" color={c.inkMuted}>{state.team_name ? t('Team: {{name}}', { name: (i18n.language === 'en' && state.team_name_en) || state.team_name }) : t('Not in a team today')}</Txt>
              </View>
              <Tag tone={!merged ? 'gray' : state.needs_read ? 'warn' : 'ok'}
                text={!merged ? t('No description') : state.needs_read ? t('Not read yet') : t('Read {{date}}', { date: longDate(state.last_read!, i18n.language) })} />
            </HRow>
            {state.needs_read && merged ? <Button small kind="ghost" icon="bell-ring" title={t('Remind')} disabled={remind.busy} style={{ alignSelf: 'flex-start' }} onPress={() => void remind.send(state)} /> : null}
            <LangField row={draft} field="title" lang={lang} onChange={setDraft} label="Their own job title (optional)" max={120}
              placeholder={pick(team, 'title', lang) || state.job_title || ''} />
          </Card>
          <Card style={{ gap: 10 }}>
            <Txt v="h3">{t("The team's description")}</Txt>
            {!team ? <Txt v="small" color={c.inkMuted}>{state.team_id ? t('Their team has no description yet. Write it from the Teams tab.') : t('They are not in a team, so only their own tasks below appear.')}</Txt> : <>
              <Txt v="small" color={c.inkMuted}>{t("Untick a section that does not apply to {{name}}. The team's text is edited from the team's description.", { name: first })}</Txt>
              {team.sections.map((s) => {
                const on = !hidden.has(s.id);
                return (
                  <Pressable key={s.id} accessibilityRole="checkbox" accessibilityState={{ checked: on }}
                    onPress={() => setDraft({ ...draft, hidden: on ? [...(draft.hidden ?? []), s.id] : (draft.hidden ?? []).filter((id) => id !== s.id) })}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: c.cardAlt, borderRadius: 14, padding: 10, opacity: on ? 1 : 0.6 }}>
                    <CheckCircle on={on} />
                    <View style={{ flex: 1 }}>
                      <Txt v="bodyBold">{pick(s, 'title', lang)}</Txt>
                      <Txt v="xs" color={c.inkMuted}>{t(on ? 'Shown to them' : 'Hidden from them')} · {t('{{count}} items', { count: s.items.length })}</Txt>
                    </View>
                  </Pressable>
                );
              })}
            </>}
          </Card>
          <Txt v="h3">{t('Tasks only for {{name}}', { name: first })}</Txt>
          <SectionsEditor key={lang} lang={lang} sections={draft.sections ?? []} onChange={(sections) => setDraft({ ...draft, sections })} addLabel="Add a section only for them" />
          {state.reads?.length ? (
            <Card style={{ gap: 6 }}>
              <Txt v="h3">{t('Reading history')}</Txt>
              {state.reads.map((r) => <Txt key={r} v="small" color={c.inkMuted}>{new Intl.DateTimeFormat(i18n.language === 'ar' ? 'ar-EG' : 'en-GB',
                { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hourCycle: 'h12', timeZone: 'Africa/Cairo' }).format(new Date(r))}</Txt>)}
            </Card>
          ) : null}
        </>}
      </ScrollView>
    </Screen>
  );
}
