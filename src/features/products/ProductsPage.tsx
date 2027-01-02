import { ChevronDown, Package, Plus } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { CustomMark, SecureImage } from '@/components/shared';
import { Button, buttonClass, Select } from '@/components/ui/controls';
import { DataTable, Filters, LinkTabs, NothingFound, PageHeader, SearchBox, type Column } from '@/components/ui/data';
import { Badge, Card, ErrorState, Skeleton } from '@/components/ui/feedback';
import { useGet } from '@/hooks/useApi';
import { useListParams } from '@/hooks/useListParams';
import { cn } from '@/lib/cn';
import { money, plural } from '@/lib/format';
import { useCan } from '@/stores/auth.store';
import type { Category, Page, Product } from '@/types';
import { BulkAddButton } from './BulkAdd';
import { Favourite } from './Favourite';
import { useOpenCategories } from './open-categories';

export const PRODUCT_TYPES: Record<Product['product_type'], string> = { physical: 'Physical', digital: 'Digital', service: 'Service' };
export const PRODUCT_TABS = [{ to: '/products', label: 'Products' }, { to: '/products/categories', label: 'Categories' }];
const priceText = (p: Product) => {
  const prices = p.variants.map((v) => v.price);
  const low = prices.length ? Math.min(...prices) : p.default_price;
  if (!low && !Math.max(0, ...prices)) return 'Set per order';
  return `${prices.length && Math.max(...prices) !== low ? 'From ' : ''}${money(low, p.currency)}`;
};
const columns: Column<Product>[] = [
  { header: 'Product', sort: 'name', mobile: 'title', cell: (p) => (
    <span className="flex items-center gap-3">
      {p.images[0] ? <SecureImage id={p.images[0]} alt="" className="size-11 shrink-0 rounded-control" /> : <span className="grid size-11 shrink-0 place-items-center rounded-control bg-cream"><Package className="size-5 text-muted" aria-hidden /></span>}
      <span className="min-w-0"><Link to={`/products/${p._id}`} className="font-medium hover:underline">{p.name}</Link>{p.has_variants && <span className="block text-sm font-normal text-muted">{plural(p.variants.length, 'variant')}</span>}</span>
      {p.made_to_order && <CustomMark />}
      <Favourite product={p} className="-ml-1" />
    </span>
  ) },
  { header: 'SKU', sort: 'sku', mobile: 'line', cell: (p) => <span className="num text-soft">{p.sku}</span> },
  { header: 'Price', sort: 'price', right: true, mobile: 'side', cell: priceText },
  { header: 'Stock', right: true, cell: (p) => (p.can_make !== null ? <span className={p.can_make ? '' : 'font-medium text-warn'}>{p.can_make} can be made</span> : p.track_stock ? <span className={p.low_stock ? 'font-medium text-warn' : ''}>{p.total_stock}{p.low_stock && ' (low)'}</span> : <span className="text-muted">{p.made_to_order ? 'Made to order' : 'Not tracked'}</span>) },
  { header: 'Status', mobile: 'line', skip: (p) => p.is_active, cell: (p) => <Badge tone={p.is_active ? 'good' : 'plain'}>{p.is_active ? 'Active' : 'Inactive'}</Badge> },
];

/**
 * One category that opens and closes. Its products are only loaded once it is open. While a search or filter is on, every category
 * looks for its own matches and the ones without any stay away.
 */
const Group = ({ category, filters, filtered, open, onToggle, sort, onSort }: {
  category: Category; filters: Record<string, string>; filtered: boolean; open: boolean; onToggle: () => void; sort: string; onSort: (sort: string) => void;
}) => {
  const navigate = useNavigate();
  const view = JSON.stringify([filters, sort]);
  const [at, setAt] = useState({ view, page: 1 });
  const query = useGet<Page<Product>>('/products', { ...filters, category: category._id, sort, limit: 20, page: at.view === view ? at.page : 1 }, { enabled: open || filtered });
  if (filtered && !query.error && !query.data?.total) return null;
  const count = filtered ? query.data?.total : category.product_count;
  const panel = `category-${category._id}`;
  return (
    <Card flush className="overflow-hidden">
      <h2>
        <button type="button" aria-expanded={open} aria-controls={panel} onClick={onToggle} className="flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-cream sm:px-6">
          <span className="min-w-0 flex-1"><span className="block text-[17px] font-bold tracking-tight break-words">{category.name}</span>{!category.is_active && <span className="block text-sm text-muted">Inactive category</span>}</span>
          {count !== undefined && <span className="num shrink-0 text-sm text-muted">{plural(count, 'product')}</span>}
          <ChevronDown className={cn('size-5 shrink-0 text-muted transition-transform', open && 'rotate-180')} aria-hidden />
        </button>
      </h2>
      <div id={panel} hidden={!open} className="border-t border-line">
        {open && <DataTable bare query={query} columns={columns} rowKey={(p) => p._id} onRow={(p) => navigate(`/products/${p._id}`)} sort={sort} onSort={onSort} onPage={(page) => setAt({ view, page })} empty={<p className="px-6 py-6 text-center text-muted">No products here.</p>} />}
      </div>
    </Card>
  );
};

