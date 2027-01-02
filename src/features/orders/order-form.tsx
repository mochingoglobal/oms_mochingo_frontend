import { Minus, Plus, Search, Star, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useFieldArray, useFormContext, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { CustomMark, FileUpload } from '@/components/shared';
import { Button, Checkbox, controlClass, Field, IconButton, Input, Problem, Textarea } from '@/components/ui/controls';
import { Skeleton } from '@/components/ui/feedback';
import { availableOf } from '@/features/products/stock';
import { useGet } from '@/hooks/useApi';
import { cn } from '@/lib/cn';
import { linkProblem } from '@/lib/form';
import { major, minor, money } from '@/lib/format';
import type { FileInfo, Page, Product, Variant } from '@/types';
import { CUSTOM_FIELDS } from './CustomisationView';
import { LINK_TYPES, linksFor, toLink } from './link-types';
import { LinksEditor } from './links';

const amount = (message = 'Enter an amount') => z.number({ error: message }).min(0, 'Cannot be less than zero').max(1e9, 'This amount is too large');
const text = z.string();
/** The same limits as on the server. */
const LONGEST: Record<string, number> = { type: 120, customer_text: 500, logo_info: 1000, design_instructions: 4000, reference_info: 2000, notes: 2000 };
export const itemsShape = {
  currency: z.string(),
  items: z.array(z.object({
    line_id: z.string().optional(), variant: z.string(), product_name: z.string(), variant_name: z.string(), sku: z.string(), list_price: z.number().nullable(), stock: z.number().nullable(),
    /** A custom product. Missing in orders that were kept before this existed. */
    made_to_order: z.boolean().optional(),
    quantity: z.number({ error: 'Enter a quantity' }).int('Whole pieces only').min(1, 'At least 1').max(1_000_000, 'This number is too large'),
    unit_price: amount('Enter a price'),
    customisation: z.object({ required: z.boolean(), type: text, customer_text: text, logo_info: text, qr_url: text, instagram_url: text, google_review_url: text, design_instructions: text, reference_info: text, notes: text }).superRefine((c, ctx) => {
      // Hidden fields never stop the form.
      if (c.required) CUSTOM_FIELDS.forEach((f) => {
        const message = c[f.key].length > LONGEST[f.key] ? `At most ${LONGEST[f.key]} characters` : '';
        if (message) ctx.addIssue({ code: 'custom', path: [f.key], message });
      });
    }),
    links: z.array(z.object({ type: z.enum(LINK_TYPES), url: text }).superRefine((l, ctx) => { const message = l.url.trim() && linkProblem(toLink(l.type, l.url)); if (message) ctx.addIssue({ code: 'custom', path: ['url'], message: l.type === 'whatsapp' ? 'Enter the full number or a wa.me link' : message }); })),
    files: z.array(z.custom<FileInfo>()),
  })).min(1, 'Add at least one product'),
  /** Null = no discount, use the subtotal. */
  final_product_amount: amount().nullable(),
  shipping_charged: amount('Enter 0 for free shipping'),
};
const itemsSchema = z.object(itemsShape);
export type ItemsValues = z.infer<typeof itemsSchema>;
/** Final amount above the subtotal is refused by the server too. */
export const checkFinal = (v: ItemsValues, ctx: z.RefinementCtx) => {
  if (v.final_product_amount !== null && minor(v.final_product_amount, v.currency) > totals(v).subtotal) {
    ctx.addIssue({ code: 'custom', path: ['final_product_amount'], message: 'Cannot be more than the subtotal. Raise the unit prices instead.' });
  }
};
export const editItemsSchema = itemsSchema.superRefine(checkFinal);

export const emptyCustomisation = { required: false, type: '', customer_text: '', logo_info: '', qr_url: '', instagram_url: '', google_review_url: '', design_instructions: '', reference_info: '', notes: '' };
const ok = (n: number | null | undefined) => (typeof n === 'number' && Number.isFinite(n) ? n : 0);
/** Same arithmetic as the server: whole minor units. The server's result is the one that is saved. */
export const totals = (v: Pick<ItemsValues, 'currency' | 'final_product_amount' | 'shipping_charged'> & { items: { quantity: number; unit_price: number }[] }) => {
  const subtotal = v.items.reduce((sum, i) => sum + minor(ok(i.unit_price), v.currency) * ok(i.quantity), 0);
  const final = v.final_product_amount === null || Number.isNaN(v.final_product_amount) ? subtotal : minor(v.final_product_amount, v.currency);
  return { subtotal, final, discount: subtotal - final, total: final + minor(ok(v.shipping_charged), v.currency) };
};
export const toApiItems = (items: ItemsValues['items']) =>
  items.map((i) => ({ ...(i.line_id ? { _id: i.line_id } : {}), variant: i.variant, quantity: i.quantity, unit_price: i.unit_price, customisation: i.customisation.required ? i.customisation : { ...emptyCustomisation }, files: i.files.map((f) => f.id), links: i.links.filter((l) => l.url.trim()).map((l) => ({ type: l.type, url: toLink(l.type, l.url) })) }));
const number = { setValueAs: (v: unknown) => (v === '' || v === null ? NaN : Number(v)) };
const optionalNumber = { setValueAs: (v: unknown) => (v === '' || v === null || Number.isNaN(v) ? null : Number(v)) };

/** After the favourites, what this device sells most comes first, so the usual products are one tap away. */
const USED = 'oms.products.used';
const readUsed = (): Record<string, number> => { try { return JSON.parse(localStorage.getItem(USED) ?? '{}') as Record<string, number>; } catch { return {}; } };
export const rememberSold = (variants: string[]) => {
  const used = readUsed();
  variants.forEach((v) => { used[v] = (used[v] ?? 0) + 1; });
  try { localStorage.setItem(USED, JSON.stringify(used)); } catch { /* storage is full or switched off: only the order of the tiles suffers */ }
};

/** A new line of the order, with one piece. A price of 0 means there is no fixed one: the box stays empty until somebody types it. */
export const newLine = (p: Product, v: Variant, currency: string): ItemsValues['items'][number] => {
  const same = p.currency === currency && v.price > 0;
  return { variant: v._id, product_name: p.name, variant_name: v.name, sku: v.sku, list_price: same ? v.price : null, stock: availableOf(p, v), made_to_order: p.made_to_order, quantity: 1, unit_price: same ? v.price : NaN, customisation: { ...emptyCustomisation, required: p.made_to_order }, links: linksFor(p.name), files: [] };
};

const SHOWN = 8;
/** Tap a product to add one, tap again for another. */
const ProductPicker = ({ currency, items, onPick }: { currency: string; items: { variant: string; quantity: number }[]; onPick: (p: Product, v: Variant) => void }) => {
  const [text, setText] = useState('');
  const [search, setSearch] = useState('');
  const [all, setAll] = useState(false);
  const [used] = useState(readUsed);
  useEffect(() => { const t = setTimeout(() => setSearch(text.trim()), 200); return () => clearTimeout(t); }, [text]);
  // Usually everything fits in one request and is searched right here, without waiting for the server.
  const first = useGet<Page<Product>>('/products', { active: true, sort: '-favourite', limit: 100 });
  const many = (first.data?.total ?? 0) > 100;
  const remote = useGet<Page<Product>>('/products', { active: true, search, limit: 100 }, { enabled: many && Boolean(search) });
  const { data, error } = many && search ? remote : first;
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  const everything = data?.items.flatMap((p) => p.variants.filter((v) => v.is_active).map((v) => ({ p, v, text: `${p.name} ${v.name} ${v.sku} ${p.sku}`.toLowerCase() }))) ?? [];
  // Every word has to fit this very variant, so "steel" never offers the black one.
  const rows = everything.filter((r) => words.every((w) => r.text.includes(w))).sort((a, b) => Number(b.p.is_favourite) - Number(a.p.is_favourite) || (used[b.v._id] ?? 0) - (used[a.v._id] ?? 0) || a.p.name.localeCompare(b.p.name));
  const settled = !many || (text.trim() === search && !remote.isFetching);
  // Every favourite is on screen, however many there are.
  const few = Math.max(SHOWN, rows.filter((r) => r.p.is_favourite).length);
  const shown = all || words.length ? rows : rows.slice(0, few);
  return (
    <div>
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3.5 size-[18px] -translate-y-1/2 text-muted" aria-hidden />
        <input type="search" enterKeyHint="search" aria-label="Find a product" placeholder="Find by name or SKU" className={cn(controlClass, 'pl-10.5')} value={text} onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key !== 'Enter' || e.ctrlKey || e.metaKey || !words.length) return; e.preventDefault(); if (text.trim() && settled && rows[0]) { onPick(rows[0].p, rows[0].v); setText(''); } }} />
      </div>
      <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 2xl:grid-cols-4">
        {shown.map(({ p, v }) => {
          const left = availableOf(p, v);
          const count = items.filter((i) => i.variant === v._id).reduce((n, i) => n + ok(i.quantity), 0);
          return (
            <li key={v._id}>
              <button type="button" onClick={() => onPick(p, v)} className={cn('relative flex h-full min-h-20 w-full flex-col justify-between gap-1.5 rounded-control border bg-paper p-3 text-left transition active:scale-[0.98] hover:border-ink', count ? 'border-ink ring-1 ring-ink' : 'border-edge')}>
                <span className={cn('block leading-snug font-medium', count > 0 && 'pr-7')}>{p.is_favourite && <Star className="mr-1.5 mb-0.5 inline size-4 fill-ink" role="img" aria-label="Favourite" />}{p.name}{v.name && <span className="block text-sm font-normal text-muted">{v.name}</span>}</span>
                <span className="flex flex-wrap items-baseline justify-between gap-x-2 text-sm">
                  <span className={cn('num', p.currency === currency ? 'font-medium' : 'text-muted')}>{v.price ? money(v.price, p.currency) : 'Enter price'}</span>
                  {p.made_to_order && <span className="font-medium text-craft">Custom</span>}
                  {left !== null && <span className={left > 0 ? 'text-muted' : 'font-medium text-warn'}>{left > 0 ? `${left} left` : 'No stock'}</span>}
                </span>
                {count > 0 && <span className="num absolute top-2 right-2 grid h-6 min-w-6 place-items-center rounded-full bg-ink px-1.5 text-[13px] font-bold text-oat"><span className="sr-only">In this order: </span>{count}</span>}
              </button>
            </li>
          );
        })}
      </ul>
      {!data && !error && <Skeleton className="h-44" />}
      {(error || (data && !rows.length && settled)) && <p className="py-5 text-center text-muted">{error ? 'Products could not be loaded.' : 'No active product found.'}</p>}
      {!words.length && !all && rows.length > few && <Button variant="ghost" size="sm" className="mt-2" onClick={() => setAll(true)}>Show all {rows.length}</Button>}
    </div>
  );
};

