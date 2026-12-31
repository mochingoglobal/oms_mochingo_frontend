import { useQueryClient } from '@tanstack/react-query';
import { ListPlus, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { Button, Field, IconButton, Input, Problem, Select, Textarea } from '@/components/ui/controls';
import { Modal, Notice } from '@/components/ui/feedback';
import { useGet, useSettings } from '@/hooks/useApi';
import { apiError, send } from '@/lib/api';
import { amountProblem, piecesProblem, showFirstProblem } from '@/lib/form';
import { plural } from '@/lib/format';
import { toast } from '@/stores/toast.store';
import type { Category } from '@/types';
import { allProducts } from './all-products';
import { CategoryForm } from './CategoriesPage';
import { PRODUCTS_EXAMPLE, readProducts, type ProductLine } from './read-products';

interface Row extends ProductLine { id: number; /** What the server said about this line. Gone as soon as it is changed. */ refused?: string }
/** Two names that differ only in capitals or spaces are the same product. */
const key = (name: string) => name.trim().toLowerCase().replace(/\s+/g, ' ');

/** Paste a list, check it, save it. Each line becomes an ordinary product that can be edited afterwards. */
export const BulkAdd = ({ onClose }: { onClose: () => void }) => {
  const client = useQueryClient();
  const currency = useSettings()?.default_currency ?? 'INR';
  const categories = useGet<Category[]>('/categories').data?.filter((c) => c.is_active) ?? [];
  const [text, setText] = useState('');
  const [rows, setRows] = useState<Row[] | null>(null);
  const [known, setKnown] = useState<Set<string>>(new Set());
  const [picked, setCategory] = useState('');
  const [addCategory, setAddCategory] = useState(false);
  const [tried, setTried] = useState(false);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState('');
  const nextId = useRef(0);
  const category = picked || (categories.length === 1 ? categories[0]._id : '');

  const problems = (r: Row, all: Row[], existing: Set<string>) => ({
    name: r.name.trim().length < 2 ? 'Enter the product name' : r.name.trim().length > 160 ? 'At most 160 characters'
      : existing.has(key(r.name)) ? 'You already have this product. Remove the line or change the name.'
      : all.find((x) => key(x.name) === key(r.name))!.id !== r.id ? 'This name is in the list twice' : '',
    price: amountProblem(r.price, 'Enter the price'),
    stock: piecesProblem(r.stock, 'Enter the stock, or 0'),
  });
  const wrong = (all: Row[], existing: Set<string>) => all.some((r) => Object.values(problems(r, all, existing)).some(Boolean));
  const change = (id: number, v: Partial<ProductLine>) => setRows((all) => all!.map((r) => (r.id === id ? { ...r, ...v, refused: undefined } : r)));
  /** Asked again before saving: an answer that got lost may have added a product after all. */
  const existing = async () => { const names = new Set((await allProducts()).map((p) => key(p.name))); setKnown(names); return names; };

  const read = async () => {
    const found = readProducts(text);
    if (!found.length) return;
    setBusy('Reading');
    setNotice('');
    try {
      await existing();
      setRows(found.map((l) => ({ ...l, id: nextId.current++ })));
    } catch (err) {
      setNotice(apiError(err).message);
    } finally {
      setBusy('');
    }
  };
  const save = async () => {
    const all = rows!;
    setNotice('');
    if (!category || wrong(all, known)) { setTried(true); showFirstProblem(); return; }
    setBusy('Saving');
    const added = new Set<number>();
    const refused = new Map<number, string>();
    let stopped = '';
    try {
      if (wrong(all, await existing())) { showFirstProblem(); return; }
      // One after the other, so every product gets its own SKU and the first problem does not lose the rest.
      for (const [i, r] of all.entries()) {
        setBusy(`Adding ${i + 1} of ${all.length}`);
        try {
          await send('post', '/products', { name: r.name.trim(), category, default_price: Number(r.price), currency, product_type: 'physical', initial_stock: Number(r.stock) });
          added.add(r.id);
        } catch (err) {
          const e = apiError(err);
          if (!e.status || e.status === 401 || e.status >= 500) { stopped = e.message; break; }
          refused.set(r.id, e.message);
        }
      }
    } catch (err) {
      stopped = apiError(err).message;
    } finally {
      setBusy('');
      if (added.size) void client.invalidateQueries();
    }
    if (added.size) toast.good(`${plural(added.size, 'product')} added`);
    const left = all.filter((r) => !added.has(r.id)).map((r) => ({ ...r, refused: refused.get(r.id) }));
    if (!left.length) { onClose(); return; }
    setRows(left);
    setNotice(`${added.size ? `${plural(added.size, 'product')} added. ` : ''}${plural(left.length, 'product')} not added yet. ${stopped}`.trim());
  };
  const close = () => { if (!busy) onClose(); };

  if (!rows) {
    const lines = readProducts(text).length;
    return (
      <Modal title="Add many products" onClose={close} onSubmit={() => void read()}
        footer={<><Button variant="secondary" onClick={close}>Cancel</Button><Button type="submit" busy={Boolean(busy)} disabled={!lines}>{lines ? `Check ${plural(lines, 'product')}` : 'Check the list'}</Button></>}>
        {notice && <Notice>{notice}</Notice>}
        <div>
          <label htmlFor="bulk-products" className="mb-1.5 block font-medium">Paste your list</label>
          <Textarea id="bulk-products" ref={(el) => el?.setAttribute('autofocus', '')} rows={9} value={text} onChange={(e) => setText(e.target.value)} />
          <p className="mt-1.5 text-sm text-muted">Nothing is saved yet. You check the list first.</p>
        </div>
        <div className="rounded-card bg-cream p-4">
          <p className="mb-2 font-bold">One product on each line</p>
          <p className="text-soft">Name, selling price, pieces in stock. For example:</p>
          <pre className="mt-2 font-sans text-[15px] leading-relaxed whitespace-pre-wrap text-soft">{PRODUCTS_EXAMPLE}</pre>
          <p className="mt-3 text-sm text-muted">You can also copy the three columns from Excel or Google Sheets.</p>
        </div>
      </Modal>
    );
  }
  return (
    <>
      <Modal title="Check the list" size="lg" onClose={close} onSubmit={() => { if (!busy && rows.length) void save(); }}
        footer={<><Button variant="secondary" disabled={Boolean(busy)} onClick={() => { setRows(null); setNotice(''); setTried(false); }}>Back</Button><Button type="submit" busy={Boolean(busy)} disabled={!rows.length}>{busy || `Add ${plural(rows.length, 'product')}`}</Button></>}>
        {notice && <Notice>{notice}</Notice>}
        <Field label="Category for all of them" error={tried && !category ? 'Choose a category' : undefined} hint={<button type="button" className="underline" onClick={() => setAddCategory(true)}>Create a category</button>}>
          {(a) => <Select {...a} value={category} onChange={(e) => setCategory(e.target.value)}><option value="">Choose…</option>{categories.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}</Select>}
        </Field>
        <fieldset disabled={Boolean(busy)} className="min-w-0">
          <legend className="sr-only">Products</legend>
          <div aria-hidden className="mb-1 grid grid-cols-[1fr_7rem_6rem_2.75rem] gap-2 text-sm font-medium text-muted max-sm:hidden"><span>Product name</span><span>Price, {currency}</span><span>Stock</span></div>
          <ul className="divide-y divide-line sm:divide-y-0">
            {rows.map((r, i) => {
              // Shown right away: whatever could not be read has to be filled in.
              const p = problems(r, rows, known);
              const box = (field: keyof ProductLine, label: string) => ({ 'aria-label': `${label}, line ${i + 1}`, 'aria-invalid': p[field] ? true : undefined, value: r[field], onChange: (e: { target: { value: string } }) => change(r.id, { [field]: e.target.value }) });
              const said = [...new Set([p.name, p.price, p.stock, r.refused].filter(Boolean))];
              return (
                <li key={r.id} className="py-3 sm:py-1">
                  <div className="grid grid-cols-[1fr_1fr_2.75rem] items-end gap-2 sm:grid-cols-[1fr_7rem_6rem_2.75rem]">
                    <Input {...box('name', 'Product name')} className="max-sm:col-span-3" maxLength={160} />
                    <label><span className="mb-1 block text-sm text-muted sm:hidden">Price, {currency}</span><Input {...box('price', 'Price')} type="number" inputMode="decimal" step="any" min={0} className="num" /></label>
                    <label><span className="mb-1 block text-sm text-muted sm:hidden">Stock</span><Input {...box('stock', 'Stock')} type="number" inputMode="numeric" min={0} className="num" /></label>
                    <IconButton label={`Remove ${r.name || `line ${i + 1}`}`} onClick={() => setRows(rows.filter((x) => x.id !== r.id))}><X /></IconButton>
                  </div>
                  {said.map((m) => <Problem key={m as string}>{m}</Problem>)}
                </li>
              );
            })}
          </ul>
          {!rows.length && <p className="text-muted">The list is empty. Go back to paste another one.</p>}
        </fieldset>
        <p className="text-sm text-muted">SKUs are made automatically. Images, variants and raw materials can be set up afterwards on each product.</p>
      </Modal>
      {addCategory && <CategoryForm onClose={() => setAddCategory(false)} onSaved={(c) => setCategory(c._id)} />}
    </>
  );
};
export const BulkAddButton = () => {
  const [open, setOpen] = useState(false);
  return <><Button variant="secondary" onClick={() => setOpen(true)}><ListPlus className="size-4" />Add many</Button>{open && <BulkAdd onClose={() => setOpen(false)} />}</>;
};
