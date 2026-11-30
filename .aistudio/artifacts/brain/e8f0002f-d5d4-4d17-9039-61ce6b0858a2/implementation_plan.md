# Aurelia Botanica — Luxury Skincare & Haircare E-Commerce Platform

Aurelia Botanica is a luxury botanical skincare and haircare storefront tailored for the Pakistani market, pairing editorial product presentation and an interactive Three.js 3D product atelier with a smart skin type quiz, educational ingredient library, Express-persisted customer accounts and orders, and one-tap WhatsApp plus PKR Cash on Delivery checkout.

---

### User Review & Critical Decisions

> [!IMPORTANT]
> **Confirmed Preferences & Workspace Alignment**
> Your Phase 1 choices govern the visual identity, backend architecture, and initial release scope. Two technical and scope alignments are highlighted below for confirmation before implementation begins.

- **Brand Identity & Aesthetic (Confirmed)**: Named **Aurelia Botanica**, styled in a **Warm Cream, Olive, and Champagne Gold** palette with deep charcoal typography and high-contrast editorial serif display headings.
- **Persistence Strategy (Confirmed)**: Powered by a **Built-in Express Server & Local Database** (`server.ts` serving both API endpoints and the frontend on port 3000) with atomic JSON/SQLite-style file persistence on disk, paired with `localStorage` for instant cart/wishlist/recently-viewed hydration.
- **Initial Build Scope (Confirmed)**: Focused deeply on the **Storefront (Skincare & Haircare Shops, Smart Product Detail Views, Ingredient Library, Trust/Policy Pages), 3D Showcase & Animations, Interactive Skin Type Quiz with Routine Output, Customer Accounts, and Pakistan PKR + WhatsApp Checkout**.
  - *Deferred to Phase 2*: Per your scope selection, camera/photo-based **AI Skin & Hair Analyzers** and the full **Admin Management Dashboard** are excluded from this initial build so every storefront, 3D, quiz, and checkout flow can be crafted to flagship quality. The Express product/order API is structured cleanly so both modules can be added in a follow-up turn without refactoring.
- **Runtime Framework Note**: While the original brief mentioned Next.js, this workspace is configured with **React 19, Vite, TypeScript, Tailwind CSS v4, Motion, and Express**. We will build directly on this native stack with SEO metadata, OpenGraph tags, and Schema.org `Product` / `Store` JSON-LD structured data dynamically synced per view.

---

### 1. Overview & Core Concept

- **What It Does**: Delivers an end-to-end luxury beauty shopping experience where visitors inspect 3D cosmetic vessels, explore curated skincare and haircare collections with granular concern/type filtering, complete an interactive skin-type diagnostic quiz that generates a personalized morning/night routine, study active botanical ingredients, and complete purchases in PKR via Cash on Delivery or pre-filled WhatsApp orders.
- **Target Audience**: Discerning skincare and haircare shoppers across Pakistan (Lahore, Karachi, Islamabad, and nationwide) browsing primarily on mobile phones and desktop screens who value ingredient transparency, realistic visual inspection, and frictionless WhatsApp or Cash on Delivery ordering.
- **Key Value**: Bridges luxury editorial trust with high-conversion Pakistani e-commerce workflows—eliminating opaque ingredient claims and clunky checkout forms in favor of interactive 3D craftsmanship, personalized routines, and instant WhatsApp order dispatch.

---

### 2. User Experience & Visual Design

#### Key User Flows

```
┌──────────────────┐     ┌───────────────────────┐     ┌─────────────────────────┐
│ Editorial Hero   │────▶│ Skincare / Haircare   │────▶│ Smart Product Detail    │
│ & 3D Bottle Stage│     │ Filtered Catalogs     │     │ Gallery, Actives, Reviews│
└──────────────────┘     └───────────────────────┘     └─────────────────────────┘
         │                                                           │
         ▼                                                           ▼
┌──────────────────┐     ┌───────────────────────┐     ┌─────────────────────────┐
│ Skin Type Quiz   │────▶│ Personalized AM / PM  │────▶│ Slide-Over Bag Drawer   │
│ (6-Step Flow)    │     │ Routine & Bundle Add  │     │ PKR COD or WhatsApp CTA │
└──────────────────┘     └───────────────────────┘     └─────────────────────────┘
```

