import type {
  AIAgentConfig,
  CategoryRecord,
  CouponRecord,
  OrderRecord,
  Product,
  StoreSettingsFull,
  SupportTicket,
  WebsiteContentCMS,
} from '../types/store';
import { getLocalDb } from './localDatabase';
import { syncLightweightStorePrefs } from './localPrefs';

/**
 * Mirrors server-authorized Admin mutations into the local IndexedDB storefront cache
 * so storefront views and JSON backup/restore reflect the latest backend state.
 * Never performs authentication, authorization, or admin credential operations locally.
 */
export async function syncServerAdminMutationToLocalDb(
  url: string,
  method: string,
  responseData: unknown,
): Promise<void> {
  const upperMethod = method.toUpperCase();
  if (upperMethod === 'GET' || !responseData || typeof responseData !== 'object') return;

  const parsedUrl = new URL(url, 'http://localhost');
  const pathname = parsedUrl.pathname.replace(/^\/api\/admin/, '') || '/';
  const data = responseData as Record<string, unknown>;

  try {
    const db = await getLocalDb();
    const nowIso = new Date().toISOString();

    if (
      (pathname === '/products' && upperMethod === 'POST') ||
      (/^\/products\/[^/]+(\/3d-config)?$/.test(pathname) && upperMethod === 'PATCH') ||
      (pathname === '/inventory/adjust' && upperMethod === 'POST')
    ) {
      const product = data.product as Product | undefined;
      if (product?.id) {
        const clean = { ...product };
        delete clean.reviews;
        const tx = db.transaction(['products'], 'readwrite');
        tx.objectStore('products').put(clean);
      }
      return;
    }

    const delProdMatch = pathname.match(/^\/products\/([^/]+)$/);
    if (delProdMatch && upperMethod === 'DELETE') {
      const id = decodeURIComponent(delProdMatch[1]);
      const tx = db.transaction(['products'], 'readwrite');
      tx.objectStore('products').delete(id);
      return;
    }

    if (
      (pathname === '/categories' && upperMethod === 'POST') ||
      (/^\/categories\/[^/]+$/.test(pathname) && upperMethod === 'PATCH')
    ) {
      const category = data.category as CategoryRecord | undefined;
      if (category?.id) {
        const tx = db.transaction(['categories'], 'readwrite');
        tx.objectStore('categories').put(category);
      }
      return;
    }

    const delCatMatch = pathname.match(/^\/categories\/([^/]+)$/);
    if (delCatMatch && upperMethod === 'DELETE') {
      const id = decodeURIComponent(delCatMatch[1]);
      const tx = db.transaction(['categories'], 'readwrite');
      tx.objectStore('categories').delete(id);
      return;
    }

    if (
      (pathname === '/coupons' && upperMethod === 'POST') ||
      (/^\/coupons\/[^/]+$/.test(pathname) && upperMethod === 'PATCH')
    ) {
      const coupon = data.coupon as CouponRecord | undefined;
      if (coupon?.id) {
        const tx = db.transaction(['coupons'], 'readwrite');
        tx.objectStore('coupons').put(coupon);
      }
      return;
    }

    const delCpnMatch = pathname.match(/^\/coupons\/([^/]+)$/);
    if (delCpnMatch && upperMethod === 'DELETE') {
      const id = decodeURIComponent(delCpnMatch[1]);
      const tx = db.transaction(['coupons'], 'readwrite');
      tx.objectStore('coupons').delete(id);
      return;
    }

    if (/^\/orders\/[^/]+\/(status|notes)$/.test(pathname) && upperMethod === 'PATCH') {
      const order = data.order as OrderRecord | undefined;
      if (order?.id) {
        const tx = db.transaction(['orders'], 'readwrite');
        tx.objectStore('orders').put(order);
      }
      return;
    }

    if (pathname === '/settings' && upperMethod === 'PUT') {
      const settings = data.settings as StoreSettingsFull | undefined;
      if (settings) {
        const tx = db.transaction(['storeSettings'], 'readwrite');
        tx.objectStore('storeSettings').put({ key: 'main', value: settings, updatedAt: nowIso });
        syncLightweightStorePrefs(settings);
      }
      return;
    }

    if (pathname === '/content' && upperMethod === 'PUT') {
      const content = data.content as WebsiteContentCMS | undefined;
      if (content) {
        const tx = db.transaction(['cmsContent'], 'readwrite');
        tx.objectStore('cmsContent').put({ key: 'main', value: content, updatedAt: nowIso });
      }
      return;
    }

    if (/^\/ai\/agents\/[^/]+$/.test(pathname) && upperMethod === 'PATCH') {
      const agent = data.agent as AIAgentConfig | undefined;
      if (agent?.agentKey) {
        const tx = db.transaction(['aiAgents'], 'readwrite');
        tx.objectStore('aiAgents').put(agent);
      }
      return;
    }

    if (/^\/support\/[^/]+$/.test(pathname) && upperMethod === 'PATCH') {
      const ticket = data.ticket as SupportTicket | undefined;
      if (ticket?.id) {
        const tx = db.transaction(['supportTickets'], 'readwrite');
        tx.objectStore('supportTickets').put(ticket);
      }
    }
  } catch {
    // Non-fatal local cache mirror failure; server SQLite remains authoritative
  }
}
