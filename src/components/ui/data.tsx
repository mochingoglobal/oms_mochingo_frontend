import { ArrowDown, ArrowUp, CalendarDays, ChevronLeft, ChevronRight, Search, SlidersHorizontal, X } from 'lucide-react';
import { Children, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation } from 'react-router';
import { useListParams } from '@/hooks/useListParams';
import { cn } from '@/lib/cn';
import type { Page } from '@/types';
import { Button, controlClass, IconButton, Input, Problem } from './controls';
import { Card, Empty, ErrorState, Skeleton } from './feedback';

export interface Column<T> {
  header: string;
  cell: (row: T) => ReactNode;
  /** Name the API sorts by. Makes the header clickable. */
  sort?: string;
  right?: boolean;
  /**
   * Place on the phone card: `title` and `side` share the first line, `sub` is a full line below, `line` runs on without its header,
   * `foot` holds the buttons, `hide` leaves it out. Everything else runs on with its header in front.
   */
  mobile?: 'title' | 'side' | 'sub' | 'line' | 'foot' | 'hide';
  /** Leaves an empty value out of the phone card. */
  skip?: (row: T) => boolean;
}
interface TableProps<T> {
  query: { data?: Page<T>; error: unknown; isLoading: boolean; isPlaceholderData?: boolean; refetch: () => unknown };
  columns: Column<T>[];
  rowKey: (row: T) => string;
  empty: ReactNode;
  onRow?: (row: T) => void;
  sort?: string;
  onSort?: (sort: string) => void;
  onPage?: (page: number) => void;
  footer?: ReactNode;
  /** Inside a card that is already there. */
  bare?: boolean;
}

