import { useState } from 'react';
import { useGet } from '@/hooks/useApi';
import { piecesProblem, type Errors } from '@/lib/form';
import { useCan } from '@/stores/auth.store';
import type { Material, Page } from '@/types';

/**
 * The "Deduct raw materials" part of a form that adds finished pieces. Off until somebody ticks it. A ticked material
 * follows the number of pieces until its own amount is typed.
 */
export const useMaterialsUsed = (pieces: string) => {
  const can = useCan();
  const allowed = can('inventory.view') && can('inventory.adjust');
  const query = useGet<Page<Material>>('/inventory/materials', { limit: 100 }, { enabled: allowed });
  const materials = query.data?.items ?? [];
  const [on, setOn] = useState(false);
  const [ticked, setTicked] = useState<{ material: string; amount: string | null }[]>([]);
  const list = allowed && on ? ticked.map((t) => ({ material: t.material, quantity: t.amount ?? pieces })) : [];
  return {
    allowed, loading: query.isLoading, materials, on, setOn, list,
    toggle: (material: string) => setTicked(ticked.some((t) => t.material === material) ? ticked.filter((t) => t.material !== material) : [...ticked, { material, amount: null }]),
    setAmount: (material: string, amount: string) => setTicked(ticked.map((t) => (t.material === material ? { material, amount } : t))),
    /** Field names as the server uses them. */
    problems: (): Errors => {
      if (!allowed || !on) return {};
      if (!list.length) return { materials_used: materials.length ? 'Tick at least one raw material, or untick this box' : 'Add a raw material first, or untick this box' };
      if (!(Number(pieces) > 0)) return { materials_used: 'Enter how many pieces first' };
      return Object.fromEntries(list.map((u, i) => {
        const m = materials.find((x) => x._id === u.material);
        const typed = piecesProblem(u.quantity, 'Enter how many were used');
        return [`materials_used.${i}.quantity`, typed || (Number(u.quantity) === 0 ? 'Enter 1 or more' : m && Number(u.quantity) > m.stock && `Only ${m.stock} ${m.unit} left`)];
      }));
    },
    body: () => (list.length ? { materials_used: list.map((u) => ({ ...u, quantity: Number(u.quantity) })) } : {}),
  };
};
