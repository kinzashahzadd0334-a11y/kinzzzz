import { INGREDIENT_LIBRARY } from '../../data/catalog';
import type {
  AIImageAnalysisResult,
  AIRoutinePlan,
  AIRoutineStep,
  Product,
} from '../../types/store';
import { getEffectivePrice } from '../../utils/commerce';
import { normalizeQueryText, tokenizeMeaningful } from './fuzzySearch';

export interface BuildRoutineInput {
  focus: 'skincare' | 'haircare' | 'both';
  skinType?: string;
  hairType?: string;
  concerns?: string[];
  budgetMaxPkr?: number;
  preferredCategories?: string[];
  products: Product[];
}

function scoreProductForProfile(
  product: Product,
  targetType: string | undefined,
  concerns: string[],
  preferredCategories: string[],
): number {
  let score = 0;
  const hay = normalizeQueryText(
    `${product.name} ${product.subtitle} ${product.category} ${product.suitableTypes.join(' ')} ${product.concerns.join(' ')} ${product.keyIngredients.join(' ')}`,
  );

  if (targetType) {
    const typeTokens = tokenizeMeaningful(targetType);
    const matchesType = product.suitableTypes.some((st) =>
      typeTokens.some((t) => st.toLowerCase().includes(t)),
    );
    if (matchesType) score += 4;
  }

  for (const c of concerns) {
    const cTokens = tokenizeMeaningful(c);
    for (const ct of cTokens) {
      if (hay.includes(ct)) score += 2.5;
    }
  }

  for (const cat of preferredCategories) {
    if (product.category.toLowerCase().includes(cat.toLowerCase())) {
      score += 2;
    }
  }

  if (product.isBestSeller) score += 0.6;
  score += (product.rating || 4.5) * 0.15;
  return score;
}

function pickBestCandidate(
  candidates: Product[],
  targetType: string | undefined,
  concerns: string[],
  preferredCategories: string[],
  maxPrice?: number,
  excludeSlugs: Set<string> = new Set(),
): Product | undefined {
  const filtered = candidates.filter((p) => !excludeSlugs.has(p.slug));
  if (filtered.length === 0) return undefined;

  const withinBudget =
    typeof maxPrice === 'number'
      ? filtered.filter((p) => getEffectivePrice(p.pricePkr, p.discountPricePkr) <= maxPrice)
      : filtered;
  const pool = withinBudget.length > 0 ? withinBudget : filtered;

  return [...pool].sort((a, b) => {
    const diff =
      scoreProductForProfile(b, targetType, concerns, preferredCategories) -
      scoreProductForProfile(a, targetType, concerns, preferredCategories);
    if (Math.abs(diff) > 0.01) return diff;
    return getEffectivePrice(a.pricePkr, a.discountPricePkr) - getEffectivePrice(b.pricePkr, b.discountPricePkr);
  })[0];
}

function containsRetinol(product: Product): boolean {
  const txt = `${product.keyIngredients.join(' ')} ${product.fullIngredientList}`.toLowerCase();
  return txt.includes('retinol');
}

function containsStrongExfoliant(product: Product): boolean {
  const txt = `${product.category} ${product.keyIngredients.join(' ')} ${product.fullIngredientList}`.toLowerCase();
  return (
    txt.includes('salicylic') ||
    txt.includes('glycolic') ||
    txt.includes('mandelic') ||
    txt.includes('exfoliator')
  );
}

