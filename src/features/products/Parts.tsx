import { X } from 'lucide-react';
import { Checkbox, IconButton, Input, Problem, Select } from '@/components/ui/controls';
import { useGet } from '@/hooks/useApi';
import { piecesProblem, type Errors } from '@/lib/form';
import { useCan } from '@/stores/auth.store';
import type { Material, Page, Product } from '@/types';

/** One part as it is being typed. `key` tells a raw material from a product in the same list. */
export interface PartRow { key: string; name: string; unit: string; stock: number; quantity: string }
const materialKey = (id: string) => `material:${id}`;
const variantKey = (id: string) => `variant:${id}`;

export const partRows = (p?: Product): PartRow[] =>
  (p?.parts ?? []).map((x) => ({ key: x.material ? materialKey(x.material) : variantKey(x.variant!), name: [x.name, x.variant_name].filter(Boolean).join(', '), unit: x.unit, stock: x.stock, quantity: String(x.quantity) }));
export const partsBody = (rows: PartRow[]) => rows.map((r) => { const [kind, id] = r.key.split(':'); return { [kind]: id, quantity: Number(r.quantity) }; });
/** Field names as the server uses them. */
export const partsProblems = (rows: PartRow[]): Errors => ({
  parts: !rows.length && 'Add at least one part, or untick this box',
  ...Object.fromEntries(rows.map((r, i) => [`parts.${i}.quantity`, piecesProblem(r.quantity, 'Enter how many') || (Number(r.quantity) === 0 && 'Enter 1 or more')])),
});

/** Tick the box, then choose what one piece is made of. */
export const Parts = ({ product, on, rows, errors, onToggle, onChange }: { product?: Product; on: boolean; rows: PartRow[]; errors: Errors; onToggle: (on: boolean) => void; onChange: (rows: PartRow[]) => void }) => {
  const can = useCan();
  const materials = useGet<Page<Material>>('/inventory/materials', { limit: 100 }, { enabled: on && can('inventory.view') });
  const products = useGet<Page<Product>>('/products', { limit: 100, active: true }, { enabled: on });
  const free = (r: PartRow) => !rows.some((x) => x.key === r.key);
  const row = (key: string, name: string, unit: string, stock: number): PartRow => ({ key, name, unit, stock, quantity: '1' });
  const fromMaterials = (materials.data?.items ?? []).map((m) => row(materialKey(m._id), m.name, m.unit, m.stock)).filter(free);
  // Only what has a stock of its own can be a part.
  const fromProducts = (products.data?.items ?? []).filter((p) => p.track_stock && p._id !== product?._id)
    .flatMap((p) => p.variants.filter((v) => v.is_active).map((v) => row(variantKey(v._id), [p.name, v.is_default ? '' : v.name].filter(Boolean).join(', '), 'pieces', v.stock))).filter(free);
  const complete = rows.length > 0 && !Object.values(partsProblems(rows)).some(Boolean);
  const enough = complete ? Math.min(...rows.map((r) => Math.floor(Math.max(0, r.stock) / Number(r.quantity)))) : null;
  const options = (list: PartRow[]) => list.map((r) => <option key={r.key} value={r.key}>{r.name} ({r.stock} left)</option>);
  return (
    <section aria-label="Parts">
      <Checkbox label="Made from parts when an order is packed" hint="For example, 1 card and 1 wood piece make a stand. Packing an order deducts the parts." checked={on} aria-invalid={errors.parts ? true : undefined} onChange={(e) => onToggle(e.target.checked)} />
      <Problem>{errors.parts}</Problem>
      {on && (
        <div className="mt-3 space-y-3">
          {rows.length > 0 && (
            <ul className="divide-y divide-line rounded-card border border-line">
              {rows.map((r, i) => {
                const wrong = errors[`parts.${i}.quantity`] || errors[`parts.${i}`];
                return (
                  <li key={r.key} className="px-3 py-2">
                    <div className="flex items-center gap-2">
                      <span className="min-w-0 flex-1"><span className="block font-medium break-words">{r.name}</span><span className="num block text-sm text-muted">{r.key.startsWith('variant') ? 'Product' : 'Raw material'}, {r.stock} {r.unit} left</span></span>
                      <Input type="number" inputMode="numeric" min={1} aria-label={`How many ${r.name} for one`} aria-invalid={wrong ? true : undefined} className="num w-20" value={r.quantity} onChange={(e) => onChange(rows.map((x) => (x.key === r.key ? { ...x, quantity: e.target.value } : x)))} />
                      <IconButton label={`Remove ${r.name}`} onClick={() => onChange(rows.filter((x) => x.key !== r.key))}><X /></IconButton>
                    </div>
                    <Problem className="mt-0 mb-1">{wrong}</Problem>
                  </li>
                );
              })}
            </ul>
          )}
          <Select aria-label="Add a part" value="" onChange={(e) => { const picked = [...fromMaterials, ...fromProducts].find((r) => r.key === e.target.value); if (picked) onChange([...rows, picked]); }}>
            <option value="">{rows.length ? 'Add another part…' : 'Choose a part…'}</option>
            {fromMaterials.length > 0 && <optgroup label="Raw materials">{options(fromMaterials)}</optgroup>}
            {fromProducts.length > 0 && <optgroup label="Products">{options(fromProducts)}</optgroup>}
          </Select>
          <p className="text-sm text-muted">{enough !== null && <><strong className="font-medium text-ink">Enough for {enough} now.</strong> </>}The numbers are for one piece. This product has no stock count of its own.</p>
        </div>
      )}
    </section>
  );
};
