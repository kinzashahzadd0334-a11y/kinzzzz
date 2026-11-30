import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import { Flip } from 'gsap/Flip';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import {
  ArrowRight,
  Check,
  Clock,
  Heart,
  Minus,
  PackageCheck,
  Plus,
  ShoppingBag,
  Sparkles,
  Star,
  X,
} from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import type { Department, Product } from '../../types/store';
import { formatPkr, getDiscountPercent, getEffectivePrice } from '../../utils/commerce';
import { SafeImage } from '../common/SafeImage';

if (typeof window !== 'undefined') {
  gsap.registerPlugin(Flip, ScrollTrigger);
}

interface ExpandingProductGalleryProps {
  products: Product[];
  department: Department;
}

export function ExpandingProductGallery({ products, department }: ExpandingProductGalleryProps) {
  const { addToCart, wishlistIds, toggleWishlist, navigate, recordRecentlyViewed } = useStore();

  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [quantity, setQuantity] = useState(1);

  const gridRef = useRef<HTMLDivElement | null>(null);
  const cardRefs = useRef<Record<string, HTMLElement | null>>({});
  const backdropRef = useRef<HTMLDivElement | null>(null);
  const modalCardRef = useRef<HTMLDivElement | null>(null);
  const modalDetailsRef = useRef<HTMLDivElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const flipStateRef = useRef<Flip.FlipState | null>(null);
  const isClosingRef = useRef(false);
  const lastTriggerRef = useRef<HTMLElement | null>(null);
  const hasAnimatedOnceRef = useRef(false);

  // Sync live product data (e.g., admin price/stock edits) while modal is open
  const activeProduct = useMemo(() => {
    if (!selectedProduct) return null;
    return products.find((p) => p.id === selectedProduct.id) || selectedProduct;
  }, [products, selectedProduct]);

  const productsSignature = useMemo(() => products.map((p) => p.id).join(','), [products]);

  // Staggered GSAP + ScrollTrigger grid entrance
  useEffect(() => {
    const gridEl = gridRef.current;
    if (!gridEl || products.length === 0) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const cards = Array.from(gridEl.querySelectorAll<HTMLElement>('.gallery-flip-card'));
    if (cards.length === 0) return;

    if (reducedMotion) {
      gsap.set(cards, { opacity: 1, y: 0, scale: 1 });
      return;
    }

    const ctx = gsap.context(() => {
      const runStagger = () => {
        gsap.fromTo(
          cards,
          { opacity: 0, y: 20, scale: 0.97 },
          {
            opacity: 1,
            y: 0,
            scale: 1,
            duration: 0.5,
            stagger: { each: 0.045, from: 'start' },
            ease: 'power3.out',
            clearProps: 'transform,opacity',
          },
        );
      };

      const isAlreadyVisible = gridEl.getBoundingClientRect().top < window.innerHeight * 0.95;
      if (hasAnimatedOnceRef.current || isAlreadyVisible) {
        hasAnimatedOnceRef.current = true;
        runStagger();
      } else {
        ScrollTrigger.create({
          trigger: gridEl,
          start: 'top 92%',
          once: true,
          onEnter: () => {
            hasAnimatedOnceRef.current = true;
            runStagger();
          },
        });
      }
    }, gridEl);

    return () => ctx.revert();
  }, [productsSignature, department, products.length]);

  const handleOpenProduct = useCallback(
    (product: Product, triggerEl?: HTMLElement | null) => {
      if (isClosingRef.current) return;
      const sourceCard = cardRefs.current[product.id];
      lastTriggerRef.current = triggerEl || sourceCard || null;

      if (sourceCard) {
        flipStateRef.current = Flip.getState(sourceCard, { props: 'borderRadius' });
      } else {
        flipStateRef.current = null;
      }

      setActiveImageIdx(0);
      setQuantity(1);
      setSelectedProduct(product);
      recordRecentlyViewed(product.slug);
    },
    [recordRecentlyViewed],
  );

  const handleCloseModal = useCallback(
    (afterClose?: () => void) => {
      if (!activeProduct || isClosingRef.current) return;
      isClosingRef.current = true;

      const sourceCard = cardRefs.current[activeProduct.id];
      const modalCard = modalCardRef.current;
      const backdrop = backdropRef.current;
      const details = modalDetailsRef.current;
      const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      const finishClose = () => {
        if (sourceCard) {
          gsap.set(sourceCard, { clearProps: 'opacity,visibility' });
        }
        isClosingRef.current = false;
        flipStateRef.current = null;
        setSelectedProduct(null);
        if (!afterClose) {
          lastTriggerRef.current?.focus({ preventScroll: true });
        }
        afterClose?.();
      };

      if (reducedMotion || !modalCard || !sourceCard) {
        finishClose();
        return;
      }

      Flip.killFlipsOf(modalCard, true);
      gsap.killTweensOf([modalCard, backdrop, details].filter(Boolean));

      const tl = gsap.timeline({ onComplete: finishClose });

      if (details) {
        tl.to(details, { opacity: 0, duration: 0.14, ease: 'power1.out' }, 0);
      }
      if (backdrop) {
        tl.to(backdrop, { opacity: 0, duration: 0.34, ease: 'power2.inOut' }, 0);
      }

      const fitVars = Flip.fit(modalCard, sourceCard, {
        scale: true,
        getVars: true,
      }) as gsap.TweenVars | null;

      if (fitVars) {
        tl.to(modalCard, { ...fitVars, duration: 0.38, ease: 'power3.inOut' }, 0);
      }

      tl.to(
        modalCard,
        {
          opacity: 0,
          duration: 0.14,
          ease: 'power1.out',
        },
        0.24,
      );
    },
    [activeProduct],
  );

  // Modal mount GSAP Flip expansion, scroll lock & Escape key
  useLayoutEffect(() => {
    if (!activeProduct) return;

    const prevBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const modalCard = modalCardRef.current;
    const backdrop = backdropRef.current;
    const details = modalDetailsRef.current;
    const sourceCard = cardRefs.current[activeProduct.id];
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        handleCloseModal();
      }
    };
    document.addEventListener('keydown', onKeyDown);

    const ctx = gsap.context(() => {
      if (sourceCard) {
        gsap.set(sourceCard, { opacity: 0.14 });
      }

      if (reducedMotion) {
        if (backdrop) gsap.set(backdrop, { opacity: 1 });
        if (modalCard) gsap.set(modalCard, { opacity: 1, clearProps: 'transform' });
        if (details) gsap.set(details, { opacity: 1, y: 0 });
        return;
      }

      if (backdrop) {
        gsap.fromTo(backdrop, { opacity: 0 }, { opacity: 1, duration: 0.34, ease: 'power2.out' });
      }

      if (modalCard && flipStateRef.current) {
        Flip.from(flipStateRef.current, {
          targets: modalCard,
          duration: 0.48,
          ease: 'power3.inOut',
          scale: true,
          clearProps: 'transform',
        });
      } else if (modalCard) {
        gsap.fromTo(
          modalCard,
          { opacity: 0, scale: 0.94, y: 16 },
          { opacity: 1, scale: 1, y: 0, duration: 0.4, ease: 'power3.out', clearProps: 'transform' },
        );
      }

      if (details) {
        gsap.fromTo(
          details,
          { opacity: 0, y: 14 },
          { opacity: 1, y: 0, duration: 0.35, delay: 0.18, ease: 'power2.out', clearProps: 'transform,opacity' },
        );
      }
    });

    closeBtnRef.current?.focus({ preventScroll: true });

    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = prevBodyOverflow;
      ctx.revert();
      if (sourceCard && !isClosingRef.current) {
        gsap.set(sourceCard, { clearProps: 'opacity,visibility' });
      }
    };
  }, [activeProduct, handleCloseModal]);

  const activeEffectivePrice = activeProduct
    ? getEffectivePrice(activeProduct.pricePkr, activeProduct.discountPricePkr)
    : 0;
  const activeDiscountPct = activeProduct
    ? getDiscountPercent(activeProduct.pricePkr, activeProduct.discountPricePkr)
    : null;
  const activeWished = activeProduct ? wishlistIds.includes(activeProduct.id) : false;

  return (
    <>
      <div
        ref={gridRef}
        className="grid grid-cols-2 md:grid-cols-2 xl:grid-cols-3 gap-3 sm:gap-6"
      >
        {products.map((product) => {
          const isWished = wishlistIds.includes(product.id);
          const effectivePrice = getEffectivePrice(product.pricePkr, product.discountPricePkr);
          const discountPct = getDiscountPercent(product.pricePkr, product.discountPricePkr);
          const isOutOfStock = product.stock <= 0;

          return (
            <article
              key={product.id}
              ref={(el) => {
                cardRefs.current[product.id] = el;
              }}
              data-flip-id={`gallery-card-${product.id}`}
              className="gallery-flip-card group relative flex flex-col bg-[#FDFBF7] border border-dashed border-[#232620]/20 hover:border-[#4A5D3F]/65 rounded-2xl overflow-hidden shadow-[0_8px_24px_-16px_rgba(35,38,32,0.16)] hover:shadow-[0_18px_40px_-18px_rgba(35,38,32,0.22)] transition-all duration-300 hover:-translate-y-1 cursor-pointer"
              onClick={(e) => handleOpenProduct(product, e.currentTarget)}
            >
              {/* Product Media */}
              <div className="relative aspect-[4/3] bg-[#F1EAE0] overflow-hidden">
                <SafeImage
                  src={product.images[0]}
                  alt={product.name}
                  fallbackTitle={product.name}
                  className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                />

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleWishlist(product.id);
                  }}
                  aria-label={isWished ? `Remove ${product.name} from wishlist` : `Add ${product.name} to wishlist`}
                  className="absolute top-2.5 right-2.5 sm:top-3 sm:right-3 w-8 h-8 sm:w-10 sm:h-10 rounded-full bg-[#FDFBF7]/92 border border-[#232620]/12 flex items-center justify-center text-[#232620] hover:bg-[#FAF6EE] transition-colors z-10 focus-visible:outline-2 focus-visible:outline-[#4A5D3F]"
                >
                  <Heart
                    className={`w-3.5 h-3.5 sm:w-4 sm:h-4 ${
                      isWished ? 'fill-[#4A5D3F] text-[#4A5D3F]' : 'text-[#232620]'
                    }`}
                    strokeWidth={1.75}
                  />
                </button>

                {discountPct ? (
                  <span className="absolute bottom-2.5 left-2.5 sm:bottom-3 sm:left-3 rounded-md bg-[#FDFBF7]/95 px-2 py-0.5 sm:px-2.5 sm:py-1 text-[10px] sm:text-[11px] font-medium text-[#4A5D3F] border border-[#C5A059]/45">
                    Save {discountPct}%
                  </span>
                ) : product.isBestSeller ? (
                  <span className="hidden sm:inline-block absolute bottom-3 left-3 rounded-md bg-[#FDFBF7]/95 px-2.5 py-1 text-[11px] font-medium text-[#232620] border border-[#232620]/12">
                    Best Seller
                  </span>
                ) : product.isNewArrival ? (
                  <span className="hidden sm:inline-block absolute bottom-3 left-3 rounded-md bg-[#FDFBF7]/95 px-2.5 py-1 text-[11px] font-medium text-[#4A5D3F] border border-[#4A5D3F]/25">
                    New Arrival
                  </span>
                ) : null}
              </div>

              {/* Card Body */}
              <div className="flex flex-1 flex-col p-3 sm:p-5 gap-1.5 sm:gap-2.5">
                <div className="flex items-center justify-between gap-2 text-[10px] sm:text-xs text-[#5C6156]">
                  <span className="truncate">{product.category}</span>
                  <span className="shrink-0 font-mono tabular-nums">{product.volume}</span>
                </div>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleOpenProduct(product, cardRefs.current[product.id]);
                  }}
                  className="text-left focus-visible:outline-2 focus-visible:outline-[#4A5D3F]"
                >
                  <h3 className="font-display text-base sm:text-xl font-semibold text-[#232620] leading-snug line-clamp-2 group-hover:text-[#4A5D3F] transition-colors">
                    {product.name}
                  </h3>
                </button>

                <p className="hidden sm:line-clamp-2 text-xs text-[#5C6156] leading-relaxed">
                  {product.subtitle}
                </p>

                <p className="hidden sm:block text-[11px] text-[#4A5D3F] truncate">
                  {product.suitableTypes.slice(0, 2).join(' · ')}
                </p>

                <div className="mt-auto pt-2 sm:pt-3 border-t border-[#232620]/8 flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-baseline gap-1.5 sm:gap-2 flex-wrap">
                      <span className="font-mono text-xs sm:text-sm font-semibold text-[#232620] tabular-nums">
                        {formatPkr(effectivePrice)}
                      </span>
                      {discountPct && (
                        <span className="font-mono text-[10px] sm:text-xs text-[#5C6156] line-through tabular-nums">
                          {formatPkr(product.pricePkr)}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1 mt-0.5 text-[10px] sm:text-xs text-[#5C6156]">
                      <Star className="w-3 h-3 sm:w-3.5 sm:h-3.5 fill-[#C5A059] text-[#C5A059] shrink-0" />
                      <span className="tabular-nums font-medium text-[#232620]">
                        {product.rating.toFixed(1)}
                      </span>
                      <span aria-hidden="true" className="hidden sm:inline">·</span>
                      <span className="hidden sm:inline tabular-nums">{product.reviewCount} reviews</span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      addToCart(product, 1, true);
                    }}
                    disabled={isOutOfStock}
                    aria-label={`Add ${product.name} to cart`}
                    className="inline-flex items-center gap-1.5 px-2.5 py-2 sm:px-3.5 sm:py-2 rounded-lg bg-[#4A5D3F] hover:bg-[#3A4A31] disabled:bg-[#5C6156]/40 text-[#FDFBF7] text-[11px] sm:text-xs font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4A5D3F]"
                  >
                    <ShoppingBag className="w-3.5 h-3.5" />
                    <span>{isOutOfStock ? 'Sold Out' : 'Add'}</span>
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {/* Expanding GSAP Flip Product Details Modal */}
      {activeProduct && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-6 lg:p-8"
          role="dialog"
          aria-modal="true"
          aria-labelledby={`modal-title-${activeProduct.id}`}
          onClick={(e) => {
            if (e.target === e.currentTarget) handleCloseModal();
          }}
        >
          {/* Backdrop Overlay */}
          <div
            ref={backdropRef}
            onClick={() => handleCloseModal()}
            aria-hidden="true"
            className="fixed inset-0 bg-[#232620]/60 backdrop-blur-[3px]"
          />

          {/* Expanded Modal Surface */}
          <div
            ref={modalCardRef}
            data-flip-id={`gallery-card-${activeProduct.id}`}
            onClick={(e) => e.stopPropagation()}
            className="relative z-10 w-full max-w-5xl max-h-[92vh] sm:max-h-[90vh] bg-[#FAF6EE] border border-[#C5A059]/35 rounded-2xl shadow-[0_32px_90px_-20px_rgba(24,26,20,0.45)] overflow-y-auto overscroll-contain grid grid-cols-1 lg:grid-cols-12"
          >
            {/* Close Button */}
            <button
              ref={closeBtnRef}
              type="button"
              onClick={() => handleCloseModal()}
              aria-label="Close product gallery modal"
              className="sticky sm:absolute top-3 right-3 ml-auto mr-3 mt-3 sm:m-0 z-30 w-11 h-11 rounded-full bg-[#FDFBF7]/95 hover:bg-[#F1EAE0] border border-[#232620]/15 text-[#232620] shadow-sm flex items-center justify-center transition-colors focus-visible:outline-2 focus-visible:outline-[#4A5D3F] lg:col-auto"
            >
              <X className="w-5 h-5" />
            </button>

            {/* Left Column: Product Photography & Quick Availability */}
            <div className="lg:col-span-5 bg-[#F1EAE0]/75 p-4 sm:p-5 lg:p-6 flex flex-col justify-between gap-3 border-b lg:border-b-0 lg:border-r border-[#232620]/10 -mt-14 sm:mt-0">
              <div className="space-y-2.5">
                <div className="relative aspect-[4/3] lg:aspect-[5/4] rounded-xl overflow-hidden bg-[#FDFBF7] border border-[#232620]/10">
                  <SafeImage
                    src={activeProduct.images[activeImageIdx] || activeProduct.images[0]}
                    alt={activeProduct.name}
                    fallbackTitle={activeProduct.name}
                    loading="eager"
                    className="w-full h-full object-cover"
                  />

                  {activeDiscountPct && (
                    <span className="absolute top-3 left-3 rounded-md bg-[#4A5D3F] text-[#FDFBF7] px-2.5 py-1 text-xs font-medium tabular-nums">
                      Save {activeDiscountPct}%
                    </span>
                  )}
                </div>

                {activeProduct.images.length > 1 && (
                  <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
                    {activeProduct.images.map((imgUrl, idx) => (
                      <button
                        key={`${activeProduct.id}-thumb-${idx}`}
                        type="button"
                        onClick={() => setActiveImageIdx(idx)}
                        aria-label={`View image ${idx + 1} of ${activeProduct.name}`}
                        className={`w-12 h-12 rounded-lg overflow-hidden border shrink-0 transition-all ${
                          activeImageIdx === idx
                            ? 'border-[#4A5D3F] ring-1 ring-[#4A5D3F]'
                            : 'border-[#232620]/12 opacity-75 hover:opacity-100'
                        }`}
                      >
                        <SafeImage src={imgUrl} alt="" className="w-full h-full object-cover" />
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Availability & Ritual Metadata */}
              <div className="space-y-1.5 pt-2.5 border-t border-[#232620]/10 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-medium text-[#232620]">
                    <PackageCheck className="w-4 h-4 text-[#4A5D3F] shrink-0" />
                    {activeProduct.stock > 5
                      ? 'In Stock · Ready to Ship'
                      : activeProduct.stock > 0
                        ? `Low Stock · Only ${activeProduct.stock} left`
                        : 'Currently Out of Stock'}
                  </span>
                  <span className="font-mono text-[#5C6156] tabular-nums">{activeProduct.volume}</span>
                </div>

                <div className="flex items-center gap-2 text-[#5C6156]">
                  <Clock className="w-3.5 h-3.5 text-[#4A5D3F] shrink-0" />
                  <span>Recommended Ritual: {activeProduct.routineTime}</span>
                </div>
              </div>
            </div>

            {/* Right Column: Complete Botanical Details & Shopping Actions */}
            <div
              ref={modalDetailsRef}
              className="lg:col-span-7 p-4 sm:p-6 lg:p-6 flex flex-col justify-between gap-3.5"
            >
              <div className="space-y-2.5">
                {/* Category & Rating */}
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#5C6156] pr-12">
                  <span className="font-medium text-[#4A5D3F]">{activeProduct.category}</span>
                  <span aria-hidden="true">·</span>
                  <span>{activeProduct.department === 'skincare' ? 'Skincare' : 'Haircare'}</span>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 text-[#232620]">
                    <Star className="w-3.5 h-3.5 fill-[#C5A059] text-[#C5A059]" />
                    <span className="font-medium tabular-nums">{activeProduct.rating.toFixed(1)}</span>
                    <span className="text-[#5C6156] tabular-nums">({activeProduct.reviewCount} reviews)</span>
                  </span>
                </div>

                {/* Title & Subtitle */}
                <div>
                  <h2
                    id={`modal-title-${activeProduct.id}`}
                    className="font-display text-2xl sm:text-3xl font-semibold text-[#232620] leading-tight pr-8"
                  >
                    {activeProduct.name}
                  </h2>
                  <p className="text-sm text-[#5C6156] mt-0.5">{activeProduct.subtitle}</p>
                </div>

                {/* Price Block */}
                <div className="flex flex-wrap items-baseline gap-3 pb-2.5 border-b border-[#232620]/10">
                  <span className="font-mono text-2xl font-semibold text-[#232620] tabular-nums">
                    {formatPkr(activeEffectivePrice)}
                  </span>
                  {activeDiscountPct && (
                    <>
                      <span className="font-mono text-sm text-[#5C6156] line-through tabular-nums">
                        {formatPkr(activeProduct.pricePkr)}
                      </span>
                      <span className="text-xs font-medium text-[#4A5D3F]">
                        Save {activeDiscountPct}%
                      </span>
                    </>
                  )}
                </div>

                {/* Description */}
                <p className="text-sm text-[#232620]/85 leading-relaxed">{activeProduct.description}</p>

                {/* Key Benefits */}
                {activeProduct.benefits.length > 0 && (
                  <div className="space-y-1.5">
                    <h3 className="text-xs font-semibold tracking-wide text-[#4A5D3F]">Key Benefits</h3>
                    <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs text-[#232620]/85">
                      {activeProduct.benefits.map((benefit, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <Check className="w-3.5 h-3.5 text-[#4A5D3F] shrink-0 mt-0.5" />
                          <span>{benefit}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Compatibility & Targeted Concerns */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2.5 border-t border-[#232620]/10 text-xs">
                  <div className="space-y-1">
                    <h3 className="font-semibold text-[#232620]">
                      {activeProduct.department === 'skincare'
                        ? 'Suitable Skin Types'
                        : 'Suitable Hair Types'}
                    </h3>
                    <p className="text-[#5C6156] leading-relaxed">
                      {activeProduct.suitableTypes.join(' · ')}
                    </p>
                  </div>

                  {activeProduct.concerns.length > 0 && (
                    <div className="space-y-1">
                      <h3 className="font-semibold text-[#232620]">
                        {activeProduct.department === 'skincare'
                          ? 'Targeted Skin Concerns'
                          : 'Hair & Scalp Concerns'}
                      </h3>
                      <p className="text-[#5C6156] leading-relaxed">
                        {activeProduct.concerns.join(' · ')}
                      </p>
                    </div>
                  )}
                </div>

                {/* Key Ingredients & Ingredient Roles */}
                <div className="space-y-1.5 pt-2.5 border-t border-[#232620]/10 text-xs">
                  <h3 className="font-semibold text-[#232620] inline-flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-[#C5A059]" />
                    <span>Key Botanical &amp; Active Ingredients</span>
                  </h3>
                  <p className="text-[#4A5D3F] font-medium">
                    {activeProduct.keyIngredients.join(' · ')}
                  </p>
                  {activeProduct.ingredientNotes.length > 0 && (
                    <ul className="space-y-1 text-[#5C6156]">
                      {activeProduct.ingredientNotes.slice(0, 3).map((note) => (
                        <li key={note.name}>
                          <span className="font-medium text-[#232620]">{note.name}:</span> {note.role}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {/* How To Use */}
                <div className="space-y-1 pt-2.5 border-t border-[#232620]/10 text-xs">
                  <h3 className="font-semibold text-[#232620]">How to Use</h3>
                  <p className="text-[#5C6156] leading-relaxed">{activeProduct.howToUse}</p>
                </div>
              </div>

              {/* Shopping Actions Bar */}
              <div className="pt-3 border-t border-[#232620]/12 space-y-2.5">
                <div className="flex flex-wrap items-center gap-3">
                  {/* Quantity Stepper */}
                  <div className="inline-flex items-center rounded-lg border border-[#232620]/18 bg-[#FDFBF7] h-11">
                    <button
                      type="button"
                      onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                      disabled={quantity <= 1}
                      aria-label="Decrease quantity"
                      className="w-10 h-full flex items-center justify-center text-[#232620] hover:bg-[#F1EAE0] disabled:opacity-40 rounded-l-lg transition-colors"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="w-9 text-center font-mono text-sm font-medium tabular-nums text-[#232620]">
                      {quantity}
                    </span>
                    <button
                      type="button"
                      onClick={() => setQuantity((q) => Math.min(Math.max(1, activeProduct.stock), q + 1))}
                      disabled={activeProduct.stock <= 0 || quantity >= activeProduct.stock}
                      aria-label="Increase quantity"
                      className="w-10 h-full flex items-center justify-center text-[#232620] hover:bg-[#F1EAE0] disabled:opacity-40 rounded-r-lg transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Add to Cart */}
                  <button
                    type="button"
                    disabled={activeProduct.stock <= 0}
                    onClick={() => {
                      const prod = activeProduct;
                      const qty = quantity;
                      handleCloseModal(() => addToCart(prod, qty, true));
                    }}
                    className="flex-1 min-w-[140px] h-11 px-5 rounded-lg bg-[#4A5D3F] hover:bg-[#3A4A31] disabled:bg-[#5C6156]/40 text-[#FDFBF7] text-xs sm:text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4A5D3F]"
                  >
                    <ShoppingBag className="w-4 h-4" />
                    <span>{activeProduct.stock > 0 ? 'Add to Cart' : 'Sold Out'}</span>
                  </button>

                  {/* Buy Now */}
                  <button
                    type="button"
                    disabled={activeProduct.stock <= 0}
                    onClick={() => {
                      const prod = activeProduct;
                      const qty = quantity;
                      handleCloseModal(() => {
                        addToCart(prod, qty, false);
                        navigate({ name: 'checkout' });
                      });
                    }}
                    className="flex-1 min-w-[120px] h-11 px-5 rounded-lg bg-[#232620] hover:bg-[#363A32] disabled:bg-[#5C6156]/40 text-[#FAF6EE] text-xs sm:text-sm font-medium inline-flex items-center justify-center gap-1.5 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4A5D3F]"
                  >
                    <span>Buy Now</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>

                {/* Secondary Actions: Wishlist & View Full Details */}
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => toggleWishlist(activeProduct.id)}
                    className={`flex-1 min-w-[140px] h-10 px-4 rounded-lg border text-xs font-medium inline-flex items-center justify-center gap-2 transition-colors ${
                      activeWished
                        ? 'bg-[#EFE2DC]/65 border-[#4A5D3F]/40 text-[#232620]'
                        : 'bg-[#FDFBF7] border-[#232620]/15 text-[#232620] hover:bg-[#F1EAE0]'
                    }`}
                  >
                    <Heart
                      className={`w-4 h-4 ${activeWished ? 'fill-[#4A5D3F] text-[#4A5D3F]' : 'text-[#232620]'}`}
                    />
                    <span>{activeWished ? 'Saved in Wishlist' : 'Add to Wishlist'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const slug = activeProduct.slug;
                      handleCloseModal(() => navigate({ name: 'product', slug }));
                    }}
                    className="flex-1 min-w-[140px] h-10 px-4 rounded-lg border border-[#232620]/15 bg-[#FDFBF7] hover:bg-[#F1EAE0] text-xs font-medium text-[#232620] inline-flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <span>View Full Details</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
