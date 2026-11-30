import type { AILanguagePref } from '../../types/store';

export type ResolvedLanguage = 'english' | 'roman_urdu' | 'urdu';

const URDU_SCRIPT_RE = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/;

const ROMAN_URDU_MARKERS = new Set([
  'kya',
  'hai',
  'hain',
  'ke',
  'ki',
  'ka',
  'ko',
  'mein',
  'main',
  'me',
  'se',
  'liye',
  'chahiye',
  'dikhao',
  'dikhaen',
  'batao',
  'bataen',
  'mujhe',
  'mera',
  'meri',
  'mere',
  'apna',
  'sabse',
  'sasta',
  'sasti',
  'mahanga',
  'qeemat',
  'kimat',
  'kitne',
  'kitna',
  'kitni',
  'faida',
  'fayda',
  'faide',
  'istemal',
  'istamal',
  'kaise',
  'kaisa',
  'kaisi',
  'kon',
  'kaun',
  'konsa',
  'konsi',
  'baal',
  'balon',
  'jild',
  'chehra',
  'chehre',
  'daane',
  'muhase',
  'khushk',
  'khushki',
  'chikni',
  'daag',
  'jhaiyan',
  'girna',
  'rukhe',
  'tel',
  'wapsi',
  'kam',
  'zyada',
  'zyadah',
  'wala',
  'wali',
  'wale',
  'nahi',
  'nhi',
  'acha',
  'acchi',
  'behtar',
  'shukriya',
  'salam',
  'assalam',
]);

/**
 * Normalize Urdu / Roman Urdu / English queries into canonical searchable tokens
 */
