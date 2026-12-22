import { formatGameDate, getRelationCategory, RELATION_LABELS, TREATY_META } from '../data/translations';
import { getCumulativeFundingB, getInfluenceScore } from './globalSystems';
import type {
  AgreedActionProposal,
  ArmsItemizedBreakdown,
  ChatChannel,
  CountryData,
  DiplomaticMessage,
  DiplomaticRepresentative,
  GameState,
  InvestmentSectorAllocation,
  ResourceKey,
  Treaty,
  TreatyType,
} from '../types/game';

const STRATEGIC_RESOURCES: ResourceKey[] = ['oil', 'gas', 'lithium', 'uranium', 'gold', 'phosphate', 'iron', 'copper', 'water'];

export interface SelfInterestCheck {
  hasConflict: boolean;
  allyNamesAr: string[];
  allyNamesEn: string[];
  reasonAr?: string;
  reasonEn?: string;
}

export function checkRegionalSelfInterest(
  state: GameState,
  targetId: string,
  playerId: string
): SelfInterestCheck {
  const allies = Object.values(state.countries).filter(
    (c) => c.id !== targetId && c.id !== playerId && (state.relations[targetId]?.[c.id] ?? 0) >= 45
  );
  const conflicted = allies.filter((ally) => {
    const playerRel = state.relations[playerId]?.[ally.id] ?? 0;
    const atWarWithAlly = state.conflicts.some(
      (cf) =>
        cf.status === 'active_war' &&
        ((cf.attackerId === playerId && cf.defenderId === ally.id) ||
          (cf.attackerId === ally.id && cf.defenderId === playerId))
    );
    return atWarWithAlly || playerRel <= -25;
  });

  if (conflicted.length === 0) {
    return { hasConflict: false, allyNamesAr: [], allyNamesEn: [] };
  }
  const top = conflicted.slice(0, 2);
  const allyNamesAr = top.map((a) => a.nameAr);
  const allyNamesEn = top.map((a) => a.nameEn);
  return {
    hasConflict: true,
    allyNamesAr,
    allyNamesEn,
    reasonAr: `حفاظاً على مصالحنا الوطنية وتوازن علاقاتنا مع حلفائنا الإقليميين (${allyNamesAr.join('، ')})، لا نستطيع تمرير التزامات تضر بوضعنا الإقليمي دون ضمانات متبادلة.`,
    reasonEn: `To protect our national interests and ties with key regional allies (${allyNamesEn.join(', ')}), we cannot endorse terms that jeopardize our regional standing without clear guarantees.`,
  };
}

export interface DiplomaticAIResponse {
  replyText: string;
  tone: 'warm' | 'neutral' | 'cautious' | 'firm' | 'hostile';
  relationshipDelta: number;
  memoryNote: string;
  treatyDecision: 'none' | 'accept' | 'reject' | 'counteroffer' | 'modify' | 'delay' | 'refer';
  counterTerms?: string;
  intentDetected: 'question' | 'offer' | 'counteroffer' | 'complaint' | 'request' | 'threat' | 'statement' | 'meeting' | 'treaty';
  agreedAction?: AgreedActionProposal;
  aiSource: 'gemini' | 'local';
}

export function normalizeDigits(text: string): string {
  return text
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٬,]/g, '')
    .replace(/٫/g, '.');
}

export function isArmsPurchaseMessage(text: string): boolean {
  const low = normalizeDigits(text).toLowerCase();
  return /(شراء\s*(ال)?[أاإ]سلح|صفق[ةه]\s*(ال)?[أاإ]سلح|صفق[ةه]\s*سلاح|صفق[ةه]\s*دفاع|نشتري\s*[أاإ]سلح|تسليح\s*(جيش|قوات|الدول)|شراء\s*(مقاتل|طائر|دباب|صواريخ|دفاع\s*جوي|سفن|فرقاط|غواص|مسيرات)|عق[دو]\s*توريد\s*[أاإ]سلح|arms\s*deal|buy\s*weapons|purchase\s*weapons|weapons?\s*deal|weapons?\s*package|defense\s*deal|military\s*purchase|buy\s*arms|procure\s*weapons|procure\s*arms)/.test(low);
}

export function parseArmsDealAmountB(text: string): number | null {
  const norm = normalizeDigits(text).toLowerCase();
  // Match amount with unit (Arabic or English)
  const unitRegex = /(\d+(?:\.\d+)?)\s*(تريليون|trillion|tn|مليار(?:ات)?|بليون|billion|bn|b\b|مليون|million|m\b)/i;
  const m = norm.match(unitRegex);
  if (m) {
    const val = parseFloat(m[1]);
    if (!Number.isFinite(val) || val <= 0) return null;
    const unit = m[2];
    let billions = val;
    if (/تريليون|trillion|tn/.test(unit)) billions = val * 1000;
    else if (/مليون|million|m/.test(unit)) billions = val / 1000;
    return Number(Math.max(0.15, Math.min(500, billions)).toFixed(2));
  }
  // Handle "$120B" or "USD 120 billion" style
  const dollarMatch = norm.match(/\$\s*(\d+(?:\.\d+)?)\s*(b|bn|m|t)?/i);
  if (dollarMatch) {
    const val = parseFloat(dollarMatch[1]);
    if (!Number.isFinite(val) || val <= 0) return null;
    const u = (dollarMatch[2] || 'b').toLowerCase();
    const billions = u === 'm' ? val / 1000 : u === 't' ? val * 1000 : val;
    return Number(Math.max(0.15, Math.min(500, billions)).toFixed(2));
  }
  // Bare phrasing like "بقيمة 120" when clearly an arms deal
  const bareMatch = norm.match(/(?:بقيم[ةه]|بمبلغ|قيمتها|بـ)\s*(\d+(?:\.\d+)?)/);
  if (bareMatch) {
    const val = parseFloat(bareMatch[1]);
    if (Number.isFinite(val) && val > 0) {
      return Number(Math.max(0.15, Math.min(500, val)).toFixed(2));
    }
  }
  return null;
}

function parseClauseAmountB(norm: string, keywordPattern: string): number | undefined {
  // Match either "<num> <unit> ... <keyword>" or "<keyword> ... <num> <unit>"
  const fwd = new RegExp(`(\\d+(?:\\.\\d+)?)\\s*(مليار(?:ات)?|بليون|billion|bn|مليون|million)?(?:\\s+منها|\\s+لـ|\\s+على|\\s+في)?\\s*(?:${keywordPattern})`, 'i');
  const rev = new RegExp(`(?:${keywordPattern})[^\\d]{0,18}(\\d+(?:\\.\\d+)?)\\s*(مليار(?:ات)?|بليون|billion|bn|مليون|million)?`, 'i');
  const m1 = norm.match(fwd);
  if (m1) {
    const val = parseFloat(m1[1]);
    const u = (m1[2] || 'مليار').toLowerCase();
    if (Number.isFinite(val) && val > 0) {
      return Number((/مليون|million/.test(u) ? val / 1000 : val).toFixed(2));
    }
  }
  const m2 = norm.match(rev);
  if (m2) {
    const val = parseFloat(m2[1]);
    const u = (m2[2] || 'مليار').toLowerCase();
    if (Number.isFinite(val) && val > 0) {
      return Number((/مليون|million/.test(u) ? val / 1000 : val).toFixed(2));
    }
  }
  return undefined;
}

export function parseArmsBreakdown(text: string): ArmsItemizedBreakdown | undefined {
  const norm = normalizeDigits(text).toLowerCase();
  const bd: ArmsItemizedBreakdown = {};
  const airDef = parseClauseAmountB(norm, '[أاإ]نظم[ةه]?\\s*دفاع\\s*جوي|دفاع\\s*جوي|منظومات\\s*دفاع|air\\s*defense|sam');
  const ammo = parseClauseAmountB(norm, 'ذخائر|ذخير[ةه]|ammo|ammunition|shells|missiles');
  const maint = parseClauseAmountB(norm, 'صيان[ةه](?:\\s*وتطوير)?|تطوير\\s*[أاإ]سلح|تحديث|قطع\\s*غيار|maintenance|upgrade|moderniz|spares');
  const av = parseClauseAmountB(norm, 'مقاتل|طيران|طائر|fighter|aviation|aircraft');
  const nav = parseClauseAmountB(norm, 'بحري|سفن|فرقاط|غواص|naval|ships|frigate|submarine');
  const arm = parseClauseAmountB(norm, 'دباب|مدرع|tank|armor|ifv');
  const art = parseClauseAmountB(norm, 'مدفعي|راجم|artillery|mlrs');
  const drn = parseClauseAmountB(norm, 'مسير|درون|drone|ucav');

  if (airDef) bd.airDefenseB = airDef;
  if (ammo) bd.ammoB = ammo;
  if (maint) bd.maintenanceB = maint;
  if (av) bd.aviationB = av;
  if (nav) bd.navalB = nav;
  if (arm) bd.armorB = arm;
  if (art) bd.artilleryB = art;
  if (drn) bd.dronesB = drn;
  return Object.keys(bd).length > 0 ? bd : undefined;
}

export function isSovereignInvestmentMessage(text: string): boolean {
  const low = normalizeDigits(text).toLowerCase();
  return /(استثمار|نستثمر|تستثمر|ضخ\s*استثمار|invest\b|investment\b)/.test(low) && !isArmsPurchaseMessage(text);
}

