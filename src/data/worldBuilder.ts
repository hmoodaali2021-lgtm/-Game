import { COUNTRY_SEEDS, type CountrySeed } from './countrySeeds';
import { EQUIPMENT_CATALOG } from './equipmentCatalog';
import { MINISTRY_META, ORG_META } from './translations';
import type {
  CountryData,
  DiplomaticRepresentative,
  EquipmentUnit,
  FactorySector,
  GameState,
  GlobalEvent,
  InternationalOrgState,
  Language,
  LawItem,
  MinistryKey,
  MinistryState,
  OrgId,
  ResourceEntry,
  ResourceKey,
  TechBranchKey,
  TechNode,
} from '../types/game';

const ALL_MINISTRIES: MinistryKey[] = [
  'defense', 'finance', 'interior', 'foreign', 'economy', 'industry', 'energy',
  'agriculture', 'health', 'education', 'transport', 'water', 'technology',
  'environment', 'housing', 'tourism', 'labor',
];

const DEFAULT_MINISTRY_PCTS: Record<MinistryKey, number> = {
  defense: 11,
  finance: 4,
  interior: 6,
  foreign: 2,
  economy: 5,
  industry: 6,
  energy: 7,
  agriculture: 5,
  health: 11,
  education: 12,
  transport: 7,
  water: 4,
  technology: 5,
  environment: 2,
  housing: 6,
  tourism: 2,
  labor: 5,
};

const ALL_RESOURCES: ResourceKey[] = [
  'oil', 'gas', 'coal', 'iron', 'copper', 'gold',
  'phosphate', 'lithium', 'uranium', 'water', 'agriculture', 'forest',
];

const BASE_RESOURCE_PRICES: Record<ResourceKey, number> = {
  oil: 78, gas: 46, coal: 24, iron: 32, copper: 52, gold: 95,
  phosphate: 36, lithium: 72, uranium: 88, water: 12, agriculture: 28, forest: 20,
};

const ALL_TECHS: TechBranchKey[] = [
  'medicine', 'agriculture', 'energy', 'manufacturing', 'electronics',
  'communications', 'ai', 'transportation', 'space', 'defense', 'environment',
];

const ARAB_MINISTER_NAMES = [
  ['طارق المنصور', 'Tariq Al-Mansour'],
  ['سلمى الحسن', 'Salma Al-Hassan'],
  ['خالد العتيبي', 'Khaled Al-Otaibi'],
  ['نورة الدوسري', 'Noura Al-Dossari'],
  ['عمر الشريف', 'Omar Al-Sharif'],
  ['ريم الكيلاني', 'Reem Al-Kilani'],
  ['يوسف الخطيب', 'Youssef Al-Khatib'],
  ['ليلى العلي', 'Layla Al-Ali'],
  ['حسن النعيمي', 'Hassan Al-Nuaimi'],
  ['منى الزهراني', 'Mona Al-Zahrani'],
  ['ماجد السعدون', 'Majed Al-Saadoun'],
  ['دينا فوزي', 'Dina Fawzi'],
  ['سامي التميمي', 'Sami Al-Tamimi'],
  ['هبة الرشيد', 'Heba Al-Rashid'],
  ['فادي خوري', 'Fadi Khoury'],
  ['رنا الصالح', 'Rana Al-Saleh'],
  ['وليد الدليمي', 'Walid Al-Dulaimi'],
];

const INTL_MINISTER_NAMES = [
  ['د. أليكسندر تشين', 'Dr. Alexander Chen'],
  ['ماريا سانتوس', 'Maria Santos'],
  ['هيروشي تاكاهاشي', 'Hiroshi Takahashi'],
  ['أنيتا شارما', 'Anita Sharma'],
  ['صموئيل أوكافور', 'Samuel Okafor'],
  ['كاتارينا مولر', 'Katarina Müller'],
  ['مين-جون بارك', 'Min-Jun Park'],
  ['أمينة ديالو', 'Amina Diallo'],
  ['فيكتور بيتروف', 'Victor Petrov'],
  ['فاطمة يلماز', 'Fatma Yilmaz'],
  ['آدم رحمن', 'Adam Rahman'],
  ['ليندا نجوين', 'Linda Nguyen'],
  ['دانيال أوبينغ', 'Daniel Opong'],
  ['سارة نغوي', 'Sarah Ngugi'],
  ['كاريم إسكندر', 'Karim Iskandar'],
  ['نادية حسن', 'Nadia Hassan'],
  ['عادل مرسي', 'Adel Morsi'],
];

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function buildMilitaryEquipment(seed: CountrySeed): EquipmentUnit[] {
  const scale = Math.max(0.25, Math.min(8, seed.milPersonnelK / 180));
  const pick = (id: string, qty: number, status: EquipmentUnit['status'] = 'active'): EquipmentUnit => {
    const c = EQUIPMENT_CATALOG.find((e) => e.id === id)!;
    return {
      id: `${seed.id}_${id}`,
      branch: c.branch,
      category: c.category,
      name: c.name,
      manufacturerCountry: c.manufacturerCountry,
      introYear: c.introYear,
      status,
      quantity: Math.max(1, Math.round(qty)),
      maintenancePct: Math.max(58, Math.min(96, Math.round(seed.stability * 0.9 + 12))),
      unitCostM: c.unitCostM,
      monthlyOpCostM: c.monthlyOpCostM,
      combatPower: c.combatPower,
    };
  };

  const units: EquipmentUnit[] = [];
  if (seed.milDoctrine === 'western') {
    units.push(pick('l_m1a2', 80 * scale));
    units.push(pick('l_mrap', 220 * scale));
    units.push(pick('l_k9', 45 * scale));
    units.push(pick('l_himars', 10 * scale));
    units.push(pick('l_patriot', Math.max(1, 2 * scale)));
    units.push(pick('a_f16', 28 * scale));
    if (seed.gdpB > 180) units.push(pick('a_f15', 14 * scale));
    if (seed.techBase >= 8) units.push(pick('a_f35', 10 * scale));
    units.push(pick('a_ah64', 14 * scale));
    units.push(pick('a_c130', 6 * scale));
    units.push(pick('a_tb2', 14 * scale));
  } else if (seed.milDoctrine === 'eastern') {
    units.push(pick('l_t90', 110 * scale));
    units.push(pick('l_ifv', 260 * scale));
    units.push(pick('l_k9', 40 * scale));
    units.push(pick('l_s400', Math.max(1, 2 * scale)));
    units.push(pick('a_su30', 22 * scale));
    units.push(pick('a_recon', 4 * scale));
    units.push(pick('a_c130', 5 * scale));
    units.push(pick('a_wingloong', 12 * scale));
  } else if (seed.milDoctrine === 'chinese') {
    units.push(pick('l_ztz99', 120 * scale));
    units.push(pick('l_ifv', 280 * scale));
    units.push(pick('l_hq9', Math.max(1, 3 * scale)));
    units.push(pick('a_j10c', 30 * scale));
    if (seed.techBase >= 8) units.push(pick('a_j20', 18 * scale));
    units.push(pick('a_wingloong', 20 * scale));
    units.push(pick('a_c130', 8 * scale));
  } else {
    units.push(pick('l_t90', 70 * scale));
    units.push(pick('l_m1a2', 45 * scale));
    units.push(pick('l_ifv', 200 * scale));
    units.push(pick('l_patriot', Math.max(1, 1 * scale)));
    units.push(pick('a_rafale', Math.max(6, 14 * scale)));
    units.push(pick('a_f16', 18 * scale));
    units.push(pick('a_tb2', 16 * scale));
    units.push(pick('a_c130', 6 * scale));
  }

  units.push(pick('l_infantry', Math.max(2, seed.milPersonnelK / 22)));
  units.push(pick('l_sof', Math.max(1, seed.milPersonnelK / 120)));
  units.push(pick('l_eng', Math.max(1, seed.milPersonnelK / 90)));

  if (seed.hasNavy) {
    units.push(pick(seed.milDoctrine === 'chinese' ? 'n_type054' : 'n_fremm', Math.max(1, scale * 2.2)));
    units.push(pick('n_corvette', Math.max(1, scale * 2.6)));
    units.push(pick('n_patrol', Math.max(3, scale * 5)));
    units.push(pick('n_supply', Math.max(1, scale * 1.2)));
    if (seed.gdpB > 250) units.push(pick('n_sub209', Math.max(1, scale * 1.5)));
    if (seed.gdpB > 800) units.push(pick('n_destroyer', Math.max(1, scale * 1.6)));
    if (seed.hasCarrier) units.push(pick('n_carrier', seed.id === 'CHN' ? 3 : 1));
  }

  return units;
}

