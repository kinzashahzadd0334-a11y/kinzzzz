import {
  BEAUTY_TIPS,
  HAIRCARE_CATEGORIES,
  HAIR_CONCERNS,
  HAIR_TYPES,
  INGREDIENT_LIBRARY,
  SKINCARE_CATEGORIES,
  SKIN_TYPES,
} from '../../data/catalog';
import type {
  AIAgentConfig,
  AIMemoryPreferences,
  CartItem,
  CategoryRecord,
  IngredientEntry,
  OrderRecord,
  Product,
  StoreConfig,
  WebsiteContentCMS,
} from '../../types/store';
import { getEffectivePrice } from '../../utils/commerce';
import {
  fuzzyTokenMatchScore,
  normalizeQueryText,
  scoreTokensAgainstDocument,
  tokenizeMeaningful,
} from './fuzzySearch';

export interface IndexedProductEntry {
  product: Product;
  effectivePricePkr: number;
  discountPercent: number;
  nameLower: string;
  slugLower: string;
  categoryLower: string;
  nameTokens: string[];
  categoryTokens: string[];
  tokens: string[];
  ingredientTokens: string[];
  concernTokens: string[];
  searchableText: string;
}

export interface IndexedIngredientEntry {
  ingredient: IngredientEntry;
  nameLower: string;
  tokens: string[];
  searchableText: string;
}

export interface IndexedFAQEntry {
  id: string;
  question: string;
  answer: string;
  tokens: string[];
  searchableText: string;
}

export interface LiveKnowledgeSnapshot {
  signature: string;
  products: IndexedProductEntry[];
  inStockProducts: IndexedProductEntry[];
  ingredients: IndexedIngredientEntry[];
  faqs: IndexedFAQEntry[];
  categories: CategoryRecord[];
  storeConfig: StoreConfig;
  cmsContent: WebsiteContentCMS | null;
  agentConfigs: AIAgentConfig[];
  beautyTips: typeof BEAUTY_TIPS;
}

let cachedSnapshot: LiveKnowledgeSnapshot | null = null;

function buildCatalogSignature(
  products: Product[],
  storeConfig: StoreConfig,
  cmsContent: WebsiteContentCMS | null,
  agentConfigs: AIAgentConfig[],
): string {
  const prodSig = products
    .map(
      (p) =>
        `${p.slug}:${p.status || 'published'}:${p.pricePkr}:${p.discountPricePkr || ''}:${p.stock}:${p.updatedAt || ''}:${p.name}`,
    )
    .join('|');
  const couponSig = (storeConfig.availableCoupons || []).map((c) => c.code).join(',');
  const faqSig = agentConfigs.map((a) => `${a.agentKey}:${a.enabled}:${a.updatedAt}`).join(',');
  return `${products.length}#${prodSig}#${storeConfig.shippingFeePkr}:${storeConfig.freeShippingThresholdPkr}:${couponSig}#${cmsContent?.updatedAt || ''}#${faqSig}`;
}