export const ProductsPage = () => {
  const { params, set } = useListParams();
  const can = useCan();
  const { page: _page, sort = 'name', ...filters } = params;
  const filtered = Object.keys(filters).length > 0;
  const view = JSON.stringify(filters);
  // Only for how many there are in all.
  const all = useGet<Page<Product>>('/products', { ...filters, limit: 1 });
  const list = useGet<Category[]>('/categories');
  const categories = list.data ?? [];
  const manage = can('products.manage');
  const opened = useOpenCategories();
  // Results of a search are open from the start. What is closed there is forgotten with the next search.
  const [closed, setClosed] = useState<{ view: string; ids: string[] }>({ view, ids: [] });
  const shut = closed.view === view ? closed.ids : [];
  const groups = categories.filter((c) => c.product_count > 0 && (!filters.category || c._id === filters.category));
  const isOpen = (id: string) => (filtered ? !shut.includes(id) : opened.ids.includes(id));
  const show = (ids: string[], open: boolean) => {
    const change = (now: string[], add: boolean) => (add ? [...new Set([...now, ...ids])] : now.filter((x) => !ids.includes(x)));
    if (filtered) setClosed({ view, ids: change(shut, !open) }); else opened.set(change(opened.ids, open));
  };
  const everyOpen = groups.every((c) => isOpen(c._id));
  const error = all.error ?? list.error;
  return (
    <>
      <PageHeader title="Products" text={all.data && plural(all.data.total, 'product')}>{manage && <><BulkAddButton /><Link to="/products/new" className={buttonClass()}><Plus className="size-4" />Add product</Link></>}</PageHeader>
      <LinkTabs label="Products" tabs={PRODUCT_TABS} />
      <Filters>
        <SearchBox value={params.search} onChange={(search) => set({ search })} placeholder="Name or SKU" />
        <Select aria-label="Category" value={params.category ?? ''} onChange={(e) => set({ category: e.target.value })}><option value="">All categories</option>{categories.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}</Select>
        <Select aria-label="Product type" value={params.product_type ?? ''} onChange={(e) => set({ product_type: e.target.value })}><option value="">All types</option>{Object.entries(PRODUCT_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
        <Select aria-label="Ready or custom" value={params.made_to_order ?? ''} onChange={(e) => set({ made_to_order: e.target.value })}><option value="">Ready and custom</option><option value="false">Ready products</option><option value="true">Custom products</option></Select>
        <Select aria-label="Favourites" value={params.favourite ?? ''} onChange={(e) => set({ favourite: e.target.value })}><option value="">All products</option><option value="true">Favourites</option></Select>
        <Select aria-label="Status" value={params.active ?? ''} onChange={(e) => set({ active: e.target.value })}><option value="">Active and inactive</option><option value="true">Active</option><option value="false">Inactive</option></Select>
      </Filters>
      {error && !(all.data && list.data) ? <Card flush><ErrorState error={error} retry={() => { void all.refetch(); void list.refetch(); }} /></Card>
        : !all.data || !list.data ? <div className="space-y-3" role="status" aria-label="Loading">{Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-16 rounded-card" />)}</div>
        : !all.data.total ? <Card flush><NothingFound filtered={Boolean(params.search || params.category || params.active || params.favourite || params.product_type || params.made_to_order)} onClear={() => set({ search: '', category: '', active: '', favourite: '', product_type: '', made_to_order: '' })} icon={Package} title="No products yet" text={categories.length ? 'Add the first product to start taking orders.' : 'Create a category first, then add products to it.'}
          action={manage && !categories.length && <Link to="/products/categories" className={buttonClass()}>Create a category</Link>} /></Card>
        : (
          <>
            {groups.length > 1 && <div className="mb-2 flex justify-end"><Button size="sm" variant="ghost" onClick={() => show(groups.map((c) => c._id), !everyOpen)}>{everyOpen ? 'Close all' : 'Open all'}</Button></div>}
            <div className="space-y-3">{groups.map((c) => <Group key={c._id} category={c} filters={filters} filtered={filtered} open={isOpen(c._id)} onToggle={() => show([c._id], !isOpen(c._id))} sort={sort} onSort={(s) => set({ sort: s })} />)}</div>
          </>
        )}
    </>
  );
};
