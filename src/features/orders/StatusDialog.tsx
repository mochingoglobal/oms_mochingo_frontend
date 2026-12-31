import { useState } from 'react';
import { Button, Checkbox, Field, Input, Problem, Select, Textarea } from '@/components/ui/controls';
import { Modal, Notice } from '@/components/ui/feedback';
import { stockLines } from '@/features/products/stock';
import { useGet, useSave } from '@/hooks/useApi';
import { useChecked } from '@/hooks/useChecked';
import { apiError, send } from '@/lib/api';
import { statusOf } from '@/lib/constants';
import { amountProblem, dayProblem, linkProblem, reasonProblem } from '@/lib/form';
import { date, isoDay, money } from '@/lib/format';
import { useCan } from '@/stores/auth.store';
import { useShippedMessage } from '@/stores/message.store';
import { missingItems, missingText } from './packing';
import type { Courier, Order, OrderStatus, OrderSummary } from '@/types';

interface Short { sku: string; name: string; variant: string; needed: number; available: number }
interface Props { order: OrderSummary; to: OrderStatus; override?: boolean; onClose: () => void }

/** Every status change goes through here, and asks only for what that step needs. */
export const StatusDialog = ({ order, to, override = false, onClose }: Props) => {
  const can = useCan();
  const s = order.shipping;
  const step = statusOf(to, order.pickup);
  const handover = to === 'delivered' && order.pickup;
  const tell = useShippedMessage((x) => x.show);
  const [remarks, setRemarks] = useState('');
  const [restock, setRestock] = useState<'' | 'yes' | 'no'>('');
  const [picked, setCourier] = useState<string | null>(s?.courier ?? null);
  const [tracking, setTracking] = useState(s?.tracking_id ?? '');
  const [cost, setCost] = useState(s?.actual_expense?.toString() ?? '');
  const [url, setUrl] = useState('');
  const [day, setDay] = useState(isoDay());
  const [expected, setExpected] = useState(s?.expected_delivery_at ? isoDay(s.expected_delivery_at) : '');
  const [oversell, setOversell] = useState(false);
  const [arrived, setArrived] = useState(false);
  const missing = ['packed', 'shipped', 'delivered'].includes(to) ? missingItems(order) : [];
  const shipping = to === 'shipped';
  const needsReason = override && !shipping;
  const couriers = useGet<Courier[]>('/couriers', undefined, { enabled: shipping && can('shipping.view') });
  // DTDC unless the order already has a courier or another one is chosen.
  const courier = picked ?? couriers.data?.find((c) => c.is_active && /\bdtdc\b/i.test(c.name))?._id ?? '';
  const save = useSave((body: unknown) => send<Order | null>('post', `/orders/${order._id}/status`, body), { success: `${order.order_number}: ${step.label.toLowerCase()}`, inlineError: true, onDone: (saved) => {
    onClose();
    // `saved` is empty when the order left this employee's view with this very step.
    const sent = saved?.shipping;
    if (to === 'packed' && order.pickup) tell({ pickup: true, name: order.customer_snapshot.name, whatsapp: order.customer_snapshot.whatsapp, order_number: order.order_number, courier: '', tracking_id: '', tracking_url: '', expected: null });
    if (shipping) tell({ name: order.customer_snapshot.name, whatsapp: order.customer_snapshot.whatsapp, order_number: order.order_number, courier: sent?.courier_name ?? couriers.data?.find((c) => c._id === courier)?.name ?? '', tracking_id: sent?.tracking_id ?? tracking.trim(), tracking_url: sent?.tracking_url ?? url.trim(), expected: sent ? sent.expected_delivery_at : expected || null });
  } });
  const error = save.error ? apiError(save.error) : null;
  const short = error?.code === 'INSUFFICIENT_STOCK' ? (error.data!.lines as Short[]) : null;
  const askRestock = to === 'cancelled' && order.status === 'packed' && stockLines(order.items).length > 0;
  const mayOversell = can('inventory.oversell');
  const dayField = shipping ? 'shipped_at' : 'delivered_at';
  const { errors, notice, submit, refuse } = useChecked({ courier, tracking_id: tracking, actual_expense: cost, tracking_url: url, [dayField]: day, expected_delivery_at: expected, restock, remarks, oversell, missing_packed: arrived }, () => ({
    missing_packed: missing.length > 0 && !arrived && 'Tick this once they are in the parcel. Until then the order stays in packing.',
    oversell: short && mayOversell && !oversell && 'Tick this to pack anyway, or add stock first',
    restock: askRestock && !restock && 'Choose one of the two',
    ...(shipping ? {
      courier: !courier && 'Choose the courier company', tracking_id: tracking.trim() ? tracking.trim().length > 120 && 'At most 120 characters' : 'Enter the tracking ID',
      actual_expense: amountProblem(cost, 'Enter the shipping amount'), tracking_url: linkProblem(url), shipped_at: dayProblem(day),
      expected_delivery_at: expected && (dayProblem(expected, { future: true }) || (expected < day && 'This is before the shipping date')),
    } : {}),
    ...(to === 'delivered' ? { delivered_at: dayProblem(day) || (s?.shipped_at && day < isoDay(s.shipped_at) && `It was shipped on ${date(s.shipped_at)}`) } : {}),
    remarks: needsReason && reasonProblem(remarks),
  }));
  const danger = to === 'cancelled' || to === 'returned';
  const move = () => save.mutate({
    status: to, remarks, override, ...(oversell ? { allow_oversell: true } : {}), ...(missing.length ? { missing_packed: arrived } : {}), ...(askRestock ? { restock: restock === 'yes' } : {}),
    ...(shipping ? { shipping: { courier, tracking_id: tracking, actual_expense: Number(cost), ...(url ? { tracking_url: url } : {}), shipped_at: day, expected_delivery_at: expected || null } } : {}),
    ...(to === 'delivered' ? { shipping: { delivered_at: day } } : {}),
  }, { onError: refuse });
  return (
    <Modal title={`${override ? 'Override: ' : ''}${override && to !== 'cancelled' ? step.label : step.action}`} onClose={onClose} onSubmit={submit(move)}
      footer={<><Button variant="secondary" onClick={onClose}>Go back</Button><Button type="submit" variant={danger ? 'danger' : 'primary'} busy={save.isPending}>{override && to !== 'cancelled' ? `Set to ${step.label.toLowerCase()}` : step.action}</Button></>}>
      <p className="text-soft"><strong className="num">{order.order_number}</strong> for {order.customer_snapshot.name}, now {statusOf(order.status, order.pickup).label.toLowerCase()}.</p>
      {handover && (order.balance ?? 0) > 0 && <Notice tone="warn"><strong className="num">{money(order.balance, order.currency)}</strong> is still to pay. Collect it before you hand over the order, and record the payment on the order page.</Notice>}
      {override && <Notice tone="warn">This skips the normal sequence. Stock is still kept correct, and the override is recorded with your name.</Notice>}
      {notice && !short && <Notice>{notice}</Notice>}
      {short && (
        <Notice>
          <p className="font-bold">Not enough stock to pack this order</p>
          <ul className="mt-1">{short.map((l) => <li key={l.sku}>{l.name}{l.variant && ` (${l.variant})`}: needs {l.needed}, {l.available} in stock</li>)}</ul>
          {mayOversell ? <><Checkbox className="mt-1" aria-invalid={errors.oversell ? true : undefined} label="Pack anyway. Stock will go below zero." checked={oversell} onChange={(e) => setOversell(e.target.checked)} /><Problem className="mt-0">{errors.oversell}</Problem></> : <p className="mt-1">Add stock first, or ask an admin.</p>}
        </Notice>
      )}
      {missing.length > 0 && (
        <Notice tone="warn">
          <p className="font-bold">Marked as out of stock</p>
          <ul className="mt-1">{missing.map((i) => <li key={i._id}>{missingText(i)}</li>)}</ul>
          <Checkbox className="mt-1" aria-invalid={errors.missing_packed ? true : undefined} label="They have arrived and are in the parcel now" checked={arrived} onChange={(e) => setArrived(e.target.checked)} /><Problem className="mt-0">{errors.missing_packed}</Problem>
        </Notice>
      )}
      {to === 'packed' && !short && <p className="text-soft">Stock is deducted now. Check quantities and customisation before confirming.</p>}
      {askRestock && (
        <fieldset><legend className="mb-1 text-sm font-medium">Can the packed goods go back into stock?</legend>
          {([['yes', 'Yes, they are fine', 'Stock goes up right away.'], ['no', 'Not yet, inspect them first', 'The order moves to the “To inspect” list.']] as const).map(([v, label, hint]) => (
            <label key={v} className="mt-2 flex cursor-pointer items-start gap-3 rounded-control border border-edge px-4 py-3 has-checked:border-ink has-checked:bg-cream"><input type="radio" name="restock" aria-invalid={errors.restock ? true : undefined} className="mt-1 size-4 accent-ink" checked={restock === v} onChange={() => setRestock(v)} /><span>{label}<span className="block text-sm text-muted">{hint}</span></span></label>
          ))}
          <Problem>{errors.restock}</Problem>
        </fieldset>
      )}
      {to === 'returned' && <p className="text-soft">Returned goods do not go back into stock until somebody has inspected them.</p>}
      {shipping && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Courier company" error={errors.courier} hint={couriers.data && !couriers.data.some((c) => c.is_active) ? 'Add a courier under Shipping first.' : undefined}>{(a) => <Select {...a} value={courier} onChange={(e) => setCourier(e.target.value)}><option value="">Choose…</option>{couriers.data?.filter((c) => c.is_active || c._id === courier).map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}</Select>}</Field>
          <Field label="Tracking ID" error={errors.tracking_id}>{(a) => <Input {...a} data-first autoComplete="off" value={tracking} onChange={(e) => setTracking(e.target.value)} />}</Field>
          <Field label={`Shipping amount (${order.currency === 'INR' ? '₹' : order.currency})`} error={errors.actual_expense} className="sm:col-span-2" hint={`What the courier charged.${order.shipping_charged === undefined ? '' : ` You charged the customer ${money(order.shipping_charged, order.currency)}.`}`}>{(a) => <Input type="number" inputMode="decimal" step="any" min={0} className="num" {...a} value={cost} onChange={(e) => setCost(e.target.value)} />}</Field>
          <Field label="Tracking link" optional error={errors.tracking_url} className="sm:col-span-2" hint="Filled in automatically when the courier has a link pattern.">{(a) => <Input {...a} type="url" value={url} onChange={(e) => setUrl(e.target.value)} />}</Field>
          <Field label="Shipping date" error={errors.shipped_at}>{(a) => <Input {...a} type="date" max={isoDay()} value={day} onChange={(e) => setDay(e.target.value)} />}</Field>
          <Field label="Expected delivery" optional error={errors.expected_delivery_at}>{(a) => <Input {...a} type="date" min={day} value={expected} onChange={(e) => setExpected(e.target.value)} />}</Field>
        </div>
      )}
      {to === 'delivered' && <Field label={handover ? 'Pickup date' : 'Delivery date'} error={errors.delivered_at}>{(a) => <Input {...a} type="date" max={isoDay()} value={day} onChange={(e) => setDay(e.target.value)} />}</Field>}
      <Field label={danger || needsReason ? 'Reason' : 'Notes'} optional={!needsReason} error={errors.remarks}>{(a) => <Textarea rows={2} {...a} placeholder={handover ? 'For example, who came to pick it up' : undefined} maxLength={1000} value={remarks} onChange={(e) => setRemarks(e.target.value)} />}</Field>
    </Modal>
  );
};
