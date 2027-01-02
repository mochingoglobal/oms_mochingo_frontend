import { zodResolver } from '@hookform/resolvers/zod';
import { Check, ChevronDown, Clock, Store, Truck } from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { FormProvider, useForm, useFormContext, useWatch } from 'react-hook-form';
import { Link, useBlocker, useNavigate, useParams, useSearchParams } from 'react-router';
import { Button, buttonClass, Checkbox, Field, Input, Segmented, Select, Textarea } from '@/components/ui/controls';
import { PageHeader } from '@/components/ui/data';
import { Card, Confirm, ErrorState, Notice, Skeleton } from '@/components/ui/feedback';
import { emptyAddress } from '@/features/customers/CustomerForm';
import { useEmployees, useGet, useSave, useSettings } from '@/hooks/useApi';
import { apiError, get, send } from '@/lib/api';
import { cn } from '@/lib/cn';
import { METHODS } from '@/lib/constants';
import { refuse, showFirstProblem } from '@/lib/form';
import { date, dateTime, isoDay, major, minor, money } from '@/lib/format';
import { useAuth, useCan } from '@/stores/auth.store';
import type { Customer, Order, OrderDraft, PaymentMethod, SameOrder, Settings } from '@/types';
import { draftBody, draftValues, type DraftStart } from './draft';
import { linksOf } from './links';
import { CustomerPart } from './CustomerPart';
import { emptyPerson, lacksAddress, newCustomerOf, newOrderSchema, type NewOrderValues } from './new-order';
import { QuickAddDialog, QuickAddResult, useQuickAdd } from './QuickAdd';
import { SalePart } from './SalePart';
import { SameOrderDialog, SameOrderNotice, useSameOrders } from './SameOrder';
import { editItemsSchema, ItemsEditor, PricingPanel, rememberSold, toApiItems, totals, type ItemsValues } from './order-form';

