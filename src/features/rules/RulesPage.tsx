import { useMemo, useRef, useState, type ComponentRef } from 'react';
import { Pressable, RefreshControl, ScrollView, TextInput, View } from 'react-native';
import { Image } from 'expo-image';
import { usePreventRemove } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { errorText } from '../../portal/lib/api';
import { isAdminRole } from '../../portal/lib/domain';
import {
  localizeRules,
  cleanRules, groupItems, move, newId, newItem, newSection, ruleIcons, ruleKinds, ruleTones,
  useCompanyRules, useSaveRules, type RuleIcon, type RuleItem, type RuleKind, type RuleSection, type RuleTone, type RulesDoc,
} from '../../portal/lib/company-rules';
import { useSession } from '../../state/session';
import { useTheme } from '../../theme/ThemeProvider';
import { font } from '../../theme/tokens';
import { confirmAction } from '../../ui/confirm';
import { Field, ToggleRow } from '../../ui/controls';
import { toast } from '../../ui/Overlays';
import { Picker } from '../../ui/Picker';
import { Bone, Button, Card, Empty, HeaderButton, Icon, Row as HRow, Txt } from '../../ui/primitives';
import { HugMeaning } from '../../ui/HugMeaning';
import { Screen } from '../../ui/Screen';
import { dirStyle } from '../../ui/textDir';

/* Same choices and labels as the website's RulesPage (lucide names for the app's <Icon>). */
const ICONS: Record<RuleIcon, string> = {
  book: 'book-open', graduation: 'graduation-cap', clock: 'clock-3', alert: 'triangle-alert', calendar: 'calendar-days',
  logout: 'log-out', wallet: 'wallet', shield: 'shield-check', users: 'users', star: 'star', briefcase: 'briefcase', phone: 'phone',
};
const KIND_LABEL: Record<RuleKind, string> = {
  point: 'Point', paragraph: 'Paragraph', amount: 'Line with amount', stat: 'Number card', note: 'Highlighted note',
};
const TONE_LABEL: Record<RuleTone, string> = { neutral: 'Neutral', red: 'Red', green: 'Green', blue: 'Blue', amber: 'Yellow' };
const ICON_LABEL: Record<RuleIcon, string> = {
  book: 'Book', graduation: 'Training', clock: 'Time', alert: 'Warning', calendar: 'Calendar', logout: 'Leaving',
  wallet: 'Money', shield: 'Protection', users: 'Team', star: 'Star', briefcase: 'Work', phone: 'Phone',
};
const number = (n: number, language: string) => new Intl.NumberFormat(language === 'ar' ? 'ar-EG' : 'en-GB').format(n);

function useTone() {
  const { c } = useTheme();
  return (tone?: RuleTone) => tone === 'red' ? { bg: c.brandSoft, fg: c.brand } : tone === 'green' ? { bg: c.okSoft, fg: c.ok }
    : tone === 'blue' ? { bg: c.blueSoft, fg: c.blue } : tone === 'amber' ? { bg: c.warnSoft, fg: '#B45309' } : { bg: c.cardAlt, fg: c.ink };
}