1. **Discovery & 3D Hero**: Visitors land on a luminous split editorial hero featuring an interactive Three.js botanical serum bottle and apothecary jar floating in warm studio lighting, with direct routes to **Shop Skincare**, **Shop Haircare**, and **Take the Skin Quiz**.
2. **Category Browsing & Smart Filtering**: Dedicated Skincare (10 categories + skin type, ingredient, price, rating, and bestseller filters) and Haircare (10 categories + hair type and hair concern filters) views with uniform 3-column desktop / 2-column tablet / 1-column mobile cards.
3. **3D Atelier Inspection**: An interactive 3D product showcase viewport allowing 360° drag orbit, vessel finish switching (Amber Glass, Frosted Olive, Brushed Champagne Gold), an exploded-view layer separation slider (Dropper Cap, Collar, Serum Chamber, Botanical Label), and camera presets—all consolidated inside a collapsible bottom control dock so the 3D subject stays 100% unobstructed.
4. **Smart Product Detail Page**: Sticky multi-image gallery with hover/tap zoom and active-botanical breakdown, full ingredient list with educational purposes, AM/PM usage instructions, precautions, verified customer reviews, wishlist toggle, **Add to Bag**, **Buy Now**, and **Order via WhatsApp**.
5. **Interactive Skin Type Quiz**: A smooth 6-step diagnostic flow capturing skin type, oil/hydration balance, acne sensitivity, reactivity, primary concern, and current regimen—culminating in an animated result profile with tailored Morning and Night routines, save-to-account/local persistence, and one-click **Add Routine to Bag**.
6. **PKR & WhatsApp Checkout**: A slide-over Cart Drawer and dedicated Checkout view supporting Pakistan delivery fields (City, Area/Sector, Street Address, Phone), coupon code verification (e.g., `AURELIA10` via backend), configurable shipping calculation with free-shipping threshold, real Express order submission for Cash on Delivery, and a properly URL-encoded WhatsApp order dispatcher (`https://wa.me/...`).

#### Visual Identity & Theme

- **Aesthetic Direction**: Botanical Apothecary Luxury — serene editorial breathing room, hairline structural dividers, high-contrast serif typography, and tactile studio product photography without flash-sale clutter or neon badges.
- **Color Palette & 60-30-10 Balance**:
  - **60% Dominant Neutral Canvas**: Warm Cream (`#FAF6EE`) primary page canvas paired with Soft Ivory (`#FDFBF7`) elevated cards.
  - **30% Structural Surfaces**: Stone Nude (`#F1EAE0`) secondary panels, Subtle Blush (`#EFE2DC`) editorial accents, hairline borders (`rgba(44, 48, 40, 0.10)`), and Deep Charcoal (`#232620` / `#555950`) typography for WCAG AA contrast.
  - **10% High-Intent Accent Budget**: Botanical Olive (`#4A5D3F`, hover `#3A4A31`) for primary CTAs and active states, complemented by Champagne Gold (`#C5A059`) subtle highlights and borders.
- **Typography & Hierarchy**:
  - *Display*: **Cormorant Garamond** (editorial serif, `text-wrap: balance`, `clamp(2.5rem, 4.5vw, 4.25rem)` hero scale).
  - *Body & UI*: **Plus Jakarta Sans** (15–16px body, 1.6 line-height, clean single-line `whitespace-nowrap` navigation links and controls).
  - *Numeric Precision*: **JetBrains Mono** / `tabular-nums` for PKR pricing, discounts, stock counts, and volume specs.
- **Top Bar & Mobile Governance**:
  - Strict 3-zone single-row header: Brand wordmark (`Aurelia Botanica`), 5 concise links (`Skincare`, `Haircare`, `3D Atelier`, `Skin Quiz`, `Ingredients`), and utility actions (`Search`, `Account`, `Bag (N)`).
  - Zero pill-badge clutter: product categories, skin types, and counts render as clean unboxed text separated by `·`.
  - Mobile-first sticky footprint kept strictly below 15% of viewport height, with a crisp slide-over mobile drawer and generous 44px+ touch targets.
