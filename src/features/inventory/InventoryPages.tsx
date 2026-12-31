import { Boxes, History, X } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { Button, buttonClass, Checkbox, Select } from '@/components/ui/controls';
import { DataTable, DateRange, Filters, LinkTabs, NothingFound, PageHeader, SearchBox, type Column } from '@/components/ui/data';
import { Badge } from '@/components/ui/feedback';
import { useGet } from '@/hooks/useApi';
import { useListParams } from '@/hooks/useListParams';
import { cn } from '@/lib/cn';
import { MOVEMENTS } from '@/lib/constants';
import { dateTime, isoDay, plural } from '@/lib/format';
import { useCan } from '@/stores/auth.store';
import type { Category, Movement, Page, StockRow } from '@/types';
import { StockDialog } from './StockDialog';
import { INVENTORY_TABS } from './tabs';

export const StockPage = () => {
  const { params, set } = useListParams();
  const can = useCan();
  const query = useGet<Page<StockRow>>('/inventory', { limit: 25, ...params });
  const categories = useGet<Category[]>('/categories', undefined, { enabled: can('products.view') }).data ?? [];
  const [editing, setEditing] = useState<StockRow | null>(null);
  const columns: Column<StockRow>[] = [
    { header: 'Product', sort: 'product', mobile: 'title', cell: (s) => <>{can('products.view') ? <Link to={`/products/${s.product_id}`} className="font-medium hover:underline">{s.product_name}</Link> : s.product_name}{s.variant_name && <span className="block text-sm font-normal text-muted">{s.variant_name}</span>}</> },
    { header: 'SKU', sort: 'sku', mobile: 'line', cell: (s) => <span className="num text-soft">{s.sku}</span> },
    { header: 'In stock', sort: 'stock', right: true, cell: (s) => <strong className={cn(s.stock <= 0 ? 'text-bad' : s.low && 'text-warn')}>{s.stock}</strong> },
    { header: 'Low-stock limit', right: true, cell: (s) => s.low_stock_threshold },
    { header: 'Status', mobile: 'side', cell: (s) => <Badge tone={s.stock <= 0 ? 'bad' : s.low ? 'warn' : 'good'}>{s.stock < 0 ? 'Oversold' : s.stock === 0 ? 'Out of stock' : s.low ? 'Low' : 'In stock'}</Badge> },
    { header: 'Update', mobile: 'foot', cell: (s) => <span className="inline-flex gap-2"><Link to={`/inventory/movements?variant=${s.variant_id}`} className={buttonClass('ghost', 'sm')}>History</Link>{can('inventory.adjust') && <Button variant="secondary" size="sm" onClick={() => setEditing(s)}>Update stock</Button>}</span> },
  ];
  return (
    <>
      <PageHeader title="Inventory" text={query.data && plural(query.data.total, params.low ? 'stock alert' : 'tracked item')} />
      <LinkTabs label="Inventory" tabs={INVENTORY_TABS} />
      <Filters>
        <SearchBox value={params.search} onChange={(search) => set({ search })} placeholder="Product, variant or SKU" />
        {categories.length > 0 && <Select aria-label="Category" value={params.category ?? ''} onChange={(e) => set({ category: e.target.value })}><option value="">All categories</option>{categories.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}</Select>}
        <Checkbox label="Low stock only" className="px-1" checked={params.low === 'true'} onChange={(e) => set({ low: e.target.checked ? 'true' : '' })} />
      </Filters>
      <DataTable query={query} columns={columns} rowKey={(s) => s.variant_id} sort={params.sort ?? 'product'} onSort={(sort) => set({ sort })} onPage={(p) => set({ page: String(p) })}
        empty={<NothingFound filtered={Boolean(params.search || params.category || params.low)} onClear={() => set({ search: '', category: '', low: '' })} icon={Boxes} title="No tracked stock yet" text="Products with stock tracking appear here." />} />
      {editing && <StockDialog variant={{ id: editing.variant_id, name: [editing.product_name, editing.variant_name].filter(Boolean).join(', '), stock: editing.stock }} onClose={() => setEditing(null)} />}
    </>
  );
};
export const MovementsPage = () => {
  const { params, set } = useListParams();
  const orders = useCan()('orders.view');
  const query = useGet<Page<Movement>>('/inventory/movements', { limit: 30, ...params });
  const columns: Column<Movement>[] = [
    { header: 'Product', mobile: 'title', cell: (m) => <><span className="font-medium">{m.product_name}</span><span className="block text-sm font-normal text-muted">{[m.variant_name, m.sku].filter(Boolean).join(' · ')}</span></> },
    { header: 'What happened', mobile: 'sub', cell: (m) => <>{MOVEMENTS[m.type] ?? m.type}{m.order_number && <> {orders && m.order ? <Link to={`/orders/${m.order}`} className="num underline">{m.order_number}</Link> : <span className="num">{m.order_number}</span>}</>}</> },
    { header: 'Change', right: true, mobile: 'side', cell: (m) => <strong className={m.quantity < 0 ? 'text-bad' : 'text-good'}>{m.quantity > 0 ? '+' : m.quantity < 0 ? '−' : ''}{Math.abs(m.quantity)}</strong> },
    { header: 'Before', right: true, cell: (m) => m.previous_stock }, { header: 'After', right: true, cell: (m) => m.new_stock },
    { header: 'Employee', mobile: 'line', cell: (m) => m.employee_name }, { header: 'Reason', skip: (m) => !m.reason, cell: (m) => <span className="text-soft">{m.reason || '–'}</span> },
    { header: 'When', mobile: 'line', cell: (m) => <span className="whitespace-nowrap text-muted">{dateTime(m.created_at)}</span> },
  ];
  const only = params.variant || params.product;
  return (
    <>
      <PageHeader title="Inventory" text="Every change to stock, newest first." />
      <LinkTabs label="Inventory" tabs={INVENTORY_TABS} />
      <Filters>
        <SearchBox value={params.search} onChange={(search) => set({ search })} placeholder="Product, SKU, order or reason" />
        <DateRange from={params.from} to={params.to} today={isoDay()} onChange={(r) => set({ from: r.from, to: r.to })} />
        <Select aria-label="Type" value={params.type ?? ''} onChange={(e) => set({ type: e.target.value })}><option value="">Every change</option>{Object.entries(MOVEMENTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
        {only && <Button variant="secondary" onClick={() => set({ variant: '', product: '' })}>{query.data?.items[0]?.product_name ?? 'One product'} only<X className="size-4" /></Button>}
      </Filters>
      <DataTable query={query} columns={columns} rowKey={(m) => m._id} onPage={(p) => set({ page: String(p) })}
        empty={<NothingFound filtered={Boolean(params.search || params.type || params.from || params.to || only)} onClear={() => set({ search: '', type: '', from: '', to: '', variant: '', product: '' })} icon={History} title="No stock changes yet" />} />
    </>
  );
};
