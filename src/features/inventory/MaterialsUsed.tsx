import { Link } from 'react-router';
import { Checkbox, Input, Problem } from '@/components/ui/controls';
import { cn } from '@/lib/cn';
import { piecesProblem } from '@/lib/form';
import type { useMaterialsUsed } from './useMaterialsUsed';

/** Tick the box, then tick what went into the pieces. */
export const MaterialsUsed = ({ used, errors, className }: { used: ReturnType<typeof useMaterialsUsed>; errors: Record<string, string | undefined | false | null>; className?: string }) => {
  if (!used.allowed) return null;
  return (
    <section aria-label="Raw materials" className={cn('border-t border-line pt-3', className)}>
      <Checkbox label="Deduct raw materials" hint="Tick what went into these pieces, and it is taken from the raw material stock." checked={used.on} aria-invalid={errors.materials_used ? true : undefined} onChange={(e) => used.setOn(e.target.checked)} />
      <Problem>{errors.materials_used}</Problem>
      {used.on && !used.loading && !used.materials.length && <p className="mt-2 text-sm text-muted">There are no raw materials yet. <Link to="/inventory/materials" className="tap font-medium text-ink underline">Add them in Inventory</Link></p>}
      {used.on && used.materials.length > 0 && (
        <ul className="mt-2 max-h-80 divide-y divide-line overflow-y-auto rounded-card border border-line">
          {used.materials.map((m) => {
            const at = used.list.findIndex((u) => u.material === m._id);
            const quantity = used.list[at]?.quantity ?? '';
            const wrong = at >= 0 && errors[`materials_used.${at}.quantity`];
            const left = at >= 0 && Number(quantity) > 0 && !piecesProblem(quantity) ? m.stock - Number(quantity) : -1;
            return (
              <li key={m._id} className="px-3 py-1.5">
                <div className="flex min-h-11 items-center gap-3">
                  <Checkbox className="min-w-0 flex-1" label={<span className="font-medium break-words">{m.name}</span>} hint={<span className="num">{m.stock} {m.unit}{left >= 0 && `, ${left} left after this`}</span>} checked={at >= 0} onChange={() => used.toggle(m._id)} />
                  {at >= 0 && <span className="flex items-center gap-1.5"><span aria-hidden className="text-muted">−</span><Input type="number" inputMode="numeric" min={1} aria-label={`How many ${m.name} to deduct`} aria-invalid={wrong ? true : undefined} className="num w-24" value={quantity} onChange={(e) => used.setAmount(m._id, e.target.value)} /></span>}
                </div>
                <Problem className="mt-0 mb-1.5">{wrong}</Problem>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
};