const MULTILINGUAL_SYNONYMS: [RegExp, string][] = [
  // Urdu script phrases -> canonical English tokens
  [/قیمت|کتنے|کتنا|کتنی|ریٹ/g, ' price '],
  [/سب سے سستا|سستا|سستی|کم قیمت/g, ' cheapest lowest price '],
  [/سب سے مہنگا|مہنگا|مہنگی/g, ' expensive highest price '],
  [/سے کم|تک|اندر/g, ' under '],
  [/فائدہ|فوائد|فائدے/g, ' benefits '],
  [/استعمال|طریقہ/g, ' how to use usage '],
  [/اجزاء|اجزا|مواد/g, ' ingredients '],
  [/جلد|چہرہ|چہرے/g, ' skincare skin '],
  [/بال|بالوں/g, ' haircare hair '],
  [/بال گرنا|بال جھڑنا|ہیئر فال/g, ' hair fall thinning hair growth '],
  [/خشکی|ڈینڈرف/g, ' dandruff flaky scalp dry scalp '],
  [/روکھے|خشک بال/g, ' dry hair frizz '],
  [/خشک جلد/g, ' dry skin dehydration '],
  [/چکنی جلد|آئلی/g, ' oily skin sebum '],
  [/دانے|مہاسے|ایکنی/g, ' acne breakouts blemishes '],
  [/داغ|دھبے|جھائیاں/g, ' pigmentation dark spots dullness '],
  [/موسچرائزر|کریم/g, ' moisturizer cream '],
  [/فیس واش|کلینزر/g, ' cleanser face wash '],
  [/سیرم/g, ' serum '],
  [/سن اسکرین|سن بلاک/g, ' sunscreen sunblock spf '],
  [/شیمپو/g, ' shampoo '],
  [/کنڈیشنر/g, ' conditioner '],
  [/تیل|آئل/g, ' oil '],
  [/روٹین/g, ' routine '],
  [/کارٹ|بیگ|ٹوکری/g, ' cart bag '],
  [/ڈلیوری|شپنگ/g, ' shipping delivery '],
  [/واپسی|ریٹرن/g, ' return exchange policy '],
  [/ڈسکاؤنٹ|کوپن|آفر/g, ' coupon discount offer '],
  [/بیسٹ سیلر|مشہور|سب سے زیادہ فروخت/g, ' best seller popular top '],
  [/اسٹاک|دستیاب/g, ' stock available '],
  [/شامل|ڈال|ایڈ/g, ' add '],

  // Roman Urdu -> canonical English tokens
  [/\b(kimat|qeemat|qimat|rate|kitne|kitna|kitni|paise)\b/gi, ' price '],
  [/\b(sabse\s+sasta|sab\s+se\s+sasta|sasta|sasti|saste|kam\s+kimat|kam\s+qeemat)\b/gi, ' cheapest lowest price '],
  [/\b(sabse\s+mahanga|mahanga|mehanga|mehnga|mehngi)\b/gi, ' expensive highest price '],
  [/\b(se\s+kam|ke\s+andar|tak)\b/gi, ' under '],
  [/\b(faida|fayda|faide|fawaid)\b/gi, ' benefits '],
  [/\b(istemal|istamal|lagane\s+ka\s+tarika|tarika)\b/gi, ' how to use usage '],
  [/\b(ajza|ajzaa|ingredints)\b/gi, ' ingredients '],
  [/\b(jild|chehra|chehre|face)\b/gi, ' skin skincare '],
  [/\b(baal|balon|baalon|sar)\b/gi, ' hair haircare '],
  [/\b(baal\s+girna|bal\s+girna|hairfall|hair\s+fall|jharn[ae])\b/gi, ' hair fall thinning '],
  [/\b(khushki|sikkri|sikri)\b/gi, ' dandruff dry scalp flaking '],
  [/\b(rukhe|rookhe)\b/gi, ' dry frizz '],
  [/\b(chikni|taili|oily)\b/gi, ' oily '],
  [/\b(khushk)\b/gi, ' dry '],
  [/\b(daane|dane|muhase|muhasay|pimple|pimples)\b/gi, ' acne breakouts blemishes '],
  [/\b(daag|daagh|dhabbe|jhaiyan|jhaian|chhaiyan)\b/gi, ' dark spots pigmentation '],
  [/\b(tel)\b/gi, ' oil '],
  [/\b(wapsi|badalna)\b/gi, ' return exchange '],
  [/\b(bhejna|pahunchana|tcs|leopards)\b/gi, ' delivery shipping '],
  [/\b(thaila|thela|tokri|bag|cart)\b/gi, ' cart bag '],
  [/\b(dastiyab|available|mojood)\b/gi, ' available stock '],
  [/\b(daal|dalo|daalo|shamil)\b/gi, ' add '],

  // Common cosmetic spelling variants & typos
  [/\bmoisturiser(s)?\b/gi, ' moisturizer '],
  [/\bsunblock\b/gi, ' sunscreen spf '],
  [/\bsun\s+screen\b/gi, ' sunscreen '],
  [/\bfacewash\b/gi, ' face wash cleanser '],
  [/\bniacinimde|niacinemide|nicinamide|b3\b/gi, ' niacinamide '],
  [/\bsalisilic|salicilic|bha\b/gi, ' salicylic acid '],
  [/\bhyalronic|hyaluronc|ha\b/gi, ' hyaluronic acid '],
  [/\bglycolc|aha\b/gi, ' glycolic acid '],
  [/\bceramide(s)?\b/gi, ' ceramides '],
  [/\bvitmain\s*c|vit\s*c\b/gi, ' vitamin c '],
  [/\brosemarry|rosmary\b/gi, ' rosemary '],
  [/\bsulfat(e)?\s*free\b/gi, ' sulfate-free '],
  [/\brs\.?\b/gi, ' pkr '],
  [/\brupees\b/gi, ' pkr '],
];

