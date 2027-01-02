import { ChevronLeft, ChevronRight, PackageCheck, ShoppingBag } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { AddressText, CustomMark, DelayedMark, PaymentBadge, PickupMark, StatusBadge } from '@/components/shared';
import { Button, IconButton, Select } from '@/components/ui/controls';
import { DataTable, DateRange, Filters, LinkTabs, NothingFound, PageHeader, SearchBox, type Column } from '@/components/ui/data';
import { Card, Empty, ErrorState, Skeleton } from '@/components/ui/feedback';
import { QueueButton } from '@/features/shipping/labels';
import { useEmployees, useGet, useNotices, useOrderSources, useSalesPersons, useSettings } from '@/hooks/useApi';
import { useListParams } from '@/hooks/useListParams';
import { PAYMENT_STATUS, STATUS, STATUS_KEYS, statusOf } from '@/lib/constants';
import { date, isoDay, money, plural } from '@/lib/format';
import { useAuth, useCan } from '@/stores/auth.store';
import type { OrderStatus, OrderSummary, Page } from '@/types';
import { CUSTOM_FIELDS, CustomisationView } from './CustomisationView';
import { DeleteMark } from './DeleteOrder';
import { ItemLinks } from './links';
import { ItemPacking, missingItems, PartlyPackedMark } from './packing';
import { StatusDialog } from './StatusDialog';
import { StatusMenu } from './StatusMenu';
import { Unfinished } from './Unfinished';

export const orderColumns = (amounts: boolean): Column<OrderSummary>[] => [
  { header: 'Order', sort: 'order_number', mobile: 'title', cell: (o) => <span className="flex flex-wrap items-center gap-x-2 gap-y-1"><Link to={`/orders/${o._id}`} className="num font-bold whitespace-nowrap hover:underline">{o.order_number}</Link>{o.is_custom && <CustomMark />}{o.pickup && <PickupMark />}<DeleteMark order={o} /></span> },
  { header: 'Customer', sort: 'customer', mobile: 'sub', cell: (o) => <><span className="font-medium">{o.customer_snapshot.name}</span>{o.customer_snapshot.business_name && <span className="block text-sm text-soft">{o.customer_snapshot.business_name}</span>}<span className="num block text-sm text-muted">{o.customer_snapshot.whatsapp}</span></> },
  { header: 'Date', sort: 'order_date', mobile: 'line', cell: (o) => <span className="whitespace-nowrap">{date(o.order_date)}</span> },
  { header: 'Items', mobile: 'hide', cell: (o) => <span className="line-clamp-2 max-w-60 text-soft">{o.items.map((i) => `${i.quantity} × ${i.product_name}`).join(', ')}</span> },
  { header: 'Status', sort: 'status', mobile: 'line', cell: (o) => <span className="inline-flex flex-wrap items-center gap-1.5"><StatusMenu order={o} /><PartlyPackedMark order={o} /><DelayedMark short days={o.delayed_days} /></span> },
  ...(amounts ? [
    { header: 'Payment', mobile: 'line' as const, cell: (o: OrderSummary) => <PaymentBadge status={o.payment_status!} /> },
    { header: 'Total', sort: 'total', right: true, mobile: 'side' as const, cell: (o: OrderSummary) => <><strong className="font-bold">{money(o.total_amount, o.currency)}</strong>{o.balance! > 0 && !['cancelled', 'returned'].includes(o.status) && <span className="block text-sm text-muted">{money(o.balance, o.currency)} due</span>}</> },
  ] : []),
  { header: 'Assigned to', skip: (o) => !o.assigned_to_name, cell: (o) => o.assigned_to_name || <span className="text-muted">Nobody</span> },
];

/** For custom orders: what has to be made, instead of only the product names. */
const toMake: Column<OrderSummary> = {
  header: 'What to make', mobile: 'sub', cell: (o) => (
    <span className="block max-w-96 space-y-1.5">{o.items.map((i) => {
      const details = i.customisation.required ? CUSTOM_FIELDS.map((f) => i.customisation[f.key]).filter(Boolean).join(' · ') || 'No details entered yet' : '';
      return <span key={i._id} className="block"><span className="font-medium">{i.quantity} × {[i.product_name, i.variant_name].filter(Boolean).join(', ')}</span>{details && <span className="line-clamp-3 text-sm break-words text-muted">{details}</span>}</span>;
    })}</span>
  ),
};
const customColumns = (amounts: boolean) => orderColumns(amounts).map((c) => (c.header === 'Items' ? toMake : c));