function buildRepresentatives(seed: CountrySeed): DiplomaticRepresentative[] {
  const isArab = seed.orgs.includes('arab_league');
  const styleMap: Record<CountrySeed['priority'], DiplomaticRepresentative['negotiationStyle']> = {
    growth: 'pragmatic',
    defense: 'assertive',
    stability: 'cautious',
    trade: 'commercial',
    energy: 'pragmatic',
    tech: 'cooperative',
  };
  const style = styleMap[seed.priority];

  const personalityByStyle: Record<DiplomaticRepresentative['negotiationStyle'], [string, string]> = {
    pragmatic: ['واقعي وعملي، يركز على المكاسب المتبادلة والأرقام الاقتصادية.', 'Pragmatic and outcome-driven; focuses on concrete economic returns.'],
    assertive: ['حازم ومتمسك بالسيادة والأمن القومي قبل التنازلات.', 'Assertive and security-first; protects sovereignty and strategic leverage.'],
    cooperative: ['مرن ومنفتح على الشراكات الدولية ونقل التكنولوجيا.', 'Cooperative and multilateral; open to partnerships and tech exchange.'],
    cautious: ['متحفظ ودقيق في صياغة الضمانات والالتزامات طويلة الأجل.', 'Cautious and deliberate; demands strong guarantees and staged commitments.'],
    ideological: ['مبدئي، يربط المواقف السياسية بالتحالفات والمبادئ التاريخية.', 'Principled; links negotiations to historic alliances and identity.'],
    commercial: ['تجاري بامتياز، يسعى لتوسيع التجارة والموانئ والاستثمار.', 'Trade-focused; prioritizes customs relief, ports, and capital flows.'],
  };

  const interestsAr = [
    seed.priority === 'energy' ? 'تأمين أسواق الطاقة العالمية والأسعار المستقرة' : 'تعزيز النمو الاقتصادي وجذب الاستثمارات',
    'حماية الاستقرار الإقليمي والحدود الوطنية',
    seed.orgs.includes('arab_league') ? 'تنسيق المواقف داخل الجامعة العربية' : 'توسيع الشراكات الآسيوية والأفريقية',
  ];
  const interestsEn = [
    seed.priority === 'energy' ? 'Securing energy export markets and stable pricing' : 'Sustaining GDP growth and foreign investment',
    'Preserving regional stability and border security',
    seed.orgs.includes('arab_league') ? 'Coordinating positions within the Arab League' : 'Expanding Asia-Africa partnerships',
  ];

  const objAr = [
    `رفع حجم التجارة مع الشركاء الإقليميين لـ ${seed.nameAr}`,
    'تجنب التصعيد العسكري المكلف اقتصادياً',
  ];
  const objEn = [
    `Expand bilateral trade volume for ${seed.nameEn}`,
    'Avoid economically costly military escalation',
  ];

  const pickName = (offset: number) => {
    const pool = isArab ? ARAB_MINISTER_NAMES : INTL_MINISTER_NAMES;
    return pool[(hashString(seed.id) + offset) % pool.length];
  };

  const [pAr, pEn] = personalityByStyle[style];
  const defName = pickName(1);
  const finName = pickName(2);
  const ecoName = pickName(3);
  const pmName = pickName(4);
  const ambName = pickName(5);
  const unName = pickName(6);

  return [
    {
      id: `${seed.id}_head`,
      countryId: seed.id,
      role: 'head_of_state',
      nameAr: seed.leaderAr,
      nameEn: seed.leaderEn,
      titleAr: `رأس الدولة · ${seed.nameAr}`,
      titleEn: `Head of State · ${seed.nameEn}`,
      personalityAr: pAr,
      personalityEn: pEn,
      interestsAr, interestsEn, objectivesAr: objAr, objectivesEn: objEn,
      negotiationStyle: style,
    },
    {
      id: `${seed.id}_fm`,
      countryId: seed.id,
      role: 'foreign_minister',
      nameAr: seed.fmAr,
      nameEn: seed.fmEn,
      titleAr: `وزير الخارجية · ${seed.nameAr}`,
      titleEn: `Foreign Minister · ${seed.nameEn}`,
      personalityAr: 'دبلوماسي متوازن، يجيد صياغة المعاهدات والتهدئة الإقليمية.',
      personalityEn: 'Measured diplomat skilled at treaty drafting and de-escalation.',
      interestsAr, interestsEn, objectivesAr: objAr, objectivesEn: objEn,
      negotiationStyle: 'cooperative',
    },
    {
      id: `${seed.id}_pm`,
      countryId: seed.id,
      role: 'prime_minister',
      nameAr: pmName[0],
      nameEn: pmName[1],
      titleAr: `رئيس الوزراء · ${seed.nameAr}`,
      titleEn: `Prime Minister · ${seed.nameEn}`,
      personalityAr: 'تنفيذي يتابع ملفات الاقتصاد والخدمات والاتفاقيات العملية.',
      personalityEn: 'Executive manager focused on domestic economy and practical agreements.',
      interestsAr, interestsEn, objectivesAr: objAr, objectivesEn: objEn,
      negotiationStyle: 'pragmatic',
    },
    {
      id: `${seed.id}_def`,
      countryId: seed.id,
      role: 'defense_minister',
      nameAr: defName[0],
      nameEn: defName[1],
      titleAr: `وزير الدفاع · ${seed.nameAr}`,
      titleEn: `Defense Minister · ${seed.nameEn}`,
      personalityAr: 'عسكري صارم، يركز على الردع والتسلح والجاهزية.',
      personalityEn: 'Direct strategist focused on deterrence, readiness, and defense pacts.',
      interestsAr, interestsEn, objectivesAr: objAr, objectivesEn: objEn,
      negotiationStyle: 'assertive',
    },
    {
      id: `${seed.id}_fin`,
      countryId: seed.id,
      role: 'finance_minister',
      nameAr: finName[0],
      nameEn: finName[1],
      titleAr: `وزير المالية · ${seed.nameAr}`,
      titleEn: `Finance Minister · ${seed.nameEn}`,
      personalityAr: 'حريص على التوازن المالي وضبط الدين العام وشروط التمويل.',
      personalityEn: 'Fiscally disciplined; evaluates debt impact and financial guarantees.',
      interestsAr, interestsEn, objectivesAr: objAr, objectivesEn: objEn,
      negotiationStyle: 'cautious',
    },
    {
      id: `${seed.id}_eco`,
      countryId: seed.id,
      role: 'economy_minister',
      nameAr: ecoName[0],
      nameEn: ecoName[1],
      titleAr: `وزير الاقتصاد · ${seed.nameAr}`,
      titleEn: `Economy Minister · ${seed.nameEn}`,
      personalityAr: 'منفتح على الاتفاقيات التجارية والمناطق الحرة والاستثمار.',
      personalityEn: 'Focused on trade agreements, tariffs, and industrial investment.',
      interestsAr, interestsEn, objectivesAr: objAr, objectivesEn: objEn,
      negotiationStyle: 'commercial',
    },
    {
      id: `${seed.id}_amb`,
      countryId: seed.id,
      role: 'ambassador',
      nameAr: ambName[0],
      nameEn: ambName[1],
      titleAr: `السفير المعتمد · ${seed.nameAr}`,
      titleEn: `Ambassador · ${seed.nameEn}`,
      personalityAr: 'قناة تواصل سريعة لترتيب القمم ونقل الرسائل الرسمية.',
      personalityEn: 'Fast liaison for arranging summits and delivering diplomatic notes.',
      interestsAr, interestsEn, objectivesAr: objAr, objectivesEn: objEn,
      negotiationStyle: 'cooperative',
    },
    {
      id: `${seed.id}_un`,
      countryId: seed.id,
      role: 'un_rep',
      nameAr: unName[0],
      nameEn: unName[1],
      titleAr: `المندوب الدائم · الأمم المتحدة`,
      titleEn: `Permanent Representative · UN`,
      personalityAr: 'متخصص في القانون الدولي وقرارات المنظمات العالمية.',
      personalityEn: 'Specialist in international law and multilateral resolutions.',
      interestsAr, interestsEn, objectivesAr: objAr, objectivesEn: objEn,
      negotiationStyle: 'cautious',
    },
  ];
}

