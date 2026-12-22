import { useTeamLabel } from '../../portal/lib/team-names';
import { useMemo, useState, type ReactNode } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import {
  groupJobItems, jobKinds, langKey, move, newItem, newSection, type JobItem, type JobKind, type JobLang, type JobSection, type MergedJob,
} from '../../portal/lib/job-descriptions';
import { useTheme } from '../../theme/ThemeProvider';
import { font } from '../../theme/tokens';
import { confirmAction } from '../../ui/confirm';
import { Chips, Field } from '../../ui/controls';
import { Picker } from '../../ui/Picker';
import { Button, Card, Icon, Row as HRow, Txt } from '../../ui/primitives';
import { dirStyle } from '../../ui/textDir';

/* Same as the website's JobParts.tsx (fbc04e4). */
export const KIND_LABEL: Record<JobKind, string> = { point: 'Point', paragraph: 'Paragraph', kpi: 'Measure with target', tag: 'Skill tag' };
export const number = (n: number, language: string) => new Intl.NumberFormat(language === 'ar' ? 'ar-EG' : 'en-GB').format(n);
export const longDate = (value: string, language: string) =>
  new Intl.DateTimeFormat(language === 'ar' ? 'ar-EG' : 'en-GB', { dateStyle: 'long', timeZone: 'Africa/Cairo' }).format(new Date(value));

/** Arabic / English switch for the editors; English fields fall back to Arabic for readers. */
export function LangSwitch({ lang, setLang }: { lang: JobLang; setLang: (lang: JobLang) => void }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  return (
    <Card style={{ gap: 8 }}>
      <Txt v="bodyBold">{t('Writing language')}</Txt>
      <Chips<JobLang> bleed={false} value={lang} onChange={setLang} items={[{ key: 'ar', label: 'العربية' }, { key: 'en', label: 'English' }]} />
      {lang === 'en' ? <Txt v="xs" color={c.inkMuted}>{t('Leave a field empty to show the Arabic text to English readers.')}</Txt> : null}
    </Card>
  );
}

/** Text input bound to one language; in English it shows the Arabic text as a hint. */
export function LangField<T extends object>({ row, field, lang, onChange, label, area, max = 4000, placeholder }: {
  row: T; field: string; lang: JobLang; onChange: (row: T) => void; label: string; area?: boolean; max?: number; placeholder?: string;
}) {
  const { t } = useTranslation();
  const r = row as Record<string, unknown>;
  const key = langKey(field, lang);
  const value = typeof r[key] === 'string' ? r[key] as string : '';
  const arabic = typeof r[field] === 'string' ? r[field] as string : '';
  return <Field label={t(label)} multiline={area} maxLength={max} value={value} placeholder={lang === 'en' ? arabic : placeholder}
    onChangeText={(v) => onChange({ ...row, [key]: v })} />;
}

