import { zodResolver } from '@hookform/resolvers/zod';
import { Boxes, Pencil, Plus, Trash2 } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { Link, useNavigate, useParams } from 'react-router';
import { z } from 'zod';
import { CustomMark, FileUpload, SecureImage } from '@/components/shared';
import { Button, Checkbox, Field, IconButton, Input, Problem, Select, Textarea } from '@/components/ui/controls';
import { PageHeader } from '@/components/ui/data';
import { Badge, Card, Confirm, ErrorState, Notice, Skeleton } from '@/components/ui/feedback';
import { MaterialsUsed } from '@/features/inventory/MaterialsUsed';
import { StockDialog } from '@/features/inventory/StockDialog';
import { useMaterialsUsed } from '@/features/inventory/useMaterialsUsed';
import { useGet, useSave, useSettings } from '@/hooks/useApi';
import { apiError, send } from '@/lib/api';
import { refuse, showFirstProblem, sortErrors } from '@/lib/form';
import { money } from '@/lib/format';
import { useCan } from '@/stores/auth.store';
import type { Category, FileInfo, Product, Settings, Variant } from '@/types';
import { CategoryForm } from './CategoriesPage';
import { Favourite } from './Favourite';
import { partRows, Parts, partsBody, partsProblems } from './Parts';
import { PRODUCT_TYPES } from './ProductsPage';
import { VariantForm, type VariantInput } from './VariantForm';

const count = (message: string) => z.number({ error: message }).int('Whole pieces only').min(0, 'Cannot be less than zero').max(10_000_000, 'This number is too large');
/** A field that is not on screen never stops the form. */
const unseen = z.number().or(z.nan());
const schemaFor = (limit: boolean, opening: boolean, custom: boolean) => z.object({
  name: z.string().trim().min(2, 'Enter the product name').max(160, 'At most 160 characters'),
  sku: z.string().trim().toUpperCase().regex(/^([A-Z0-9][A-Z0-9._/-]*)?$/, 'Letters, numbers and - _ . / only').max(60, 'At most 60 characters'),
  category: z.string().min(1, 'Choose a category'),
  description: z.string().max(4000, 'At most 4000 characters'),
  // A custom product gets its price on each order, so this one may stay empty.
  default_price: unseen.superRefine((n, ctx) => {
    const message = Number.isNaN(n) ? (custom ? '' : 'Enter a price') : n < 0 ? 'Cannot be less than zero' : n > 1e9 ? 'This price is too large' : '';
    if (message) ctx.addIssue({ code: 'custom', message });
  }),
  currency: z.string(), product_type: z.enum(['physical', 'digital', 'service']), is_active: z.boolean(), is_favourite: z.boolean(), track_stock: z.boolean(),
  low_stock_threshold: limit ? count('Enter a number, or 0') : unseen, initial_stock: opening ? count('Enter a number, or 0') : unseen,
});
type Values = z.infer<ReturnType<typeof schemaFor>>;
const number = { setValueAs: (v: unknown) => (v === '' ? NaN : Number(v)) };

