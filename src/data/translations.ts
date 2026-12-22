import type {
  Language,
  MinistryKey,
  NavSection,
  RelationCategory,
  ResourceKey,
  TechBranchKey,
  TreatyType,
  LeaderRole,
  OrgId,
  ChatChannel,
} from '../types/game';

export const MONTHS_AR = [
  'يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
  'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر',
];

export const MONTHS_EN = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export function formatGameDate(year: number, month: number, lang: Language, day?: number): string {
  const m = Math.max(1, Math.min(12, month)) - 1;
  const d = typeof day === 'number' && day >= 1 ? `${Math.min(30, Math.round(day))} ` : '';
  return lang === 'ar' ? `${d}${MONTHS_AR[m]} ${year}` : `${d}${MONTHS_EN[m]} ${year}`;
}

export function formatMoneyB(val: number, lang: Language): string {
  const sign = val < 0 ? '-' : '';
  const abs = Math.abs(val);
  if (abs >= 1000) {
    return `${sign}$${(abs / 1000).toFixed(2)} ${lang === 'ar' ? 'تريليون' : 'T'}`;
  }
  if (abs >= 1) {
    return `${sign}$${abs.toFixed(abs >= 100 ? 0 : 1)} ${lang === 'ar' ? 'مليار' : 'B'}`;
  }
  return `${sign}$${(abs * 1000).toFixed(0)} ${lang === 'ar' ? 'مليون' : 'M'}`;
}

export function formatPopM(val: number, lang: Language): string {
  if (val >= 1000) {
    return `${(val / 1000).toFixed(2)} ${lang === 'ar' ? 'مليار' : 'B'}`;
  }
  return `${val.toFixed(val >= 100 ? 0 : 1)} ${lang === 'ar' ? 'مليون' : 'M'}`;
}

export function getRelationCategory(score: number): RelationCategory {
  if (score <= -60) return 'hostile';
  if (score <= -30) return 'tense';
  if (score <= -10) return 'negative';
  if (score < 15) return 'neutral';
  if (score < 40) return 'friendly';
  if (score < 70) return 'cooperative';
  return 'ally';
}

export const RELATION_LABELS: Record<RelationCategory, { ar: string; en: string; color: string }> = {
  hostile: { ar: 'عدائية', en: 'Hostile', color: '#cf4a4a' },
  tense: { ar: 'متوترة', en: 'Tense', color: '#d96b38' },
  negative: { ar: 'سلبية', en: 'Negative', color: '#d6942a' },
  neutral: { ar: 'محايدة', en: 'Neutral', color: '#7f8ea0' },
  friendly: { ar: 'ودية', en: 'Friendly', color: '#4a9ec9' },
  cooperative: { ar: 'تعاونية', en: 'Cooperative', color: '#2ca372' },
  ally: { ar: 'حليف استراتيجي', en: 'Strategic Ally', color: '#c9a24b' },
};

export const NAV_LABELS: Record<NavSection, { ar: string; en: string }> = {
  map: { ar: 'الخريطة العالمية', en: 'World Map' },
  presidency: { ar: 'الرئاسة', en: 'Presidency' },
  government: { ar: 'الحكومة', en: 'Government' },
  economy: { ar: 'الاقتصاد', en: 'Economy' },
  population: { ar: 'السكان والمجتمع', en: 'Population' },
  industry: { ar: 'الصناعة', en: 'Industry' },
  resources: { ar: 'الموارد الطبيعية', en: 'Resources' },
  military: { ar: 'الجيش والدفاع', en: 'Military' },
  diplomacy: { ar: 'الدبلوماسية', en: 'Diplomacy' },
  arab_league: { ar: 'جامعة الدول العربية', en: 'Arab League' },
  aid_requests: { ar: 'طلبات التمويل', en: 'Aid Requests' },
  research: { ar: 'البحث والتقنية', en: 'Research' },
  trade: { ar: 'التجارة الدولية', en: 'Trade' },
  intelligence: { ar: 'الاستخبارات', en: 'Intelligence' },
  global_decisions: { ar: 'قرارات العالم', en: 'World Decisions' },
  news: { ar: 'الأخبار والأحداث', en: 'News' },
  arms_magazine: { ar: 'المجلات والتسليح', en: 'Press & Arms' },
  stats: { ar: 'الإحصاءات', en: 'Statistics' },
  settings: { ar: 'الإعدادات والحفظ', en: 'Settings' },
};

export const MINISTRY_META: Record<
  MinistryKey,
  { ar: string; en: string; descAr: string; descEn: string }
