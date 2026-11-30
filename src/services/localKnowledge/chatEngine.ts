import type { CartActionCommand } from '../../context/StoreContext';
import type {
  AIAgentConfig,
  AILanguagePref,
  AIMemoryPreferences,
  AIRoutinePlan,
  AIWhatsAppDraft,
  CartItem,
  CategoryRecord,
  CustomerProfile,
  OrderRecord,
  Product,
  StoreConfig,
  WebsiteContentCMS,
} from '../../types/store';
import { formatPkr } from '../../utils/commerce';
import {
  detectQueryLanguage,
  normalizeQueryText,
  parsePriceFilterIntent,
  tokenizeMeaningful,
  type ResolvedLanguage,
} from './fuzzySearch';
import {
  findMatchingFAQ,
  findMatchingIngredient,
  findMatchingProducts,
  findProductsContainingIngredient,
  getLiveKnowledgeSnapshot,
  type IndexedProductEntry,
  type LiveKnowledgeSnapshot,
} from './knowledgeBase';
import { buildLocalRoutinePlan } from './routineBuilder';

export interface LocalChatContext {
  lastProductSlugs: string[];
  lastCategory?: string;
  lastDepartment?: 'skincare' | 'haircare';
  selectedProductSlug?: string;
  lastIntent?: string;
  consultationStage?: 'awaiting_skin_type' | 'awaiting_hair_type' | null;
  consultationDepartment?: 'skincare' | 'haircare' | 'both';
}

export const INITIAL_LOCAL_CHAT_CONTEXT: LocalChatContext = {
  lastProductSlugs: [],
};

export interface LocalChatQueryInput {
  query: string;
  languagePref?: AILanguagePref;
  context?: LocalChatContext;
  products: Product[];
  categories?: CategoryRecord[];
  storeConfig: StoreConfig;
  cmsContent?: WebsiteContentCMS | null;
  cart: CartItem[];
  orders?: OrderRecord[];
  customer?: CustomerProfile | null;
  agentConfigs?: AIAgentConfig[];
  aiMemory?: AIMemoryPreferences;
}

export interface LocalChatResponse {
  text: string;
  language: ResolvedLanguage;
  recommendedSlugs: string[];
  cartActions: CartActionCommand[];
  routinePlan?: AIRoutinePlan;
  whatsappDraft?: AIWhatsAppDraft;
  suggestions: string[];
  nextContext: LocalChatContext;
}

function formatPriceTag(entry: IndexedProductEntry): string {
  const { product, effectivePricePkr, discountPercent } = entry;
  if (discountPercent > 0) {
    return `${formatPkr(effectivePricePkr)} (was ${formatPkr(product.pricePkr)}, ${discountPercent}% off)`;
  }
  return formatPkr(effectivePricePkr);
}

function stockBadgeText(product: Product, lang: ResolvedLanguage): string {
  if (product.stock <= 0) {
    if (lang === 'urdu') return 'فی الحال دستیاب نہیں (Out of Stock)';
    if (lang === 'roman_urdu') return 'Filhaal out of stock hai';
    return 'Currently out of stock';
  }
  if (lang === 'urdu') return `اسٹاک میں موجود (${product.stock} عدد)`;
  if (lang === 'roman_urdu') return `In stock (${product.stock} available)`;
  return `In stock (${product.stock} available)`;
}

function detectCategoryFromQuery(norm: string, snapshot: LiveKnowledgeSnapshot): { category?: string; department?: 'skincare' | 'haircare' } {
  const categoryAliases: { regex: RegExp; category: string; department: 'skincare' | 'haircare' }[] = [
    { regex: /\b(moisturizer|moisturizers|cream|creams|lotion|barrier cream)\b/i, category: 'Moisturizers', department: 'skincare' },
    { regex: /\b(cleanser|cleansers|face wash|gel cleanser)\b/i, category: 'Face Wash & Cleansers', department: 'skincare' },
    { regex: /\b(sunscreen|sunscreens|spf|sunblock|sun protection)\b/i, category: 'Sunscreens', department: 'skincare' },
    { regex: /\b(toner|toners|mist)\b/i, category: 'Toners', department: 'skincare' },
    { regex: /\b(face mask|face masks|clay mask|detox mask)\b/i, category: 'Face Masks', department: 'skincare' },
    { regex: /\b(exfoliator|exfoliators|aha|bha|peel|mandelic)\b/i, category: 'Exfoliators', department: 'skincare' },
    { regex: /\b(eye care|eye serum|under eye|under-eye|caffeine eye)\b/i, category: 'Eye Care', department: 'skincare' },
    { regex: /\b(acne care|blemish|pimple|breakouts)\b/i, category: 'Acne Care', department: 'skincare' },
    { regex: /\b(pigmentation care|dark spots|brightening)\b/i, category: 'Pigmentation Care', department: 'skincare' },
    { regex: /\b(hair oil|hair oils|scalp oil|amla|rosemary oil)\b/i, category: 'Hair Oils', department: 'haircare' },
    { regex: /\b(shampoo|shampoos)\b/i, category: 'Shampoos', department: 'haircare' },
    { regex: /\b(conditioner|conditioners)\b/i, category: 'Conditioners', department: 'haircare' },
    { regex: /\b(hair serum|hair serums|frizz serum)\b/i, category: 'Hair Serums', department: 'haircare' },
    { regex: /\b(hair mask|hair masks|deep repair mask)\b/i, category: 'Hair Masks', department: 'haircare' },
    { regex: /\b(hair growth|density tonic|hair fall|thinning)\b/i, category: 'Hair Growth Care', department: 'haircare' },
    { regex: /\b(anti-dandruff|dandruff)\b/i, category: 'Anti-Dandruff Products', department: 'haircare' },
    { regex: /\b(scalp treatment|scalp scrub|scalp)\b/i, category: 'Scalp Treatments', department: 'haircare' },
    { regex: /\b(curl cream|styling)\b/i, category: 'Hair Styling Products', department: 'haircare' },
    { regex: /\b(hair repair|protein mist|bond)\b/i, category: 'Hair Repair Products', department: 'haircare' },
    { regex: /\b(serum|serums)\b/i, category: 'Serums', department: 'skincare' },
  ];

  for (const alias of categoryAliases) {
    if (alias.regex.test(norm)) {
      return { category: alias.category, department: alias.department };
    }
  }

  for (const cat of snapshot.categories) {
    if (norm.includes(cat.name.toLowerCase())) {
      return { category: cat.name, department: cat.department };
    }
  }

  if (/\b(haircare|hair care|hair|scalp|shampoo|conditioner|frizz|dandruff|hair fall)\b/i.test(norm)) {
    return { department: 'haircare' };
  }
  if (/\b(skincare|skin care|skin|face|facial|pore|pores|glow)\b/i.test(norm)) {
    return { department: 'skincare' };
  }
  return {};
}

function extractSkinTypeFromText(norm: string): string | undefined {
  if (/\boily\b/i.test(norm)) return 'Oily Skin';
  if (/\bdry\b/i.test(norm) && !/\bdry hair\b|\bdry scalp\b/i.test(norm)) return 'Dry Skin';
  if (/\bcombination|combo\b/i.test(norm)) return 'Combination Skin';
  if (/\bsensitive\b/i.test(norm)) return 'Sensitive Skin';
  if (/\bacne\b/i.test(norm)) return 'Acne-Prone Skin';
  if (/\bnormal\b/i.test(norm) && !/\bnormal hair\b/i.test(norm)) return 'Normal Skin';
  return undefined;
}