const ProductForm = ({ product, settings, onSaved, onCancel }: { product?: Product; settings: Settings; onSaved: (p: Product) => void; onCancel: () => void }) => {
  const { data: categories } = useGet<Category[]>('/categories');
  const [images, setImages] = useState<FileInfo[]>(() => product?.images.map((id, i) => ({ id, name: `Image ${i + 1}`, mime: 'image/png', bytes: 0 })) ?? []);
  const [variants, setVariants] = useState<VariantInput[]>([]);
  const [editing, setEditing] = useState<number | 'new' | null>(null);
  const [addCategory, setAddCategory] = useState(false);
  const [notice, setNotice] = useState('');
  /** What the server refused about a variant, by its place in the list. */
  const [variantProblems, setVariantProblems] = useState<Record<number, string>>({});
  const [tracked, setTracked] = useState(product?.track_stock ?? true);
  const [made, setMade] = useState(Boolean(product?.parts.length));
  const [custom, setCustom] = useState(product?.made_to_order ?? false);
  const [parts, setParts] = useState(() => partRows(product));
  const simple = product ? !product.has_variants : !variants.length;
  const counted = tracked && !made && !custom && simple;
  const form = useForm<Values>({
    resolver: zodResolver(schemaFor(counted, counted && !product, custom)),
    defaultValues: product
      ? { name: product.name, sku: product.sku, category: product.category, description: product.description, default_price: product.made_to_order && !product.default_price ? NaN : product.default_price, currency: product.currency, product_type: product.product_type, is_active: product.is_active, is_favourite: product.is_favourite, track_stock: product.track_stock, low_stock_threshold: product.variants[0]?.low_stock_threshold ?? 0, initial_stock: 0 }
      : { name: '', sku: '', category: '', description: '', default_price: NaN, currency: settings.default_currency, product_type: 'physical', is_active: true, is_favourite: false, track_stock: true, low_stock_threshold: settings.default_low_stock_threshold, initial_stock: 0 },
  });
  const { register, setValue, control, formState: { errors } } = form;
  const [ticked, currency, price, opening, type] = useWatch({ control, name: ['track_stock', 'currency', 'default_price', 'initial_stock', 'product_type'] });
  const toOrder = custom && type === 'physical';
  const byParts = made && !toOrder && type === 'physical';
  /** It has a stock of its own. */
  const track = ticked && !byParts && !toOrder;
  const pieces = variants.length ? variants.reduce((sum, v) => sum + (v.initial_stock ?? 0), 0) : opening;
  const used = useMaterialsUsed(Number.isNaN(pieces) ? '' : String(pieces));
  const [tried, setTried] = useState(false);
  /** What the server refused about the materials or parts. Gone as soon as they are changed. */
  const [refused, setRefused] = useState<{ fields: Record<string, string>; list: string }>({ fields: {}, list: '' });
  const deducting = !product && track;
  const usedProblems = { ...(deducting ? used.problems() : {}), ...(byParts ? partsProblems(parts) : {}) };
  const chosen = JSON.stringify([used.list, made, parts]);
  const shown = { ...(tried ? usedProblems : {}), ...(refused.list === chosen ? refused.fields : {}) };
  const save = useSave(({ initial_stock, low_stock_threshold, ...v }: Values) => {
    const body = { ...v, default_price: Number.isNaN(v.default_price) ? 0 : v.default_price, track_stock: track, made_to_order: toOrder, parts: byParts ? partsBody(parts) : [], images: images.map((i) => i.id) };
    if (product) return send<Product>('patch', `/products/${product._id}`, { ...body, ...(product.has_variants || Number.isNaN(low_stock_threshold) ? {} : { low_stock_threshold }) });
    return send<Product>('post', '/products', { ...body, ...(Number.isNaN(low_stock_threshold) ? {} : { low_stock_threshold }), initial_stock: variants.length || !track ? 0 : initial_stock, variants, ...(deducting ? used.body() : {}) });
  }, { success: product ? 'Product updated' : 'Product added', inlineError: true, onDone: onSaved });
  // A category created from here is selected once the list contains it.
  const [fresh, setFresh] = useState('');
  useEffect(() => { if (fresh && categories?.some((c) => c._id === fresh)) { setValue('category', fresh, { shouldValidate: true }); setFresh(''); } }, [fresh, categories, setValue]);
  const check = form.handleSubmit((v) => {
    setNotice('');
    if (Object.values(usedProblems).some(Boolean)) { showFirstProblem(); return; }
    setVariantProblems({});
    save.mutate(v, { onError: (e) => {
      const found: Record<number, string> = {};
      const rest = refuse(form, e, (field) => { const at = /^variants\.(\d+)/.exec(field); if (at) found[Number(at[1])] = apiError(e).message; return field; });
      setVariantProblems(found);
      const { fields } = sortErrors(e, (field) => (/^(materials_used|parts)\b/.test(field) ? field : undefined));
      setRefused({ fields, list: chosen });
      const placed = Object.keys(fields).length > 0;
      if (placed) showFirstProblem();
      setNotice(placed || Object.keys(found).length ? '' : rest);
    } });
  }, showFirstProblem);
  const submit = (e: FormEvent) => { setTried(true); void check(e); };
  return (
    <>
      <form noValidate onSubmit={submit} className="space-y-5">
        {notice && <Notice>{notice}</Notice>}
        <Card title="Details">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Product name" className="sm:col-span-2" error={errors.name?.message}>{(a) => <Input {...a} {...register('name')} />}</Field>
            <Field label="SKU" optional error={errors.sku?.message} hint={product ? 'Leave it empty to keep the present one.' : 'Leave it empty and it is made from the name.'}>{(a) => <Input className="uppercase placeholder:normal-case" placeholder={product?.sku || 'Automatic'} {...a} {...register('sku')} />}</Field>
            <Field label="Category" error={errors.category?.message} hint={<button type="button" className="underline" onClick={() => setAddCategory(true)}>Create a category</button>}>
              {(a) => <Select key={categories?.length} {...a} {...register('category')}><option value="">Choose…</option>{categories?.filter((c) => c.is_active || c._id === product?.category).map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}</Select>}
            </Field>
            <Field label={toOrder ? 'Usual price' : 'Default selling price'} optional={toOrder} error={errors.default_price?.message} hint={toOrder ? 'Leave it empty to enter the price on each order.' : 'It can be changed on every order. Enter 0 if there is no fixed price.'}>{(a) => <Input type="number" inputMode="decimal" step="any" min={0} {...a} {...register('default_price', number)} />}</Field>
            <Field label="Currency" error={errors.currency?.message}>{(a) => <Select {...a} {...register('currency')}>{[...new Set([...settings.currencies, currency])].map((c) => <option key={c}>{c}</option>)}</Select>}</Field>
            <Field label="Product type" error={errors.product_type?.message}>{(a) => <Select {...a} {...register('product_type', { onChange: (e) => { if (!product) { setValue('track_stock', e.target.value === 'physical'); setTracked(e.target.value === 'physical'); } if (e.target.value !== 'physical') setCustom(false); } })}>{Object.entries(PRODUCT_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>}</Field>
            <Field label="Description" optional error={errors.description?.message} className="sm:col-span-2">{(a) => <Textarea {...a} {...register('description')} />}</Field>
          </div>
          <Checkbox className="mt-2" label="Active" hint="Inactive products cannot be added to orders." {...register('is_active')} />
          <Checkbox className="mt-2" label="Favourite" hint="Shown first when an order is taken." {...register('is_favourite')} />
        </Card>
        <Card title={<>Images <span className="text-sm font-normal text-muted">(optional)</span></>}><FileUpload purpose="product" max={8} files={images} onChange={setImages} label="Add images" /></Card>
        <Card title="Stock">
          {type === 'physical' && <Checkbox label="Custom product, made for each order" hint="For example, a custom stand. There is no stock to count. The price and what to make are entered on each order." checked={custom}
            onChange={(e) => { const on = e.target.checked; setCustom(on); if (on) { setMade(false); form.clearErrors('default_price'); } else if (!made) { setValue('track_stock', true); setTracked(true); } }} />}
          {type === 'physical' && !toOrder && <Parts product={product} on={made} rows={parts} errors={shown} onToggle={(on) => { setMade(on); if (!on) { setValue('track_stock', true); setTracked(true); } }} onChange={setParts} />}
          {!byParts && !toOrder && <Checkbox className={type === 'physical' ? 'mt-2' : undefined} label="Track stock" hint="Switch this off for digital products and services." {...register('track_stock', { onChange: (e) => setTracked(e.target.checked) })} />}
          {track && simple && (
            <div className="mt-3 grid gap-4 sm:grid-cols-2">
              <Field label="Low-stock limit" hint="You are alerted at this number or below." error={errors.low_stock_threshold?.message}>{(a) => <Input type="number" inputMode="numeric" min={0} {...a} {...register('low_stock_threshold', number)} />}</Field>
              {!product && <Field label="Pieces in stock now" error={errors.initial_stock?.message}>{(a) => <Input type="number" inputMode="numeric" min={0} {...a} {...register('initial_stock', number)} />}</Field>}
            </div>
          )}
          {deducting && <MaterialsUsed used={used} errors={shown} className="mt-4" />}
        </Card>
        {!product && (
          <Card title="Variants" action={<Button variant="secondary" size="sm" onClick={() => setEditing('new')}><Plus className="size-4" />Add variant</Button>}>
            {!variants.length ? <p className="text-muted">Add variants if this product comes in different colours, sizes or materials. Each one has its own SKU{toOrder ? '' : ' and stock'}.</p> : (
              <ul className="divide-y divide-line">{variants.map((v, i) => <li key={`${i}-${v.sku}`} className="flex items-center gap-2 py-2.5 first:pt-0 last:pb-0"><span className="min-w-0 flex-1"><span className="font-medium">{v.attributes.map((x) => x.value).join(' / ')}</span><span className="block text-sm text-muted">{v.sku || 'Automatic SKU'} · {money(v.price ?? (Number.isNaN(price) ? 0 : price), currency)}{track && ` · ${v.initial_stock} in stock`}</span>{variantProblems[i] && <Problem>{variantProblems[i]}</Problem>}</span><IconButton label={`Edit variant ${i + 1}`} onClick={() => setEditing(i)}><Pencil /></IconButton><IconButton label={`Remove variant ${i + 1}`} onClick={() => { setVariants(variants.filter((_, n) => n !== i)); setVariantProblems({}); }}><Trash2 /></IconButton></li>)}</ul>
            )}
          </Card>
        )}
        <div className="flex justify-end gap-2"><Button variant="secondary" onClick={onCancel}>Cancel</Button><Button type="submit" busy={save.isPending}>{product ? 'Save changes' : 'Add product'}</Button></div>
      </form>
      {editing !== null && <VariantForm title={editing === 'new' ? 'New variant' : 'Edit variant'} isNew value={editing === 'new' ? undefined : variants[editing]} currency={currency} defaultPrice={Number.isNaN(price) ? 0 : price} threshold={settings.default_low_stock_threshold} trackStock={track}
        taken={variants.filter((_, i) => i !== editing).map((v) => v.sku).filter(Boolean)} onClose={() => setEditing(null)} onSave={(v) => { setVariantProblems({}); setVariants(editing === 'new' ? [...variants, v] : variants.map((x, i) => (i === editing ? v : x))); setEditing(null); }} />}
      {addCategory && <CategoryForm onClose={() => setAddCategory(false)} onSaved={(c) => setFresh(c._id)} />}
    </>
  );
};
export const NewProductPage = () => {
  const settings = useSettings();
  const navigate = useNavigate();
  return <div className="max-w-3xl"><PageHeader back={{ to: '/products', label: 'Products' }} title="New product" />{settings ? <ProductForm settings={settings} onSaved={(p) => navigate(`/products/${p._id}`, { replace: true })} onCancel={() => navigate('/products')} /> : <Skeleton className="h-96 rounded-card" />}</div>;
};

const SavedVariantForm = ({ product, variant, threshold, onClose }: { product: Product; variant?: Variant; threshold: number; onClose: () => void }) => {
  const save = useSave((v: VariantInput) => (variant ? send('patch', `/products/${product._id}/variants/${variant._id}`, v) : send('post', `/products/${product._id}/variants`, v)), { success: 'Variant saved', inlineError: true, onDone: onClose });
  return <VariantForm title={variant ? `Edit ${variant.name}` : 'New variant'} isNew={!variant} value={variant} currency={product.currency} defaultPrice={product.default_price} threshold={threshold} trackStock={product.track_stock} deduct={!variant && product.track_stock} busy={save.isPending} onClose={onClose} onSave={(v, refuseIt) => save.mutate(v, { onError: refuseIt })} />;
};
export const ProductPage = () => {
  const { id } = useParams();
  const can = useCan();
  const navigate = useNavigate();
  const settings = useSettings();
  const { data: p, error, refetch } = useGet<Product>(`/products/${id}`);
  const [edit, setEdit] = useState(false);
  const [variant, setVariant] = useState<Variant | 'new' | null>(null);
  const [stock, setStock] = useState<Variant | null>(null);
  const [removing, setRemoving] = useState<Variant | 'product' | null>(null);
  const remove = useSave((v: Variant | 'product') => send('delete', v === 'product' ? `/products/${id}` : `/products/${id}/variants/${v._id}`), { success: 'Deleted', onDone: () => { if (removing === 'product') navigate('/products', { replace: true }); } });
  if (error && !p) return <ErrorState error={error} retry={refetch} />;
  if (!p || !settings) return <Skeleton className="h-96 rounded-card" />;
  const manage = can('products.manage');
  if (edit && manage) return <div className="max-w-3xl"><PageHeader title={`Edit ${p.name}`} /><ProductForm product={p} settings={settings} onSaved={() => setEdit(false)} onCancel={() => setEdit(false)} /></div>;
  const adjust = can('inventory.adjust') && p.track_stock;
  return (
    <>
      <PageHeader back={{ to: '/products', label: 'Products' }} title={p.name} text={<><span className="num">{p.sku}</span> in {p.category_name}</>}>
        <Favourite product={p} />
        {p.made_to_order && <CustomMark />}
        {!p.is_active && <Badge>Inactive</Badge>}
        {manage && <><Button variant="secondary" onClick={() => setRemoving('product')}><Trash2 className="size-4" />Delete</Button><Button onClick={() => setEdit(true)}><Pencil className="size-4" />Edit</Button></>}
      </PageHeader>
      <div className="grid items-start gap-5 xl:grid-cols-[1fr_20rem] [&>*]:min-w-0">
        <Card title={p.has_variants ? 'Variants and stock' : 'Stock'} flush action={<span className="flex gap-2">{p.track_stock && can('inventory.view') && <Link to={`/inventory/movements?product=${p._id}`} className="tap self-center text-sm underline">Stock history</Link>}{manage && <Button variant="secondary" size="sm" onClick={() => setVariant('new')}><Plus className="size-4" />Add variant</Button>}</span>}>
          <ul className="divide-y divide-line">
            {p.variants.map((v) => (
              <li key={v._id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-4 sm:px-6">
                <div className="min-w-40 flex-1 max-sm:basis-3/5"><p className="font-medium">{v.is_default ? 'This product' : v.name}</p><p className="num text-sm text-muted">{v.sku}</p></div>
                {!v.is_active && <Badge>Inactive</Badge>}
                <span className="num">{v.price ? money(v.price, p.currency) : 'Set per order'}</span>
                {p.track_stock ? <span className="num sm:min-w-24 sm:text-right"><strong className={v.low ? 'text-warn' : ''}>{v.stock} in stock</strong><span className="block text-sm text-muted">Limit {v.low_stock_threshold}{v.low && ', low'}</span></span> : <span className="num text-muted">{p.can_make !== null ? `${p.can_make} can be made` : p.made_to_order ? 'Made to order' : 'Not tracked'}</span>}
                <span className="flex max-sm:ml-auto">{adjust && <Button variant="secondary" size="sm" onClick={() => setStock(v)}><Boxes className="size-4" />Update stock</Button>}{manage && !v.is_default && <><IconButton label={`Edit ${v.name}`} onClick={() => setVariant(v)}><Pencil /></IconButton><IconButton label={`Delete ${v.name}`} onClick={() => setRemoving(v)}><Trash2 /></IconButton></>}</span>
              </li>
            ))}
          </ul>
          {p.parts.length > 0 && (
            <div className="border-t border-line px-4 py-4 sm:px-6">
              <p className="font-medium">Made from</p>
              <ul className="mt-1 space-y-1">{p.parts.map((x) => <li key={x.material ?? x.variant} className="flex justify-between gap-4"><span className="min-w-0 break-words"><span className="num">{x.quantity} ×</span> {x.product ? <Link to={`/products/${x.product}`} className="underline">{[x.name, x.variant_name].filter(Boolean).join(', ')}</Link> : x.name}</span><span className="num shrink-0 text-muted">{x.stock} left</span></li>)}</ul>
              <p className="mt-2 text-sm text-muted">Deducted when an order is packed.</p>
            </div>
          )}
        </Card>
        <Card title="Details">
          {p.images.length > 0 && <div className="mb-4 grid grid-cols-2 gap-2">{p.images.map((i, n) => <SecureImage key={i} id={i} alt={`${p.name}, image ${n + 1}`} className="aspect-square w-full rounded-control" />)}</div>}
          <dl className="space-y-1.5">{([['Default price', p.default_price ? money(p.default_price, p.currency) : 'Set per order'], ['Type', PRODUCT_TYPES[p.product_type]], ['Status', p.is_active ? 'Active' : 'Inactive']] as const).map(([k, v]) => <div key={k} className="flex justify-between gap-4"><dt className="text-muted">{k}</dt><dd className="num text-right">{v}</dd></div>)}</dl>
          {p.description && <p className="mt-3 border-t border-line pt-3 whitespace-pre-line text-soft">{p.description}</p>}
        </Card>
      </div>
      {variant && <SavedVariantForm product={p} variant={variant === 'new' ? undefined : variant} threshold={settings.default_low_stock_threshold} onClose={() => setVariant(null)} />}
      {stock && <StockDialog variant={{ id: stock._id, name: [p.name, stock.is_default ? '' : stock.name].filter(Boolean).join(', '), stock: stock.stock }} onClose={() => setStock(null)} />}
      {removing && <Confirm title={`Delete ${removing === 'product' ? p.name : removing.name}?`} text="Products and variants that were already ordered stay in the records. To stop selling something for a while, make it inactive instead." confirm="Delete" danger busy={remove.isPending} onClose={() => setRemoving(null)} onConfirm={() => remove.mutate(removing, { onSettled: () => setRemoving(null) })} />}
    </>
  );
};
