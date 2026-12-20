import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../theme/ThemeProvider';
import { Icon } from './primitives';

/** Website 6994e09: a suspended person shows only the Ban icon; the word stays for screen readers. */
export function SuspendedMark({ size = 16, color }: { size?: number; color?: string }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={t('Suspended')}>
      <Icon name="ban" size={size} color={color ?? c.warn} />
    </View>
  );
}
