import type { ResourceKey, SeaZoneId } from '../types/game';

export interface SeaZone {
  id: SeaZoneId;
  nameAr: string;
  nameEn: string;
  coords: [number, number]; // [lon, lat]
  strategicNoteAr: string;
  strategicNoteEn: string;
  tradeValueIdx: number; // 1-10
}

export const SEA_ZONES: SeaZone[] = [
  { id: 'red_sea', nameAr: 'البحر الأحمر', nameEn: 'Red Sea', coords: [38.5, 20.5], strategicNoteAr: 'ممر حيوي يربط المحيط الهندي بقناة السويس.', strategicNoteEn: 'Vital shipping artery linking Indian Ocean to Suez Canal.', tradeValueIdx: 10 },
  { id: 'bab_el_mandeb', nameAr: 'مضيق باب المندب', nameEn: 'Bab al-Mandab Strait', coords: [43.3, 12.6], strategicNoteAr: 'نقطة اختناق بحرية استراتيجية جنوب البحر الأحمر.', strategicNoteEn: 'Strategic chokepoint at southern Red Sea entrance.', tradeValueIdx: 9 },
  { id: 'persian_gulf', nameAr: 'الخليج العربي', nameEn: 'Persian Gulf', coords: [51.6, 26.8], strategicNoteAr: 'مركز رئيسي لصادرات النفط والغاز الطبيعي المسال.', strategicNoteEn: 'Core export basin for global crude oil and LNG.', tradeValueIdx: 10 },
  { id: 'strait_hormuz', nameAr: 'مضيق هرمز', nameEn: 'Strait of Hormuz', coords: [56.3, 26.2], strategicNoteAr: 'يمر عبره جزء ضخم من إمدادات الطاقة العالمية.', strategicNoteEn: 'Handles a major share of global seaborne oil trade.', tradeValueIdx: 10 },
  { id: 'mediterranean', nameAr: 'شرق البحر المتوسط', nameEn: 'Eastern Mediterranean', coords: [27.5, 34.4], strategicNoteAr: 'شريان طاقة وتجارة بين آسيا وأفريقيا وأوروبا.', strategicNoteEn: 'Energy and commerce corridor linking 3 continents.', tradeValueIdx: 8 },
  { id: 'arabian_sea', nameAr: 'بحر العرب والمحيط الهندي', nameEn: 'Arabian Sea / Indian Ocean', coords: [63.5, 13.5], strategicNoteAr: 'طرق الملاحة بين الخليج والهند وشرق أفريقيا.', strategicNoteEn: 'Core lanes linking Gulf, India, and East Africa.', tradeValueIdx: 9 },
  { id: 'south_china_sea', nameAr: 'بحر الصين الجنوبي', nameEn: 'South China Sea', coords: [113.8, 12.5], strategicNoteAr: 'أحد أكثر الممرات البحرية ازدحاماً في شرق آسيا.', strategicNoteEn: 'One of the busiest maritime corridors in East Asia.', tradeValueIdx: 10 },
  { id: 'gulf_guinea', nameAr: 'خليج غينيا', nameEn: 'Gulf of Guinea', coords: [2.2, 1.5], strategicNoteAr: 'منطقة نفط وشحن استراتيجية لغرب ووسط أفريقيا.', strategicNoteEn: 'Key offshore oil & shipping hub for West/Central Africa.', tradeValueIdx: 7 },
];

export interface ResourceFactoryBlueprint {
  id: string;
  resourceKey: ResourceKey;
  category: 'heavy' | 'consumer' | 'energy' | 'petrochem' | 'tech' | 'agro' | 'defense';
  nameAr: string;
  nameEn: string;
  descAr: string;
  descEn: string;
  minProduction: number;
  minReserves: number;
  buildCostB: number;
  workersK: number;
  monthlyOutputM: number;
  operatingCostM: number;
}

/**
 * Factory construction strictly tied to real baseline resource availability.
 * Countries lacking sufficient domestic production/reserves cannot fabricate resources
 * and are explicitly told which resource is missing.
 */
