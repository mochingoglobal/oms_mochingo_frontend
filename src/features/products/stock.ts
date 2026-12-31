import type { OrderItem, Product, Variant } from '@/types';

/** How many can be sold now. A product made from parts: as many as the parts are enough for. Null = nobody counts them. */
export const availableOf = (p: Product, v: Variant) => p.can_make ?? (p.track_stock ? v.stock : null);

/** What an order took from the stock, once per product or raw material. `id` is what the server calls the variant. */
export const stockLines = (items: OrderItem[]) => {
  const lines = new Map<string, { id: string; name: string; quantity: number }>();
  const add = (id: string, name: string[], quantity: number) => lines.set(id, { id, name: name.filter(Boolean).join(', '), quantity: (lines.get(id)?.quantity ?? 0) + quantity });
  for (const i of items) {
    if (i.parts?.length) i.parts.forEach((p) => add((p.material ?? p.variant)!, [p.name, p.variant_name], p.quantity * i.quantity));
    else if (i.track_stock) add(i.variant, [i.product_name, i.variant_name], i.quantity);
  }
  return [...lines.values()];
};
