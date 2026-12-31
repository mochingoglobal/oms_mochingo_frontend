import { History, Layers, Pencil, Plus, X } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { Button, buttonClass, Checkbox, IconButton, Select } from '@/components/ui/controls';
import { DataTable, DateRange, Filters, LinkTabs, NothingFound, PageHeader, SearchBox, type Column } from '@/components/ui/data';
import { Badge } from '@/components/ui/feedback';
import { useGet } from '@/hooks/useApi';
import { useListParams } from '@/hooks/useListParams';
import { cn } from '@/lib/cn';
import { MATERIAL_MOVEMENTS } from '@/lib/constants';
import { dateTime, isoDay, money, plural } from '@/lib/format';
import { useCan } from '@/stores/auth.store';
import type { Material, MaterialMovement, Page } from '@/types';
import { MaterialForm, MaterialStockDialog } from './MaterialDialogs';
import { INVENTORY_TABS } from './tabs';

export const MaterialsPage = () => {
  const { params, set } = useListParams();
  const adjust = useCan()('inventory.adjust');
  const query = useGet<Page<Material>>('/inventory/materials', { limit: 25, ...params });
  const [open, setOpen] = useState<{ kind: 'form' | 'stock'; material?: Material } | null>(null);
  const off = params.inactive === 'true';
  const columns: Column<Material>[] = [
    { header: 'Raw material', sort: 'name', mobile: 'title', cell: (m) => <span className="font-medium break-words">{m.name}</span> },
    { header: 'In stock', sort: 'stock', right: true, cell: (m) => <><strong className={cn(m.stock <= 0 ? 'text-bad' : m.low && 'text-warn')}>{m.stock}</strong> <span className="font-sans text-muted">{m.unit}</span></> },
    { header: 'Low-stock limit', right: true, cell: (m) => m.low_stock_threshold },
    { header: 'Status', mobile: 'side', cell: (m) => (!m.is_active ? <Badge>Inactive</Badge> : <Badge tone={m.stock <= 0 ? 'bad' : m.low ? 'warn' : 'good'}>{m.stock <= 0 ? 'Out of stock' : m.low ? 'Low' : 'In stock'}</Badge>) },
    { header: 'Update', mobile: 'foot', cell: (m) => (
      <span className="inline-flex items-center gap-2">
        <Link to={`/inventory/materials/history?material=${m._id}`} className={buttonClass('ghost', 'sm')}>History</Link>
        {adjust && <IconButton label={`Edit ${m.name}`} onClick={() => setOpen({ kind: 'form', material: m })}><Pencil /></IconButton>}
        {adjust && m.is_active && <Button variant="secondary" size="sm" onClick={() => setOpen({ kind: 'stock', material: m })}>Update stock</Button>}
      </span>
    ) },
  ];
  const add = adjust && <Button onClick={() => setOpen({ kind: 'form' })}><Plus className="size-4" />Add raw material</Button>;
  return (
    <>
      <PageHeader title="Inventory" text={query.data && plural(query.data.total, 'raw material')}>{add}</PageHeader>
      <LinkTabs label="Inventory" tabs={INVENTORY_TABS} />
      <Filters>
        <SearchBox value={params.search} onChange={(search) => set({ search })} placeholder="Raw material" />
        <Checkbox label="Low stock only" className="px-1" checked={params.low === 'true'} onChange={(e) => set({ low: e.target.checked ? 'true' : '', inactive: '' })} />
        <Checkbox label="Switched off" className="px-1" checked={off} onChange={(e) => set({ inactive: e.target.checked ? 'true' : '', low: '' })} />
      </Filters>
      <DataTable query={query} columns={columns} rowKey={(m) => m._id} sort={params.sort ?? 'name'} onSort={(sort) => set({ sort })} onPage={(p) => set({ page: String(p) })}
        empty={<NothingFound filtered={Boolean(params.search || params.low || off)} onClear={() => set({ search: '', low: '', inactive: '' })} icon={Layers} title="No raw materials yet" text="Add what you buy to make your products, like NFC tags or acrylic sheets." action={add || undefined} />} />
      {open?.kind === 'form' && <MaterialForm material={open.material} onClose={() => setOpen(null)} />}
      {open?.kind === 'stock' && <MaterialStockDialog material={open.material!} onClose={() => setOpen(null)} />}
    </>
  );
};