/** The reader view: hero with the title, then one card per section. */
export function JobView({ job, name, actions, notice }: { job: MergedJob; name?: string; actions?: ReactNode; notice?: ReactNode }) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const teamLabel = useTeamLabel();
  return (
    <View style={{ gap: 12 }}>
      <View style={{ backgroundColor: c.hero, borderRadius: 24, padding: 18, gap: 8 }}>
        <View style={{ width: 52, height: 52, borderRadius: 16, backgroundColor: c.onHeroSoft, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="briefcase" size={26} color={c.onHero} />
        </View>
        <Txt v="xs" color={c.onHeroMuted}>{name ? t('Job description of {{name}}', { name }) : t('My job description')}</Txt>
        <Txt v="title" color={c.onHero}>{job.title || t('Job description')}</Txt>
        <HRow gap={8} style={{ flexWrap: 'wrap' }}>
          {job.team ? <Pill text={t('Team: {{name}}', { name: teamLabel(job.team) })} /> : null}
          {job.reports_to ? <Pill text={t('Reports to: {{name}}', { name: job.reports_to })} /> : null}
        </HRow>
        {actions}
      </View>
      {notice}
      {job.purpose ? (
        <Card style={{ gap: 6 }}>
          <Txt v="h3">{t('Purpose of the job')}</Txt>
          <Txt v="body" selectable style={{ lineHeight: 24 }}>{job.purpose}</Txt>
        </Card>
      ) : null}
      {job.sections.map((s, i) => (
        <Card key={s.id} style={{ gap: 10, ...(s.personal ? { borderWidth: 1.5, borderColor: c.blue } : null) }}>
          <HRow gap={10}>
            <View style={{ width: 36, height: 36, borderRadius: 12, backgroundColor: s.personal ? c.blueSoft : c.brandSoft, alignItems: 'center', justifyContent: 'center' }}>
              {s.personal ? <Icon name="user-round" size={18} color={c.blue} /> : <Txt v="bodyBold" color={c.brand}>{number(i + 1, i18n.language)}</Txt>}
            </View>
            <Txt v="h3" style={{ flex: 1 }}>{s.title}</Txt>
            {s.personal ? <View style={{ backgroundColor: c.blueSoft, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 }}>
              <Txt v="xs" color={c.blue} style={{ fontFamily: font.bold }}>{t('Only for you')}</Txt>
            </View> : null}
          </HRow>
          {groupJobItems(s.items).map((g) => <JobGroup key={g.items[0].id} kind={g.kind} items={g.items} />)}
        </Card>
      ))}
    </View>
  );
}

function Pill({ text }: { text: string }) {
  const { c } = useTheme();
  return (
    <View style={{ backgroundColor: c.onHeroSoft, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 }}>
      <Txt v="xs" color={c.onHero} style={{ fontFamily: font.bold }}>{text}</Txt>
    </View>
  );
}

function JobGroup({ kind, items }: { kind: JobKind; items: JobItem[] }) {
  const { c } = useTheme();
  if (kind === 'point') return (
    <View style={{ gap: 6 }}>
      {items.map((i) => (
        <HRow key={i.id} gap={8} style={{ alignItems: 'flex-start' }}>
          <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: c.brand, marginTop: 10 }} />
          <Txt v="body" selectable style={{ flex: 1, lineHeight: 24 }}>{i.text}</Txt>
        </HRow>
      ))}
    </View>
  );
  if (kind === 'tag') return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
      {items.map((i) => (
        <View key={i.id} style={{ backgroundColor: c.cardAlt, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6, borderWidth: 1, borderColor: c.line }}>
          <Txt v="small" style={{ fontFamily: font.bold }}>{i.text}</Txt>
        </View>
      ))}
    </View>
  );
  if (kind === 'kpi') return (
    <View style={{ gap: 6 }}>
      {items.map((i) => (
        <HRow key={i.id} gap={8} style={{ backgroundColor: c.cardAlt, borderRadius: 14, padding: 10 }}>
          <Txt v="body" selectable style={{ flex: 1 }}>{i.text}</Txt>
          {i.value ? <View style={{ backgroundColor: c.okSoft, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 }}>
            <Txt v="small" color={c.ok} style={{ fontFamily: font.heavy }}>{i.value}</Txt>
          </View> : null}
        </HRow>
      ))}
    </View>
  );
  return <>{items.map((i) => <Txt key={i.id} v="body" selectable style={{ lineHeight: 24 }}>{i.text}</Txt>)}</>;
}

export function Tool({ icon, label, onPress, disabled, danger }: { icon: string; label: string; onPress: () => void; disabled?: boolean; danger?: boolean }) {
  const { c } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={onPress} hitSlop={4}
      style={{ width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: danger ? c.brandSoft : c.cardAlt, opacity: disabled ? 0.4 : 1 }}>
      <Icon name={icon} size={15} color={danger ? c.brand : c.ink} />
    </Pressable>
  );
}