export const RESOURCE_FACTORY_BLUEPRINTS: ResourceFactoryBlueprint[] = [
  { id: 'bp_oil_refinery', resourceKey: 'oil', category: 'petrochem', nameAr: 'مصفاة تكرير وبتروكيماويات', nameEn: 'Oil Refinery & Petrochem Plant', descAr: 'يتطلب إنتاج نفط خام محلي نشط أو احتياطي نفطي كافٍ.', descEn: 'Requires active domestic crude oil production or reserves.', minProduction: 3.0, minReserves: 180, buildCostB: 3.4, workersK: 14, monthlyOutputM: 380, operatingCostM: 185 },
  { id: 'bp_lng_plant', resourceKey: 'gas', category: 'energy', nameAr: 'محطة تسييل وتصنيع الغاز', nameEn: 'LNG & Gas Processing Plant', descAr: 'يتطلب موارد غاز طبيعي محلية مجدية اقتصادياً.', descEn: 'Requires viable domestic natural gas reserves.', minProduction: 3.0, minReserves: 180, buildCostB: 3.8, workersK: 11, monthlyOutputM: 420, operatingCostM: 195 },
  { id: 'bp_coal_power', resourceKey: 'coal', category: 'energy', nameAr: 'محطة معالجة الفحم والطاقة الصناعية', nameEn: 'Coal Processing & Industrial Plant', descAr: 'مرتبطة بإنتاج الفحم المحلي لتزويد الصناعات الثقيلة.', descEn: 'Tied to domestic coal output feeding heavy industry.', minProduction: 2.5, minReserves: 160, buildCostB: 1.9, workersK: 18, monthlyOutputM: 220, operatingCostM: 120 },
  { id: 'bp_steel_mill', resourceKey: 'iron', category: 'heavy', nameAr: 'مصنع حديد وصلب متكامل', nameEn: 'Integrated Iron & Steel Mill', descAr: 'يعتمد على توفر خام الحديد المحلي للبناء والصناعة.', descEn: 'Depends on domestic iron ore for construction & industry.', minProduction: 2.5, minReserves: 150, buildCostB: 2.8, workersK: 22, monthlyOutputM: 310, operatingCostM: 165 },
  { id: 'bp_copper_smelter', resourceKey: 'copper', category: 'heavy', nameAr: 'مجمع صهر النحاس والكابلات', nameEn: 'Copper Smelter & Cable Works', descAr: 'يحول خام النحاس إلى كابلات طاقة وموصلات صناعية.', descEn: 'Refines domestic copper into electrical cables & wire.', minProduction: 2.0, minReserves: 140, buildCostB: 2.4, workersK: 16, monthlyOutputM: 295, operatingCostM: 150 },
  { id: 'bp_gold_refinery', resourceKey: 'gold', category: 'heavy', nameAr: 'مصفاة ومعمل تنقية الذهب', nameEn: 'Gold Refining & Bullion Plant', descAr: 'يعزز القيمة المضافة للذهب الخام والاحتياطي النقدي.', descEn: 'Adds value to raw gold output and reserve liquidity.', minProduction: 1.8, minReserves: 120, buildCostB: 2.1, workersK: 9, monthlyOutputM: 330, operatingCostM: 140 },
  { id: 'bp_phosphate_fert', resourceKey: 'phosphate', category: 'agro', nameAr: 'مصنع الأسمدة الفوسفاتية', nameEn: 'Phosphate Fertilizer Complex', descAr: 'ينتج أسمدة للتصدير ودعم الأمن الغذائي المحلي.', descEn: 'Produces agricultural fertilizers for domestic use & export.', minProduction: 2.5, minReserves: 150, buildCostB: 2.2, workersK: 15, monthlyOutputM: 265, operatingCostM: 130 },
  { id: 'bp_lithium_battery', resourceKey: 'lithium', category: 'tech', nameAr: 'مصنع بطاريات الليثيوم والتخزين', nameEn: 'Lithium Battery Gigafactory', descAr: 'يتطلب احتياطات ليثيوم محلية لتصنيع البطاريات.', descEn: 'Requires domestic lithium resources for battery cells.', minProduction: 1.8, minReserves: 140, buildCostB: 4.4, workersK: 18, monthlyOutputM: 460, operatingCostM: 215 },
  { id: 'bp_uranium_fuel', resourceKey: 'uranium', category: 'energy', nameAr: 'مرفق معالجة الوقود النووي السلمي', nameEn: 'Civil Nuclear Fuel Facility', descAr: 'مقيد بالدول التي تمتلك موارد يورانيوم كافية.', descEn: 'Restricted to nations with sufficient uranium deposits.', minProduction: 1.5, minReserves: 130, buildCostB: 5.5, workersK: 10, monthlyOutputM: 520, operatingCostM: 260 },
  { id: 'bp_water_plant', resourceKey: 'water', category: 'consumer', nameAr: 'محطة معالجة وتوزيع المياه', nameEn: 'Water Treatment & Bottling Hub', descAr: 'يعزز كفاءة الموارد المائية والزراعية المتاحة.', descEn: 'Expands efficiency of existing water supplies.', minProduction: 1.0, minReserves: 60, buildCostB: 1.4, workersK: 10, monthlyOutputM: 155, operatingCostM: 80 },
  { id: 'bp_agro_mill', resourceKey: 'agriculture', category: 'agro', nameAr: 'مجمع الصناعات الغذائية والمطاحن', nameEn: 'Agro-Processing & Grain Mill', descAr: 'يعتمد على الإنتاج الزراعي لتوفير الغذاء وخفض الاستيراد.', descEn: 'Converts local harvests into food products, lowering imports.', minProduction: 2.5, minReserves: 150, buildCostB: 1.5, workersK: 20, monthlyOutputM: 225, operatingCostM: 115 },
  { id: 'bp_timber_paper', resourceKey: 'forest', category: 'consumer', nameAr: 'مصنع الأخشاب والورق', nameEn: 'Timber & Paper Mill', descAr: 'يعالج موارد الغابات المحلية للأثاث والتعبئة والورق.', descEn: 'Processes local forestry reserves for timber & paper.', minProduction: 2.0, minReserves: 150, buildCostB: 1.6, workersK: 14, monthlyOutputM: 190, operatingCostM: 100 },
];

