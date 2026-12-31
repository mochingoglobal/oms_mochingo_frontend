import { Plus, Trash2 } from 'lucide-react';
import { useId, useState } from 'react';
import { Button, Checkbox, Field, IconButton, Input, Problem, SuggestInput } from '@/components/ui/controls';
import { Modal, Notice } from '@/components/ui/feedback';
import { MaterialsUsed } from '@/features/inventory/MaterialsUsed';
import { useMaterialsUsed } from '@/features/inventory/useMaterialsUsed';
import { useChecked } from '@/hooks/useChecked';
import { amountProblem, piecesProblem, type Errors } from '@/lib/form';
import type { Variant } from '@/types';

const KINDS = ['Colour', 'Size', 'Material', 'Finish'];
export interface VariantInput { sku: string; attributes: { name: string; value: string }[]; price: number | null; low_stock_threshold: number; is_active: boolean; initial_stock?: number; materials_used?: { material: string; quantity: number }[] }
interface Props {
  title: string; value?: Partial<VariantInput> | Variant; isNew: boolean; currency: string; defaultPrice: number; threshold: number; trackStock: boolean; /** Saved at once, so raw materials can be deducted here. */ deduct?: boolean; taken?: string[];
  busy?: boolean; onClose: () => void; /** `refuse` takes the server's error and shows it under the right field. */ onSave: (v: VariantInput, refuse: (err: unknown) => void) => void;
}
/** Used for variants of a saved product and while a new product is being put together. */
export const VariantForm = ({ title, value, isNew, currency, defaultPrice, threshold, trackStock, deduct, taken = [], busy, onClose, onSave }: Props) => {
  const own = value && 'own_price' in value ? value.own_price : value?.price;
  const ids = useId();
  const own_sku = isNew ? '' : value?.sku ?? '';
  const [sku, setSku] = useState(value?.sku ?? '');
  const [attributes, setAttributes] = useState(value?.attributes?.length ? value.attributes.map(({ name, value: v }) => ({ name, value: v })) : [{ name: 'Colour', value: '' }]);
  const [price, setPrice] = useState(own?.toString() ?? '');
  const [low, setLow] = useState(String(value?.low_stock_threshold ?? threshold));
  const [stock, setStock] = useState(value && 'initial_stock' in value ? String(value.initial_stock ?? 0) : '0');
  const used = useMaterialsUsed(stock);
  const [active, setActive] = useState(value?.is_active ?? true);
  const change = (i: number, key: 'name' | 'value', text: string) => setAttributes(attributes.map((a, n) => (n === i ? { ...a, [key]: text } : a)));
  const code = sku.trim().toUpperCase();
  const { errors, notice, submit, refuse } = useChecked({ sku, attributes, price, low_stock_threshold: low, initial_stock: stock, materials_used: used.list }, () => {
    const found: Errors = {
      sku: code && (!/^[A-Z0-9][A-Z0-9._/-]*$/.test(code) ? 'Letters, numbers and - _ . / only' : taken.includes(code) && 'Another variant of this product has this SKU'),
      price: price !== '' && amountProblem(price, 'Enter a price'),
      low_stock_threshold: trackStock && piecesProblem(low),
      initial_stock: trackStock && isNew && piecesProblem(stock, 'Enter a number, or 0'),
    };
    if (deduct) Object.assign(found, used.problems());
    attributes.forEach((a, i) => {
      const name = a.name.trim().toLowerCase();
      found[`attributes.${i}.name`] = !name ? 'Enter a name, like Colour' : attributes.findIndex((x) => x.name.trim().toLowerCase() === name) < i && `${a.name.trim()} is already used above`;
      found[`attributes.${i}.value`] = !a.value.trim() && 'Enter a value, like Black';
    });
    return found;
  });
  const done = () => {
    onSave({ sku: code, attributes: attributes.map((a) => ({ name: a.name.trim(), value: a.value.trim() })), price: price === '' ? null : Number(price), low_stock_threshold: trackStock ? Number(low) : threshold, is_active: active, ...(isNew ? { initial_stock: trackStock ? Number(stock) : 0 } : {}), ...(deduct ? used.body() : {}) }, refuse);
  };
  return (
    <Modal title={title} onClose={onClose} onSubmit={submit(done)} footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" busy={busy}>Save variant</Button></>}>
      {notice && <Notice>{notice}</Notice>}
      <div>
        <p className="mb-1.5 text-sm font-medium">What makes it different</p>
        <ul className="space-y-2">
          {attributes.map((a, i) => (
            <li key={i} className="flex items-start gap-2"><div className="min-w-0 flex-1"><SuggestInput options={KINDS} aria-invalid={errors[`attributes.${i}.name`] ? true : undefined} aria-describedby={`${ids}-${i}-name`} aria-label={`Attribute ${i + 1} name`} placeholder="Colour" maxLength={60} value={a.name} onChange={(e) => change(i, 'name', e.target.value)} /><Problem id={`${ids}-${i}-name`}>{errors[`attributes.${i}.name`]}</Problem></div><div className="min-w-0 flex-1"><Input aria-invalid={errors[`attributes.${i}.value`] ? true : undefined} aria-describedby={`${ids}-${i}-value`} aria-label={`Attribute ${i + 1} value`} placeholder="Black" maxLength={120} value={a.value} onChange={(e) => change(i, 'value', e.target.value)} /><Problem id={`${ids}-${i}-value`}>{errors[`attributes.${i}.value`]}</Problem></div>
              <IconButton label="Remove attribute" disabled={attributes.length === 1} onClick={() => setAttributes(attributes.filter((_, n) => n !== i))}><Trash2 /></IconButton></li>
          ))}
        </ul>
        <Problem>{errors.attributes}</Problem>
        {attributes.length < 10 && <Button variant="ghost" size="sm" className="mt-1 -ml-3" onClick={() => setAttributes([...attributes, { name: '', value: '' }])}><Plus className="size-4" />Add attribute</Button>}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="SKU" optional error={errors.sku} hint={own_sku ? 'Leave it empty to keep the present one.' : 'Leave it empty and it is made for you.'}>{(a) => <Input {...a} className="uppercase placeholder:normal-case" placeholder={own_sku || 'Automatic'} maxLength={60} value={sku} onChange={(e) => setSku(e.target.value)} />}</Field>
        <Field label={`Price (${currency})`} optional error={errors.price} hint={`Leave empty for the product price, ${defaultPrice}`}>{(a) => <Input type="number" inputMode="decimal" step="any" min={0} {...a} value={price} onChange={(e) => setPrice(e.target.value)} />}</Field>
        {trackStock && <Field label="Low-stock limit" error={errors.low_stock_threshold} hint="You are alerted at this number or below.">{(a) => <Input type="number" inputMode="numeric" min={0} {...a} value={low} onChange={(e) => setLow(e.target.value)} />}</Field>}
        {trackStock && isNew && <Field label="Pieces in stock now" error={errors.initial_stock}>{(a) => <Input type="number" inputMode="numeric" min={0} {...a} value={stock} onChange={(e) => setStock(e.target.value)} />}</Field>}
      </div>
      {deduct && <MaterialsUsed used={used} errors={errors} className="border-b pb-3" />}
      <Checkbox label="Active" hint="Inactive variants cannot be added to orders." checked={active} onChange={(e) => setActive(e.target.checked)} />
    </Modal>
  );
};
