import { useRef, useState } from 'react';
import { Button, Checkbox, Field, Input, Segmented } from '@/components/ui/controls';
import { Modal, Notice } from '@/components/ui/feedback';
import { useSave, useSettings } from '@/hooks/useApi';
import { useChecked } from '@/hooks/useChecked';
import { send } from '@/lib/api';
import { amountProblem, piecesProblem, reasonProblem } from '@/lib/form';
import { money } from '@/lib/format';
import type { Material } from '@/types';

/** The dialog opens on this box. React's own autoFocus is too early for that: the dialog moves the focus when it opens. */
const startHere = (el: HTMLInputElement | null) => el?.setAttribute('autofocus', '');

interface Bought { supplier: string; cost: string }
const boughtProblems = (v: Bought) => ({
  supplier: !v.supplier.trim() ? 'Enter the vendor name' : v.supplier.trim().length < 2 && 'At least 2 letters',
  cost: amountProblem(v.cost, 'Enter the price'),
});
const boughtBody = (v: Bought) => ({ supplier: v.supplier.trim(), cost: Number(v.cost) });
/** Who sold it and what was paid for all of it. The price of one is worked out, to check against the bill. */
const BoughtFields = ({ value: v, pieces, errors, onChange }: { value: Bought; pieces: number; errors: Record<string, string | undefined>; onChange: (v: Partial<Bought>) => void }) => {
  const currency = useSettings()?.default_currency ?? 'INR';
  const each = pieces > 0 && !amountProblem(v.cost, 'x') ? `${money(Number(v.cost) / pieces, currency)} for one.` : 'For all of them together.';
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="Vendor name" error={errors.supplier}>{(a) => <Input {...a} autoComplete="off" maxLength={160} value={v.supplier} onChange={(e) => onChange({ supplier: e.target.value })} />}</Field>
      <Field label={`Total price, ${currency}`} error={errors.cost} hint={each}>{(a) => <Input type="number" inputMode="decimal" step="any" min={0} className="num" {...a} value={v.cost} onChange={(e) => onChange({ cost: e.target.value })} />}</Field>
    </div>
  );
};

export const MaterialForm = ({ material, onClose }: { material?: Material; onClose: () => void }) => {
  const [v, setV] = useState({
    name: material?.name ?? '', unit: material?.unit ?? 'pieces', initial_stock: '', supplier: '', cost: '', low_stock_threshold: material ? String(material.low_stock_threshold) : '', is_active: material?.is_active ?? true,
  });
  // Vendor and price belong to a purchase, so they are needed as soon as there is a number.
  const buying = !material && Number(v.initial_stock) > 0;
  const save = useSave(() => {
    const body = { name: v.name.trim(), unit: v.unit.trim(), low_stock_threshold: Number(v.low_stock_threshold) };
    return material ? send('patch', `/inventory/materials/${material._id}`, { ...body, is_active: v.is_active }) : send('post', '/inventory/materials', { ...body, initial_stock: Number(v.initial_stock), ...(buying ? boughtBody(v) : {}) });
  }, { success: material ? 'Saved' : `${v.name.trim()} added`, inlineError: true, onDone: onClose });
  const { errors, notice, submit, refuse } = useChecked(v, (x) => ({
    name: !x.name.trim() ? 'Enter the name' : x.name.trim().length < 2 && 'At least 2 letters',
    unit: !x.unit.trim() && 'Enter what you count, like pieces',
    initial_stock: !material && (x.initial_stock !== '' ? piecesProblem(x.initial_stock) : (x.supplier.trim() || x.cost) && 'Enter how many you bought'),
    ...(buying ? boughtProblems(x) : {}),
    low_stock_threshold: x.low_stock_threshold !== '' && piecesProblem(x.low_stock_threshold),
  }));
  return (
    <Modal title={material ? 'Edit raw material' : 'New raw material'} size="sm" onClose={onClose} onSubmit={submit(() => save.mutate(undefined, { onError: refuse }))}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" busy={save.isPending}>{material ? 'Save changes' : 'Add material'}</Button></>}>
      {notice && <Notice>{notice}</Notice>}
      <Field label="Name" error={errors.name}>{(a) => <Input {...a} ref={startHere} autoComplete="off" maxLength={120} placeholder="NFC tags" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} />}</Field>
      <Field label="Counted in" error={errors.unit} hint="Pieces, sheets, ml and so on.">{(a) => <Input {...a} autoComplete="off" maxLength={20} value={v.unit} onChange={(e) => setV({ ...v, unit: e.target.value })} />}</Field>
      {!material && <Field label="How many bought" error={errors.initial_stock} hint="Leave it empty if you have none yet.">{(a) => <Input type="number" inputMode="numeric" min={0} placeholder="0" {...a} value={v.initial_stock} onChange={(e) => setV({ ...v, initial_stock: e.target.value })} />}</Field>}
      {!material && <BoughtFields value={v} pieces={Number(v.initial_stock)} errors={errors} onChange={(x) => setV({ ...v, ...x })} />}
      <Field label="Low-stock limit" optional error={errors.low_stock_threshold} hint="You get a warning at this number or below.">{(a) => <Input type="number" inputMode="numeric" min={0} placeholder="0" {...a} value={v.low_stock_threshold} onChange={(e) => setV({ ...v, low_stock_threshold: e.target.value })} />}</Field>
      {material && <Checkbox label="Active" hint="A switched-off material keeps its history and cannot be chosen any more." checked={v.is_active} onChange={(e) => setV({ ...v, is_active: e.target.checked })} />}
    </Modal>
  );
};