export function parseSovereignInvestment(text: string, fallbackB: number): {
  totalB: number;
  annualProfitPct: number;
  sectors: InvestmentSectorAllocation[];
} {
  const norm = normalizeDigits(text).toLowerCase();
  const parsedTotal = parseArmsDealAmountB(text);
  const totalB = parsedTotal ?? fallbackB;
  const pctMatch = norm.match(/(?:ربح|[أا]رباح|عائد|نسب[ةه]|profit|return|roi)[^\d]{0,14}(\d+(?:\.\d+)?)\s*%?/);
  const barePctMatch = norm.match(/(\d+(?:\.\d+)?)\s*%/);
  const rawPct = pctMatch ? parseFloat(pctMatch[1]) : barePctMatch ? parseFloat(barePctMatch[1]) : 12;
  const annualProfitPct = Number(Math.max(4, Math.min(28, Number.isFinite(rawPct) ? rawPct : 12)).toFixed(1));

  const matched: { sector: InvestmentSectorAllocation['sector']; labelAr: string; labelEn: string }[] = [];
  if (/(صناع|مصان|مصنع|industr|manufactur|factory)/.test(norm)) {
    matched.push({ sector: 'industry', labelAr: 'الصناعات المحلية والمصانع', labelEn: 'Local Industries & Manufacturing' });
  }
  if (/(ميناء|موانئ|موانى|port|maritime|harbor)/.test(norm)) {
    matched.push({ sector: 'ports', labelAr: 'الموانئ والممرات البحرية', labelEn: 'Ports & Maritime Hubs' });
  }
  if (/(طاق|كهرب|نفط|غاز|شمس|energy|power|oil|gas|solar)/.test(norm)) {
    matched.push({ sector: 'energy', labelAr: 'الطاقة والكهرباء', labelEn: 'Energy & Power' });
  }
  if (/(سكك|سكه|قطار|نقل|rail|transport)/.test(norm)) {
    matched.push({ sector: 'rail', labelAr: 'السكك الحديدية والنقل', labelEn: 'Rail & Transport' });
  }
  if (/(تقن|تكنولوج|رقاق|ذكاء|tech|ai|chip)/.test(norm)) {
    matched.push({ sector: 'tech', labelAr: 'التقنية والابتكار', labelEn: 'Technology & Innovation' });
  }
  if (/(زراع|غذاء|قمح|agro|agri|food)/.test(norm)) {
    matched.push({ sector: 'agro', labelAr: 'الزراعة والأمن الغذائي', labelEn: 'Agriculture & Food Security' });
  }
  if (matched.length === 0) {
    matched.push({ sector: 'industry', labelAr: 'الصناعات المحلية والمصانع', labelEn: 'Local Industries & Manufacturing' });
  }
  const perSector = Number((totalB / matched.length).toFixed(2));
  const sectors: InvestmentSectorAllocation[] = matched.map((m, idx) => ({
    ...m,
    amountB: idx === matched.length - 1 ? Number((totalB - perSector * (matched.length - 1)).toFixed(2)) : perSector,
  }));
  return { totalB, annualProfitPct, sectors };
}

export interface ParsedItemizedProject {
  items: { type: string; qty: number; labelAr: string; labelEn: string }[];
  totalB: number;
  durationDays: number;
  exchangeTermsAr?: string;
  exchangeTermsEn?: string;
  primaryCategory: 'energy' | 'factory' | 'port' | 'rail' | 'tech' | 'agro' | 'defense';
}

const INFRA_ITEM_SPECS: Array<{
  type: string;
  regex: RegExp;
  labelAr: string;
  labelEn: string;
  unitCostB: number;
  category: ParsedItemizedProject['primaryCategory'];
}> = [
  { type: 'airport', regex: /(?:(\d+)\s*)?(?:مطار(?:ات)?|airports?)/i, labelAr: 'مطار', labelEn: 'Airport', unitCostB: 0.9, category: 'port' },
  { type: 'solar', regex: /(?:(\d+)\s*)?(?:محط(?:[ةه]|ات)\s*(?:ال)?طاق[ةه]\s*(?:ال)?شمس(?:ي[ةه])?|طاق[ةه]\s*شمس(?:ي[ةه])?|solar(?:\s*plants?)?)/i, labelAr: 'محطة طاقة شمسية', labelEn: 'Solar Plant', unitCostB: 0.55, category: 'energy' },
  { type: 'port', regex: /(?:(\d+)\s*)?(?:ميناء|موانئ|موانى|seaports?|ports?)/i, labelAr: 'ميناء', labelEn: 'Port', unitCostB: 1.4, category: 'port' },
  { type: 'factory', regex: /(?:(\d+)\s*)?(?:مصنع|مصانع|factor(?:y|ies)|plants?)/i, labelAr: 'مصنع', labelEn: 'Factory', unitCostB: 0.85, category: 'factory' },
  { type: 'hospital', regex: /(?:(\d+)\s*)?(?:مستشف(?:ى|يات)|hospitals?)/i, labelAr: 'مستشفى', labelEn: 'Hospital', unitCostB: 0.45, category: 'tech' },
  { type: 'rail', regex: /(?:(\d+)\s*)?(?:خط(?:وط)?\s*)?(?:سك[ةه]\s*حديد|قطار(?:ات)?|rail(?:ways?|lines?)?)/i, labelAr: 'خط سكة حديد', labelEn: 'Rail Line', unitCostB: 1.25, category: 'rail' },
  { type: 'road', regex: /(?:(\d+)\s*)?(?:طريق|طرق|جسر|جسور|highways?|roads?|bridges?)/i, labelAr: 'طريق/جسر', labelEn: 'Road/Bridge', unitCostB: 0.5, category: 'rail' },
  { type: 'power', regex: /(?:(\d+)\s*)?(?:محط(?:[ةه]|ات)\s*(?:ال)?كهرب(?:اء)?|power\s*plants?)/i, labelAr: 'محطة كهرباء', labelEn: 'Power Plant', unitCostB: 0.95, category: 'energy' },
  { type: 'school', regex: /(?:(\d+)\s*)?(?:مدرس[ةه]|مدارس|جامع[ةه]|جامعات|schools?|universit(?:y|ies))/i, labelAr: 'مدرسة/جامعة', labelEn: 'School/Univ.', unitCostB: 0.3, category: 'tech' },
  { type: 'housing', regex: /(?:(\d+)\s*)?(?:مدين[ةه]\s*سكني[ةه]|مدن\s*سكني[ةه]|وحدات?\s*سكني[ةه]|housing\s*cit(?:y|ies)|apartments?)/i, labelAr: 'مدينة سكنية', labelEn: 'Housing City', unitCostB: 1.1, category: 'factory' },
  { type: 'desalination', regex: /(?:(\d+)\s*)?(?:محط(?:[ةه]|ات)\s*)?(?:تحلي[ةه](?:\s*(?:ال)?مياه)?|محط(?:[ةه]|ات)\s*مياه|desalination)/i, labelAr: 'محطة تحلية مياه', labelEn: 'Desalination Plant', unitCostB: 0.65, category: 'energy' },
  { type: 'farm', regex: /(?:(\d+)\s*)?(?:مزرع[ةه]|مزارع|صوامع|farms?|silos?)/i, labelAr: 'مزرعة/صوامع', labelEn: 'Farm/Silos', unitCostB: 0.4, category: 'agro' },
];

export function parseItemizedInfrastructureProject(
  text: string,
  fallbackB = 4
): ParsedItemizedProject | null {
  const norm = normalizeDigits(text).toLowerCase();
  const buildVerb = /(بناء|إنشاء|انشاء|تشيد|تشييد|تنفيذ|تطوير|تأهيل|مشروع|build|construct|develop|infrastructure)/.test(norm);
  if (!buildVerb) return null;

  const items: ParsedItemizedProject['items'] = [];
  let autoCostB = 0;

  for (const spec of INFRA_ITEM_SPECS) {
    const m = norm.match(spec.regex);
    if (!m) continue;
    const rawQty = m[1] ? parseInt(m[1], 10) : 1;
    const qty = Number.isFinite(rawQty) && rawQty > 0 ? Math.min(50, rawQty) : 1;
    items.push({ type: spec.type, qty, labelAr: spec.labelAr, labelEn: spec.labelEn });
    autoCostB += qty * spec.unitCostB;
  }

  if (items.length === 0) return null;
  // Require either >=2 infrastructure items OR an explicit quantity >1 OR explicit exchange clause "مقابل"
  const totalUnits = items.reduce((s, i) => s + i.qty, 0);
  const hasExchange = /(مقابل|نظير|بمقابل|in\s+exchange\s+for|in\s+return\s+for)/i.test(text);
  if (items.length < 2 && totalUnits <= 1 && !hasExchange) return null;

  const explicitAmountB = parseArmsDealAmountB(text);
  const totalB = Number(Math.max(0.8, Math.min(250, explicitAmountB ?? (autoCostB > 0 ? autoCostB : fallbackB))).toFixed(2));
  const durationDays = Math.max(18, Math.min(90, 15 + totalUnits * 4));

  let exchangeTermsAr: string | undefined;
  let exchangeTermsEn: string | undefined;
  const exMatch = text.match(/(?:مقابل|نظير|بمقابل)\s+([^.!؟\n]{3,90})/);
  const exMatchEn = text.match(/(?:in\s+exchange\s+for|in\s+return\s+for)\s+([^.!?\n]{3,90})/i);
  if (exMatch) {
    const term = exMatch[1].trim();
    exchangeTermsAr = `مقابل: ${term}`;
    exchangeTermsEn = `In exchange for: ${term}`;
  } else if (exMatchEn) {
    const term = exMatchEn[1].trim();
    exchangeTermsAr = `مقابل: ${term}`;
    exchangeTermsEn = `In exchange for: ${term}`;
  }

  const primaryCategory = INFRA_ITEM_SPECS.find((s) => s.type === items[0].type)?.category ?? 'factory';
  return { items, totalB, durationDays, exchangeTermsAr, exchangeTermsEn, primaryCategory };
}

