import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Box, ShoppingBag } from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import type { Product } from '../../types/store';
import { formatPkr, getDiscountPercent, getEffectivePrice } from '../../utils/commerce';
import { SafeImage } from '../common/SafeImage';
import { useHeroCarouselGsap } from './useHeroCarouselGsap';

const LEGACY_DEFAULT_TITLE = 'Quiet Luxury Rituals for Skin & Scalp';
const LEGACY_DEFAULT_SUBTITLE =
  'Cold-pressed botanical oils, barrier-loving ceramides, and clinical-grade actives in small batches—paired with 3D vessel inspection, an AI Beauty Consultant, and effortless WhatsApp or Cash on Delivery checkout.';

export function HeroShowcase() {
  const { products, navigate, addToCart, cmsContent } = useStore();

  const skincareProducts = useMemo(() => {
    const publishedSkincare = products.filter(
      (p) => p.department === 'skincare' && (!p.status || p.status === 'published'),
    );
    if (publishedSkincare.length > 0) return publishedSkincare;
    const anyPublished = products.filter((p) => !p.status || p.status === 'published');
    return anyPublished.length > 0 ? anyPublished : products;
  }, [products]);

  // Repeat items cleanly only if fewer than 7 products exist so flanking depth cards never show gaps
  const carouselSlots = useMemo(() => {
    if (skincareProducts.length === 0) return [];
    const targetMin = 7;
    const repeats =
      skincareProducts.length < targetMin
        ? Math.ceil(targetMin / skincareProducts.length)
        : 1;
    const slots: { slotKey: string; product: Product; productIndex: number }[] = [];
    for (let r = 0; r < repeats; r++) {
      skincareProducts.forEach((product, idx) => {
        slots.push({
          slotKey: `${product.id}-r${r}`,
          product,
          productIndex: idx,
        });
      });
    }
    return slots;
  }, [skincareProducts]);

  const [activeIndex, setActiveIndex] = useState(0);

  const activeProduct = skincareProducts[activeIndex] || skincareProducts[0] || null;

  const heroSectionRef = useRef<HTMLElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const dragProxyRef = useRef<HTMLDivElement | null>(null);
  const cardRefs = useRef<(HTMLDivElement | null)[]>([]);
  const carouselVelocityRef = useRef(0);
  const scrollProgressRef = useRef(0);
  const pointerRef = useRef({ x: 0, y: 0 });

  const { snapToDelta, goToProductIndex, setHovered, wasDraggedRef } = useHeroCarouselGsap({
    heroSectionRef,
    stageRef,
    dragProxyRef,
    cardRefs,
    slotCount: carouselSlots.length,
    productCount: skincareProducts.length,
    onActiveIndexChange: setActiveIndex,
    carouselVelocityRef,
    scrollProgressRef,
  });

  const handlePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const rect = heroSectionRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return;
    const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
    const ny = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
    pointerRef.current.x = Math.max(-1, Math.min(1, nx));
    pointerRef.current.y = Math.max(-1, Math.min(1, ny));
  };

  const handlePointerLeave = () => {
    pointerRef.current.x = 0;
    pointerRef.current.y = 0;
  };

  const handleExploreProducts = () => {
    const target = document.getElementById('featured-collection');
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else {
      navigate({ name: 'skincare' });
    }
  };

  const customTitle =
    cmsContent?.heroTitle && cmsContent.heroTitle !== LEGACY_DEFAULT_TITLE
      ? cmsContent.heroTitle
      : 'Discover Your Natural Glow';
  const customSubtitle =
    cmsContent?.heroSubtitle && cmsContent.heroSubtitle !== LEGACY_DEFAULT_SUBTITLE
      ? cmsContent.heroSubtitle
      : 'Thoughtfully formulated skincare for your everyday ritual.';

  const activeEffectivePrice = activeProduct
    ? getEffectivePrice(activeProduct.pricePkr, activeProduct.discountPricePkr)
    : 0;
  const activeDiscountPct = activeProduct
    ? getDiscountPercent(activeProduct.pricePkr, activeProduct.discountPricePkr)
    : null;

  return (
    <div className="w-full">
      <section
        ref={heroSectionRef}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        aria-label="Aurelia Botanica Skincare Product Showcase"
        className="relative w-full overflow-hidden border-b border-[#232620]/10 bg-gradient-to-b from-[#FAF6EE] via-[#F4EDE0] to-[#E9DFCE]"
      >
        {/* Foreground Minimal Luxury Editorial & Interactive Carousel Container */}
        <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 sm:pt-14 lg:pt-18 pb-20 sm:pb-12 flex flex-col items-center justify-between gap-8 sm:gap-12">
          {/* Centered Editorial Header */}
          <div className="text-center max-w-3xl mx-auto space-y-4">
            <p className="hero-reveal text-[11px] sm:text-xs font-semibold tracking-[0.22em] text-[#4A5D3F]">
              AURELIA BOTANICA
            </p>

            <h1 className="hero-reveal font-display text-[2.5rem] sm:text-[3.5rem] lg:text-[4.2rem] font-semibold text-[#232620] leading-[1.03] tracking-tight">
              {customTitle}
            </h1>

            <p className="hero-reveal text-sm sm:text-base lg:text-lg text-[#5C6156] max-w-xl mx-auto leading-relaxed">
              {customSubtitle}
            </p>

            <div className="hero-reveal flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => navigate({ name: 'skincare' })}
                className="px-6 py-3 rounded-lg bg-[#4A5D3F] hover:bg-[#3A4A31] text-[#FDFBF7] text-xs sm:text-sm font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4A5D3F]"
              >
                Shop Collection
              </button>
              <button
                type="button"
                onClick={handleExploreProducts}
                className="px-6 py-3 rounded-lg bg-[#FDFBF7] hover:bg-[#F1EAE0] border border-[#232620]/18 text-[#232620] text-xs sm:text-sm font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-[#4A5D3F]"
              >
                Explore Products
              </button>
              {activeProduct && (
                <button
                  type="button"
                  onClick={() => navigate({ name: 'atelier', slug: activeProduct.slug })}
                  className="hidden sm:inline-flex items-center gap-1.5 px-4 py-3 rounded-lg text-xs sm:text-sm font-medium text-[#4A5D3F] hover:text-[#232620] whitespace-nowrap shrink-0 transition-colors"
                >
                  <Box className="w-4 h-4" />
                  <span>Inspect 3D Vessel</span>
                </button>
              )}
            </div>
          </div>

          {/* Visual Centerpiece: GSAP Infinite 3D Skincare Product Carousel */}
          <div
            className="relative w-full"
            onMouseEnter={() => setHovered(true)}
            onMouseLeave={() => setHovered(false)}
            onFocusCapture={() => setHovered(true)}
            onBlurCapture={() => setHovered(false)}
          >
            {/* Previous / Next Navigation Controls */}
            <button
              type="button"
              onClick={() => snapToDelta(-1)}
              aria-label="Previous skincare product"
              className="hidden sm:flex absolute left-2 lg:left-4 top-1/2 -translate-y-1/2 z-40 w-11 h-11 rounded-full bg-[#FDFBF7] hover:bg-[#F1EAE0] border border-[#232620]/18 shadow-md items-center justify-center text-[#232620] transition-colors focus-visible:outline-2 focus-visible:outline-[#4A5D3F]"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => snapToDelta(1)}
              aria-label="Next skincare product"
              className="hidden sm:flex absolute right-2 lg:right-4 top-1/2 -translate-y-1/2 z-40 w-11 h-11 rounded-full bg-[#FDFBF7] hover:bg-[#F1EAE0] border border-[#232620]/18 shadow-md items-center justify-center text-[#232620] transition-colors focus-visible:outline-2 focus-visible:outline-[#4A5D3F]"
            >
              <ArrowRight className="w-4 h-4" />
            </button>

            {/* 3D Perspective Track */}
            <div
              ref={stageRef}
              className="relative z-10 isolate h-[346px] sm:h-[380px] w-full flex items-center justify-center touch-pan-y select-none cursor-grab active:cursor-grabbing"
            >
              {/* Invisible GSAP Draggable Proxy */}
              <div ref={dragProxyRef} aria-hidden="true" className="absolute inset-0 pointer-events-none" />

              {carouselSlots.map((slot, slotIdx) => {
                const { product, productIndex } = slot;
                const isActive = productIndex === activeIndex;
                const effectivePrice = getEffectivePrice(product.pricePkr, product.discountPricePkr);
                const discountPct = getDiscountPercent(product.pricePkr, product.discountPricePkr);
                const skinTypesText =
                  product.suitableTypes?.slice(0, 3).join(' · ') || 'All Skin Types';

                return (
                  <div
                    key={slot.slotKey}
                    ref={(el) => {
                      cardRefs.current[slotIdx] = el;
                    }}
                    onClick={() => {
                      if (wasDraggedRef.current) return;
                      if (isActive) {
                        navigate({ name: 'product', slug: product.slug });
                      } else {
                        goToProductIndex(productIndex);
                      }
                    }}
                    role="group"
                    aria-roledescription="slide"
                    aria-label={`${product.name}, ${formatPkr(effectivePrice)}`}
                    className={`absolute w-[244px] sm:w-[276px] lg:w-[304px] rounded-xl bg-[#FDFBF7] overflow-hidden cursor-pointer transition-shadow duration-200 ${
                      isActive
                        ? 'border border-[#C5A059]/65 shadow-[0_22px_50px_-18px_rgba(35,38,32,0.22)]'
                        : 'border border-[#232620]/12 shadow-[0_10px_28px_-14px_rgba(35,38,32,0.14)]'
                    }`}
                  >
                    {/* Undistorted Actual Product Photography */}
                    <div className="relative aspect-[16/11] bg-[#F1EAE0] overflow-hidden">
                      <SafeImage
                        src={product.images[0]}
                        alt={product.name}
                        fallbackTitle={product.name}
                        loading="eager"
                        draggable={false}
                        className="w-full h-full object-cover select-none"
                      />

                      {discountPct ? (
                        <span className="absolute top-2.5 left-2.5 rounded-md bg-[#FDFBF7] px-2.5 py-1 text-[11px] font-medium text-[#4A5D3F] border border-[#C5A059]/45">
                          Save {discountPct}%
                        </span>
                      ) : null}

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          addToCart(product, 1, true);
                        }}
                        disabled={product.stock <= 0}
                        aria-label={`Add ${product.name} to bag`}
                        className="absolute bottom-2.5 right-2.5 w-9 h-9 rounded-lg bg-[#FDFBF7] hover:bg-[#4A5D3F] text-[#232620] hover:text-[#FDFBF7] border border-[#232620]/15 flex items-center justify-center transition-colors"
                      >
                        <ShoppingBag className="w-4 h-4" />
                      </button>
                    </div>

                    {/* Clean Editorial Metadata */}
                    <div className="p-3.5 space-y-1">
                      <div className="flex items-center justify-between gap-2 text-[11px] text-[#5C6156]">
                        <span className="truncate font-medium">{product.category}</span>
                        <span className="shrink-0 font-mono tabular-nums">{product.volume}</span>
                      </div>

                      <h2 className="font-display text-xl font-semibold text-[#232620] leading-tight truncate">
                        {product.name}
                      </h2>

                      <p className="text-xs text-[#5C6156] line-clamp-2 leading-snug min-h-[2rem]">
                        {product.subtitle || product.description}
                      </p>

                      <p className="text-[11px] text-[#4A5D3F] truncate pt-0.5">{skinTypesText}</p>

                      <div className="pt-2 border-t border-[#232620]/8 flex items-baseline justify-between gap-2">
                        <div className="flex items-baseline gap-2">
                          <span className="font-mono text-sm font-semibold text-[#232620] tabular-nums">
                            {formatPkr(effectivePrice)}
                          </span>
                          {discountPct && (
                            <span className="font-mono text-[11px] text-[#5C6156] line-through tabular-nums">
                              {formatPkr(product.pricePkr)}
                            </span>
                          )}
                        </div>
                        <span className="text-[11px] font-medium text-[#4A5D3F]">
                          {isActive ? 'Inspect →' : 'Focus'}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Bottom Active Product Bar: Indicators · Name · Price · View Product CTA */}
          <div className="hero-reveal w-full max-w-5xl flex flex-col md:flex-row md:items-center justify-between gap-3 pt-4 border-t border-[#232620]/12">
            {/* Indicators + Mobile Prev/Next */}
            <div className="flex items-center justify-between sm:justify-start gap-3 min-w-0">
              <div className="flex sm:hidden items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => snapToDelta(-1)}
                  aria-label="Previous skincare product"
                  className="w-10 h-10 rounded-lg bg-[#FDFBF7] border border-[#232620]/15 flex items-center justify-center text-[#232620]"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => snapToDelta(1)}
                  aria-label="Next skincare product"
                  className="w-10 h-10 rounded-lg bg-[#FDFBF7] border border-[#232620]/15 flex items-center justify-center text-[#232620]"
                >
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>

              <div
                className="flex items-center gap-1.5 overflow-x-auto max-w-full py-1"
                role="tablist"
                aria-label="Skincare product indicators"
              >
                {skincareProducts.map((prod, idx) => {
                  const selected = idx === activeIndex;
                  return (
                    <button
                      key={prod.id}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      aria-label={`Select ${prod.name}`}
                      onClick={() => goToProductIndex(idx)}
                      className={`h-2 rounded-full transition-all duration-200 ${
                        selected
                          ? 'w-7 bg-[#4A5D3F]'
                          : 'w-2 bg-[#232620]/20 hover:bg-[#4A5D3F]/55'
                      }`}
                    />
                  );
                })}
              </div>

              <span className="hidden sm:inline font-mono text-xs text-[#5C6156] tabular-nums shrink-0">
                {String(activeIndex + 1).padStart(2, '0')} / {String(skincareProducts.length).padStart(2, '0')}
              </span>
            </div>

            {/* Active Product Summary + View Product CTA */}
            {activeProduct && (
              <div className="flex items-center justify-between md:justify-end gap-3 sm:gap-5 min-w-0">
                <div className="min-w-0 flex-1 md:flex-initial">
                  <p className="font-display text-lg sm:text-xl font-semibold text-[#232620] truncate">
                    {activeProduct.name}
                  </p>
                  <div className="flex items-center gap-2 text-xs text-[#5C6156] min-w-0">
                    <span className="font-mono font-semibold text-[#232620] tabular-nums shrink-0">
                      {formatPkr(activeEffectivePrice)}
                    </span>
                    {activeDiscountPct && (
                      <span className="font-mono line-through tabular-nums shrink-0">
                        {formatPkr(activeProduct.pricePkr)}
                      </span>
                    )}
                    <span aria-hidden="true" className="hidden sm:inline">·</span>
                    <span className="hidden sm:inline truncate">{activeProduct.category}</span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => navigate({ name: 'product', slug: activeProduct.slug })}
                  className="inline-flex items-center gap-2 px-4 sm:px-5 py-2.5 rounded-lg bg-[#232620] hover:bg-[#4A5D3F] text-[#FAF6EE] text-xs font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4A5D3F]"
                >
                  <span>View Product</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