const STOP_WORDS = new Set([
  'a',
  'an',
  'the',
  'is',
  'are',
  'am',
  'was',
  'were',
  'do',
  'does',
  'did',
  'can',
  'could',
  'would',
  'should',
  'what',
  'which',
  'who',
  'where',
  'when',
  'why',
  'how',
  'for',
  'of',
  'in',
  'on',
  'at',
  'to',
  'from',
  'with',
  'and',
  'or',
  'your',
  'you',
  'me',
  'my',
  'our',
  'we',
  'us',
  'i',
  'this',
  'that',
  'these',
  'those',
  'it',
  'its',
  'show',
  'tell',
  'give',
  'please',
  'pls',
  'plz',
  'find',
  'get',
  'have',
  'has',
  'any',
  'some',
  'all',
  'about',
  'contain',
  'contains',
  'has',
  'product',
  'products',
  'item',
  'items',
  'formula',
  'formulas',
  'ka',
  'ke',
  'ki',
  'ko',
  'hai',
  'hain',
  'kya',
  'mein',
  'main',
  'se',
  'liye',
  'mujhe',
  'chahiye',
  'dikhao',
  'batao',
  'price',
  'cost',
  'much',
  'pkr',
  'under',
  'below',
  'above',
  'between',
  'cheapest',
  'lowest',
  'expensive',
  'highest',
  'benefit',
  'benefits',
  'usage',
  'use',
  'stock',
  'available',
  'ingredient',
  'ingredients',
  'routine',
  'best',
  'seller',
  'selling',
  'sell',
  'sells',
  'buy',
  'buying',
  'order',
  'orders',
  'look',
  'looking',
  'need',
  'want',
  'carry',
  'stocking',
  'help',
  'provide',
  'offer',
  'offers',
  'offering',
  'make',
  'making',
  'made',
  'keep',
  'list',
  'recommend',
  'suggest',
  'popular',
  'trending',
]);

export function detectQueryLanguage(text: string, pref: AILanguagePref = 'auto'): ResolvedLanguage {
  if (pref === 'english' || pref === 'urdu' || pref === 'roman_urdu') {
    return pref;
  }
  const trimmed = text.trim();
  if (!trimmed) return 'english';
  if (URDU_SCRIPT_RE.test(trimmed)) {
    return 'urdu';
  }
  const words = trimmed
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean);
  let romanHits = 0;
  for (const w of words) {
    if (ROMAN_URDU_MARKERS.has(w)) romanHits += 1;
  }
  if (romanHits >= 2 || (romanHits === 1 && words.length <= 5)) {
    return 'roman_urdu';
  }
  return 'english';
}

export function normalizeQueryText(input: string): string {
  let out = input.toLowerCase().trim();
  for (const [pattern, replacement] of MULTILINGUAL_SYNONYMS) {
    out = out.replace(pattern, replacement);
  }
  return out
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function tokenizeMeaningful(input: string): string[] {
  const normalized = normalizeQueryText(input);
  return Array.from(
    new Set(
      normalized
        .split(/[\s-]+/)
        .map((t) => t.trim())
        .filter((t) => t.length >= 2 && !STOP_WORDS.has(t)),
    ),
  );
}

export function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0;
  const la = a.length;
  const lb = b.length;
  if (la === 0) return lb;
  if (lb === 0) return la;

  const prev = new Array<number>(lb + 1);
  const curr = new Array<number>(lb + 1);
  for (let j = 0; j <= lb; j++) prev[j] = j;

  for (let i = 1; i <= la; i++) {
    curr[0] = i;
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= lb; j++) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= lb; j++) prev[j] = curr[j];
  }
  return prev[lb];
}

export function bigramSimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  if (a.length < 2 || b.length < 2) return a[0] === b[0] ? 0.5 : 0;

  const mapA = new Map<string, number>();
  for (let i = 0; i < a.length - 1; i++) {
    const bg = a.slice(i, i + 2);
    mapA.set(bg, (mapA.get(bg) || 0) + 1);
  }

  let intersection = 0;
  for (let i = 0; i < b.length - 1; i++) {
    const bg = b.slice(i, i + 2);
    const count = mapA.get(bg) || 0;
    if (count > 0) {
      intersection += 1;
      mapA.set(bg, count - 1);
    }
  }
  return (2 * intersection) / (a.length - 1 + (b.length - 1));
}