/** Large touch-friendly cards with everything needed at the packing table. */
const PackingCards = ({ params, onPage }: { params: Record<string, string>; onPage: (p: number) => void }) => {
  const { data, error, refetch } = useGet<Page<OrderSummary>>('/orders', { sort: 'order_date', ...params, limit: 12 }, { refetchInterval: 60_000 });
  const [moving, setMoving] = useState<{ order: OrderSummary; to: OrderStatus } | null>(null);
  if (error && !data) return <ErrorState error={error} retry={refetch} />;
  if (!data) return <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-72 rounded-card" />)}</div>;
  if (!data.items.length) return <Card flush><Empty icon={PackageCheck} title="Nothing to pack" text="New orders appear here as soon as they are ready for packing." /></Card>;
  return (
    <>
      <div className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
        {data.items.map((o) => {
          const next = o.allowed_statuses.next.find((s) => s === 'packing' || s === 'packed');
          return (
            <article key={o._id} className="flex flex-col overflow-hidden rounded-card border border-line bg-paper shadow-card">
              <header className="flex items-center justify-between gap-2 px-5 pt-4 pb-1">
                <span className="flex items-center gap-2"><Link to={`/orders/${o._id}`} className="tap num text-xl display hover:underline">{o.order_number}</Link>{o.is_custom && <CustomMark />}{o.pickup && <PickupMark />}<DeleteMark order={o} /></span><StatusBadge status={o.status} pickup={o.pickup} />
              </header>
              {(o.delayed_days !== null || missingItems(o).length > 0) && <div className="mx-5 my-1 flex flex-wrap items-center gap-1.5"><PartlyPackedMark order={o} /><DelayedMark short days={o.delayed_days} /></div>}
              <ul className="divide-y divide-line px-5">
                {o.items.map((i) => (
                  <li key={i._id} className="flex gap-3 py-3">
                    <span className="num grid h-11 min-w-11 place-items-center rounded-control bg-ink px-2 text-xl font-bold text-oat">{i.quantity}</span>
                    <div className="min-w-0 flex-1"><p className="leading-snug font-bold">{i.product_name}</p><p className="text-sm text-muted">{[i.variant_name, i.sku].filter(Boolean).join(' · ')}</p>{i.customisation.required && <div className="mt-2"><CustomisationView value={i.customisation} /></div>}{i.files.length > 0 && <Link to={`/orders/${o._id}`} className="mt-1 inline-block text-sm font-medium underline">{plural(i.files.length, 'file')} attached</Link>}<ItemLinks item={i} className="mt-2.5 space-y-2" /><ItemPacking order={o} item={i} /></div>
                  </li>
                ))}
              </ul>
              <div className="bg-cream px-5 py-4 text-[15px]"><p className="font-medium">{o.customer_snapshot.name}</p>{o.pickup ? <p className="text-soft">Picks it up at the office</p> : <AddressText value={o.delivery_address} />}<p className="mt-2 text-sm text-muted">Ordered {date(o.order_date)}{o.assigned_to_name && `, assigned to ${o.assigned_to_name}`}</p></div>
              {next && <div className="mt-auto flex gap-2 bg-cream px-5 pb-5">{!o.pickup && <QueueButton order={o} className="h-12 md:h-12" />}<Button className="h-12 min-w-0 flex-1 md:h-12" variant={next === 'packed' && !missingItems(o).length ? 'primary' : 'secondary'} onClick={() => setMoving({ order: o, to: next })}>{statusOf(next, o.pickup).action}</Button></div>}
            </article>
          );
        })}
      </div>
      {data.pages > 1 && <div className="mt-4 flex items-center justify-center gap-2 text-sm text-muted"><IconButton label="Previous page" disabled={data.page <= 1} onClick={() => onPage(data.page - 1)}><ChevronLeft /></IconButton>Page {data.page} of {data.pages}<IconButton label="Next page" disabled={data.page >= data.pages} onClick={() => onPage(data.page + 1)}><ChevronRight /></IconButton></div>}
      {moving && <StatusDialog order={moving.order} to={moving.to} onClose={() => setMoving(null)} />}
    </>
  );
};