function parseDealDurationMonths(text: string, amountB: number): { durationMonths: number; paymentMode?: 'installments' | 'lump_sum' } {
  const norm = normalizeDigits(text).toLowerCase();
  const yearsMatch = norm.match(/(\d+)\s*(سنوات|سنة|سنين|عام|أعوام|years?|yrs?)/);
  if (yearsMatch) {
    const yrs = Math.max(1, Math.min(10, parseInt(yearsMatch[1], 10)));
    const isInst = /(تقسيط|[أا]قساط|على مدى|خلال|دفعات|installment|annual|per year|over)/.test(norm);
    return { durationMonths: yrs * 12, paymentMode: isInst ? 'installments' : undefined };
  }
  const monthsMatch = norm.match(/(\d+)\s*(شهر|أشهر|شهور|months?)/);
  if (monthsMatch) {
    const mo = Math.max(4, Math.min(120, parseInt(monthsMatch[1], 10)));
    const isInst = /(تقسيط|[أا]قساط|دفعات|installment)/.test(norm);
    return { durationMonths: mo, paymentMode: isInst ? 'installments' : undefined };
  }
  const cashHint = /(كاش|نقدا|نقداً|دفعة واحدة|فوراً|فورا|cash|lump\s*sum|upfront|immediately)/.test(norm);
  const instHint = /(تقسيط|[أا]قساط|دفعات|installment|financing|credit)/.test(norm);
  const defaultMonths = amountB >= 80 ? 24 : amountB >= 30 ? 18 : amountB >= 10 ? 12 : 6;
  return {
    durationMonths: defaultMonths,
    paymentMode: cashHint ? 'lump_sum' : instHint ? 'installments' : undefined,
  };
}

export function detectIntent(text: string): DiplomaticAIResponse['intentDetected'] {
  const t = text.toLowerCase();
  if (isArmsPurchaseMessage(t)) return 'offer';
  if (/(حرب|تهديد|عقوب|سلاح|هجوم|threat|attack|war|sanction|destroy|ultimatum)/.test(t)) return 'threat';
  if (/(قمة|اجتماع|لقاء|زيار|summit|meeting|visit|conference|talk)/.test(t)) return 'meeting';
  if (/(معاهد|اتفاق|تجار|دفاع مشترك|طاقة|نفط|غاز|ليثيوم|يورانيوم|ذهب|معادن|فوسفات|مياه|سدود|سيبران|قمر صناعي|مضيق|بحري|إعمار|هجر|حدود|استثمار|سلام|نووي|مفاعل|ذري|مطار|شمسية|مقابل|treaty|agreement|trade|pact|peace|deal|energy|oil|gas|mineral|lithium|uranium|water|cyber|satellite|strait|maritime|reconstruction|migration|border|investment|nuclear|reactor|airport|solar)/.test(t)) return 'treaty';
  if (/(مقابل|تعديل|بديل|counter|modify|instead|revise)/.test(t)) return 'counteroffer';
  if (/(شكوى|احتجاج|قلق|خطأ|خلاف|توتر|complain|protest|concern|dispute|tension|violation)/.test(t)) return 'complaint';
  if (/(نرجو|نطلب|مساعد|دعم|قرض|request|help|aid|support|loan|assist)/.test(t)) return 'request';
  if (/(عرض|نقدم|نقترح|offer|propose|willing)/.test(t)) return 'offer';
  if (/(هل|كيف|لماذا|ما رأيك|متى|\?|how|why|what|when|would you)/.test(t)) return 'question';
  return 'statement';
}

export function buildCompactDiplomaticContext(
  state: GameState,
  targetCountryId: string,
  rep: DiplomaticRepresentative,
  channel: ChatChannel,
  pendingTreaty?: Treaty
) {
  const player = state.countries[state.playerCountryId];
  const target = state.countries[targetCountryId];
  const rel = state.relations[player.id]?.[target.id] ?? 0;
  const recentMemory = state.diplomaticMemory
    .filter((m) => m.countryId === target.id)
    .slice(0, 6)
    .map((m) => `[${m.dateLabel}] ${m.fact}`);
  const activeTreaties = state.treaties
    .filter((t) => t.status === 'active' && t.parties.includes(player.id) && t.parties.includes(target.id))
    .map((t) => `${t.titleEn} (${t.type}, remaining ${t.remainingMonths}m)`);
  const recentMessages = state.chats
    .filter((m) => m.countryId === target.id)
    .slice(-8)
    .map((m) => `${m.sender === 'player' ? player.nameEn : rep.nameEn}: ${m.text}`);

  const atWar = state.conflicts.some(
    (c) =>
      c.status === 'active_war' &&
      ((c.attackerId === player.id && c.defenderId === target.id) ||
        (c.attackerId === target.id && c.defenderId === player.id))
  );

  const influenceScore = getInfluenceScore(state, player.id, target.id);
  const cumulativeFundingB = getCumulativeFundingB(state, player.id, target.id);
  const selfInterest = checkRegionalSelfInterest(state, target.id, player.id);

  const regionalAllies = Object.values(state.countries)
    .filter((c) => c.id !== target.id && (state.relations[target.id]?.[c.id] ?? 0) >= 45)
    .slice(0, 5)
    .map((c) => `${c.nameEn} (${state.relations[target.id][c.id]})`);
  const regionalRivals = Object.values(state.countries)
    .filter((c) => c.id !== target.id && (state.relations[target.id]?.[c.id] ?? 0) <= -25)
    .slice(0, 4)
    .map((c) => `${c.nameEn} (${state.relations[target.id][c.id]})`);

  const summarizeResources = (c: CountryData) =>
    STRATEGIC_RESOURCES.reduce<Record<string, { prod: number; cons: number; reserves: number }>>((acc, k) => {
      const r = c.resources[k];
      if (r) acc[k] = { prod: r.production, cons: r.consumption, reserves: r.reserves };
      return acc;
    }, {});

  const openTensionsWithPlayer = (state.tensions ?? [])
    .filter((t) => t.status === 'open' && t.parties.includes(player.id) && t.parties.includes(target.id))
    .map((t) => ({
      category: t.category,
      severity: t.severity,
      resourceKey: t.resourceKey,
      title: state.language === 'ar' ? t.titleAr : t.titleEn,
    }));

  return {
    language: state.language,
    date: formatGameDate(state.year, state.month, state.language, state.day ?? 1),
    channel,
    playerCountry: {
      id: player.id,
      nameAr: player.nameAr,
      nameEn: player.nameEn,
      gdpB: player.economy.gdpB,
      treasuryB: player.economy.treasuryB,
      stability: Math.round(player.government.stability),
      debtPctGdp: Math.round((player.economy.debtB / Math.max(1, player.economy.gdpB)) * 100),
      activePersonnelK: player.military.activePersonnelK,
      readiness: Math.round(player.military.readiness),
      arabLeagueMember: player.organizations.includes('arab_league'),
      resources: summarizeResources(player),
    },
    targetCountry: {
      id: target.id,
      nameAr: target.nameAr,
      nameEn: target.nameEn,
      gdpB: target.economy.gdpB,
      treasuryB: target.economy.treasuryB,
      stability: Math.round(target.government.stability),
      debtPctGdp: Math.round((target.economy.debtB / Math.max(1, target.economy.gdpB)) * 100),
      inflationPct: target.economy.inflationPct,
      unemploymentPct: target.economy.unemploymentPct,
      readiness: Math.round(target.military.readiness),
      ammoLow: (target.military.ammoStock ?? 120000) < (target.military.ammoCapacity ?? 600000) * 0.25,
      unSanctioned: Boolean(target.unSanctions?.active),
      priority: target.aiPolicyPriority,
      orgs: target.organizations,
      atWarWithPlayer: atWar,
      arabLeagueMember: target.organizations.includes('arab_league'),
      resources: summarizeResources(target),
      regionalAllies,
      regionalRivals,
    },
    representative: {
      nameAr: rep.nameAr,
      nameEn: rep.nameEn,
      titleAr: rep.titleAr,
      titleEn: rep.titleEn,
      role: rep.role,
      personalityAr: rep.personalityAr,
      personalityEn: rep.personalityEn,
      style: rep.negotiationStyle,
      interests: state.language === 'ar' ? rep.interestsAr : rep.interestsEn,
      objectives: state.language === 'ar' ? rep.objectivesAr : rep.objectivesEn,
    },
    relationshipScore: rel,
    relationshipCategory: RELATION_LABELS[getRelationCategory(rel)][state.language],
    influenceScore,
    cumulativeFundingB,
    regionalSelfInterestConflict: selfInterest.hasConflict
      ? { allies: state.language === 'ar' ? selfInterest.allyNamesAr : selfInterest.allyNamesEn }
      : null,
    openTensionsWithPlayer,
    activeTreaties,
    recentMemory,
    recentMessages,
    pendingTreaty: pendingTreaty
      ? {
          id: pendingTreaty.id,
          type: pendingTreaty.type,
          title: state.language === 'ar' ? pendingTreaty.titleAr : pendingTreaty.titleEn,
          terms: state.language === 'ar' ? pendingTreaty.termsAr : pendingTreaty.termsEn,
          financialObligationB: pendingTreaty.financialObligationB,
          durationMonths: pendingTreaty.durationMonths,
        }
      : null,
  };
}

