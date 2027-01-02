import { MessageCircle, Pencil, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { AddressText, Avatar } from '@/components/shared';
import { Button, buttonClass } from '@/components/ui/controls';
import { DataTable, PageHeader } from '@/components/ui/data';
import { Card, Empty, ErrorState, Skeleton } from '@/components/ui/feedback';
import { orderColumns } from '@/features/orders/OrdersPage';
import { useGet } from '@/hooks/useApi';
import { useListParams } from '@/hooks/useListParams';
import { date, money, plural } from '@/lib/format';
import { useAuth, useCan } from '@/stores/auth.store';
import type { Customer, OrderSummary, Page } from '@/types';
import { CustomerForm } from './CustomerForm';
import { DeleteCustomerDialog } from './DeleteCustomer';

export const CustomerPage = () => {
  const { id } = useParams();
  const { params, set } = useListParams();
  const can = useCan();
  const navigate = useNavigate();
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const admin = useAuth((s) => s.user?.role === 'admin');
  const { data: c, error, refetch } = useGet<Customer>(`/customers/${id}`);
  const orders = useGet<Page<OrderSummary>>('/orders', { customer: id, limit: 10, page: params.page, sort: params.sort }, { enabled: can('orders.view') });
  if (error) return <ErrorState error={error} retry={refetch} />;
  if (!c) return <Skeleton className="h-72 rounded-card" />;
  const amounts = can('orders.view_amounts');
  return (
    <>
      <PageHeader back={{ to: '/customers', label: 'Customers' }} title={c.name} text={`${c.type === 'business' ? 'Business' : 'Individual'} customer since ${date(c.created_at)}`}>
        <a className={buttonClass('secondary')} href={`https://wa.me/${c.whatsapp.slice(1)}`} target="_blank" rel="noreferrer"><MessageCircle className="size-4" />WhatsApp</a>
        {can('customers.manage') && <Button variant="secondary" onClick={() => setEditing(true)}><Pencil className="size-4" />Edit</Button>}
        {admin && <Button variant="secondary" className="text-bad" onClick={() => setDeleting(true)}><Trash2 className="size-4" />Delete</Button>}
        {can('orders.create') && amounts && <Link className={buttonClass()} to={`/orders/new?customer=${c._id}`}><Plus className="size-4" />New order</Link>}
      </PageHeader>
      <div className="mb-5 grid items-start gap-5 lg:grid-cols-3 [&>*]:min-w-0">
        <Card title="Contact"><div className="mb-4 flex items-center gap-4"><Avatar name={c.name} size="lg" /><div className="min-w-0"><p className="num font-medium">{c.whatsapp}</p><p className="break-words text-soft">{c.email}</p></div></div>{(c.business_name || c.business_category) && <dl className="mb-4 space-y-1.5 border-b border-line pb-4">{[['Business name', c.business_name], ['Business category', c.business_category]].filter(([, v]) => v).map(([k, v]) => <div key={k} className="flex justify-between gap-4"><dt className="text-muted">{k}</dt><dd className="min-w-0 text-right break-words">{v}</dd></div>)}</dl>}{c.shipping_address && <p className="text-sm text-muted">Address</p>}<AddressText value={c} />{c.shipping_address && <><p className="mt-3 border-t border-line pt-3 text-sm text-muted">Shipping address</p><AddressText value={c.shipping_address} /></>}{c.notes && <p className="mt-3 border-t border-line pt-3 whitespace-pre-line text-soft">{c.notes}</p>}</Card>
        {amounts && (
          <Card title="Purchases" className="lg:col-span-2">
            {!c.totals?.length && <p className="text-muted">No completed or open orders yet.</p>}
            <div className="space-y-4">
              {c.totals?.map((t) => (
                <dl key={t.currency} className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                  {([['Orders', t.orders], ['Total purchases', money(t.purchases, t.currency)], ['Paid', money(t.paid, t.currency)], ['Outstanding', money(t.outstanding, t.currency)]] as const).map(([k, v]) => <div key={k}><dt className="text-sm text-muted">{k}</dt><dd className="num mt-1 text-2xl font-bold tracking-tight break-words">{v}</dd></div>)}
                </dl>
              ))}
            </div>
            <p className="mt-4 text-sm text-muted">Totals include shipping. Cancelled and returned orders are not counted.</p>
          </Card>
        )}
      </div>
      {can('orders.view') && <><h2 className="mt-8 mb-4 text-xl font-bold tracking-tight">{plural(c.order_count ?? 0, 'order')}</h2>
        <DataTable query={orders} columns={orderColumns(amounts).filter((x) => x.header !== 'Customer')} rowKey={(o) => o._id} onRow={(o) => navigate(`/orders/${o._id}`)} sort={params.sort ?? '-order_date'} onSort={(sort) => set({ sort })} onPage={(p) => set({ page: String(p) })} empty={<Empty title="No orders yet" />} /></>}
      {deleting && <DeleteCustomerDialog customer={c} onClose={() => setDeleting(false)} onDeleted={() => navigate('/customers', { replace: true })} />}
      {editing && <CustomerForm customer={c} onClose={() => setEditing(false)} />}
    </>
  );
};
