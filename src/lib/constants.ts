import type { OrderStatus, PaymentMethod, PaymentStatus, Role } from '@/types';
import { countryName } from './format';

type Tone = 'plain' | 'good' | 'warn' | 'bad' | 'info' | 'craft' | 'dark';
export const STATUS: Record<OrderStatus, { label: string; tone: Tone; action: string }> = {
  order_created: { label: 'Order created', tone: 'plain', action: 'Reopen order' },
  customising: { label: 'Customising', tone: 'craft', action: 'Start customising' },
  packing: { label: 'Packing', tone: 'warn', action: 'Start packing' },
  packed: { label: 'Packed', tone: 'dark', action: 'Mark as packed' },
  shipped: { label: 'Shipped', tone: 'info', action: 'Mark as shipped' },
  delivered: { label: 'Delivered', tone: 'good', action: 'Mark as delivered' },
  cancelled: { label: 'Cancelled', tone: 'bad', action: 'Cancel order' },
  returned: { label: 'Returned', tone: 'bad', action: 'Record a return' },
};
/** The same steps in other words when the customer collects the order at the office. */
const PICKUP_STATUS: typeof STATUS = {
  ...STATUS,
  packed: { label: 'Ready for pickup', tone: 'dark', action: 'Mark as ready for pickup' },
  delivered: { label: 'Picked up', tone: 'good', action: 'Mark as picked up' },
};
export const statusOf = (status: OrderStatus, pickup?: boolean) => (pickup ? PICKUP_STATUS : STATUS)[status];
export const STATUS_KEYS = Object.keys(STATUS) as OrderStatus[];
export const PAYMENT_STATUS: Record<PaymentStatus, { label: string; tone: Tone }> = {
  unpaid: { label: 'Unpaid', tone: 'bad' },
  partially_paid: { label: 'Partly paid', tone: 'warn' },
  paid: { label: 'Paid', tone: 'good' },
  overpaid: { label: 'Overpaid', tone: 'info' },
};
export const METHODS: Record<PaymentMethod, string> = { upi: 'UPI', cash: 'Cash', bank_transfer: 'Bank transfer', other: 'Other' };
export const ROLES: Record<Role, string> = { admin: 'Admin', order_manager: 'Order Manager', packing_staff: 'Packing Staff', all_rounder: 'All-rounder' };
export const MOVEMENTS: Record<string, string> = {
  initial: 'Initial stock', addition: 'Stock added', adjustment: 'Adjustment', order_packed: 'Order packed', pack_reverted: 'Packing undone',
  cancel_restock: 'Cancelled, put back', return_restock: 'Return, put back', write_off: 'Written off',
};
export const MATERIAL_MOVEMENTS: Record<string, string> = {
  purchase: 'Purchased', used: 'Used', adjustment: 'Counted', initial: 'Initial stock',
  // Materials that are parts of an ordered product.
  order_packed: MOVEMENTS.order_packed, pack_reverted: MOVEMENTS.pack_reverted, cancel_restock: MOVEMENTS.cancel_restock, return_restock: MOVEMENTS.return_restock, write_off: MOVEMENTS.write_off,
};
export type { Tone };

/** Dial codes for the number picker. India first, then the markets Mochingo ships to most, then the rest by name. */
const DIAL: [string, string][] = [
  ['IN', '91'], ['AE', '971'], ['SA', '966'], ['QA', '974'], ['KW', '965'], ['OM', '968'], ['BH', '973'], ['US', '1'], ['GB', '44'], ['CA', '1'], ['AU', '61'],
  ['SG', '65'], ['MY', '60'], ['DE', '49'], ['FR', '33'], ['IT', '39'], ['ES', '34'], ['NL', '31'], ['IE', '353'], ['CH', '41'], ['AT', '43'], ['BE', '32'], ['SE', '46'],
  ['NO', '47'], ['DK', '45'], ['FI', '358'], ['PL', '48'], ['PT', '351'], ['NZ', '64'], ['ZA', '27'], ['LK', '94'], ['NP', '977'], ['BD', '880'], ['PK', '92'], ['MV', '960'],
  ['ID', '62'], ['TH', '66'], ['PH', '63'], ['VN', '84'], ['JP', '81'], ['KR', '82'], ['CN', '86'], ['HK', '852'], ['TR', '90'], ['EG', '20'], ['KE', '254'], ['NG', '234'],
  ['BR', '55'], ['MX', '52'], ['IL', '972'], ['JO', '962'], ['LB', '961'], ['MU', '230'],
];
export const COUNTRIES = [...DIAL.slice(0, 11), ...DIAL.slice(11).sort((a, b) => countryName(a[0]).localeCompare(countryName(b[0])))].map(([code, dial]) => ({ code, dial, name: countryName(code) }));
/** Whoever packs or ships may print addresses. The same list as on the server. */
export const LABEL_PERMISSIONS = ['orders.pack', 'orders.update_status', 'shipping.update'];
export const PACK_PERMISSIONS = ['orders.pack', 'orders.update_status'];
export const NO_POSTAL_CODE = ['AE', 'QA', 'HK'];
export const FILE_ACCEPT = '.jpg,.jpeg,.png,.webp,.gif,.svg,.pdf,.ai,.eps,.psd,.stl,.3mf';
