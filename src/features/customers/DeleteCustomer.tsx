import { useState } from 'react';
import { Button, Checkbox, Problem } from '@/components/ui/controls';
import { ErrorState, Modal, Notice, Skeleton } from '@/components/ui/feedback';
import { RestockChoice } from '@/features/orders/DeleteOrder';
import { useGet, useSave } from '@/hooks/useApi';
import { useChecked } from '@/hooks/useChecked';
import { send } from '@/lib/api';
import { plural } from '@/lib/format';
import type { Customer, CustomerUses } from '@/types';

/** Only for an admin. Whoever has orders is only deleted together with them, and only after that is ticked. */
export const DeleteCustomerDialog = ({ customer: c, onClose, onDeleted }: { customer: Customer; onClose: () => void; onDeleted: () => void }) => {
  const query = useGet<CustomerUses>(`/customers/${c._id}/uses`);
  const uses = query.data;
  const [all, setAll] = useState(false);
  const [restock, setRestock] = useState<'' | 'yes' | 'no'>('');
  const count = uses ? uses.orders + uses.unfinished : 0;
  const what = uses && [uses.orders > 0 && plural(uses.orders, 'order'), uses.unfinished > 0 && plural(uses.unfinished, 'unfinished order')].filter(Boolean).join(' and ');
  const { errors, notice, submit, refuse } = useChecked({ with_orders: all, restock }, (v) => ({
    with_orders: count > 0 && !v.with_orders && 'Tick this to delete the customer', restock: uses?.goods_out && !v.restock && 'Choose one of the two',
  }));
  const remove = useSave(() => send('post', `/customers/${c._id}/delete`, { with_orders: all, ...(uses?.goods_out ? { restock: restock === 'yes' } : {}) }), { success: `${c.name} deleted`, inlineError: true, onDone: () => { onClose(); onDeleted(); } });
  return (
    <Modal title="Delete customer" onClose={onClose} onSubmit={submit(() => remove.mutate(undefined, { onError: refuse }))}
      footer={<><Button variant="secondary" onClick={onClose}>Go back</Button><Button type="submit" variant="danger" disabled={!uses} busy={remove.isPending}>{count > 0 ? 'Delete everything' : 'Delete customer'}</Button></>}>
      <p className="text-soft"><strong>{c.name}</strong>, <span className="num">{c.whatsapp}</span></p>
      {notice && <Notice>{notice}</Notice>}
      {query.error && !uses ? <ErrorState error={query.error} retry={() => void query.refetch()} /> : !uses ? <Skeleton className="h-20" /> : count === 0
        ? <Notice tone="warn">This customer has no orders. They disappear from Customers and cannot be brought back here.</Notice>
        : (
          <>
            <Notice tone="warn">{c.name} has {what}. Deleting the customer deletes {count === 1 ? 'it' : 'them'} too, with the recorded payments. Everything disappears from every list and report and cannot be brought back here.</Notice>
            <div className="rounded-control border border-edge px-4 py-2"><Checkbox label={`Yes, also delete ${what}`} checked={all} onChange={(e) => setAll(e.target.checked)} /><Problem>{errors.with_orders}</Problem></div>
            {uses.goods_out && <RestockChoice value={restock} onChange={setRestock} error={errors.restock} />}
          </>
        )}
    </Modal>
  );
};