export function getLiveKnowledgeSnapshot(params: {
  products: Product[];
  categories?: CategoryRecord[];
  storeConfig: StoreConfig;
  cmsContent?: WebsiteContentCMS | null;
  agentConfigs?: AIAgentConfig[];
}): LiveKnowledgeSnapshot {
  const { products, categories = [], storeConfig, cmsContent = null, agentConfigs = [] } = params;
  const sig = buildCatalogSignature(products, storeConfig, cmsContent, agentConfigs);

  if (cachedSnapshot && cachedSnapshot.signature === sig) {
    return cachedSnapshot;
  }

  const published = products.filter((p) => (p.status || 'published') === 'published');

  const indexedProducts: IndexedProductEntry[] = published.map((product) => {
    const effectivePricePkr = getEffectivePrice(product.pricePkr, product.discountPricePkr);
    const discountPercent =
      product.discountPricePkr && product.discountPricePkr < product.pricePkr
        ? Math.round(((product.pricePkr - product.discountPricePkr) / product.pricePkr) * 100)
        : 0;

    const ingredientText = [
      ...product.keyIngredients,
      product.fullIngredientList,
      ...product.ingredientNotes.map((n) => `${n.name} ${n.role}`),
    ].join(' ');

    const concernText = [...product.concerns, ...product.suitableTypes].join(' ');
    const fullText = [
      product.name,
      product.subtitle,
      product.brandLine,
      product.department,
      product.category,
      product.description,
      product.benefits.join(' '),
      product.howToUse,
      concernText,
      ingredientText,
    ].join(' ');

    return {
      product,
      effectivePricePkr,
      discountPercent,
      nameLower: product.name.toLowerCase(),
      slugLower: product.slug.toLowerCase(),
      categoryLower: product.category.toLowerCase(),
      nameTokens: tokenizeMeaningful(product.name),
      categoryTokens: tokenizeMeaningful(`${product.category} ${product.department}`),
      tokens: tokenizeMeaningful(fullText),
      ingredientTokens: tokenizeMeaningful(ingredientText),
      concernTokens: tokenizeMeaningful(concernText),
      searchableText: normalizeQueryText(fullText),
    };
  });

  const indexedIngredients: IndexedIngredientEntry[] = INGREDIENT_LIBRARY.map((ingredient) => {
    const text = [
      ingredient.name,
      ingredient.categoryLabel,
      ingredient.origin,
      ingredient.department,
      ingredient.summary,
      ingredient.cosmeticPurpose,
      ingredient.suitableFor.join(' '),
    ].join(' ');
    return {
      ingredient,
      nameLower: ingredient.name.toLowerCase(),
      tokens: tokenizeMeaningful(text),
      searchableText: normalizeQueryText(text),
    };
  });

  const mergedFaqs: IndexedFAQEntry[] = [];
  for (const faq of cmsContent?.faqs || []) {
    mergedFaqs.push({
      id: faq.id,
      question: faq.question,
      answer: faq.answer,
      tokens: tokenizeMeaningful(`${faq.question} ${faq.answer}`),
      searchableText: normalizeQueryText(`${faq.question} ${faq.answer}`),
    });
  }
  for (const agent of agentConfigs) {
    for (const faq of agent.faqKnowledge || []) {
      mergedFaqs.push({
        id: `${agent.agentKey}-${faq.id}`,
        question: faq.question,
        answer: faq.answer,
        tokens: tokenizeMeaningful(`${faq.question} ${faq.answer}`),
        searchableText: normalizeQueryText(`${faq.question} ${faq.answer}`),
      });
    }
  }

  cachedSnapshot = {
    signature: sig,
    products: indexedProducts,
    inStockProducts: indexedProducts.filter((e) => e.product.stock > 0),
    ingredients: indexedIngredients,
    faqs: mergedFaqs,
    categories,
    storeConfig,
    cmsContent,
    agentConfigs,
    beautyTips: BEAUTY_TIPS,
  };

  return cachedSnapshot;
}

export function clearKnowledgeCache() {
  cachedSnapshot = null;
}

export function findMatchingProducts(
  snapshot: LiveKnowledgeSnapshot,
  query: string,
  options?: {
    department?: 'skincare' | 'haircare';
    category?: string;
    minPricePkr?: number;
    maxPricePkr?: number;
    inStockOnly?: boolean;
    limit?: number;
  },
): { entry: IndexedProductEntry; score: number }[] {
  const queryTokens = tokenizeMeaningful(query);
  const normalizedQuery = normalizeQueryText(query);

  let pool = options?.inStockOnly ? snapshot.inStockProducts : snapshot.products;
  if (options?.department) {
    pool = pool.filter((e) => e.product.department === options.department);
  }
  if (options?.category) {
    const catLower = options.category.toLowerCase();
    pool = pool.filter((e) => e.categoryLower === catLower || e.categoryLower.includes(catLower));
  }
  if (typeof options?.minPricePkr === 'number') {
    pool = pool.filter((e) => e.effectivePricePkr >= options.minPricePkr!);
  }
  if (typeof options?.maxPricePkr === 'number') {
    pool = pool.filter((e) => e.effectivePricePkr <= options.maxPricePkr!);
  }

  const bestFieldFuzzy = (qt: string, fieldTokens: string[]): number => {
    let best = 0;
    for (const ft of fieldTokens) {
      const s = fuzzyTokenMatchScore(qt, ft);
      if (s > best) best = s;
      if (best === 1) break;
    }
    return best >= 0.72 ? best : 0;
  };

  const scored = pool
    .map((entry) => {
      let rawScore = scoreTokensAgainstDocument(queryTokens, entry.tokens, entry.searchableText, normalizedQuery);
      for (const qt of queryTokens) {
        const nameMatch = entry.nameTokens.includes(qt) ? 1 : bestFieldFuzzy(qt, entry.nameTokens);
        const catMatch = entry.categoryTokens.includes(qt) ? 1 : bestFieldFuzzy(qt, entry.categoryTokens);
        const ingMatch = entry.ingredientTokens.includes(qt) ? 1 : bestFieldFuzzy(qt, entry.ingredientTokens);
        const conMatch = entry.concernTokens.includes(qt) ? 1 : bestFieldFuzzy(qt, entry.concernTokens);
        rawScore += nameMatch * 1.8 + catMatch * 1.4 + ingMatch * 1.2 + conMatch * 1.1;
      }
      const sortScore = rawScore + (entry.product.isBestSeller ? 0.12 : 0);
      return { entry, rawScore, score: sortScore };
    })
    .filter((item) => (queryTokens.length === 0 ? true : item.rawScore >= 1.15))
    .sort((a, b) => b.score - a.score || b.entry.product.rating - a.entry.product.rating)
    .map(({ entry, score }) => ({ entry, score }));

  return scored.slice(0, options?.limit ?? 12);
}

