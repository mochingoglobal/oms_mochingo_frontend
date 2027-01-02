import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router';
import { Button, Checkbox, Field, Problem, Textarea } from '@/components/ui/controls';
import { Badge, Modal, Notice } from '@/components/ui/feedback';
import { stockLines } from '@/features/products/stock';
import { useGet, useSave } from '@/hooks/useApi';
import { useChecked } from '@/hooks/useChecked';
import { send } from '@/lib/api';
import { reasonProblem } from '@/lib/form';
import { dateTime, money, plural } from '@/lib/format';
import { useAuth, useCan } from '@/stores/auth.store';
import type { CustomerUses, Order, OrderSummary } from '@/types';

const useAdmin = () => useAuth((s) => s.user?.role === 'admin');
/** Everybody who works on orders may ask. Only an admin really deletes. */
export const useMayDelete = () => {
  const can = useCan();
  const admin = useAdmin();
  return (o: OrderSummary) => admin || (can('orders.create', 'orders.edit', 'orders.cancel') && o.delete_request?.status !== 'waiting');
};
export const DeleteMark = ({ order }: { order: OrderSummary }) => order.delete_request?.status === 'waiting' && <Badge tone="bad" dot={false}><Trash2 className="size-3.5" aria-hidden />Delete asked</Badge>;

/** The pieces have left the shelf, so somebody has to say where they are. */
export const RestockChoice = ({ value, onChange, error }: { value: '' | 'yes' | 'no'; onChange: (v: 'yes' | 'no') => void; error?: string }) => (
  <fieldset><legend className="mb-1 text-sm font-medium">Do the goods go back into stock?</legend>
    {([['yes', 'Yes, we have them here', 'Stock goes up right away.'], ['no', 'No, they are gone', 'Stock stays as it is now.']] as const).map(([v, label, hint]) => (
      <label key={v} className="mt-2 flex cursor-pointer items-start gap-3 rounded-control border border-edge px-4 py-3 has-checked:border-ink has-checked:bg-cream"><input type="radio" name="restock" aria-invalid={error ? true : undefined} className="mt-1 size-4 accent-ink" checked={value === v} onChange={() => onChange(v)} /><span>{label}<span className="block text-sm text-muted">{hint}</span></span></label>
    ))}
    <Problem>{error}</Problem>
  </fieldset>
);