export function fuzzyTokenMatchScore(queryToken: string, candidateToken: string): number {
  if (!queryToken || !candidateToken) return 0;
  if (queryToken === candidateToken) return 1;
  if (candidateToken.startsWith(queryToken) && queryToken.length >= 4 && candidateToken.length - queryToken.length <= 3) {
    return 0.9;
  }
  if (queryToken.startsWith(candidateToken) && candidateToken.length >= 4 && queryToken.length - candidateToken.length <= 3) {
    return 0.86;
  }

  if (Math.abs(queryToken.length - candidateToken.length) > 2) return 0;

  const maxLen = Math.max(queryToken.length, candidateToken.length);
  const dist = levenshteinDistance(queryToken, candidateToken);
  const maxAllowedDist = maxLen >= 7 ? 2 : maxLen >= 4 ? 1 : 0;
  if (dist <= maxAllowedDist) {
    return 1 - dist / (maxLen + 1);
  }

  const dice = bigramSimilarity(queryToken, candidateToken);
  return dice >= 0.78 ? dice * 0.85 : 0;
}

export function scoreTokensAgainstDocument(
  queryTokens: string[],
  docTokens: string[],
  exactPhraseText = '',
  normalizedQuery = '',
): number {
  if (queryTokens.length === 0) return 0;
  let total = 0;

  if (normalizedQuery && normalizedQuery.length >= 4 && exactPhraseText.includes(normalizedQuery)) {
    total += 3.5;
  }

  for (const qt of queryTokens) {
    let best = 0;
    for (const dt of docTokens) {
      const s = fuzzyTokenMatchScore(qt, dt);
      if (s > best) best = s;
      if (best === 1) break;
    }
    if (best >= 0.65) {
      total += best;
    }
  }
  return total;
}

export interface PriceFilterIntent {
  minPricePkr?: number;
  maxPricePkr?: number;
  sortOrder?: 'cheapest' | 'expensive';
}

export function parsePriceFilterIntent(rawQuery: string): PriceFilterIntent {
  const norm = normalizeQueryText(rawQuery);
  const intent: PriceFilterIntent = {};

  if (/\b(cheapest|lowest|budget|affordable|inexpensive|least\s+expensive|sabse\s+sasta|sasta)\b/i.test(norm)) {
    intent.sortOrder = 'cheapest';
  } else if (/\b(most\s+expensive|priciest|highest\s+price|luxury\s+price|premium\s+price|mahanga)\b/i.test(norm)) {
    intent.sortOrder = 'expensive';
  }

  const parseNum = (s: string) => Number(s.replace(/,/g, ''));

  const betweenMatch = rawQuery.match(
    /(?:between|from)\s*(?:pkr|rs\.?)?\s*([\d,]{3,6})\s*(?:and|to|-)\s*(?:pkr|rs\.?)?\s*([\d,]{3,6})/i,
  );
  if (betweenMatch) {
    const a = parseNum(betweenMatch[1]);
    const b = parseNum(betweenMatch[2]);
    if (Number.isFinite(a) && Number.isFinite(b)) {
      intent.minPricePkr = Math.min(a, b);
      intent.maxPricePkr = Math.max(a, b);
      return intent;
    }
  }

  const underMatch =
    rawQuery.match(/(?:under|below|less\s+than|upto|up\s+to|max|within|<=|<)\s*(?:pkr|rs\.?)?\s*([\d,]{3,6})/i) ||
    rawQuery.match(/(?:pkr|rs\.?)?\s*([\d,]{3,6})\s*(?:se\s+kam|ke\s+andar|tak|یا\s*کم|سے\s*کم)/i);
  if (underMatch) {
    const val = parseNum(underMatch[1]);
    if (Number.isFinite(val) && val > 0) {
      intent.maxPricePkr = val;
    }
  }

  const aboveMatch =
    rawQuery.match(/(?:above|over|more\s+than|min|at\s+least|>=|>)\s*(?:pkr|rs\.?)?\s*([\d,]{3,6})/i) ||
    rawQuery.match(/(?:pkr|rs\.?)?\s*([\d,]{3,6})\s*(?:se\s+zyada|se\s+upar|سے\s*زیادہ)/i);
  if (aboveMatch) {
    const val = parseNum(aboveMatch[1]);
    if (Number.isFinite(val) && val > 0) {
      intent.minPricePkr = val;
    }
  }

  return intent;
}
