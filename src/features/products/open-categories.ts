import { create } from 'zustand';

/** Which categories are open on the Products page. Kept outside the page, so they are still open when somebody comes back from a product. */
export const useOpenCategories = create<{ ids: string[]; set: (ids: string[]) => void }>((set) => ({ ids: [], set: (ids) => set({ ids }) }));