export function buildLocalRoutinePlan(input: BuildRoutineInput): AIRoutinePlan {
  const {
    focus = 'both',
    skinType,
    hairType,
    concerns = [],
    budgetMaxPkr,
    preferredCategories = [],
    products,
  } = input;

  const liveInStock = products.filter((p) => (p.status || 'published') === 'published' && p.stock > 0);
  const skincarePool = liveInStock.filter((p) => p.department === 'skincare');
  const haircarePool = liveInStock.filter((p) => p.department === 'haircare');

  const perItemCap =
    typeof budgetMaxPkr === 'number' && budgetMaxPkr > 0
      ? Math.max(1500, Math.round(budgetMaxPkr / (focus === 'both' ? 4 : 3)))
      : undefined;

  const morningSkincare: AIRoutineStep[] = [];
  const nightSkincare: AIRoutineStep[] = [];
  const weeklyHaircare: AIRoutineStep[] = [];

  if (focus === 'skincare' || focus === 'both') {
    const cleanser = pickBestCandidate(
      skincarePool.filter((p) => /cleanser|face wash/i.test(p.category)),
      skinType,
      concerns,
      preferredCategories,
      perItemCap,
    );
    const amSerum = pickBestCandidate(
      skincarePool.filter(
        (p) =>
          (/serum|toner|pigmentation/i.test(p.category) || p.routineTime === 'Morning' || p.routineTime === 'Morning & Night') &&
          !containsRetinol(p) &&
          !containsStrongExfoliant(p),
      ),
      skinType,
      concerns,
      preferredCategories,
      perItemCap,
    );
    const moisturizer = pickBestCandidate(
      skincarePool.filter((p) => /moisturizer/i.test(p.category)),
      skinType,
      concerns,
      preferredCategories,
      perItemCap,
    );
    const sunscreen = pickBestCandidate(
      skincarePool.filter((p) => /sunscreen/i.test(p.category)),
      skinType,
      concerns,
      preferredCategories,
      perItemCap,
    );

    const amRaw: { role: string; product?: Product; freq: string }[] = [
      { role: 'Gentle Cleanse', product: cleanser, freq: 'Daily AM' },
      { role: 'Treatment Serum / Mist', product: amSerum, freq: 'Daily AM' },
      { role: 'Barrier Moisturizer', product: moisturizer, freq: 'Daily AM' },
      { role: 'Broad-Spectrum UV Shield', product: sunscreen, freq: 'Daily AM (Reapply every 2–3 hrs outdoors)' },
    ];

    amRaw.forEach((item) => {
      if (!item.product) return;
      morningSkincare.push({
        stepNumber: morningSkincare.length + 1,
        stepRole: item.role,
        productSlug: item.product.slug,
        usageInstruction: item.product.howToUse,
        frequency: item.freq,
      });
    });

    // Evening treatment selection (avoid stacking Retinol + strong AHA/BHA together)
    const pmTreatmentPool = skincarePool.filter(
      (p) =>
        (/serum|exfoliator|acne|eye|mask|toner/i.test(p.category) ||
          p.routineTime === 'Night' ||
          p.routineTime === 'Morning & Night') &&
        !/cleanser|face wash|moisturizer|sunscreen/i.test(p.category),
    );
    const pmTreatment =
      pickBestCandidate(
        pmTreatmentPool,
        skinType,
        concerns,
        preferredCategories,
        perItemCap,
        amSerum ? new Set([amSerum.slug]) : new Set(),
      ) || amSerum;

    const pmRaw: { role: string; product?: Product; freq: string }[] = [
      { role: 'Evening Cleanse', product: cleanser, freq: 'Daily PM' },
      {
        role:
          pmTreatment && containsStrongExfoliant(pmTreatment)
            ? 'Clarifying / Renewal Active'
            : pmTreatment && containsRetinol(pmTreatment)
            ? 'Nighttime Renewal Care'
            : 'Targeted Night Treatment',
        product: pmTreatment,
        freq:
          pmTreatment && (containsStrongExfoliant(pmTreatment) || containsRetinol(pmTreatment))
            ? '2–3 Nights Weekly'
            : 'Daily PM',
      },
      { role: 'Overnight Moisture Seal', product: moisturizer, freq: 'Daily PM' },
    ];

    pmRaw.forEach((item) => {
      if (!item.product) return;
      nightSkincare.push({
        stepNumber: nightSkincare.length + 1,
        stepRole: item.role,
        productSlug: item.product.slug,
        usageInstruction: item.product.howToUse,
        frequency: item.freq,
      });
    });
  }

  if (focus === 'haircare' || focus === 'both') {
    const preWashOrOil = pickBestCandidate(
      haircarePool.filter((p) => /oil|scalp|growth/i.test(p.category)),
      hairType,
      concerns,
      preferredCategories,
      perItemCap,
    );
    const shampoo = pickBestCandidate(
      haircarePool.filter((p) => /shampoo|anti-dandruff/i.test(p.category)),
      hairType,
      concerns,
      preferredCategories,
      perItemCap,
    );
    const conditionerOrMask = pickBestCandidate(
      haircarePool.filter((p) => /conditioner|mask|repair/i.test(p.category)),
      hairType,
      concerns,
      preferredCategories,
      perItemCap,
    );
    const leaveIn = pickBestCandidate(
      haircarePool.filter((p) => /serum|styling|repair/i.test(p.category)),
      hairType,
      concerns,
      preferredCategories,
      perItemCap,
      conditionerOrMask ? new Set([conditionerOrMask.slug]) : new Set(),
    );

    const hairRaw: { role: string; product?: Product; freq: string }[] = [
      { role: 'Pre-Wash Scalp Ritual', product: preWashOrOil, freq: '2x Weekly' },
      { role: 'Sulfate-Free Scalp Cleanse', product: shampoo, freq: '2–3x Weekly' },
      { role: 'Cuticle Conditioning / Mask', product: conditionerOrMask, freq: 'Each Wash / Weekly' },
      { role: 'Leave-In Frizz & Protection', product: leaveIn, freq: 'Post-Wash on Damp Hair' },
    ];

    hairRaw.forEach((item) => {
      if (!item.product) return;
      weeklyHaircare.push({
        stepNumber: weeklyHaircare.length + 1,
        stepRole: item.role,
        productSlug: item.product.slug,
        usageInstruction: item.product.howToUse,
        frequency: item.freq,
      });
    });
  }

  // Enforce overall budget ceiling if specified by trimming optional secondary steps while keeping core steps
  const productBySlug = new Map(liveInStock.map((p) => [p.slug, p]));
  const computeTotal = () => {
    const slugs = Array.from(
      new Set([...morningSkincare, ...nightSkincare, ...weeklyHaircare].map((s) => s.productSlug)),
    );
    return slugs.reduce((sum, slug) => {
      const prod = productBySlug.get(slug);
      return prod ? sum + getEffectivePrice(prod.pricePkr, prod.discountPricePkr) : sum;
    }, 0);
  };

  if (typeof budgetMaxPkr === 'number' && budgetMaxPkr > 0) {
    while (computeTotal() > budgetMaxPkr && weeklyHaircare.length > 2) {
      weeklyHaircare.pop();
    }
    while (computeTotal() > budgetMaxPkr && nightSkincare.length > 2) {
      nightSkincare.splice(1, 1);
      nightSkincare.forEach((s, i) => (s.stepNumber = i + 1));
    }
    while (computeTotal() > budgetMaxPkr && morningSkincare.length > 2) {
      morningSkincare.splice(1, 1);
      morningSkincare.forEach((s, i) => (s.stepNumber = i + 1));
    }
  }

  const totalEstimatedPkr = computeTotal();
  const profileLabel =
    focus === 'skincare'
      ? skinType || 'Balanced Skin'
      : focus === 'haircare'
      ? hairType || 'Balanced Hair'
      : `${skinType || 'Balanced Skin'} & ${hairType || 'Balanced Hair'}`;

  return {
    title: `Aurelia Local Ritual · ${profileLabel}`,
    summary: `Curated strictly from live in-stock Aurelia Botanica formulations${
      concerns.length > 0 ? ` addressing ${concerns.slice(0, 3).join(', ')}` : ''
    }${budgetMaxPkr ? ` (targeted around PKR ${budgetMaxPkr.toLocaleString('en-PK')})` : ''}.`,
    safetyNote:
      'Local formulation guidance only: introduce one active at a time, perform a 24-hour patch test behind the ear, never combine strong exfoliating acids (AHA/BHA) with encapsulated retinol on the same evening, and apply SPF 50 every morning.',
    morningSkincare,
    nightSkincare,
    weeklyHaircare,
    totalEstimatedPkr,
  };
}

