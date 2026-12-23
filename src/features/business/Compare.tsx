import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { useRows } from '../../portal/lib/api';
import { comparablePrice, money, today, type Row } from '../../portal/lib/domain';
import { label } from '../../portal/lib/i18n';
import { Sheet } from '../../ui/Overlays';
import { Card, Txt } from '../../ui/primitives';
import { KV, Note } from '../../ui/controls';
import type { Kind } from './ListScreen';

/** Side-by-side offers (shipping) or products with the price per standard unit (packaging). */
export function Compare({ kind, ids, onClose }: { kind: Kind; ids: string[]; onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const business = useRows('business_records').data ?? [];
  const offers = useRows('shipping_offers', { enabled: kind === 'shipping' }).data ?? [];
  const shipping = useRows('shipping_companies', { enabled: kind === 'shipping' }).data ?? [];
  const coverage = useRows('shipping_coverage', { enabled: kind === 'shipping' }).data ?? [];
  const products = useRows('packaging_products', { enabled: kind === 'packaging' }).data ?? [];
  const prices = useRows('packaging_prices', { enabled: kind === 'packaging' }).data ?? [];
  const egp = (n: unknown) => money(Number(n) || 0, 'EGP', i18n.language, true);
  const day = today();
  const ship = offers.filter((x) => ids.includes(x.business_id) && x.effective_on <= day && (!x.expires_on || x.expires_on >= day)).map<Row>((x) => ({
    ...shipping.find((s) => s.business_id === x.business_id), ...x,
    name: business.find((b) => b.id === x.business_id)?.name,
    coverage: x.governorates?.length ? x.governorates.map((g: string) => t(g)).join('، ') : coverage.filter((cv) => cv.business_id === x.business_id && cv.kind === 'shipping').map((cv) => t(cv.governorate)).join('، '),
  })).sort((a, b) => Number(a.price) - Number(b.price));
  const pack = products.filter((p) => ids.includes(p.business_id)).flatMap((p) => {
    const tiers = prices.filter((x) => x.product_id === p.id && x.effective_on <= day).sort((a, b) => b.effective_on.localeCompare(a.effective_on) || String(b.created_at || '').localeCompare(String(a.created_at || '')));
    const latest = new Map<number, Row>();
    for (const tier of tiers) if (!latest.has(Number(tier.min_quantity))) latest.set(Number(tier.min_quantity), tier);
    return [...latest.values()].map((tier) => { const n = comparablePrice(tier, p); const out: Row = { ...p, ...tier, id: tier.id, supplier: business.find((b) => b.id === p.business_id)?.name, product: p.name, unit_price: n.value, normal_unit: n.unit }; return out; });
  }).sort((a, b) => Number(a.unit_price) - Number(b.unit_price));
  return (
    <Sheet visible onClose={onClose} title={t(kind === 'shipping' ? 'Compare offers' : 'Compare products')}>
      {kind === 'packaging' ? <Note>{t('Compare only matching units and specifications.')}</Note> : null}
      {(kind === 'shipping' ? ship : pack).length === 0 ? <Txt v="body">{t('No records yet')}</Txt> : null}
      {kind === 'shipping' ? ship.map((r) => (
        <Card key={r.id}>
          <Txt v="h3">{r.name}</Txt>
          <KV rows={[[t('Price'), egp(r.price)], [t('Minimum orders'), String(r.min_orders ?? '—')], [t('Shipping coverage'), r.coverage || '—'], [t('Pickup type'), t(label(r.pickup_type))], [t('Pickup cost'), String(r.pickup_cost ?? '—')], [t('Return fee'), String(r.return_fee ?? '—')], ...(r.notes ? [[t('Notes'), String(r.notes)] as [string, string]] : [])]} />
        </Card>
      )) : pack.map((r) => (
        <Card key={r.id}>
          <View><Txt v="h3">{r.product}</Txt><Txt v="small">{r.supplier}</Txt></View>
          <KV rows={[[t('Material'), String(r.material ?? '—')], [t('Dimensions'), String(r.dimensions ?? '—')], [t('Unit'), t(String(r.unit ?? ''))], [t('Price'), egp(r.price)], [t('Units per pack / roll length'), String(r.units_per_pack ?? '—')], [t('Normalized unit price'), `${egp(r.unit_price)} / ${t(r.normal_unit)}`], [t('Minimum quantity'), String(r.min_quantity ?? '—')]]} />
        </Card>
      ))}
    </Sheet>
  );
}
