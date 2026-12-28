import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../theme/ThemeProvider';
import { font } from '../../theme/tokens';
import { Sheet } from '../../ui/Overlays';
import { Card, Icon, Row as HRow, Txt } from '../../ui/primitives';
import type { ProductCounts, ProductDetails } from './teamStats';

const COLUMN = 84;

/** One employee's products in two separate parts: their merchants' stores, and their own store (owner, 2026-12-25). */
export function ProductDetailsSheet({ name, details, onClose, own }: { /** The person looks at their own numbers. */ own?: boolean; name: string; details: ProductDetails | null; onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <Sheet visible={!!details} onClose={onClose} title={own ? t('home.products') : t('home.productsOf', { name })}>
      {details ? <>
        <Part icon="store" title="home.merchantsProducts" note={own ? 'my.merchantsProductsNote' : 'home.merchantsProductsNote'} counts={details.merchants} />
        <Part icon="user-round" title={own ? 'my.ownProducts' : 'home.ownProducts'} note={details.own ? (own ? 'my.ownProductsNote' : 'home.ownProductsNote') : own ? 'my.noStoreAccount' : 'home.noStoreAccount'} counts={details.own} />
      </> : null}
    </Sheet>
  );
}

function Part({ icon, title, note, counts }: { icon: string; title: string; note: string; counts: { month: ProductCounts; all: ProductCounts } | null }) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const format = new Intl.NumberFormat(i18n.language === 'ar' ? 'ar-EG' : 'en-GB');
  const rows: [string, keyof ProductCounts, string][] = [['home.published', 'published', c.ok], ['home.underReview', 'waiting', c.warn], ['home.rejected', 'rejected', c.brand]];
  return (
    <Card>
      <HRow gap={10}><Icon name={icon} size={20} color={c.inkMuted} /><Txt v="h3" style={{ flex: 1 }}>{t(title)}</Txt></HRow>
      <Txt v="xs" color={c.inkMuted}>{t(note)}</Txt>
      {counts ? <View>
        <HRow gap={8} style={{ paddingVertical: 6 }}>
          <View style={{ flex: 1 }} />
          <Txt v="xs" center color={c.inkMuted} style={{ width: COLUMN }}>{t('home.thisMonth')}</Txt>
          <Txt v="xs" center color={c.inkMuted} style={{ width: COLUMN }}>{t('home.sinceStart')}</Txt>
        </HRow>
        {rows.map(([label, key, color]) => (
          <HRow key={key} gap={8} style={{ paddingVertical: 10, borderTopWidth: 1, borderTopColor: c.line }}>
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color }} />
            <Txt v="body" style={{ flex: 1 }}>{t(label)}</Txt>
            <Txt v="bodyBold" center style={{ width: COLUMN }}>{format.format(counts.month[key])}</Txt>
            <Txt v="body" center color={c.inkMuted} style={{ width: COLUMN, fontFamily: font.medium }}>{format.format(counts.all[key])}</Txt>
          </HRow>
        ))}
        <HRow gap={8} style={{ paddingVertical: 10, borderTopWidth: 2, borderTopColor: c.line }}>
          <Txt v="bodyBold" style={{ flex: 1 }}>{t('home.totalAdded')}</Txt>
          {[counts.month, counts.all].map((x, i) => <Txt key={i} v="bodyBold" center style={{ width: COLUMN }}>{format.format(x.published + x.waiting + x.rejected)}</Txt>)}
        </HRow>
      </View> : null}
    </Card>
  );
}