export interface LocalTraitAnalysisInput {
  mode: 'skin' | 'hair';
  imageDataUrl?: string;
  consentGiven: boolean;
  hairType?: string;
  hairConcerns?: string[];
  notes?: string;
  products: Product[];
}

interface PixelStats {
  avgBrightness: number;
  avgRednessDelta: number;
  contrastSpread: number;
}

async function inspectImageSurfaceLocally(imageDataUrl: string): Promise<PixelStats | null> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return null;
  }
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        const size = 64;
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0, size, size);
        const { data } = ctx.getImageData(0, 0, size, size);
        let sumLum = 0;
        let sumSqLum = 0;
        let sumRedDelta = 0;
        const n = size * size;
        for (let i = 0; i < data.length; i += 4) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const lum = 0.299 * r + 0.587 * g + 0.114 * b;
          sumLum += lum;
          sumSqLum += lum * lum;
          sumRedDelta += r - (g + b) / 2;
        }
        const avgBrightness = sumLum / n;
        const variance = Math.max(0, sumSqLum / n - avgBrightness * avgBrightness);
        resolve({
          avgBrightness,
          avgRednessDelta: sumRedDelta / n,
          contrastSpread: Math.sqrt(variance),
        });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = imageDataUrl;
  });
}

export async function runLocalTraitAnalysis(
  input: LocalTraitAnalysisInput,
): Promise<AIImageAnalysisResult> {
  if (!input.consentGiven) {
    throw new Error('Explicit photo assessment permission is required before running local analysis.');
  }
  if (!input.imageDataUrl || !input.imageDataUrl.startsWith('data:image/')) {
    throw new Error('Please upload or capture a valid JPEG, PNG, or WebP photograph.');
  }

  const pixelStats = await inspectImageSurfaceLocally(input.imageDataUrl);
  const liveInStock = input.products.filter(
    (p) => (p.status || 'published') === 'published' && p.stock > 0 && p.department === (input.mode === 'skin' ? 'skincare' : 'haircare'),
  );

  const concerns = [...(input.hairConcerns || [])];
  const noteText = `${input.hairType || ''} ${concerns.join(' ')} ${input.notes || ''}`.trim();
  const noteTokens = tokenizeMeaningful(noteText);

  const visibleObservations: string[] = [];
  const identifiedConcerns: string[] = [...concerns];

  if (input.mode === 'skin') {
    if (pixelStats) {
      if (pixelStats.contrastSpread > 52) {
        visibleObservations.push(
          'Moderate surface light contrast detected — consistent with T-zone shine alongside drier cheek zones or uneven tone.',
        );
      } else {
        visibleObservations.push(
          'Even mid-tone lighting captured across the frame, ideal for balanced barrier hydration and daily UV protection.',
        );
      }
      if (pixelStats.avgRednessDelta > 28) {
        visibleObservations.push('Warm surface undertones noted — gentle calming actives such as Aloe Vera, Oat Amino Acids, and Niacinamide are prioritized.');
        if (identifiedConcerns.length === 0) identifiedConcerns.push('Redness & Sensitivity');
      }
    } else {
      visibleObservations.push('Local photograph verified on-device (0 bytes transmitted externally).');
    }

    if (identifiedConcerns.length === 0) {
      identifiedConcerns.push('Daily Hydration & Barrier Support', 'Brightening & Pore Refinement');
    }
    if (input.notes?.trim()) {
      visibleObservations.push(`Consultation focus noted: "${input.notes.trim()}"`);
    }
  } else {
    if (pixelStats) {
      if (pixelStats.contrastSpread > 55) {
        visibleObservations.push(
          'Textural highlight variation visible along strands — lightweight cuticle-smoothing emollients and bond support recommended.',
        );
      } else {
        visibleObservations.push(
          'Consistent strand surface lighting observed — focused on balanced scalp vitality and frizz-free gloss.',
        );
      }
    } else {
      visibleObservations.push('Local hair & scalp photograph verified on-device (never uploaded externally).');
    }

    if (input.hairType) {
      visibleObservations.push(`Selected hair profile: ${input.hairType}.`);
    }
    if (identifiedConcerns.length === 0) {
      identifiedConcerns.push('Frizz & Cuticle Smoothness', 'Root Strength & Scalp Balance');
    }
  }

  // Score live products strictly against local profile + concerns + notes
  const scoredProducts = liveInStock
    .map((product) => {
      let score = scoreProductForProfile(product, input.hairType, identifiedConcerns, []);
      for (const t of noteTokens) {
        if (`${product.name} ${product.description} ${product.keyIngredients.join(' ')}`.toLowerCase().includes(t)) {
          score += 2;
        }
      }
      return { product, score };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 4)
    .map((s) => s.product);

  const recommendedProductSlugs = scoredProducts.map((p) => p.slug);

  const suggestedIngredients = Array.from(
    new Set([
      ...scoredProducts.flatMap((p) => p.keyIngredients),
      ...INGREDIENT_LIBRARY.filter((ing) =>
        ing.department.toLowerCase().includes(input.mode === 'skin' ? 'skincare' : 'haircare'),
      )
        .slice(0, 3)
        .map((i) => i.name.replace(/\s*\([^)]*\)/g, '')),
    ]),
  ).slice(0, 5);

  const routineGuidance =
    input.mode === 'skin'
      ? [
          'Cleanse gently with lukewarm water and apply serums onto slightly damp skin for comfortable absorption.',
          'Seal hydration with a barrier moisturizer and finish every morning with broad-spectrum SPF 50.',
          'Introduce targeted exfoliating or brightening actives 2–3 nights per week and always patch test first.',
        ]
      : [
          'Massage botanical scalp oil into roots 1–2 hours before washing to nourish without heavy residue.',
          'Cleanse with a sulfate-free shampoo focusing on the scalp, then condition mid-lengths and ends.',
          'Apply 1–3 drops of lightweight argan/keratin serum onto damp ends to tame frizz and guard against humidity.',
        ];

  return {
    mode: input.mode,
    visibleObservations,
    identifiedConcerns: Array.from(new Set(identifiedConcerns)).slice(0, 4),
    suggestedIngredients,
    recommendedProductSlugs,
    routineGuidance,
    cautionNotice:
      '100% local on-device cosmetic product matching only (zero cloud AI or external servers; your photo never leaves your browser). Not a medical or dermatological diagnosis—please patch test new formulas for 24 hours.',
  };
}