/** Editor for a list of sections (the team's sections, or one person's own sections). */
export function SectionsEditor({ sections, onChange, lang, addLabel = 'Add a new section' }: {
  sections: JobSection[]; onChange: (sections: JobSection[]) => void; lang: JobLang; addLabel?: string;
}) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const [open, setOpen] = useState<string | null>(sections[0]?.id ?? null);
  const setSection = (id: string, next: Partial<JobSection>) => onChange(sections.map((s) => (s.id === id ? { ...s, ...next } : s)));
  return (
    <>
      {sections.map((section, index) => {
        const expanded = open === section.id;
        return (
          <Card key={section.id} style={{ gap: 10, borderWidth: expanded ? 1.5 : 0, borderColor: c.blue }}>
            <HRow gap={8}>
              <View style={{ width: 34, height: 34, borderRadius: 11, backgroundColor: c.brandSoft, alignItems: 'center', justifyContent: 'center' }}>
                <Txt v="bodyBold" color={c.brand}>{index + 1}</Txt>
              </View>
              <TextInput value={(lang === 'en' ? section.title_en : section.title) ?? ''} maxLength={160} placeholderTextColor={c.inkFaint} accessibilityLabel={t('Section title')}
                placeholder={lang === 'en' ? section.title || t('Section title') : t('Section title')}
                onFocus={() => setOpen(section.id)} onChangeText={(v) => setSection(section.id, lang === 'en' ? { title_en: v } : { title: v })}
                style={{ flex: 1, fontFamily: font.bold, fontSize: 16, color: c.ink, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: c.line, ...dirStyle((lang === 'en' ? section.title_en : section.title) || (lang === 'en' ? 'a' : 'ا')) }} />
            </HRow>
            <HRow gap={6} style={{ flexWrap: 'wrap' }}>
              <Txt v="xs" color={c.inkMuted} style={{ flex: 1 }}>{t('{{count}} items', { count: section.items.length })}</Txt>
              <Tool icon="arrow-up" label={t('Move up')} disabled={index === 0} onPress={() => onChange(move(sections, index, -1))} />
              <Tool icon="arrow-down" label={t('Move down')} disabled={index === sections.length - 1} onPress={() => onChange(move(sections, index, 1))} />
              <Tool icon="trash-2" label={t('Delete section')} danger onPress={async () => {
                if (!(await confirmAction({ title: 'Delete the section “{{name}}”?', values: { name: section.title || t('Untitled') }, message: 'All its items are deleted too. You can still cancel before saving.', confirmLabel: 'Delete', danger: true }))) return;
                onChange(sections.filter((s) => s.id !== section.id));
              }} />
              <Button small kind="ghost" title={t(expanded ? 'Close' : 'Edit')} onPress={() => setOpen(expanded ? null : section.id)} />
            </HRow>
            {expanded ? <View style={{ gap: 10 }}>
              {section.items.map((item, at) => (
                <JobItemEditor key={item.id} item={item} lang={lang} first={at === 0} last={at === section.items.length - 1}
                  onChange={(next) => setSection(section.id, { items: section.items.map((i) => (i.id === item.id ? next : i)) })}
                  onMove={(by) => setSection(section.id, { items: move(section.items, at, by) })}
                  onDelete={() => setSection(section.id, { items: section.items.filter((i) => i.id !== item.id) })} />
              ))}
              <Txt v="xs" color={c.inkMuted}>{t('Add')}:</Txt>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {jobKinds.map((kind) => <Button key={kind} small kind="soft" icon="plus" title={t(KIND_LABEL[kind])} onPress={() => setSection(section.id, { items: [...section.items, newItem(kind)] })} />)}
              </View>
            </View> : null}
          </Card>
        );
      })}
      <Pressable onPress={() => { const s = newSection(); onChange([...sections, s]); setOpen(s.id); }}
        style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, padding: 16, borderRadius: 20, borderWidth: 1.5, borderStyle: 'dashed', borderColor: c.inkFaint }}>
        <Icon name="plus" size={18} color={c.ink} /><Txt v="bodyBold">{t(addLabel)}</Txt>
      </Pressable>
    </>
  );
}

function JobItemEditor({ item, lang, first, last, onChange, onMove, onDelete }: {
  item: JobItem; lang: JobLang; first: boolean; last: boolean; onChange: (item: JobItem) => void; onMove: (by: -1 | 1) => void; onDelete: () => void;
}) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const kinds = useMemo(() => jobKinds.map((k) => ({ value: k, label: t(KIND_LABEL[k]) })), [t]);
  return (
    <View style={{ gap: 8, backgroundColor: c.cardAlt, borderRadius: 16, padding: 10 }}>
      <HRow gap={6} style={{ alignItems: 'flex-end' }}>
        <View style={{ flex: 1 }}><Picker label={t('Item type')} value={item.kind} options={kinds} onChange={(kind) =>
          onChange({ id: item.id, kind, text: item.text, ...(item.text_en ? { text_en: item.text_en } : {}),
            ...(kind === 'kpi' ? { value: item.value ?? '', value_en: item.value_en ?? '' } : {}) })} /></View>
        <Tool icon="arrow-up" label={t('Move up')} disabled={first} onPress={() => onMove(-1)} />
        <Tool icon="arrow-down" label={t('Move down')} disabled={last} onPress={() => onMove(1)} />
        <Tool icon="trash-2" label={t('Delete item')} danger onPress={onDelete} />
      </HRow>
      <LangField row={item} field="text" lang={lang} onChange={onChange} label={item.kind === 'kpi' ? 'What we measure' : item.kind === 'tag' ? 'Skill' : 'Text'}
        area={item.kind !== 'tag'} max={item.kind === 'tag' ? 200 : 4000} />
      {item.kind === 'kpi' ? <LangField row={item} field="value" lang={lang} onChange={onChange} label="Target" max={200} /> : null}
    </View>
  );
}