/** Enough for most orders. The others are one tap away, and shown at once when they already hold something. */
const MAIN_FIELDS = ['customer_text', 'logo_info', 'design_instructions'];
const ItemRow = ({ index, onRemove }: { index: number; onRemove: () => void }) => {
  const { register, setValue, getValues, formState: { errors } } = useFormContext<ItemsValues>();
  const item = useWatch<ItemsValues, `items.${number}`>({ name: `items.${index}` });
  const currency = useWatch<ItemsValues, 'currency'>({ name: 'currency' });
  const e = errors.items?.[index];
  const [more, setMore] = useState(() => CUSTOM_FIELDS.some((f) => !MAIN_FIELDS.includes(f.key) && getValues(`items.${index}.customisation.${f.key}`)));
  if (!item) return null;
  const path = `items.${index}` as const;
  const step = (by: number) => setValue(`${path}.quantity`, Math.max(1, ok(item.quantity) + by), { shouldDirty: true, shouldValidate: true });
  const custom = item.customisation.required;
  const wrong = Boolean(e?.quantity || e?.unit_price);
  const hidden = CUSTOM_FIELDS.some((f) => !MAIN_FIELDS.includes(f.key) && e?.customisation?.[f.key]);
  const all = more || hidden;
  const fields = all ? CUSTOM_FIELDS : CUSTOM_FIELDS.filter((f) => MAIN_FIELDS.includes(f.key));
  const lineTotal = money(major(minor(ok(item.unit_price), currency) * ok(item.quantity), currency), currency);
  return (
    <li className="py-4 last:pb-0">
      <div className={cn('grid grid-cols-[1fr_auto] gap-x-3', wrong ? 'items-start' : 'items-center', 'gap-y-3 2xl:grid-cols-[1fr_8.5rem_8.5rem_7.5rem_auto]')}>
        <div className="min-w-0"><p className="flex flex-wrap items-center gap-x-2 gap-y-1 leading-snug font-bold">{item.product_name}{item.made_to_order && <CustomMark />}</p><p className="text-sm text-muted">{[item.variant_name, item.sku].filter(Boolean).join(' · ')}{item.stock !== null && item.stock < ok(item.quantity) && <span className="font-medium text-warn"> · only {item.stock} in stock</span>}</p></div>
        <div className="flex items-center gap-1 2xl:order-last"><p className="num font-bold sm:hidden">{lineTotal}</p><IconButton label={`Remove ${item.product_name}`} className="max-sm:-mr-2" onClick={onRemove}><Trash2 /></IconButton></div>
        <div className={cn('col-span-full grid grid-cols-2 gap-3 sm:grid-cols-[8.5rem_8.5rem_1fr] 2xl:contents', wrong ? 'items-start' : 'items-center')}>
          <div className="min-w-0"><div className="relative">
            <Input type="number" inputMode="numeric" min={1} className="num px-11 text-center md:px-10" aria-label={`Quantity of ${item.product_name}`} aria-invalid={e?.quantity ? true : undefined} {...register(`${path}.quantity`, number)} onFocus={(ev) => ev.target.select()} />
            <IconButton label="One less" className="absolute top-1/2 left-0.5 -translate-y-1/2" disabled={ok(item.quantity) <= 1} onClick={() => step(-1)}><Minus /></IconButton>
            <IconButton label="One more" className="absolute top-1/2 right-0.5 -translate-y-1/2" onClick={() => step(1)}><Plus /></IconButton>
          </div><Problem>{e?.quantity?.message}</Problem></div>
          <div className="min-w-0"><label className="relative block">
            <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-muted">{currency === 'INR' ? '₹' : currency}</span>
            <Input type="number" inputMode="decimal" step="any" min={0} className={cn('num', currency === 'INR' ? 'pl-7' : 'pl-12')} placeholder={item.made_to_order ? 'Price' : undefined} aria-label={`Price of one ${item.product_name}`} aria-invalid={e?.unit_price ? true : undefined} {...register(`${path}.unit_price`, number)} onFocus={(ev) => ev.target.select()} />
          </label><Problem>{e?.unit_price?.message}</Problem></div>
          <p className="num text-right font-bold max-sm:hidden">{lineTotal}</p>
        </div>
      </div>
      <Problem>{e?.variant?.message}</Problem>
      {item.list_price !== null && ok(item.unit_price) !== item.list_price && <p className="mt-1.5 text-sm text-muted">List price {money(item.list_price, currency)}</p>}
      <LinksEditor index={index} />
      {!item.made_to_order && <Checkbox className="mt-1" label="Customise this product" {...register(`${path}.customisation.required`)} />}
      {custom && (
        <div className="mt-1 rounded-card bg-cream p-4">
          {item.made_to_order && <p className="mb-3 font-bold">What to make</p>}
          <div className="grid gap-4 sm:grid-cols-2">
            {fields.map((f) => (
              <Field key={f.key} label={f.label} className={f.kind === 'long' ? 'sm:col-span-2' : ''} error={e?.customisation?.[f.key]?.message}>
                {(a) => f.kind === 'long' ? <Textarea rows={2} {...a} {...register(`${path}.customisation.${f.key}`)} /> : <Input placeholder={f.hint} {...a} {...register(`${path}.customisation.${f.key}`)} />}
              </Field>
            ))}
            <div className="sm:col-span-2"><p className="mb-1.5 text-sm font-medium">Logos, artwork and references</p><FileUpload purpose="order" max={20} files={item.files} onChange={(update) => setValue(`${path}.files`, update(getValues(`${path}.files`)), { shouldDirty: true })} /></div>
          </div>
          {!all && <Button variant="ghost" size="sm" className="mt-2 -ml-3" onClick={() => setMore(true)}>More details</Button>}
        </div>
      )}
    </li>
  );
};
export const ItemsEditor = () => {
  const { control, getValues, setValue, formState: { errors } } = useFormContext<ItemsValues>();
  const { fields, append, remove } = useFieldArray({ control, name: 'items' });
  const [currency, items] = useWatch<ItemsValues, ['currency', 'items']>({ name: ['currency', 'items'] });
  const pick = (p: Product, v: Variant) => {
    // Tapped again: one more of the same, unless that line is customised, because every custom piece can differ.
    const at = getValues('items').findIndex((i) => i.variant === v._id && !i.customisation.required);
    if (at >= 0) return setValue(`items.${at}.quantity`, ok(getValues(`items.${at}.quantity`)) + 1, { shouldDirty: true, shouldValidate: true });
    append(newLine(p, v, getValues('currency')), { shouldFocus: false });
  };
  const error = errors.items?.message ?? errors.items?.root?.message;
  return (
    <>
      <Problem className="mt-0 mb-2.5">{error}</Problem>
      <ProductPicker currency={currency} items={items} onPick={pick} />
      {/* Below the tiles, so they stay under the finger while products are being tapped. */}
      {fields.length > 0 && <ul className="mt-4 divide-y divide-line border-t border-line">{fields.map((f, i) => <ItemRow key={f.id} index={i} onRemove={() => remove(i)} />)}</ul>}
    </>
  );
};

