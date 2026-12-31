/** The jobs an all-rounder can be given. Each one brings every permission it needs, so a ticked job really works. */
export interface Area { key: string; label: string; hint: string; permissions: string[] }
export const AREAS: Area[] = [
  { key: 'add', label: 'Add orders', hint: 'Take new orders, change them, see prices, record the payment, add customers', permissions: ['orders.view', 'orders.view_all', 'orders.view_amounts', 'orders.create', 'orders.edit', 'orders.assign', 'customers.view', 'customers.manage', 'products.view', 'payments.create'] },
  { key: 'pack', label: 'Pack orders', hint: 'The packing list, mark as packed, print addresses', permissions: ['orders.view', 'orders.pack', 'shipping.view'] },
  { key: 'ship', label: 'Ship orders', hint: 'Mark as shipped, delivered or picked up, courier and tracking', permissions: ['orders.view', 'orders.view_all', 'shipping.view', 'shipping.update'] },
  { key: 'steps', label: 'Every status', hint: 'All steps in one tick: customising, packing, shipping, delivered, picked up', permissions: ['orders.view', 'orders.view_all', 'orders.update_status', 'orders.pack', 'shipping.view', 'shipping.update'] },
  { key: 'cancel', label: 'Cancel orders and returns', hint: 'Cancel an order, record a return', permissions: ['orders.view', 'orders.view_all', 'orders.cancel'] },
  { key: 'payments', label: 'Payments', hint: 'See all payments and record new ones', permissions: ['payments.view', 'payments.create', 'orders.view', 'orders.view_amounts'] },
  { key: 'customers', label: 'Customers', hint: 'See, add and change customers', permissions: ['customers.view', 'customers.manage'] },
  { key: 'products', label: 'Products', hint: 'Add products, change names and prices', permissions: ['products.view', 'products.manage'] },
  { key: 'stock', label: 'Stock', hint: 'See and change the stock and raw materials, check returned goods', permissions: ['inventory.view', 'inventory.adjust'] },
  { key: 'dashboard', label: 'Dashboard', hint: 'The start page with order numbers, without sales amounts', permissions: ['dashboard.view'] },
  { key: 'reports', label: 'Reports and sales amounts', hint: 'All reports, total sales, what sales persons earn', permissions: ['reports.sales', 'reports.orders', 'reports.products', 'reports.shipping', 'reports.incentives', 'reports.export'] },
];
const within = (area: Area, on: Set<string>) => area.permissions.every((p) => on.has(p));
/** The ticked jobs that already bring everything this one needs. It then cannot be switched off on its own. */
export const partOf = (area: Area, on: Set<string>) => AREAS.find((a) => a !== area && within(a, on) && area.permissions.every((p) => a.permissions.includes(p)));
export const hasArea = within;
export const toggleArea = (area: Area, on: Set<string>): Set<string> => {
  if (!within(area, on)) return new Set([...on, ...area.permissions]);
  // What another ticked job needs stays. A job that only came along with this one goes too.
  const others = AREAS.filter((a) => a !== area && within(a, on) && !a.permissions.every((p) => area.permissions.includes(p)));
  return new Set([...on].filter((p) => !area.permissions.includes(p) || others.some((a) => a.permissions.includes(p))));
};