export function evaluateTreatyLocally(
  target: CountryData,
  player: CountryData,
  rel: number,
  treatyType: TreatyType,
  financialObligationB: number,
  lang: 'ar' | 'en',
  influenceScore = 0,
  selfInterest?: SelfInterestCheck
): { decision: DiplomaticAIResponse['treatyDecision']; reason: string; counterTerms?: string } {
  // Financial obligation from player perspective: positive means player pays target
  const sweetner = financialObligationB > 0 ? Math.min(22, financialObligationB * 6) : Math.max(-25, financialObligationB * 7);
  const sharedOrg = target.organizations.some((o) => player.organizations.includes(o) && o !== 'un');
  const influenceBonus = Math.round(influenceScore * 0.45);
  const sensitiveTreaty =
    treatyType === 'mutual_defense' ||
    treatyType === 'defense_coop' ||
    treatyType === 'strategic_partnership' ||
    treatyType === 'maritime_strait' ||
    treatyType === 'nuclear_military';
  const selfInterestPenalty = selfInterest?.hasConflict ? (sensitiveTreaty ? 32 : 14) : 0;
  const score = rel + sweetner + (sharedOrg ? 10 : 0) + influenceBonus - selfInterestPenalty;

  const thresholds: Record<TreatyType, number> = {
    trade: 5,
    investment: 8,
    science: -5,
    humanitarian: -15,
    non_aggression: -20,
    energy: 10,
    water: 16,
    tech_exchange: 18,
    defense_coop: 28,
    mutual_defense: 48,
    peace: -35,
    strategic_partnership: 38,
    resource_supply: 8,
    cyber_security: 14,
    maritime_strait: 12,
    reconstruction: 4,
    migration: 2,
    nuclear_peaceful: 10,
    nuclear_military: 48,
  };

  const req = thresholds[treatyType];
  if (selfInterest?.hasConflict && sensitiveTreaty && influenceScore < 55) {
    return {
      decision: 'counteroffer',
      reason: (lang === 'ar' ? selfInterest.reasonAr : selfInterest.reasonEn) ?? '',
      counterTerms: lang === 'ar'
        ? `نطلب تعهدات صريحة بعدم الإضرار بمصالح حلفائنا أو تقديم ضمانة سياسية واقتصادية موازية.`
        : `We require explicit non-interference guarantees toward our allies or an equivalent strategic/economic offset.`,
    };
  }
  if (score >= req + 8) {
    const infNote = influenceScore >= 30
      ? (lang === 'ar' ? ' ومع تقديرنا الكبير لدعمكم التمويلي المؤثر لاقتصادنا، نمنح الاتفاقية أولوية قصوى.' : ' In recognition of your substantial financial backing, we prioritize this pact.')
      : '';
    return {
      decision: 'accept',
      reason: (lang === 'ar'
        ? `توافق هذه الاتفاقية (${TREATY_META[treatyType].ar}) مع مصالح ${target.nameAr} الاستراتيجية ومستوى العلاقات الحالي.`
        : `This ${TREATY_META[treatyType].en} aligns well with ${target.nameEn}'s strategic priorities and current ties.`) + infNote,
    };
  }
  if (score >= req - 8) {
    const counter = lang === 'ar'
      ? `نقترح تعديل بعض البنود الجمركية وإضافة ضمانة سنوية أو رفع المساهمة المالية بنحو $0.5 مليار.`
      : `We propose refining customs terms and adding a joint review guarantee or ~$0.5B annual commitment.`;
    return {
      decision: 'counteroffer',
      reason: lang === 'ar'
        ? `نبدي انفتاحاً مبدئياً على المقترح، لكننا نطلب تعديلاً محدوداً لتحقيق توازن أوضح.`
        : `We are open in principle, though we request targeted revisions for a balanced framework.`,
      counterTerms: counter,
    };
  }
  if (score >= req - 20) {
    return {
      decision: 'refer',
      reason: lang === 'ar'
        ? `يتطلب هذا الملف مراجعة مجلس الوزراء واللجنة الفنية لدينا قبل منح الموافقة النهائية.`
        : `This file requires review by our cabinet and technical committees before final approval.`,
    };
  }
  return {
    decision: 'reject',
    reason: selfInterest?.hasConflict
      ? ((lang === 'ar' ? selfInterest.reasonAr : selfInterest.reasonEn) ?? '')
      : lang === 'ar'
      ? `الظروف السياسية الحالية ومستوى الثقة لا يسمحان لـ ${target.nameAr} بتوقيع هذه الاتفاقية في الوقت الراهن.`
      : `Current political conditions and trust levels do not allow ${target.nameEn} to ratify this agreement at present.`,
  };
}