const CHECK_RED = 'Check the fields marked in red.';
/** Asks before unsaved work is thrown away. */
const LeaveGuard = ({ active }: { active: boolean }) => {
  const blocker = useBlocker(({ currentLocation, nextLocation }) => active && currentLocation.pathname !== nextLocation.pathname);
  useEffect(() => {
    if (!active) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [active]);
  return blocker.state === 'blocked' ? <Confirm title="Leave without saving?" text="What you entered on this page will be lost." confirm="Leave" danger onConfirm={() => blocker.proceed()} onClose={() => blocker.reset()} /> : null;
};

/** A numbered part of the form. The number turns into a tick once the part is filled in. */
const Step = ({ n, title, done, className, children }: { n: number; title: string; done?: boolean; className?: string; children: ReactNode }) => (
  <section aria-labelledby={`step-${n}`} className={cn('rounded-card border border-line bg-paper p-4 shadow-card sm:p-5', className)}>
    <header className="mb-3.5 flex items-center gap-2.5">
      <span className={cn('num grid size-7 shrink-0 place-items-center rounded-full text-sm font-bold transition-colors', done ? 'bg-ink text-oat' : 'bg-oat')}>{done ? <><Check className="size-4" strokeWidth={3} aria-hidden /><span className="sr-only">Done: </span></> : n}</span>
      <h2 id={`step-${n}`} className="text-[17px] leading-tight font-bold tracking-tight">{title}</h2>
    </header>
    {children}
  </section>
);

/** Enter goes to the next box, as in a spreadsheet; Ctrl + Enter saves. Nobody has to reach for the mouse. */
const onFormKey = (e: KeyboardEvent<HTMLFormElement>) => {
  if (e.key !== 'Enter' || e.defaultPrevented) return;
  if (e.ctrlKey || e.metaKey) { e.preventDefault(); return e.currentTarget.requestSubmit(); }
  const from = e.target as HTMLElement;
  if (!(from instanceof HTMLInputElement) || from.type === 'checkbox' || from.type === 'radio' || from.type === 'file') return;
  e.preventDefault();
  const boxes = [...e.currentTarget.querySelectorAll<HTMLElement>('input:not([type=checkbox], [type=radio], [type=file]), select, textarea')];
  // In a new customer, boxes that are already filled in (number, country, state from the PIN) are passed over.
  boxes.slice(boxes.indexOf(from) + 1).find((x) => x.offsetParent && !(x as HTMLInputElement).disabled && !(x.closest('[data-skip-filled]') && (x as HTMLInputElement).value))?.focus();
};

/** Always in reach on phones and small screens: the total and the save button. */
const SaveBar = ({ total, error, children }: { total: string; error: string; children: ReactNode }) => (
  <div className="sticky bottom-0 z-10 max-xl:order-3 -mx-4 border-t border-line bg-paper px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-pop sm:-mx-6 sm:px-6 md:bottom-2 md:mx-0 md:rounded-card md:border md:px-5 xl:hidden">
    {error && <p role="alert" className="mb-2 text-sm font-medium text-bad">{error}</p>}
    <div className="flex items-center gap-3"><p className="min-w-0 flex-1"><span className="block text-sm text-muted">Total</span><span className="num display block text-[22px]">{total}</span></p>{children}</div>
  </div>
);
const useTotal = () => {
  const [items, final_product_amount, shipping_charged, currency] = useWatch<ItemsValues, ['items', 'final_product_amount', 'shipping_charged', 'currency']>({ name: ['items', 'final_product_amount', 'shipping_charged', 'currency'] });
  const { total } = totals({ items, final_product_amount, shipping_charged, currency });
  return { total, text: money(major(total, currency), currency), currency };
};

const PaymentPart = () => {
  const { register, setValue, formState: { errors } } = useFormContext<NewOrderValues>();
  const [paid, method, amount] = useWatch<NewOrderValues, ['paid', 'paid_method', 'paid_amount']>({ name: ['paid', 'paid_method', 'paid_amount'] });
  const { total, text, currency } = useTotal();
  const left = total - minor(amount ?? 0, currency);
  return (
    <>
      <Segmented label="Payment" value={paid} onChange={(v) => setValue('paid', v, { shouldDirty: true })} options={[{ value: 'full', label: 'Paid in full' }, { value: 'part', label: 'Part paid' }, { value: 'none', label: 'Not paid' }]} />
      {paid !== 'none' && (
        <div className="rise mt-4 grid gap-3 sm:grid-cols-2">
          {paid === 'part'
            ? <Field label={`Amount received (${currency})`} error={errors.paid_amount?.message} hint={(amount ?? 0) > 0 ? `${money(major(Math.abs(left), currency), currency)} ${left < 0 ? 'too much' : 'still to pay'}` : undefined}>{(a) => <Input type="number" inputMode="decimal" step="any" min={0} autoFocus className="num" {...a} {...register('paid_amount', { setValueAs: (v) => (v === '' || v === null || Number.isNaN(v) ? null : Number(v)) })} />}</Field>
            : <p className="self-center text-soft">Received <strong className="num">{text}</strong></p>}
          <Field label="Reference" optional error={errors.paid_reference?.message}>{(a) => <Input autoComplete="off" {...a} {...register('paid_reference')} />}</Field>
          <Segmented label="Paid by" className="sm:col-span-2" value={method} onChange={(v) => setValue('paid_method', v, { shouldDirty: true })} options={(Object.entries(METHODS) as [PaymentMethod, string][]).map(([value, label]) => ({ value, label: value === 'bank_transfer' ? 'Bank' : label }))} />
        </div>
      )}
    </>
  );
};

/** What rarely differs from the usual. The summary line shows the current choice, so it only has to be opened to change something. */
const MoreOptions = ({ settings, customised, className }: { settings: Settings; customised: boolean; className?: string }) => {
  const { register, setValue, formState: { errors } } = useFormContext<NewOrderValues>();
  const [day, currency, assigned, custom, notes, items] = useWatch<NewOrderValues, ['order_date', 'currency', 'assigned_to', 'is_custom', 'internal_notes', 'items']>({ name: ['order_date', 'currency', 'assigned_to', 'is_custom', 'internal_notes', 'items'] });
  const can = useCan();
  const me = useAuth((s) => s.user!);
  const employees = useEmployees(can('orders.assign'));
  const [open, setOpen] = useState(false);
  const shown = open || Boolean(errors.order_date || errors.currency || errors.assigned_to || errors.internal_notes);
  const now = [day === isoDay() ? 'Today' : day ? date(day) : 'No date', currency, assigned === me.id ? 'Assigned to you' : employees.find((u) => u.id === assigned)?.name ?? 'Not assigned', custom && !customised && 'Custom order', notes.trim() && 'Has a note'].filter(Boolean).join(' · ');
  return (
    <section className={cn('rounded-card border border-line bg-paper shadow-card', className)}>
      <button type="button" aria-expanded={shown} onClick={() => setOpen(!shown)} className="flex w-full items-center gap-3 rounded-card px-4 py-3.5 text-left sm:px-5">
        <span className="min-w-0 flex-1"><span className="block font-bold">Date, notes and more</span><span className="block truncate text-sm text-muted">{now}</span></span><ChevronDown className={cn('size-5 shrink-0 text-muted transition-transform', shown && 'rotate-180')} aria-hidden />
      </button>
      {shown && (
        <div className="px-4 pb-4 sm:px-5 sm:pb-5">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Field label="Order date" error={errors.order_date?.message}>{(a) => <Input type="date" max={isoDay()} {...a} {...register('order_date')} />}</Field>
            <Field label="Currency" error={errors.currency?.message} hint={items.length ? 'Check every price after changing this.' : undefined}>{(a) => <Select {...a} {...register('currency')}>{settings.currencies.map((c) => <option key={c}>{c}</option>)}</Select>}</Field>
            {can('orders.assign') && <Field label="Assign to" error={errors.assigned_to?.message} className="max-sm:col-span-full">{(a) => <Select {...a} {...register('assigned_to')}><option value="">Nobody yet</option>{!employees.some((u) => u.id === me.id) && <option value={me.id}>{me.name} (you)</option>}{employees.map((u) => <option key={u.id} value={u.id}>{u.name}{u.id === me.id && ' (you)'}</option>)}</Select>}</Field>}
          </div>
          <Checkbox className="my-2" label="Custom order" checked={custom || customised} disabled={customised} onChange={(e) => setValue('is_custom', e.target.checked, { shouldDirty: true })} hint={custom || customised ? 'Goes to Customising first, then Packing.' : 'Standard orders go straight to Packing.'} />
          <Field label="Internal notes" optional error={errors.internal_notes?.message}>{(a) => <Textarea rows={2} placeholder="Only employees see this" {...a} {...register('internal_notes')} />}</Field>
        </div>
      )}
    </section>
  );
};

export const NewOrderPage = () => {
  const settings = useSettings();
  // Another round is a completely fresh form, so nothing of the last customer can slip into the next order.
  const [round, setRound] = useState<{ n: number; last: Order | null }>({ n: 0, last: null });
  // An order that was saved for later. Read once: it is gone from the server as soon as it is finished.
  const [search, setSearch] = useSearchParams();
  const draft = search.get('draft');
  const [start, setStart] = useState<DraftStart | null>(null);
  const [error, setError] = useState<{ draft: string; error: unknown } | null>(null);
  useEffect(() => {
    if (!draft) return;
    let current = true;
    get<OrderDraft>(`/order-drafts/${draft}`)
      .then(async (d) => ({ draft: d, customer: d.customer ? await get<Customer>(`/customers/${d.customer}`) : null }))
      .then((s) => { if (current) setStart(s); }, (e) => { if (current) setError({ draft, error: e }); });
    return () => { current = false; };
  }, [draft]);
  if (draft && error?.draft === draft) return <><PageHeader back={{ to: '/orders?queue=incomplete', label: 'Incomplete orders' }} title="New order" /><Card flush><ErrorState error={error.error} /></Card></>;
  if (!settings || (draft && start?.draft._id !== draft)) return <Skeleton className="h-96" />;
  return <NewOrder key={`${draft ?? ''}-${round.n}`} settings={settings} start={draft ? start : null} first={round.n === 0} last={round.last} onNext={(last) => { window.scrollTo(0, 0); setSearch({}, { replace: true }); setRound((r) => ({ n: r.n + 1, last })); }} />;
};
const NewOrder = ({ settings, start, first, last, onNext }: { settings: Settings; start: DraftStart | null; first: boolean; last: Order | null; onNext: (saved: Order) => void }) => {
  const navigate = useNavigate();
  const can = useCan();
  const [search] = useSearchParams();
  const me = useAuth((s) => s.user!.id);
  const [customer, setCustomer] = useState<Customer | null>(start?.customer ?? null);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState<Order | null>(null);
  // The same id is sent if the button is pressed again, so one form can never become two orders.
  const requestId = useRef(crypto.randomUUID());
  const another = useRef(false);
  const draft = start?.draft._id;
  const [same, setSame] = useState<SameOrder[] | null>(null);
  const allowSame = useRef(false);
  const [kept, setKept] = useState(false);
  const form = useForm<NewOrderValues>({
    resolver: zodResolver(newOrderSchema(settings.allow_overpayment)),
    defaultValues: {
      who: 'none' as const, person: emptyPerson, pickup: false, currency: settings.default_currency, is_custom: false, order_date: isoDay(), other_address: false, delivery_address: emptyAddress,
      items: [], final_product_amount: null, shipping_charged: 0, paid: can('payments.create') ? 'full' : 'none', paid_amount: null, paid_method: 'upi', paid_reference: '', internal_notes: '', assigned_to: me, sales_person: '', source: '',
      ...(start ? { ...draftValues(start.draft), ...(can('orders.assign') ? {} : { assigned_to: me }), ...(can('payments.create') ? {} : { paid: 'none' as const }) } : {}),
    },
  });
  const { setValue, control, formState: { isDirty, errors } } = form;
  const told = error === CHECK_RED && !Object.keys(errors).length ? '' : error;
  const [sendTo, items, who, person, seller, source, pickup] = useWatch({ control, name: ['delivery_address', 'items', 'who', 'person', 'sales_person', 'source', 'pickup'] });
  const customised = items.some((i) => i.customisation.required);
  const pickCustomer = (c: Customer | null) => {
    setCustomer(c);
    form.clearErrors('who');
    setValue('who', c ? 'saved' : 'none', { shouldDirty: true, shouldValidate: Boolean(c) && form.formState.isSubmitted });
    setValue('other_address', lacksAddress(c));
    const to = c && (c.shipping_address ?? c);
    if (to) setValue('delivery_address', { country: to.country, state: to.state, city: to.city, address: to.address, postal_code: to.postal_code });
  };
  const quick = useQuickAdd(form, pickCustomer);
  const preset = first ? search.get('customer') : null;
  const pickRef = useRef(pickCustomer);
  useEffect(() => { if (preset) get<Customer>(`/customers/${preset}`).then((c) => pickRef.current(c), () => undefined); }, [preset]);

  const save = useSave(async (v: NewOrderValues) => {
    let buyer = customer?._id;
    if (v.who === 'new') {
      const created = await send<Customer>('post', '/customers', newCustomerOf(v));
      // Kept, so that trying again after a problem with the order does not add the customer twice.
      pickCustomer(created);
      buyer = created._id;
    }
    const { total } = totals(v);
    const amount = v.paid === 'full' ? major(total, v.currency) : v.paid === 'part' ? v.paid_amount! : 0;
    return send<Order>('post', '/orders', {
      request_id: requestId.current, customer: buyer, currency: v.currency, is_custom: v.is_custom || v.items.some((i) => i.customisation.required), order_date: v.order_date, items: toApiItems(v.items),
      final_product_amount: v.final_product_amount, shipping_charged: v.shipping_charged, internal_notes: v.internal_notes,
      payments: amount > 0 ? [{ amount, method: v.paid_method, paid_at: isoDay(), reference: v.paid_reference }] : [],
      pickup: v.pickup, ...(v.who === 'saved' && !v.pickup && v.other_address ? { delivery_address: v.delivery_address } : {}), assigned_to: v.assigned_to || null, sales_person: v.sales_person, source: v.source,
      ...(draft ? { draft } : {}), allow_same: allowSame.current,
    });
  }, { inlineError: true, success: 'Order created', onDone: (o) => { rememberSold(o.items.map((i) => i.variant)); setSaved(o); } });
  useEffect(() => {
    if (!saved) return;
    if (another.current) onNext(saved); else navigate(`/orders/${saved._id}`, { replace: true });
  }, [saved, navigate, onNext]);

  const sending = useRef(false);
  const submit = (next: boolean) => form.handleSubmit((v) => {
    if (sending.current) return;
    sending.current = true;
    another.current = next;
    setError('');
    save.mutate(v, {
      onError: (e) => {
        sending.current = false;
        const { message, data, code } = apiError(e);
        if (code === 'SAME_ORDER') return setSame(data!.same as SameOrder[]);
        allowSame.current = false;
        const id = data?.customer_id as string | undefined;
        if (!id) {
          // Still "new": saving the customer failed. Otherwise the customer is saved and the order was refused.
          const adding = form.getValues('who') === 'new';
          const rest = refuse(form, e, (f) => {
            if (adding) return `person.${f}`;
            if (f === 'amount' || /^payments\./.test(f)) return form.getValues('paid') === 'part' ? 'paid_amount' : undefined;
            if (f === 'postal_code' || f.startsWith('delivery_address.')) return form.getValues('other_address') && !form.getValues('pickup') ? `delivery_address.${f.replace('delivery_address.', '')}` : undefined;
            return f === 'customer' ? 'who' : f;
          });
          return setError(rest || CHECK_RED);
        }
        // The number belongs to somebody already: use that customer, and let the employee look before saving.
        setError(`${message}. That customer is now selected. Check the address, then save again.`);
        get<Customer>(`/customers/${id}`).then(pickCustomer, () => undefined);
      },
    });
  }, () => { setError(CHECK_RED); showFirstProblem(); })();
  // Nothing is checked, only who it is for: that is how it is found again.
  const keep = useSave(() => send<OrderDraft>(draft ? 'put' : 'post', draft ? `/order-drafts/${draft}` : '/order-drafts', { ...(draft ? {} : { request_id: requestId.current }), ...draftBody(form.getValues(), customer) }), { inlineError: true, success: 'Saved for later', onDone: () => setKept(true) });
  useEffect(() => { if (kept) navigate('/orders?queue=incomplete', { replace: true }); }, [kept, navigate]);
  const later = () => {
    setError('');
    form.clearErrors();
    const { name, whatsapp, customer: known } = draftBody(form.getValues(), customer);
    if (!name && !whatsapp && !known) {
      form.setError(form.getValues('who') === 'new' ? 'person.whatsapp' : 'who', { message: 'Enter the WhatsApp number or the name first' });
      return showFirstProblem();
    }
    keep.mutate(undefined, { onError: (e) => setError(apiError(e).message) });
  };
  const busy = save.isPending || keep.isPending || kept;
  const laterButton = (className: string) => <Button variant="secondary" className={className} busy={keep.isPending} disabled={busy} onClick={later}><Clock className="size-4" />Save for later</Button>;
  const buttons = (small: boolean) => (
    <>
      <Button variant="secondary" className={small ? 'px-3' : 'h-11 w-full md:h-11'} busy={save.isPending && another.current} disabled={busy} onClick={() => void submit(true)}>{small ? 'Save + next' : 'Save and add another'}</Button>
      <Button type="submit" className={small ? '' : 'h-12 w-full md:h-12'} busy={save.isPending && !another.current} disabled={busy}>{small ? 'Save' : 'Save order'}</Button>
    </>
  );

  return (
    <FormProvider {...form}>
      <LeaveGuard active={isDirty && !saved && !kept} />
      <PageHeader back={draft ? { to: '/orders?queue=incomplete', label: 'Incomplete orders' } : { to: '/orders', label: 'Orders' }} title={draft ? 'Finish order' : 'New order'} text={start && `Saved by ${start.draft.created_by_name}, ${dateTime(start.draft.created_at)}`}>{laterButton('xl:hidden')}</PageHeader>
      {same && <SameOrderDialog same={same} busy={save.isPending} onClose={() => setSame(null)} onSave={() => { setSame(null); allowSame.current = true; void submit(another.current); }} />}
      {quick.open && <QuickAddDialog quick={quick} />}
      {quick.filled && <QuickAddResult filled={quick.filled} onClose={quick.close} />}
      {last && <div className="rise mb-4"><Notice tone="good"><strong>{last.order_number}</strong> saved for {last.customer_snapshot.name}. <Link to={`/orders/${last._id}`} className="font-medium underline">Open it</Link></Notice></div>}
      <form onSubmit={(e) => { e.preventDefault(); void submit(false); }} onKeyDown={onFormKey} noValidate className="grid items-start gap-4 xl:grid-cols-[1fr_22rem] xl:gap-5 [&>*]:min-w-0">
        {/* One column: the total, with shipping, comes before the payment. Two columns: it stays beside the form. */}
        <div className="max-xl:contents xl:flex xl:flex-col xl:gap-4 [&>*]:min-w-0">
          <Step n={1} title="Customer" done={(who === 'saved' && (pickup || !lacksAddress(customer) || Boolean(sendTo.address && sendTo.city && sendTo.state))) || (who === 'new' && Boolean(person.name && person.whatsapp && (pickup || (person.address && person.city && person.state))))}><HandoverPart /><SamePart kind="draft" customer={customer} draft={draft} /><CustomerPart customer={customer} onChange={pickCustomer} onQuickAdd={() => quick.setOpen(true)} onMessage={(m) => void quick.read(m)} /></Step>
          <Step n={2} title="Products" done={items.length > 0 && items.every((i) => i.quantity > 0 && i.unit_price >= 0)}><SamePart kind="order" customer={customer} draft={draft} /><ItemsEditor /></Step>
          <Step n={3} title="Sales person and source" className="max-xl:order-2" done={Boolean(seller && source)}><SalePart /></Step>
          {can('payments.create') && <Step n={4} title="Payment" className="max-xl:order-2"><PaymentPart /></Step>}
          <MoreOptions className="max-xl:order-2" settings={settings} customised={customised} />
        </div>
        <div className="flex flex-col gap-4 max-xl:order-1 xl:sticky xl:top-24">
          <Card title="Total"><PricingPanel /></Card>
          <div className="space-y-2.5 max-xl:hidden">{told && <Notice>{told}</Notice>}<div className="flex flex-col-reverse gap-2.5">{buttons(false)}</div>{laterButton('h-11 w-full md:h-11')}<p className="text-center text-sm text-muted">Enter goes to the next box. Ctrl + Enter saves.</p></div>
        </div>
        {laterButton('max-xl:order-2 xl:hidden')}
        <TotalBar error={told}>{buttons(true)}</TotalBar>
      </form>
    </FormProvider>
  );
};
/** Comes first, because it decides whether an address is needed at all. */
const HandoverPart = () => {
  const { setValue, trigger, formState: { isSubmitted } } = useFormContext<NewOrderValues>();
  const pickup = useWatch<NewOrderValues, 'pickup'>({ name: 'pickup' });
  const change = (on: boolean) => {
    setValue('pickup', on, { shouldDirty: true });
    if (on) setValue('shipping_charged', 0, { shouldDirty: true });
    if (isSubmitted) void trigger();
  };
  return <Segmented label="How the customer gets the order" className="mb-4" value={pickup ? 'pickup' : 'courier'} onChange={(v) => change(v === 'pickup')} options={[
    { value: 'courier', label: <><Truck className="mr-2 size-4 shrink-0" aria-hidden />Send by courier</> }, { value: 'pickup', label: <><Store className="mr-2 size-4 shrink-0" aria-hidden />Office pickup</> }]} />;
};
const SamePart = ({ kind, customer, draft }: { kind: SameOrder['kind']; customer: Customer | null; draft?: string }) => <SameOrderNotice kind={kind} same={useSameOrders(customer, draft)} />;
const TotalBar = ({ error, children }: { error: string; children: ReactNode }) => <SaveBar total={useTotal().text} error={error}>{children}</SaveBar>;

export const EditOrderPage = () => {
  const { id } = useParams();
  const { data: order, error, refetch, isFetching, isStale } = useGet<Order>(`/orders/${id}`);
  if (error) return <ErrorState error={error} retry={refetch} />;
  if (!order || (isFetching && isStale)) return <Skeleton className="h-96" />;
  if (!order.editable.items) return <Notice tone="warn">Products can only be changed before the order is packed. <Link className="font-medium underline" to={`/orders/${id}`}>Back to {order.order_number}</Link></Notice>;
  return <EditOrder order={order} />;
};
const EditOrder = ({ order }: { order: Order }) => {
  const navigate = useNavigate();
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const form = useForm<ItemsValues>({
    resolver: zodResolver(editItemsSchema),
    defaultValues: {
      currency: order.currency, final_product_amount: order.discount ? order.final_product_amount! : null, shipping_charged: order.shipping_charged!,
      items: order.items.map((i) => ({ line_id: i._id, variant: i.variant, product_name: i.product_name, variant_name: i.variant_name, sku: i.sku, list_price: null, stock: null, made_to_order: i.made_to_order ?? false, quantity: i.quantity, unit_price: i.unit_price!, customisation: { ...i.customisation, qr_url: '', instagram_url: '', google_review_url: '' }, links: linksOf(i), files: order.files.filter((f) => i.files.includes(f.id)) })),
    },
  });
  const save = useSave((v: ItemsValues) => send<Order>('patch', `/orders/${order._id}`, { items: toApiItems(v.items), final_product_amount: v.final_product_amount, shipping_charged: v.shipping_charged }), { inlineError: true, success: 'Order updated', onDone: () => setSaved(true) });
  const told = error === CHECK_RED && !Object.keys(form.formState.errors).length ? '' : error;
  useEffect(() => { if (saved) navigate(`/orders/${order._id}`, { replace: true }); }, [saved, navigate, order._id]);
  return (
    <FormProvider {...form}>
      <LeaveGuard active={form.formState.isDirty && !saved} />
      <PageHeader back={{ to: `/orders/${order._id}`, label: order.order_number }} title={`Edit ${order.order_number}`} text={order.customer_snapshot.name} />
      <form noValidate onKeyDown={onFormKey} className="grid items-start gap-4 xl:grid-cols-[1fr_22rem] xl:gap-5 [&>*]:min-w-0" onSubmit={form.handleSubmit((v) => { setError(''); save.mutate(v, { onError: (e) => setError(refuse(form, e) || CHECK_RED) }); }, () => { setError(CHECK_RED); showFirstProblem(); })}>
        <Card title="Products"><ItemsEditor /></Card>
        <div className="space-y-4 xl:sticky xl:top-24">
          <Card title="Total"><PricingPanel />{order.amount_paid! > 0 && <p className="mt-3 text-sm text-muted">{money(order.amount_paid, order.currency)} is already paid. The balance is recalculated when you save.</p>}</Card>
          {told && <div className="max-xl:hidden"><Notice>{told}</Notice></div>}
          <div className="flex gap-2 max-xl:hidden"><Link to={`/orders/${order._id}`} className={buttonClass('secondary')}>Cancel</Link><Button type="submit" className="flex-1" busy={save.isPending}>Save changes</Button></div>
        </div>
        <TotalBar error={told}><Button type="submit" busy={save.isPending}>Save changes</Button></TotalBar>
      </form>
    </FormProvider>
  );
};