/** /rules: the company rules for everyone; administrators can edit, preview and publish. */
export function RulesPage() {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const profile = useSession((s) => s.profile);
  const admin = isAdminRole(profile?.role);
  const query = useCompanyRules();
  const [draft, setDraft] = useState<RulesDoc | null>(null);
  const [preview, setPreview] = useState(false);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const tops = useRef<Record<string, number>>({});
  const original = useRef('');
  const changed = !!draft && JSON.stringify(draft) !== original.current;
  // Leaving with unsaved changes asks first, like "Cancel".
  usePreventRemove(changed, ({ repeat }) => {
    void confirmAction({ title: 'Discard your changes?', message: 'Nothing you changed will be saved.', confirmLabel: 'Discard', danger: true })
      .then((ok) => { if (ok) repeat(); });
  });

  if (query.isPending) return <Screen title={t('Company rules')}><Bone style={{ height: 180, borderRadius: 24 }} /><Bone style={{ height: 240, borderRadius: 20 }} /></Screen>;
  if (query.isError || !query.data) return <Screen title={t('Company rules')}><Empty icon="circle-alert" title={t('Something went wrong')} /><Button title={t('Retry')} onPress={() => void query.refetch()} /></Screen>;
  const record = query.data;
  const start = () => { const copy = JSON.parse(JSON.stringify(record.content)) as RulesDoc; original.current = JSON.stringify(copy); setDraft(copy); setPreview(false); };
  if (draft && !preview) return <RulesEditor draft={draft} setDraft={setDraft} expected={record.updated_at} changed={changed}
    onPreview={() => setPreview(true)} onClose={() => { original.current = JSON.stringify(draft); setDraft(null); }} />;

  const doc = localizeRules(draft ?? record.content, i18n.language);
  const updated = new Intl.DateTimeFormat(i18n.language === 'ar' ? 'ar-EG' : 'en-GB', { dateStyle: 'long', timeZone: 'Africa/Cairo' }).format(new Date(record.updated_at));
  const jump = (id: string) => scroll.current?.scrollTo({ y: Math.max(0, (tops.current[id] ?? 0) - 8), animated: true });
  return (
    <Screen title={t('Company rules')} scroll={false}
      actions={admin && !draft ? <HeaderButton icon="pencil-line" label={t('Edit the rules')} onPress={start} /> : undefined}>
      <ScrollView ref={scroll} contentContainerStyle={{ gap: 12, padding: 16, paddingBottom: insets.bottom + 40 }}
        refreshControl={draft ? undefined : <RefreshControl refreshing={query.isRefetching} onRefresh={() => void query.refetch()} />}>
        {draft ? (
          <Card style={{ gap: 8, backgroundColor: c.blueSoft }}>
            <HRow gap={8}><Icon name="eye" size={18} color={c.blue} /><Txt v="small" color={c.blue} style={{ flex: 1, fontFamily: font.bold }}>{t('Preview: employees do not see these changes until you save.')}</Txt></HRow>
            <Button small kind="soft" icon="pencil-line" title={t('Back to editing')} onPress={() => setPreview(false)} />
          </Card>
        ) : null}
        <View style={{ backgroundColor: c.hero, borderRadius: 24, padding: 18, gap: 8, overflow: 'hidden' }}>
          <Image source={require('../../../assets/brand/hug-logo.webp')} style={{ width: 118, height: 112 }} contentFit="contain" />
          <Txt v="xs" color={c.onHeroMuted} style={{ alignSelf: 'flex-start' }}>Etsawaa · Hug</Txt>
          <Txt v="title" color={c.onHero}>{doc.title}</Txt>
          {doc.intro ? <Txt v="small" color={c.onHeroMuted} style={{ lineHeight: 22 }}>{doc.intro}</Txt> : null}
          <HRow gap={8} style={{ flexWrap: 'wrap' }}>
            <View style={{ backgroundColor: c.onHeroSoft, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 }}>
              <Txt v="xs" color={c.onHero} style={{ fontFamily: font.bold }}>{t('{{count}} sections', { count: doc.sections.length, value: number(doc.sections.length, i18n.language) })}</Txt>
            </View>
            <View style={{ backgroundColor: c.onHeroSoft, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 }}>
              <Txt v="xs" color={c.onHero}>{t('Last updated: {{date}}', { date: updated })}</Txt>
            </View>
          </HRow>
          {admin && !draft ? <Button small kind="soft" icon="pencil-line" title={t('Edit the rules')} onPress={start} style={{ alignSelf: 'flex-start', marginTop: 4 }} /> : null}
        </View>
        <View style={{ backgroundColor: c.hero, borderRadius: 24, paddingHorizontal: 18, paddingTop: 16, paddingBottom: 8 }}><HugMeaning bare /></View>
        {!doc.sections.length ? <Empty icon="book-open" title={t('No rules have been added yet.')} /> : <>
          <Txt v="small" color={c.inkMuted} style={{ fontFamily: font.bold }}>{t('Contents')}</Txt>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {doc.sections.map((s, i) => (
              <Pressable key={s.id} onPress={() => jump(s.id)} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: c.card, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 8, borderWidth: 1, borderColor: c.line }}>
                <Txt v="xs" color={c.brand} style={{ fontFamily: font.heavy }}>{number(i + 1, i18n.language)}</Txt>
                <Txt v="small" lines={1}>{s.title}</Txt>
              </Pressable>
            ))}
          </ScrollView>
          {doc.sections.map((s, i) => (
            <View key={s.id} onLayout={(e) => { tops.current[s.id] = e.nativeEvent.layout.y; }}>
              <RuleSectionView section={s} index={i} />
            </View>
          ))}
        </>}
      </ScrollView>
    </Screen>
  );
}