function hydrateCountry(seed: CountrySeed): CountryData {
  const isArab = seed.orgs.includes('arab_league');
  const h = hashString(seed.id);

  const revenueRatio = seed.resourceRich.oil && seed.resourceRich.oil > 70 ? 0.28 : 0.23;
  const annualRevenueB = Number((seed.gdpB * revenueRatio).toFixed(2));
  const annualExpenseB = Number((annualRevenueB * (seed.debtPctGdp > 80 ? 1.07 : 0.98)).toFixed(2));
  const debtB = Number((seed.gdpB * (seed.debtPctGdp / 100)).toFixed(2));
  const treasuryB = Number(Math.max(0.8, seed.gdpB * (seed.debtPctGdp < 40 ? 0.16 : 0.08)).toFixed(2));

  const ministries: MinistryState[] = ALL_MINISTRIES.map((key, idx) => {
    const pct = DEFAULT_MINISTRY_PCTS[key];
    const namePair = isArab
      ? ARAB_MINISTER_NAMES[(h + idx) % ARAB_MINISTER_NAMES.length]
      : INTL_MINISTER_NAMES[(h + idx) % INTL_MINISTER_NAMES.length];
    const perf = Math.max(32, Math.min(92, Math.round(seed.stability * 0.65 + (10 - seed.corruption / 10) * 2.2)));
    return {
      key,
      ministerNameAr: namePair[0],
      ministerNameEn: namePair[1],
      budgetPct: pct,
      annualBudgetB: Number(((annualExpenseB * pct) / 100).toFixed(2)),
      performance: perf,
      reportAr: `أداء ${MINISTRY_META[key].ar} ضمن النطاق المتوقع بنسبة كفاءة ${perf}%.`,
      reportEn: `${MINISTRY_META[key].en} operating at ${perf}% efficiency baseline.`,
    };
  });

  const laws: LawItem[] = [
    {
      id: `${seed.id}_anticorruption`,
      titleAr: 'قانون الشفافية ومكافحة الفساد',
      titleEn: 'Transparency & Anti-Corruption Act',
      category: 'governance',
      active: seed.corruption < 45,
      descAr: 'يعزز الرقابة على الإنفاق العام ويقلل التسرب المالي ويحسن ثقة المستثمرين.',
      descEn: 'Strengthens public spending oversight, lowering corruption and improving investment.',
      effects: { corruption: -8, taxEfficiency: 4, stability: 3, approval: 4 },
    },
    {
      id: `${seed.id}_invest_incentive`,
      titleAr: 'حوافز الاستثمار والمناطق الحرة',
      titleEn: 'Free Zone & Investment Incentives',
      category: 'economic',
      active: seed.priority === 'trade' || seed.priority === 'growth',
      descAr: 'يرفع النمو الاقتصادي وجذب رؤوس الأموال الأجنبية مع خفض طفيف للإيراد الضريبي.',
      descEn: 'Boosts GDP growth and foreign capital inflows with minor short-term tax reduction.',
      effects: { gdpGrowth: 0.9, inflation: -0.3, taxEfficiency: -2 },
    },
    {
      id: `${seed.id}_subsidies`,
      titleAr: 'برنامج دعم السلع الأساسية والطاقة',
      titleEn: 'Essential Goods & Energy Subsidies',
      category: 'social',
      active: seed.gdpB / seed.populationM < 15,
      descAr: 'يخفف العبء عن الأسر ويرفع الرضا الشعبي لكنه يزيد الإنفاق الحكومي.',
      descEn: 'Supports households and raises approval while adding fiscal expenditure.',
      effects: { approval: 6, stability: 4, livingStandard: 5, inflation: -0.5 },
    },
    {
      id: `${seed.id}_green_grid`,
      titleAr: 'قانون الطاقة المتجددة وخفض الانبعاثات',
      titleEn: 'Clean Energy & Emissions Standard',
      category: 'environment',
      active: seed.techBase >= 7,
      descAr: 'يدعم الاستدامة البيئية وتحديث شبكة الكهرباء على المدى المتوسط.',
      descEn: 'Accelerates renewables transition and improves long-term energy resilience.',
      effects: { livingStandard: 3, gdpGrowth: 0.2, approval: 2 },
    },
    {
      id: `${seed.id}_reserve_act`,
      titleAr: 'قانون تعزيز الاحتياط والاستعداد الأمني',
      titleEn: 'National Readiness & Security Act',
      category: 'security',
      active: seed.priority === 'defense',
      descAr: 'يرفع جاهزية الجيش والأمن الداخلي لكنه قد يضغط على الحريات المدنية.',
      descEn: 'Increases military readiness and internal security with minor approval trade-off.',
      effects: { militaryReadiness: 8, stability: 3, approval: -2 },
    },
  ];

  const resources = {} as Record<ResourceKey, ResourceEntry>;
  for (const key of ALL_RESOURCES) {
    const rawRich = seed.resourceRich[key] ?? 0;
    const hasResource = rawRich > 0;
    const baseScale = Math.max(0.5, seed.gdpB / 200);
    const production = hasResource
      ? Number(((rawRich / 10) * (1 + Math.min(3.5, baseScale * 0.35))).toFixed(1))
      : 0;
    const consumption = Number(Math.max(1, (seed.populationM / 18) * (key === 'oil' || key === 'gas' || key === 'water' || key === 'agriculture' ? 1.8 : 0.7)).toFixed(1));
    resources[key] = {
      key,
      reserves: hasResource ? Math.round(rawRich * 9.5 + 30) : 0,
      production,
      consumption,
      exportPrice: BASE_RESOURCE_PRICES[key],
      investmentLevel: hasResource ? Math.max(1, Math.min(9, Math.round(rawRich / 12))) : 0,
    };
  }

  const gdpScale = Math.max(0.3, seed.gdpB / 220);
  const industries: FactorySector[] = [
    { id: `${seed.id}_heavy`, nameAr: 'الصناعات الثقيلة والصلب', nameEn: 'Heavy Industry & Steel', category: 'heavy', facilities: Math.max(2, Math.round(4 * gdpScale)), capacityPct: 72, workersK: Math.round(65 * gdpScale), monthlyOutputM: Math.round(320 * gdpScale), operatingCostM: Math.round(190 * gdpScale), maintenancePct: 80, buildCostB: 2.8 },
    { id: `${seed.id}_consumer`, nameAr: 'الصناعات الاستهلاكية والنسيج', nameEn: 'Consumer Goods & Textiles', category: 'consumer', facilities: Math.max(3, Math.round(6 * gdpScale)), capacityPct: 78, workersK: Math.round(140 * gdpScale), monthlyOutputM: Math.round(280 * gdpScale), operatingCostM: Math.round(160 * gdpScale), maintenancePct: 84, buildCostB: 1.5 },
    { id: `${seed.id}_petrochem`, nameAr: 'التكرير والبتروكيماويات', nameEn: 'Refining & Petrochemicals', category: 'petrochem', facilities: Math.max(1, Math.round(((seed.resourceRich.oil ?? 15) / 25) * Math.max(1, gdpScale * 0.7))), capacityPct: 76, workersK: Math.round(32 * gdpScale), monthlyOutputM: Math.round(410 * gdpScale), operatingCostM: Math.round(210 * gdpScale), maintenancePct: 82, buildCostB: 3.6 },
    { id: `${seed.id}_agro`, nameAr: 'الصناعات الغذائية', nameEn: 'Agro-Processing & Food', category: 'agro', facilities: Math.max(2, Math.round(5 * gdpScale)), capacityPct: 81, workersK: Math.round(95 * gdpScale), monthlyOutputM: Math.round(210 * gdpScale), operatingCostM: Math.round(125 * gdpScale), maintenancePct: 86, buildCostB: 1.2 },
    { id: `${seed.id}_tech`, nameAr: 'الإلكترونيات والتقنية', nameEn: 'Electronics & High-Tech', category: 'tech', facilities: Math.max(1, Math.round((seed.techBase / 3) * Math.max(0.8, gdpScale * 0.8))), capacityPct: 68, workersK: Math.round(28 * gdpScale * (seed.techBase / 4)), monthlyOutputM: Math.round(260 * gdpScale * (seed.techBase / 4)), operatingCostM: Math.round(150 * gdpScale * (seed.techBase / 4)), maintenancePct: 88, buildCostB: 4.5 },
    { id: `${seed.id}_defense_ind`, nameAr: 'التصنيع العسكري', nameEn: 'Defense Manufacturing', category: 'defense', facilities: Math.max(1, Math.round(seed.milPersonnelK / 220)), capacityPct: 65, workersK: Math.round(20 * gdpScale), monthlyOutputM: Math.round(140 * gdpScale), operatingCostM: Math.round(95 * gdpScale), maintenancePct: 79, buildCostB: 5.2 },
  ];

  const research = {} as Record<TechBranchKey, TechNode>;
  ALL_TECHS.forEach((key, idx) => {
    research[key] = {
      key,
      level: Math.max(1, Math.min(9, seed.techBase + (idx % 3 === 0 ? 0 : idx % 3 === 1 ? -1 : 0))),
      progress: (h + idx * 17) % 65,
      monthlyFundingM: Math.max(15, Math.round(seed.gdpB * 0.14)),
      institutions: Math.max(1, Math.round(seed.techBase * 1.4)),
      researching: key === 'energy' || key === 'ai' || key === 'agriculture',
    };
  });

  const gdpPerCapita = Math.round((seed.gdpB * 1000) / Math.max(0.1, seed.populationM));
  const livingStandard = Math.max(20, Math.min(95, Math.round(Math.log10(Math.max(100, gdpPerCapita)) * 20 - 15)));
  const satisfaction = Math.max(22, Math.min(92, Math.round(seed.stability * 0.6 + livingStandard * 0.45 - seed.inflationPct * 0.4)));

  const exportRatio =
    seed.gdpB > 10000 ? 0.19 : seed.gdpB > 3000 ? 0.22 : seed.priority === 'trade' ? 0.34 : seed.priority === 'energy' ? 0.30 : 0.21;
  const importRatio =
    seed.gdpB > 10000 ? 0.15 : seed.gdpB > 3000 ? 0.20 : seed.priority === 'trade' ? 0.29 : 0.21;
  const exportsB = Number((seed.gdpB * exportRatio).toFixed(1));
  const importsB = Number((seed.gdpB * importRatio).toFixed(1));

  return {
    id: seed.id,
    isoNumeric: seed.isoNumeric,
    flag: seed.flag,
    continent: seed.continent,
    subRegion: seed.subRegion,
    nameAr: seed.nameAr,
    nameEn: seed.nameEn,
    capitalAr: seed.capitalAr,
    capitalEn: seed.capitalEn,
    capitalCoords: seed.capitalCoords,
    currencyCode: seed.currencyCode,
    currencyNameAr: seed.currencyNameAr,
    currencyNameEn: seed.currencyNameEn,
    color: seed.color,
    sourceNoteAr: 'تقديرات أساسية تقريبية لعام 2024 مبنية على نطاقات البنك الدولي وصندوق النقد والأمم المتحدة لأغراض المحاكاة.',
    sourceNoteEn: 'Approximate 2024 baseline estimates modeled on World Bank / IMF / UN indicative scales for simulation.',
    organizations: seed.orgs,
    divisions: seed.divisions.map(([nameAr, nameEn, share]) => ({
      nameAr,
      nameEn,
      populationM: Number(((seed.populationM * share) / 100).toFixed(1)),
      economicSharePct: share,
      infrastructurePct: Math.max(25, Math.min(95, Math.round(livingStandard * 0.9 + (share > 25 ? 8 : -4)))),
    })),
    economy: {
      gdpB: seed.gdpB,
      gdpGrowthPct: seed.gdpGrowthPct,
      gdpPerCapita,
      treasuryB,
      debtB,
      interestRatePct: seed.debtPctGdp > 90 ? 6.8 : seed.inflationPct > 15 ? 7.5 : 4.2,
      inflationPct: seed.inflationPct,
      unemploymentPct: seed.unemploymentPct,
      exchangeRateToUSD: seed.currencyCode === 'KWD' ? 0.31 : seed.currencyCode === 'SAR' ? 3.75 : seed.currencyCode === 'AED' ? 3.67 : seed.currencyCode === 'QAR' ? 3.64 : seed.currencyCode === 'EGP' ? 48.5 : seed.currencyCode === 'JPY' ? 152 : seed.currencyCode === 'CNY' ? 7.2 : seed.currencyCode === 'INR' ? 84 : seed.currencyCode === 'TRY' ? 34 : 10,
      currencyReservesB: Number((treasuryB * 1.4).toFixed(1)),
      industrialOutputIndex: Math.round(60 + seed.techBase * 10),
      consumerDemandIndex: Math.round(65 + livingStandard * 0.8),
      investmentIndex: Math.round(55 + seed.stability * 0.65),
      productivityIndex: Math.round(50 + seed.techBase * 11),
      annualRevenueB,
      annualExpenseB,
      monthlyBalanceB: Number(((annualRevenueB - annualExpenseB) / 12).toFixed(2)),
      incomeTaxPct: seed.orgs.includes('gcc') ? 0 : 18,
      corporateTaxPct: seed.orgs.includes('gcc') ? 10 : 22,
      tariffPct: 8,
      vatPct: seed.orgs.includes('gcc') ? 5 : 14,
      exportsB,
      importsB,
      energyIndex: Math.max(30, Math.min(98, Math.round(45 + ((seed.resourceRich.oil ?? 0) + (seed.resourceRich.gas ?? 0)) * 0.35 + seed.techBase * 2))),
      agricultureIndex: Math.max(20, Math.min(96, seed.resourceRich.agriculture ?? 40)),
      infrastructureIndex: Math.max(25, Math.min(96, Math.round(35 + seed.techBase * 6.5))),
      history: [
        {
          turn: 0,
          label: '2024-12',
          gdpB: Number((seed.gdpB * 0.996).toFixed(1)),
          treasuryB: Number((treasuryB * 0.98).toFixed(2)),
          debtB: Number((debtB * 1.002).toFixed(2)),
          inflationPct: seed.inflationPct,
          stability: seed.stability,
          populationM: seed.populationM,
        },
        {
          turn: 1,
          label: '2025-01',
          gdpB: seed.gdpB,
          treasuryB,
          debtB,
          inflationPct: seed.inflationPct,
          stability: seed.stability,
          populationM: seed.populationM,
        },
      ],
    },
    population: {
      totalM: seed.populationM,
      birthRatePer1000: seed.continent === 'Africa' ? 29 : seed.techBase >= 8 ? 8.5 : 17.5,
      deathRatePer1000: seed.continent === 'Africa' ? 7.8 : seed.techBase >= 8 ? 10.2 : 6.2,
      netMigrationK: seed.orgs.includes('gcc') ? 180 : seed.stability < 40 ? -120 : 12,
      employmentPct: Math.max(55, 100 - seed.unemploymentPct),
      povertyPct: Math.max(4, Math.min(62, Math.round(100 - livingStandard * 1.15))),
      educationIndex: Math.max(30, Math.min(98, Math.round(38 + seed.techBase * 6.2))),
      healthcareIndex: Math.max(28, Math.min(98, Math.round(35 + seed.techBase * 6.5))),
      housingIndex: Math.max(30, Math.min(94, Math.round(40 + livingStandard * 0.55))),
      livingStandard,
      satisfaction,
      protestRisk: Math.max(5, Math.min(90, Math.round(100 - satisfaction * 0.95))),
      strikeActive: false,
    },
    government: {
      systemAr: seed.systemAr,
      systemEn: seed.systemEn,
      stability: seed.stability,
      approval: Math.max(28, Math.min(88, Math.round(seed.stability * 0.72 + satisfaction * 0.25))),
      corruption: seed.corruption,
      securityIndex: Math.max(25, Math.min(95, Math.round(seed.stability * 0.85 + 10))),
      nextElectionMonths: seed.systemEn.includes('Monarchy') || seed.systemEn.includes('Emirate') || seed.systemEn.includes('Sultanate') ? 0 : 24 + (h % 30),
      parliamentSeats: 200 + (h % 5) * 40,
      parties: [
        { id: `${seed.id}_p1`, nameAr: 'الائتلاف الوطني الحاكم', nameEn: 'National Governing Coalition', ideologyAr: 'وسطي / تنموي', ideologyEn: 'Centrist / Development', seatsPct: 48, inCoalition: true, support: 46 },
        { id: `${seed.id}_p2`, nameAr: 'حزب الإصلاح الاقتصادي', nameEn: 'Economic Reform Party', ideologyAr: 'ليبرالي اقتصادي', ideologyEn: 'Pro-Market Reform', seatsPct: 24, inCoalition: true, support: 25 },
        { id: `${seed.id}_p3`, nameAr: 'التجمع الشعبي المحافظ', nameEn: 'Conservative People Front', ideologyAr: 'محافظ / اجتماعي', ideologyEn: 'Conservative / Social', seatsPct: 18, inCoalition: false, support: 19 },
        { id: `${seed.id}_p4`, nameAr: 'المعارضة التقدمية', nameEn: 'Progressive Opposition', ideologyAr: 'تقدمي / عمالي', ideologyEn: 'Progressive / Labor', seatsPct: 10, inCoalition: false, support: 10 },
      ],
      ministries,
      laws,
    },
    resources,
    industries,
    military: {
      activePersonnelK: seed.milPersonnelK,
      reservePersonnelK: Math.round(seed.milPersonnelK * 1.4),
      readiness: Math.max(45, Math.min(92, Math.round(seed.stability * 0.75 + 22))),
      trainingLevel: Math.max(40, Math.min(94, Math.round(45 + seed.techBase * 5.2))),
      doctrineAr: seed.milDoctrine === 'western' ? 'عقيدة غربية (تكنولوجيا ودقة)' : seed.milDoctrine === 'eastern' ? 'عقيدة شرقية (كثافة نارية ومدرعات)' : seed.milDoctrine === 'chinese' ? 'عقيدة حديثة متكاملة' : 'عقيدة مختلطة ومتوازنة',
      doctrineEn: seed.milDoctrine === 'western' ? 'Western Precision Doctrine' : seed.milDoctrine === 'eastern' ? 'Eastern Heavy Firepower' : seed.milDoctrine === 'chinese' ? 'Integrated Modernization' : 'Balanced Mixed Doctrine',
      equipment: buildMilitaryEquipment(seed),
      procurementQueue: [],
      mobilized: false,
      domesticDefenseCapacity: Math.max(10, Math.min(95, Math.round(seed.techBase * 9.5))),
    },
    research,
    representatives: buildRepresentatives(seed),
    tradePartners: seed.tradePartners.map(([countryId, volumeB, primaryGoodsAr, primaryGoodsEn]) => ({
      countryId,
      volumeB,
      primaryGoodsAr,
      primaryGoodsEn,
    })),
    aiPolicyPriority: seed.priority,
    isMajor: seed.isMajor,
  };
}