/** Subtotal, negotiated amount, discount, shipping, total. Always in this order, shipping always on its own line. */
export const PricingPanel = () => {
  const { register, setValue, trigger, formState: { errors, isSubmitted } } = useFormContext<ItemsValues>();
  const [items, final, shipping, currency] = useWatch<ItemsValues, ['items', 'final_product_amount', 'shipping_charged', 'currency']>({ name: ['items', 'final_product_amount', 'shipping_charged', 'currency'] });
  const t = totals({ items, final_product_amount: final, shipping_charged: shipping, currency });
  // These two are compared with the sum, so a new sum can put them right or wrong.
  useEffect(() => { if (isSubmitted) void trigger(['final_product_amount', 'paid_amount' as 'final_product_amount']); }, [t.subtotal, t.total, isSubmitted, trigger]);
  // Only in the new-order form. A pickup has no shipping, unless an amount is already there.
  const free = useWatch({ name: 'pickup' }) === true && shipping === 0;
  const show = (m: number) => money(major(m, currency), currency);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 items-start gap-3">
        {!free && <Field label="Shipping charged" error={errors.shipping_charged?.message}>{(a) => <Input type="number" inputMode="decimal" step="any" min={0} className="num text-right" {...a} {...register('shipping_charged', number)} onFocus={(e) => e.target.select()} />}</Field>}
        <Field label="Agreed price" className={free ? 'col-span-full' : undefined} error={errors.final_product_amount?.message}>
          {(a) => <Input type="number" inputMode="decimal" step="any" min={0} className="num text-right" placeholder={String(major(t.subtotal, currency))} {...a} {...register('final_product_amount', optionalNumber)} onFocus={(e) => e.target.select()} />}
        </Field>
      </div>
      <p className="text-sm text-muted">The agreed price is for all products together, without shipping. Leave it empty when there is no discount.</p>
      <dl className="space-y-1.5 border-t border-line pt-3">
        <div className="flex justify-between"><dt className="text-muted">Products</dt><dd className="num">{show(t.subtotal)}</dd></div>
        {t.discount > 0 && <div className="flex justify-between"><dt className="text-muted">Discount <button type="button" className="ml-1 text-ink underline" onClick={() => setValue('final_product_amount', null, { shouldDirty: true, shouldValidate: true })}>Remove</button></dt><dd className="num font-medium text-good">−{show(t.discount)}</dd></div>}
        <div className="flex justify-between"><dt className="text-muted">Shipping</dt><dd className="num">{free ? 'Office pickup' : show(t.total - t.final)}</dd></div>
        <div className="flex items-baseline justify-between pt-2"><dt className="font-bold">Total</dt><dd className="num display text-[30px]">{show(t.total)}</dd></div>
      </dl>
    </div>
  );
};
