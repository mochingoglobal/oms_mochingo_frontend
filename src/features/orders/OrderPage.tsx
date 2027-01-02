import { ArrowRight, Check, ExternalLink, MessageCircle, MoreHorizontal, Pencil, Plus, Store, Truck } from 'lucide-react';
import { useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { Link, useNavigate, useParams } from 'react-router';
import { AddressText, Avatar, CustomMark, DelayedMark, FileRow, PaymentBadge, PickupMark } from '@/components/shared';
import { Button, buttonClass, Field, Input, Segmented, Select, Textarea } from '@/components/ui/controls';
import { Badge, Card, ErrorState, Modal, Notice, Skeleton } from '@/components/ui/feedback';
import { BackLink } from '@/components/ui/data';
import { Dropdown } from '@/components/ui/menu';
import { AddressFields, addressSchema } from '@/features/customers/CustomerForm';
import { PaymentDialog, ReverseDialog } from '@/features/payments/PaymentDialogs';
import { stockLines } from '@/features/products/stock';
import { LabelButtons } from '@/features/shipping/labels';
import { ExpenseDialog, ShippingDialog } from '@/features/shipping/ShippingDialogs';
import { useEmployees, useGet, useSave } from '@/hooks/useApi';
import { useChecked } from '@/hooks/useChecked';
import { send } from '@/lib/api';
import { cn } from '@/lib/cn';
import { METHODS, statusOf } from '@/lib/constants';
import { amountProblem, dayProblem, piecesProblem, refuse as refuseForm, showFirstProblem } from '@/lib/form';
import { date, dateTime, isoDay, money, words } from '@/lib/format';
import { useCan } from '@/stores/auth.store';
import { useShippedMessage } from '@/stores/message.store';
import type { ActivityLog, Order, OrderStatus, Payment } from '@/types';
import { CustomisationView } from './CustomisationView';
import { DeleteDialog, DeleteNotice, useMayDelete } from './DeleteOrder';
import { ItemLinks } from './links';
import { ItemPacking, missingItems, missingText, PartlyPackedMark } from './packing';
import { SaleCard } from './SalePart';
import { StatusDialog } from './StatusDialog';
import { StatusChoices } from './StatusMenu';

/** What this stage means, in the words somebody would use at the packing table. */
const NEXT: Record<OrderStatus, string> = {
  order_created: 'Nobody has started on this order yet.', customising: 'The products are being customised. Continue when they are finished.', packing: 'Check the products and quantities. Stock goes down when you mark it as packed.',
  packed: 'Ready for the courier. You need the courier and the tracking ID.', shipped: 'On its way to the customer.', delivered: 'The customer has received this order.', cancelled: 'This order was cancelled.', returned: 'The customer sent this order back.',
};
const NEXT_PICKUP: Partial<typeof NEXT> = { packed: 'Ready at the office. Mark it as picked up when the customer has it.', delivered: 'The customer has picked this order up.' };
/** Where the order is on its way, and the one button that moves it on. Custom orders have one more stop. */
const Progress = ({ order, children }: { order: Order; children?: React.ReactNode }) => {
  const stopped = order.status === 'cancelled' || order.status === 'returned';
  const steps = (['order_created', 'customising', 'packing', 'packed', 'shipped', 'delivered'] as OrderStatus[]).filter((s) => (s !== 'customising' || order.is_custom) && (s !== 'shipped' || !order.pickup));
  const at = steps.indexOf(order.status);
  const last = order.status_history.at(-1);
  const missing = missingItems(order);
  return (
    <section aria-label="Progress" className="mb-5 overflow-hidden rounded-card bg-coal p-5 text-oat sm:p-7">
      <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-4">
        <div className="min-w-0"><div className="flex flex-wrap items-center gap-x-3 gap-y-2"><h2 className="display text-[28px]">{statusOf(order.status, order.pickup).label}</h2><PartlyPackedMark order={order} /><DelayedMark days={order.delayed_days} /></div><p className="mt-1.5 text-oat/75">{missing.length ? `Out of stock: ${missing.map(missingText).join('; ')}. Pack the rest when it arrives.` : (order.pickup && NEXT_PICKUP[order.status]) || NEXT[order.status]}</p>{stopped && last?.remarks && <p className="mt-1 text-oat/75">“{last.remarks}”</p>}</div>
        {children && <div className="flex flex-wrap gap-2 max-sm:w-full max-sm:[&>button]:flex-1">{children}</div>}
      </div>
      {!stopped && (
        <ol className="mt-7 flex gap-1.5 sm:gap-2">
          {steps.map((s, i) => {
            const when = order.status_history.filter((h) => h.to === s).at(-1)?.at;
            return (
              <li key={s} aria-current={i === at ? 'step' : undefined} className="min-w-0 flex-1">
                <span aria-hidden className={cn('block h-1.5 rounded-full', i <= at ? 'bg-oat' : 'bg-oat/20')} />
                <span className={cn('mt-2.5 flex items-center gap-1.5 text-sm font-medium max-sm:sr-only', i > at && 'text-oat/60')}>{i < at && <Check className="size-3.5 shrink-0" strokeWidth={3} aria-hidden />}{statusOf(s, order.pickup).label}</span>
                <span className="block text-[13px] text-oat/65 max-sm:sr-only">{i <= at && when ? date(when) : ''}</span>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
};
const Row = ({ label, children, strong }: { label: string; children: React.ReactNode; strong?: boolean }) => <div className={cn('flex items-baseline justify-between gap-4', strong && 'font-bold')}><dt className={strong ? '' : 'text-muted'}>{label}</dt><dd className="num text-right">{children}</dd></div>;

/** Where the order goes, and what the customer pays for it. Works until it is shipped or handed over, also when it is packed. */
const AddressDialog = ({ order, courier, onClose, onCharged }: { order: Order; courier?: boolean; onClose: () => void; onCharged: (saved: Order) => void }) => {
  const was = order.shipping_charged;
  const [notice, setNotice] = useState('');
  const [pickup, setPickup] = useState(Boolean(order.pickup) && !courier);
  // A pickup had no shipping, so the amount has to be typed. Nobody should send a parcel for free by accident.
  const [charge, setCharge] = useState(order.pickup && !was ? '' : String(was ?? ''));
  const [tried, setTried] = useState(false);
  const form = useForm({ resolver: zodResolver(addressSchema), defaultValues: order.delivery_address });
  const asks = was !== undefined && (!pickup || was > 0);
  const problem = asks && amountProblem(charge, 'Enter the shipping charge, or 0 if it is free');
  const save = useSave((delivery_address: unknown) => send<Order>('patch', `/orders/${order._id}`, {
    pickup, ...(delivery_address ? { delivery_address } : {}), ...(asks && Number(charge) !== was ? { shipping_charged: Number(charge) } : {}),
  }), {
    success: pickup ? 'The customer picks this order up' : order.pickup ? 'Changed to courier' : 'Delivery saved', inlineError: true,
    onDone: (saved) => { onClose(); if (asks && Number(charge) > was && (saved.balance ?? 0) > 0) onCharged(saved); },
  });
  const store = (address?: unknown) => {
    if (problem) return showFirstProblem();
    setNotice('');
    save.mutate(address, { onError: (e) => setNotice(refuseForm(form, e, (f) => f.replace(/^delivery_address\./, ''))) });
  };
  return (
    <Modal title="Delivery" onClose={onClose} onSubmit={() => { setTried(true); if (pickup) store(); else void form.handleSubmit(store, showFirstProblem)(); }} footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" busy={save.isPending}>{order.pickup && !pickup ? 'Change to courier' : 'Save'}</Button></>}>
      <p className="text-muted">Changes this order only.</p>{notice && <Notice>{notice}</Notice>}
      <Segmented label="How the customer gets the order" value={pickup ? 'pickup' : 'courier'} onChange={(v) => setPickup(v === 'pickup')} options={[{ value: 'courier', label: <><Truck className="mr-2 size-4 shrink-0" aria-hidden />Send by courier</> }, { value: 'pickup', label: <><Store className="mr-2 size-4 shrink-0" aria-hidden />Office pickup</> }]} />
      {pickup && <p className="text-soft">No address and no courier. The order is handed over at the office.</p>}
      {asks && <Field label={`Shipping charge (${order.currency === 'INR' ? '₹' : order.currency})`} error={tried && problem} hint={pickup ? 'Enter 0 if the customer does not pay it.' : 'What the customer pays for shipping. It is added to the total.'}>{(a) => <Input type="number" inputMode="decimal" step="any" min={0} className="num" {...a} value={charge} onChange={(e) => setCharge(e.target.value)} />}</Field>}
      {!pickup && <div className="grid grid-cols-2 gap-4 max-sm:gap-x-3"><AddressFields register={form.register} errors={form.formState.errors} get={form.getValues} set={(k, v) => form.setValue(k, v, { shouldDirty: true, shouldValidate: form.formState.isSubmitted })} /></div>}
    </Modal>
  );
};
/** For an order that is entered later than the customer placed it. Lists and reports go by this day. */
const DateDialog = ({ order, onClose }: { order: Order; onClose: () => void }) => {
  const was = isoDay(order.order_date);
  const [day, setDay] = useState(was);
  const save = useSave(() => send('patch', `/orders/${order._id}`, { order_date: day }), { success: 'Order date changed', inlineError: true, onDone: onClose });
  const { errors, notice, submit, refuse } = useChecked({ order_date: day }, (v) => ({ order_date: dayProblem(v.order_date) }));
  return (
    <Modal title="Order date" size="sm" onClose={onClose} onSubmit={submit(() => { if (day === was) onClose(); else save.mutate(undefined, { onError: refuse }); })} footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" busy={save.isPending}>Save date</Button></>}>
      {notice && <Notice>{notice}</Notice>}
      <Field label="The day the customer ordered" error={errors.order_date} hint="Reports count the order on this day. Payment dates stay as they are.">{(a) => <Input type="date" max={isoDay()} {...a} value={day} onChange={(e) => setDay(e.target.value)} />}</Field>
    </Modal>
  );
};
const NotesDialog = ({ order, onClose }: { order: Order; onClose: () => void }) => {
  const [text, setText] = useState(order.internal_notes ?? '');
  const save = useSave(() => send('patch', `/orders/${order._id}`, { internal_notes: text }), { success: 'Notes saved', inlineError: true, onDone: onClose });
  const { errors, notice, submit, refuse } = useChecked({ internal_notes: text }, () => ({ internal_notes: text.length > 4000 && 'At most 4000 characters' }));
  return <Modal title="Internal notes" onClose={onClose} onSubmit={submit(() => save.mutate(undefined, { onError: refuse }))} footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" busy={save.isPending}>Save notes</Button></>}>{notice && <Notice>{notice}</Notice>}<Field label="Only employees see this" error={errors.internal_notes}>{(a) => <Textarea rows={6} {...a} maxLength={4000} value={text} onChange={(e) => setText(e.target.value)} />}</Field></Modal>;
};
/** Good pieces go back on the shelf, the rest is written off. */
const InspectDialog = ({ order, onClose }: { order: Order; onClose: () => void }) => {
  const lines = stockLines(order.items);
  const [good, setGood] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState('');
  const { errors, notice, submit, refuse } = useChecked({ lines: good, notes }, () => Object.fromEntries(lines.map((l) => [`lines.${l.id}`, piecesProblem(good[l.id] ?? '', 'Enter how many are fine, or 0') || (Number(good[l.id]) > l.quantity && `Only ${l.quantity} in this order`)])));
  const save = useSave(() => send('post', `/orders/${order._id}/inspect`, { lines: lines.map((l) => ({ variant: l.id, restock: Number(good[l.id]) })), notes }), { success: 'Inspection saved', inlineError: true, onDone: onClose });
  return (
    <Modal title="Inspect goods" onClose={onClose} onSubmit={submit(() => save.mutate(undefined, { onError: refuse }))} footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" busy={save.isPending}>Save inspection</Button></>}>
      <p className="text-soft">Enter how many pieces can be sold again. The rest is written off.</p>{notice && <Notice>{notice}</Notice>}
      {lines.map((l) => <Field key={l.id} label={`${l.name} (${l.quantity} in this order)`} error={errors[`lines.${l.id}`]}>{(a) => <Input type="number" inputMode="numeric" min={0} max={l.quantity} placeholder={`0 to ${l.quantity}`} {...a} value={good[l.id] ?? ''} onChange={(e) => setGood({ ...good, [l.id]: e.target.value })} />}</Field>)}
      <Field label="Notes" optional error={errors.notes}>{(a) => <Textarea rows={2} {...a} maxLength={400} value={notes} onChange={(e) => setNotes(e.target.value)} />}</Field>
    </Modal>
  );
};

const PackingNote = ({ order }: { order: string }) => {
  const [text, setText] = useState('');
  // A new round after saving, so the empty box does not count as a mistake.
  const [round, setRound] = useState(0);
  return <PackingNoteForm key={round} order={order} text={text} setText={setText} onDone={() => { setText(''); setRound(round + 1); }} />;
};
const PackingNoteForm = ({ order, text, setText, onDone }: { order: string; text: string; setText: (t: string) => void; onDone: () => void }) => {
  const save = useSave(() => send('post', `/orders/${order}/packing-notes`, { text }), { success: 'Note added', inlineError: true, onDone });
  const { errors, notice, submit, refuse } = useChecked({ text }, () => ({ text: !text.trim() && 'Write the note first' }));
  return (
    <form noValidate className="mt-4 space-y-2" onSubmit={(e) => { e.preventDefault(); submit(() => save.mutate(undefined, { onError: refuse }))(); }}>
      <Field label="New note" error={errors.text || notice}>{(a) => <Textarea rows={2} {...a} placeholder="Add a note for the team" maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} />}</Field>
      <Button type="submit" size="sm" variant="secondary" busy={save.isPending}>Add note</Button>
    </form>
  );
};

const ACTIONS: Record<string, string> = {
  'order.created': 'created the order', 'order.updated': 'edited the order', 'order.assigned': 'changed who it is assigned to', 'order.packing_note': 'added a packing note', 'order.inspected': 'inspected the goods', 'order.label_printed': 'printed the address',
  'order.delete_requested': 'asked to delete the order', 'order.delete_refused': 'kept the order', 'order.delete_withdrawn': 'took back the request to delete',
  'payment.recorded': 'recorded a payment', 'payment.corrected': 'corrected a payment', 'payment.reversed': 'reversed a payment', 'shipping.updated': 'updated the shipping details', 'shipping.expense_updated': 'entered the courier expense',
};
const History = ({ order }: { order: Order }) => {
  const describe = (l: ActivityLog) => {
    const c = l.changes as { status?: { to: OrderStatus }; remarks?: string; override?: boolean; product?: string; state?: string; packed?: number; quantity?: number; amount?: number; currency?: string; assigned_to?: string | null; reason?: string };
    if (l.action === 'order.status_changed') return { text: <>set the status to <strong className="font-medium">{statusOf(c.status!.to, order.pickup).label}</strong>{c.override && ' (override)'}</>, note: c.remarks };
    if (l.action === 'order.assigned') return { text: c.assigned_to ? `assigned the order to ${c.assigned_to}` : 'removed the assignment' };
    if (l.action === 'order.item_packed') return { text: c.state === 'packed' ? `packed ${c.quantity} × ${c.product}` : c.state === 'out_of_stock' ? `marked ${c.quantity! - c.packed!} × ${c.product} as out of stock` : `cleared the packing mark of ${c.product}` };
    const edited = l.action === 'order.updated' ? Object.keys(l.changes).map((k) => words(k).toLowerCase()).join(', ') : undefined;
    return { text: <>{ACTIONS[l.action] ?? words(l.action).toLowerCase()}{typeof c.amount === 'number' && ` of ${money(c.amount, c.currency!)}`}</>, note: c.reason ?? edited };
  };
  return (
    <ol className="space-y-4">
      {order.activity.map((l) => {
        const { text, note } = describe(l);
        return <li key={l._id} className="flex gap-3"><span aria-hidden className="mt-2 size-2 shrink-0 rounded-full bg-edge" /><div className="min-w-0"><p><strong className="font-medium">{l.employee_name}</strong> {text}</p>{note && <p className="break-words text-soft">“{note}”</p>}<p className="text-sm text-muted">{dateTime(l.at)}</p></div></li>;
      })}
      {!order.activity.length && <li className="text-muted">Nothing yet.</li>}
    </ol>
  );
};

type Dialog = { kind: 'status'; to: OrderStatus; override?: boolean } | { kind: 'pay'; charged?: Order } | { kind: 'address'; courier?: boolean } | { kind: 'date' | 'notes' | 'inspect' | 'shipping' | 'expense' | 'delete' } | { kind: 'correct' | 'reverse'; payment: Payment };
export const OrderPage = () => {
  const { id } = useParams();
  const can = useCan();
  const { data: o, error, refetch } = useGet<Order>(`/orders/${id}`);
  const employees = useEmployees(can('orders.assign'));
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const navigate = useNavigate();
  const mayDelete = useMayDelete();
  const tell = useShippedMessage((x) => x.show);
  const assign = useSave((user: string | null) => send('post', `/orders/${id}/assign`, { user }), { success: 'Assignment saved' });
  if (error && !o) return <ErrorState error={error} retry={refetch} />;
  if (!o) return <div className="space-y-5"><Skeleton className="h-12 w-72" /><Skeleton className="h-44 rounded-card" /><Skeleton className="h-72 rounded-card" /></div>;
  const amounts = o.total_amount !== undefined;
  const open = !['cancelled', 'returned'].includes(o.status);
  const forward = o.allowed_statuses.next.filter((s) => s !== 'cancelled' && s !== 'returned');
  const other = o.allowed_statuses.next.filter((s) => s === 'cancelled' || s === 'returned');
  const close = () => setDialog(null);
  const s = o.shipping;
  const ready = () => tell({ pickup: true, name: o.customer_snapshot.name, whatsapp: o.customer_snapshot.whatsapp, order_number: o.order_number, courier: '', tracking_id: '', tracking_url: '', expected: null });
  const message = () => s && tell({ name: o.customer_snapshot.name, whatsapp: o.customer_snapshot.whatsapp, order_number: o.order_number, courier: s.courier_name, tracking_id: s.tracking_id, tracking_url: s.tracking_url, expected: s.expected_delivery_at });
  return (
    <>
      <BackLink to="/orders" label="Orders" />
      <div className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2"><h1 className="num display text-[32px] sm:text-[36px]">{o.order_number}</h1>{o.is_custom && <CustomMark />}{o.pickup && <PickupMark />}{amounts && <PaymentBadge status={o.payment_status!} />}</div>
          <p className="mt-2 text-muted">For <strong className="font-medium text-ink">{o.customer_snapshot.name}</strong>, ordered {o.editable.sales ? <button type="button" aria-label={`Change the order date, ${date(o.order_date)}`} onClick={() => setDialog({ kind: 'date' })} className="inline-flex items-center gap-1.5 rounded font-medium text-ink underline decoration-edge underline-offset-4 hover:decoration-ink max-sm:py-1">{date(o.order_date)}<Pencil className="size-3.5" aria-hidden /></button> : date(o.order_date)}, created by {o.created_by_name}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {can('orders.edit') && amounts && o.editable.items && <Link to={`/orders/${o._id}/edit`} className={buttonClass('secondary')}><Pencil className="size-4" />Edit order</Link>}
          {(other.length > 0 || o.allowed_statuses.override.length > 0 || mayDelete(o)) && (
            <Dropdown label="More actions" className={buttonClass('secondary')} button={<><MoreHorizontal className="size-4" />More</>} panel="w-64">
              {(close) => <StatusChoices order={o} forward={false} onPick={(to, override) => { close(); setDialog({ kind: 'status', to, override }); }} onDelete={() => { close(); setDialog({ kind: 'delete' }); }} />}
            </Dropdown>
          )}
        </div>
      </div>
      <DeleteNotice order={o} onAnswer={() => setDialog({ kind: 'delete' })} />
      <Progress order={o}>{forward.length > 0 && forward.map((x, i) => <Button key={x} variant="light" className={cn('h-12 px-6 outline-oat md:h-12', i > 0 && 'bg-oat/12 text-oat hover:bg-oat/20')} onClick={() => setDialog({ kind: 'status', to: x })}>{statusOf(x, o.pickup).action}{i === 0 && <ArrowRight className="size-4" />}</Button>)}</Progress>
      {o.stock_state === 'awaiting_inspection' && <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-card bg-warn-bg px-5 py-3.5 sm:px-6 text-warn"><span>The goods of this order are waiting for inspection. They are not in stock.</span>{can('inventory.adjust') && <Button size="sm" onClick={() => setDialog({ kind: 'inspect' })}>Inspect goods</Button>}</div>}

      <div className="grid items-start gap-5 xl:grid-cols-[1fr_22rem] [&>*]:min-w-0">
        <div className="min-w-0 space-y-5">
          <Card title="Products" flush>
            <ul className="divide-y divide-line">
              {o.items.map((i) => (
                <li key={i._id} className="px-4 py-4 sm:px-6">
                  <div className="flex items-start gap-4">
                    <span className="num grid h-11 min-w-11 place-items-center rounded-control bg-oat px-2 text-lg font-bold"><span className="sr-only">Quantity </span>{i.quantity}</span>
                    <div className="min-w-0 flex-1"><p className="font-bold">{i.product_name}</p><p className="text-sm text-muted">{[i.variant_name, i.sku].filter(Boolean).join(' · ')}</p></div>
                    {i.unit_price !== undefined && <div className="num text-right"><p className="font-medium">{money(i.line_total, o.currency)}</p><p className="text-sm text-muted">{money(i.unit_price, o.currency)} each</p></div>}
                  </div>
                  <ItemLinks item={i} className="mt-3 grid gap-2 sm:grid-cols-2" />
                  {i.customisation.required && <div className="mt-3"><CustomisationView value={i.customisation} /></div>}
                  <div className="sm:pl-15"><ItemPacking order={o} item={i} /></div>
                  {i.files.length > 0 && <ul className="mt-3 grid gap-2 sm:grid-cols-2">{o.files.filter((f) => i.files.includes(f.id)).map((f) => <FileRow key={f.id} file={f} />)}</ul>}
                </li>
              ))}
            </ul>
            {amounts && (
              <dl className="space-y-2 border-t border-line sm:pl-[45%] px-4 py-4 sm:px-6">
                <Row label="Product subtotal">{money(o.product_subtotal, o.currency)}</Row>
                <Row label="Discount">{o.discount ? `−${money(o.discount, o.currency)}` : money(0, o.currency)}</Row>
                <Row label="Final product amount">{money(o.final_product_amount, o.currency)}</Row>
                <Row label="Shipping charged">{money(o.shipping_charged, o.currency)}</Row>
                <div className="border-t border-line pt-3"><Row label="Total order amount" strong><span className="text-2xl tracking-tight">{money(o.total_amount, o.currency)}</span></Row></div>
              </dl>
            )}
          </Card>

          {can('payments.view') && amounts && (
            <Card title="Payments" flush action={can('payments.create') && open && o.balance! > 0 && <Button size="sm" variant="secondary" onClick={() => setDialog({ kind: 'pay' })}><Plus className="size-4" />Record payment</Button>}>
              <ul className="divide-y divide-line">
                {o.payments.map((p) => (
                  <li key={p._id} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 px-4 py-3.5 sm:px-6">
                    <div className="min-w-0">
                      <p className={cn('num font-bold', p.status === 'reversed' && 'text-muted line-through')}>{money(p.amount, p.currency)}</p>
                      <p className="text-soft">{METHODS[p.method]}{p.reference && `, ${p.reference}`}</p>
                      <p className="text-sm text-muted">{date(p.paid_at)}, received by {p.received_by_name}{p.corrects && ' (correction)'}</p>
                      {p.notes && <p className="text-sm text-soft">{p.notes}</p>}{p.status === 'reversed' && <p className="text-sm text-bad">Reversed by {p.reversed_by_name}: {p.reversal_reason}</p>}
                    </div>
                    {p.status === 'reversed' ? <Badge tone="bad" dot={false}>Reversed</Badge> : can('payments.correct') && <div className="-mr-2 flex"><Button size="sm" variant="ghost" onClick={() => setDialog({ kind: 'correct', payment: p })}>Correct</Button><Button size="sm" variant="ghost" onClick={() => setDialog({ kind: 'reverse', payment: p })}>Reverse</Button></div>}
                  </li>
                ))}
                {!o.payments.length && <li className="px-6 py-6 text-center text-muted">No payments recorded yet.</li>}
              </ul>
              <dl className="space-y-2 border-t border-line sm:pl-[45%] px-4 py-4 sm:px-6"><Row label="Total paid">{money(o.amount_paid, o.currency)}</Row><Row label={o.balance! < 0 ? 'Paid too much' : 'Outstanding balance'} strong>{money(Math.abs(o.balance!), o.currency)}</Row></dl>
            </Card>
          )}

          {s && !o.pickup && !['order_created', 'customising'].includes(o.status) && (
            <Card title="Shipping" action={can('shipping.update') && o.status !== 'cancelled' && <Button size="sm" variant="secondary" onClick={() => setDialog({ kind: 'shipping' })}><Pencil className="size-3.5" />Edit</Button>}>
              <div className="grid gap-x-8 gap-y-5 sm:grid-cols-2">
                <dl className="space-y-1.5">
                  <Row label="Courier">{s.courier_name || '–'}</Row>
                  <Row label="Tracking ID">{s.tracking_url ? <a href={s.tracking_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 underline">{s.tracking_id || 'Track parcel'}<ExternalLink className="size-3.5" /></a> : s.tracking_id || '–'}</Row>
                  <Row label="Shipped">{date(s.shipped_at)}</Row><Row label="Expected">{date(s.expected_delivery_at)}</Row><Row label="Delivered">{date(s.delivered_at)}</Row>
                </dl>
                {(amounts || s.margin !== undefined) && (
                  <dl className="space-y-1.5">
                    {amounts && <Row label="Collected from customer">{money(o.shipping_charged, o.currency)}</Row>}
                    {s.margin !== undefined && <><Row label="Actual courier expense">{money(s.actual_expense, o.currency)}</Row><Row label="Shipping margin" strong>{money(s.margin, o.currency)}</Row>
                      {s.shipped_at ? <div className="pt-1 text-right"><Button size="sm" variant="secondary" onClick={() => setDialog({ kind: 'expense' })}>{s.actual_expense === null ? 'Enter expense' : 'Change expense'}</Button></div> : <p className="text-sm text-muted">The expense is entered after shipment.</p>}</>}
                  </dl>
                )}
              </div>
              {o.status === 'shipped' && <Button variant="secondary" className="mt-4" onClick={message}><MessageCircle className="size-4" />Message for the customer</Button>}
              {s.notes && <p className="mt-4 border-t border-line pt-3 whitespace-pre-line text-soft">{s.notes}</p>}
            </Card>
          )}
          <Card title="Activity"><History order={o} /></Card>
        </div>

        <div className="min-w-0 space-y-5">
          <Card title={o.pickup ? 'Office pickup' : 'Deliver to'} action={can('orders.edit') && o.editable.details && <Button size="sm" variant="ghost" onClick={() => setDialog({ kind: 'address' })}>Change</Button>}>
            <div className="mb-3 flex items-center gap-3"><Avatar name={o.customer_snapshot.name} /><div className="min-w-0"><p className="font-bold">{can('customers.view') ? <Link to={`/customers/${o.customer}`} className="hover:underline">{o.customer_snapshot.name}</Link> : o.customer_snapshot.name}</p>{o.customer_snapshot.business_name && <p className="break-words text-soft">{o.customer_snapshot.business_name}</p>}</div></div>
            {o.pickup ? <p className="flex items-start gap-2 text-soft"><Store className="mt-1 size-4 shrink-0" aria-hidden />{o.status === 'delivered' && s?.delivered_at ? `Picked up at the office on ${date(s.delivered_at)}` : 'Picks it up at the office'}</p> : <AddressText value={o.delivery_address} />}
            {o.pickup && o.status === 'packed' && <Button className="mt-4 w-full" onClick={ready}><MessageCircle className="size-4" />Message for the customer</Button>}
            {o.pickup && can('orders.edit') && o.editable.details && <Button variant="secondary" className="mt-2 w-full" onClick={() => setDialog({ kind: 'address', courier: true })}><Truck className="size-4" />Send by courier instead</Button>}
            {open && !o.pickup && <LabelButtons order={o} />}
            <a href={`https://wa.me/${o.customer_snapshot.whatsapp.slice(1)}`} target="_blank" rel="noreferrer" className={buttonClass('secondary', 'md', 'num mt-2 w-full')}><MessageCircle className="size-4" />{o.customer_snapshot.whatsapp}</a>
          </Card>
          <Card title="Assigned to">
            {can('orders.assign') ? <Select aria-label="Assigned to" value={o.assigned_to ?? ''} disabled={assign.isPending} onChange={(e) => assign.mutate(e.target.value || null)}><option value="">Nobody</option>{o.assigned_to && !employees.some((u) => u.id === o.assigned_to) && <option value={o.assigned_to}>{o.assigned_to_name}</option>}{employees.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</Select> : <p>{o.assigned_to_name || <span className="text-muted">Nobody</span>}</p>}
          </Card>
          {amounts && <SaleCard order={o} />}
          <Card title="Packing notes">
            <ul className="space-y-3">{o.packing_notes.map((n) => <li key={n._id}><p className="break-words whitespace-pre-line">{n.text}</p><p className="text-sm text-muted">{n.by_name}, {dateTime(n.at)}</p></li>)}{!o.packing_notes.length && <li className="text-muted">No notes.</li>}</ul>
            {can('orders.pack') && <PackingNote order={o._id} />}
          </Card>
          {o.internal_notes !== undefined && <Card title="Internal notes" action={can('orders.edit') && <Button size="sm" variant="ghost" onClick={() => setDialog({ kind: 'notes' })}>{o.internal_notes ? 'Edit' : 'Add'}</Button>}><p className={cn('break-words whitespace-pre-line', !o.internal_notes && 'text-muted')}>{o.internal_notes || 'No notes.'}</p></Card>}
        </div>
      </div>

      {dialog?.kind === 'status' && <StatusDialog order={o} to={dialog.to} override={dialog.override} onClose={close} />}
      {dialog?.kind === 'pay' && <PaymentDialog order={dialog.charged ?? o} note={dialog.charged && 'The shipping charge is added. If it is not paid yet, click Cancel and record it later.'} onClose={close} />}
      {dialog?.kind === 'correct' && <PaymentDialog payment={dialog.payment} onClose={close} />}
      {dialog?.kind === 'reverse' && <ReverseDialog payment={dialog.payment} onClose={close} />}
      {dialog?.kind === 'address' && <AddressDialog order={o} courier={dialog.courier} onClose={close} onCharged={(charged) => can('payments.create') && setDialog({ kind: 'pay', charged })} />}
      {dialog?.kind === 'date' && <DateDialog order={o} onClose={close} />}
      {dialog?.kind === 'notes' && <NotesDialog order={o} onClose={close} />}
      {dialog?.kind === 'delete' && <DeleteDialog order={o} onClose={close} onDeleted={() => navigate('/orders', { replace: true })} />}
      {dialog?.kind === 'inspect' && <InspectDialog order={o} onClose={close} />}
      {dialog?.kind === 'shipping' && <ShippingDialog order={o} onClose={close} />}
      {dialog?.kind === 'expense' && <ExpenseDialog order={o} onClose={close} />}
    </>
  );
};
