import { useEffect, useRef } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { SplitText } from 'gsap/SplitText';

if (typeof window !== 'undefined') {
  gsap.registerPlugin(ScrollTrigger, SplitText);
}

const HEADLINE_TEXT = 'Where Botanical Science Meets Beautiful Skin.';
const SUPPORTING_TEXT =
  'Discover thoughtfully formulated skincare designed to nourish, restore, and enhance your natural glow.';

export function HeroHorizontalTextTicker() {
  const sectionRef = useRef<HTMLElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const primaryCopyRef = useRef<HTMLDivElement | null>(null);
  const primaryHeadingRef = useRef<HTMLHeadingElement | null>(null);
  const cloneHeading1Ref = useRef<HTMLHeadingElement | null>(null);
  const cloneHeading2Ref = useRef<HTMLHeadingElement | null>(null);
  const supportingRef = useRef<HTMLParagraphElement | null>(null);

  useEffect(() => {
    const sectionEl = sectionRef.current;
    const trackEl = trackRef.current;
    const primaryCopyEl = primaryCopyRef.current;
    const primaryHeadingEl = primaryHeadingRef.current;
    const cloneHeading1El = cloneHeading1Ref.current;
    const cloneHeading2El = cloneHeading2Ref.current;
    const supportingEl = supportingRef.current;

    if (
      !sectionEl ||
      !trackEl ||
      !primaryCopyEl ||
      !primaryHeadingEl ||
      !cloneHeading1El ||
      !cloneHeading2El
    ) {
      return;
    }

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion) {
      gsap.set(trackEl, { clearProps: 'transform' });
      if (supportingEl) gsap.set(supportingEl, { opacity: 1, y: 0 });
      return;
    }

    let cancelled = false;
    let ctx: gsap.Context | null = null;
    let splits: SplitText[] = [];
    let marqueeTl: gsap.core.Timeline | null = null;
    let floatTweens: gsap.core.Tween[] = [];
    let hasPlayedEntrance = false;
    let resizeTimer = 0;
    let lastWindowWidth = window.innerWidth;

    const cleanupAnimations = () => {
      marqueeTl?.kill();
      marqueeTl = null;
      floatTweens.forEach((t) => t.kill());
      floatTweens = [];
      ctx?.revert();
      ctx = null;
      splits.forEach((s) => s.revert());
      splits = [];
    };

    const startFloatLoops = () => {
      floatTweens.forEach((t) => t.play());
    };

    const startAllLoops = () => {
      marqueeTl?.play();
      floatTweens.forEach((t) => t.play());
    };

    const pauseAllLoops = () => {
      marqueeTl?.pause();
      floatTweens.forEach((t) => t.pause());
    };

    const initAnimation = () => {
      if (
        cancelled ||
        !sectionEl.isConnected ||
        !trackEl.isConnected ||
        !primaryCopyEl.isConnected ||
        !primaryHeadingEl.isConnected ||
        !cloneHeading1El.isConnected ||
        !cloneHeading2El.isConnected
      ) {
        return;
      }

      cleanupAnimations();

      ctx = gsap.context(() => {
        const splitPrimary = SplitText.create(primaryHeadingEl, {
          type: 'chars, words',
          tag: 'span',
          wordsClass: 'inline-block',
          charsClass: 'inline-block will-change-transform',
          aria: 'auto',
        });

        const splitClone1 = SplitText.create(cloneHeading1El, {
          type: 'chars, words',
          tag: 'span',
          wordsClass: 'inline-block',
          charsClass: 'inline-block will-change-transform',
          aria: 'hidden',
        });

        const splitClone2 = SplitText.create(cloneHeading2El, {
          type: 'chars, words',
          tag: 'span',
          wordsClass: 'inline-block',
          charsClass: 'inline-block will-change-transform',
          aria: 'hidden',
        });

        splits = [splitPrimary, splitClone1, splitClone2];

        const allChars = [...splitPrimary.chars, ...splitClone1.chars, ...splitClone2.chars];
        const copyWidth = primaryCopyEl.getBoundingClientRect().width;
        const speedPxPerSec = window.innerWidth < 640 ? 64 : 88;
        const loopDuration = Math.max(8, copyWidth / speedPxPerSec);

        // Seamless right-to-left continuous GSAP timeline (constant speed, zero jump)
        marqueeTl = gsap.timeline({
          repeat: -1,
          paused: true,
        });

        marqueeTl.fromTo(
          trackEl,
          { x: 0 },
          {
            x: -copyWidth,
            duration: loopDuration,
            ease: 'none',
          },
        );

        // Subtle continuous autonomous character wave after staggered entrance
        floatTweens = allChars.map((charEl, idx) =>
          gsap.to(charEl, {
            y: idx % 2 === 0 ? -5 : 5,
            rotation: idx % 3 === 0 ? 1.8 : -1.8,
            duration: 2.2 + (idx % 5) * 0.35,
            ease: 'sine.inOut',
            yoyo: true,
            repeat: -1,
            delay: (idx % 7) * 0.14,
            paused: true,
          }),
        );

        const playEntranceAndLoops = () => {
          if (!hasPlayedEntrance) {
            hasPlayedEntrance = true;

            gsap.fromTo(
              splitPrimary.chars,
              {
                yPercent: () => gsap.utils.random(-95, 95),
                rotation: () => gsap.utils.random(-14, 14),
                opacity: 0,
              },
              {
                yPercent: 0,
                rotation: 0,
                opacity: 1,
                duration: 0.72,
                ease: 'power3.out',
                stagger: { each: 0.012, from: 'start' },
                onComplete: startFloatLoops,
              },
            );

            [splitClone1.chars, splitClone2.chars].forEach((cloneChars) => {
              gsap.fromTo(
                cloneChars,
                {
                  yPercent: () => gsap.utils.random(-85, 85),
                  rotation: () => gsap.utils.random(-10, 10),
                  opacity: 0,
                },
                {
                  yPercent: 0,
                  rotation: 0,
                  opacity: 1,
                  duration: 0.72,
                  ease: 'power3.out',
                  stagger: { each: 0.012, from: 'start' },
                },
              );
            });

            if (supportingEl) {
              gsap.fromTo(
                supportingEl,
                { opacity: 0, y: 12 },
                { opacity: 1, y: 0, duration: 0.65, delay: 0.05, ease: 'power2.out' },
              );
            }

            marqueeTl?.play();
          } else {
            startAllLoops();
          }
        };

        const st = ScrollTrigger.create({
          trigger: sectionEl,
          start: 'top 92%',
          end: 'bottom 8%',
          onEnter: playEntranceAndLoops,
          onEnterBack: playEntranceAndLoops,
          onLeave: pauseAllLoops,
          onLeaveBack: pauseAllLoops,
        });

        // Auto-start immediately if section is already within viewport on load/resize
        if (st.isActive || sectionEl.getBoundingClientRect().top < window.innerHeight * 0.92) {
          playEntranceAndLoops();
        }
      }, sectionEl);

      ScrollTrigger.refresh();
    };

    const fontsReady = document.fonts?.ready ?? Promise.resolve();
    fontsReady.then(() => {
      if (!cancelled) {
        initAnimation();
      }
    });

    const handleResize = () => {
      const nextWidth = window.innerWidth;
      if (nextWidth === lastWindowWidth) return;
      lastWindowWidth = nextWidth;
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        if (!cancelled) {
          hasPlayedEntrance = true;
          initAnimation();
        }
      }, 180);
    };

    window.addEventListener('resize', handleResize, { passive: true });

    return () => {
      cancelled = true;
      window.clearTimeout(resizeTimer);
      window.removeEventListener('resize', handleResize);
      cleanupAnimations();
      ScrollTrigger.refresh();
    };
  }, []);

  return (
    <div className="w-full">
      <section
        ref={sectionRef}
        aria-label="Aurelia Botanica Botanical Philosophy"
        className="relative w-full overflow-hidden py-16 sm:py-24 lg:py-28 bg-gradient-to-b from-[#F4EDE0] via-[#FAF6EE] to-[#FAF6EE] border-b border-[#232620]/10 select-none"
      >
        <div className="max-w-7xl mx-auto w-full px-5 sm:px-8 lg:px-10 mb-5 sm:mb-7">
          <p className="font-sans text-xs sm:text-sm font-medium text-[#4A5D3F] tracking-wide">
            Botanical Craft · Small-Batch Skincare
          </p>
        </div>

        {/* Continuous Automatic Right-to-Left SplitText Track */}
        <div className="w-full overflow-hidden py-6 sm:py-8">
          <div ref={trackRef} className="flex items-center w-max max-w-none shrink-0 will-change-transform">
            <div ref={primaryCopyRef} className="flex items-center w-max max-w-none shrink-0">
              <h2
                ref={primaryHeadingRef}
                style={{
                  fontSize: 'clamp(2.35rem, 6vw, 5.5rem)',
                  whiteSpace: 'nowrap',
                  textWrap: 'nowrap',
                }}
                className="font-display font-semibold text-[#232620] leading-[1.1] tracking-[-0.02em] whitespace-nowrap w-max max-w-none shrink-0"
              >
                {HEADLINE_TEXT}
              </h2>
              <span
                aria-hidden="true"
                className="font-display text-3xl sm:text-5xl text-[#C5A059] mx-10 sm:mx-16 lg:mx-20 shrink-0"
              >
                ·
              </span>
            </div>

            <div aria-hidden="true" className="flex items-center w-max max-w-none shrink-0">
              <h2
                ref={cloneHeading1Ref}
                style={{
                  fontSize: 'clamp(2.35rem, 6vw, 5.5rem)',
                  whiteSpace: 'nowrap',
                  textWrap: 'nowrap',
                }}
                className="font-display font-semibold text-[#232620] leading-[1.1] tracking-[-0.02em] whitespace-nowrap w-max max-w-none shrink-0"
              >
                {HEADLINE_TEXT}
              </h2>
              <span className="font-display text-3xl sm:text-5xl text-[#C5A059] mx-10 sm:mx-16 lg:mx-20 shrink-0">
                ·
              </span>
            </div>

            <div aria-hidden="true" className="flex items-center w-max max-w-none shrink-0">
              <h2
                ref={cloneHeading2Ref}
                style={{
                  fontSize: 'clamp(2.35rem, 6vw, 5.5rem)',
                  whiteSpace: 'nowrap',
                  textWrap: 'nowrap',
                }}
                className="font-display font-semibold text-[#232620] leading-[1.1] tracking-[-0.02em] whitespace-nowrap w-max max-w-none shrink-0"
              >
                {HEADLINE_TEXT}
              </h2>
              <span className="font-display text-3xl sm:text-5xl text-[#C5A059] mx-10 sm:mx-16 lg:mx-20 shrink-0">
                ·
              </span>
            </div>
          </div>
        </div>

        <div className="max-w-7xl mx-auto w-full px-5 sm:px-8 lg:px-10 mt-6 sm:mt-8">
          <p
            ref={supportingRef}
            className="font-sans text-sm sm:text-base lg:text-lg text-[#5C6156] leading-relaxed max-w-2xl"
          >
            {SUPPORTING_TEXT}
          </p>
        </div>
      </section>
    </div>
  );
}
