import { Package, Plus } from 'lucide-react';
import { Link, useNavigate } from 'react-router';
import { CustomMark, SecureImage } from '@/components/shared';
import { buttonClass, Select } from '@/components/ui/controls';
import { DataTable, Filters, LinkTabs, NothingFound, PageHeader, SearchBox, type Column } from '@/components/ui/data';
import { Badge } from '@/components/ui/feedback';
import { useGet } from '@/hooks/useApi';
import { useListParams } from '@/hooks/useListParams';
import { money, plural } from '@/lib/format';
import { useCan } from '@/stores/auth.store';
import type { Category, Page, Product } from '@/types';
import { BulkAddButton } from './BulkAdd';
import { Favourite } from './Favourite';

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
  { header: 'Category', mobile: 'line', cell: (p) => p.category_name },
  { header: 'Price', sort: 'price', right: true, mobile: 'side', cell: priceText },
  { header: 'Stock', right: true, cell: (p) => (p.can_make !== null ? <span className={p.can_make ? '' : 'font-medium text-warn'}>{p.can_make} can be made</span> : p.track_stock ? <span className={p.low_stock ? 'font-medium text-warn' : ''}>{p.total_stock}{p.low_stock && ' (low)'}</span> : <span className="text-muted">{p.made_to_order ? 'Made to order' : 'Not tracked'}</span>) },
  { header: 'Status', mobile: 'line', skip: (p) => p.is_active, cell: (p) => <Badge tone={p.is_active ? 'good' : 'plain'}>{p.is_active ? 'Active' : 'Inactive'}</Badge> },
];

export const ProductsPage = () => {
  const { params, set } = useListParams();
  const can = useCan();
  const navigate = useNavigate();
  const query = useGet<Page<Product>>('/products', { limit: 20, ...params });
  const categories = useGet<Category[]>('/categories').data ?? [];
  const manage = can('products.manage');
  return (
    <>
      <PageHeader title="Products" text={query.data && plural(query.data.total, 'product')}>{manage && <><BulkAddButton /><Link to="/products/new" className={buttonClass()}><Plus className="size-4" />Add product</Link></>}</PageHeader>
      <LinkTabs label="Products" tabs={PRODUCT_TABS} />
      <Filters>
        <SearchBox value={params.search} onChange={(search) => set({ search })} placeholder="Name or SKU" />
        <Select aria-label="Category" value={params.category ?? ''} onChange={(e) => set({ category: e.target.value })}><option value="">All categories</option>{categories.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}</Select>
        <Select aria-label="Product type" value={params.product_type ?? ''} onChange={(e) => set({ product_type: e.target.value })}><option value="">All types</option>{Object.entries(PRODUCT_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
        <Select aria-label="Ready or custom" value={params.made_to_order ?? ''} onChange={(e) => set({ made_to_order: e.target.value })}><option value="">Ready and custom</option><option value="false">Ready products</option><option value="true">Custom products</option></Select>
        <Select aria-label="Favourites" value={params.favourite ?? ''} onChange={(e) => set({ favourite: e.target.value })}><option value="">All products</option><option value="true">Favourites</option></Select>
        <Select aria-label="Status" value={params.active ?? ''} onChange={(e) => set({ active: e.target.value })}><option value="">Active and inactive</option><option value="true">Active</option><option value="false">Inactive</option></Select>
      </Filters>
      <DataTable query={query} columns={columns} rowKey={(p) => p._id} onRow={(p) => navigate(`/products/${p._id}`)} sort={params.sort ?? 'name'} onSort={(sort) => set({ sort })} onPage={(p) => set({ page: String(p) })}
        empty={<NothingFound filtered={Boolean(params.search || params.category || params.active || params.favourite || params.product_type || params.made_to_order)} onClear={() => set({ search: '', category: '', active: '', favourite: '', product_type: '', made_to_order: '' })} icon={Package} title="No products yet" text={categories.length ? 'Add the first product to start taking orders.' : 'Create a category first, then add products to it.'}
          action={manage && !categories.length && <Link to="/products/categories" className={buttonClass()}>Create a category</Link>} />} />
    </>
  );
};
