import { useCallback, useEffect, useRef, type MutableRefObject, type RefObject } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { Draggable } from 'gsap/Draggable';

if (typeof window !== 'undefined') {
  gsap.registerPlugin(ScrollTrigger, Draggable);
}

interface UseHeroCarouselGsapOptions {
  heroSectionRef: RefObject<HTMLElement | null>;
  stageRef: RefObject<HTMLDivElement | null>;
  dragProxyRef: RefObject<HTMLDivElement | null>;
  cardRefs: MutableRefObject<(HTMLDivElement | null)[]>;
  slotCount: number;
  productCount: number;
  onActiveIndexChange: (productIndex: number) => void;
  carouselVelocityRef: MutableRefObject<number>;
  scrollProgressRef: MutableRefObject<number>;
}

function wrapDelta(diff: number, total: number): number {
  if (total <= 0) return 0;
  const half = total / 2;
  return ((((diff + half) % total) + total) % total) - half;
}

function wrapPositiveIndex(value: number, total: number): number {
  if (total <= 0) return 0;
  return ((Math.round(value) % total) + total) % total;
}

export function useHeroCarouselGsap({
  heroSectionRef,
  stageRef,
  dragProxyRef,
  cardRefs,
  slotCount,
  productCount,
  onActiveIndexChange,
  carouselVelocityRef,
  scrollProgressRef,
}: UseHeroCarouselGsapOptions) {
  const stateRef = useRef({ progress: 0 });
  const prevProgressRef = useRef(0);
  const lastReportedProductIndexRef = useRef(0);
  const isHoveringRef = useRef(false);
  const isDraggingRef = useRef(false);
  const wasDraggedRef = useRef(false);

  const activeTweenRef = useRef<gsap.core.Tween | null>(null);
  const autoDelayRef = useRef<gsap.core.Tween | null>(null);
  const prefersReducedRef = useRef(false);
  const hasRevealedRef = useRef(false);
  const onActiveIndexChangeRef = useRef(onActiveIndexChange);
  onActiveIndexChangeRef.current = onActiveIndexChange;

  const getCardStride = useCallback(() => {
    const w = stageRef.current?.clientWidth || (typeof window !== 'undefined' ? window.innerWidth : 1200);
    if (w < 640) return 244;
    if (w < 1024) return 288;
    return 332;
  }, [stageRef]);

  const syncCards = useCallback(() => {
    if (slotCount <= 0 || productCount <= 0) return;
    const progress = stateRef.current.progress;
    const deltaVel = progress - prevProgressRef.current;
    prevProgressRef.current = progress;
    carouselVelocityRef.current = Math.max(-2.5, Math.min(2.5, deltaVel * 48));

    const w = stageRef.current?.clientWidth || (typeof window !== 'undefined' ? window.innerWidth : 1200);
    const stride = w < 640 ? 244 : w < 1024 ? 288 : 332;
    const isSmall = w < 640;

    for (let i = 0; i < slotCount; i++) {
      const el = cardRefs.current[i];
      if (!el) continue;

      const d = wrapDelta(i - progress, slotCount);
      const absD = Math.abs(d);

      if (absD > 3.25) {
        gsap.set(el, {
          autoAlpha: 0,
          pointerEvents: 'none',
          zIndex: 0,
        });
        continue;
      }

      const x = d * stride;
      const z = -absD * (isSmall ? 85 : 125);
      const y = absD * absD * (isSmall ? 5 : 8);
      const rotationY = Math.max(-34, Math.min(34, -d * 13.5));
      const scale = Math.max(0.7, 1 - absD * 0.135);
      const opacity = Math.max(0, 1 - Math.max(0, absD - 0.12) * 0.28);
      const zIndex = 100 - Math.round(absD * 12);

      gsap.set(el, {
        x,
        y,
        z,
        rotationY,
        scale,
        autoAlpha: opacity,
        zIndex,
        pointerEvents: absD < 2.3 ? 'auto' : 'none',
        transformPerspective: 1400,
        force3D: true,
      });
    }

    const nearestSlot = wrapPositiveIndex(progress, slotCount);
    const nextProductIndex = nearestSlot % productCount;
    if (nextProductIndex !== lastReportedProductIndexRef.current) {
      lastReportedProductIndexRef.current = nextProductIndex;
      onActiveIndexChangeRef.current(nextProductIndex);
    }
  }, [slotCount, productCount, cardRefs, stageRef, carouselVelocityRef]);

  const killAutoAndTween = useCallback(() => {
    autoDelayRef.current?.kill();
    autoDelayRef.current = null;
    activeTweenRef.current?.kill();
    activeTweenRef.current = null;
  }, []);

  const scheduleAutoAdvance = useCallback(() => {
    autoDelayRef.current?.kill();
    autoDelayRef.current = null;

    if (
      prefersReducedRef.current ||
      isHoveringRef.current ||
      isDraggingRef.current ||
      productCount <= 1
    ) {
      return;
    }

    autoDelayRef.current = gsap.delayedCall(2.8, () => {
      if (isHoveringRef.current || isDraggingRef.current || prefersReducedRef.current) return;
      const nextTarget = Math.round(stateRef.current.progress) + 1;
      activeTweenRef.current?.kill();
      activeTweenRef.current = gsap.to(stateRef.current, {
        progress: nextTarget,
        duration: 1.2,
        ease: 'power3.inOut',
        onUpdate: syncCards,
        onComplete: () => {
          carouselVelocityRef.current = 0;
          scheduleAutoAdvance();
        },
      });
    });
  }, [productCount, syncCards, carouselVelocityRef]);

  const snapToDelta = useCallback(
    (steps: number) => {
      if (slotCount <= 0) return;
      killAutoAndTween();
      const target = Math.round(stateRef.current.progress) + steps;
      activeTweenRef.current = gsap.to(stateRef.current, {
        progress: target,
        duration: 0.72,
        ease: 'power3.out',
        onUpdate: syncCards,
        onComplete: () => {
          carouselVelocityRef.current = 0;
          scheduleAutoAdvance();
        },
      });
    },
    [slotCount, killAutoAndTween, syncCards, scheduleAutoAdvance, carouselVelocityRef],
  );

  const goToProductIndex = useCallback(
    (targetProductIdx: number) => {
      if (slotCount <= 0 || productCount <= 0) return;
      killAutoAndTween();

      // Find the closest slot matching targetProductIdx to current progress
      let bestTarget = Math.round(stateRef.current.progress);
      let bestDist = Infinity;
      for (let i = 0; i < slotCount; i++) {
        if (i % productCount !== targetProductIdx) continue;
        const delta = wrapDelta(i - stateRef.current.progress, slotCount);
        if (Math.abs(delta) < Math.abs(bestDist)) {
          bestDist = delta;
          bestTarget = stateRef.current.progress + delta;
        }
      }

      activeTweenRef.current = gsap.to(stateRef.current, {
        progress: Math.round(bestTarget),
        duration: 0.75,
        ease: 'power3.out',
        onUpdate: syncCards,
        onComplete: () => {
          carouselVelocityRef.current = 0;
          scheduleAutoAdvance();
        },
      });
    },
    [slotCount, productCount, killAutoAndTween, syncCards, scheduleAutoAdvance, carouselVelocityRef],
  );

  const setHovered = useCallback(
    (hovered: boolean) => {
      isHoveringRef.current = hovered;
      if (hovered) {
        autoDelayRef.current?.kill();
        autoDelayRef.current = null;
      } else if (!isDraggingRef.current) {
        scheduleAutoAdvance();
      }
    },
    [scheduleAutoAdvance],
  );

  useEffect(() => {
    const heroEl = heroSectionRef.current;
    const stageEl = stageRef.current;
    const proxyEl = dragProxyRef.current;
    if (!heroEl || !stageEl || !proxyEl || slotCount <= 0 || productCount <= 0) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    prefersReducedRef.current = reducedMotion;

    // Initial layout positioning before paint
    stateRef.current.progress = stateRef.current.progress || 0;
    syncCards();

    let draggableInstance: Draggable[] = [];
    let scrollAnchorProgress = stateRef.current.progress;
    let lastScrollDeltaX = 0;

    const ctx = gsap.context(() => {
      // Smooth one-time editorial entrance settle (keep opacity 1 for immediate LCP/contrast)
      if (!reducedMotion && !hasRevealedRef.current) {
        hasRevealedRef.current = true;
        gsap.fromTo(
          '.hero-reveal',
          { y: 10 },
          {
            y: 0,
            duration: 0.45,
            stagger: 0.04,
            ease: 'power3.out',
            clearProps: 'transform',
          },
        );
      } else {
        gsap.set('.hero-reveal', { clearProps: 'transform,opacity' });
      }

      // Draggable touch & mouse swipe across the 3D carousel stage
      draggableInstance = Draggable.create(proxyEl, {
        type: 'x',
        trigger: stageEl,
        minimumMovement: 6,
        dragClickables: false,
        allowEventDefault: false,
        allowNativeTouchScrolling: true,
        onPress() {
          isDraggingRef.current = true;
          wasDraggedRef.current = false;
          killAutoAndTween();
          (this as unknown as { startProgress: number }).startProgress = stateRef.current.progress;
          lastScrollDeltaX = 0;
        },
        onDrag() {
          if (Math.abs(this.x) > 5) {
            wasDraggedRef.current = true;
          }
          const stride = getCardStride();
          lastScrollDeltaX = this.deltaX || 0;
          const startProg = (this as unknown as { startProgress: number }).startProgress || 0;
          stateRef.current.progress = startProg - this.x / stride;
          syncCards();
        },
        onRelease() {
          isDraggingRef.current = false;
          gsap.set(proxyEl, { x: 0 });
          const momentum = Math.max(-1.1, Math.min(1.1, -lastScrollDeltaX * 0.045));
          const target = Math.round(stateRef.current.progress + momentum);
          activeTweenRef.current?.kill();
          activeTweenRef.current = gsap.to(stateRef.current, {
            progress: target,
            duration: 0.65,
            ease: 'power3.out',
            onUpdate: syncCards,
            onComplete: () => {
              carouselVelocityRef.current = 0;
              scheduleAutoAdvance();
            },
          });
          window.setTimeout(() => {
            wasDraggedRef.current = false;
          }, 80);
        },
      });

      // Responsive ScrollTrigger pinning & scroll-controlled movement on desktop
      const mm = gsap.matchMedia();
      mm.add('(min-width: 1024px) and (prefers-reduced-motion: no-preference)', () => {
        const st = ScrollTrigger.create({
          trigger: heroEl,
          start: 'top 64px',
          end: '+=360',
          pin: true,
          pinSpacing: true,
          anticipatePin: 1,
          scrub: 0.6,
          onEnter: () => {
            scrollAnchorProgress = stateRef.current.progress;
          },
          onEnterBack: () => {
            scrollAnchorProgress = stateRef.current.progress;
          },
          onUpdate: (self) => {
            scrollProgressRef.current = self.progress;
            if (!isDraggingRef.current && self.isActive && self.progress > 0.01) {
              killAutoAndTween();
              stateRef.current.progress = scrollAnchorProgress + self.progress * 2.0;
              syncCards();
            }
          },
          onLeave: () => {
            scrollProgressRef.current = 1;
            const snapped = Math.round(stateRef.current.progress);
            gsap.to(stateRef.current, {
              progress: snapped,
              duration: 0.5,
              ease: 'power2.out',
              onUpdate: syncCards,
              onComplete: scheduleAutoAdvance,
            });
          },
          onLeaveBack: () => {
            scrollProgressRef.current = 0;
            const snapped = Math.round(stateRef.current.progress);
            gsap.to(stateRef.current, {
              progress: snapped,
              duration: 0.5,
              ease: 'power2.out',
              onUpdate: syncCards,
              onComplete: scheduleAutoAdvance,
            });
          },
        });

        return () => {
          st.kill();
        };
      });
    }, heroEl);

    const onResize = () => {
      syncCards();
      ScrollTrigger.refresh();
    };
    window.addEventListener('resize', onResize, { passive: true });

    if (!reducedMotion) {
      scheduleAutoAdvance();
    }

    return () => {
      window.removeEventListener('resize', onResize);
      killAutoAndTween();
      draggableInstance.forEach((d) => d.kill());
      ctx.revert();
    };
  }, [
    heroSectionRef,
    stageRef,
    dragProxyRef,
    slotCount,
    productCount,
    syncCards,
    getCardStride,
    killAutoAndTween,
    scheduleAutoAdvance,
    carouselVelocityRef,
    scrollProgressRef,
  ]);

  return {
    snapToDelta,
    goToProductIndex,
    setHovered,
    wasDraggedRef,
  };
}