type Mode = 'purchase' | 'used' | 'adjustment';
const HELP: Record<Mode, string> = {
  purchase: 'You bought more. It is added to the stock.',
  used: 'Taken for making products, damaged or lost. It is deducted.',
  adjustment: 'You counted the shelf. The stock is set to your number.',
};
export const MaterialStockDialog = ({ material: m, onClose }: { material: Material; onClose: () => void }) => {
  const [mode, setMode] = useState<Mode>('purchase');
  const [v, setV] = useState({ amount: '', supplier: '', cost: '', reason: '' });
  const requestId = useRef(crypto.randomUUID());
  const save = useSave((body: unknown) => send('post', `/inventory/materials/${m._id}/movements`, body), { success: 'Stock updated', inlineError: true, onDone: onClose });
  const n = Number(v.amount);
  const count = mode === 'adjustment', buying = mode === 'purchase';
  const problem = piecesProblem(v.amount, count ? 'Enter how many you counted' : 'Enter how many');
  const after = buying ? m.stock + n : count ? n : m.stock - n;
  const field = count ? 'counted_stock' : 'quantity';
  const { errors, notice, submit, refuse } = useChecked({ [field]: v.amount, supplier: v.supplier, cost: v.cost, reason: v.reason }, () => ({
    [field]: problem || (count ? n === m.stock && 'That is already the stock, so there is nothing to change' : n === 0 ? 'Enter 1 or more' : after < 0 && `Only ${m.stock} in stock`),
    ...(buying ? boughtProblems(v) : {}),
    reason: buying ? v.reason.trim() !== '' && reasonProblem(v.reason) : reasonProblem(v.reason),
  }));
  const update = () => save.mutate({
    request_id: requestId.current, type: mode, reason: v.reason.trim(), [field]: n,
    ...(buying ? boughtBody(v) : {}),
  }, { onError: refuse });
  return (
    <Modal title="Update raw material" size="sm" onClose={onClose} onSubmit={submit(update)} footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" busy={save.isPending}>{buying ? 'Add purchase' : 'Update stock'}</Button></>}>
      <div className="flex items-center justify-between gap-4 rounded-card bg-oat px-4 py-3"><span className="min-w-0 font-medium break-words">{m.name}</span><span className="num text-right"><strong className="block text-2xl leading-tight tracking-tight">{m.stock}</strong><span className="text-sm text-muted">{m.unit} now</span></span></div>
      {notice && <Notice>{notice}</Notice>}
      <Segmented<Mode> label="What happened" value={mode} onChange={setMode} options={[{ value: 'purchase', label: 'Purchased' }, { value: 'used', label: 'Used' }, { value: 'adjustment', label: 'I counted' }]} />
      <p className="text-sm text-muted">{HELP[mode]}</p>
      <Field label={count ? `Counted (${m.unit})` : buying ? `How many bought (${m.unit})` : `How many used (${m.unit})`} error={errors[field]} hint={!problem && after >= 0 ? `Stock will be ${after}.` : undefined}>{(a) => <Input type="number" inputMode="numeric" min={0} {...a} value={v.amount} onChange={(e) => setV({ ...v, amount: e.target.value })} />}</Field>
      {buying && <BoughtFields value={v} pieces={n} errors={errors} onChange={(x) => setV({ ...v, ...x })} />}
      <Field label={buying ? 'Note' : 'Reason'} optional={buying} error={errors.reason} hint="Shown in the material history.">{(a) => <Input {...a} maxLength={300} placeholder={buying ? 'Bill number' : count ? 'Monthly count' : 'Damaged while printing'} value={v.reason} onChange={(e) => setV({ ...v, reason: e.target.value })} />}</Field>
    </Modal>
  );
};