function buildInitialRelations(countries: Record<string, CountryData>): Record<string, Record<string, number>> {
  const ids = Object.keys(countries);
  const rel: Record<string, Record<string, number>> = {};

  for (const a of ids) {
    rel[a] = {};
    for (const b of ids) {
      if (a === b) {
        rel[a][b] = 100;
        continue;
      }
      const ca = countries[a];
      const cb = countries[b];
      let score = 5;
      if (ca.continent === cb.continent) score += 10;
      if (ca.subRegion === cb.subRegion) score += 14;
      if (ca.organizations.includes('gcc') && cb.organizations.includes('gcc')) score += 38;
      else if (ca.organizations.includes('arab_league') && cb.organizations.includes('arab_league')) score += 18;
      if (ca.organizations.includes('african_union') && cb.organizations.includes('african_union')) score += 10;
      if (ca.tradePartners.some((t) => t.countryId === b)) score += 14;

      // Known historical regional friction/alignments (kept diplomatic & balanced)
      const pair = [a, b].sort().join('_');
      const overrides: Record<string, number> = {
        IND_PAK: -42,
        CHN_IND: -18,
        CHN_JPN: -22,
        CHN_KOR: 8,
        KOR_PRK: -68,
        IRN_ISR: -75,
        IRN_SAU: 4,
        EGY_ETH: -28,
        DZA_MAR: -44,
        EGY_SAU: 68,
        ARE_SAU: 72,
        EGY_ARE: 74,
        ARE_EGY: 74,
        IND_JPN: 58,
        SAU_USA: 50,
        CHN_PAK: 72,
        AZE_TUR: 78,
        ISR_PSE: -68,
        ISR_SYR: -58,
        ISR_LBN: -55,
      };
      if (overrides[pair] !== undefined) score = overrides[pair];

      rel[a][b] = Math.max(-100, Math.min(100, score));
    }
  }
  return rel;
}

