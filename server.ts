import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express from 'express';
import type {
  CartItem,
  CustomerProfile,
  SavedRoutine,
} from './src/types/store.ts';
import {
  addCustomerReview,
  createCustomer,
  createSupportTicket,
  evaluateCoupon,
  findCustomerByEmail,
  findCustomerById,
  getCmsContent,
  getDb,
  getProductBySlug,
  getPublicStoreConfig,
  listCategories,
  listOrders,
  listProducts,
  placeOrderTransactional,
  recordAIEvent,
  recordWhatsAppReferral,
  updateCustomerProfile,
  verifyPassword,
  type StoredCustomer,
} from './server/db/database.ts';
import {
  normalizeAndValidateEmail,
  signCustomerJwtLikeToken,
  verifyCustomerJwtLikeToken,
} from './server/auth/security.ts';
import { createAdminRouter } from './server/routes/admin.ts';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;
const UPLOAD_DIR = path.resolve(process.cwd(), 'public', 'uploads');

function extractAuthCustomer(req: express.Request): StoredCustomer | null {
  const authHeader = req.headers.authorization;
  const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : undefined;
  const uid = verifyCustomerJwtLikeToken(token);
  if (!uid) return null;
  const user = findCustomerById(uid);
  if (!user || user.isActive === false) return null;
  return user;
}

const customerAuthBuckets = new Map<string, number[]>();
function customerAuthLimiter(req: express.Request, res: express.Response, next: express.NextFunction): void {
  const ip = req.ip || req.socket.remoteAddress || 'local';
  const key = `${req.path}:${ip}`;
  const now = Date.now();
  const recent = (customerAuthBuckets.get(key) || []).filter((ts) => now - ts < 5 * 60_000);
  if (recent.length >= 25) {
    res.status(429).json({ error: 'Too many authentication requests. Please wait a moment and try again.' });
    return;
  }
  recent.push(now);
  customerAuthBuckets.set(key, recent);
  next();
}

function hasForbiddenPrivilegeFields(body: unknown): boolean {
  if (!body || typeof body !== 'object') return false;
  const obj = body as Record<string, unknown>;
  return (
    'role' in obj ||
    'isAdmin' in obj ||
    'admin' in obj ||
    'permissions' in obj ||
    'tokenVersion' in obj
  );
}

