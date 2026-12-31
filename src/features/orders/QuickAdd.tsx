import { Check, Copy, TriangleAlert, X } from 'lucide-react';
import { useState } from 'react';
import { useWatch, type UseFormReturn } from 'react-hook-form';
import { Button, IconButton, Textarea } from '@/components/ui/controls';
import { Modal } from '@/components/ui/feedback';
import { allProducts } from '@/features/products/all-products';
import { get } from '@/lib/api';
import { NO_POSTAL_CODE } from '@/lib/constants';
import { major, minor, money, plural } from '@/lib/format';
import { toast } from '@/stores/toast.store';
import { useCan } from '@/stores/auth.store';
import type { Customer, OrderSource, SalesPerson } from '@/types';
import { emptyPerson, type NewOrderValues } from './new-order';
import { LINK_LABELS, linksFor } from './link-types';
import { newLine, totals } from './order-form';
import { ORDER_EXAMPLE, ORDER_FORMAT, readOrder } from './read-order';

/** What came out of a message, shown above the form until it is saved or closed. */
export interface Filled { total: number | null; notes: string[] }

/** Fills the whole form from one message. Nothing is saved: the employee looks at the form and presses Save order. */
export const useQuickAdd = (form: UseFormReturn<NewOrderValues>, pickCustomer: (c: Customer | null) => void) => {
  const { setValue, getValues, trigger, setFocus, formState: { isSubmitted } } = form;
  const can = useCan();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [filled, setFilled] = useState<Filled | null>(null);

  const read = async (message: string) => {
    setBusy(true);
    try {
      const [products, sellers, sources] = await Promise.all([allProducts({ active: true }), get<SalesPerson[]>('/sales-persons'), get<OrderSource[]>('/order-sources')]);
      const found = readOrder(message, products.flatMap((p) => p.variants.filter((v) => v.is_active).map((v) => ({ p, v }))), sellers, sources);
      const { customer: c } = found;
      const person = Boolean(c.whatsapp || c.name || c.address);
      const order = Boolean(found.pickup || found.items.length || found.final !== null || found.shipping !== null || found.total !== null || found.seller || found.source || found.problems.length);
      if (!person && !order) return toast.bad('Nothing useful was found in that message.');
      const known = c.whatsapp ? (await get<{ customer: Customer | null }>('/customers/lookup', { whatsapp: c.whatsapp }).catch(() => ({ customer: null }))).customer : null;
      const notes = [...found.problems];
      const dirty = { shouldDirty: true } as const;

      if (known) {
        pickCustomer(known);
        const moved = !found.pickup && !getValues('pickup') && c.address && c.city && c.postal_code !== (known.shipping_address ?? known).postal_code;
        if (moved) {
          setValue('delivery_address', { address: c.address, city: c.city, state: c.state, country: c.country, postal_code: c.postal_code }, dirty);
          setValue('other_address', true, dirty);
        }
        notes.push(moved ? `${known.name} is already a customer. The message has another address, so this order goes there.` : `${known.name} is already a customer. The saved details are used.`);
      } else if (person) {
        pickCustomer(null);
        if (can('customers.manage')) {
          setValue('person', { ...emptyPerson, ...c, country: c.country || 'IN', type: c.business_name || c.business_category ? 'business' : 'individual' }, dirty);
          setValue('who', 'new', dirty);
        } else notes.push(`${c.name || c.whatsapp || 'This customer'} is not saved yet. Ask someone who can add customers.`);
      }

      if (order) {
        // Everything about the order comes from this message, so nothing of an earlier one is left behind.
        const currency = getValues('currency');
        setValue('items', found.items.map((i) => {
          const line = newLine(i.p, i.v, currency);
          // The empty box of a kind stays only when the message had no link of that kind.
          const links = line.links.flatMap((l) => { const given = i.links.filter((x) => x.type === l.type); return given.length ? given : [l]; });
          return { ...line, quantity: i.quantity, unit_price: i.price ?? line.unit_price, links: [...links, ...i.links.filter((x) => !links.includes(x))] };
        }), dirty);
        if (found.pickup) setValue('pickup', true, dirty);
        setValue('final_product_amount', found.final, dirty);
        setValue('shipping_charged', found.shipping ?? 0, dirty);
        setValue('sales_person', found.seller, dirty);
        setValue('source', found.source, dirty);
        setValue('internal_notes', found.notes, dirty);
        if (can('payments.create')) {
          const { total } = totals(getValues());
          const part = found.paid?.kind === 'part' && minor(found.paid.amount, currency) < total ? found.paid.amount : null;
          setValue('paid', found.paid?.kind === 'none' ? 'none' : part !== null ? 'part' : 'full', dirty);
          setValue('paid_amount', part, dirty);
          setValue('paid_method', found.method ?? 'upi', dirty);
        }
      }
      setFilled({ total: found.total, notes });
      setOpen(false);
      if (isSubmitted) void trigger();
      window.scrollTo({ top: 0 });
      // With a keyboard the first empty box is ready for typing. On a phone that would cover what was just filled in.
      const empty = !known && person && can('customers.manage') ? (getValues('pickup') ? ['name'] as const : ['name', 'whatsapp', 'address', 'postal_code', 'city', 'state'] as const).find((k) => k !== 'whatsapp' && !c[k]) : undefined;
      if (empty && window.matchMedia('(pointer: fine)').matches) setTimeout(() => setFocus(`person.${empty}`), 80);
    } catch {
      toast.bad('The message could not be read. Check the connection and try again.');
    } finally {
      setBusy(false);
    }
  };
  return { open, setOpen, busy, read, filled, close: () => setFilled(null) };
};
export type QuickAdd = ReturnType<typeof useQuickAdd>;

