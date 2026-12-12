import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { mail } from '../../api/mail';
import { useTheme } from '../../theme/ThemeProvider';
import { Sheet, toast } from '../../ui/Overlays';
import { Button, Icon, Row, Txt } from '../../ui/primitives';
import { Field, Note } from '../../ui/controls';
import { GROUP_COLORS, type Mailbox } from './data';

/** Mail groups (own folders): new group with a name and one of 10 colours, edit, delete. */
export function GroupsSheet({ visible, onClose, groups }: { visible: boolean; onClose: () => void; groups: Mailbox[] }) {
  const { c } = useTheme();
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [edit, setEdit] = useState<Mailbox | 'new' | null>(null);
  const [name, setName] = useState('');
  const [color, setColor] = useState('slate');
  const [busy, setBusy] = useState(false);
  const open = (g: Mailbox | 'new') => { setEdit(g); setName(g === 'new' ? '' : g.name); setColor(g === 'new' ? 'slate' : g.color ?? 'slate'); };
  const run = async (body: Parameters<typeof mail.group>[0], msg: string) => {
    setBusy(true);
    try { await mail.group(body); await qc.invalidateQueries({ queryKey: ['mail'] }); toast(msg); setEdit(null); }
    catch { toast(t('Something went wrong')); } finally { setBusy(false); }
  };
  return (
    <>
      <Sheet visible={visible && !edit} onClose={onClose} title={t('mail.groups')}
        footer={<Button icon="plus" title={t('mail.newGroup')} style={{ flex: 1 }} onPress={() => open('new')} />}>
        {groups.length ? (
          <View style={{ backgroundColor: c.card, borderRadius: 20, overflow: 'hidden' }}>
            {groups.map((g, i) => (
              <Pressable key={g.id} onPress={() => open(g)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 15, borderTopWidth: i ? 1 : 0, borderTopColor: c.line }}>
                <View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: GROUP_COLORS[g.color ?? 'slate'] }} />
                <Txt v="bodyBold" style={{ flex: 1 }}>{g.name}</Txt>
                <Txt v="xs" color={c.inkMuted}>{g.totalEmails}</Txt>
                <Icon name="pencil" size={17} color={c.inkMuted} />
              </Pressable>
            ))}
          </View>
        ) : <Note>{t('mail.noGroups')}</Note>}
      </Sheet>
      <Sheet visible={!!edit} onClose={() => setEdit(null)} title={edit === 'new' ? t('mail.newGroup') : t('mail.editGroup')}
        footer={<>
          {edit && edit !== 'new' ? <Button kind="soft" icon="trash" title={t('Delete')} disabled={busy} onPress={() => void run({ intent: 'delete', id: edit.id }, t('mail.groupDeleted'))} /> : null}
          <Button title={t('Save')} style={{ flex: 1 }} disabled={busy || !name.trim()}
            onPress={() => void run(edit === 'new' ? { intent: 'create', name: name.trim(), color } : { intent: 'edit', id: (edit as Mailbox).id, name: name.trim(), color }, t('Saved successfully'))} />
        </>}>
        <Field label={t('mail.groupName')} value={name} onChangeText={setName} maxLength={60} />
        <Txt v="small" color={c.inkMuted}>{t('mail.groupColor')}</Txt>
        <Row gap={10} style={{ flexWrap: 'wrap' }}>
          {Object.entries(GROUP_COLORS).map(([k, hex]) => (
            <Pressable key={k} onPress={() => setColor(k)} accessibilityLabel={k} accessibilityState={{ selected: color === k }}
              style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: hex, alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: color === k ? c.ink : 'transparent' }}>
              {color === k ? <Icon name="check" size={18} color="#fff" /> : null}
            </Pressable>
          ))}
        </Row>
        {edit && edit !== 'new' ? <Txt v="xs" color={c.inkMuted}>{t('mail.deleteGroupHint')}</Txt> : null}
      </Sheet>
    </>
  );
}