function extractHairTypeFromText(norm: string): string | undefined {
  if (/\bfrizzy\b/i.test(norm)) return 'Frizzy Hair';
  if (/\bdamaged\b/i.test(norm)) return 'Damaged Hair';
  if (/\bcurly\b/i.test(norm)) return 'Curly Hair';
  if (/\bwavy\b/i.test(norm)) return 'Wavy Hair';
  if (/\bstraight\b/i.test(norm)) return 'Straight Hair';
  if (/\bdry hair\b/i.test(norm)) return 'Dry Hair';
  if (/\boily hair\b/i.test(norm)) return 'Oily Hair';
  if (/\bnormal hair\b/i.test(norm)) return 'Normal Hair';
  return undefined;
}

function extractConcernsFromText(norm: string): string[] {
  const found: string[] = [];
  if (/\bacne|breakout|pimple|blemish\b/i.test(norm)) found.push('Acne & Breakouts');
  if (/\bpigmentation|dark spot|spot|dull|brighten|glow\b/i.test(norm)) found.push('Dark Spots & Pigmentation');
  if (/\bhydrat|dry|dehydrat|moisture\b/i.test(norm)) found.push('Dehydration & Dryness');
  if (/\bredness|sensitive|calm|soothe\b/i.test(norm)) found.push('Redness & Sensitivity');
  if (/\bhair fall|thinning|hair loss|root\b/i.test(norm)) found.push('Hair Fall & Thinning');
  if (/\bdandruff|flak|itchy scalp\b/i.test(norm)) found.push('Dandruff & Flaking');
  if (/\bfrizz|split end|flyaway\b/i.test(norm)) found.push('Frizz & Split Ends');
  if (/\bdamage|heat|color|protein\b/i.test(norm)) found.push('Heat / Color Damage');
  return found;
}

function resolveContextTargetProduct(
  rawQuery: string,
  norm: string,
  snapshot: LiveKnowledgeSnapshot,
  context: LocalChatContext,
): IndexedProductEntry | null {
  // Prefer direct explicit product match from query first
  const direct = findMatchingProducts(snapshot, rawQuery, { limit: 3 });
  if (direct.length > 0 && direct[0].score >= 2.2) {
    return direct[0].entry;
  }

  // Referential pronouns or zero explicit product tokens -> resolve from session context
  const isReferential = /\b(it|its|this|that|selected|above|is\s+product|is\s+mein|iski|iska)\b|اس/i.test(norm);
  if (isReferential || direct.length === 0 || (direct[0]?.score ?? 0) < 0.7) {
    const slug = context.selectedProductSlug || context.lastProductSlugs[0];
    if (slug) {
      const found = snapshot.products.find((p) => p.product.slug === slug);
      if (found) return found;
    }
  }

  return direct[0] && direct[0].score >= 0.7 ? direct[0].entry : null;
}

function buildWhatsAppDraftFromCart(
  cart: CartItem[],
  storeConfig: StoreConfig,
  customer?: CustomerProfile | null,
): AIWhatsAppDraft {
  const subtotal = cart.reduce((sum, item) => sum + item.pricePkr * item.quantity, 0);
  const shipping = subtotal >= storeConfig.freeShippingThresholdPkr || subtotal === 0 ? 0 : storeConfig.shippingFeePkr;
  const total = subtotal + shipping;
  const phone = (storeConfig.whatsappNumber || '923001234567').replace(/[^\d]/g, '');

  const lines = [
    `Hello ${storeConfig.brandName} Concierge, I would like to confirm my order:`,
    ...(customer?.name ? [`Customer: ${customer.name}`] : []),
    ...cart.map((item, idx) => `${idx + 1}. ${item.name} (${item.volume}) × ${item.quantity} = ${formatPkr(item.pricePkr * item.quantity)}`),
    `Subtotal: ${formatPkr(subtotal)}`,
    `Shipping: ${shipping === 0 ? 'FREE' : formatPkr(shipping)}`,
    `Estimated Total: ${formatPkr(total)}`,
  ];
  const summaryText = lines.join('\n');
  return {
    summaryText,
    whatsappUrl: `https://wa.me/${phone}?text=${encodeURIComponent(summaryText)}`,
    totalPkr: total,
    requiresConfirmation: true,
  };
}