/** Admin: deletes, or answers what somebody asked for. Everybody else: asks an admin. */
export const DeleteDialog = ({ order: o, onClose, onDeleted }: { order: OrderSummary; onClose: () => void; onDeleted?: () => void }) => {
  const admin = useAdmin();
  const asked = o.delete_request?.status === 'waiting' ? o.delete_request : null;
  const [reason, setReason] = useState('');
  const [restock, setRestock] = useState<'' | 'yes' | 'no'>('');
  const [withCustomer, setWithCustomer] = useState(false);
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const uses = useGet<CustomerUses>(`/customers/${o.customer}/uses`, undefined, { enabled: admin }).data;
  const others = uses ? uses.orders - 1 + uses.unfinished : 0;
  const askRestock = admin && ['deducted', 'awaiting_inspection'].includes(o.stock_state) && stockLines(o.items).length > 0;
  const { errors, notice, submit, refuse } = useChecked({ reason, restock, delete_customer: withCustomer }, (v) => ({ reason: !admin && reasonProblem(v.reason), restock: askRestock && !v.restock && 'Choose one of the two' }));
  const remove = useSave(() => send<{ deleted: boolean; customer_deleted?: boolean }>('post', `/orders/${o._id}/delete`, { reason, ...(askRestock ? { restock: restock === 'yes' } : {}), ...(withCustomer ? { delete_customer: true } : {}) }), {
    success: admin ? `${o.order_number}${withCustomer ? ` and ${o.customer_snapshot.name}` : ''} deleted` : 'Sent to the admin for approval', inlineError: true, onDone: (r) => {
      onClose();
      // The page underneath belongs to the customer who is gone now.
      if (r.customer_deleted && pathname === `/customers/${o.customer}`) navigate('/customers', { replace: true });
      else if (r.deleted) onDeleted?.();
    },
  });
  const keep = useSave(() => send('post', `/orders/${o._id}/delete-request/refuse`, { note: reason }), { success: `${o.order_number} is kept`, inlineError: true, onDone: onClose });
  return (
    <Modal title={asked ? 'Delete this order?' : admin ? 'Delete order' : 'Ask to delete order'} onClose={onClose} onSubmit={submit(() => remove.mutate(undefined, { onError: refuse }))}
      footer={<>{asked ? <Button variant="secondary" busy={keep.isPending} disabled={remove.isPending} onClick={() => keep.mutate(undefined, { onError: refuse })}>Keep order</Button> : <Button variant="secondary" onClick={onClose}>Go back</Button>}<Button type="submit" variant="danger" busy={remove.isPending} disabled={keep.isPending}>{asked ? 'Approve and delete' : admin ? 'Delete order' : 'Send to admin'}</Button></>}>
      <p className="text-soft"><strong className="num">{o.order_number}</strong> for {o.customer_snapshot.name}{o.total_amount !== undefined && <>, {money(o.total_amount, o.currency)}</>}.</p>
      {notice && <Notice>{notice}</Notice>}
      {asked && <div className="rounded-control bg-cream px-4 py-3"><p className="break-words">“{asked.reason}”</p><p className="mt-1 text-sm text-muted">{asked.by_name}, {dateTime(asked.at)}</p></div>}
      {admin ? <Notice tone="warn">The order disappears from every list and report, and cannot be brought back here.{(o.amount_paid ?? 0) > 0 && <> Its recorded payment of <strong className="num">{money(o.amount_paid, o.currency)}</strong> is taken out of the totals too.</>} If the customer only changed their mind, cancel the order instead.</Notice>
        : <p className="text-soft">An admin checks this first. Until then the order stays where it is.</p>}
      {askRestock && <RestockChoice value={restock} onChange={setRestock} error={errors.restock} />}
      {uses && (others > 0
        ? <p className="text-soft">{o.customer_snapshot.name} stays in Customers, because of {plural(others, 'other order')}.</p>
        : <div className="rounded-control border border-edge px-4 py-2"><Checkbox label={<>Also delete the customer <strong>{o.customer_snapshot.name}</strong></>} hint="This is their only order." checked={withCustomer} onChange={(e) => setWithCustomer(e.target.checked)} /><Problem>{errors.delete_customer}</Problem></div>)}
      <Field label={asked ? 'Note' : 'Reason'} optional={admin} error={errors.reason} hint={asked ? `If you keep the order, ${asked.by_name} sees this.` : undefined}>{(a) => <Textarea rows={2} {...a} placeholder={asked ? undefined : 'For example, entered twice'} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />}</Field>
    </Modal>
  );
};

/** On top of the order page while somebody waits for an answer, and afterwards for the person who asked. */
export const DeleteNotice = ({ order: o, onAnswer }: { order: Order; onAnswer: () => void }) => {
  const admin = useAdmin();
  const me = useAuth((s) => s.user?.id);
  const back = useSave(() => send('delete', `/orders/${o._id}/delete-request`), { success: 'Request taken back' });
  const r = o.delete_request;
  if (!r || (r.status === 'refused' && r.by !== me)) return null;
  if (r.status === 'refused') return <div className="mb-5 rounded-card bg-warn-bg px-5 py-3.5 text-warn sm:px-6">{r.refused_by_name} decided to keep this order{r.note ? <>: “{r.note}”</> : '.'}</div>;
  return (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-card bg-bad-bg px-5 py-3.5 text-bad sm:px-6">
      <span className="min-w-0 break-words">{admin ? <><strong>{r.by_name}</strong> asks to delete this order: “{r.reason}”</> : <>{r.by === me ? 'You' : r.by_name} asked to delete this order. It waits for an admin.</>}</span>
      {admin ? <Button size="sm" onClick={onAnswer}>Review</Button> : r.by === me && <Button size="sm" variant="secondary" busy={back.isPending} onClick={() => back.mutate(undefined)}>Take back</Button>}
    </div>
  );
};