export const OrdersPage = () => {
  const { params, set } = useListParams();
  const can = useCan();
  const navigate = useNavigate();
  const settings = useSettings();
  const amounts = can('orders.view_amounts');
  const admin = useAuth((s) => s.user?.role === 'admin');
  const packing = params.queue === 'to_pack';
  const delayed = params.queue === 'delayed';
  const unfinished = params.queue === 'incomplete';
  const custom = params.queue === 'custom' || params.queue === 'to_customise';
  const sort = params.sort ?? (delayed ? 'order_date' : '-order_date');
  const query = useGet<Page<OrderSummary>>('/orders', { limit: 20, sort, ...params }, { enabled: !packing && !unfinished });
  const employees = useEmployees(can('orders.assign'));
  const persons = useSalesPersons(amounts && !packing) ?? [];
  const sources = useOrderSources(amounts && !packing) ?? [];
  const notices = useNotices();
  const tabs = [
    ['', 'All orders'], ...(can('orders.create') && amounts ? [['incomplete', 'Incomplete']] : []), ...(settings?.delayed_after_days ? [['delayed', 'Delayed']] : []), ...(can('orders.view_all') ? [['custom', 'Custom orders'], ['to_customise', 'To customise']] : []), ['to_pack', 'To pack'], ['waiting_stock', 'Out of stock'], ['to_ship', 'To ship'], ['to_pickup', 'To pick up'], ...(can('inventory.adjust') ? [['to_inspect', 'To inspect']] : []), ...(admin ? [['to_delete', 'To delete']] : []),
  ].map(([queue, label]) => ({ to: queue ? `/orders?queue=${queue}` : '/orders', label, active: (params.queue ?? '') === queue, count: notices.find((n) => n.key === (queue === 'to_inspect' ? 'inspect' : queue))?.count }));
  const { page: _page, sort: _sort, queue: _queue, ...active } = params;
  const clear = () => set(Object.fromEntries(Object.keys(active).map((k) => [k, ''])));
  return (
    <>
      <PageHeader title="Orders" text={unfinished ? 'Saved to finish later. They count as orders once they are finished.' : packing ? 'Oldest orders first.' : delayed ? `No status change for ${plural(settings?.delayed_after_days ?? 3, 'day')} or more. Oldest orders first.` : params.queue === 'custom' ? 'Everything made for one customer, from new to delivered.' : params.queue === 'to_customise' ? 'Custom orders that still have to be made.' : params.queue === 'waiting_stock' ? 'Partly packed orders that wait for a product.' : params.queue === 'to_delete' ? 'Staff asked to delete these. Open one to approve it or keep the order.' : params.queue === 'to_pickup' ? 'Ready at the office. The customer comes to get them.' : query.data && plural(query.data.total, 'order')}></PageHeader>
      <LinkTabs label="Work lists" tabs={tabs} />
      {unfinished ? <Unfinished /> : <>
      <Filters>
        <SearchBox value={params.search} onChange={(search) => set({ search })} placeholder="Order ID, customer, WhatsApp, tracking" />
        {(!packing || params.from || params.to) && <DateRange from={params.from} to={params.to} today={isoDay()} onChange={(r) => set({ from: r.from, to: r.to })} />}
        {!packing && <>
          <Select aria-label="Status" value={params.status ?? ''} onChange={(e) => set({ status: e.target.value })}><option value="">Any status</option>{STATUS_KEYS.map((s) => <option key={s} value={s}>{STATUS[s].label}</option>)}</Select>
          {amounts && <Select aria-label="Payment status" value={params.payment_status ?? ''} onChange={(e) => set({ payment_status: e.target.value })}><option value="">Any payment</option><option value="unpaid,partially_paid">With a balance</option>{Object.entries(PAYMENT_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</Select>}
          {amounts && (settings?.currencies.length ?? 0) > 1 && <Select aria-label="Currency" value={params.currency ?? ''} onChange={(e) => set({ currency: e.target.value })}><option value="">Any currency</option>{settings!.currencies.map((c) => <option key={c}>{c}</option>)}</Select>}
          {amounts && persons.length > 0 && <Select aria-label="Sales person" value={params.sales_person ?? ''} onChange={(e) => set({ sales_person: e.target.value })}><option value="">Any sales person</option><option value="none">No sales person</option>{persons.map((x) => <option key={x._id} value={x._id}>{x.name}</option>)}</Select>}
          {amounts && sources.length > 0 && <Select aria-label="Order source" value={params.source ?? ''} onChange={(e) => set({ source: e.target.value })}><option value="">Any source</option><option value="none">No source</option>{sources.map((x) => <option key={x._id} value={x._id}>{x.name}</option>)}</Select>}
        </>}
        {!custom && <Select aria-label="Order type" value={params.is_custom ?? ''} onChange={(e) => set({ is_custom: e.target.value })}><option value="">All types</option><option value="true">Custom</option><option value="false">Standard</option></Select>}
        {params.queue !== 'to_ship' && params.queue !== 'to_pickup' && <Select aria-label="Courier or pickup" value={params.pickup ?? ''} onChange={(e) => set({ pickup: e.target.value })}><option value="">Courier and pickup</option><option value="false">Courier only</option><option value="true">Office pickup only</option></Select>}
        <Select aria-label="Assigned to" value={params.assigned_to ?? ''} onChange={(e) => set({ assigned_to: e.target.value })}><option value="">Anyone</option><option value="me">Assigned to me</option><option value="none">Not assigned</option>{employees.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</Select>
      </Filters>
      {packing ? <PackingCards params={params} onPage={(p) => set({ page: String(p) })} /> : (
        <DataTable query={query} columns={custom ? customColumns(amounts) : orderColumns(amounts)} rowKey={(o) => o._id} onRow={(o) => navigate(`/orders/${o._id}`)} sort={sort} onSort={(sort) => set({ sort })} onPage={(p) => set({ page: String(p) })}
          empty={<NothingFound filtered={Object.keys(active).length > 0} onClear={clear} icon={ShoppingBag} title={delayed ? 'No delayed orders' : params.queue ? 'This list is empty' : 'No orders yet'} text={delayed ? 'Every open order is moving along.' : params.queue === 'waiting_stock' ? 'No order is waiting for a product.' : params.queue === 'custom' ? 'Orders with a custom product or customisation appear here.' : params.queue === 'to_delete' ? 'Nobody is asking to delete an order.' : params.queue === 'to_pickup' ? 'Orders appear here when they are packed and the customer picks them up.' : params.queue ? 'Orders appear here when they reach this step.' : 'Create the first order to get started.'} />} />
      )}
      </>}
    </>
  );
};
