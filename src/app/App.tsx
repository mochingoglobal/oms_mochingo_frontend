import { QueryClientProvider } from '@tanstack/react-query';
import { WifiOff } from 'lucide-react';
import { lazy, useEffect, useState, type ComponentType } from 'react';
import { createBrowserRouter, Navigate, Outlet, RouterProvider, useRouteError } from 'react-router';
import monogram from '@/assets/monogram-black.svg';
import { AppShell } from '@/components/layout/AppShell';
import { useNav } from '@/components/layout/nav';
import { Button } from '@/components/ui/controls';
import { Empty, Toaster } from '@/components/ui/feedback';
import { ChangePasswordPage, LoginPage } from '@/features/auth/AuthPages';
import { LABEL_PERMISSIONS } from '@/lib/constants';
import { refreshSession } from '@/lib/api';
import { useAuth, useCan } from '@/stores/auth.store';
import { queryClient } from './queryClient';

const page = <K extends string>(load: () => Promise<Record<K, ComponentType>>, name: K) => lazy(() => load().then((m) => ({ default: m[name] })));
const DashboardPage = page(() => import('@/features/dashboard/DashboardPage'), 'DashboardPage');
const DayPage = page(() => import('@/features/dashboard/DayPage'), 'DayPage');
const OrdersPage = page(() => import('@/features/orders/OrdersPage'), 'OrdersPage');
const OrderPage = page(() => import('@/features/orders/OrderPage'), 'OrderPage');
const NewOrderPage = page(() => import('@/features/orders/OrderFormPages'), 'NewOrderPage');
const EditOrderPage = page(() => import('@/features/orders/OrderFormPages'), 'EditOrderPage');
const CustomersPage = page(() => import('@/features/customers/CustomersPage'), 'CustomersPage');
const CustomerPage = page(() => import('@/features/customers/CustomerPage'), 'CustomerPage');
const ProductsPage = page(() => import('@/features/products/ProductsPage'), 'ProductsPage');
const CategoriesPage = page(() => import('@/features/products/CategoriesPage'), 'CategoriesPage');
const ProductPage = page(() => import('@/features/products/ProductPage'), 'ProductPage');
const NewProductPage = page(() => import('@/features/products/ProductPage'), 'NewProductPage');
const StockPage = page(() => import('@/features/inventory/InventoryPages'), 'StockPage');
const MovementsPage = page(() => import('@/features/inventory/InventoryPages'), 'MovementsPage');
const MaterialsPage = page(() => import('@/features/inventory/MaterialPages'), 'MaterialsPage');
const MaterialHistoryPage = page(() => import('@/features/inventory/MaterialPages'), 'MaterialHistoryPage');
const PaymentsPage = page(() => import('@/features/payments/PaymentsPage'), 'PaymentsPage');
const ShipmentsPage = page(() => import('@/features/shipping/ShippingPages'), 'ShipmentsPage');
const CouriersPage = page(() => import('@/features/shipping/ShippingPages'), 'CouriersPage');
const LabelsPage = page(() => import('@/features/shipping/LabelsPage'), 'LabelsPage');
const ReportsPage = page(() => import('@/features/reports/ReportsPage'), 'ReportsPage');
const TeamPage = page(() => import('@/features/users/TeamPages'), 'TeamPage');
const RolesPage = page(() => import('@/features/users/TeamPages'), 'RolesPage');
const ActivityPage = page(() => import('@/features/users/ActivityPage'), 'ActivityPage');
const SettingsPage = page(() => import('@/features/settings/SettingsPages'), 'SettingsPage');
const SalesListsPage = page(() => import('@/features/settings/SalesListsPage'), 'SalesListsPage');
const AccountPage = page(() => import('@/features/settings/SettingsPages'), 'AccountPage');

const Splash = () => <div className="grid min-h-dvh place-items-center" role="status" aria-label="Loading"><img src={monogram} alt="" className="h-20 animate-pulse" /></div>;

/** Opened without a connection. Goes on by itself once it is back. */
const Offline = () => {
  const [busy, setBusy] = useState(false);
  const retry = () => { setBusy(true); void refreshSession().finally(() => setBusy(false)); };
  useEffect(() => {
    const back = () => void refreshSession();
    window.addEventListener('online', back);
    return () => window.removeEventListener('online', back);
  }, []);
  return <div className="grid min-h-dvh place-items-center"><Empty icon={WifiOff} title="No connection" text="Orders are loaded from the server. Check your internet and try again." action={<Button busy={busy} onClick={retry}>Try again</Button>} /></div>;
};

