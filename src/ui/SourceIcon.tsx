import { View } from 'react-native';
import { Icon, Row as HRow, Txt } from './primitives';

/** Brand colour and a simple glyph for each merchant source, same as the website's SourceIcon (35535c7). */
const sources: { match: RegExp; icon?: string; letter?: string; color: string }[] = [
  { match: /whats/i, icon: 'message-circle', color: '#25d366' },
  { match: /face/i, letter: 'f', color: '#1877f2' },
  { match: /insta/i, icon: 'camera', color: '#d62976' },
  { match: /tele/i, icon: 'send', color: '#229ed9' },
  { match: /tik/i, icon: 'music', color: '#111111' },
  { match: /you/i, icon: 'play', color: '#ff0000' },
  { match: /web|site|موقع/i, icon: 'globe', color: '#5b6472' },
  { match: /person|شخص/i, icon: 'user-round', color: '#8a5a00' },
];

export function SourceIcon({ name, size = 22 }: { name?: string | null; size?: number }) {
  const found = sources.find((s) => s.match.test(name || ''));
  const color = found?.color || '#7a7f8a';
  const icon = found?.icon || (found?.letter ? undefined : 'tag');
  return (
    <View style={{ width: size, height: size, borderRadius: size / 3, backgroundColor: color, alignItems: 'center', justifyContent: 'center' }}>
      {icon ? <Icon name={icon} size={Math.round(size * 0.6)} color="#fff" /> : <Txt v="small" color="#fff" style={{ fontSize: size * 0.7, lineHeight: size, fontWeight: '800' }}>{found?.letter}</Txt>}
    </View>
  );
}

/** The source name with its icon; a dash when there is no source. */
export function SourceLabel({ name, text }: { name?: string | null; text?: string }) {
  if (!name) return <Txt v="small">—</Txt>;
  return <HRow gap={6}><SourceIcon name={name} size={20} /><Txt v="small" style={{ flexShrink: 1 }}>{text ?? name}</Txt></HRow>;
}