function sanitizeUser(user: StoredCustomer): CustomerProfile {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    isActive: user.isActive,
    createdAt: user.createdAt,
    savedAddresses: user.savedAddresses,
    savedRoutines: user.savedRoutines,
    wishlistIds: user.wishlistIds,
  };
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '25mb' }));

  // Initialize SQLite database & run automatic first-boot migration/seeding
  getDb();

  // Ensure upload directory exists and serve uploaded media / 3D models statically
  if (!fs.existsSync(UPLOAD_DIR)) {
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  }
  app.use('/uploads', express.static(UPLOAD_DIR));

  // Mount complete RBAC-secured Admin Portal API
  app.use('/api/admin', createAdminRouter());

  // ---------------------------------------------------------------------------
  // PUBLIC STOREFRONT & CONTENT ENDPOINTS
  // ---------------------------------------------------------------------------

  app.get('/api/health', (_req, res) => {
    const cfg = getPublicStoreConfig();
    res.json({ ok: true, brand: cfg.brandName, db: 'sqlite', localKnowledgeEngine: true });
  });

  app.get('/api/store-config', (_req, res) => {
    res.json(getPublicStoreConfig());
  });

  app.get('/api/content', (_req, res) => {
    res.json({
      content: getCmsContent(),
      categories: listCategories(false).filter((c) => c.isActive),
    });
  });

  app.get('/api/products', (_req, res) => {
    const products = listProducts({ includeUnpublished: false, includeReviews: true });
    res.json({ products });
  });

  app.get('/api/products/:slug', (req, res) => {
    const product = getProductBySlug(req.params.slug, false);
    if (!product) {
      res.status(404).json({ error: 'Product not found' });
      return;
    }
    res.json({ product });
  });

  app.post('/api/products/:slug/reviews', (req, res) => {
    const { authorName, city, rating, title, comment, skinOrHairProfile } = req.body as {
      authorName?: string;
      city?: string;
      rating?: number;
      title?: string;
      comment?: string;
      skinOrHairProfile?: string;
    };

    if (!authorName?.trim() || !comment?.trim() || !rating || rating < 1 || rating > 5) {
      res.status(400).json({ error: 'Please provide your name, rating (1-5), and review comment.' });
      return;
    }

    const result = addCustomerReview(req.params.slug, {
      authorName,
      city,
      rating,
      title,
      comment,
      skinOrHairProfile,
    });
    if (!result) {
      res.status(404).json({ error: 'Product not found' });
      return;
    }
    res.status(201).json(result);
  });

  app.post('/api/coupons/validate', (req, res) => {
    const authUser = extractAuthCustomer(req);
    const { code, subtotalPkr, itemCategories, itemProductIds } = req.body as {
      code?: string;
      subtotalPkr?: number;
      itemCategories?: string[];
      itemProductIds?: string[];
    };
    const result = evaluateCoupon(code, Number(subtotalPkr) || 0, {
      itemCategories,
      itemProductIds,
      userId: authUser?.id,
    });
    res.status(result.valid ? 200 : 400).json(result);
  });

  app.post('/api/orders', (req, res) => {
    const authUser = extractAuthCustomer(req);
    const { customerName, customerPhone, customerEmail, shippingAddress, paymentMethod, items, couponCode, viaAi } =
      req.body as {
        customerName?: string;
        customerPhone?: string;
        customerEmail?: string;
        shippingAddress?: {
          street?: string;
          area?: string;
          city?: string;
          postalCode?: string;
          notes?: string;
        };
        paymentMethod?: 'cod' | 'whatsapp';
        items?: { productId: string; quantity: number }[];
        couponCode?: string;
        viaAi?: boolean;
      };

    if (
      !customerName?.trim() ||
      !customerPhone?.trim() ||
      !shippingAddress?.street?.trim() ||
      !shippingAddress?.city?.trim()
    ) {
      res.status(400).json({ error: 'Please complete your name, phone number, street address, and city.' });
      return;
    }
    if (!Array.isArray(items) || items.length === 0) {
      res.status(400).json({ error: 'Your shopping bag is empty.' });
      return;
    }

    const result = placeOrderTransactional({
      authUser,
      customerName,
      customerPhone,
      customerEmail,
      shippingAddress: {
        street: shippingAddress.street,
        area: shippingAddress.area || '',
        city: shippingAddress.city,
        postalCode: shippingAddress.postalCode || '',
        notes: shippingAddress.notes,
      },
      paymentMethod: paymentMethod === 'whatsapp' ? 'whatsapp' : 'cod',
      items,
      couponCode,
    });

    if (result.ok === false) {
      res.status(result.status).json({ error: result.error });
      return;
    }

    if (paymentMethod === 'whatsapp') {
      recordWhatsAppReferral(
        'checkout',
        `Order ${result.order.orderNumber} (${result.order.items.length} items) — PKR ${result.order.totalPkr}`,
        customerPhone,
      );
    }
    if (viaAi) {
      recordAIEvent({ eventType: 'ai_order', agentKey: 'shopping_assistant', meta: { orderId: result.order.id } });
    }

    res.status(201).json({ order: result.order });
  });

  app.get('/api/orders', (req, res) => {
    const authUser = extractAuthCustomer(req);
    const orderNumberQuery = typeof req.query.orderNumber === 'string' ? req.query.orderNumber.trim().toUpperCase() : '';
    const phoneQuery = typeof req.query.phone === 'string' ? req.query.phone.replace(/\D/g, '') : '';
    const allOrders = listOrders(500);

    if (orderNumberQuery && phoneQuery) {
      const match = allOrders.find(
        (o) =>
          o.orderNumber.toUpperCase() === orderNumberQuery &&
          o.customerPhone.replace(/\D/g, '').endsWith(phoneQuery.slice(-7)),
      );
      if (!match) {
        res.status(404).json({ error: 'No order found matching that order number and phone.' });
        return;
      }
      res.json({ orders: [match] });
      return;
    }

    if (!authUser) {
      res.status(401).json({ error: 'Sign in or search by Order Number and Phone.' });
      return;
    }

    const userOrders = allOrders.filter(
      (o) =>
        o.userId === authUser.id ||
        (o.customerEmail && o.customerEmail.toLowerCase() === authUser.email.toLowerCase()),
    );
    res.json({ orders: userOrders });
  });

  // ---------------------------------------------------------------------------
  // CUSTOMER AUTHENTICATION & SAVED ROUTINES
  // ---------------------------------------------------------------------------

  app.post('/api/auth/register', customerAuthLimiter, (req, res) => {
    if (hasForbiddenPrivilegeFields(req.body)) {
      res.status(403).json({
        error: 'Customer registration cannot assign administrative roles or permissions.',
      });
      return;
    }
    const { name, email, phone, password } = req.body as {
      name?: string;
      email?: string;
      phone?: string;
      password?: string;
    };

    const normalizedEmail = normalizeAndValidateEmail(email);
    if (!name?.trim() || !normalizedEmail || !password || password.length < 6) {
      res.status(400).json({ error: 'Name, valid email, and password (min 6 characters) are required.' });
      return;
    }

    if (findCustomerByEmail(normalizedEmail)) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const user = createCustomer({ name, email: normalizedEmail, phone, password });
    const token = signCustomerJwtLikeToken(user.id);
    res.status(201).json({ token, user: sanitizeUser(user) });
  });

  app.post('/api/auth/login', customerAuthLimiter, (req, res) => {
    const { email, password } = req.body as { email?: string; password?: string };
    if (!email?.trim() || !password) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }
    const user = findCustomerByEmail(email);
    if (!user || !verifyPassword(password, user.passwordSalt, user.passwordHash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }
    if (user.isActive === false) {
      res.status(403).json({ error: 'This customer account is currently suspended. Please contact support.' });
      return;
    }
    const token = signCustomerJwtLikeToken(user.id);
    res.json({ token, user: sanitizeUser(user) });
  });

  app.get('/api/auth/me', (req, res) => {
    const user = extractAuthCustomer(req);
    if (!user) {
      res.status(401).json({ error: 'Not authenticated' });
      return;
    }
    res.json({ user: sanitizeUser(user) });
  });

  app.patch('/api/auth/me', (req, res) => {
    const user = extractAuthCustomer(req);
    if (!user) {
      res.status(401).json({ error: 'Not authenticated' });
      return;
    }
    if (hasForbiddenPrivilegeFields(req.body) || 'isActive' in (req.body || {})) {
      res.status(403).json({
        error: 'Customer profile updates cannot modify account roles or administrative permissions.',
      });
      return;
    }
    const { name, phone, savedAddresses, wishlistIds } = req.body as Partial<CustomerProfile>;
    const updated = updateCustomerProfile(user.id, { name, phone, savedAddresses, wishlistIds });
    res.json({ user: sanitizeUser(updated || user) });
  });

  app.post('/api/routines', (req, res) => {
    const user = extractAuthCustomer(req);
    if (!user) {
      res.status(401).json({ error: 'Sign in to save routines to your account.' });
      return;
    }
    const routine = req.body as SavedRoutine;
    if (!routine?.title || !routine.skinType) {
      res.status(400).json({ error: 'Invalid routine payload.' });
      return;
    }
    const saved: SavedRoutine = {
      ...routine,
      id: routine.id || `rtn-${crypto.randomUUID().slice(0, 8)}`,
      createdAt: routine.createdAt || new Date().toISOString(),
    };
    const nextRoutines = [saved, ...user.savedRoutines.filter((r) => r.id !== saved.id)].slice(0, 10);
    const updated = updateCustomerProfile(user.id, { savedRoutines: nextRoutines });
    res.status(201).json({ routine: saved, user: sanitizeUser(updated || user) });
  });

  // ---------------------------------------------------------------------------
  // CUSTOMER SUPPORT INQUIRY, WHATSAPP REFERRALS & AI TELEMETRY EVENTS
  // ---------------------------------------------------------------------------

  app.post('/api/support/tickets', (req, res) => {
    const { customerName, customerEmail, customerPhone, subject, message, source } = req.body as {
      customerName?: string;
      customerEmail?: string;
      customerPhone?: string;
      subject?: string;
      message?: string;
      source?: 'support_form' | 'ai_escalation' | 'whatsapp';
    };
    if (!customerName?.trim() || !subject?.trim() || !message?.trim()) {
      res.status(400).json({ error: 'Please include your name, subject, and message.' });
      return;
    }
    const ticket = createSupportTicket({
      customerName,
      customerEmail,
      customerPhone,
      subject,
      message,
      source: source || 'support_form',
    });
    res.status(201).json({ ticket });
  });

  app.post('/api/whatsapp/referral', (req, res) => {
    const { source, summary, customerPhone } = req.body as {
      source?: string;
      summary?: string;
      customerPhone?: string;
    };
    recordWhatsAppReferral(source || 'storefront', summary || 'Customer opened WhatsApp concierge', customerPhone);
    res.status(201).json({ recorded: true });
  });

  // ---------------------------------------------------------------------------
  // API 404 & GLOBAL JSON ERROR HANDLERS (NEVER RETURN HTML FOR /api/*)
  // ---------------------------------------------------------------------------

  app.use('/api', (req, res) => {
    res.status(404).json({
      error: `API route not found: ${req.method} ${req.originalUrl}`,
      code: 'API_ROUTE_NOT_FOUND',
    });
  });

  app.use(
    (
      err: unknown,
      req: express.Request,
      res: express.Response,
      next: express.NextFunction,
    ) => {
      if (res.headersSent) {
        next(err);
        return;
      }

      const errObj = err as { type?: string; status?: number; statusCode?: number; message?: string };
      if (errObj?.type === 'entity.too.large' || errObj?.status === 413) {
        res.status(413).json({
          error: 'Uploaded image payload is too large. Please select an image under 6 MB.',
          code: 'PAYLOAD_TOO_LARGE',
        });
        return;
      }
      if (errObj?.type === 'entity.parse.failed' || (err instanceof SyntaxError && errObj?.status === 400)) {
        res.status(400).json({
          error: 'Malformed JSON request body.',
          code: 'INVALID_JSON',
        });
        return;
      }

      if (req.originalUrl.startsWith('/api')) {
        const status = errObj?.statusCode || errObj?.status || 500;
        res.status(status >= 400 && status < 600 ? status : 500).json({
          error: errObj?.message || 'Unexpected server error.',
          code: 'API_SERVER_ERROR',
        });
        return;
      }

      next(err);
    },
  );

  // ---------------------------------------------------------------------------
  // VITE DEV MIDDLEWARE / PRODUCTION STATIC SERVING
  // ---------------------------------------------------------------------------

  const distDir = path.resolve(process.cwd(), 'dist');
  const indexHtmlPath = path.join(distDir, 'index.html');
  const isProd =
    process.env.NODE_ENV === 'production' ||
    (process.env.NODE_ENV !== 'development' && fs.existsSync(indexHtmlPath));

  let useStaticProd = isProd;
  if (!useStaticProd) {
    try {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: { middlewareMode: true },
        appType: 'spa',
      });
      app.use(vite.middlewares);
    } catch (viteLoadErr) {
      if (fs.existsSync(indexHtmlPath)) {
        console.warn('[Startup] Vite dev server unavailable; falling back to static dist/ bundle.');
        useStaticProd = true;
      } else {
        throw viteLoadErr;
      }
    }
  }

  if (useStaticProd) {
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
    } else {
      console.warn('[Startup] Production build directory dist/ does not exist. Run "npm run build" before starting in production.');
    }
    app.get('*', (req, res) => {
      if (req.originalUrl.startsWith('/api')) {
        res.status(404).json({ error: `API route not found: ${req.method} ${req.originalUrl}`, code: 'API_ROUTE_NOT_FOUND' });
        return;
      }
      if (!fs.existsSync(indexHtmlPath)) {
        res.status(503).send('Storefront build not found. Please run "npm run build".');
        return;
      }
      res.sendFile(indexHtmlPath);
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Aurelia Botanica server running at http://localhost:${PORT} (env=${process.env.NODE_ENV || 'development'}, localKnowledge=ready)`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
