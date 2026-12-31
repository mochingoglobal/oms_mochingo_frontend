import { get } from '@/lib/api';
import type { Page, Product } from '@/types';

/** Every product, whatever number of pages that takes. */
export const allProducts = async (filter: { active?: boolean } = {}) => {
  const found: Product[] = [];
  for (let page = 1; ; page++) {
    const { items, total } = await get<Page<Product>>('/products', { ...filter, limit: 100, page });
    found.push(...items);
    if (!items.length || found.length >= total) return found;
  }
};