export const MaterialHistoryPage = () => {
  const { params, set } = useListParams();
  const can = useCan();
  const query = useGet<Page<MaterialMovement>>('/inventory/materials/movements', { limit: 30, ...params });
  const columns: Column<MaterialMovement>[] = [
    { header: 'Raw material', mobile: 'title', cell: (m) => <span className="font-medium break-words">{m.material_name}</span> },
    { header: 'What happened', mobile: 'sub', cell: (m) => (m.order_number ? <>{MATERIAL_MOVEMENTS[m.type] ?? m.type}, {m.order && can('orders.view') ? <Link to={`/orders/${m.order}`} className="num underline">{m.order_number}</Link> : <span className="num">{m.order_number}</span>}<span className="block text-sm text-muted">{m.product_quantity} × {m.product_name}</span></> : m.product_name ? <>Used for {m.product_quantity} × {can('products.view') && m.product ? <Link to={`/products/${m.product}`} className="underline">{m.product_name}</Link> : m.product_name}</> : MATERIAL_MOVEMENTS[m.type] ?? m.type) },
    { header: 'Change', right: true, mobile: 'side', cell: (m) => <strong className={m.quantity < 0 ? 'text-bad' : 'text-good'}>{m.quantity > 0 ? '+' : m.quantity < 0 ? '−' : ''}{Math.abs(m.quantity)}</strong> },
    { header: 'Before', right: true, cell: (m) => m.previous_stock }, { header: 'After', right: true, cell: (m) => m.new_stock },
    { header: 'Vendor', skip: (m) => !m.supplier, cell: (m) => <span className="break-words">{m.supplier || '–'}</span> },
    ...(can('inventory.adjust') ? [{ header: 'Price', right: true, skip: (m) => m.cost == null, cell: (m) => <>{money(m.cost, m.currency)}{m.cost != null && m.quantity > 0 && <span className="block text-xs text-muted">{money(m.cost / m.quantity, m.currency)} each</span>}</> } satisfies Column<MaterialMovement>] : []),
    { header: 'Employee', mobile: 'line', cell: (m) => m.employee_name },
    { header: 'Note', skip: (m) => !m.reason, cell: (m) => <span className="text-soft">{m.reason || '–'}</span> },
    { header: 'When', mobile: 'line', cell: (m) => <span className="whitespace-nowrap text-muted">{dateTime(m.created_at)}</span> },
  ];
  return (
    <>
      <PageHeader title="Inventory" text="Every purchase and use of raw materials, newest first." />
      <LinkTabs label="Inventory" tabs={INVENTORY_TABS} />
      <Filters>
        <SearchBox value={params.search} onChange={(search) => set({ search })} placeholder="Material, vendor, product or note" />
        <DateRange from={params.from} to={params.to} today={isoDay()} onChange={(r) => set({ from: r.from, to: r.to })} />
        <Select aria-label="Type" value={params.type ?? ''} onChange={(e) => set({ type: e.target.value })}><option value="">Every change</option>{Object.entries(MATERIAL_MOVEMENTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
        {params.material && <Button variant="secondary" onClick={() => set({ material: '' })}>{query.data?.items[0]?.material_name ?? 'One material'} only<X className="size-4" /></Button>}
      </Filters>
      <DataTable query={query} columns={columns} rowKey={(m) => m._id} onPage={(p) => set({ page: String(p) })}
        empty={<NothingFound filtered={Boolean(params.search || params.type || params.from || params.to || params.material)} onClear={() => set({ search: '', type: '', from: '', to: '', material: '' })} icon={History} title="Nothing bought or used yet" />} />
    </>
  );
};