function RuleSectionView({ section, index }: { section: RuleSection; index: number }) {
  const { i18n } = useTranslation();
  const { c } = useTheme();
  return (
    <Card style={{ gap: 10 }}>
      <HRow gap={10}>
        <View style={{ width: 36, height: 36, borderRadius: 12, backgroundColor: c.brandSoft, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name={ICONS[section.icon ?? 'book'] ?? 'book-open'} size={18} color={c.brand} />
        </View>
        <Txt v="h3" style={{ flex: 1 }}><Txt v="h3" color={c.brand}>{number(index + 1, i18n.language)}. </Txt>{section.title}</Txt>
      </HRow>
      {groupItems(section.items).map((group) => <RuleGroup key={group.items[0].id} kind={group.kind} items={group.items} />)}
    </Card>
  );
}

function RuleGroup({ kind, items }: { kind: RuleKind; items: RuleItem[] }) {
  const { c } = useTheme();
  const tone = useTone();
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
  if (kind === 'amount') return (
    <View style={{ gap: 6 }}>
      {items.map((i) => { const tn = tone(i.tone ?? 'neutral'); return (
        <HRow key={i.id} gap={8} style={{ backgroundColor: c.cardAlt, borderRadius: 14, padding: 10 }}>
          <Txt v="body" selectable style={{ flex: 1 }}>{i.text}</Txt>
          {i.value ? <View style={{ backgroundColor: tn.bg, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 }}><Txt v="small" color={tn.fg} style={{ fontFamily: font.heavy }}>{i.value}</Txt></View> : null}
        </HRow>
      ); })}
    </View>
  );
  if (kind === 'stat') return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {items.map((i) => { const tn = tone(i.tone ?? 'neutral'); return (
        <View key={i.id} style={{ flexBasis: '47%', flexGrow: 1, backgroundColor: tn.bg, borderRadius: 16, padding: 12, gap: 2 }}>
          <Txt v="xs" color={c.inkMuted}>{i.text}</Txt>
          <Txt v="h2" color={tn.fg}>{i.value}</Txt>
          {i.note ? <Txt v="xs" color={c.inkMuted}>{i.note}</Txt> : null}
        </View>
      ); })}
    </View>
  );
  if (kind === 'note') return <>{items.map((i) => { const tn = tone(i.tone ?? 'amber'); return (
    <View key={i.id} style={{ backgroundColor: tn.bg, borderRadius: 14, padding: 12, borderStartWidth: 4, borderStartColor: tn.fg }}>
      <Txt v="body" selectable color={c.ink} style={{ lineHeight: 24 }}>{i.text}</Txt>
    </View>
  ); })}</>;
  return <>{items.map((i) => <Txt key={i.id} v="body" selectable style={{ lineHeight: 24 }}>{i.text}</Txt>)}</>;
}

function RulesEditor({ draft, setDraft, expected, changed, onPreview, onClose }: {
  draft: RulesDoc; setDraft: (doc: RulesDoc) => void; expected: string; changed: boolean; onPreview: () => void; onClose: () => void;
}) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const save = useSaveRules();
  const [notify, setNotify] = useState(true);
  const [open, setOpen] = useState<string | null>(draft.sections[0]?.id ?? null);
  const setSections = (sections: RuleSection[]) => setDraft({ ...draft, sections });
  const setSection = (id: string, next: Partial<RuleSection>) => setSections(draft.sections.map((s) => (s.id === id ? { ...s, ...next } : s)));
  const cancel = async () => {
    if (changed && !(await confirmAction({ title: 'Discard your changes?', message: 'Nothing you changed will be saved.', confirmLabel: 'Discard', danger: true }))) return;
    onClose();
  };
  const submit = async () => {
    const { doc, problem } = cleanRules(draft);
    if (problem) { toast(t(problem)); return; }
    try { await save.mutateAsync({ content: doc, expected, notify }); toast(t('The rules were saved.')); onClose(); }
    catch (error) { toast(errorText(error)); }
  };
  return (
    <Screen title={t('Edit the rules')} scroll={false}
      footer={<View style={{ gap: 8 }}>
        <ToggleRow label={t('Notify everyone')} value={notify} onChange={setNotify} />
        <HRow gap={8}>
          <Button kind="ghost" title={t('Cancel')} onPress={() => void cancel()} />
          <Button kind="soft" icon="eye" title={t('Preview')} onPress={onPreview} />
          <Button title={t(save.isPending ? 'Saving…' : 'Save and publish')} style={{ flex: 1 }} disabled={save.isPending || !changed} onPress={() => void submit()} />
        </HRow>
      </View>}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 12, padding: 16, paddingBottom: insets.bottom + 40 }}>
        <Card style={{ backgroundColor: c.blueSoft }}><HRow gap={8}><Icon name="pencil-line" size={18} color={c.blue} /><Txt v="small" color={c.blue} style={{ flex: 1, fontFamily: font.bold }}>{t('Editing the rules: employees see changes only after you save.')}</Txt></HRow></Card>
        <Card style={{ gap: 10 }}>
          <Field label={t('Page title')} value={draft.title} maxLength={120} onChangeText={(v) => setDraft({ ...draft, title: v })} />
          <Field label={t('Short description')} multiline value={draft.intro ?? ''} maxLength={1000} onChangeText={(v) => setDraft({ ...draft, intro: v })} />
        </Card>
        {draft.sections.map((section, index) => {
          const expanded = open === section.id;
          return (
            <Card key={section.id} style={{ gap: 10, borderWidth: expanded ? 1.5 : 0, borderColor: c.blue }}>
              <HRow gap={8}>
                <View style={{ width: 34, height: 34, borderRadius: 11, backgroundColor: c.brandSoft, alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name={ICONS[section.icon ?? 'book'] ?? 'book-open'} size={17} color={c.brand} />
                </View>
                <TextInput value={section.title} maxLength={160} placeholder={t('Section title')} placeholderTextColor={c.inkFaint} accessibilityLabel={t('Section title')}
                  onFocus={() => setOpen(section.id)} onChangeText={(v) => setSection(section.id, { title: v })}
                  style={{ flex: 1, fontFamily: font.bold, fontSize: 16, color: c.ink, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: c.line, ...dirStyle(section.title) }} />
              </HRow>
              <HRow gap={6} style={{ flexWrap: 'wrap' }}>
                <Txt v="xs" color={c.inkMuted} style={{ flex: 1 }}>{t('{{count}} items', { count: section.items.length })}</Txt>
                <Tool icon="arrow-up" label={t('Move up')} disabled={index === 0} onPress={() => setSections(move(draft.sections, index, -1))} />
                <Tool icon="arrow-down" label={t('Move down')} disabled={index === draft.sections.length - 1} onPress={() => setSections(move(draft.sections, index, 1))} />
                <Tool icon="copy" label={t('Duplicate section')} onPress={() => {
                  const copy: RuleSection = { ...JSON.parse(JSON.stringify(section)), id: newId(), items: section.items.map((i) => ({ ...i, id: newId() })) };
                  setSections([...draft.sections.slice(0, index + 1), copy, ...draft.sections.slice(index + 1)]); setOpen(copy.id);
                }} />
                <Tool icon="trash-2" label={t('Delete section')} danger onPress={async () => {
                  if (!(await confirmAction({ title: 'Delete the section “{{name}}”?', values: { name: section.title || t('Untitled') }, message: 'All its items are deleted too. You can still cancel before saving.', confirmLabel: 'Delete', danger: true }))) return;
                  setSections(draft.sections.filter((s) => s.id !== section.id));
                }} />
                <Button small kind="ghost" title={t(expanded ? 'Close' : 'Edit')} onPress={() => setOpen(expanded ? null : section.id)} />
              </HRow>
              {expanded ? <View style={{ gap: 10 }}>
                <Txt v="xs" color={c.inkMuted}>{t('Section icon')}</Txt>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  {ruleIcons.map((name) => (
                    <Pressable key={name} accessibilityRole="radio" accessibilityState={{ checked: section.icon === name }} accessibilityLabel={t(ICON_LABEL[name])}
                      onPress={() => setSection(section.id, { icon: name })}
                      style={{ width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: section.icon === name ? c.brand : c.cardAlt }}>
                      <Icon name={ICONS[name]} size={18} color={section.icon === name ? '#fff' : c.inkMuted} />
                    </Pressable>
                  ))}
                </View>
                {section.items.map((item, at) => (
                  <ItemEditor key={item.id} item={item} first={at === 0} last={at === section.items.length - 1}
                    onChange={(next) => setSection(section.id, { items: section.items.map((i) => (i.id === item.id ? next : i)) })}
                    onMove={(by) => setSection(section.id, { items: move(section.items, at, by) })}
                    onDelete={async () => {
                      if ((item.text.trim() || item.value?.trim()) && !(await confirmAction({ title: 'Delete this item?', message: 'You can still cancel before saving.', confirmLabel: 'Delete', danger: true }))) return;
                      setSection(section.id, { items: section.items.filter((i) => i.id !== item.id) });
                    }} />
                ))}
                <Txt v="xs" color={c.inkMuted}>{t('Add')}:</Txt>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  {ruleKinds.map((kind) => <Button key={kind} small kind="soft" icon="plus" title={t(KIND_LABEL[kind])} onPress={() => setSection(section.id, { items: [...section.items, newItem(kind)] })} />)}
                </View>
              </View> : null}
            </Card>
          );
        })}
        <Pressable onPress={() => { const s = newSection(); setSections([...draft.sections, s]); setOpen(s.id); }}
          style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, padding: 16, borderRadius: 20, borderWidth: 1.5, borderStyle: 'dashed', borderColor: c.inkFaint }}>
          <Icon name="plus" size={18} color={c.ink} /><Txt v="bodyBold">{t('Add a new section')}</Txt>
        </Pressable>
      </ScrollView>
    </Screen>
  );
}