/** Signed-in employees only. Everyone else goes to the sign-in page and comes back afterwards. */
const Private = () => {
  const { status, user } = useAuth();
  if (status === 'checking') return <Splash />;
  if (status === 'offline') return <Offline />;
  if (status === 'out') {
    const back = window.location.pathname + window.location.search;
    return <Navigate to={back === '/' ? '/login' : `/login?next=${encodeURIComponent(back)}`} replace />;
  }
  return user!.must_change_password ? <ChangePasswordPage /> : <AppShell />;
};
/** Hides pages an employee has no permission for. The API refuses them as well. */
const Allow = ({ any, all, admin }: { any?: string[]; all?: string[]; admin?: boolean }) => {
  const can = useCan();
  const isAdmin = useAuth((s) => s.user?.role === 'admin');
  const ok = (admin && isAdmin) || (any && can(...any)) || (all && all.every((p) => can(p)));
  return ok ? <Outlet /> : <Empty title="You do not have access to this page" text="Ask an admin if you need it." />;
};
/** The first page this employee can open. */
const Home = () => {
  const first = useNav()[0].to;
  const can = useCan();
  // Whoever packs but takes no orders starts at the packing table.
  const packs = can('orders.pack') && !can('orders.create');
  return first === '/' ? <DashboardPage /> : <Navigate to={packs && first === '/orders' ? '/orders?queue=to_pack' : first} replace />;
};
const Crashed = () => {
  console.error(useRouteError());
  return <div className="grid min-h-dvh place-items-center"><Empty title="Something went wrong on this page" text="Reload to continue. Nothing you saved is lost." action={<Button onClick={() => window.location.reload()}>Reload</Button>} /></div>;
};

const router = createBrowserRouter([
  { path: '/login', element: <LoginPage />, errorElement: <Crashed /> },
  {
    element: <Private />, errorElement: <Crashed />,
    children: [
      { path: '/', element: <Home /> },
      { element: <Allow any={['orders.view']} />, children: [{ path: '/orders', element: <OrdersPage /> }, { path: '/orders/:id', element: <OrderPage /> }] },
      { element: <Allow all={['orders.create', 'orders.view_amounts']} />, children: [{ path: '/orders/new', element: <NewOrderPage /> }] },
      { element: <Allow all={['orders.edit', 'orders.view_amounts']} />, children: [{ path: '/orders/:id/edit', element: <EditOrderPage /> }] },
      { element: <Allow any={['customers.view']} />, children: [{ path: '/customers', element: <CustomersPage /> }, { path: '/customers/:id', element: <CustomerPage /> }] },
      { element: <Allow any={['products.view']} />, children: [{ path: '/products', element: <ProductsPage /> }, { path: '/products/categories', element: <CategoriesPage /> }, { path: '/products/:id', element: <ProductPage /> }] },
      { element: <Allow any={['products.manage']} />, children: [{ path: '/products/new', element: <NewProductPage /> }] },
      { element: <Allow any={['inventory.view']} />, children: [{ path: '/inventory', element: <StockPage /> }, { path: '/inventory/movements', element: <MovementsPage /> }, { path: '/inventory/materials', element: <MaterialsPage /> }, { path: '/inventory/materials/history', element: <MaterialHistoryPage /> }] },
      { element: <Allow any={['payments.view']} />, children: [{ path: '/payments', element: <PaymentsPage /> }] },
      { element: <Allow any={['shipping.view']} />, children: [{ path: '/shipping', element: <ShipmentsPage /> }, { path: '/shipping/couriers', element: <CouriersPage /> }] },
      { element: <Allow any={LABEL_PERMISSIONS} />, children: [{ path: '/shipping/labels', element: <LabelsPage /> }] },
      { element: <Allow any={['reports.sales', 'reports.orders', 'reports.products', 'reports.shipping', 'reports.incentives']} />, children: [{ path: '/reports', element: <ReportsPage /> }, { path: '/reports/:name', element: <ReportsPage /> }] },
      { element: <Allow admin />, children: [{ path: '/day', element: <DayPage /> }, { path: '/team', element: <TeamPage /> }, { path: '/team/roles', element: <RolesPage /> }, { path: '/settings/sales', element: <SalesListsPage /> }] },
      { element: <Allow any={['activity.view']} />, children: [{ path: '/team/activity', element: <ActivityPage /> }] },
      { path: '/settings', element: <SettingsPage /> },
      { path: '/settings/account', element: <AccountPage /> },
      { path: '*', element: <Empty title="Page not found" /> },
    ],
  },
]);

export const App = () => {
  useEffect(() => { void refreshSession(); }, []);
  return <QueryClientProvider client={queryClient}><RouterProvider router={router} /><Toaster /></QueryClientProvider>;
};