export function generateLocalDiplomaticReply(
  state: GameState,
  targetCountryId: string,
  rep: DiplomaticRepresentative,
  channel: ChatChannel,
  playerMessage: string,
  attachedTreaty?: Treaty
): DiplomaticAIResponse {
  const lang = state.language;
  const player = state.countries[state.playerCountryId];
  const target = state.countries[targetCountryId];
  const rel = state.relations[player.id]?.[target.id] ?? 0;
  const intent = detectIntent(playerMessage);
  const atWar = state.conflicts.some(
    (c) =>
      c.status === 'active_war' &&
      ((c.attackerId === player.id && c.defenderId === target.id) ||
        (c.attackerId === target.id && c.defenderId === player.id))
  );

  const memoryHits = state.diplomaticMemory.filter((m) => m.countryId === target.id).slice(0, 2);
  const memoryRef = memoryHits.length > 0
    ? (lang === 'ar' ? ` ومع أخذنا في الاعتبار سجلنا الأخير (${memoryHits[0].fact})` : ` Considering our recent record (${memoryHits[0].fact}),`)
    : '';

  const channelPrefixMap: Record<ChatChannel, { ar: string; en: string; bonus: number }> = {
    official: { ar: '', en: '', bonus: 0 },
    private: { ar: '[محادثة خاصة] ', en: '[Private] ', bonus: 1 },
    secret: { ar: '[قناة سرية غير معلنة] ', en: '[Off-the-record secret channel] ', bonus: 1 },
    summit: { ar: '[جلسة قمة ثنائية] ', en: '[Bilateral Summit] ', bonus: 3 },
    economic_forum: { ar: '[المنتدى الاقتصادي] ', en: '[Economic Forum] ', bonus: 2 },
    military_hotline: { ar: '[الخط العسكري الساخن] ', en: '[Military Hotline] ', bonus: 0 },
    mediation: { ar: '[جلسة الوساطة والتهدئة] ', en: '[Mediation Session] ', bonus: 2 },
    press_conference: { ar: '[تصريح إعلامي مشترك] ', en: '[Joint Press Briefing] ', bonus: 1 },
  };
  const chMeta = channelPrefixMap[channel] ?? channelPrefixMap.official;
  const secretPrefix = chMeta[lang];

  const influenceScore = getInfluenceScore(state, player.id, target.id);
  const selfInterest = checkRegionalSelfInterest(state, target.id, player.id);
  const openTension = (state.tensions ?? []).find(
    (t) => t.status === 'open' && t.parties.includes(player.id) && t.parties.includes(target.id)
  );

  // Handle attached treaty explicitly
  if (attachedTreaty) {
    const evalRes = evaluateTreatyLocally(
      target,
      player,
      rel,
      attachedTreaty.type,
      attachedTreaty.financialObligationB,
      lang,
      influenceScore,
      selfInterest
    );
    const tone: DiplomaticAIResponse['tone'] =
      evalRes.decision === 'accept' ? 'warm' : evalRes.decision === 'reject' ? 'firm' : 'cautious';
    const delta = evalRes.decision === 'accept' ? 6 : evalRes.decision === 'reject' ? -3 : 2;
    return {
      replyText: `${secretPrefix}${evalRes.reason}${evalRes.counterTerms ? ' ' + evalRes.counterTerms : ''}`,
      tone,
      relationshipDelta: delta,
      memoryNote: lang === 'ar'
        ? `رد ${rep.nameAr} على مقترح ${attachedTreaty.titleAr} بقرار: ${evalRes.decision}.`
        : `${rep.nameEn} responded to ${attachedTreaty.titleEn} with: ${evalRes.decision}.`,
      treatyDecision: evalRes.decision,
      counterTerms: evalRes.counterTerms,
      intentDetected: 'treaty',
      aiSource: 'local',
    };
  }

  // Handle war state
  if (atWar && intent !== 'treaty') {
    const reply = lang === 'ar'
      ? `${secretPrefix}بلدانا في حالة مواجهة عسكرية نشطة. إن كنتم تسعون إلى التهدئة، اقترحوا وقفاً لإطلاق النار أو معاهدة سلام رسمية بضمانات واضحة.`
      : `${secretPrefix}Our nations are in active conflict. If you seek de-escalation, submit a formal ceasefire or peace treaty proposal with clear guarantees.`;
    return {
      replyText: reply,
      tone: 'hostile',
      relationshipDelta: 0,
      memoryNote: lang === 'ar' ? `تواصل أثناء الحرب مع ${target.nameAr}.` : `Wartime exchange with ${target.nameEn}.`,
      treatyDecision: 'none',
      intentDetected: intent,
      aiSource: 'local',
    };
  }

  const styleLineAr: Record<DiplomaticRepresentative['negotiationStyle'], string> = {
    pragmatic: 'نقيّم المقترحات على أساس الفائدة الاقتصادية المباشرة للطرفين.',
    assertive: 'نحن منفتحون على الحوار شرط الاحترام الكامل لسيادتنا ومصالحنا الأمنية.',
    cooperative: 'نرحب دوماً بالعمل متعدد الأطراف ونقل المعرفة والتقنية.',
    cautious: 'نفضل التدرج في الخطوات والتأكد من وجود آليات متابعة واضحة.',
    ideological: 'مواقفنا تستند إلى مبادئ ثابتة وتاريخ علاقاتنا الإقليمية.',
    commercial: 'نركز على فتح الأسواق، خفض التعرفة الجمركية، وتشجيع الاستثمار المشترك.',
  };

  const styleLineEn: Record<DiplomaticRepresentative['negotiationStyle'], string> = {
    pragmatic: 'We evaluate proposals strictly on measurable bilateral returns.',
    assertive: 'We remain open to dialogue provided our sovereignty and security interests are respected.',
    cooperative: 'We welcome multilateral cooperation, innovation, and technology sharing.',
    cautious: 'We prefer staged commitments backed by enforceable oversight mechanisms.',
    ideological: 'Our stance is guided by long-standing principles and regional alignments.',
    commercial: 'We prioritize customs facilitation, port connectivity, and joint investment.',
  };

  let replyText = '';
  let tone: DiplomaticAIResponse['tone'] = rel >= 30 ? 'warm' : rel <= -20 ? 'firm' : 'neutral';
  let relationshipDelta = 1;

  if (intent === 'threat') {
    tone = 'hostile';
    relationshipDelta = -8;
    replyText = lang === 'ar'
      ? `${secretPrefix}نرفض لغة التهديد بشكل قاطع. ${target.nameAr} قادرة على حماية مصالحها، وننصح بالعودة إلى القنوات الدبلوماسية الرصينة لتفادي خسائر فادحة للطرفين.`
      : `${secretPrefix}We firmly reject threatening language. ${target.nameEn} is fully capable of defending its interests; sober diplomacy serves both nations better.`;
  } else if (intent === 'meeting') {
    tone = rel >= 0 ? 'warm' : 'cautious';
    relationshipDelta = 3;
    replyText = lang === 'ar'
      ? `${secretPrefix}نرحب بعقد اجتماع رسمي بين ${player.nameAr} و${target.nameAr} لمناقشة جدول أعمال مشترك.${memoryRef} نقترح إدراج ملفات الاقتصاد والطاقة والتنسيق الإقليمي على الطاولة.`
      : `${secretPrefix}We welcome convening a formal meeting between ${player.nameEn} and ${target.nameEn}.${memoryRef} Let us place trade, energy, and regional stability on the agenda.`;
  } else if (intent === 'treaty' || intent === 'offer') {
    tone = rel >= 10 ? 'warm' : 'cautious';
    relationshipDelta = 2;
    replyText = lang === 'ar'
      ? `${secretPrefix}تلقينا مبادرتكم باهتمام. ${styleLineAr[rep.negotiationStyle]}${memoryRef} يمكنكم إرفاق مسودة اتفاقية رسمية عبر زر المعاهدات حتى ندرس البنود المالية والمدة الزمنية بدقة.`
      : `${secretPrefix}We received your initiative with interest. ${styleLineEn[rep.negotiationStyle]}${memoryRef} Please attach a formal treaty proposal so our cabinet can review financial terms and duration.`;
  } else if (intent === 'complaint') {
    tone = rel >= 20 ? 'cautious' : 'firm';
    relationshipDelta = -2;
    replyText = lang === 'ar'
      ? `${secretPrefix}نسجل ملاحظاتكم وتحفظاتكم الرسمية. سنراجع الملف مع الجهات المعنية في ${target.nameAr} للحفاظ على توازن العلاقات وتجنب سوء الفهم.`
      : `${secretPrefix}We note your formal concerns. Our ministries in ${target.nameEn} will review the matter carefully to prevent misunderstanding.`;
  } else if (intent === 'request') {
    tone = rel >= 20 ? 'warm' : 'cautious';
    relationshipDelta = 1;
    replyText = lang === 'ar'
      ? `${secretPrefix}بخصوص طلبكم من ${target.nameAr}: ${target.economy.treasuryB > 8 ? 'لدينا مرونة محدودة لدراسة تعاون موجه ضمن اتفاقية واضحة.' : 'تفرض ميزانيتنا الحالية أولويات داخلية، لكن يمكننا بحث دعم فني أو تنسيق دبلوماسي.'}`
      : `${secretPrefix}Regarding your request to ${target.nameEn}: ${target.economy.treasuryB > 8 ? 'we have modest room to explore targeted cooperation under a formal agreement.' : 'domestic fiscal priorities limit direct funds, though technical or diplomatic backing is possible.'}`;
  } else if (intent === 'question') {
    tone = 'neutral';
    relationshipDelta = 1;
    replyText = lang === 'ar'
      ? `${secretPrefix}موقف ${target.nameAr} واضح: أولويتنا الحالية هي (${target.aiPolicyPriority === 'energy' ? 'أمن الطاقة' : target.aiPolicyPriority === 'defense' ? 'الأمن والردع' : target.aiPolicyPriority === 'trade' ? 'التجارة والموانئ' : target.aiPolicyPriority === 'tech' ? 'التقنية والابتكار' : 'النمو والاستقرار'}). ومعدل تضخمنا الحالي ${target.economy.inflationPct}% مع نمو ${target.economy.gdpGrowthPct}%.`
      : `${secretPrefix}${target.nameEn}'s position is clear: our focus is ${target.aiPolicyPriority}. Currently inflation stands at ${target.economy.inflationPct}% with ${target.economy.gdpGrowthPct}% GDP growth.`;
  } else {
    replyText = lang === 'ar'
      ? `${secretPrefix}نقدر تواصلكم مع مكتب ${rep.titleAr}. ${styleLineAr[rep.negotiationStyle]}${memoryRef} علاقتنا الثنائية تُصنّف حالياً بأنها "${RELATION_LABELS[getRelationCategory(rel)].ar}" (${rel}/100).`
      : `${secretPrefix}Thank you for reaching out to the office of ${rep.titleEn}. ${styleLineEn[rep.negotiationStyle]}${memoryRef} Bilateral ties currently stand at "${RELATION_LABELS[getRelationCategory(rel)].en}" (${rel}/100).`;
  }

  let agreedAction: AgreedActionProposal | undefined;
  const low = playerMessage.toLowerCase();
  const notHostile = !atWar && intent !== 'threat' && intent !== 'complaint';

  if (notHostile) {
    // 0. Direct Arms Purchase Agreement (auto-diversified & executed immediately!)
    if (isArmsPurchaseMessage(playerMessage)) {
      const embargoed = Boolean(player.unSanctions?.active && player.unSanctions.level >= 2);
      if (embargoed) {
        tone = 'firm';
        relationshipDelta = 0;
        replyText = lang === 'ar'
          ? `${secretPrefix}نأسف، لا تستطيع ${target.nameAr} إتمام صفقات توريد أسلحة حالياً بسبب قرار حظر التسليح الصادر عن الأمم المتحدة (المستوى ${player.unSanctions?.level}).`
          : `${secretPrefix}Regrettably, ${target.nameEn} cannot execute arms sales while an active UN arms embargo (Level ${player.unSanctions?.level}) applies to your nation.`;
      } else if (rel < -10) {
        tone = 'firm';
        relationshipDelta = -1;
        replyText = lang === 'ar'
          ? `${secretPrefix}مستوى العلاقات الحالية (${rel}) لا يسمح لـ ${target.nameAr} بالموافقة على تصدير منظومات عسكرية. حسّنوا العلاقات الثنائية أولاً.`
          : `${secretPrefix}Current diplomatic ties (${rel}) do not permit ${target.nameEn} to authorize defense exports. Please improve bilateral relations first.`;
      } else if (selfInterest.hasConflict && influenceScore < 50 && rel < 35) {
        tone = 'cautious';
        relationshipDelta = 0;
        replyText = lang === 'ar'
          ? `${secretPrefix}${selfInterest.reasonAr} قبل توقيع صفقة أسلحة بهذا الحجم، نحتاج لتفاهم يطمئن حلفاءنا الإقليميين (${selfInterest.allyNamesAr.join('، ')}).`
          : `${secretPrefix}${selfInterest.reasonEn} Before finalizing an arms package, we require assurances addressing our allies (${selfInterest.allyNamesEn.join(', ')}).`;
      } else {
        const parsedB = parseArmsDealAmountB(playerMessage);
        const armsBreakdown = parseArmsBreakdown(playerMessage);
        const breakdownSum = armsBreakdown
          ? Object.values(armsBreakdown).reduce((a, b) => a + (b ?? 0), 0)
          : 0;
        const fallbackB = Number(Math.max(2.5, Math.min(18, player.economy.gdpB * 0.025)).toFixed(2));
        const costB = parsedB ? Math.max(parsedB, Number(breakdownSum.toFixed(2))) : breakdownSum > 0 ? Number(breakdownSum.toFixed(2)) : fallbackB;
        const { durationMonths, paymentMode } = parseDealDurationMonths(playerMessage, costB);
        const summaryPartsAr: string[] = [];
        const summaryPartsEn: string[] = [];
        if (armsBreakdown?.airDefenseB) { summaryPartsAr.push(`$${armsBreakdown.airDefenseB}B دفاع جوي`); summaryPartsEn.push(`$${armsBreakdown.airDefenseB}B air defense`); }
        if (armsBreakdown?.ammoB) { summaryPartsAr.push(`$${armsBreakdown.ammoB}B ذخائر`); summaryPartsEn.push(`$${armsBreakdown.ammoB}B ammo`); }
        if (armsBreakdown?.maintenanceB) { summaryPartsAr.push(`$${armsBreakdown.maintenanceB}B صيانة وتطوير`); summaryPartsEn.push(`$${armsBreakdown.maintenanceB}B maintenance & upgrades`); }
        if (armsBreakdown?.aviationB) { summaryPartsAr.push(`$${armsBreakdown.aviationB}B طيران`); summaryPartsEn.push(`$${armsBreakdown.aviationB}B aviation`); }
        if (armsBreakdown?.navalB) { summaryPartsAr.push(`$${armsBreakdown.navalB}B بحرية`); summaryPartsEn.push(`$${armsBreakdown.navalB}B naval`); }
        if (armsBreakdown?.armorB) { summaryPartsAr.push(`$${armsBreakdown.armorB}B دروع`); summaryPartsEn.push(`$${armsBreakdown.armorB}B armor`); }
        if (armsBreakdown?.artilleryB) { summaryPartsAr.push(`$${armsBreakdown.artilleryB}B مدفعية`); summaryPartsEn.push(`$${armsBreakdown.artilleryB}B artillery`); }
        if (armsBreakdown?.dronesB) { summaryPartsAr.push(`$${armsBreakdown.dronesB}B مسيرات`); summaryPartsEn.push(`$${armsBreakdown.dronesB}B drones`); }

        agreedAction = {
          kind: 'arms_deal',
          titleAr: `صفقة تسليح استراتيجية ($${costB}B): ${player.nameAr} ← ${target.nameAr}`,
          titleEn: `Strategic Arms Deal ($${costB}B): ${player.nameEn} ← ${target.nameEn}`,
          summaryAr: summaryPartsAr.length > 0
            ? `تنفيذ مخصص حسب بنود الاتفاق: ${summaryPartsAr.join(' + ')} (الإجمالي $${costB} مليار).`
            : `حزمة أسلحة متنوعة تُصمم تلقائياً حسب احتياج جيش ${player.nameAr} بقيمة $${costB} مليار من ${target.nameAr} وتُفعّل المشتريات فوراً.`,
          summaryEn: summaryPartsEn.length > 0
            ? `Itemized contract execution: ${summaryPartsEn.join(' + ')} (total $${costB}B).`
            : `Diversified arms package tailored to ${player.nameEn}'s military gaps worth $${costB}B supplied by ${target.nameEn}.`,
          costB,
          annualBenefitB: 0,
          durationMonths,
          autoExecute: true,
          paymentMode,
          armsBreakdown,
        };
        tone = 'warm';
        relationshipDelta = Math.max(relationshipDelta, costB >= 50 ? 7 : costB >= 15 ? 5 : 3);
        replyText = lang === 'ar'
          ? `${secretPrefix}توافق ${target.nameAr} فوراً على صفقة الأسلحة بقيمة $${costB} مليار مع ${player.nameAr}${summaryPartsAr.length > 0 ? ` (${summaryPartsAr.join('، ')})` : ''}. تم تفعيل العقود والذخائر وبرامج الصيانة ومواعيد التسليم السريعة فوراً.`
          : `${secretPrefix}${target.nameEn} immediately approves the $${costB}B arms deal with ${player.nameEn}${summaryPartsEn.length > 0 ? ` (${summaryPartsEn.join(', ')})` : ''}. Procurement, ammo, and expedited delivery schedules are now active.`;
      }
    }
    // 0a. Active tension peaceful resolution dialogue
    else if (openTension && /(توتر|خلاف|تهدئ|حل سلمي|وساط|تسوي|رسوم العبور|سدود|مفاوض|tension|dispute|de-escalat|resolve|mediat|settle)/.test(low)) {
      tone = influenceScore >= 20 ? 'warm' : 'cautious';
      relationshipDelta = Math.max(relationshipDelta, influenceScore >= 25 ? 6 : 4);
      replyText = lang === 'ar'
        ? `${secretPrefix}نثمّن مبادرتكم لمعالجة ملف "${openTension.titleAr}" بالحوار المباشر. ${influenceScore >= 25 ? 'ونظراً لمكانة استثماراتكم ودعمكم لبلادنا، نحن مستعدون لإغلاق هذا الملف ودياً وتثبيت اتفاق متوازن.' : 'يمكنكم حسم التوتر سلمياً عبر تبويب التوترات والموارد (حوار مباشر أو وساطة أو تسوية مالية) لتجنيب المنطقة أي تصعيد.'}`
        : `${secretPrefix}We appreciate your outreach on "${openTension.titleEn}". ${influenceScore >= 25 ? 'Given your substantial financial partnership, we are ready to settle this amicably.' : 'Use the Tensions & Resources tab to formalize a peaceful settlement (dialogue, mediation, or concession).'}`;
    }
    // 0b. Direct Sovereign Bilateral Investment (50% faster execution timelines!)
    else if (isSovereignInvestmentMessage(playerMessage) && parseArmsDealAmountB(playerMessage) !== null) {
      if (rel >= -5 || influenceScore >= 20) {
        const inv = parseSovereignInvestment(playerMessage, 10);
        const negotiatedPct = inv.annualProfitPct > 18 && rel < 45 && influenceScore < 35
          ? Number(Math.max(11, inv.annualProfitPct - 3.5).toFixed(1))
          : inv.annualProfitPct;
        const bargained = negotiatedPct !== inv.annualProfitPct;
        const annualReturnB = Number((inv.totalB * (negotiatedPct / 100)).toFixed(2));
        const dur = Math.max(12, Math.min(60, inv.totalB >= 100 ? 24 : inv.totalB >= 30 ? 18 : 12));
        const sectorNamesAr = inv.sectors.map((s) => `${s.labelAr} ($${s.amountB}B)`).join(' + ');
        const sectorNamesEn = inv.sectors.map((s) => `${s.labelEn} ($${s.amountB}B)`).join(' + ');
        agreedAction = {
          kind: 'joint_project',
          projectCategory: inv.sectors[0].sector === 'ports' ? 'port' : inv.sectors[0].sector === 'industry' ? 'factory' : inv.sectors[0].sector === 'rail' ? 'rail' : inv.sectors[0].sector === 'energy' ? 'energy' : inv.sectors[0].sector === 'tech' ? 'tech' : 'agro',
          titleAr: `استثمار سيادي ${inv.totalB >= 100 ? 'تاريخي ' : 'مباشر '}($${inv.totalB}B): ${player.nameAr} ← ${target.nameAr}`,
          titleEn: `${inv.totalB >= 100 ? 'Mega ' : ''}Sovereign Investment ($${inv.totalB}B): ${player.nameEn} → ${target.nameEn}`,
          summaryAr: `توزيع الاستثمار على أرض الواقع: ${sectorNamesAr} مقابل حصة أرباح سنوية ${negotiatedPct}% (~$${annualReturnB}B/سنة) خلال ${dur} شهراً ونشر التغطية في المجلة والأخبار.`,
          summaryEn: `On-ground allocation: ${sectorNamesEn} for ${negotiatedPct}% annual profit (~$${annualReturnB}B/yr) over ${dur}m, published in press & magazines.`,
          costB: inv.totalB,
          annualBenefitB: annualReturnB,
          annualProfitPct: negotiatedPct,
          investmentSectors: inv.sectors,
          durationMonths: dur,
          autoExecute: true,
        };
        tone = 'warm';
        relationshipDelta = Math.max(relationshipDelta, inv.totalB >= 100 ? 8 : inv.totalB >= 50 ? 7 : 5);
        replyText = lang === 'ar'
          ? `${secretPrefix}${bargained ? `بصفتي رئيس ${target.nameAr}، نرحب بحزمة الـ $${inv.totalB} مليار، لكن نسبة الربح المطلوبة (${inv.annualProfitPct}%) مرتفعة على اقتصادنا؛ لذا نعتمدها بعد التفاوض بنسبة ${negotiatedPct}% سنوياً.` : `ترحب رئاسة ${target.nameAr} بهذا الاستثمار السيادي ${inv.totalB >= 100 ? 'التاريخي' : 'الكبير'} بقيمة $${inv.totalB} مليار (${sectorNamesAr}) مقابل أرباح ${negotiatedPct}% سنوياً (~$${annualReturnB}B/سنة).`} وجّهت الوزراء فوراً للتنفيذ السريع خلال ${dur} شهراً ونشر البيان في المجلات والأخبار.`
          : `${secretPrefix}${bargained ? `As Head of State of ${target.nameEn}, we welcome this $${inv.totalB}B package, though ${inv.annualProfitPct}% ROI is steep; we approve it at a negotiated ${negotiatedPct}%/yr.` : `${target.nameEn}'s presidency welcomes this $${inv.totalB}B sovereign investment (${sectorNamesEn}) at ${negotiatedPct}% annual profit (~$${annualReturnB}B/yr).`} Ministries broke ground on an accelerated ${dur}-month schedule.`;
      } else {
        tone = 'cautious';
        replyText = lang === 'ar'
          ? `${secretPrefix}بصراحة كرئيس دولة، لا يمكننا تمرير استثمارات سيادية بهذا الحجم قبل رفع مستوى الثقة السياسية بيننا (${rel}).`
          : `${secretPrefix}Candidly, as Head of State, we cannot clear sovereign investments of this scale until bilateral trust improves (current: ${rel}).`;
      }
    }
    // 0c. Itemized Bilateral Infrastructure Project (e.g. "10 مطارات وطاقة شمسية في ليبيا مقابل ...")
    else if (parseItemizedInfrastructureProject(playerMessage)) {
      const parsedProj = parseItemizedInfrastructureProject(playerMessage)!;
      if (rel >= -10 || influenceScore >= 15) {
        const itemsLabelAr = parsedProj.items.map((i) => `${i.qty} × ${i.labelAr}`).join(' + ');
        const itemsLabelEn = parsedProj.items.map((i) => `${i.qty} × ${i.labelEn}`).join(' + ');
        const exchangeAr = parsedProj.exchangeTermsAr ?? 'مقابل عائد أرباح سنوي 10% وشراكة اقتصادية';
        const exchangeEn = parsedProj.exchangeTermsEn ?? 'In exchange for 10% annual return & economic partnership';
        const estMonths = Math.max(1, Math.round(parsedProj.durationDays / 30));
        agreedAction = {
          kind: 'joint_project',
          projectCategory: parsedProj.primaryCategory,
          titleAr: `مشروع بنية تحتية (${parsedProj.totalB}B$): ${itemsLabelAr} في ${target.nameAr}`,
          titleEn: `Infrastructure Pact ($${parsedProj.totalB}B): ${itemsLabelEn} in ${target.nameEn}`,
          summaryAr: `تنفيذ سريع خلال ${parsedProj.durationDays} يوماً: ${itemsLabelAr} — ${exchangeAr}.`,
          summaryEn: `Fast ${parsedProj.durationDays}-day execution: ${itemsLabelEn} — ${exchangeEn}.`,
          costB: parsedProj.totalB,
          annualBenefitB: Number((parsedProj.totalB * 0.14).toFixed(2)),
          annualProfitPct: 10,
          durationMonths: estMonths,
          durationDays: parsedProj.durationDays,
          exchangeTermsAr: exchangeAr,
          exchangeTermsEn: exchangeEn,
          itemizedInfra: parsedProj.items,
          autoExecute: true,
        };
        tone = 'warm';
        relationshipDelta = Math.max(relationshipDelta, 6);
        replyText = lang === 'ar'
          ? `${secretPrefix}توافق ${target.nameAr} على إطلاق حزمة المشاريع المحددة (${itemsLabelAr}) بقيمة $${parsedProj.totalB} مليار (${exchangeAr})، مع جدول تنفيذ سريع خلال ${parsedProj.durationDays} يوماً فقط!`
          : `${secretPrefix}${target.nameEn} approves the itemized infrastructure package (${itemsLabelEn}) worth $${parsedProj.totalB}B (${exchangeEn}), completing in just ${parsedProj.durationDays} days!`;
      } else {
        tone = 'cautious';
        replyText = lang === 'ar'
          ? `${secretPrefix}نرحب بفكرة مشاريع البنية التحتية، لكننا نحتاج أولاً لتحسين العلاقات (${rel}) قبل اعتمادها.`
          : `${secretPrefix}We appreciate the infrastructure proposal, though bilateral ties (${rel}) must improve before approval.`;
      }
    }
    // 0d. Peaceful or Military Nuclear Pact
    else if (/(نووي\s*سلمي|مفاعل\s*نووي|طاق[ةه]\s*نووي[ةه]|برنامج\s*نووي\s*سلمي|peaceful\s*nuclear|nuclear\s*energy|نووي\s*عسكري|ردع\s*نووي|سلاح\s*نووي|قنبل[ةه]\s*نووي[ةه]|military\s*nuclear|nuclear\s*weapon|nuclear\s*deterren)/i.test(playerMessage)) {
      const isMilitary = /(عسكري|ردع\s*نووي|سلاح\s*نووي|قنبل[ةه]|military\s*nuclear|nuclear\s*weapon|nuclear\s*deterren)/i.test(playerMessage);
      const tType: TreatyType = isMilitary ? 'nuclear_military' : 'nuclear_peaceful';
      const defaultCostB = parseArmsDealAmountB(playerMessage) ?? (isMilitary ? 6.5 : 2.8);
      const durationDays = isMilitary ? 75 : 42;
      const evalRes = evaluateTreatyLocally(target, player, rel, tType, defaultCostB, lang, influenceScore, selfInterest);
      if (evalRes.decision === 'accept' || (isMilitary ? (rel >= 45 || influenceScore >= 50) : (rel >= 8 || influenceScore >= 25))) {
        agreedAction = {
          kind: 'treaty',
          treatyType: tType,
          nuclearMode: isMilitary ? 'military' : 'peaceful',
          titleAr: isMilitary
            ? `اتفاق نووي عسكري مشترك: ${player.nameAr} — ${target.nameAr}`
            : `اتفاق نووي سلمي للطاقة والعلوم: ${player.nameAr} — ${target.nameAr}`,
          titleEn: isMilitary
            ? `Joint Military Nuclear Pact: ${player.nameEn} – ${target.nameEn}`
            : `Peaceful Nuclear Energy Pact: ${player.nameEn} – ${target.nameEn}`,
          summaryAr: isMilitary
            ? `تعاون ردع نووي عسكري استراتيجي بقيمة $${defaultCostB}B يكتمل خلال ${durationDays} يوماً (قد يثير تدقيقاً دولياً).`
            : `اتفاقية مفاعلات وطاقة نووية سلمية بقيمة $${defaultCostB}B تحت رقابة دولية، تكتمل خلال ${durationDays} يوماً.`,
          summaryEn: isMilitary
            ? `Strategic military nuclear pact worth $${defaultCostB}B completing in ${durationDays} days (may draw global scrutiny).`
            : `IAEA-compliant peaceful nuclear energy pact worth $${defaultCostB}B completing in ${durationDays} days.`,
          costB: defaultCostB,
          annualBenefitB: isMilitary ? 0 : Number((defaultCostB * 0.16).toFixed(2)),
          durationMonths: isMilitary ? 3 : 2,
          durationDays,
        };
        tone = 'warm';
        relationshipDelta = Math.max(relationshipDelta, isMilitary ? 8 : 6);
        replyText = lang === 'ar'
          ? `${secretPrefix}توافق ${target.nameAr} على إبرام ${isMilitary ? 'الاتفاق النووي العسكري الاستراتيجي' : 'الاتفاق النووي السلمي للطاقة والعلوم'} بقيمة $${defaultCostB}B وتنفيذ سريع خلال ${durationDays} يوماً. اضغط زر الاعتماد بالأسفل للتفعيل الفوري.`
          : `${secretPrefix}${target.nameEn} approves the ${isMilitary ? 'strategic military nuclear pact' : 'peaceful nuclear energy pact'} ($${defaultCostB}B, ${durationDays} days). Click confirm below to activate immediately.`;
      } else {
        tone = evalRes.decision === 'reject' ? 'firm' : 'cautious';
        replyText = `${secretPrefix}${evalRes.reason}${evalRes.counterTerms ? ' ' + evalRes.counterTerms : ''}`;
      }
    }
    // 1. Joint factory / energy / port / rail / tech / agro project (fast daily timeline: 45 days)
    else if (/(مشروع|مصنع|ميناء|سكة حديد|محطة طاقة|استثمار مشترك|مجمع|factory|joint project|corridor|port|rail|energy plant|power plant|tech hub|gigafactory)/.test(low)) {
      if (rel >= 10 || influenceScore >= 25) {
        const cat: AgreedActionProposal['projectCategory'] =
          /(طاقة|كهرباء|غاز|نفط|شمس|energy|gas|solar|power)/.test(low) ? 'energy'
          : /(ميناء|موانئ|port|maritime)/.test(low) ? 'port'
          : /(سكة|قطار|rail)/.test(low) ? 'rail'
          : /(تقن|ذكاء|رقاق|بطار|tech|ai|chip|battery)/.test(low) ? 'tech'
          : /(زراع|غذاء|قمح|agro|food|grain)/.test(low) ? 'agro'
          : /(دفاع|سلاح|defense|arms)/.test(low) ? 'defense'
          : 'factory';
        const costB = Number(Math.max(0.6, Math.min(3.2, Math.min(player.economy.gdpB, target.economy.gdpB) * 0.005)).toFixed(2));
        const durationDays = 45;
        agreedAction = {
          kind: 'joint_project',
          projectCategory: cat,
          titleAr: cat === 'energy' ? `مشروع طاقة مشترك: ${player.nameAr} – ${target.nameAr}` : cat === 'port' ? `تطوير موانئ وممر تجاري: ${player.nameAr} – ${target.nameAr}` : cat === 'tech' ? `مركز تقني مشترك: ${player.nameAr} – ${target.nameAr}` : `مشروع صناعي مشترك: ${player.nameAr} – ${target.nameAr}`,
          titleEn: cat === 'energy' ? `Joint Energy Project: ${player.nameEn} – ${target.nameEn}` : cat === 'port' ? `Joint Port Corridor: ${player.nameEn} – ${target.nameEn}` : cat === 'tech' ? `Joint Tech Hub: ${player.nameEn} – ${target.nameEn}` : `Joint Industrial Plant: ${player.nameEn} – ${target.nameEn}`,
          summaryAr: `اتفاق مباشر عبر ${CHANNEL_META_LABEL[channel].ar} بتكلفة إجمالية $${costB}B وعائد سنوي متوقع $${(costB * 0.28).toFixed(2)}B وتنفيذ سريع خلال ${durationDays} يوماً.`,
          summaryEn: `Agreed directly via ${CHANNEL_META_LABEL[channel].en}: total cost $${costB}B, expected return $${(costB * 0.28).toFixed(2)}B/yr over ${durationDays} days.`,
          costB,
          annualBenefitB: Number((costB * 0.28).toFixed(2)),
          durationMonths: 2,
          durationDays,
        };
        tone = 'warm';
        relationshipDelta = Math.max(relationshipDelta, 4);
        replyText = lang === 'ar'
          ? `${secretPrefix}نوافق مبدئياً وعملياً على إطلاق "${agreedAction.titleAr}" بتكلفة $${costB}B وتنفيذ سريع خلال ${durationDays} يوماً. أرفقنا لكم بطاقة اعتماد المشروع للبدء الفوري به وحجز الدفعة الأولى.`
          : `${secretPrefix}We formally agree to launch "${agreedAction.titleEn}" ($${costB}B over ${durationDays} days). An execution card has been attached below to start work immediately.`;
      }
    }
    // 2. Joint military exercise
    else if (/(مناورة|مناورات|تدريب مشترك|exercise|drill|wargame)/.test(low)) {
      if (rel >= 0 || influenceScore >= 25) {
        const branch: AgreedActionProposal['exerciseBranch'] =
          /(جوي|طيران|air)/.test(low) ? 'air'
          : /(بحري|أسطول|naval|sea)/.test(low) ? 'naval'
          : /(بري|land|army)/.test(low) ? 'land'
          : 'combined';
        const costB = branch === 'combined' ? 0.65 : branch === 'naval' ? 0.5 : branch === 'air' ? 0.45 : 0.35;
        agreedAction = {
          kind: 'joint_exercise',
          exerciseBranch: branch,
          titleAr: `مناورة عسكرية مشتركة (${branch === 'combined' ? 'شاملة' : branch === 'air' ? 'جوية' : branch === 'naval' ? 'بحرية' : 'برية'}) مع ${target.nameAr}`,
          titleEn: `Joint ${branch} Exercise with ${target.nameEn}`,
          summaryAr: `تدريب ميداني مشترك يشمل وقود وذخيرة حية وإمداد بقيمة $${costB}B لرفع الجاهزية والعلاقات.`,
          summaryEn: `Combined live-fire drill covering fuel, ammo & logistics ($${costB}B) boosting readiness & ties.`,
          costB,
          annualBenefitB: 0,
          durationMonths: 1,
        };
        tone = 'warm';
        replyText = lang === 'ar'
          ? `${secretPrefix}ترحب قيادتنا العسكرية بإجراء مناورة مشتركة مع ${player.nameAr} بتكلفة تقديرية $${costB}B. يمكنكم اعتمادها مباشرة من بطاقة الاتفاق أدناه.`
          : `${secretPrefix}Our defense command welcomes a joint exercise with ${player.nameEn} (~$${costB}B). Confirm directly via the action card below.`;
      }
    }
    // 3. Military base agreement
    else if (/(قاعدة عسكرية|إنشاء قاعدة|استضافة قاعدة|military base|overseas base|garrison)/.test(low)) {
      if (selfInterest.hasConflict && influenceScore < 55) {
        tone = 'firm';
        replyText = lang === 'ar'
          ? `${secretPrefix}${selfInterest.reasonAr} استضافة قاعدة عسكرية حالياً قد تستفز حلفاءنا الإقليميين (${selfInterest.allyNamesAr.join('، ')}).`
          : `${secretPrefix}${selfInterest.reasonEn} Hosting a foreign base right now would provoke our regional allies (${selfInterest.allyNamesEn.join(', ')}).`;
      } else if (rel >= 25 || influenceScore >= 40) {
        const bType: AgreedActionProposal['baseType'] =
          /(جوي|air)/.test(low) ? 'air' : /(بحري|ميناء|naval)/.test(low) ? 'naval' : /(بري|land)/.test(low) ? 'land' : 'joint';
        agreedAction = {
          kind: 'base_agreement',
          baseType: bType,
          titleAr: `قاعدة ${target.capitalAr} المشتركة`,
          titleEn: `${target.capitalEn} Joint Base`,
          summaryAr: `اتفاقية استضافة قاعدة ${bType === 'air' ? 'جوية' : bType === 'naval' ? 'بحرية' : bType === 'land' ? 'برية' : 'مشتركة'} في أراضي ${target.nameAr} مع إيجار سنوي وحقوق إمداد.`,
          summaryEn: `Host-nation agreement for a ${bType} base in ${target.nameEn} with annual rent and logistics access.`,
          costB: 1.94,
          annualBenefitB: 0,
          durationMonths: 30,
        };
        tone = 'warm';
        replyText = lang === 'ar'
          ? `${secretPrefix}بناءً على مستوى الثقة المتبادلة، نبدي موافقة مبدئية على استضافة قاعدة في ${target.nameAr}. يمكنك تثبيت أمر الإنشاء عبر البطاقة المرفقة.`
          : `${secretPrefix}Given our mutual trust, we consent in principle to hosting a base in ${target.nameEn}. Confirm construction using the attached card.`;
      }
    }
    // 4. Expanded Treaties (Trade, Oil/Gas/Energy, Critical Minerals, Water, Cyber, Maritime Strait, Reconstruction, Migration, Defense)
    else if (/(اتفاقية تجار|تجارة حرة|معاهدة|اتفاقية طاقة|نفط|غاز|ليثيوم|يورانيوم|ذهب|معادن|فوسفات|أمن سيبراني|سيبران|أقمار صناعية|مضيق|ممر بحري|ممرات بحرية|إعادة إعمار|إعمار|هجر|عمالة|تأشيرات|حدود|دفاع مشترك|تعاون دفاعي|عدم اعتداء|شراكة استراتيجية|تبادل تقني|مياه|سدود|تحلية|trade agreement|free trade|energy pact|oil|gas|mineral|lithium|uranium|gold|phosphate|cyber|satellite|strait|maritime|reconstruction|migration|labor|border|defense pact|mutual defense|non-aggression|strategic partnership|tech exchange|water)/.test(low)) {
      const tType: TreatyType =
        /(دفاع مشترك|mutual defense)/.test(low) ? 'mutual_defense'
        : /(تعاون دفاعي|defense coop|defense pact)/.test(low) ? 'defense_coop'
        : /(عدم اعتداء|non-aggression)/.test(low) ? 'non_aggression'
        : /(ليثيوم|يورانيوم|ذهب|فوسفات|معادن|خام|lithium|uranium|gold|phosphate|mineral|resource supply)/.test(low) ? 'resource_supply'
        : /(سيبران|قمر صناعي|أقمار صناعية|استخبارات|cyber|satellite)/.test(low) ? 'cyber_security'
        : /(مضيق|ممر بحري|ممرات بحرية|ملاحة|strait|maritime)/.test(low) ? 'maritime_strait'
        : /(إعمار|reconstruction)/.test(low) ? 'reconstruction'
        : /(هجر|عمالة|تأشيرات|حدود|migration|labor|border)/.test(low) ? 'migration'
        : /(مياه|سدود|أنهار|تحلية|water)/.test(low) ? 'water'
        : /(طاقة|غاز|نفط|energy|oil|gas)/.test(low) ? 'energy'
        : /(تقن|tech)/.test(low) ? 'tech_exchange'
        : /(شراكة استراتيجية|strategic)/.test(low) ? 'strategic_partnership'
        : 'trade';
      const evalRes = evaluateTreatyLocally(target, player, rel, tType, 0, lang, influenceScore, selfInterest);
      if (evalRes.decision === 'accept') {
        const benefit = Number(Math.max(0.25, Math.min(player.economy.gdpB, target.economy.gdpB) * 0.004).toFixed(2));
        agreedAction = {
          kind: 'treaty',
          treatyType: tType,
          titleAr: `${TREATY_META[tType].ar}: ${player.nameAr} — ${target.nameAr}`,
          titleEn: `${TREATY_META[tType].en}: ${player.nameEn} – ${target.nameEn}`,
          summaryAr: `اتفاقية ثنائية رسمية تم التوافق عليها مباشرة عبر ${CHANNEL_META_LABEL[channel].ar} لمدة ${TREATY_META[tType].defaultYears} سنوات بعائد متبادل ~$${benefit}B/سنة.`,
          summaryEn: `Official treaty agreed via ${CHANNEL_META_LABEL[channel].en} for ${TREATY_META[tType].defaultYears} years (~$${benefit}B/yr mutual value).`,
          costB: 0,
          annualBenefitB: benefit,
          durationMonths: TREATY_META[tType].defaultYears * 12,
        };
        tone = 'warm';
        relationshipDelta = Math.max(relationshipDelta, 5);
        replyText = lang === 'ar'
          ? `${secretPrefix}${evalRes.reason} أصبحت المسودة جاهزة للتوقيع والتفعيل الفوري من البطاقة المرفقة أدناه.`
          : `${secretPrefix}${evalRes.reason} The agreement is ready to sign and activate from the card below.`;
      } else {
        tone = evalRes.decision === 'reject' ? 'firm' : 'cautious';
        replyText = `${secretPrefix}${evalRes.reason}${evalRes.counterTerms ? ' ' + evalRes.counterTerms : ''}`;
      }
    }
  }

  // Heavy financial patronage softly warms leader tone & alignment note
  if (influenceScore >= 35 && tone === 'neutral') {
    tone = 'warm';
    replyText += lang === 'ar'
      ? ` كما نؤكد لكم أن دعمكم المالي المؤثر في اقتصادنا يمنح مواقفكم السياسية والاقتصادية أولوية عالية لدينا.`
      : ` Your major financial backing grants your political and economic priorities strong weight in our cabinet.`;
  }

  const finalDelta = Math.max(-8, Math.min(8, relationshipDelta + (tone === 'hostile' ? 0 : chMeta.bonus)));
  return {
    replyText,
    tone,
    relationshipDelta: finalDelta,
    memoryNote: lang === 'ar'
      ? `نقاش (${channel} · ${intent}) مع ${rep.nameAr}: "${playerMessage.slice(0, 60)}"`
      : `Exchange (${channel} · ${intent}) with ${rep.nameEn}: "${playerMessage.slice(0, 60)}"`,
    treatyDecision: 'none',
    intentDetected: intent,
    agreedAction,
    aiSource: 'local',
  };
}

const CHANNEL_META_LABEL: Record<ChatChannel, { ar: string; en: string }> = {
  official: { ar: 'القناة الرسمية', en: 'official channel' },
  private: { ar: 'المحادثة الخاصة', en: 'private channel' },
  secret: { ar: 'القناة السرية', en: 'backchannel' },
  summit: { ar: 'القمة الثنائية', en: 'bilateral summit' },
  economic_forum: { ar: 'المنتدى الاقتصادي', en: 'economic forum' },
  military_hotline: { ar: 'الخط العسكري الساخن', en: 'military hotline' },
  mediation: { ar: 'جلسة الوساطة', en: 'mediation session' },
  press_conference: { ar: 'المؤتمر الصحفي', en: 'press briefing' },
};

export function buildSystemMessage(
  countryId: string,
  repId: string,
  channel: ChatChannel,
  text: string,
  turn: number,
  dateLabel: string
): DiplomaticMessage {
  return {
    id: `sys_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    countryId,
    representativeId: repId,
    channel,
    sender: 'system',
    text,
    timestamp: dateLabel,
    turn,
  };
}