function buildInitialOrganizations(countries: Record<string, CountryData>): Record<OrgId, InternationalOrgState> {
  const ids = Object.keys(countries);
  const byOrg = (org: OrgId) => ids.filter((id) => countries[id].organizations.includes(org));

  return {
    un: {
      id: 'un',
      nameAr: ORG_META.un.ar,
      nameEn: ORG_META.un.en,
      acronym: 'UN',
      headquartersAr: 'نيويورك',
      headquartersEn: 'New York',
      members: byOrg('un'),
      policySummaryAr: 'حفظ السلم والأمن الدوليين، التعاون الإنمائي، والمناخ والأزمات الإنسانية.',
      policySummaryEn: 'International peace, sustainable development, climate, and humanitarian response.',
      resolutions: [
        {
          id: 'res_un_food_2025',
          orgId: 'un',
          titleAr: 'قرار تأمين سلاسل الغذاء والحبوب في آسيا وأفريقيا',
          titleEn: 'Asia-Africa Food Supply Corridor Resolution',
          proposedBy: 'EGY',
          turn: 1,
          votesFor: ['EGY', 'SAU', 'IND', 'CHN', 'ETH', 'NGA', 'KEN'],
          votesAgainst: [],
          votesAbstain: ['JPN'],
          status: 'open',
          effectSummaryAr: 'يخفض مؤشر أسعار الغذاء العالمي 5% ويعزز الاستقرار للدول الداعمة.',
          effectSummaryEn: 'Reduces global food price index by 5% and boosts stability for supporters.',
        },
      ],
    },
    arab_league: {
      id: 'arab_league',
      nameAr: ORG_META.arab_league.ar,
      nameEn: ORG_META.arab_league.en,
      acronym: 'AL',
      headquartersAr: 'القاهرة',
      headquartersEn: 'Cairo',
      members: byOrg('arab_league'),
      policySummaryAr: 'التنسيق السياسي والاقتصادي العربي، التكامل التجاري، والدفاع عن الأمن القومي العربي.',
      policySummaryEn: 'Arab political & economic coordination, trade integration, and regional security.',
      resolutions: [
        {
          id: 'res_al_trade_2025',
          orgId: 'arab_league',
          titleAr: 'مبادرة تسهيل الربط الكهربائي والتجارة العربية',
          titleEn: 'Arab Power Grid & Customs Facilitation Pact',
          proposedBy: 'SAU',
          turn: 1,
          votesFor: ['SAU', 'ARE', 'EGY', 'JOR', 'MAR'],
          votesAgainst: [],
          votesAbstain: ['SYR'],
          status: 'open',
          effectSummaryAr: 'يرفع العلاقات البينية +4 ويحسن كفاءة الطاقة للدول الأعضاء.',
          effectSummaryEn: 'Improves inter-Arab relations by +4 and lifts energy efficiency.',
        },
      ],
    },
    african_union: {
      id: 'african_union',
      nameAr: ORG_META.african_union.ar,
      nameEn: ORG_META.african_union.en,
      acronym: 'AU',
      headquartersAr: 'أديس أبابا',
      headquartersEn: 'Addis Ababa',
      members: byOrg('african_union'),
      policySummaryAr: 'منطقة التجارة الحرة القارية الأفريقية (AfCFTA)، السلام الإقليمي، وتطوير البنية التحتية.',
      policySummaryEn: 'Continental Free Trade Area (AfCFTA), regional peace, and infrastructure links.',
      resolutions: [],
    },
    gcc: {
      id: 'gcc',
      nameAr: ORG_META.gcc.ar,
      nameEn: ORG_META.gcc.en,
      acronym: 'GCC',
      headquartersAr: 'الرياض',
      headquartersEn: 'Riyadh',
      members: byOrg('gcc'),
      policySummaryAr: 'التكامل الخليجي في الطاقة والأمن والربط الحديدي والسوق المشتركة.',
      policySummaryEn: 'Gulf integration across energy, collective security, rail, and common market.',
      resolutions: [],
    },
    eu: {
      id: 'eu',
      nameAr: ORG_META.eu.ar,
      nameEn: ORG_META.eu.en,
      acronym: 'EU',
      headquartersAr: 'بروكسل',
      headquartersEn: 'Brussels',
      members: [],
      policySummaryAr: 'مؤسسة جاهزة للتوسع المستقبلي عند إضافة قارة أوروبا.',
      policySummaryEn: 'Ready for future expansion when the European continent is added.',
      resolutions: [],
    },
    nato: {
      id: 'nato',
      nameAr: ORG_META.nato.ar,
      nameEn: ORG_META.nato.en,
      acronym: 'NATO',
      headquartersAr: 'بروكسل',
      headquartersEn: 'Brussels',
      members: byOrg('nato'),
      policySummaryAr: 'تحالف دفاعي جماعي — متاح للتوسع الكامل مع إضافة أوروبا وأمريكا الشمالية.',
      policySummaryEn: 'Collective defense alliance — ready for full expansion with Europe & North America.',
      resolutions: [],
    },
  };
}

