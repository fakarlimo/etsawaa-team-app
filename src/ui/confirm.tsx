import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { create } from 'zustand';
import { useTheme } from '../theme/ThemeProvider';
import { Button, Row, Txt } from './primitives';
import { Field } from './controls';
import { Popup } from './Overlays';

type Ask = {
  title: string; message?: string; values?: Record<string, string>; confirmLabel?: string; danger?: boolean;
  input?: { label: string }; resolve: (v: string | boolean | null) => void;
};
const useAsk = create<{ ask: Ask | null }>(() => ({ ask: null }));

export function cancelConfirmation() {
  useAsk.getState().ask?.resolve(null);
  useAsk.setState({ ask: null });
}

/** Ask a yes/no question. Strings are English keys; they are translated here. */
export function confirmAction(o: Omit<Ask, 'resolve' | 'input'>): Promise<boolean> {
  return new Promise((resolve) => useAsk.setState({ ask: { ...o, resolve: (v) => resolve(v === true) } }));
}
/** Ask for one line of text (a reason). Returns null when cancelled. */
export function askText(o: Omit<Ask, 'resolve'> & { input: { label: string } }): Promise<string | null> {
  return new Promise((resolve) => useAsk.setState({ ask: { ...o, resolve: (v) => resolve(typeof v === 'string' ? v : null) } }));
}

export function ConfirmHost() {
  const { t } = useTranslation();
  const { c } = useTheme();
  const ask = useAsk((s) => s.ask);
  const [text, setText] = useState('');
  const close = (v: string | boolean | null) => { ask?.resolve(v); setText(''); useAsk.setState({ ask: null }); };
  return (
    <Popup visible={!!ask} onClose={() => close(null)}>
      {ask ? <>
        <Txt v="h2">{t(ask.title, ask.values ?? {})}</Txt>
        {ask.message ? <Txt v="body" color={c.inkMuted}>{t(ask.message, ask.values ?? {})}</Txt> : null}
        {ask.input ? <Field label={t(ask.input.label)} value={text} onChangeText={setText} autoFocus /> : null}
        <Row>
          <Button kind="ghost" title={t('Cancel')} style={{ flex: 1 }} onPress={() => close(null)} />
          <Button title={t(ask.confirmLabel || 'Confirm')} style={{ flex: 1 }} disabled={!!ask.input && !text.trim()} onPress={() => close(ask.input ? text : true)} />
        </Row>
      </> : null}
    </Popup>
  );
}