function Tool({ icon, label, onPress, disabled, danger }: { icon: string; label: string; onPress: () => void; disabled?: boolean; danger?: boolean }) {
  const { c } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={onPress} hitSlop={4}
      style={{ width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: danger ? c.brandSoft : c.cardAlt, opacity: disabled ? 0.4 : 1 }}>
      <Icon name={icon} size={15} color={danger ? c.brand : c.ink} />
    </Pressable>
  );
}

function ItemEditor({ item, first, last, onChange, onMove, onDelete }: {
  item: RuleItem; first: boolean; last: boolean; onChange: (item: RuleItem) => void; onMove: (by: -1 | 1) => void; onDelete: () => void;
}) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const withValue = item.kind === 'amount' || item.kind === 'stat';
  const withTone = item.kind === 'amount' || item.kind === 'stat' || item.kind === 'note';
  const kinds = useMemo(() => ruleKinds.map((k) => ({ value: k, label: t(KIND_LABEL[k]) })), [t]);
  const tones = useMemo(() => ruleTones.map((k) => ({ value: k, label: t(TONE_LABEL[k]) })), [t]);
  return (
    <View style={{ gap: 8, backgroundColor: c.cardAlt, borderRadius: 16, padding: 10 }}>
      <HRow gap={6} style={{ alignItems: 'flex-end' }}>
        <View style={{ flex: 1 }}><Picker label={t('Item type')} value={item.kind} options={kinds} onChange={(kind) => {
          const fresh = newItem(kind);
          onChange({ ...fresh, id: item.id, text: item.text, value: item.value, note: item.note, text_en: item.text_en, value_en: item.value_en, note_en: item.note_en, tone: item.tone ?? fresh.tone });
        }} /></View>
        {withTone ? <View style={{ flex: 1 }}><Picker label={t('Color')} value={item.tone ?? 'neutral'} options={tones} onChange={(tone) => onChange({ ...item, tone })} /></View> : null}
      </HRow>
      <HRow gap={6} style={{ justifyContent: 'flex-end' }}>
        <Tool icon="arrow-up" label={t('Move up')} disabled={first} onPress={() => onMove(-1)} />
        <Tool icon="arrow-down" label={t('Move down')} disabled={last} onPress={() => onMove(1)} />
        <Tool icon="trash-2" label={t('Delete item')} danger onPress={onDelete} />
      </HRow>
      <Field label={t(item.kind === 'stat' ? 'Card title' : 'Text')} multiline={item.kind !== 'stat'} maxLength={4000} value={item.text} onChangeText={(v) => onChange({ ...item, text: v })} />
      {withValue ? <Field label={t(item.kind === 'amount' ? 'Amount (optional)' : 'Number or value')} maxLength={200} value={item.value ?? ''} onChangeText={(v) => onChange({ ...item, value: v })} /> : null}
      {item.kind === 'stat' ? <Field label={t('Small note (optional)')} maxLength={400} value={item.note ?? ''} onChangeText={(v) => onChange({ ...item, note: v })} /> : null}
    </View>
  );
}
