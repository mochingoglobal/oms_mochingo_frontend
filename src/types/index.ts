/** Shapes returned by /api/v1/oms. Hand-written: change them together with the backend module. */
export type Role = 'admin' | 'order_manager' | 'packing_staff' | 'all_rounder';
export type OrderStatus = 'order_created' | 'customising' | 'packing' | 'packed' | 'shipped' | 'delivered' | 'cancelled' | 'returned';
export type PaymentStatus = 'unpaid' | 'partially_paid' | 'paid' | 'overpaid';
export type PaymentMethod = 'upi' | 'cash' | 'bank_transfer' | 'other';

export interface Page<T> { items: T[]; total: number; page: number; limit: number; pages: number }

export interface SessionUser {
  id: string; name: string; email: string; phone: string; role: Role; must_change_password: boolean; permissions: string[];
}
export interface Employee extends SessionUser {
  is_active: boolean; granted_permissions: string[]; revoked_permissions: string[]; last_login_at: string | null; created_at: string;
}
export interface EmployeeOption { id: string; name: string; role: Role }
export interface RoleInfo { key: Role; name: string; description: string; permissions: string[]; locked: boolean; /** Gives nothing itself: everything is chosen for each person. */ per_person: boolean }
export interface PermissionInfo { key: string; group: string; label: string }

export interface Address { country: string; state: string; city: string; address: string; postal_code: string }
export interface CustomerTotals { currency: string; orders: number; purchases: number; paid: number; outstanding: number }
export interface Customer extends Address {
  _id: string; name: string; whatsapp: string; email: string; type: 'individual' | 'business'; notes: string; created_at: string;
  /** Missing on customers saved before these two existed. */
  business_name?: string; business_category?: string;
  /** Where orders go. Null or missing = the same as the address. */
  shipping_address?: Address | null;
  totals?: CustomerTotals[]; order_count?: number;
}

/** What is deleted together with a customer. `goods_out`: some of it has left the stock. */
export interface CustomerUses { orders: number; unfinished: number; goods_out: boolean }
export interface Category { _id: string; name: string; description: string; is_active: boolean; product_count: number }
export interface Variant {
  _id: string; sku: string; name: string; attributes: { name: string; value: string }[]; price: number; own_price: number | null; stock: number;
  low_stock_threshold: number; is_active: boolean; is_default: boolean; low: boolean;
}
/** What one piece of a product is made of: a raw material, or a variant of another product. */
export interface Part { material: string | null; product: string | null; variant: string | null; name: string; variant_name: string; sku: string; unit: string; quantity: number }
export interface Product {
  _id: string; name: string; sku: string; category: string; category_name: string; description: string; images: string[]; default_price: number; currency: string;
  product_type: 'physical' | 'digital' | 'service'; is_active: boolean; is_favourite: boolean; has_variants: boolean; track_stock: boolean; variants: Variant[]; total_stock: number; low_stock: boolean;
  /** Not empty = made while packing an order. `can_make` is then how many the parts are enough for, otherwise null. */
  parts: (Part & { stock: number })[]; can_make: number | null;
  /** A custom product: no stock, made for each order and priced there. */
  made_to_order: boolean;
}