> = {
  defense: { ar: 'وزارة الدفاع', en: 'Defense', descAr: 'القوات المسلحة، الجاهزية، التسليح، والأمن الحدودي', descEn: 'Armed forces, readiness, procurement, and border security' },
  finance: { ar: 'وزارة المالية', en: 'Finance', descAr: 'الموازنة العامة، الضرائب، الدين العام، والخزينة', descEn: 'National budget, taxation, public debt, and treasury' },
  interior: { ar: 'وزارة الداخلية', en: 'Interior', descAr: 'الأمن الداخلي، الاستقرار، والنظام العام', descEn: 'Internal security, stability, and public order' },
  foreign: { ar: 'وزارة الخارجية', en: 'Foreign Affairs', descAr: 'العلاقات الدولية، السفارات، والمعاهدات', descEn: 'Foreign relations, embassies, and treaties' },
  economy: { ar: 'وزارة الاقتصاد', en: 'Economy', descAr: 'التخطيط الاقتصادي، النمو، والتجارة والاستثمار', descEn: 'Economic planning, growth, trade, and investment' },
  industry: { ar: 'وزارة الصناعة', en: 'Industry', descAr: 'المصانع، الإنتاج المحلي، والمناطق الصناعية', descEn: 'Manufacturing, domestic output, and industrial zones' },
  energy: { ar: 'وزارة الطاقة', en: 'Energy', descAr: 'النفط والغاز والكهرباء والطاقة المتجددة', descEn: 'Oil, gas, electricity, and renewables' },
  agriculture: { ar: 'وزارة الزراعة', en: 'Agriculture', descAr: 'الأمن الغذائي، المحاصيل، والإنتاج الحيواني', descEn: 'Food security, crops, and livestock' },
  health: { ar: 'وزارة الصحة', en: 'Health', descAr: 'المستشفيات، التأمين الصحي، ومكافحة الأوبئة', descEn: 'Hospitals, healthcare coverage, and disease control' },
  education: { ar: 'وزارة التعليم', en: 'Education', descAr: 'المدارس والجامعات ومحو الأمية وتطوير الكفاءات', descEn: 'Schools, universities, literacy, and workforce skills' },
  transport: { ar: 'وزارة النقل', en: 'Transport', descAr: 'الطرق والسكك الحديدية والموانئ والمطارات', descEn: 'Roads, railways, ports, and aviation' },
  water: { ar: 'وزارة المياه', en: 'Water Resources', descAr: 'السدود، الري، التحلية، وإدارة الموارد المائية', descEn: 'Dams, irrigation, desalination, and water management' },
  technology: { ar: 'وزارة التكنولوجيا', en: 'Technology', descAr: 'البحث العلمي، الاتصالات، والتحول الرقمي', descEn: 'R&D, telecom infrastructure, and digital transition' },
  environment: { ar: 'وزارة البيئة', en: 'Environment', descAr: 'المناخ، المحميات، ومكافحة التلوث والتصحر', descEn: 'Climate, conservation, pollution, and desertification' },
  housing: { ar: 'وزارة الإسكان', en: 'Housing', descAr: 'المدن الجديدة، السكن الشعبي، والتخطيط العمراني', descEn: 'New cities, affordable housing, and urban planning' },
  tourism: { ar: 'وزارة السياحة', en: 'Tourism', descAr: 'المواقع التراثية، الاستقبال السياحي، والعوائد الأجنبية', descEn: 'Heritage sites, hospitality, and foreign revenue' },
  labor: { ar: 'وزارة العمل', en: 'Labor', descAr: 'التوظيف، الأجور، والتدريب المهني وحقوق العمال', descEn: 'Employment, wages, vocational training, and labor policy' },
};