export function createNewCampaign(
  playerCountryId: string,
  language: Language = 'ar',
  campaignName?: string
): GameState {
  const countries: Record<string, CountryData> = {};
  for (const seed of COUNTRY_SEEDS) {
    countries[seed.id] = hydrateCountry(seed);
  }

  const validPlayerId = countries[playerCountryId] ? playerCountryId : 'EGY';
  const player = countries[validPlayerId];
  const relations = buildInitialRelations(countries);
  const organizations = buildInitialOrganizations(countries);

  const initialEvents: GlobalEvent[] = [
    {
      id: 'evt_init_oil_2025',
      turn: 1,
      dateLabel: language === 'ar' ? 'يناير 2025' : 'January 2025',
      category: 'energy',
      severity: 'info',
      titleAr: 'افتتاح عام 2025: ترقب في أسواق الطاقة العالمية',
      titleEn: '2025 Opening: Global Energy Markets in Focus',
      bodyAr: 'تتجه أنظار الدول المستوردة والمصدرة للنفط نحو اجتماعات الطاقة الإقليمية وسط تذبذب سلاسل الشحن البحري في البحر الأحمر والمحيط الهندي.',
      bodyEn: 'Energy exporters and importers are watching regional summits closely amid shifting maritime freight flows across the Red Sea and Indian Ocean.',
      resolved: false,
      options: [
        {
          id: 'opt_reserve',
          labelAr: 'تعزيز المخزون الاستراتيجي للطاقة',
          labelEn: 'Boost Strategic Energy Reserves',
          descAr: 'تكلفة مالية محدودة لحماية الاقتصاد من تقلبات الأسعار.',
          descEn: 'Modest fiscal cost to cushion the economy against price spikes.',
          costB: 0.8,
          effects: { treasuryB: -0.8, stability: 2, inflation: -0.3 },
        },
        {
          id: 'opt_diplomacy',
          labelAr: 'إطلاق مبادرة دبلوماسية للتنسيق',
          labelEn: 'Launch Diplomatic Coordination Initiative',
          descAr: 'تحسين العلاقات الدولية وتهدئة المخاوف في الأسواق.',
          descEn: 'Improves international relations and reassures market partners.',
          effects: { relationsAll: 2, approval: 2 },
        },
      ],
    },
  ];

  const welcomeMsgAr = `بصفتي ممثل ${player.nameAr} الدبلوماسي، أنقل لكم تحيات وزارة الخارجية. القنوات مفتوحة الآن للتفاوض بشأن التجارة والطاقة والدفاع والقمم الإقليمية.`;
  const welcomeMsgEn = `On behalf of ${player.nameEn}'s diplomatic corps, channels are open for trade, energy, defense, and summit negotiations.`;

  // Seed one friendly partner greeting so Diplomatic Center feels immediately alive
  const partnerId = player.tradePartners.find((p) => countries[p.countryId])?.countryId
    ?? Object.keys(countries).find((id) => id !== validPlayerId)
    ?? 'SAU';
  const partner = countries[partnerId];
  const partnerFm = partner.representatives.find((r) => r.role === 'foreign_minister') ?? partner.representatives[0];

  const id = `cmp_${Date.now()}`;
  return {
    campaignId: id,
    campaignName: campaignName || `${player.nameAr} — 2025`,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    version: 1,
    turn: 1,
    year: 2025,
    month: 1,
    paused: true,
    language,
    aiMode: 'hybrid',
    playerCountryId: validPlayerId,
    countries,
    relations,
    chats: [
      {
        id: `msg_welcome_${Date.now()}`,
        countryId: partnerId,
        representativeId: partnerFm.id,
        channel: 'official',
        sender: 'ai',
        text: language === 'ar'
          ? `نرحب بحكومتكم الجديدة في ${player.nameAr}. بصفتنا شريكاً اقتصادياً مهماً، يسعدنا مناقشة توسيع التجارة الثنائية ومشاريع الطاقة المشتركة.`
          : `We welcome your administration in ${player.nameEn}. As a key regional partner, we are ready to discuss expanding bilateral trade and joint energy initiatives.`,
        timestamp: language === 'ar' ? 'يناير 2025 · 09:00' : 'Jan 2025 · 09:00',
        turn: 1,
        tone: 'warm',
        aiSource: 'local',
        intent: 'statement',
      },
    ],
    diplomaticMemory: [
      {
        id: `mem_init_${Date.now()}`,
        countryId: partnerId,
        turn: 1,
        dateLabel: language === 'ar' ? 'يناير 2025' : 'January 2025',
        fact: language === 'ar'
          ? `بدأت ${partner.nameAr} التواصل الرسمي مع ${player.nameAr} لتعزيز التعاون التجاري.`
          : `${partner.nameEn} opened official outreach with ${player.nameEn} on trade cooperation.`,
        impact: 3,
        type: 'conversation',
      },
    ],
    treaties: [
      {
        id: `trt_init_${validPlayerId}_${partnerId}`,
        type: 'trade',
        titleAr: `إطار التجارة القائم بين ${player.nameAr} و${partner.nameAr}`,
        titleEn: `Existing Trade Framework: ${player.nameEn} – ${partner.nameEn}`,
        parties: [validPlayerId, partnerId],
        proposedBy: validPlayerId,
        status: 'active',
        termsAr: 'تبادل تجاري ميسر وخفض تدريجي لبعض الرسوم الجمركية على السلع غير الاستراتيجية.',
        termsEn: 'Facilitated bilateral trade with reduced customs tariffs on selected non-strategic goods.',
        financialObligationB: 0,
        durationMonths: 36,
        remainingMonths: 36,
        effectiveTurn: 1,
        approvals: { [validPlayerId]: true, [partnerId]: true },
        enforcementAr: 'تُراجع اللجنة التجارية المشتركة كل ستة أشهر.',
        enforcementEn: 'Reviewed semi-annually by the joint trade commission.',
        conditionsAr: 'استمرار العلاقات السلمية وعدم فرض عقوبات أحادية.',
        conditionsEn: 'Continued peaceful relations and no unilateral sanctions.',
      },
    ],
    summits: [
      {
        id: 'sum_init_2025',
        type: 'regional',
        titleAr: 'القمة الاقتصادية الآسيوية الأفريقية 2025',
        titleEn: 'Asia-Africa Economic Summit 2025',
        turn: 1,
        dateLabel: language === 'ar' ? 'يناير 2025' : 'January 2025',
        hostCountryId: validPlayerId,
        participants: [validPlayerId, partnerId, ...Object.keys(countries).filter((k) => k !== validPlayerId && k !== partnerId).slice(0, 3)],
        agendaAr: ['تأمين سلاسل الإمداد الغذائي', 'الربط الكهربائي والموانئ', 'تيسير الاستثمارات المشتركة'],
        agendaEn: ['Food supply chain security', 'Power grids & port corridors', 'Joint investment facilitation'],
        minutesAr: 'رحبت الوفود بافتتاح القمة واتُفق على تشكيل فرق عمل فنية لبحث ملفات الطاقة والتجارة.',
        minutesEn: 'Delegations welcomed the summit opening and formed technical working groups on energy and trade.',
        decisionsAr: ['إبقاء قنوات التشاور مفتوحة على مستوى الوزراء', 'مراجعة مقترحات التمويل المشترك الربع القادم'],
        decisionsEn: ['Maintain ministerial consultation channels', 'Review joint financing proposals next quarter'],
        followUpAr: 'متابعة التقدم عبر مركز التواصل الدبلوماسي العالمي.',
        followUpEn: 'Track implementation through the Global Diplomatic Communication Center.',
        status: 'completed',
      },
    ],
    conflicts: [],
    events: initialEvents,
    organizations,
    markets: {
      oilPrice: 78,
      gasIndex: 100,
      foodIndex: 100,
      goldPrice: 2640,
      lithiumIndex: 100,
      globalInterestRate: 4.5,
    },
    unreadDiplomacy: 1,
    unreadEvents: 1,
    lastMonthlyReportAr: [welcomeMsgAr],
    lastMonthlyReportEn: [welcomeMsgEn],
  };
}