export interface FileInfo { id: string; name: string; mime: string; bytes: number }
export interface Customisation {
  required: boolean; type: string; customer_text: string; logo_info: string; qr_url: string; instagram_url: string; google_review_url: string;
  design_instructions: string; reference_info: string; notes: string;
}
export interface ItemLink { type: 'instagram' | 'google' | 'whatsapp' | 'facebook' | 'youtube' | 'website' | 'other'; url: string }
/** Amounts are missing when the employee may not see prices. */
export interface OrderItem {
  _id: string; product: string; variant: string; product_name: string; variant_name: string; sku: string; track_stock: boolean; quantity: number;
  unit_price?: number; line_total?: number; customisation: Customisation; files: string[]; links?: ItemLink[];
  /** A custom product, so it is always customised. */
  made_to_order?: boolean;
  /** What was deducted for one piece instead of the product itself. Empty until the order is packed. */
  parts?: Part[];
  /** Pieces in the parcel, and whether the rest is out of stock. Missing on orders from before this existed. */
  packed?: number; out_of_stock?: boolean;
}
export interface Shipping {
  courier: string | null; courier_name: string; tracking_id: string; tracking_url: string; shipped_at: string | null; expected_delivery_at: string | null;
  delivered_at: string | null; actual_expense?: number | null; margin?: number | null; notes: string;
}
/** What is on an address label, and where it is on its way to the printer. */
export interface Label { queued_at: string | null; queued_by_name: string; printed_at: string | null; printed_by_name: string; prints: number }
export interface LabelOrder {
  _id: string; order_number: string; customer_snapshot: { name: string; whatsapp: string; business_name?: string }; delivery_address: Address; status: OrderStatus;
  shipping?: { courier_name: string; tracking_id: string };
  /** Missing on orders from before labels existed. */
  label?: Label;
}
export interface LabelQueue { items: LabelOrder[]; total: number; packed_unprinted: number }
export interface Payment {
  _id: string; order: string; order_number: string; customer_name: string; amount: number; currency: string; method: PaymentMethod; paid_at: string; reference: string;
  notes: string; status: 'successful' | 'reversed'; received_by_name: string; corrects: string | null; reversed_at: string | null; reversed_by_name: string; reversal_reason: string;
}
/** An employee asked to delete the order. An admin deletes it or keeps it. */
export interface DeleteRequest { status: 'waiting' | 'refused'; reason: string; by: string; by_name: string; at: string; refused_by_name: string; note: string }
export interface OrderSummary {
  _id: string; order_number: string; customer: string; customer_snapshot: { name: string; whatsapp: string; email: string; type: string; business_name?: string }; delivery_address: Address;
  /** The customer collects it at the office. Missing on orders from before this existed. */
  pickup?: boolean;
  order_date: string; is_custom: boolean; items: OrderItem[]; item_count: number; currency: string; product_subtotal?: number; discount?: number;
  final_product_amount?: number; shipping_charged?: number; total_amount?: number; amount_paid?: number; balance?: number; payment_status?: PaymentStatus;
  /** Days without a status change; null while the order is on time. */
  delayed_days: number | null;
  delete_request?: DeleteRequest | null;
  label?: Label;
  sales_person?: string | null; sales_person_name: string; source?: string | null; source_name: string; incentive_percent?: number; incentive_amount?: number;
  status: OrderStatus; shipping?: Shipping; assigned_to: string | null; assigned_to_name: string; created_by_name: string;
  stock_state: 'none' | 'deducted' | 'awaiting_inspection' | 'inspected'; allowed_statuses: { next: OrderStatus[]; override: OrderStatus[] };
}
export interface Order extends OrderSummary {
  internal_notes?: string; packing_notes: { _id: string; text: string; by_name: string; at: string }[];
  status_history: { from: OrderStatus | null; to: OrderStatus; by_name: string; at: string; remarks: string; override: boolean }[];
  files: FileInfo[]; payments: Payment[]; activity: ActivityLog[]; editable: { items: boolean; details: boolean; sales: boolean };
}
/** An order kept to finish later. `form` is the order form as it was left; empty numbers come back as null. */
export interface OrderDraft {
  _id: string; name: string; whatsapp: string; customer: string | null; form: Record<string, unknown>; created_by: string; created_by_name: string; created_at: string; updated_at: string;
}
/** An order that is probably the one being added. No id: this employee may not open it. */
export interface SameOrder { kind: 'order' | 'draft'; id: string | null; order_number: string; status: OrderStatus | null; pickup: boolean; created_at: string; created_by_name: string; products: string[] }
export interface DayEvent { _id: string; order_number: string; customer: string; by: string; at: string; status: OrderStatus; pickup: boolean; currency: string; total_amount: number }
export interface DaySummary {
  date: string; events: Record<'added' | 'packed' | 'shipped' | 'delivered' | 'picked_up' | 'cancelled' | 'returned', DayEvent[]>;
  order_value: { currency: string; amount: number }[]; received: { currency: string; method: PaymentMethod; amount: number; payments: number }[]; outstanding: { currency: string; amount: number }[];
  pending: Record<'incomplete' | 'to_customise' | 'to_pack' | 'waiting_stock' | 'to_ship' | 'to_pickup' | 'on_the_way' | 'delayed', number>;
}
export interface ShipmentRow {
  _id: string; order_number: string; customer_name: string; whatsapp: string; delivery_address: Address; status: OrderStatus; order_date: string; currency: string;
  shipping: Shipping; shipping_charged?: number;
}
export interface Courier { _id: string; name: string; tracking_url_template: string; contact: string; is_active: boolean }

/** Lists the admin keeps for the order form. The percentage is missing for employees who may not see earnings. */
export interface OrderSource { _id: string; name: string; is_active: boolean }
export interface SalesPerson extends OrderSource { incentive_percent?: number }

export interface StockRow {
  variant_id: string; product_id: string; product_name: string; variant_name: string; sku: string; stock: number; low_stock_threshold: number; low: boolean;
}
export interface Movement {
  _id: string; product_name: string; variant_name: string; sku: string; type: string; quantity: number; previous_stock: number; new_stock: number;
  order: string | null; order_number: string; employee_name: string; reason: string; created_at: string;
}
export interface Material { _id: string; name: string; unit: string; stock: number; low_stock_threshold: number; is_active: boolean; low: boolean }
export interface MaterialMovement {
  _id: string; material: string; material_name: string; unit: string; type: string; quantity: number; previous_stock: number; new_stock: number; supplier: string;
  /** Left out for people who only look. */
  cost?: number | null; currency: string; product: string | null; product_name: string; product_quantity: number | null; order: string | null; order_number: string; employee_name: string; reason: string; created_at: string;
}
export interface ActivityLog {
  _id: string; employee_name: string; action: string; entity_type: string; entity_id: string; entity_label: string; changes: Record<string, unknown>; at: string;
}
export interface ConversionRate { from: string; to: string; rate: number; as_of: string; source: string }
export interface Settings {
  business_name: string; timezone: string; default_currency: string; currencies: string[]; allow_overpayment: boolean; default_low_stock_threshold: number; delayed_after_days: number; sender_address: string; sender_phone: string;
  conversion_rates?: ConversionRate[]; supported_currencies: string[];
}
export interface Dashboard {
  range: { from: string | null; to: string };
  orders: Record<'total' | 'customising' | 'new_custom' | 'to_pack' | 'packed' | 'shipped' | 'delivered' | 'cancelled' | 'returned', number>;
  sales: { currency: string; total_sales: number; order_value: number; collected: number; outstanding: number; received_in_period: number }[] | null;
  trend: { date: string; currency: string; orders: number; total_sales: number }[] | null;
  top_products: { product: string; variant: string; sku: string; quantity: number; currency: string; net_sales?: number }[] | null;
  stock_alerts: { items: StockRow[]; total: number } | null;
}
export interface Notice { key: string; count: number; text: string; link: string }
export type ReportRow = Record<string, string | number | boolean | null>;
export interface Report extends Page<ReportRow> {
  totals: ({ currency: string } & Record<string, number | string>)[];
  consolidated: { currency: string; rates: ConversionRate[]; missing_rates: string[]; totals: Record<string, number> | null } | null;
}