export interface StrategicProgram {
  id: string;
  category: 'finance' | 'infra' | 'social' | 'security' | 'green' | 'tech';
  titleAr: string;
  titleEn: string;
  descAr: string;
  descEn: string;
  upfrontCostB: number;
  monthlyUpkeepM: number;
  impactLabelAr: string;
  impactLabelEn: string;
}

/**
 * 20 Realistic Additional Statecraft Programs — each persisted & actively simulated each month.
 */
export const STRATEGIC_PROGRAMS: StrategicProgram[] = [
  { id: 'prog_swf', category: 'finance', titleAr: '01. الصندوق السيادي للاستثمار', titleEn: '01. Sovereign Wealth Fund', descAr: 'يستثمر الفائض المالي في أصول عالمية لتوليد عائد سنوي.', descEn: 'Invests fiscal surplus globally for compounding returns.', upfrontCostB: 2.0, monthlyUpkeepM: 15, impactLabelAr: '+عائد سنوي 5% من الفائض', impactLabelEn: '+5% annual return on fund' },
  { id: 'prog_cb_anchor', category: 'finance', titleAr: '02. سياسة تثبيت التضخم والمركزي', titleEn: '02. Central Bank Inflation Anchor', descAr: 'يعزز استقلالية السياسة النقدية لكبح التضخم وسعر الصرف.', descEn: 'Strengthens monetary discipline to curb inflation & FX drift.', upfrontCostB: 0.4, monthlyUpkeepM: 10, impactLabelAr: '-0.35% تضخم شهرياً', impactLabelEn: '-0.35% inflation drift/mo' },
  { id: 'prog_ppp', category: 'finance', titleAr: '03. الشراكة مع القطاع الخاص والخصخصة', titleEn: '03. Privatization & PPP Program', descAr: 'يرفع الاستثمارات الخاصة والكفاءة الإنتاجية ويقلص عبء الموازنة.', descEn: 'Boosts private capital & productivity while easing state burden.', upfrontCostB: 0.3, monthlyUpkeepM: 0, impactLabelAr: '+0.45% نمو اقتصادي', impactLabelEn: '+0.45% GDP growth' },
  { id: 'prog_rail', category: 'infra', titleAr: '04. شبكة السكك الحديدية الوطنية', titleEn: '04. National Rail Corridor', descAr: 'يربط الموانئ بالمصانع ويخفض كلفة النقل الداخلي والإمداد.', descEn: 'Connects ports to industrial hubs, lowering freight costs.', upfrontCostB: 3.2, monthlyUpkeepM: 45, impactLabelAr: '+بنية تحتية وتجارة', impactLabelEn: '+Infra & trade efficiency' },
  { id: 'prog_solar', category: 'green', titleAr: '05. التحول للطاقة الشمسية والرياح', titleEn: '05. Solar & Wind Transition', descAr: 'يقلص اعتماد الشبكة على الوقود الأحفوري ويرفع مؤشر الطاقة.', descEn: 'Cuts fossil fuel import demand and boosts energy index.', upfrontCostB: 2.5, monthlyUpkeepM: 25, impactLabelAr: '+طاقة متجددة · -استهلاك نفط', impactLabelEn: '+Energy index · -oil use' },
  { id: 'prog_grain_res', category: 'social', titleAr: '06. الاحتياطي الاستراتيجي للغذاء والقمح', titleEn: '06. Strategic Grain Reserve', descAr: 'يحمي المواطنين من صدمات الأسعار والجفاف ويقلل الاحتجاجات.', descEn: 'Buffers grain price spikes and lowers protest risk.', upfrontCostB: 1.4, monthlyUpkeepM: 20, impactLabelAr: '-مخاطر احتجاج · +أمن غذائي', impactLabelEn: '-Protest risk · +food security' },
  { id: 'prog_ports', category: 'infra', titleAr: '07. توسعة الموانئ والخدمات البحرية', titleEn: '07. Deep-Sea Port Expansion', descAr: 'يزيد القدرة التصديرية وعوائد التجارة البحرية الإقليمية.', descEn: 'Expands maritime export capacity and port revenue.', upfrontCostB: 2.8, monthlyUpkeepM: 35, impactLabelAr: '+صادرات سنوية · +لوجستيات', impactLabelEn: '+Exports · +logistics' },
  { id: 'prog_egov', category: 'tech', titleAr: '08. الحكومة الرقمية والضرائب الذكية', titleEn: '08. Digital Gov & E-Taxation', descAr: 'يقلص التهرب الضريبي والفساد الإداري ويرفع الإيرادات.', descEn: 'Cuts tax evasion & bureaucracy, lifting fiscal revenue.', upfrontCostB: 0.9, monthlyUpkeepM: 12, impactLabelAr: '-فساد · +كفاءة ضريبية', impactLabelEn: '-Corruption · +tax collection' },
  { id: 'prog_housing', category: 'social', titleAr: '09. برنامج الإسكان الاجتماعي والمدن', titleEn: '09. Affordable Housing Program', descAr: 'يخفف أزمة السكن ويرفع الرضا الشعبي ومستوى المعيشة.', descEn: 'Eases housing shortages and lifts public satisfaction.', upfrontCostB: 2.2, monthlyUpkeepM: 30, impactLabelAr: '+إسكان · +رضا شعبي', impactLabelEn: '+Housing · +satisfaction' },
  { id: 'prog_aml', category: 'finance', titleAr: '10. الشفافية المصرفية ومكافحة غسل الأموال', titleEn: '10. Banking Transparency & AML', descAr: 'يعزز ثقة المؤسسات الدولية والاستثمار الأجنبي المباشر.', descEn: 'Improves credit perception and foreign capital inflows.', upfrontCostB: 0.5, monthlyUpkeepM: 8, impactLabelAr: '-فساد · +استثمار', impactLabelEn: '-Corruption · +investment' },
  { id: 'prog_cyber', category: 'security', titleAr: '11. الأمن السيبراني وحماية الكابلات', titleEn: '11. Cyber & Subsea Cable Defense', descAr: 'يؤمّن الشبكة المصرفية والاتصالات والبنية الحيوية.', descEn: 'Protects banking grids, comms, and critical infrastructure.', upfrontCostB: 1.1, monthlyUpkeepM: 18, impactLabelAr: '+أمن وطني · +مرونة تقنية', impactLabelEn: '+Security · +resilience' },
  { id: 'prog_tourism', category: 'infra', titleAr: '12. استراتيجية السياحة والتراث العالمي', titleEn: '12. Tourism & Heritage Campaign', descAr: 'يجذب العملة الصعبة ويوفر فرص عمل في قطاع الخدمات.', descEn: 'Draws hard currency inflows and creates service jobs.', upfrontCostB: 0.8, monthlyUpkeepM: 15, impactLabelAr: '+احتياطي نقدي · -بطالة', impactLabelEn: '+FX reserves · -unemployment' },
  { id: 'prog_vocational', category: 'social', titleAr: '13. التدريب المهني ومحو الأمية الرقمية', titleEn: '13. Vocational & Digital Training', descAr: 'يرفع إنتاجية القوى العاملة ويخفض معدلات البطالة.', descEn: 'Upskills the workforce, lifting productivity and jobs.', upfrontCostB: 1.0, monthlyUpkeepM: 22, impactLabelAr: '+تعليم وإنتاجية · -بطالة', impactLabelEn: '+Education · -unemployment' },
  { id: 'prog_dams', category: 'green', titleAr: '14. السدود وإعادة تدوير المياه', titleEn: '14. Water Dams & Recycling Grid', descAr: 'يرفع توافر المياه للزراعة والسكان ويقلل آثار الجفاف.', descEn: 'Expands freshwater reserves for farms and urban zones.', upfrontCostB: 2.1, monthlyUpkeepM: 20, impactLabelAr: '+إنتاج مياه · +زراعة', impactLabelEn: '+Water output · +agriculture' },
  { id: 'prog_bond_refi', category: 'finance', titleAr: '15. إعادة جدولة وإصلاح سوق السندات', titleEn: '15. Sovereign Bond Refinancing', descAr: 'يخفض كلفة خدمة الدين العام عند تحسن الاستقرار.', descEn: 'Lowers debt interest burden under stable governance.', upfrontCostB: 0.6, monthlyUpkeepM: 0, impactLabelAr: '-0.6% فائدة الدين', impactLabelEn: '-0.6% debt interest rate' },
  { id: 'prog_culture', category: 'security', titleAr: '16. الدبلوماسية الثقافية والمنح الدراسية', titleEn: '16. Cultural Diplomacy & Grants', descAr: 'يبني جسور ثقة ناعمة ويرفع العلاقات مع الدول الأخرى.', descEn: 'Builds soft power, gradually improving foreign relations.', upfrontCostB: 0.5, monthlyUpkeepM: 10, impactLabelAr: '+تحسن العلاقات تدريجياً', impactLabelEn: '+Gradual relations boost' },
  { id: 'prog_disaster', category: 'security', titleAr: '17. هيئة إدارة الكوارث والطوارئ', titleEn: '17. Disaster Preparedness Agency', descAr: 'يقلل الخسائر البشرية والاقتصادية للكوارث والأزمات.', descEn: 'Reduces crisis recovery cost and preserves stability.', upfrontCostB: 0.9, monthlyUpkeepM: 14, impactLabelAr: '+استقرار · +حماية مدنية', impactLabelEn: '+Stability · +protection' },
  { id: 'prog_health_uni', category: 'social', titleAr: '18. التأمين الصحي الشامل', titleEn: '18. Universal Healthcare System', descAr: 'يرفع جودة الخدمات الطبية ومتوسط العمر ورضا الأسر.', descEn: 'Raises healthcare index, workforce health, and approval.', upfrontCostB: 2.4, monthlyUpkeepM: 40, impactLabelAr: '+صحة · +رضا واستقرار', impactLabelEn: '+Healthcare · +approval' },
  { id: 'prog_startups', category: 'tech', titleAr: '19. حاضنات التقنية والشركات الناشئة', titleEn: '19. Tech Startup Incubators', descAr: 'يسرّع أبحاث الذكاء الاصطناعي والإلكترونيات ويخلق وظائف نوعية.', descEn: 'Accelerates AI/electronics R&D and innovation jobs.', upfrontCostB: 1.3, monthlyUpkeepM: 24, impactLabelAr: '+تقدم تقني أسرع', impactLabelEn: '+Faster AI/tech research' },
  { id: 'prog_circular', category: 'green', titleAr: '20. الاقتصاد الدائري وإعادة التدوير', titleEn: '20. Circular Economy & Recycling', descAr: 'يخفض استهلاك المواد الخام ويحسّن الاستدامة البيئية.', descEn: 'Lowers raw material consumption and lifts sustainability.', upfrontCostB: 1.0, monthlyUpkeepM: 15, impactLabelAr: '-استهلاك معادن · +بيئة', impactLabelEn: '-Resource waste · +green' },
];

export const ARMS_SUPPLIER_COUNTRY_MAP: Record<string, string | null> = {
  Domestic: null,
  China: 'CHN',
  Turkey: 'TUR',
  'South Korea': 'KOR',
  'United States': null,
  Russia: null,
  France: null,
  Germany: null,
};