export const RESOURCE_META: Record<ResourceKey, { ar: string; en: string; unitAr: string; unitEn: string; color: string }> = {
  oil: { ar: 'النفط الخام', en: 'Crude Oil', unitAr: 'برميل/يوم (نسبي)', unitEn: 'rel. units/mo', color: '#c9a24b' },
  gas: { ar: 'الغاز الطبيعي', en: 'Natural Gas', unitAr: 'وحدة/شهر', unitEn: 'units/mo', color: '#58a6c9' },
  coal: { ar: 'الفحم', en: 'Coal', unitAr: 'وحدة/شهر', unitEn: 'units/mo', color: '#707b87' },
  iron: { ar: 'خام الحديد', en: 'Iron Ore', unitAr: 'وحدة/شهر', unitEn: 'units/mo', color: '#b56c54' },
  copper: { ar: 'النحاس', en: 'Copper', unitAr: 'وحدة/شهر', unitEn: 'units/mo', color: '#cc824f' },
  gold: { ar: 'الذهب', en: 'Gold', unitAr: 'وحدة/شهر', unitEn: 'units/mo', color: '#e2c170' },
  phosphate: { ar: 'الفوسفات', en: 'Phosphate', unitAr: 'وحدة/شهر', unitEn: 'units/mo', color: '#9c9e78' },
  lithium: { ar: 'الليثيوم', en: 'Lithium', unitAr: 'وحدة/شهر', unitEn: 'units/mo', color: '#74c4b2' },
  uranium: { ar: 'اليورانيوم', en: 'Uranium', unitAr: 'وحدة/شهر', unitEn: 'units/mo', color: '#86b868' },
  water: { ar: 'الموارد المائية', en: 'Fresh Water', unitAr: 'وحدة/شهر', unitEn: 'units/mo', color: '#4a80b8' },
  agriculture: { ar: 'المنتجات الزراعية', en: 'Agriculture', unitAr: 'وحدة/شهر', unitEn: 'units/mo', color: '#61a862' },
  forest: { ar: 'الغابات والأخشاب', en: 'Forestry', unitAr: 'وحدة/شهر', unitEn: 'units/mo', color: '#3f7d58' },
};

export const TECH_META: Record<TechBranchKey, { ar: string; en: string; descAr: string; descEn: string }> = {
  medicine: { ar: 'الطب والصحة', en: 'Medicine', descAr: 'يرفع كفاءة الرعاية الصحية ومعدل العمر المتوقع', descEn: 'Boosts healthcare quality and life expectancy' },
  agriculture: { ar: 'الزراعة الحديثة', en: 'Agriculture Tech', descAr: 'يزيد إنتاج الغذاء ويقلل استهلاك المياه', descEn: 'Increases food output and reduces water waste' },
  energy: { ar: 'تكنولوجيا الطاقة', en: 'Energy Systems', descAr: 'يحسّن كفاءة الطاقة ويطور المصادر المتجددة', descEn: 'Improves grid efficiency and clean power' },
  manufacturing: { ar: 'التصنيع المتقدم', en: 'Manufacturing', descAr: 'يرفع إنتاجية المصانع ويخفض تكلفة التشغيل', descEn: 'Raises factory output and lowers opex' },
  electronics: { ar: 'الإلكترونيات الدقيقة', en: 'Electronics', descAr: 'أساس الصناعات التقنية وتطوير المكونات', descEn: 'Foundation for high-tech hardware and chips' },
  communications: { ar: 'الاتصالات', en: 'Communications', descAr: 'يعزز التجارة الرقمية وترابط البنية التحتية', descEn: 'Strengthens digital trade and connectivity' },
  ai: { ar: 'الذكاء الاصطناعي', en: 'Artificial Intelligence', descAr: 'يرفع الإنتاجية العامة ويدعم الابتكار الاقتصادي', descEn: 'Accelerates productivity and decision efficiency' },
  transportation: { ar: 'النقل واللوجستيات', en: 'Transportation', descAr: 'يخفض تكاليف التجارة ويعزز إمداد الجيش', descEn: 'Cuts trade costs and improves military logistics' },
  space: { ar: 'تكنولوجيا الفضاء', en: 'Space Technology', descAr: 'أقمار الاستطلاع والاتصالات والمكانة الدولية', descEn: 'Satellites, surveillance, and global prestige' },
  defense: { ar: 'تكنولوجيا الدفاع', en: 'Defense Tech', descAr: 'يعزز القوة القتالية والتصنيع العسكري المحلي', descEn: 'Boosts combat power and domestic arms capacity' },
  environment: { ar: 'العلوم البيئية', en: 'Environmental Science', descAr: 'يقلل خسائر الجفاف والكوارث ويعزز الاستدامة', descEn: 'Mitigates droughts, disasters, and pollution' },
};