export function findMatchingIngredient(
  snapshot: LiveKnowledgeSnapshot,
  query: string,
): IndexedIngredientEntry | null {
  const queryTokens = tokenizeMeaningful(query);
  const normalizedQuery = normalizeQueryText(query);
  let best: { item: IndexedIngredientEntry; score: number } | null = null;

  for (const item of snapshot.ingredients) {
    const baseName = item.nameLower.replace(/\s*\([^)]*\)/g, '').trim();
    const nameTokens = tokenizeMeaningful(`${item.ingredient.name} ${item.ingredient.id.replace(/-/g, ' ')}`);
    const hasNameTokenMatch = queryTokens.some((qt) =>
      nameTokens.some((nt) => nt === qt || nt.startsWith(qt) || (qt.length >= 4 && nt.includes(qt))),
    );
    const hasExactNamePhrase =
      normalizedQuery.includes(baseName) || normalizedQuery.includes(item.ingredient.id.replace(/-/g, ' '));
    if (!hasNameTokenMatch && !hasExactNamePhrase) continue;

    let score = scoreTokensAgainstDocument(queryTokens, item.tokens, item.searchableText, normalizedQuery);
    if (hasExactNamePhrase) {
      score += 4;
    }
    if (score >= 1.2 && (!best || score > best.score)) {
      best = { item, score };
    }
  }
  return best ? best.item : null;
}

export function findProductsContainingIngredient(
  snapshot: LiveKnowledgeSnapshot,
  ingredientQuery: string,
): IndexedProductEntry[] {
  const normIng = normalizeQueryText(ingredientQuery);
  const ingTokens = tokenizeMeaningful(ingredientQuery).filter(
    (t) => !['contain', 'contains', 'ingredient', 'ingredients', 'products', 'which', 'made', 'with'].includes(t),
  );
  const targetTokens = ingTokens.length > 0 ? ingTokens : tokenizeMeaningful(normIng);
  if (targetTokens.length === 0) return [];

  return snapshot.products
    .filter((entry) => {
      const keyJoined = entry.product.keyIngredients.join(' ').toLowerCase();
      const fullJoined = `${keyJoined} ${entry.product.fullIngredientList.toLowerCase()}`;
      return targetTokens.some((t) => fullJoined.includes(t) || entry.ingredientTokens.includes(t));
    })
    .sort((a, b) => b.product.rating - a.product.rating);
}

export function findMatchingFAQ(snapshot: LiveKnowledgeSnapshot, query: string): IndexedFAQEntry | null {
  const tokens = tokenizeMeaningful(query);
  if (tokens.length === 0) return null;
  const norm = normalizeQueryText(query);
  let best: { entry: IndexedFAQEntry; score: number } | null = null;
  for (const entry of snapshot.faqs) {
    const score = scoreTokensAgainstDocument(tokens, entry.tokens, entry.searchableText, norm);
    if (score >= 1.6 && (!best || score > best.score)) {
      best = { entry, score };
    }
  }
  return best ? best.entry : null;
}

export const CATALOG_TAXONOMY = {
  skincareCategories: SKINCARE_CATEGORIES,
  haircareCategories: HAIRCARE_CATEGORIES,
  skinTypes: SKIN_TYPES,
  hairTypes: HAIR_TYPES,
  hairConcerns: HAIR_CONCERNS,
};

export interface LiveWebsiteContext {
  products: Product[];
  categories?: CategoryRecord[];
  storeConfig: StoreConfig;
  cmsContent?: WebsiteContentCMS | null;
  cart: CartItem[];
  orders?: OrderRecord[];
  agentConfigs?: AIAgentConfig[];
  aiMemory?: AIMemoryPreferences;
}