export function processLocalChatQuery(input: LocalChatQueryInput): LocalChatResponse {
  const rawQuery = input.query.trim();
  const prevContext = input.context || INITIAL_LOCAL_CHAT_CONTEXT;
  const lang = detectQueryLanguage(rawQuery, input.languagePref || 'auto');
  const norm = normalizeQueryText(rawQuery);
  const snapshot = getLiveKnowledgeSnapshot({
    products: input.products,
    categories: input.categories,
    storeConfig: input.storeConfig,
    cmsContent: input.cmsContent,
    agentConfigs: input.agentConfigs,
  });

  // Check if beauty_expert agent is disabled by admin
  const primaryAgent = snapshot.agentConfigs.find((a) => a.agentKey === 'beauty_expert');
  if (primaryAgent && !primaryAgent.enabled) {
    return {
      language: lang,
      text: `Our automated consultation assistant is currently paused by the ${snapshot.storeConfig.brandName} team. You can still browse all products or reach us directly on WhatsApp (${snapshot.storeConfig.whatsappNumber}).`,
      recommendedSlugs: [],
      cartActions: [],
      suggestions: ['Show shipping policy', 'Show contact info'],
      nextContext: prevContext,
    };
  }

  const priceIntent = parsePriceFilterIntent(rawQuery);
  const catScope = detectCategoryFromQuery(norm, snapshot);
  const skinTypeDetected = extractSkinTypeFromText(norm);
  const hairTypeDetected = extractHairTypeFromText(norm);
  const concernsDetected = extractConcernsFromText(norm);

  // ---------------------------------------------------------------------------
  // 1. GREETINGS
  // ---------------------------------------------------------------------------
  if (/^(hi|hello|hey|salam|assalam|assalamualaikum|aoa|helo|hy|السلام عليكم)[\s!?.]*$/i.test(rawQuery)) {
    const text =
      lang === 'urdu'
        ? `وعلیکم السلام! ${snapshot.storeConfig.brandName} میں خوش آمدید۔ میں آپ کا آف لائن اسکن کیئر اور ہیئر کیئر مشیر ہوں۔ آپ مجھ سے مصنوعات کی قیمتیں، اجزاء، اسکن روٹین، یا شپنگ معلومات پوچھ سکتے ہیں۔`
        : lang === 'roman_urdu'
        ? `Assalam-o-Alaikum! ${snapshot.storeConfig.brandName} mein khush amdeed. Main aap ko products, PKR prices, ingredients, skin/hair routine aur delivery policy ke baray mein fori madad kar sakta hoon.`
        : `Welcome to ${snapshot.storeConfig.brandName}. I am your offline botanical Skincare & Haircare Specialist. Ask me about live product prices, key ingredients, PKR budget picks, cart details, shipping policies, or a tailored routine.`;
    return {
      text,
      language: lang,
      recommendedSlugs: [],
      cartActions: [],
      suggestions: [
        'Show me all skincare products',
        'Which products contain Niacinamide?',
        'Build me a skincare routine',
        'What is your shipping policy?',
      ],
      nextContext: prevContext,
    };
  }

  // ---------------------------------------------------------------------------
  // 2. FOLLOW-UP TO INTERACTIVE CONSULTATION STAGE
  // ---------------------------------------------------------------------------
  if (prevContext.consultationStage === 'awaiting_skin_type' && skinTypeDetected) {
    const plan = buildLocalRoutinePlan({
      focus: prevContext.consultationDepartment || 'skincare',
      skinType: skinTypeDetected,
      hairType: input.aiMemory?.hairType,
      concerns: concernsDetected.length > 0 ? concernsDetected : input.aiMemory?.concerns || [],
      budgetMaxPkr: priceIntent.maxPricePkr || input.aiMemory?.budgetMaxPkr,
      products: input.products,
    });
    const slugs = Array.from(
      new Set([
        ...plan.morningSkincare.map((s) => s.productSlug),
        ...plan.nightSkincare.map((s) => s.productSlug),
        ...plan.weeklyHaircare.map((s) => s.productSlug),
      ]),
    );
    const text =
      lang === 'roman_urdu'
        ? `${skinTypeDetected} ke liye aap ka Morning aur Night Skincare routine neechay tayar hai (Total: ${formatPkr(plan.totalEstimatedPkr)}). Sabhi products live stock se liye gaye hain.`
        : lang === 'urdu'
        ? `${skinTypeDetected} کے لیے آپ کا مکمل صبح اور رات کا اسکن کیئر روٹین نیچے تیار ہے (کل قیمت: ${formatPkr(plan.totalEstimatedPkr)})۔`
        : `Here is your personalized Morning & Evening routine tailored for **${skinTypeDetected}** using live in-stock ${snapshot.storeConfig.brandName} formulations (Estimated total: ${formatPkr(plan.totalEstimatedPkr)}).`;
    return {
      text,
      language: lang,
      recommendedSlugs: slugs.slice(0, 6),
      cartActions: [],
      routinePlan: plan,
      suggestions: ['Which one is cheapest?', 'Show me moisturizers', 'What is in my shopping bag?'],
      nextContext: {
        ...prevContext,
        consultationStage: null,
        lastProductSlugs: slugs,
        lastIntent: 'routine_build',
      },
    };
  }

  if (prevContext.consultationStage === 'awaiting_hair_type' && (hairTypeDetected || concernsDetected.length > 0)) {
    const plan = buildLocalRoutinePlan({
      focus: 'haircare',
      hairType: hairTypeDetected || 'Damaged Hair',
      concerns: concernsDetected,
      budgetMaxPkr: priceIntent.maxPricePkr,
      products: input.products,
    });
    const slugs = plan.weeklyHaircare.map((s) => s.productSlug);
    return {
      text:
        lang === 'roman_urdu'
          ? `Aap ke hair profile ke mutabiq Weekly Haircare ritual neechay tayar hai (Total: ${formatPkr(plan.totalEstimatedPkr)}).`
          : `Here is your tailored Weekly Haircare ritual built from live in-stock formulas (Total: ${formatPkr(plan.totalEstimatedPkr)}).`,
      language: lang,
      recommendedSlugs: slugs,
      cartActions: [],
      routinePlan: plan,
      suggestions: ['Haircare products under PKR 2,000', 'Show me its ingredients'],
      nextContext: {
        ...prevContext,
        consultationStage: null,
        lastProductSlugs: slugs,
        lastDepartment: 'haircare',
        lastIntent: 'routine_build',
      },
    };
  }

  // ---------------------------------------------------------------------------
  // 3. SHOPPING BAG / CART INSPECTION & WHATSAPP ORDER SUMMARY
  // ---------------------------------------------------------------------------
  const isWhatsappQuery = /\b(whatsapp|wa\.me|whatsapp\s+order|order\s+summary)\b/i.test(norm);
  if (isWhatsappQuery) {
    if (input.cart.length === 0) {
      return {
        text:
          lang === 'roman_urdu'
            ? 'Aap ka shopping bag abhi khali hai. Pehle koi product bag mein add karein, phir main fori WhatsApp order summary bana doonga.'
            : lang === 'urdu'
            ? 'آپ کا شاپنگ بیگ اس وقت خالی ہے۔ پہلے کوئی پروڈکٹ شامل کریں تاکہ واٹس ایپ آرڈر کا خلاصہ تیار کیا جا سکے۔'
            : 'Your shopping bag is currently empty. Add at least one product to your bag first, and I will prepare a live WhatsApp concierge summary.',
        language: lang,
        recommendedSlugs: [],
        cartActions: [],
        suggestions: ['Show me best sellers', 'Show me skincare under PKR 2,500'],
        nextContext: { ...prevContext, lastIntent: 'whatsapp_empty' },
      };
    }
    const draft = buildWhatsAppDraftFromCart(input.cart, snapshot.storeConfig, input.customer);
    return {
      text:
        lang === 'roman_urdu'
          ? 'Aap ke current shopping bag ki WhatsApp order summary neechay tayar hai. Confirm karne ke liye Open WhatsApp par click karein.'
          : 'Your live WhatsApp order summary is ready for review below. Click **Open WhatsApp** when you are ready to send it.',
      language: lang,
      recommendedSlugs: input.cart.map((c) => c.slug),
      cartActions: [],
      whatsappDraft: draft,
      suggestions: ['What is your shipping policy?', 'Any discount coupons available?'],
      nextContext: { ...prevContext, lastIntent: 'whatsapp_draft' },
    };
  }

  const isCartInspection =
    /\b(cart|bag|basket|checkout)\b/i.test(norm) &&
    !/\b(add|put|include|shamil)\b/i.test(norm);

  if (isCartInspection) {
    if (input.cart.length === 0) {
      return {
        text:
          lang === 'roman_urdu'
            ? 'Aap ka shopping bag abhi khali hai. Aap skincare ya haircare browse kar ke products add kar sakte hain.'
            : lang === 'urdu'
            ? 'آپ کا شاپنگ بیگ فی الحال خالی ہے۔'
            : 'Your shopping bag is currently empty. Would you like to explore our best-selling skincare or haircare formulas?',
        language: lang,
        recommendedSlugs: snapshot.inStockProducts
          .filter((e) => e.product.isBestSeller)
          .slice(0, 4)
          .map((e) => e.product.slug),
        cartActions: [],
        suggestions: ['Show me best sellers', 'Show me all skincare products'],
        nextContext: { ...prevContext, lastIntent: 'cart_empty' },
      };
    }

    const subtotal = input.cart.reduce((sum, item) => sum + item.pricePkr * item.quantity, 0);
    const remainingForFreeShip = Math.max(0, snapshot.storeConfig.freeShippingThresholdPkr - subtotal);
    const lines = input.cart.map(
      (item, i) => `${i + 1}. ${item.name} (${item.volume}) × ${item.quantity} — ${formatPkr(item.pricePkr * item.quantity)}`,
    );

    const shipNote =
      remainingForFreeShip === 0
        ? 'Complimentary nationwide shipping unlocked!'
        : `Add ${formatPkr(remainingForFreeShip)} more for free shipping (otherwise ${formatPkr(snapshot.storeConfig.shippingFeePkr)} flat nationwide delivery).`;

    const text =
      lang === 'roman_urdu'
        ? `Aap ke shopping bag mein ${input.cart.length} item(s) hain:\n\n${lines.join('\n')}\n\nSubtotal: ${formatPkr(subtotal)}\n${shipNote}`
        : lang === 'urdu'
        ? `آپ کے شاپنگ بیگ میں ${input.cart.length} آئٹمز موجود ہیں:\n\n${lines.join('\n')}\n\nکل رقم (Subtotal): ${formatPkr(subtotal)}\n${shipNote}`
        : `Here is what is currently in your shopping bag:\n\n${lines.join('\n')}\n\n**Bag Subtotal:** ${formatPkr(subtotal)}\n${shipNote}`;

    return {
      text,
      language: lang,
      recommendedSlugs: input.cart.map((c) => c.slug),
      cartActions: [],
      suggestions: ['Prepare WhatsApp order summary', 'Any discount coupons available?', 'Show me delivery policy'],
      nextContext: {
        ...prevContext,
        lastProductSlugs: input.cart.map((c) => c.slug),
        lastIntent: 'cart_summary',
      },
    };
  }

  // ---------------------------------------------------------------------------
  // 4. ADD TO CART / BAG COMMAND
  // ---------------------------------------------------------------------------
  if (/\b(add|put)\b/i.test(norm) && /\b(cart|bag|basket)\b/i.test(norm)) {
    const target = resolveContextTargetProduct(rawQuery, norm, snapshot, prevContext);
    if (!target) {
      return {
        text: 'Please name the product you would like me to add to your bag (for example: "Add Niacinamide Saffron Glow Serum to my bag").',
        language: lang,
        recommendedSlugs: [],
        cartActions: [],
        suggestions: ['Show me best sellers', 'Show me all skincare products'],
        nextContext: prevContext,
      };
    }
    if (target.product.stock <= 0) {
      return {
        text: `**${target.product.name}** is currently out of stock, so it cannot be added to your bag right now.`,
        language: lang,
        recommendedSlugs: [target.product.slug],
        cartActions: [],
        suggestions: ['Show me similar products', 'Show me best sellers'],
        nextContext: { ...prevContext, selectedProductSlug: target.product.slug },
      };
    }
    return {
      text:
        lang === 'roman_urdu'
          ? `**${target.product.name}** (${formatPriceTag(target)}) aap ke shopping bag mein add kar diya gaya hai.`
          : `Added **${target.product.name}** (${formatPriceTag(target)}) to your shopping bag.`,
      language: lang,
      recommendedSlugs: [target.product.slug],
      cartActions: [{ type: 'add', slug: target.product.slug, quantity: 1 }],
      suggestions: ['What products are in my shopping bag?', 'Prepare WhatsApp order summary'],
      nextContext: {
        ...prevContext,
        selectedProductSlug: target.product.slug,
        lastProductSlugs: [target.product.slug],
        lastIntent: 'add_to_cart',
      },
    };
  }

  // ---------------------------------------------------------------------------
  // 5. ROUTINE BUILDING & INTERACTIVE CONSULTATION
  // ---------------------------------------------------------------------------
  const isRoutineQuery = /\b(routine|regimen|ritual|am\/pm|morning.*night)\b/i.test(norm);
  if (isRoutineQuery) {
    const wantsHairOnly = catScope.department === 'haircare' && !/\bskin|skincare|morning\s+skincare|night\s+skincare\b/i.test(norm);
    const wantsBoth =
      /\b(morning.*night.*hair|skincare.*haircare|both|complete|personalized\s+morning)\b/i.test(norm);

    const focus: 'skincare' | 'haircare' | 'both' = wantsBoth
      ? 'both'
      : wantsHairOnly
      ? 'haircare'
      : 'skincare';

    // If user asks generically for a routine without specifying skin/hair type (and no saved AI memory), ask interactively!
    const hasSpecificProfile = Boolean(
      skinTypeDetected ||
        hairTypeDetected ||
        concernsDetected.length > 0 ||
        wantsBoth ||
        (input.aiMemory?.consentGiven && (input.aiMemory.skinType || input.aiMemory.hairType)),
    );

    if (!hasSpecificProfile && focus === 'skincare') {
      return {
        text:
          lang === 'roman_urdu'
            ? 'Bilkul! Aap ke liye perfect skincare routine banane ke liye apni skin type batayein (neechay option select karein):'
            : lang === 'urdu'
            ? 'ضرور! آپ کے لیے بہترین اسکن کیئر روٹین بنانے کے لیے براہ کرم اپنی جلد کی قسم منتخب کریں:'
            : 'I would love to build a tailored routine for you. Which **skin type** best describes your skin right now?',
        language: lang,
        recommendedSlugs: [],
        cartActions: [],
        suggestions: [
          'Oily Skin',
          'Dry Skin',
          'Combination Skin',
          'Sensitive Skin',
          'Acne-Prone Skin',
        ],
        nextContext: {
          ...prevContext,
          consultationStage: 'awaiting_skin_type',
          consultationDepartment: 'skincare',
          lastIntent: 'routine_prompt_skin_type',
        },
      };
    }

    if (!hasSpecificProfile && focus === 'haircare') {
      return {
        text:
          lang === 'roman_urdu'
            ? 'Bilkul! Apni hair type ya primary concern batayein taake main aap ke liye Weekly Haircare ritual bana sakoon:'
            : 'I can assemble a personalized wash-day & scalp ritual. Select your **hair texture or main concern**:',
        language: lang,
        recommendedSlugs: [],
        cartActions: [],
        suggestions: ['Frizzy Hair', 'Damaged Hair', 'Hair Fall & Thinning', 'Dandruff & Flaking'],
        nextContext: {
          ...prevContext,
          consultationStage: 'awaiting_hair_type',
          consultationDepartment: 'haircare',
          lastIntent: 'routine_prompt_hair_type',
        },
      };
    }

    const plan = buildLocalRoutinePlan({
      focus,
      skinType: skinTypeDetected || input.aiMemory?.skinType || 'Combination Skin',
      hairType: hairTypeDetected || input.aiMemory?.hairType || 'Frizzy Hair',
      concerns: concernsDetected.length > 0 ? concernsDetected : input.aiMemory?.concerns || [],
      budgetMaxPkr: priceIntent.maxPricePkr || input.aiMemory?.budgetMaxPkr,
      products: input.products,
    });
    const slugs = Array.from(
      new Set([
        ...plan.morningSkincare.map((s) => s.productSlug),
        ...plan.nightSkincare.map((s) => s.productSlug),
        ...plan.weeklyHaircare.map((s) => s.productSlug),
      ]),
    );
    const text =
      lang === 'roman_urdu'
        ? `Aap ke liye complete **${plan.title}** neechay tayar hai. Kul andazan qeemat: ${formatPkr(plan.totalEstimatedPkr)}.`
        : lang === 'urdu'
        ? `آپ کے لیے مکمل روٹین نیچے تیار ہے (کل قیمت: ${formatPkr(plan.totalEstimatedPkr)})۔`
        : `I have built your **${plan.title}** from live in-stock ${snapshot.storeConfig.brandName} products (Estimated total: ${formatPkr(plan.totalEstimatedPkr)}).`;
    return {
      text,
      language: lang,
      recommendedSlugs: slugs.slice(0, 6),
      cartActions: [],
      routinePlan: plan,
      suggestions: ['Show me its ingredients', 'Which one is cheapest?', 'What is in my shopping bag?'],
      nextContext: {
        ...prevContext,
        consultationStage: null,
        lastProductSlugs: slugs,
        lastIntent: 'routine_build',
      },
    };
  }

  // ---------------------------------------------------------------------------
  // 6. WEBSITE INFO: SHIPPING, RETURNS, COUPONS, ABOUT, CONTACT, FEATURES, FAQs
  // ---------------------------------------------------------------------------
  if (/\b(shipping|delivery|courier|cod|cash\s+on\s+delivery|free\s+shipping)\b/i.test(norm)) {
    const cfg = snapshot.storeConfig;
    const body = snapshot.cmsContent?.shippingPolicyBody?.trim();
    const text =
      lang === 'roman_urdu'
        ? `**Delivery aur Shipping Policy:**\n• Nationwide Pakistan delivery charges: **${formatPkr(cfg.shippingFeePkr)}**\n• **${formatPkr(cfg.freeShippingThresholdPkr)}** ya is se zyada ke order par **FREE Delivery**\n• Cash on Delivery (COD): ${cfg.codEnabled !== false ? 'Available' : 'Unavailable'}\n${body ? `\n${body}` : ''}`
        : lang === 'urdu'
        ? `**پاکستان شپنگ اور ڈلیوری کی تفصیلات:**\n• پورے پاکستان میں ڈلیوری فیس: **${formatPkr(cfg.shippingFeePkr)}**\n• **${formatPkr(cfg.freeShippingThresholdPkr)}** یا اس سے زائد کے آرڈر پر **مفت ڈلیوری**\n• کیش آن ڈلیوری (COD): ${cfg.codEnabled !== false ? 'دستیاب ہے' : 'دستیاب نہیں'}`
        : `**${cfg.brandName} Delivery & Shipping Policy:**\n• Flat nationwide Pakistan delivery: **${formatPkr(cfg.shippingFeePkr)}**\n• **Complimentary Free Shipping** on orders **${formatPkr(cfg.freeShippingThresholdPkr)}+**\n• Cash on Delivery (COD): **${cfg.codEnabled !== false ? 'Enabled nationwide' : 'Currently disabled'}**${body ? `\n\n${body}` : ''}`;
    return {
      text,
      language: lang,
      recommendedSlugs: [],
      cartActions: [],
      suggestions: ['What is your return policy?', 'Any discount coupons available?', 'Show me best sellers'],
      nextContext: { ...prevContext, lastIntent: 'shipping_policy' },
    };
  }

  if (/\b(return|returns|exchange|refund)\b/i.test(norm)) {
    const days = snapshot.storeConfig.returnPolicyDays ?? 14;
    const body = snapshot.cmsContent?.returnPolicyBody?.trim();
    const text =
      lang === 'roman_urdu'
        ? `**Returns & Exchange Policy:**\n• Aap unopened aur sealed products **${days} din** ke andar return ya exchange kar sakte hain.${body ? `\n\n${body}` : ''}`
        : `**Returns & Exchange Policy (${days}-Day Guarantee):**\n• Sealed, unopened products may be returned or exchanged within **${days} days** of delivery.${body ? `\n\n${body}` : ''}`;
    return {
      text,
      language: lang,
      recommendedSlugs: [],
      cartActions: [],
      suggestions: ['What is your shipping policy?', 'Show contact information'],
      nextContext: { ...prevContext, lastIntent: 'return_policy' },
    };
  }

  if (/\b(coupon|coupons|promo|voucher|discount\s+code|offer|offers)\b/i.test(norm)) {
    const coupons = snapshot.storeConfig.availableCoupons || [];
    const discounted = snapshot.inStockProducts.filter((e) => e.discountPercent > 0).slice(0, 4);
    const couponLines = coupons.map((c) => `• **${c.code}** — ${c.description}`);
    const text =
      coupons.length > 0
        ? `**Active ${snapshot.storeConfig.brandName} Promo Codes:**\n${couponLines.join('\n')}${
            discounted.length > 0 ? '\n\nPlus these formulas currently carry direct catalog discounts:' : ''
          }`
        : 'Browse our discounted formulations below—automatic markdowns apply directly on the product card.';
    return {
      text,
      language: lang,
      recommendedSlugs: discounted.map((d) => d.product.slug),
      cartActions: [],
      suggestions: ['What products are in my shopping bag?', 'Show me shipping policy'],
      nextContext: {
        ...prevContext,
        lastProductSlugs: discounted.map((d) => d.product.slug),
        lastIntent: 'coupons',
      },
    };
  }

  if (/\b(contact|phone|email|address|hours|support|studio\s+location)\b/i.test(norm)) {
    const cms = snapshot.cmsContent;
    const lines = [
      `**${cms?.contactHeading || `Contact ${snapshot.storeConfig.brandName}`}**`,
      `• WhatsApp Concierge: **+${snapshot.storeConfig.whatsappNumber}**`,
      `• Email: **${cms?.contactEmail || snapshot.storeConfig.contactEmail || 'care@aureliabotanica.pk'}**`,
      ...(cms?.contactPhone ? [`• Phone: **${cms.contactPhone}**`] : []),
      ...(cms?.contactAddress ? [`• Studio Address: ${cms.contactAddress}`] : []),
      ...(cms?.contactHours ? [`• Hours: ${cms.contactHours}`] : []),
    ];
    return {
      text: lines.join('\n'),
      language: lang,
      recommendedSlugs: [],
      cartActions: [],
      suggestions: ['What is your shipping policy?', 'What is your return policy?'],
      nextContext: { ...prevContext, lastIntent: 'contact' },
    };
  }

  if (/\b(about\s+us|about\s+aurelia|who\s+are\s+you|brand\s+story|website\s+features|services|3d\s+atelier|skin\s+quiz)\b/i.test(norm)) {
    const cms = snapshot.cmsContent;
    const text = `${cms?.aboutHeading || snapshot.storeConfig.brandName}\n\n${
      cms?.aboutStory ||
      'Aurelia Botanica crafts small-batch botanical skincare and haircare calibrated for heat, UV index, and seasonal humidity.'
    }\n\n**Website Experiences Available:**\n• **3D Atelier** — Inspect 3D formulations interactively.\n• **Skin & Hair Studio** — Local photo assessment and AM/PM routine builder.\n• **Skin Profile Quiz** — Guided 6-step skin diagnostic.\n• **Ingredient Library** — Clinical & botanical actives glossary.`;
    return {
      text,
      language: lang,
      recommendedSlugs: [],
      cartActions: [],
      suggestions: ['Show me best sellers', 'Build me a skincare routine', 'Which products contain Niacinamide?'],
      nextContext: { ...prevContext, lastIntent: 'about' },
    };
  }

  // Check Admin & CMS FAQs
  const matchedFaq = findMatchingFAQ(snapshot, rawQuery);
  if (matchedFaq) {
    return {
      text: `**${matchedFaq.question}**\n${matchedFaq.answer}`,
      language: lang,
      recommendedSlugs: [],
      cartActions: [],
      suggestions: ['Show me best sellers', 'What is your shipping policy?'],
      nextContext: { ...prevContext, lastIntent: 'faq' },
    };
  }

  // ---------------------------------------------------------------------------
  // 7. INGREDIENT LOOKUP & "SHOW ME ITS INGREDIENTS"
  // ---------------------------------------------------------------------------
  const asksProductIngredients =
    /\b(ingredients|ingredient|formulated\s+with|what\s+is\s+in|whats\s+in)\b/i.test(norm) &&
    (/\b(its|this|that|it|is\s+mein|product)\b|اس/i.test(norm) ||
      (findMatchingProducts(snapshot, rawQuery, { limit: 1 })[0]?.score ?? 0) >= 2.2);

  if (asksProductIngredients && !/\b(which\s+products|what\s+products|products\s+contain|products\s+have|products\s+with)\b/i.test(norm)) {
    const target = resolveContextTargetProduct(rawQuery, norm, snapshot, prevContext);
    if (target) {
      const p = target.product;
      const notesLines = p.ingredientNotes.map((n) => `• **${n.name}:** ${n.role}`).join('\n');
      const text =
        lang === 'roman_urdu'
          ? `**${p.name}** ke ahem ajza (Key Ingredients):\n• ${p.keyIngredients.join(', ')}\n\n${notesLines}\n\n**Full INCI List:** ${p.fullIngredientList}`
          : lang === 'urdu'
          ? `**${p.name}** کے اہم اجزاء:\n• ${p.keyIngredients.join('، ')}\n\n${notesLines}\n\n**مکمل فہرست:** ${p.fullIngredientList}`
          : `**${p.name} — Key Actives & Ingredients:**\n• Key Ingredients: **${p.keyIngredients.join(', ')}**\n\n${notesLines}\n\n**Full Ingredient List:** ${p.fullIngredientList}`;
      return {
        text,
        language: lang,
        recommendedSlugs: [p.slug],
        cartActions: [],
        suggestions: ['What are its benefits?', 'What is the price?', 'Add this to my bag'],
        nextContext: {
          ...prevContext,
          selectedProductSlug: p.slug,
          lastProductSlugs: [p.slug],
          lastIntent: 'product_ingredients',
        },
      };
    }
  }

  // "Which products contain Niacinamide?" / ingredient-level question
  const isAskingSpecificProductDetail =
    /\b(price|cost|how\s+much|benefits|benefit|how\s+to\s+use|usage|precautions|stock|available)\b/i.test(norm) &&
    (findMatchingProducts(snapshot, rawQuery, { limit: 1 })[0]?.score ?? 0) >= 2.2;

  const hasPriceFilter =
    Boolean(priceIntent.sortOrder) ||
    typeof priceIntent.maxPricePkr === 'number' ||
    typeof priceIntent.minPricePkr === 'number';

  const asksProductsWithIngredient =
    !isAskingSpecificProductDetail &&
    !hasPriceFilter &&
    (/\b(contain|contains|ingredient|ingredients|which\s+products|what\s+products|products\s+with)\b/i.test(norm) ||
      Boolean(findMatchingIngredient(snapshot, rawQuery)));

  if (asksProductsWithIngredient) {
    const ingEntry = findMatchingIngredient(snapshot, rawQuery);
    const matchingEntries = findProductsContainingIngredient(
      snapshot,
      ingEntry ? ingEntry.ingredient.name.replace(/\s*\([^)]*\)/g, '') : rawQuery,
    );

    if (matchingEntries.length > 0) {
      const slugs = matchingEntries.slice(0, 6).map((e) => e.product.slug);
      const listSummary = matchingEntries
        .slice(0, 6)
        .map((e) => `• **${e.product.name}** (${e.product.category}) — ${formatPriceTag(e)}`)
        .join('\n');
      const ingBlurb = ingEntry
        ? `\n\n**About ${ingEntry.ingredient.name}:** ${ingEntry.ingredient.cosmeticPurpose}\n*Precaution:* ${ingEntry.ingredient.precautions}`
        : '';
      const text =
        lang === 'roman_urdu'
          ? `Yeh live products is ingredient par mushtamil hain:\n\n${listSummary}${ingBlurb}`
          : `Here are the live ${snapshot.storeConfig.brandName} products formulated with this active:\n\n${listSummary}${ingBlurb}`;
      return {
        text,
        language: lang,
        recommendedSlugs: slugs,
        cartActions: [],
        suggestions: ['Which one is cheapest?', 'Show me its ingredients', 'Build me a skincare routine'],
        nextContext: {
          ...prevContext,
          lastProductSlugs: slugs,
          selectedProductSlug: slugs[0],
          lastIntent: 'ingredient_search',
        },
      };
    }
  }

  // ---------------------------------------------------------------------------
  // 8. PRODUCT BENEFITS / HOW TO USE / STOCK / SPECIFIC PRODUCT PRICE
  // ---------------------------------------------------------------------------
  const asksBenefitsOrUsage = /\b(benefits|benefit|how\s+to\s+use|usage|precautions|review|rating|available|stock)\b/i.test(norm);
  const asksPriceOnly =
    /\b(price|cost|how\s+much)\b/i.test(norm) && !priceIntent.sortOrder && !priceIntent.maxPricePkr && !priceIntent.minPricePkr;

  if (asksBenefitsOrUsage || asksPriceOnly) {
    const target = resolveContextTargetProduct(rawQuery, norm, snapshot, prevContext);
    const directBestScore = findMatchingProducts(snapshot, rawQuery, { limit: 1 })[0]?.score ?? 0;
    const isStrongDirectOrContext =
      Boolean(target) &&
      (target!.product.slug === prevContext.selectedProductSlug ||
        target!.product.slug === prevContext.lastProductSlugs[0] ||
        directBestScore >= 1.8);

    if (target && isStrongDirectOrContext) {
      const p = target.product;
      let text: string;
      if (asksPriceOnly && !asksBenefitsOrUsage) {
        text =
          lang === 'roman_urdu'
            ? `**${p.name}** (${p.volume}) ki qeemat **${formatPriceTag(target)}** hai. (${stockBadgeText(p, lang)})`
            : lang === 'urdu'
            ? `**${p.name}** (${p.volume}) کی قیمت **${formatPriceTag(target)}** ہے۔ (${stockBadgeText(p, lang)})`
            : `**${p.name}** (${p.volume}) is priced at **${formatPriceTag(target)}** — ${stockBadgeText(p, lang)}.`;
      } else {
        const benefitsList = p.benefits.map((b) => `• ${b}`).join('\n');
        text =
          lang === 'roman_urdu'
            ? `**${p.name}** (${formatPriceTag(target)} · ${stockBadgeText(p, lang)}):\n\n**Fawaid (Benefits):**\n${benefitsList}\n\n**Istemal ka Tarika:** ${p.howToUse}\n**Best For:** ${p.suitableTypes.join(', ')}`
            : lang === 'urdu'
            ? `**${p.name}** (${formatPriceTag(target)} · ${stockBadgeText(p, lang)}):\n\n**فوائد:**\n${benefitsList}\n\n**استعمال کا طریقہ:** ${p.howToUse}`
            : `**${p.name}** (${p.volume} · ${formatPriceTag(target)} · ${stockBadgeText(p, lang)})\n\n**Key Benefits:**\n${benefitsList}\n\n**How to Use (${p.routineTime}):** ${p.howToUse}\n**Precaution:** ${p.precautions}`;
      }
      return {
        text,
        language: lang,
        recommendedSlugs: [p.slug],
        cartActions: [],
        suggestions: ['Show me its ingredients', 'Add this to my bag', 'Show me similar products'],
        nextContext: {
          ...prevContext,
          selectedProductSlug: p.slug,
          lastProductSlugs: [p.slug],
          lastIntent: asksPriceOnly ? 'product_price' : 'product_benefits',
        },
      };
    }

    // If user asked generic "Price kya hai?" with no specific product in context, return live catalog price guide
    if (asksPriceOnly && !target && !catScope.department && !catScope.category) {
      const top = snapshot.inStockProducts.slice(0, 6);
      const lines = top.map((e) => `• **${e.product.name}** (${e.product.volume}) — ${formatPriceTag(e)}`);
      return {
        text:
          lang === 'roman_urdu'
            ? `Kis product ki qeemat jan'na chahte hain? Yeh hamare mashhoor formulas aur unki live PKR prices hain:\n\n${lines.join('\n')}`
            : lang === 'urdu'
            ? `آپ کس پروڈکٹ کی قیمت جاننا چاہتے ہیں؟ یہ ہماری مقبول مصنوعات اور ان کی قیمتیں ہیں:\n\n${lines.join('\n')}`
            : `Which product's price would you like to check? Here are several of our popular formulations and live PKR prices:\n\n${lines.join('\n')}`,
        language: lang,
        recommendedSlugs: top.map((e) => e.product.slug),
        cartActions: [],
        suggestions: ['Cheapest product dikhao', 'Show me moisturizers', 'Show me all haircare products'],
        nextContext: {
          ...prevContext,
          lastProductSlugs: top.map((e) => e.product.slug),
          lastIntent: 'price_guide',
        },
      };
    }
  }

  // ---------------------------------------------------------------------------
  // 9. BEST SELLERS / TRENDING / NEW ARRIVALS
  // ---------------------------------------------------------------------------
  if (/\b(best\s+seller|best\s+selling|bestseller|top\s+selling|popular|trending|new\s+arrival)\b/i.test(norm)) {
    let pool = catScope.department
      ? snapshot.products.filter((e) => e.product.department === catScope.department)
      : snapshot.products;
    const isNew = /\bnew\s+arrival\b/i.test(norm);
    const featured = pool.filter((e) => (isNew ? e.product.isNewArrival : e.product.isBestSeller || e.product.isTrending));
    const sorted = (featured.length > 0 ? featured : pool)
      .slice()
      .sort((a, b) => b.product.rating - a.product.rating || b.product.reviewCount - a.product.reviewCount)
      .slice(0, 6);

    const lines = sorted.map(
      (e, idx) => `${idx + 1}. **${e.product.name}** (${e.product.category}) — ${formatPriceTag(e)} · ★ ${e.product.rating}`,
    );
    return {
      text:
        lang === 'roman_urdu'
          ? `Aurelia Botanica ke sabse pasandeeda aur best-selling formulas yeh hain:\n\n${lines.join('\n')}`
          : `Here are ${snapshot.storeConfig.brandName}'s top-rated ${isNew ? 'new arrivals' : 'best-selling formulas'}:\n\n${lines.join('\n')}`,
      language: lang,
      recommendedSlugs: sorted.map((e) => e.product.slug),
      cartActions: [],
      suggestions: ['Which one is cheapest?', 'Show me moisturizers', 'Build me a skincare routine'],
      nextContext: {
        ...prevContext,
        lastProductSlugs: sorted.map((e) => e.product.slug),
        selectedProductSlug: sorted[0]?.product.slug,
        lastDepartment: catScope.department,
        lastIntent: 'best_sellers',
      },
    };
  }

  // ---------------------------------------------------------------------------
  // 10. PRICE FILTERING, CHEAPEST/EXPENSIVE COMPARISON & CONTEXTUAL FOLLOW-UP
  // ---------------------------------------------------------------------------
  if (priceIntent.sortOrder || typeof priceIntent.maxPricePkr === 'number' || typeof priceIntent.minPricePkr === 'number') {
    const isContextualCheapest =
      Boolean(priceIntent.sortOrder) &&
      !catScope.category &&
      !catScope.department &&
      prevContext.lastProductSlugs.length > 0 &&
      /\b(one|these|those|them|cheapest|lowest|expensive)\b/i.test(norm);

    let pool: IndexedProductEntry[];
    if (isContextualCheapest) {
      const slugSet = new Set(prevContext.lastProductSlugs);
      pool = snapshot.products.filter((e) => slugSet.has(e.product.slug));
    } else {
      pool = snapshot.products.filter((e) => {
        if (catScope.department && e.product.department !== catScope.department) return false;
        if (catScope.category && !e.categoryLower.includes(catScope.category.toLowerCase())) return false;
        if (typeof priceIntent.maxPricePkr === 'number' && e.effectivePricePkr > priceIntent.maxPricePkr) return false;
        if (typeof priceIntent.minPricePkr === 'number' && e.effectivePricePkr < priceIntent.minPricePkr) return false;
        return true;
      });
    }

    if (priceIntent.sortOrder === 'cheapest') {
      pool = [...pool].sort((a, b) => a.effectivePricePkr - b.effectivePricePkr);
    } else if (priceIntent.sortOrder === 'expensive') {
      pool = [...pool].sort((a, b) => b.effectivePricePkr - a.effectivePricePkr);
    } else {
      pool = [...pool].sort((a, b) => a.effectivePricePkr - b.effectivePricePkr);
    }

    if (pool.length === 0) {
      const deptPool = snapshot.products
        .filter((e) => !catScope.department || e.product.department === catScope.department)
        .sort((a, b) => a.effectivePricePkr - b.effectivePricePkr);
      const lowestAvailable = deptPool[0];
      const hint = lowestAvailable
        ? ` Our most affordable ${catScope.department || 'catalog'} option is **${lowestAvailable.product.name}** at **${formatPriceTag(lowestAvailable)}**.`
        : '';
      return {
        text: `No live ${catScope.department || 'store'} products matched that exact price filter${
          priceIntent.maxPricePkr ? ` (under ${formatPkr(priceIntent.maxPricePkr)})` : ''
        }.${hint}`,
        language: lang,
        recommendedSlugs: [],
        cartActions: [],
        suggestions: [
          catScope.department === 'haircare' ? 'Show me haircare products under PKR 2,500' : 'Show me skincare products under PKR 2,000',
          'Cheapest product dikhao',
          'Show me all haircare products',
        ],
        nextContext: prevContext,
      };
    }

    const displayList = priceIntent.sortOrder && isContextualCheapest ? pool.slice(0, 3) : pool.slice(0, 6);
    const winner = displayList[0];
    const lines = displayList.map(
      (e) => `• **${e.product.name}** (${e.product.category}) — **${formatPriceTag(e)}**`,
    );

    let text: string;
    if (priceIntent.sortOrder === 'cheapest') {
      text =
        lang === 'roman_urdu'
          ? `Sabse munasib qeemat wala product **${winner.product.name}** hai (**${formatPriceTag(winner)}**):\n\n${lines.join('\n')}`
          : lang === 'urdu'
          ? `سب سے کم قیمت والی پروڈکٹ **${winner.product.name}** ہے (**${formatPriceTag(winner)}**):\n\n${lines.join('\n')}`
          : `The most affordable option${isContextualCheapest ? ' from those formulas' : ''} is **${winner.product.name}** at **${formatPriceTag(winner)}**:\n\n${lines.join('\n')}`;
    } else if (priceIntent.sortOrder === 'expensive') {
      text = `Our highest-priced premium formulation in this selection is **${winner.product.name}** at **${formatPriceTag(winner)}**:\n\n${lines.join('\n')}`;
    } else {
      text = `Found **${pool.length}** live formula(s) matching your PKR budget${
        priceIntent.maxPricePkr ? ` (under ${formatPkr(priceIntent.maxPricePkr)})` : ''
      }:\n\n${lines.join('\n')}`;
    }

    return {
      text,
      language: lang,
      recommendedSlugs: displayList.map((e) => e.product.slug),
      cartActions: [],
      suggestions: ['Show me its ingredients', 'What are its benefits?', 'Add this to my bag'],
      nextContext: {
        ...prevContext,
        lastProductSlugs: displayList.map((e) => e.product.slug),
        selectedProductSlug: winner.product.slug,
        lastCategory: catScope.category || prevContext.lastCategory,
        lastDepartment: catScope.department || prevContext.lastDepartment,
        lastIntent: 'price_filter',
      },
    };
  }

  // ---------------------------------------------------------------------------
  // 11. BROWSE DEPARTMENT / CATEGORY / CONCERN / FUZZY PRODUCT SEARCH
  // ---------------------------------------------------------------------------
  const hasSpecificConcernOrFilter = concernsDetected.length > 0 || Boolean(skinTypeDetected) || Boolean(hairTypeDetected);
  const isAllDepartmentBrowse =
    !hasSpecificConcernOrFilter &&
    /\b(all|show|list|browse|catalog|collection)\b/i.test(norm) &&
    Boolean(catScope.department || catScope.category);

  const searchResults = findMatchingProducts(snapshot, rawQuery, {
    department: catScope.department,
    category: catScope.category,
    limit: 6,
  });

  // If user asked broadly ("Show me all skincare products" or "Show me moisturizers")
  if (isAllDepartmentBrowse || (catScope.category && searchResults.length === 0)) {
    const pool = snapshot.products.filter((e) => {
      if (catScope.department && e.product.department !== catScope.department) return false;
      if (catScope.category && !e.categoryLower.includes(catScope.category.toLowerCase())) return false;
      return true;
    });
    const shown = pool.slice(0, 6);
    if (shown.length > 0) {
      const label = catScope.category || (catScope.department === 'haircare' ? 'Haircare' : 'Skincare');
      const lines = shown.map((e) => `• **${e.product.name}** — ${formatPriceTag(e)} (${e.product.volume})`);
      return {
        text:
          lang === 'roman_urdu'
            ? `Hamari live **${label}** collection (${pool.length} products available):\n\n${lines.join('\n')}`
            : `Showing **${shown.length}** of **${pool.length}** live **${label}** formulas from ${snapshot.storeConfig.brandName}:\n\n${lines.join('\n')}`,
        language: lang,
        recommendedSlugs: shown.map((e) => e.product.slug),
        cartActions: [],
        suggestions: ['Which one is cheapest?', 'Show me its ingredients', 'Build me a skincare routine'],
        nextContext: {
          ...prevContext,
          lastProductSlugs: shown.map((e) => e.product.slug),
          selectedProductSlug: shown[0].product.slug,
          lastCategory: catScope.category,
          lastDepartment: catScope.department,
          lastIntent: 'browse_category',
        },
      };
    }
  }

  if (searchResults.length > 0) {
    const shown = searchResults.map((r) => r.entry);
    const lines = shown.map(
      (e) => `• **${e.product.name}** (${e.product.category}) — ${formatPriceTag(e)} · ${stockBadgeText(e.product, lang)}`,
    );
    const text =
      lang === 'roman_urdu'
        ? `Aap ki talash ke mutabiq yeh live products mojood hain:\n\n${lines.join('\n')}`
        : lang === 'urdu'
        ? `آپ کی ضرورت کے مطابق درج ذیل دستیاب فارمولاز پیش ہیں:\n\n${lines.join('\n')}`
        : `Here are the matching ${snapshot.storeConfig.brandName} formulations from our live catalog:\n\n${lines.join('\n')}`;
    return {
      text,
      language: lang,
      recommendedSlugs: shown.map((e) => e.product.slug),
      cartActions: [],
      suggestions: ['Which one is cheapest?', 'Show me its ingredients', 'What are its benefits?'],
      nextContext: {
        ...prevContext,
        lastProductSlugs: shown.map((e) => e.product.slug),
        selectedProductSlug: shown[0].product.slug,
        lastCategory: catScope.category || shown[0].product.category,
        lastDepartment: catScope.department || shown[0].product.department,
        lastIntent: 'product_search',
      },
    };
  }

  // Check Beauty Tips / Editorial Guides
  const queryTokens = tokenizeMeaningful(rawQuery);
  const matchedTip = snapshot.beautyTips.find((tip) => {
    const tipTokens = new Set(tokenizeMeaningful(`${tip.title} ${tip.summary}`));
    return queryTokens.filter((t) => tipTokens.has(t)).length >= 1 && queryTokens.some((t) => t.length >= 4 && tipTokens.has(t));
  });
  if (matchedTip) {
    return {
      text: `**${matchedTip.title}** (${matchedTip.category})\n${matchedTip.summary}`,
      language: lang,
      recommendedSlugs: [matchedTip.relatedSlug],
      cartActions: [],
      suggestions: ['Show me its ingredients', 'Show me best sellers'],
      nextContext: {
        ...prevContext,
        lastProductSlugs: [matchedTip.relatedSlug],
        selectedProductSlug: matchedTip.relatedSlug,
        lastIntent: 'beauty_tip',
      },
    };
  }

  // ---------------------------------------------------------------------------
  // 12. HONEST FALLBACK WHEN NOT AVAILABLE IN LIVE WEBSITE DATA
  // ---------------------------------------------------------------------------
  const notFoundText =
    lang === 'roman_urdu'
      ? `Maaf kijiye, "${rawQuery}" hamare mojooda ${snapshot.storeConfig.brandName} catalog mein dastiyab nahi hai. Hum sirf verified skincare aur haircare products faraham karte hain.`
      : lang === 'urdu'
      ? `معذرت، "${rawQuery}" اس وقت ہمارے دستیاب اسٹاک میں موجود نہیں ہے۔ ہم صرف تصدیق شدہ اسکن کیئر اور ہیئر کیئر مصنوعات فراہم کرتے ہیں۔`
      : `I couldn't find "${rawQuery}" in ${snapshot.storeConfig.brandName}'s live catalog or store policies. We strictly specialize in curated botanical skincare and haircare—never fabricating unavailable items.`;

  return {
    text: notFoundText,
    language: lang,
    recommendedSlugs: [],
    cartActions: [],
    suggestions: [
      'Show me all skincare products',
      'Show me all haircare products',
      'Which products contain Niacinamide?',
      'What is your shipping policy?',
    ],
    nextContext: { ...prevContext, lastIntent: 'not_found' },
  };
}
