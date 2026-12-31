import { useRef, useState } from 'react';
import { Button, Field, Input, Segmented } from '@/components/ui/controls';
import { Modal, Notice } from '@/components/ui/feedback';
import { useSave } from '@/hooks/useApi';
import { useChecked } from '@/hooks/useChecked';
import { send } from '@/lib/api';
import { piecesProblem, reasonProblem } from '@/lib/form';
import { MaterialsUsed } from './MaterialsUsed';
import { useMaterialsUsed } from './useMaterialsUsed';

type Mode = 'add' | 'count' | 'remove';
export const StockDialog = ({ variant, onClose }: { variant: { id: string; name: string; stock: number }; onClose: () => void }) => {
  const [mode, setMode] = useState<Mode>('add');
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const used = useMaterialsUsed(amount);
  const requestId = useRef(crypto.randomUUID());
  const save = useSave((body: unknown) => send('post', `/inventory/${variant.id}/movements`, body), { success: 'Stock updated', inlineError: true, onDone: onClose });
  const n = Number(amount);
  const problem = piecesProblem(amount, mode === 'count' ? 'Enter how many you counted' : 'Enter how many pieces');
  const after = mode === 'add' ? variant.stock + n : mode === 'count' ? n : variant.stock - n;
  const field = mode === 'count' ? 'counted_stock' : 'quantity';
  const { errors, notice, submit, refuse } = useChecked({ [field]: amount, reason, materials_used: used.list }, () => ({
    ...(mode === 'add' ? used.problems() : {}),
    [field]: problem || (mode === 'count' ? n === variant.stock && 'That is already the stock, so there is nothing to change'
      : n === 0 ? 'Enter 1 or more' : after < Math.min(0, variant.stock) && `Only ${Math.max(0, variant.stock)} in stock`),
    reason: reasonProblem(reason),
  }));
  const update = () => {
    save.mutate({ request_id: requestId.current, reason: reason.trim(), type: mode === 'add' ? 'addition' : 'adjustment', ...(mode === 'count' ? { counted_stock: n } : { quantity: mode === 'add' ? n : -n }), ...(mode === 'add' ? used.body() : {}) }, { onError: refuse });
  };
  return (
    <Modal title="Update stock" size="sm" onClose={onClose} onSubmit={submit(update)} footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" busy={save.isPending}>Update stock</Button></>}>
      <div className="flex items-center justify-between gap-4 rounded-card bg-oat px-4 py-3"><span className="font-medium">{variant.name}</span><span className="num text-right"><strong className="block text-2xl leading-tight tracking-tight">{variant.stock}</strong><span className="text-sm text-muted">in stock now</span></span></div>
      {notice && <Notice>{notice}</Notice>}
      <Segmented<Mode> label="What happened" value={mode} onChange={setMode} options={[{ value: 'add', label: 'New stock' }, { value: 'count', label: 'I counted' }, { value: 'remove', label: 'Remove' }]} />
      <p className="text-sm text-muted">{mode === 'add' ? 'New pieces arrived or were made. They are added to the stock.' : mode === 'count' ? 'You counted the shelf. The stock is set to your number.' : 'Damaged, lost or given away as samples.'}</p>
      <Field label={mode === 'count' ? 'Pieces counted' : 'Number of pieces'} error={errors[field]} hint={!problem && after >= Math.min(0, variant.stock) ? `Stock will be ${after}.` : undefined}>{(a) => <Input type="number" inputMode="numeric" min={0} {...a} value={amount} onChange={(e) => setAmount(e.target.value)} />}</Field>
      <Field label="Reason" error={errors.reason} hint="Shown in the stock history.">{(a) => <Input {...a} maxLength={300} placeholder={mode === 'add' ? 'Delivery from supplier' : mode === 'count' ? 'Monthly count' : 'Damaged in storage'} value={reason} onChange={(e) => setReason(e.target.value)} />}</Field>
      {mode === 'add' && <MaterialsUsed used={used} errors={errors} />}
    </Modal>
  );
};