export const TREATY_META: Record<TreatyType, { ar: string; en: string; relBoost: number; defaultYears: number }> = {
  trade: { ar: 'اتفاقية تجارة', en: 'Trade Agreement', relBoost: 12, defaultYears: 3 },
  defense_coop: { ar: 'تعاون دفاعي', en: 'Defense Cooperation', relBoost: 14, defaultYears: 3 },
  mutual_defense: { ar: 'دفاع مشترك', en: 'Mutual Defense Pact', relBoost: 24, defaultYears: 5 },
  non_aggression: { ar: 'عدم اعتداء', en: 'Non-Aggression Pact', relBoost: 10, defaultYears: 3 },
  investment: { ar: 'اتفاقية استثمار', en: 'Investment Agreement', relBoost: 10, defaultYears: 3 },
  energy: { ar: 'اتفاقية طاقة ونفط وغاز', en: 'Oil, Gas & Energy Pact', relBoost: 12, defaultYears: 3 },
  water: { ar: 'اتفاقية مياه وأنهار', en: 'Water Sharing Agreement', relBoost: 13, defaultYears: 5 },
  resource_supply: { ar: 'توريد نفط وغاز ومعادن استراتيجية', en: 'Strategic Resource Supply', relBoost: 12, defaultYears: 3 },
  cyber_security: { ar: 'الأمن السيبراني والأقمار الصناعية', en: 'Cyber & Satellite Pact', relBoost: 10, defaultYears: 2 },
  maritime_strait: { ar: 'أمن الممرات والمضائق البحرية', en: 'Maritime Straits Security', relBoost: 13, defaultYears: 3 },
  reconstruction: { ar: 'إعادة إعمار وتنمية', en: 'Reconstruction Compact', relBoost: 16, defaultYears: 3 },
  migration: { ar: 'تنظيم الحدود والعمالة واللجوء', en: 'Borders & Labor Pact', relBoost: 9, defaultYears: 2 },
  tech_exchange: { ar: 'تبادل تقني', en: 'Technology Exchange', relBoost: 12, defaultYears: 2 },
  science: { ar: 'تعاون علمي', en: 'Scientific Cooperation', relBoost: 9, defaultYears: 2 },
  humanitarian: { ar: 'مساعدات إنسانية', en: 'Humanitarian Assistance', relBoost: 15, defaultYears: 1 },
  peace: { ar: 'معاهدة سلام', en: 'Peace Treaty', relBoost: 30, defaultYears: 8 },
  strategic_partnership: { ar: 'شراكة استراتيجية', en: 'Strategic Partnership', relBoost: 20, defaultYears: 5 },
  nuclear_peaceful: { ar: 'اتفاق نووي سلمي (طاقة وعلوم)', en: 'Peaceful Nuclear Pact', relBoost: 18, defaultYears: 4 },
  nuclear_military: { ar: 'اتفاق نووي عسكري مشترك (ردع)', en: 'Military Nuclear Pact', relBoost: 26, defaultYears: 5 },
};

export const ROLE_META: Record<LeaderRole, { ar: string; en: string }> = {
  head_of_state: { ar: 'رئيس الدولة / القائد الأعلى', en: 'Head of State' },
  prime_minister: { ar: 'رئيس الوزراء', en: 'Prime Minister' },
  foreign_minister: { ar: 'وزير الخارجية', en: 'Foreign Minister' },
  defense_minister: { ar: 'وزير الدفاع', en: 'Defense Minister' },
  finance_minister: { ar: 'وزير المالية', en: 'Finance Minister' },
  economy_minister: { ar: 'وزير الاقتصاد', en: 'Economy Minister' },
  ambassador: { ar: 'السفير المعتمد', en: 'Ambassador' },
  un_rep: { ar: 'المندوب الدائم لدى الأمم المتحدة', en: 'UN Permanent Representative' },
};

export const CHANNEL_META: Record<ChatChannel, { ar: string; en: string }> = {
  official: { ar: 'مراسلة رسمية', en: 'Official' },
  private: { ar: 'محادثة خاصة', en: 'Private' },
  secret: { ar: 'قناة سرية', en: 'Secret Channel' },
  summit: { ar: 'لقاء قمة ثنائية', en: 'Bilateral Summit' },
  economic_forum: { ar: 'منتدى اقتصادي وتجاري', en: 'Economic Forum' },
  military_hotline: { ar: 'خط عسكري ساخن', en: 'Military Hotline' },
  mediation: { ar: 'جلسة وساطة وتهدئة', en: 'Mediation Session' },
  press_conference: { ar: 'تصريح ومؤتمر إعلامي', en: 'Joint Press Briefing' },
};

export const ORG_META: Record<OrgId, { ar: string; en: string; acronym: string }> = {
  un: { ar: 'الأمم المتحدة', en: 'United Nations', acronym: 'UN' },
  arab_league: { ar: 'جامعة الدول العربية', en: 'Arab League', acronym: 'AL' },
  african_union: { ar: 'الاتحاد الأفريقي', en: 'African Union', acronym: 'AU' },
  gcc: { ar: 'مجلس التعاون الخليجي', en: 'Gulf Cooperation Council', acronym: 'GCC' },
  eu: { ar: 'الاتحاد الأوروبي', en: 'European Union', acronym: 'EU' },
  nato: { ar: 'حلف شمال الأطلسي', en: 'NATO', acronym: 'NATO' },
};