- **Interactive Feedback & Motion**: Compositor-only (`transform`, `opacity`) Motion transitions settling within 180–240ms, skeleton/loading states on API calls, empty states for search/wishlist/orders, and graceful toast confirmations.

---

### 3. Key Product Decisions & Trade-Offs

- **Direct Three.js WebGL Engine vs. React Three Fiber Wrapper**
  - *Chosen Approach*: Build a dedicated, reusable Three.js engine mounted via an isolated React `useRef` canvas container (`WebGLRenderer` + `PMREMGenerator` + `RoomEnvironment` + `MeshPhysicalMaterial` + `OrbitControls` + `THREE.MathUtils.damp`).
  - *Why*: React 19 is installed in this workspace, where `@react-three/fiber` frequently triggers peer-dependency and reconciler conflicts. Native Three.js gives deterministic lifecycle cleanup, zero-GC animation loops, `isSoftwareGl` adaptive performance (`afterDraw` frame pacing on software WebGL, crisp 2x DPR on GPUs), and rich procedural `LatheGeometry` glass dropper bottles and floating botanical droplets with zero external 404 assets.
  - *Alternatives Considered*: Installing `@react-three/fiber` with `--legacy-peer-deps`, which risks runtime instability under React 19.

- **Express File-Backed Persistent Store vs. Native SQLite Compilation**
  - *Chosen Approach*: An Express API server (`server.ts`) managing an atomic disk-persisted JSON store (`data/store.json`) with seeded catalog, coupons, user accounts (hashed passwords + session tokens), orders, reviews, and saved routines.
  - *Why*: Eliminates C++ native compilation failures (such as `better-sqlite3` build tool errors in container environments) while guaranteeing real, persistent server-side CRUD across reloads and sessions on port 3000.
  - *Alternatives Considered*: Browser-only `localStorage` (rejected because orders, accounts, and reviews must persist on a real backend) or cloud Firestore (deferred per user preference for built-in Express persistence).

- **Bespoke Generated Studio Photography + Resilient Fallbacks**
  - *Chosen Approach*: Generate a curated batch of high-resolution studio product and editorial photographs via `generate_image` in a single batch and pair every `<img>` with a styled botanical SVG fallback.
  - *Why*: Avoids fragile external stock URLs that fail in sandboxed environments while ensuring cohesive travertine, warm cream, and olive art direction across every product card and hero frame.
  - *Alternatives Considered*: External stock URLs (prohibited for reliability and visual inconsistency).

---

### 4. Technical Architecture & Data Strategy *(Technical Reference)*

#### System & Component Architecture

```
┌───────────────────────────────────────────────────────────────────────────┐
│                          BROWSER CLIENT (React 19)                        │
│                                                                           │
│  ┌──────────────────────┐  ┌────────────────────┐  ┌───────────────────┐  │
│  │ Storefront & Catalog │  │ Three.js 3D Engine │  │ Interactive Tools │  │
│  │ • Hero & Collections │  │ • Lathe Bottles    │  │ • 6-Step Skin Quiz│  │
│  │ • Skincare/Haircare  │  │ • Serum Droplets   │  │ • AM/PM Routine   │  │
│  │ • Smart Product View │  │ • Collapsible Dock │  │ • Ingredient Guide│  │
│  └──────────┬───────────┘  └─────────┬──────────┘  └─────────┬─────────┘  │
│             └────────────────────────┼───────────────────────┘            │
│                                      ▼                                    │
│  ┌─────────────────────────────────────────────────────────────────────┐  │
│  │ Unified App State & Persistence Layer (Context + localStorage)      │  │
│  │ • Cart & Coupons  • Wishlist  • Recently Viewed  • Auth Session     │  │
│  └──────────────────────────────────┬──────────────────────────────────┘  │
└─────────────────────────────────────┼─────────────────────────────────────┘
                                      │ HTTP JSON (/api/*)
                                      ▼
┌───────────────────────────────────────────────────────────────────────────┐
│                     EXPRESS SERVER & API (Port 3000)                      │
│                                                                           │
│  • GET  /api/products & /api/products/:slug (catalog + reviews)           │
│  • POST /api/products/:slug/reviews         (verified review submission)  │
│  • POST /api/auth/register, /login, /me     (customer auth & addresses)   │
│  • POST /api/routines                       (save quiz routine to profile)│
│  • POST /api/coupons/validate               (PKR discount verification)   │
│  • POST /api/orders & GET /api/orders       (COD & WhatsApp order record) │
│                                                                           │
│  ┌─────────────────────────────────────────────────────────────────────┐  │
│  │ Atomic Disk Database (data/store.json) — Products, Users, Orders    │  │
│  └─────────────────────────────────────────────────────────────────────┘  │
└───────────────────────────────────────────────────────────────────────────┘
```