export const QuickAddDialog = ({ quick }: { quick: QuickAdd }) => {
  const [message, setMessage] = useState('');
  const [copied, setCopied] = useState(false);
  const copy = () => navigator.clipboard.writeText(ORDER_FORMAT).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1800); }, () => toast.bad('Could not copy.'));
  return (
    <Modal title="Quick add" onClose={() => quick.setOpen(false)} onSubmit={() => { if (message.trim()) void quick.read(message); }}
      footer={<><Button variant="secondary" onClick={() => quick.setOpen(false)}>Cancel</Button><Button type="submit" busy={quick.busy} disabled={!message.trim()}>Fill in the order</Button></>}>
      <div>
        <label htmlFor="quick-message" className="mb-1.5 block font-medium">Paste the order message</label>
        <Textarea id="quick-message" ref={(el) => el?.setAttribute('autofocus', '')} rows={9} value={message} onChange={(e) => setMessage(e.target.value)} />
        <p className="mt-1.5 text-sm text-muted">Nothing is saved yet. You check the order first.</p>
      </div>
      <div className="rounded-card bg-cream p-4">
        <div className="mb-2 flex items-center justify-between gap-3"><p className="font-bold">Format</p><Button variant="secondary" size="sm" onClick={() => void copy()}>{copied ? <Check className="size-4" /> : <Copy className="size-4" />}{copied ? 'Copied' : 'Copy empty format'}</Button></div>
        <pre className="font-sans text-[15px] leading-relaxed whitespace-pre-wrap text-soft">{ORDER_EXAMPLE}</pre>
        <p className="mt-3 text-sm text-muted">The order of the lines does not matter, and lines can be left out. For more pieces write “x 2” after the product. Each product goes on its own line. If the customer comes to the office, write “Pickup” on its own line and leave out the address.</p>
        <p className="mt-2 text-sm text-muted">Links go into the product they are for: Google links into Google products, Instagram links into Instagram products. For 2 Google stands with different links, write both Google links.</p>
      </div>
    </Modal>
  );
};

/** What is still missing changes while the employee types, so it is worked out from the form and not from the message. */
export const QuickAddResult = ({ filled, onClose }: { filled: Filled; onClose: () => void }) => {
  const [who, person, items, final_product_amount, shipping_charged, currency, seller, source, pickup] = useWatch<NewOrderValues, ['who', 'person', 'items', 'final_product_amount', 'shipping_charged', 'currency', 'sales_person', 'source', 'pickup']>({ name: ['who', 'person', 'items', 'final_product_amount', 'shipping_charged', 'currency', 'sales_person', 'source', 'pickup'] });
  const { total } = totals({ items, final_product_amount, shipping_charged, currency });
  const missing = [
    who === 'none' && 'Customer',
    ...(who === 'new' ? [!person.name.trim() && 'Name', person.whatsapp.replace(/\D/g, '').length < 8 && 'WhatsApp number', ...(pickup ? [] : [!person.address.trim() && 'Address', !person.city.trim() && 'City', !person.state.trim() && 'State', !person.postal_code.trim() && !NO_POSTAL_CODE.includes(person.country) && 'PIN code'])] : []),
    !items.length && 'Product',
    items.some((i) => !Number.isFinite(i.unit_price)) && 'Price',
    !seller && 'Sales person',
    !source && 'Order source',
  ].filter(Boolean);
  const differs = filled.total !== null && items.length > 0 && minor(filled.total, currency) !== total;
  const links = items.flatMap((i) => linksFor(i.product_name).map(({ type }) => {
    const given = i.links.filter((l) => l.type === type && l.url.trim()).length;
    const kind = LINK_LABELS[type];
    if (!given) return `No ${kind} link yet for ${i.product_name}.`;
    if (given === i.quantity || !Number.isFinite(i.quantity)) return '';
    return given < i.quantity ? `${i.product_name}: ${i.quantity} pieces, but ${given} ${kind} ${given === 1 ? 'link' : 'links'}. Add the missing ones if each piece needs its own.` : `${i.product_name}: ${given} ${kind} links, but ${i.quantity} ${i.quantity === 1 ? 'piece' : 'pieces'}. Please check it.`;
  })).filter(Boolean);
  const lines = [
    ...(missing.length ? [`Still needed: ${missing.join(', ')}.`] : []),
    ...(differs ? [`The message says ${money(filled.total!, currency)} in total, but this order comes to ${money(major(total, currency), currency)}. Please check the prices.`] : []),
    ...new Set([...links, ...filled.notes]),
  ];
  return (
    <section role="status" className="rise mb-4 rounded-card border border-line bg-paper py-3.5 pr-2 pl-4 shadow-card sm:pl-5">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1 py-1">
          <p className="font-bold">Filled in from the message</p>
          <p className="text-soft">{items.length > 0 && <>{plural(items.reduce((n, i) => n + (Number.isFinite(i.quantity) ? i.quantity : 0), 0), 'product')}, total {money(major(total, currency), currency)}{filled.total !== null && !differs && ', same as in the message'}. </>}Check everything, then save the order.</p>
          {lines.length > 0 && <ul className="mt-2.5 space-y-1.5">{lines.map((l) => <li key={l} className="flex gap-2"><TriangleAlert className="mt-0.5 size-[18px] shrink-0 text-warn" aria-hidden /><span className="min-w-0 break-words">{l}</span></li>)}</ul>}
        </div>
        <IconButton label="Close" onClick={onClose}><X /></IconButton>
      </div>
    </section>
  );
};