/** One list component for the whole app: a table where there is room for one, cards where there is not, with every loading, empty and error state. */
export function DataTable<T>({ query, columns, rowKey, empty, onRow, sort, onSort, onPage, footer, bare }: TableProps<T>) {
  const { data, error, isLoading } = query;
  const shell = bare ? 'rounded-none border-0 shadow-none' : undefined;
  if (error && !data) return <Card flush className={shell}><ErrorState error={error} retry={() => query.refetch()} /></Card>;
  if (isLoading || !data) return <Card flush className={shell}><div className="space-y-3 p-5" role="status" aria-label="Loading">{Array.from({ length: 7 }, (_, i) => <Skeleton key={i} className="h-9" />)}</div></Card>;
  if (!data.items.length) return <Card flush className={shell}>{empty}{footer}</Card>;
  const title = columns.find((c) => c.mobile === 'title') ?? columns[0];
  const slot = (row: T, ...names: Column<T>['mobile'][]) => columns.filter((c) => c !== title && names.includes(c.mobile) && !c.skip?.(row));
  return (
    <Card flush className={cn('@container overflow-hidden transition-opacity', query.isPlaceholderData && 'opacity-60', shell)}>
      <div className="hidden overflow-x-auto @3xl:block">
        <table className="w-full text-left">
          <thead className="border-b border-line text-[13px] text-muted">
            <tr>
              {columns.map((c) => {
                const active = c.sort && sort?.replace('-', '') === c.sort;
                const down = sort?.startsWith('-');
                return (
                  <th key={c.header} scope="col" aria-sort={active ? (down ? 'descending' : 'ascending') : undefined} className={cn('h-12 px-2 font-medium whitespace-nowrap first:pl-6 last:pr-6 @5xl:px-3', c.right && 'text-right')}>
                    {c.sort && onSort
                      ? <button type="button" className={cn('inline-flex items-center gap-1 hover:text-ink', active && 'text-ink')} onClick={() => onSort(active && down ? c.sort! : `-${c.sort}`)}>
                          {c.header}{active && (down ? <ArrowDown className="size-3.5" /> : <ArrowUp className="size-3.5" />)}
                        </button>
                      : c.header}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {data.items.map((row) => (
              <tr key={rowKey(row)} className={cn('transition-colors hover:bg-cream', onRow && 'cursor-pointer')} onClick={onRow && ((e) => { if (!(e.target as HTMLElement).closest('a,button')) onRow(row); })}>
                {columns.map((c) => <td key={c.header} className={cn('h-16 px-2 py-2.5 align-middle first:pl-6 last:pr-6 @5xl:px-3', c.right && 'num text-right whitespace-nowrap')}>{c.cell(row)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="divide-y divide-line @3xl:hidden">
        {data.items.map((row) => (
          <li key={rowKey(row)} className={cn('px-4 py-3.5 sm:px-6', onRow && 'cursor-pointer active:bg-cream')} onClick={onRow && ((e) => { if (!(e.target as HTMLElement).closest('a,button')) onRow(row); })}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 font-medium [&_a]:tap">{title.cell(row)}</div>
              {slot(row, 'side').map((c) => <div key={c.header} className="num shrink-0 text-right">{c.cell(row)}</div>)}
            </div>
            {slot(row, 'sub').map((c) => <div key={c.header} className="mt-1.5 break-words [&_:is(a,summary)]:tap">{c.cell(row)}</div>)}
            {/* Second lines of a table cell run on here. */}
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm [&_.block]:ml-1.5 [&_.block]:inline [&_a]:tap">
              {slot(row, 'line', undefined).map((c) => <span key={c.header} className={cn('min-w-0 break-words', c.right && 'num')}>{!c.mobile && <span className="mr-1.5 font-sans text-muted">{c.header}</span>}{c.cell(row)}</span>)}
            </div>
            {slot(row, 'foot').map((c) => <div key={c.header} className="mt-1.5 -mb-1 flex justify-end">{c.cell(row)}</div>)}
          </li>
        ))}
      </ul>
      {footer}
      {onPage && data.pages > 1 && (
        <nav aria-label="Pages" className="flex items-center justify-between gap-3 border-t border-line px-4 py-2.5 text-sm text-muted sm:px-6">
          <span className="num">{(data.page - 1) * data.limit + 1}–{Math.min(data.page * data.limit, data.total)} of {data.total}</span>
          <span className="flex items-center gap-1">
            <IconButton label="Previous page" disabled={data.page <= 1} onClick={() => onPage(data.page - 1)}><ChevronLeft /></IconButton>
            <span className="num">Page {data.page} of {data.pages}</span>
            <IconButton label="Next page" disabled={data.page >= data.pages} onClick={() => onPage(data.page + 1)}><ChevronRight /></IconButton>
          </span>
        </nav>
      )}
    </Card>
  );
}

export const PageHeader = ({ title, text, back, children }: { title: ReactNode; text?: ReactNode; back?: { to: string; label: string }; children?: ReactNode }) => (
  <div className="mb-6">
    {back && <BackLink {...back} />}
    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
      <div className="min-w-0"><h1 className="display text-[32px] sm:text-[36px]">{title}</h1>{text && <p className="mt-2 text-muted">{text}</p>}</div>
      {children && <div className="flex flex-wrap items-center gap-2 max-sm:has-[>:nth-child(3)]:w-full max-sm:has-[>:nth-child(3)]:*:grow">{children}</div>}
    </div>
  </div>
);
export const BackLink = ({ to, label }: { to: string; label: string }) => (
  <Link to={to} className="mb-3 -ml-1 inline-flex min-h-8 items-center gap-1 rounded-control pr-2 text-sm font-medium text-muted hover:text-ink"><ChevronLeft className="size-4" aria-hidden />{label}</Link>
);

const NOT_FILTERS = ['page', 'sort', 'queue', 'period', 'search', 'consolidate_to'];
/** Search first, then the filters. On phones the filters wait behind a button, so the list itself is what you see. */
export const Filters = ({ children }: { children: ReactNode }) => {
  const [search, ...rest] = Children.toArray(children);
  const { params, set } = useListParams();
  const [open, setOpen] = useState(false);
  const active = Object.keys(params).filter((k) => !NOT_FILTERS.includes(k));
  const count = active.length - (params.from && params.to ? 1 : 0);
  return (
    <div className="mb-4 flex flex-wrap items-center gap-2">
      <div className="flex w-full gap-2 sm:w-auto">
        {search}
        {rest.length > 0 && <Button variant="secondary" className="sm:hidden" aria-expanded={open} onClick={() => setOpen(!open)}><SlidersHorizontal className="size-4" />Filters{count > 0 && <span className="num grid size-5 place-items-center rounded-full bg-ink text-xs text-oat">{count}</span>}</Button>}
      </div>
      {rest.length > 0 && <div className={cn('w-full grid-cols-2 gap-2 sm:contents [&>select]:w-full sm:[&>select]:w-auto sm:[&_select]:[field-sizing:content]', open ? 'grid' : 'hidden')}>{rest}</div>}
      {count > 0 && <Button variant="ghost" className={cn(!open && 'max-sm:hidden')} onClick={() => set(Object.fromEntries(active.map((k) => [k, ''])))}><X className="size-4" />Clear</Button>}
    </div>
  );
};

/** Waits until typing stops, so a search is one request and not ten. */
export const SearchBox = ({ value = '', onChange, placeholder }: { value?: string; onChange: (v: string) => void; placeholder: string }) => {
  const [text, setText] = useState(value);
  const latest = useRef(onChange);
  useEffect(() => { latest.current = onChange; });
  useEffect(() => { setText(value); }, [value]);
  useEffect(() => {
    if (text === value) return;
    const timer = setTimeout(() => latest.current(text), 350);
    return () => clearTimeout(timer);
  }, [text, value]);
  return (
    <div className="relative min-w-0 flex-1 sm:w-80 sm:flex-none">
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" aria-hidden />
      <input type="search" aria-label={placeholder} placeholder={placeholder} value={text} onChange={(e) => setText(e.target.value)} className={cn(controlClass, 'pl-9')} />
    </div>
  );
};

/** From / to days plus the ranges people use most. */
export const DateRange = ({ from, to, today, onChange }: { from?: string; to?: string; today: string; onChange: (r: { from?: string; to?: string }) => void }) => {
  const month = today.slice(0, 7);
  const lastMonthEnd = new Date(Date.parse(`${month}-01T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
  const weekAgo = new Date(Date.parse(`${today}T00:00:00Z`) - 6 * 86_400_000).toISOString().slice(0, 10);
  const presets: [string, string, string][] = [
    ['This month', `${month}-01`, today], ['Last month', `${lastMonthEnd.slice(0, 7)}-01`, lastMonthEnd], ['Last 7 days', weekAgo, today], ['Today', today, today], ['This year', `${today.slice(0, 4)}-01-01`, today],
  ];
  const found = presets.find((p) => p[1] === from && p[2] === to)?.[0];
  const [custom, setCustom] = useState(false);
  const mixed = Boolean(from && to && from > to);
  const active = custom ? 'custom' : found ?? (from || to ? 'custom' : '');
  return (
    <div className="col-span-2 flex flex-wrap items-center gap-2">
      <div className="relative w-full sm:w-auto">
        <CalendarDays className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" aria-hidden />
        <select aria-label="Period" className={cn(controlClass, 'pick w-full pr-9 pl-9 sm:w-44')} value={active} onChange={(e) => {
          if (e.target.value === 'custom') return setCustom(true);
          setCustom(false);
          const p = presets.find((x) => x[0] === e.target.value);
          onChange(p ? { from: p[1], to: p[2] } : { from: undefined, to: undefined });
        }}>
          <option value="">Any date</option>
          {presets.map((p) => <option key={p[0]}>{p[0]}</option>)}
          <option value="custom">Choose dates…</option>
        </select>
      </div>
      {active === 'custom' && (
        <div className="w-full sm:w-auto"><div className="rise flex w-full items-center gap-2 sm:w-auto">
          <Input type="date" aria-label="From" aria-invalid={mixed || undefined} className="min-w-0 flex-1 sm:w-auto sm:flex-none" value={from ?? ''} max={to || today} onChange={(e) => onChange({ from: e.target.value, to })} />
          <span className="text-muted">to</span>
          <Input type="date" aria-label="To" aria-invalid={mixed || undefined} className="min-w-0 flex-1 sm:w-auto sm:flex-none" value={to ?? ''} min={from} max={today} onChange={(e) => onChange({ from, to: e.target.value })} />
        </div>{mixed && <Problem>The first date is after the last date</Problem>}</div>
      )}
    </div>
  );
};

/** Tabs that are links, so each one has its own address. */
export const LinkTabs = ({ tabs, label }: { label: string; tabs: { to: string; label: string; active?: boolean; count?: number }[] }) => {
  const nav = useRef<HTMLElement>(null);
  const { pathname, search } = useLocation();
  // On a phone the row scrolls: bring the open tab into view.
  useEffect(() => {
    const box = nav.current, tab = box?.querySelector<HTMLElement>('[aria-current="page"]');
    if (box && tab) box.scrollLeft += tab.getBoundingClientRect().left - box.getBoundingClientRect().left - (box.clientWidth - tab.offsetWidth) / 2;
  }, [pathname, search]);
  return (
  <nav ref={nav} aria-label={label} className="mb-5 flex gap-1 overflow-x-auto rounded-full [scrollbar-width:none] max-sm:-mx-4 max-sm:px-4">
    {tabs.map((t) => (
      <NavLink key={t.to} to={t.to} end aria-current={t.active === undefined ? undefined : t.active ? 'page' : false}
        className={({ isActive }) => cn('inline-flex h-10 items-center gap-2 rounded-full px-4 font-medium whitespace-nowrap transition-colors md:h-9', (t.active ?? isActive) ? 'bg-ink text-oat' : 'text-muted hover:bg-ink/6 hover:text-ink')}>
        {t.label}{t.count ? <span className={cn('num -mr-1.5 rounded-full px-1.5 text-[13px]', t.active ? 'bg-oat/20' : 'bg-ink/8 text-ink')}>{t.count}</span> : null}
      </NavLink>
    ))}
  </nav>
  );
};
export const NothingFound = ({ filtered, onClear, ...rest }: { filtered: boolean; onClear: () => void } & Parameters<typeof Empty>[0]) =>
  filtered ? <Empty title="Nothing matches these filters" text="Try another search or a wider period." action={<Button variant="secondary" onClick={onClear}>Clear filters</Button>} /> : <Empty {...rest} />;