#### Data Model & State

- **Product**: `id`, `slug`, `name`, `brandLine`, `department` (`skincare` | `haircare`), `category`, `pricePkr`, `discountPricePkr`, `volume`, `rating`, `reviewCount`, `stock`, `isBestSeller`, `isNewArrival`, `isTrending`, `suitableTypes` (skin/hair types), `concerns`, `keyIngredients`, `fullIngredientList`, `ingredientNotes`, `benefits`, `howToUse`, `routineTime` (`AM` | `PM` | `AM & PM` | `Weekly`), `precautions`, `images`, `modelFinish` (3D preset config).
- **Ingredient**: `id`, `name`, `origin`, `department`, `purpose`, `suitableFor`, `precautions`, `featuredProductSlugs`.
- **Order**: `id`, `orderNumber` (e.g., `AB-1042`), `userId` (nullable for guest COD/WhatsApp checkout), `customer` (`name`, `phone`, `email`), `shippingAddress` (`street`, `area`, `city`, `postalCode`, `notes`), `paymentMethod` (`cod` | `whatsapp`), `items`, `subtotalPkr`, `shippingPkr`, `discountPkr`, `couponCode`, `totalPkr`, `status` (`Confirmed` | `Processing` | `Shipped` | `Delivered`), `createdAt`.
- **Customer & Session**: `id`, `name`, `email`, `phone`, `passwordHash`, `savedAddresses`, `savedRoutines` (quiz output), `wishlistIds`, `recentlyViewedIds`.

#### Interactive Component & State Mapping

- **Catalog Filtering & Search**: Changing any category, skin/hair type, hair concern, ingredient, price ceiling, rating threshold, or sort order immediately updates the filtered product collection in URL-synced state (`useMemo` over server-hydrated catalog), with instant empty-state reset controls.
- **3D Atelier Controls**: Clicking a product silhouette (`Botanical Serum Dropper`, `Barrier Velvet Jar`, `Scalp Elixir Bottle`), toggling material finishes (`Amber Apothecary`, `Frosted Olive`, `Champagne Gold`), dragging the exploded-view slider, or picking a camera preset updates mutable Three.js targets interpolated smoothly via `THREE.MathUtils.damp` without tearing down the WebGL context.
- **Skin Type Quiz Engine**: Stepping through the 6 diagnostic prompts computes a weighted skin profile (`Oily`, `Dry`, `Combination`, `Sensitive`, `Acne-Prone`, `Normal`) and maps directly to live catalog products for Morning (Cleanser → Serum → Moisturizer → Sunscreen) and Night (Cleanser → Treatment → Moisturizer) routines, supporting local save, authenticated profile persistence, and batch cart addition.
- **Cart, Coupons & Checkout**: Adding/incrementing items persists immediately to `localStorage` and opens feedback; entering a promo code validates against `/api/coupons/validate`; submitting Cash on Delivery persists a real order via `POST /api/orders` and renders a tracked confirmation receipt (`AB-XXXX`), while selecting **Order via WhatsApp** records the intent and opens a pre-formatted `wa.me` link containing itemized products, PKR total, and Pakistan delivery details.
- **SEO & Accessibility**: Client-side view transitions dynamically update `<title>`, `<meta name="description">`, OpenGraph tags, and Schema.org `Product` JSON-LD for active products; all controls obey keyboard focus rings, reduced-motion checks, and `tabular-nums` alignment.
