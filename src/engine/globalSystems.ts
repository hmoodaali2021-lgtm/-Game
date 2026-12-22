import { formatGameDate } from '../data/translations';
import type {
  AidConcessionRequest,
  AllyCrisis,
  AllyCrisisKind,
  ArabLeagueInitiative,
  ArabLeagueMessage,
  ArabLeagueState,
  ConcessionType,
  CountryData,
  DiplomaticTension,
  GameState,
  GlobalDecisionCategory,
  GlobalDecisionRecord,
  MegaInvestmentArticle,
  NuclearPactRecord,
  ResourceKey,
  TensionCategory,
} from '../types/game';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function seededRand(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

export function pushGlobalDecision(state: GameState, rec: GlobalDecisionRecord): void {
  const existing = state.globalDecisions ?? [];
  state.globalDecisions = [rec, ...existing].slice(0, 160);
}

export function pushInvestmentArticle(state: GameState, article: MegaInvestmentArticle): void {
  const existing = state.investmentArticles ?? [];
  state.investmentArticles = [article, ...existing].slice(0, 48);
}

export function getArabLeagueMembers(state: GameState): CountryData[] {
  return Object.values(state.countries)
    .filter((c) => c.organizations.includes('arab_league'))
    .sort((a, b) => b.economy.gdpB - a.economy.gdpB);
}

export function ensureArabLeagueState(state: GameState): ArabLeagueState {
  if (state.arabLeague) return state.arabLeague;
  const members = getArabLeagueMembers(state);
  const dateLabel = formatGameDate(state.year, state.month, state.language);
  const initialMessages: ArabLeagueMessage[] = [
    {
      id: 'al_init_proto',
      turn: state.turn,
      timestamp: dateLabel,
      senderType: 'protocol',
      speakerNameAr: 'الأمانة العامة لجامعة الدول العربية',
      speakerNameEn: 'Arab League Secretariat',
      speakerTitleAr: 'القاهرة — المقر الدائم',
      speakerTitleEn: 'Cairo — Permanent HQ',
      text: state.language === 'ar'
        ? `انعقدت القمة العربية الدورية بمشاركة ${members.length} دولة عربية. القاعة مفتوحة لتبادل الرؤى، طرح المبادرات، التصويت، وحشد الدعم المالي والعسكري والسياسي المشترك.`
        : `Regular Arab League Summit opened with ${members.length} member states. The floor is open for leader dialogue, joint initiatives, voting, and coordinated aid.`,
    },
  ];
  const sampleLeader = members.find((m) => m.id !== state.playerCountryId);
  if (sampleLeader) {
    const rep = sampleLeader.representatives[0];
    initialMessages.push({
      id: 'al_init_leader',
      turn: state.turn,
      timestamp: dateLabel,
      senderType: 'leader',
      countryId: sampleLeader.id,
      speakerNameAr: rep?.nameAr ?? sampleLeader.nameAr,
      speakerNameEn: rep?.nameEn ?? sampleLeader.nameEn,
      speakerTitleAr: `${rep?.titleAr ?? 'رئيس الدولة'} · ${sampleLeader.nameAr}`,
      speakerTitleEn: `${rep?.titleEn ?? 'Head of State'} · ${sampleLeader.nameEn}`,
      text: state.language === 'ar'
        ? `نرحب بالأشقاء العرب في هذه الجلسة. نرى أن أولويات المرحلة هي التكامل الصناعي، تأمين الطاقة والممرات البحرية، وتوحيد موقفنا في الأمم المتحدة.`
        : `We welcome our Arab brothers to this session. Our priorities are industrial integration, securing energy corridors, and coordinating our UN position.`,
      tone: 'warm',
      aiSource: 'local',
    });
  }
  const initialized: ArabLeagueState = {
    sessionNumber: Math.max(33, 32 + Math.floor(state.turn / 6)),
    agendaTopicAr: 'التكامل الاقتصادي والأمن القومي العربي المشترك',
    agendaTopicEn: 'Arab Economic Integration & Joint Security',
    messages: initialMessages,
    initiatives: [],
    totalAidDisbursedB: 0,
    totalAmmoShared: 0,
    politicalBackingCount: 0,
  };
  return initialized;
}

export function getEffectiveInvestmentArticles(state: GameState): MegaInvestmentArticle[] {
  const live = state.investmentArticles ?? [];
  const seeded: MegaInvestmentArticle[] = [];
  const candidates: Array<{
    investorId: string;
    hostId: string;
    amountB: number;
    profitPct: number;
    headlineAr: string;
    headlineEn: string;
    summaryAr: string;
    summaryEn: string;
    sector: 'industry' | 'ports' | 'energy' | 'rail' | 'tech' | 'agro';
    labelAr: string;
    labelEn: string;
    factories: number;
    jobsK: number;
    infra: number;
    energy: number;
    gdpBoost: number;
  }> = [
    {
      investorId: 'SAU',
      hostId: 'EGY',
      amountB: 35,
      profitPct: 11.5,
      headlineAr: 'تحالف استثماري إقليمي يضخ 35 مليار دولار في الموانئ والصناعات الثقيلة بمصر',
      headlineEn: 'Regional Consortium Commits $35B to Egyptian Ports & Heavy Industry',
      summaryAr: 'تشمل الحزمة توسعة محطات الحاويات على قناة السويس، إنشاء مناطق صناعية للبتروكيماويات والطاقة، وتوفير أكثر من 85 ألف وظيفة مباشرة.',
      summaryEn: 'The package expands Suez Canal container terminals, industrial zones, and energy links, creating over 85,000 direct jobs.',
      sector: 'ports',
      labelAr: 'الموانئ واللوجستيات البحرية',
      labelEn: 'Ports & Maritime Logistics',
      factories: 2,
      jobsK: 85,
      infra: 3.4,
      energy: 1.8,
      gdpBoost: 0.4,
    },
    {
      investorId: 'CHN',
      hostId: 'PAK',
      amountB: 62,
      profitPct: 9.8,
      headlineAr: 'تحديث الممر الاقتصادي الصيني الباكستاني باستثمارات تتجاوز 62 مليار دولار',
      headlineEn: '$62B Expansion Under China-Pakistan Economic & Port Corridor',
      summaryAr: 'رفع طاقة الموانئ والسكك الحديدية ومحطات توليد الكهرباء الصناعية مع عائدات تشغيلية طويلة الأجل.',
      summaryEn: 'Upgrades port terminals, rail freight capacity, and baseload power stations with long-term operating returns.',
      sector: 'rail',
      labelAr: 'السكك الحديدية والموانئ',
      labelEn: 'Railways & Ports',
      factories: 3,
      jobsK: 120,
      infra: 4.5,
      energy: 3.2,
      gdpBoost: 0.6,
    },
    {
      investorId: 'ARE',
      hostId: 'IND',
      amountB: 28,
      profitPct: 12.2,
      headlineAr: 'شراكة طاقة وتقنية إماراتية هندية بقيمة 28 مليار دولار',
      headlineEn: 'UAE-India $28B Clean Energy & Tech Corridor',
      summaryAr: 'بناء مجمعات طاقة شمسية وتخزين وهيدروجين أخضر مع مراكز بيانات وخطوط تصدير.',
      summaryEn: 'Builds solar-storage hubs, green hydrogen facilities, and hyperscale data corridors.',
      sector: 'energy',
      labelAr: 'الطاقة النظيفة والكهرباء',
      labelEn: 'Clean Energy & Power',
      factories: 2,
      jobsK: 64,
      infra: 2.1,
      energy: 4.8,
      gdpBoost: 0.3,
    },
  ];
  for (let i = 0; i < candidates.length; i++) {
    const s = candidates[i];
    if (!state.countries[s.investorId] || !state.countries[s.hostId]) continue;
    if (live.some((a) => a.investorId === s.investorId && a.hostId === s.hostId && a.source === 'chat')) continue;
    seeded.push({
      id: `inv_base_${i}`,
      turn: 1,
      dateLabel: formatGameDate(2025, 1, state.language),
      investorId: s.investorId,
      hostId: s.hostId,
      amountB: s.amountB,
      annualProfitPct: s.profitPct,
      annualReturnB: Number((s.amountB * (s.profitPct / 100)).toFixed(2)),
      headlineAr: s.headlineAr,
      headlineEn: s.headlineEn,
      summaryAr: s.summaryAr,
      summaryEn: s.summaryEn,
      sectors: [{ sector: s.sector, amountB: s.amountB, labelAr: s.labelAr, labelEn: s.labelEn }],
      factoriesBuilt: s.factories,
      jobsCreatedK: s.jobsK,
      infraGain: s.infra,
      energyGain: s.energy,
      gdpBoostPct: s.gdpBoost,
      featured: i === 0,
      source: 'baseline',
    });
  }
  return [...live, ...seeded];
}

export function getEffectiveGlobalDecisions(state: GameState): GlobalDecisionRecord[] {
  const live = state.globalDecisions ?? [];
  const seenCountries = new Set(live.map((d) => d.countryId));
  const baseline: GlobalDecisionRecord[] = [];
  const dateLabel = formatGameDate(state.year, state.month, state.language);

  for (const c of Object.values(state.countries)) {
    if (seenCountries.has(c.id)) continue;
    const p = c.aiPolicyPriority;
    const meta: Record<CountryData['aiPolicyPriority'], { cat: GlobalDecisionCategory; ar: string; en: string; impAr: string; impEn: string }> = {
      growth: {
        cat: 'economic',
        ar: `اعتماد خطة التحفيز الاقتصادي في ${c.nameAr}`,
        en: `${c.nameEn} Adopts Fiscal Growth Package`,
        impAr: `توجيه مخصصات لرفع النمو (${c.economy.gdpGrowthPct}%) وتوسيع التوظيف.`,
        impEn: `Targets GDP growth (${c.economy.gdpGrowthPct}%) and job creation.`,
      },
      defense: {
        cat: 'military',
        ar: `رفع جاهزية الدفاع والتسليح في ${c.nameAr}`,
        en: `${c.nameEn} Raises Defense Readiness Directive`,
        impAr: `جاهزية الجيش ${Math.round(c.military.readiness)}% · ${c.military.activePersonnelK} ألف جندي نشط.`,
        impEn: `Readiness ${Math.round(c.military.readiness)}% · ${c.military.activePersonnelK}K active troops.`,
      },
      stability: {
        cat: 'domestic',
        ar: `حزمة قرارات لتعزيز الاستقرار الداخلي في ${c.nameAr}`,
        en: `${c.nameEn} Enacts Domestic Stability Measures`,
        impAr: `الاستقرار ${Math.round(c.government.stability)}% · ضبط التضخم (${c.economy.inflationPct}%).`,
        impEn: `Stability ${Math.round(c.government.stability)}% · Inflation ${c.economy.inflationPct}%.`,
      },
      trade: {
        cat: 'investment',
        ar: `توسيع الممرات التجارية والموانئ في ${c.nameAr}`,
        en: `${c.nameEn} Expands Trade & Port Corridors`,
        impAr: `صادرات $${c.economy.exportsB.toFixed(1)}B · بنية تحتية ${Math.round(c.economy.infrastructureIndex)}%.`,
        impEn: `Exports $${c.economy.exportsB.toFixed(1)}B · Infrastructure ${Math.round(c.economy.infrastructureIndex)}%.`,
      },
      energy: {
        cat: 'economic',
        ar: `سياسة تأمين الطاقة والاحتياطيات في ${c.nameAr}`,
        en: `${c.nameEn} Launches Energy Security Plan`,
        impAr: `مؤشر الطاقة ${Math.round(c.economy.energyIndex)}% · تعزيز الإنتاج والتصدير.`,
        impEn: `Energy index ${Math.round(c.economy.energyIndex)}% · Boosting supply.`,
      },
      tech: {
        cat: 'investment',
        ar: `مبادرة التحول التقني والابتكار في ${c.nameAr}`,
        en: `${c.nameEn} Funds National Tech Initiative`,
        impAr: `رفع تمويل الذكاء الاصطناعي والصناعات الدقيقة.`,
        impEn: `Expands AI and advanced electronics funding.`,
      },
    };
    const m = meta[p];
    baseline.push({
      id: `dec_base_${c.id}`,
      turn: 1,
      dateLabel,
      countryId: c.id,
      category: m.cat,
      titleAr: m.ar,
      titleEn: m.en,
      summaryAr: `قرار وطني جارٍ يحدد أولويات ${c.nameAr} للعام المالي الحالي بناءً على تقييم القيادة.`,
      summaryEn: `Active national directive setting ${c.nameEn}'s current strategic priorities.`,
      impactAr: m.impAr,
      impactEn: m.impEn,
      isPlayerAction: c.id === state.playerCountryId,
    });
  }

  return [...live, ...baseline];
}

export function simulateGlobalDecisionsMonth(state: GameState): void {
  const ids = Object.keys(state.countries).filter((id) => id !== state.playerCountryId);
  if (ids.length === 0) return;
  const dateLabel = formatGameDate(state.year, state.month, state.language);
  // Rotate across all 57 countries deterministically every month (9 decisions per month => full world rotation in ~6 months)
  const batchSize = 9;
  const startIdx = ((state.turn - 1) * batchSize) % ids.length;

  for (let i = 0; i < batchSize; i++) {
    const cid = ids[(startIdx + i) % ids.length];
    const c = state.countries[cid];
    if (!c) continue;
    const roll = seededRand(state.turn * 97 + i * 31 + cid.charCodeAt(0));

    let cat: GlobalDecisionCategory = 'domestic';
    let titleAr = '';
    let titleEn = '';
    let summaryAr = '';
    let summaryEn = '';
    let impactAr = '';
    let impactEn = '';
    let valueB: number | undefined;

    if (c.economy.treasuryB < 5 || c.economy.debtB > c.economy.gdpB * 0.85) {
      cat = 'economic';
      const savingsB = Number((Math.max(0.4, c.economy.gdpB * 0.008)).toFixed(2));
      valueB = savingsB;
      c.economy.treasuryB = Number((c.economy.treasuryB + savingsB * 0.5).toFixed(2));
      titleAr = `إعادة هيكلة مالية وإصلاح إنفاق في ${c.nameAr}`;
      titleEn = `${c.nameEn} Enacts Fiscal Restructuring`;
      summaryAr = `قررت حكومة ${c.nameAr} ترشيد النفقات وإعادة جدولة جزء من الدين لدعم السيولة العامة.`;
      summaryEn = `${c.nameEn} moved to trim outlays and refinance public debt to defend liquidity.`;
      impactAr = `تعزيز السيولة بنحو +$${(savingsB * 0.5).toFixed(1)}B وتحسين كفاءة الموازنة.`;
      impactEn = `Liquidity lift +$${(savingsB * 0.5).toFixed(1)}B; fiscal stabilization.`;
    } else if (roll < 0.25) {
      cat = 'investment';
      const invB = Number(clamp(c.economy.gdpB * 0.015, 0.8, 28).toFixed(1));
      valueB = invB;
      c.economy.infrastructureIndex = Number(clamp(c.economy.infrastructureIndex + 0.6, 20, 99).toFixed(1));
      c.economy.exportsB = Number((c.economy.exportsB + invB * 0.08).toFixed(1));
      titleAr = `${c.nameAr} تقر استثماراً داخلياً بقيمة $${invB}B في البنية والمصانع`;
      titleEn = `${c.nameEn} Approves $${invB}B Domestic Infrastructure Plan`;
      summaryAr = `أطلقت القيادة الوطنية مشاريع طرق وموانئ ومجمعات إنتاجية لدعم التصدير والتوظيف.`;
      summaryEn = `Leadership authorized roads, ports, and industrial parks to boost exports and jobs.`;
      impactAr = `بنية تحتية +0.6 · صادرات +$${(invB * 0.08).toFixed(1)}B.`;
      impactEn = `Infrastructure +0.6 · Exports +$${(invB * 0.08).toFixed(1)}B.`;
    } else if (roll < 0.48) {
      cat = 'military';
      c.military.readiness = Number(clamp(c.military.readiness + 0.8, 20, 99).toFixed(1));
      c.military.ammoStock = Math.min(c.military.ammoCapacity ?? 900000, (c.military.ammoStock ?? 120000) + 12000);
      titleAr = `${c.nameAr} ترفع جاهزية الجيش وتحدّث مخزون الذخائر`;
      titleEn = `${c.nameEn} Boosts Force Readiness & Munitions Stock`;
      summaryAr = `أصدرت وزارة الدفاع توجيهاً لتجديد التدريب الميداني وتخزين الذخيرة الاستراتيجية.`;
      summaryEn = `Defense Ministry ordered live readiness drills and expanded strategic ammo reserves.`;
      impactAr = `جاهزية الجيش +0.8% · +12,000 وحدة ذخيرة.`;
      impactEn = `Readiness +0.8% · +12,000 ammo units.`;
    } else if (roll < 0.72) {
      cat = c.organizations.includes('arab_league') ? 'arab_league' : 'diplomatic';
      const partnerId = Object.keys(state.countries).find((oid) => oid !== cid && (state.relations[cid]?.[oid] ?? 0) > 10);
      const partner = partnerId ? state.countries[partnerId] : undefined;
      if (partner) {
        state.relations[cid][partner.id] = clamp((state.relations[cid][partner.id] ?? 0) + 2, -100, 100);
        state.relations[partner.id][cid] = state.relations[cid][partner.id];
      }
      titleAr = partner
        ? `${c.nameAr} توقّع مذكرة تنسيق مع ${partner.nameAr}`
        : `${c.nameAr} تطلق مبادرة دبلوماسية إقليمية`;
      titleEn = partner
        ? `${c.nameEn} Signs Bilateral Cooperation Memo with ${partner.nameEn}`
        : `${c.nameEn} Launches Regional Diplomatic Outreach`;
      summaryAr = `تركز المذكرة على التبادل التجاري، أمن الطاقة، وتسهيل الاستثمارات البينية.`;
      summaryEn = `The memo targets trade access, energy stability, and bilateral investment flows.`;
      impactAr = partner ? `علاقات +2 مع ${partner.nameAr}.` : `تحسين الحضور الدبلوماسي الإقليمي.`;
      impactEn = partner ? `+2 relations with ${partner.nameEn}.` : `Improved regional diplomatic standing.`;
      if (partner) {
        pushGlobalDecision(state, {
          id: `dec_ai_${state.turn}_${cid}`,
          turn: state.turn,
          dateLabel,
          countryId: cid,
          targetCountryId: partner.id,
          category: cat,
          titleAr,
          titleEn,
          summaryAr,
          summaryEn,
          impactAr,
          impactEn,
        });
        continue;
      }
    } else {
      cat = 'domestic';
      c.government.stability = Number(clamp(c.government.stability + 0.5, 15, 99).toFixed(1));
      c.population.satisfaction = Number(clamp(c.population.satisfaction + 0.5, 10, 99).toFixed(1));
      titleAr = `${c.nameAr} تطلق حزمة دعم معيشي وخدمات عامة`;
      titleEn = `${c.nameEn} Expands Public Services & Social Support`;
      summaryAr = `إجراءات حكومية لتحسين الصحة والتعليم وتخفيف أعباء التضخم على المواطنين.`;
      summaryEn = `Cabinet measures to lift healthcare, education, and household purchasing power.`;
      impactAr = `استقرار +0.5% · رضا شعبي +0.5%.`;
      impactEn = `Stability +0.5% · Public satisfaction +0.5%.`;
    }

    pushGlobalDecision(state, {
      id: `dec_ai_${state.turn}_${cid}`,
      turn: state.turn,
      dateLabel,
      countryId: cid,
      category: cat,
      titleAr,
      titleEn,
      summaryAr,
      summaryEn,
      impactAr,
      impactEn,
      valueB,
    });
  }
}

const CONCESSION_TEMPLATES: Record<
  ConcessionType,
  { titleAr: string; titleEn: string; detailAr: string; detailEn: string }
> = {
  military_base: {
    titleAr: 'حق استضافة قاعدة عسكرية استراتيجية',
    titleEn: 'Strategic Military Base Hosting Rights',
    detailAr: 'منح دولتك أرضاً وتشغيلاً لقاعدة مشتركة بإيجار رمزي لمدة 5 سنوات وتسهيلات إمداد جوي وبحري.',
    detailEn: 'Grants your forces a forward joint base with heavily discounted rent and logistics access for 5 years.',
  },
  resource_discount: {
    titleAr: 'خصم استراتيجي على النفط والغاز والموارد',
    titleEn: 'Discounted Oil, Gas & Resource Supply',
    detailAr: 'توريد موارد طبيعية وخامات بسعر تفضيلي يضيف عائداً تجارياً مباشراً ويعزز أمن الطاقة.',
    detailEn: 'Locks in preferential raw resource shipments that lift exports and domestic energy security.',
  },
  un_vote_backing: {
    titleAr: 'تأييد دبلوماسي وتصويت مضمون بالأمم المتحدة',
    titleEn: 'Guaranteed UN Vote & Diplomatic Backing',
    detailAr: 'التزام الدولة بدعم مواقفك في الأمم المتحدة والمنظمات الإقليمية وتخفيف الضغوط الدولية.',
    detailEn: 'Commits diplomatic support for your UN resolutions and boosts international standing.',
  },
  port_concession: {
    titleAr: 'امتياز تشغيل ميناء استراتيجي وممر تصدير',
    titleEn: 'Strategic Port & Trade Corridor Concession',
    detailAr: 'حصة تشغيلية في الموانئ الرئيسية لرفع صادراتك وعوائد النقل البحري على مدى عدة سنوات.',
    detailEn: 'Operating concession over major maritime terminals expanding your trade revenue and reach.',
  },
  mutual_defense: {
    titleAr: 'ميثاق دفاع مشترك وتعاون استخباراتي',
    titleEn: 'Mutual Defense & Intel Sharing Pact',
    detailAr: 'توقيع معاهدة دفاع مشترك رسمية وفتح المجال الجوي وتنسيق أمني مباشر.',
    detailEn: 'Ratifies a formal mutual defense treaty with airspace access and security coordination.',
  },
  trade_access: {
    titleAr: 'إعفاءات جمركية وفتح السوق المحلية بالكامل',
    titleEn: 'Tariff-Free Market & Trade Access',
    detailAr: 'إلغاء الرسوم الجمركية أمام منتجاتك وشركاتك لزيادة الصادرات وتنمية القطاع الصناعي.',
    detailEn: 'Waives customs tariffs for your exports and grants priority bidding rights to your firms.',
  },
  tech_share: {
    titleAr: 'مشاركة بيانات البحث العلمي والكفاءات الهندسية',
    titleEn: 'Joint R&D & Engineering Exchange',
    detailAr: 'تعاون علمي مباشر يسرّع تقدم مجالات التصنيع والذكاء الاصطناعي والطاقة.',
    detailEn: 'Direct scientific collaboration accelerating manufacturing, energy, and AI progress.',
  },
};

export function buildAidRequest(
  state: GameState,
  requester: CountryData,
  seed: number
): AidConcessionRequest | null {
  const player = state.countries[state.playerCountryId];
  if (!player || requester.id === player.id) return null;
  const rel = state.relations[player.id]?.[requester.id] ?? 0;
  if (rel < -25) return null;
  const atWar = state.conflicts.some(
    (c) => c.status === 'active_war' && ((c.attackerId === player.id && c.defenderId === requester.id) || (c.attackerId === requester.id && c.defenderId === player.id))
  );
  if (atWar) return null;

  const r1 = seededRand(seed);
  const purpose: AidConcessionRequest['purpose'] =
    requester.military.readiness < 60 || r1 < 0.34
      ? 'military'
      : requester.economy.treasuryB < 10 || r1 < 0.68
      ? 'economy'
      : 'project';

  const baseAmt = Math.max(0.8, Math.min(24, requester.economy.gdpB * 0.035));
  const scaledCap = Math.max(1.2, Math.min(45, player.economy.treasuryB * 0.25));
  const amountB = Number(clamp(Math.min(baseAmt, scaledCap), 0.8, 45).toFixed(1));

  const concessionPool: ConcessionType[] =
    purpose === 'military'
      ? ['military_base', 'mutual_defense', 'un_vote_backing']
      : purpose === 'economy'
      ? ['resource_discount', 'trade_access', 'un_vote_backing']
      : ['port_concession', 'resource_discount', 'tech_share'];
  const concessionType = concessionPool[Math.floor(seededRand(seed + 7) * concessionPool.length)];
  const tpl = CONCESSION_TEMPLATES[concessionType];

  const reasonAr =
    purpose === 'military'
      ? `تواجه ${requester.nameAr} احتياجات تسليح وذخيرة عاجلة لرفع الجاهزية (${Math.round(requester.military.readiness)}%) وتطلب تمويلاً بقيمة $${amountB}B.`
      : purpose === 'economy'
      ? `تسعى ${requester.nameAr} لسد فجوة السيولة ودعم الخزينة ($${requester.economy.treasuryB.toFixed(1)}B) وضبط التضخم (${requester.economy.inflationPct}%).`
      : `تطلق ${requester.nameAr} مشروع بنية تحتية وطاقة استراتيجياً وتبحث عن شريك مالي قوي بقيمة $${amountB}B.`;
  const reasonEn =
    purpose === 'military'
      ? `${requester.nameEn} faces urgent defense and ammunition needs (readiness ${Math.round(requester.military.readiness)}%) and requests $${amountB}B.`
      : purpose === 'economy'
      ? `${requester.nameEn} seeks $${amountB}B to shore up fiscal reserves ($${requester.economy.treasuryB.toFixed(1)}B) and stabilize inflation (${requester.economy.inflationPct}%).`
      : `${requester.nameEn} is launching a strategic infrastructure & energy program seeking $${amountB}B in backing.`;

  const urgency: AidConcessionRequest['urgency'] =
    requester.economy.treasuryB < 4 || requester.government.stability < 48
      ? 'critical'
      : requester.economy.treasuryB < 12 || requester.military.readiness < 58
      ? 'high'
      : 'normal';

  return {
    id: `aidreq_${state.turn}_${requester.id}_${Math.floor(r1 * 9999)}`,
    turn: state.turn,
    dateLabel: formatGameDate(state.year, state.month, state.language),
    requesterId: requester.id,
    recipientTargetId: player.id,
    purpose,
    amountB,
    durationMonths: concessionType === 'military_base' ? 60 : 36,
    concessionType,
    concessionTitleAr: tpl.titleAr,
    concessionTitleEn: tpl.titleEn,
    concessionDetailAr: tpl.detailAr,
    concessionDetailEn: tpl.detailEn,
    reasonAr,
    reasonEn,
    status: 'pending',
    urgency,
  };
}

export function ensureInitialAidRequests(state: GameState): AidConcessionRequest[] {
  const existing = state.aidRequests ?? [];
  if (existing.length > 0) return existing;
  const player = state.countries[state.playerCountryId];
  if (!player) return [];
  const poorer = Object.values(state.countries)
    .filter((c) => c.id !== player.id && c.economy.gdpB < Math.max(player.economy.gdpB * 1.15, 220))
    .sort((a, b) => a.economy.treasuryB - b.economy.treasuryB);
  const picks = [
    poorer.find((c) => c.organizations.includes('arab_league')) ?? poorer[0],
    poorer.find((c) => c.continent === 'Africa' && c.id !== poorer[0]?.id) ?? poorer[1],
    poorer.find((c) => c.continent === 'Asia' && !c.organizations.includes('arab_league')) ?? poorer[2],
  ].filter(Boolean) as CountryData[];

  const unique: CountryData[] = [];
  for (const p of picks) {
    if (!unique.some((u) => u.id === p.id)) unique.push(p);
  }
  const built: AidConcessionRequest[] = [];
  for (let i = 0; i < unique.length; i++) {
    const req = buildAidRequest(state, unique[i], state.turn * 17 + i * 23 + 5);
    if (req) built.push(req);
  }
  return built;
}

export function spawnMonthlyAidRequests(state: GameState): void {
  const current = ensureInitialAidRequests(state);
  state.aidRequests = current;
  const pendingCount = current.filter((r) => r.status === 'pending').length;
  if (pendingCount >= 6) return;

  const player = state.countries[state.playerCountryId];
  if (!player || player.economy.treasuryB < 3) return;
  const pendingIds = new Set(current.filter((r) => r.status === 'pending').map((r) => r.requesterId));
  const candidates = Object.values(state.countries)
    .filter((c) => c.id !== player.id && !pendingIds.has(c.id) && (c.economy.treasuryB < player.economy.treasuryB * 0.9 || c.economy.gdpB < player.economy.gdpB))
    .sort((a, b) => a.economy.treasuryB - b.economy.treasuryB);
  if (candidates.length === 0) return;
  const idx = Math.floor(seededRand(state.turn * 53 + 11) * Math.min(18, candidates.length));
  const req = buildAidRequest(state, candidates[idx], state.turn * 41 + idx * 13);
  if (!req) return;
  state.aidRequests = [req, ...state.aidRequests].slice(0, 24);
  state.unreadDiplomacy += 1;
  state.events.unshift({
    id: `ev_aidreq_${req.id}`,
    turn: state.turn,
    dateLabel: req.dateLabel,
    category: 'diplomatic',
    severity: req.urgency === 'critical' ? 'warning' : 'info',
    titleAr: `طلب تمويل مقابل تنازل: ${candidates[idx].nameAr} ($${req.amountB}B)`,
    titleEn: `Aid-for-Concession Request: ${candidates[idx].nameEn} ($${req.amountB}B)`,
    bodyAr: `${req.reasonAr} المقابل المعروض: ${req.concessionTitleAr}.`,
    bodyEn: `${req.reasonEn} Offered in return: ${req.concessionTitleEn}.`,
    countryId: req.requesterId,
    resolved: false,
  });
}

export function respondToAidRequest(
  state: GameState,
  requestId: string,
  action: 'accept' | 'negotiate' | 'reject',
  counterAmountB?: number
): { state: GameState; ok: boolean; msgAr: string; msgEn: string } {
  const next: GameState = structuredClone(state);
  next.aidRequests = ensureInitialAidRequests(next);
  const req = next.aidRequests.find((r) => r.id === requestId);
  if (!req || req.status !== 'pending') {
    return {
      state,
      ok: false,
      msgAr: 'الطلب غير موجود أو تم حسمه مسبقاً.',
      msgEn: 'Request not found or already resolved.',
    };
  }
  const player = next.countries[next.playerCountryId];
  const requester = next.countries[req.requesterId];
  if (!player || !requester) {
    return { state, ok: false, msgAr: 'الدولة غير متاحة.', msgEn: 'Country unavailable.' };
  }
  const dateLabel = formatGameDate(next.year, next.month, next.language);

  if (action === 'reject') {
    req.status = 'rejected';
    next.relations[player.id][requester.id] = clamp((next.relations[player.id][requester.id] ?? 0) - 3, -100, 100);
    next.relations[requester.id][player.id] = next.relations[player.id][requester.id];
    pushGlobalDecision(next, {
      id: `dec_aidrej_${next.turn}_${requester.id}`,
      turn: next.turn,
      dateLabel,
      countryId: player.id,
      targetCountryId: requester.id,
      category: 'diplomatic',
      titleAr: `رفض طلب التمويل المقدم من ${requester.nameAr}`,
      titleEn: `Declined Funding Request from ${requester.nameEn}`,
      summaryAr: `اعتذرت ${player.nameAr} عن تمويل $${req.amountB}B مقابل ${req.concessionTitleAr}.`,
      summaryEn: `${player.nameEn} declined $${req.amountB}B request for ${req.concessionTitleEn}.`,
      impactAr: `العلاقات مع ${requester.nameAr} -3.`,
      impactEn: `Relations with ${requester.nameEn} -3.`,
      isPlayerAction: true,
    });
    return {
      state: next,
      ok: true,
      msgAr: `تم رفض طلب ${requester.nameAr} رسمياً.`,
      msgEn: `Declined ${requester.nameEn}'s funding request.`,
    };
  }

  const finalCostB = action === 'negotiate'
    ? Number(Math.max(0.4, counterAmountB ?? req.amountB * 0.72).toFixed(2))
    : req.amountB;

  if (player.economy.treasuryB < finalCostB) {
    return {
      state,
      ok: false,
      msgAr: `السيولة غير كافية لدفع $${finalCostB.toFixed(2)}B (المتاح: $${player.economy.treasuryB.toFixed(2)}B).`,
      msgEn: `Insufficient treasury for $${finalCostB.toFixed(2)}B (Available: $${player.economy.treasuryB.toFixed(2)}B).`,
    };
  }

  // Execute financial transfer
  player.economy.treasuryB = Number((player.economy.treasuryB - finalCostB).toFixed(2));
  requester.economy.treasuryB = Number((requester.economy.treasuryB + finalCostB).toFixed(2));
  if (req.purpose === 'military') {
    requester.military.readiness = Number(clamp(requester.military.readiness + 6, 20, 99).toFixed(1));
    requester.military.ammoStock = Math.min(requester.military.ammoCapacity ?? 900000, (requester.military.ammoStock ?? 100000) + Math.round(finalCostB * 18000));
  } else if (req.purpose === 'economy') {
    requester.government.stability = Number(clamp(requester.government.stability + 5, 15, 99).toFixed(1));
    requester.economy.inflationPct = Number(clamp(requester.economy.inflationPct - 0.8, 1, 80).toFixed(1));
  } else {
    requester.economy.infrastructureIndex = Number(clamp(requester.economy.infrastructureIndex + 4.5, 20, 99).toFixed(1));
    requester.economy.energyIndex = Number(clamp(requester.economy.energyIndex + 3, 20, 99).toFixed(1));
  }

  // Execute real concession on the ground!
  let benefitSummaryAr = '';
  let benefitSummaryEn = '';
  if (req.concessionType === 'military_base') {
    player.military.bases = player.military.bases ?? [];
    player.military.bases.push({
      id: `base_conc_${next.turn}_${requester.id}`,
      nameAr: `قاعدة الامتياز المشتركة (${requester.capitalAr})`,
      nameEn: `Concession Joint Base (${requester.capitalEn})`,
      hostCountryId: requester.id,
      type: 'joint',
      troopsK: 4.5,
      coords: [requester.capitalCoords[0] + 0.3, requester.capitalCoords[1] - 0.2],
      monthlyCostM: 18,
      readiness: 88,
      isOverseas: true,
      tier: 2,
      annualRentB: 0.05,
      supplyLinesPct: 92,
      reachKm: 1800,
      hostApprovalPct: 95,
      infraNoteAr: `ممنوحة مقابل تمويل $${finalCostB.toFixed(1)}B لمدة ${req.durationMonths} شهراً.`,
      infraNoteEn: `Granted in return for $${finalCostB.toFixed(1)}B financing (${req.durationMonths}m).`,
    });
    benefitSummaryAr = `تم بناء قاعدة عسكرية خارجية جديدة في ${requester.nameAr} بإيجار رمزي.`;
    benefitSummaryEn = `Established a new overseas joint base in ${requester.nameEn} at nominal rent.`;
  } else if (req.concessionType === 'resource_discount') {
    player.economy.energyIndex = Number(clamp(player.economy.energyIndex + 4, 20, 99).toFixed(1));
    player.economy.importsB = Number(Math.max(5, player.economy.importsB * 0.96).toFixed(1));
    benefitSummaryAr = `تأمين موارد وطاقة مخفضة (+4 مؤشر الطاقة وخفض كلفة الواردات).`;
    benefitSummaryEn = `Locked discounted resource supply (+4 energy index, lower import costs).`;
  } else if (req.concessionType === 'port_concession') {
    player.economy.exportsB = Number((player.economy.exportsB + Math.min(28, finalCostB * 1.4)).toFixed(1));
    player.economy.infrastructureIndex = Number(clamp(player.economy.infrastructureIndex + 2.5, 20, 99).toFixed(1));
    benefitSummaryAr = `امتياز ميناء رفع الصادرات +$${Math.min(28, finalCostB * 1.4).toFixed(1)}B.`;
    benefitSummaryEn = `Port concession lifted exports by +$${Math.min(28, finalCostB * 1.4).toFixed(1)}B.`;
  } else if (req.concessionType === 'trade_access') {
    player.economy.exportsB = Number((player.economy.exportsB + Math.min(22, finalCostB * 1.2)).toFixed(1));
    player.economy.gdpGrowthPct = Number(clamp(player.economy.gdpGrowthPct + 0.25, -5, 10).toFixed(2));
    benefitSummaryAr = `إعفاء جمركي وفتح سوق ${requester.nameAr} رفع الصادرات ونمو الناتج.`;
    benefitSummaryEn = `Tariff-free market access lifted exports and GDP growth.`;
  } else if (req.concessionType === 'mutual_defense') {
    next.treaties.unshift({
      id: `trt_conc_def_${next.turn}_${requester.id}`,
      type: 'mutual_defense',
      titleAr: `دفاع مشترك (مقابل تمويل): ${player.nameAr} — ${requester.nameAr}`,
      titleEn: `Mutual Defense (Aid Deal): ${player.nameEn} – ${requester.nameEn}`,
      parties: [player.id, requester.id],
      proposedBy: player.id,
      status: 'active',
      termsAr: `اتفاق دفاع مشترك وتنسيق استخباراتي مقابل تمويل $${finalCostB.toFixed(1)}B.`,
      termsEn: `Mutual defense and intel pact backed by $${finalCostB.toFixed(1)}B financing.`,
      financialObligationB: 0,
      durationMonths: req.durationMonths,
      remainingMonths: req.durationMonths,
      effectiveTurn: next.turn,
      createdTurn: next.turn,
      progressPct: 100,
      phaseAr: 'مفعّل بالكامل',
      phaseEn: 'Fully Active',
      approvals: { [player.id]: true, [requester.id]: true },
      enforcementAr: 'التزام عسكري فوري متبادل.',
      enforcementEn: 'Binding mutual military commitment.',
      conditionsAr: 'استمرار العلاقات الدبلوماسية الإيجابية.',
      conditionsEn: 'Continued positive bilateral relations.',
    });
    benefitSummaryAr = `تفعيل معاهدة دفاع مشترك رسمية مع ${requester.nameAr}.`;
    benefitSummaryEn = `Activated formal mutual defense treaty with ${requester.nameEn}.`;
  } else if (req.concessionType === 'tech_share') {
    player.research.manufacturing.progress = Math.min(99, player.research.manufacturing.progress + 20);
    player.research.ai.progress = Math.min(99, player.research.ai.progress + 18);
    benefitSummaryAr = `تقدم البحث العلمي في التصنيع والذكاء الاصطناعي (+20%).`;
    benefitSummaryEn = `Accelerated manufacturing and AI research (+20%).`;
  } else {
    // un_vote_backing
    for (const cid of Object.keys(next.countries)) {
      if (cid !== player.id && next.relations[player.id][cid] !== undefined) {
        if (cid === requester.id) next.relations[player.id][cid] = clamp(next.relations[player.id][cid] + 20, -100, 100);
        else if (seededRand(next.turn + cid.charCodeAt(0)) < 0.25) next.relations[player.id][cid] = clamp(next.relations[player.id][cid] + 2, -100, 100);
      }
    }
    benefitSummaryAr = `تأمين صوت ${requester.nameAr} بالأمم المتحدة وتعزيز العلاقات الإقليمية.`;
    benefitSummaryEn = `Secured ${requester.nameEn}'s UN vote and boosted regional standing.`;
  }

  req.status = action === 'negotiate' ? 'negotiated' : 'accepted';
  req.counterAmountB = action === 'negotiate' ? finalCostB : undefined;
  const inflGain = recordFinancialInfluence(next, player.id, requester.id, finalCostB);
  const relGain = action === 'negotiate' ? 11 : 16;
  next.relations[player.id][requester.id] = clamp((next.relations[player.id][requester.id] ?? 0) + relGain, -100, 100);
  next.relations[requester.id][player.id] = next.relations[player.id][requester.id];

  pushGlobalDecision(next, {
    id: `dec_aidacc_${next.turn}_${requester.id}`,
    turn: next.turn,
    dateLabel,
    countryId: player.id,
    targetCountryId: requester.id,
    category: 'diplomatic',
    titleAr: `اتفاق تمويل مقابل تنازل: ${player.nameAr} → ${requester.nameAr} ($${finalCostB.toFixed(1)}B)`,
    titleEn: `Aid-for-Concession Deal: ${player.nameEn} → ${requester.nameEn} ($${finalCostB.toFixed(1)}B)`,
    summaryAr: `${req.concessionTitleAr}. ${benefitSummaryAr}`,
    summaryEn: `${req.concessionTitleEn}. ${benefitSummaryEn}`,
    impactAr: `علاقات +${relGain} · نفوذ +${inflGain}% · ${benefitSummaryAr}`,
    impactEn: `Relations +${relGain} · Influence +${inflGain}% · ${benefitSummaryEn}`,
    valueB: finalCostB,
    isPlayerAction: true,
  });

  next.events.unshift({
    id: `ev_aidacc_${next.turn}_${requester.id}`,
    turn: next.turn,
    dateLabel,
    category: 'diplomatic',
    severity: 'info',
    titleAr: `صفقة نفوذ وتمويل: ${player.nameAr} تدعم ${requester.nameAr} ($${finalCostB.toFixed(1)}B)`,
    titleEn: `Strategic Backing Deal: ${player.nameEn} Funds ${requester.nameEn} ($${finalCostB.toFixed(1)}B)`,
    bodyAr: `المقابل المحقق: ${req.concessionTitleAr}. ${benefitSummaryAr}`,
    bodyEn: `Secured return: ${req.concessionTitleEn}. ${benefitSummaryEn}`,
    countryId: requester.id,
    resolved: true,
  });

  return {
    state: next,
    ok: true,
    msgAr: action === 'negotiate'
      ? `تم التفاوض واعتماد الصفقة بمبلغ $${finalCostB.toFixed(1)}B! ${benefitSummaryAr}`
      : `تمت الموافقة وتنفيذ التنازل! ${benefitSummaryAr}`,
    msgEn: action === 'negotiate'
      ? `Counteroffer accepted at $${finalCostB.toFixed(1)}B! ${benefitSummaryEn}`
      : `Deal accepted & executed! ${benefitSummaryEn}`,
  };
}

export function generateLocalArabLeagueReplies(
  state: GameState,
  playerMessage: string,
  focusCountryIds?: string[]
): ArabLeagueMessage[] {
  const lang = state.language;
  const player = state.countries[state.playerCountryId];
  const members = getArabLeagueMembers(state).filter((m) => m.id !== player.id);
  const dateLabel = formatGameDate(state.year, state.month, lang);
  const low = playerMessage.toLowerCase();

  const wantsAid = /(مساعد|تمويل|مال|مليار|قرض|دعم مالي|aid|fund|money|loan|grant|support)/.test(low);
  const wantsArms = /(سلاح|أسلح|ذخير|جيش|دفاع|عسكري|arms|weapon|ammo|defense|military)/.test(low);
  const wantsPolitics = /(أمم|سياس|تصويت|موقف|وحد|فلسطين|قمة|un|politic|vote|united|resolution)/.test(low);
  const wantsEnergy = /(طاق|نفط|غاز|كهرب|ميناء|تجارة|استثمار|energy|oil|gas|port|trade|invest)/.test(low);

  // Pick 3-4 diverse Arab leaders (wealthy + mid + needy) so summit feels rich and realistic
  let speakers = members;
  if (focusCountryIds && focusCountryIds.length > 0) {
    speakers = members.filter((m) => focusCountryIds.includes(m.id));
  }
  if (speakers.length === 0) speakers = members;
  const picks: CountryData[] = [];
  if (speakers.length <= 4) {
    picks.push(...speakers);
  } else {
    picks.push(speakers[0], speakers[1], speakers[Math.floor(speakers.length / 2)], speakers[speakers.length - 1]);
  }

  return picks.map((c, idx) => {
    const rep = c.representatives[0];
    const rel = state.relations[player.id]?.[c.id] ?? 0;
    const isRich = c.economy.treasuryB >= 20 || c.economy.gdpB >= 220;
    let text = '';
    let tone: ArabLeagueMessage['tone'] = rel >= 20 ? 'warm' : rel < -10 ? 'cautious' : 'neutral';

    if (wantsArms) {
      text = isRich
        ? (lang === 'ar'
            ? `تؤكد ${c.nameAr} أهمية التكامل الدفاعي العربي. يمكننا المساهمة في صندوق الذخيرة المشترك بشرط وجود آلية إمداد واضحة وتبادل خبرات تدريبية.`
            : `${c.nameEn} supports Arab defense coordination. We can contribute to a joint ammunition pool with transparent logistics oversight.`)
        : (lang === 'ar'
            ? `نثمن طرح ${player.nameAr} في الملف العسكري؛ نحتاج في ${c.nameAr} لدعم لوجستي وذخائر لرفع جاهزيتنا (${Math.round(c.military.readiness)}%) ونرحب بأي شراكة عربية.`
            : `We welcome ${player.nameEn}'s defense initiative; ${c.nameEn} needs logistics and munitions support (readiness ${Math.round(c.military.readiness)}%).`);
    } else if (wantsAid) {
      text = isRich
        ? (lang === 'ar'
            ? `لدى ${c.nameAr} استعداد لتمويل مشاريع تنموية عربية ذات عائد ملموس وحوكمة واضحة، خاصة في الطاقة والموانئ والأمن الغذائي.`
            : `${c.nameEn} is ready to finance bankable Arab development projects with transparent returns in energy, ports, and food security.`)
        : (lang === 'ar'
            ? `نرحب بهذه المبادرة العاجلة؛ إن دعم الاقتصادات العربية النامية يرفع استقرار المنطقة بأكملها، ونحن مستعدون لتقديم تسهيلات تجارية وموانئ بالمقابل.`
            : `We welcome this urgent proposal; backing developing Arab economies stabilizes the whole region, and we offer trade and port access in return.`);
    } else if (wantsEnergy) {
      text = lang === 'ar'
        ? `ترى ${c.nameAr} أن ربط شبكات الكهرباء والموانئ العربية هو أقصر طريق لنمو جماعي مستدام. نوصي بتوقيع إطار استثماري مشترك خلال هذه الجلسة.`
        : `${c.nameEn} sees interconnected Arab power grids and ports as the fastest path to shared growth. We recommend adopting a joint investment framework.`;
    } else if (wantsPolitics) {
      tone = 'warm';
      text = lang === 'ar'
        ? `موقف ${c.nameAr} واضح: وحدة الصوت العربي في الأمم المتحدة تحمي سيادتنا جميعاً، ونؤيد صياغة قرار عربي موحد يعكس مصالح الدول الأعضاء.`
        : `${c.nameEn}'s stance is clear: a united Arab voice at the UN protects our sovereignty, and we back drafting a unified resolution.`;
    } else {
      text = lang === 'ar'
        ? `نشكر ${player.nameAr} على طرح هذا الموضوع الهام. ${c.nameAr} تضع ${c.aiPolicyPriority === 'energy' ? 'أمن الطاقة' : c.aiPolicyPriority === 'defense' ? 'التنسيق الأمني' : 'التكامل الاقتصادي'} في مقدمة أولوياتها بهذه القمة.`
        : `We thank ${player.nameEn} for raising this matter. ${c.nameEn} prioritizes ${c.aiPolicyPriority} cooperation during this summit.`;
    }

    return {
      id: `al_msg_${state.turn}_${c.id}_${idx}_${Date.now()}`,
      turn: state.turn,
      timestamp: dateLabel,
      senderType: 'leader',
      countryId: c.id,
      speakerNameAr: rep?.nameAr ?? c.nameAr,
      speakerNameEn: rep?.nameEn ?? c.nameEn,
      speakerTitleAr: `${rep?.titleAr ?? 'رئيس الدولة'} · ${c.nameAr}`,
      speakerTitleEn: `${rep?.titleEn ?? 'Head of State'} · ${c.nameEn}`,
      text,
      tone,
      aiSource: 'local',
    };
  });
}

export function proposeArabLeagueInitiative(
  state: GameState,
  category: ArabLeagueInitiative['category'],
  titleAr: string,
  titleEn: string,
  summaryAr: string,
  summaryEn: string,
  costPoolB: number
): { state: GameState; ok: boolean; msgAr: string; msgEn: string } {
  const next: GameState = structuredClone(state);
  next.arabLeague = ensureArabLeagueState(next);
  const player = next.countries[next.playerCountryId];
  const members = getArabLeagueMembers(next);
  const dateLabel = formatGameDate(next.year, next.month, next.language);

  if (costPoolB > 0 && player.economy.treasuryB < costPoolB) {
    return {
      state,
      ok: false,
      msgAr: `السيولة غير كافية لمساهمتك في المبادرة ($${costPoolB.toFixed(1)}B).`,
      msgEn: `Insufficient treasury for initiative contribution ($${costPoolB.toFixed(1)}B).`,
    };
  }

  const votesFor: string[] = [player.id];
  const votesAgainst: string[] = [];
  const votesAbstain: string[] = [];

  for (const m of members) {
    if (m.id === player.id) continue;
    const rel = next.relations[player.id]?.[m.id] ?? 0;
    const infl = getInfluenceScore(next, player.id, m.id);
    const score = rel + infl * 0.65 + (category === 'political' || category === 'food_energy' ? 22 : category === 'economy' ? 16 : 8) + (costPoolB > 0 ? 15 : 0);
    if (score >= 12) votesFor.push(m.id);
    else if (score >= -12) votesAbstain.push(m.id);
    else votesAgainst.push(m.id);
  }

  const passed = votesFor.length > votesAgainst.length && votesFor.length >= Math.ceil(members.length * 0.4);
  const init: ArabLeagueInitiative = {
    id: `ali_${next.turn}_${Date.now()}`,
    turn: next.turn,
    dateLabel,
    proposedBy: player.id,
    category,
    titleAr,
    titleEn,
    summaryAr,
    summaryEn,
    costPoolB,
    votesFor,
    votesAgainst,
    votesAbstain,
    status: passed ? 'passed' : 'rejected',
  };
  next.arabLeague.initiatives.unshift(init);

  if (passed) {
    if (costPoolB > 0) {
      player.economy.treasuryB = Number((player.economy.treasuryB - costPoolB).toFixed(2));
      next.arabLeague.totalAidDisbursedB = Number((next.arabLeague.totalAidDisbursedB + costPoolB).toFixed(2));
      const share = Number((costPoolB / Math.max(1, members.length - 1)).toFixed(2));
      for (const m of members) {
        if (m.id === player.id) continue;
        m.economy.treasuryB = Number((m.economy.treasuryB + share).toFixed(2));
        if (category === 'infrastructure' || category === 'economy') m.economy.infrastructureIndex = Number(clamp(m.economy.infrastructureIndex + 1.8, 20, 99).toFixed(1));
        if (category === 'food_energy') {
          m.economy.energyIndex = Number(clamp(m.economy.energyIndex + 2, 20, 99).toFixed(1));
          m.economy.agricultureIndex = Number(clamp(m.economy.agricultureIndex + 2, 20, 99).toFixed(1));
        }
        if (category === 'defense') m.military.readiness = Number(clamp(m.military.readiness + 2.5, 20, 99).toFixed(1));
        next.relations[player.id][m.id] = clamp((next.relations[player.id][m.id] ?? 0) + 6, -100, 100);
        next.relations[m.id][player.id] = next.relations[player.id][m.id];
      }
    } else {
      for (const m of members) {
        if (m.id === player.id) continue;
        next.relations[player.id][m.id] = clamp((next.relations[player.id][m.id] ?? 0) + 4, -100, 100);
        next.relations[m.id][player.id] = next.relations[player.id][m.id];
      }
    }
    if (category === 'political') next.arabLeague.politicalBackingCount += 1;
  }

  next.arabLeague.messages.push({
    id: `al_proto_${Date.now()}`,
    turn: next.turn,
    timestamp: dateLabel,
    senderType: 'protocol',
    speakerNameAr: 'الأمانة العامة لجامعة الدول العربية',
    speakerNameEn: 'Arab League Secretariat',
    speakerTitleAr: 'نتيجة التصويت الرسمي',
    speakerTitleEn: 'Official Roll-Call Vote',
    text: next.language === 'ar'
      ? `${passed ? 'أُقرت' : 'رُفضت'} مبادرة "${titleAr}" — مؤيد: ${votesFor.length} · ممتنع: ${votesAbstain.length} · معارض: ${votesAgainst.length}.`
      : `Initiative "${titleEn}" ${passed ? 'PASSED' : 'REJECTED'} — For: ${votesFor.length} · Abstain: ${votesAbstain.length} · Against: ${votesAgainst.length}.`,
  });

  pushGlobalDecision(next, {
    id: `dec_al_init_${init.id}`,
    turn: next.turn,
    dateLabel,
    countryId: player.id,
    category: 'arab_league',
    titleAr: `قمة جامعة الدول العربية: ${passed ? 'إقرار' : 'رفض'} "${titleAr}"`,
    titleEn: `Arab League Summit: ${passed ? 'Passed' : 'Rejected'} "${titleEn}"`,
    summaryAr,
    summaryEn,
    impactAr: `مؤيد ${votesFor.length}/${members.length}${costPoolB > 0 ? ` · تمويل $${costPoolB}B` : ''}.`,
    impactEn: `For ${votesFor.length}/${members.length}${costPoolB > 0 ? ` · Pool $${costPoolB}B` : ''}.`,
    valueB: costPoolB || undefined,
    isPlayerAction: true,
  });

  return {
    state: next,
    ok: true,
    msgAr: passed
      ? `تم إقرار المبادرة بأغلبية عربية (${votesFor.length} دولة مؤيدة)!`
      : `لم تحصل المبادرة على الأغلبية المطلوبة (${votesFor.length} مؤيد).`,
    msgEn: passed
      ? `Initiative passed with ${votesFor.length} Arab League votes in favor!`
      : `Initiative failed to gain majority (${votesFor.length} in favor).`,
  };
}

export function sendArabLeagueSupport(
  state: GameState,
  targetIds: string[],
  supportType: 'money' | 'arms_ammo' | 'political',
  amount: number
): { state: GameState; ok: boolean; msgAr: string; msgEn: string } {
  const next: GameState = structuredClone(state);
  next.arabLeague = ensureArabLeagueState(next);
  const player = next.countries[next.playerCountryId];
  const validTargets = targetIds
    .filter((id) => id !== player.id && Boolean(next.countries[id]) && next.countries[id].organizations.includes('arab_league'))
    .map((id) => next.countries[id]);

  if (validTargets.length === 0) {
    return { state, ok: false, msgAr: 'اختر دولة عربية واحدة على الأقل.', msgEn: 'Select at least one Arab League nation.' };
  }
  const dateLabel = formatGameDate(next.year, next.month, next.language);
  const labelTargetAr = validTargets.length > 1 ? `جميع الدول العربية المستهدفة (${validTargets.length} دولة)` : validTargets[0].nameAr;
  const labelTargetEn = validTargets.length > 1 ? `${validTargets.length} Arab League nations` : validTargets[0].nameEn;

  if (supportType === 'money') {
    const totalB = Number((amount * validTargets.length).toFixed(2));
    if (player.economy.treasuryB < totalB) {
      return {
        state,
        ok: false,
        msgAr: `السيولة غير كافية ($${totalB.toFixed(1)}B مطلوب، المتاح $${player.economy.treasuryB.toFixed(1)}B).`,
        msgEn: `Insufficient treasury ($${totalB.toFixed(1)}B required, $${player.economy.treasuryB.toFixed(1)}B available).`,
      };
    }
    player.economy.treasuryB = Number((player.economy.treasuryB - totalB).toFixed(2));
    for (const t of validTargets) {
      t.economy.treasuryB = Number((t.economy.treasuryB + amount).toFixed(2));
      t.government.stability = Number(clamp(t.government.stability + Math.min(8, amount * 0.6), 15, 99).toFixed(1));
      const gain = Math.min(20, Math.max(5, Math.round(amount * 2)));
      next.relations[player.id][t.id] = clamp((next.relations[player.id][t.id] ?? 0) + gain, -100, 100);
      next.relations[t.id][player.id] = next.relations[player.id][t.id];
      recordFinancialInfluence(next, player.id, t.id, amount);
    }
    next.arabLeague.totalAidDisbursedB = Number((next.arabLeague.totalAidDisbursedB + totalB).toFixed(2));
    next.arabLeague.messages.push({
      id: `al_aid_${Date.now()}`,
      turn: next.turn,
      timestamp: dateLabel,
      senderType: 'protocol',
      speakerNameAr: 'بروتوكول الدعم العربي',
      speakerNameEn: 'Arab Support Protocol',
      speakerTitleAr: 'حزمة دعم مالي',
      speakerTitleEn: 'Financial Aid Package',
      text: next.language === 'ar'
        ? `قدمت ${player.nameAr} دعماً مالياً بقيمة $${amount}B لكل دولة إلى ${labelTargetAr} (الإجمالي $${totalB}B).`
        : `${player.nameEn} disbursed $${amount}B each to ${labelTargetEn} (total $${totalB}B).`,
    });
    pushGlobalDecision(next, {
      id: `dec_al_money_${next.turn}_${Date.now()}`,
      turn: next.turn,
      dateLabel,
      countryId: player.id,
      targetCountryId: validTargets.length === 1 ? validTargets[0].id : undefined,
      category: 'arab_league',
      titleAr: `دعم مالي عربي من ${player.nameAr} إلى ${labelTargetAr} ($${totalB}B)`,
      titleEn: `Arab Financial Aid from ${player.nameEn} to ${labelTargetEn} ($${totalB}B)`,
      summaryAr: `تحويل $${amount}B لكل دولة لدعم الاستقرار والخزينة العامة.`,
      summaryEn: `Transferred $${amount}B per state to strengthen stability and reserves.`,
      impactAr: `إجمالي الدعم $${totalB}B · تعزيز العلاقات العربية.`,
      impactEn: `Total $${totalB}B · Boosted Arab relations.`,
      valueB: totalB,
      isPlayerAction: true,
    });
    return {
      state: next,
      ok: true,
      msgAr: `تم تحويل الدعم المالي ($${totalB}B) إلى ${labelTargetAr}.`,
      msgEn: `Transferred $${totalB}B financial aid to ${labelTargetEn}.`,
    };
  }

  if (supportType === 'arms_ammo') {
    const ammoPerTarget = Math.max(5000, Math.round(amount));
    const totalAmmo = ammoPerTarget * validTargets.length;
    const costB = Number((totalAmmo / 45000).toFixed(2));
    if (player.economy.treasuryB < costB) {
      return {
        state,
        ok: false,
        msgAr: `التكلفة اللوجستية غير متوفرة ($${costB.toFixed(2)}B).`,
        msgEn: `Insufficient treasury for logistics cost ($${costB.toFixed(2)}B).`,
      };
    }
    player.economy.treasuryB = Number((player.economy.treasuryB - costB).toFixed(2));
    if ((player.military.ammoStock ?? 0) >= totalAmmo) {
      player.military.ammoStock = (player.military.ammoStock ?? 0) - totalAmmo;
    }
    for (const t of validTargets) {
      t.military.ammoStock = Math.min(t.military.ammoCapacity ?? 950000, (t.military.ammoStock ?? 100000) + ammoPerTarget);
      t.military.readiness = Number(clamp(t.military.readiness + 3.5, 20, 99).toFixed(1));
      next.relations[player.id][t.id] = clamp((next.relations[player.id][t.id] ?? 0) + 10, -100, 100);
      next.relations[t.id][player.id] = next.relations[player.id][t.id];
    }
    next.arabLeague.totalAmmoShared += totalAmmo;
    next.arabLeague.messages.push({
      id: `al_arms_${Date.now()}`,
      turn: next.turn,
      timestamp: dateLabel,
      senderType: 'protocol',
      speakerNameAr: 'لجنة الدفاع العربي المشترك',
      speakerNameEn: 'Joint Arab Defense Desk',
      speakerTitleAr: 'إمداد أسلحة وذخائر',
      speakerTitleEn: 'Arms & Ammo Logistics',
      text: next.language === 'ar'
        ? `أرسلت ${player.nameAr} شحنة ذخائر ومعدات عسكرية (${ammoPerTarget.toLocaleString()} وحدة لكل دولة) إلى ${labelTargetAr}.`
        : `${player.nameEn} dispatched ${ammoPerTarget.toLocaleString()} ammo & gear units each to ${labelTargetEn}.`,
    });
    pushGlobalDecision(next, {
      id: `dec_al_arms_${next.turn}_${Date.now()}`,
      turn: next.turn,
      dateLabel,
      countryId: player.id,
      targetCountryId: validTargets.length === 1 ? validTargets[0].id : undefined,
      category: 'arab_league',
      titleAr: `إمداد عسكري عربي من ${player.nameAr} إلى ${labelTargetAr}`,
      titleEn: `Arab Defense Supply from ${player.nameEn} to ${labelTargetEn}`,
      summaryAr: `تزويد ${totalAmmo.toLocaleString()} وحدة ذخيرة وإسناد لوجستي لرفع الجاهزية.`,
      summaryEn: `Supplied ${totalAmmo.toLocaleString()} munitions and logistics units.`,
      impactAr: `جاهزية +3.5% · علاقات +10.`,
      impactEn: `Readiness +3.5% · Relations +10.`,
      valueB: costB,
      isPlayerAction: true,
    });
    return {
      state: next,
      ok: true,
      msgAr: `تم إرسال شحنة الذخيرة والسلاح (${totalAmmo.toLocaleString()} وحدة) إلى ${labelTargetAr}.`,
      msgEn: `Dispatched ${totalAmmo.toLocaleString()} ammo & arms units to ${labelTargetEn}.`,
    };
  }

  // Political & Diplomatic Backing
  for (const t of validTargets) {
    next.relations[player.id][t.id] = clamp((next.relations[player.id][t.id] ?? 0) + 12, -100, 100);
    next.relations[t.id][player.id] = next.relations[player.id][t.id];
    t.government.stability = Number(clamp(t.government.stability + 2.5, 15, 99).toFixed(1));
  }
  next.arabLeague.politicalBackingCount += validTargets.length;
  next.arabLeague.messages.push({
    id: `al_pol_${Date.now()}`,
    turn: next.turn,
    timestamp: dateLabel,
    senderType: 'protocol',
    speakerNameAr: 'مجلس وزراء الخارجية العرب',
    speakerNameEn: 'Arab Foreign Ministers Council',
    speakerTitleAr: 'تأييد سياسي ودبلوماسي',
    speakerTitleEn: 'Political & UN Backing',
    text: next.language === 'ar'
      ? `أعلنت ${player.nameAr} دعماً سياسياً ودبلوماسياً كاملاً لـ ${labelTargetAr} في المحافل الدولية والأمم المتحدة.`
      : `${player.nameEn} declared full political and UN diplomatic backing for ${labelTargetEn}.`,
  });
  pushGlobalDecision(next, {
    id: `dec_al_pol_${next.turn}_${Date.now()}`,
    turn: next.turn,
    dateLabel,
    countryId: player.id,
    targetCountryId: validTargets.length === 1 ? validTargets[0].id : undefined,
    category: 'arab_league',
    titleAr: `تأييد سياسي ودبلوماسي من ${player.nameAr} لـ ${labelTargetAr}`,
    titleEn: `Political Backing from ${player.nameEn} for ${labelTargetEn}`,
    summaryAr: `تنسيق رسمي في الأمم المتحدة ودعم سيادي مشترك داخل القمة العربية.`,
    summaryEn: `Formal UN alignment and sovereign diplomatic support inside the Arab League.`,
    impactAr: `علاقات +12 · استقرار +2.5%.`,
    impactEn: `Relations +12 · Stability +2.5%.`,
    isPlayerAction: true,
  });
  return {
    state: next,
    ok: true,
    msgAr: `تم تسجيل الدعم السياسي الكامل لـ ${labelTargetAr}.`,
    msgEn: `Recorded full political backing for ${labelTargetEn}.`,
  };
}

// ---------------------------------------------------------------------------
// Financial Patronage / Strategic Influence System
// ---------------------------------------------------------------------------

export function getInfluenceScore(state: GameState, funderId: string, targetId: string): number {
  return Math.round(clamp(state.influenceByCountry?.[funderId]?.[targetId] ?? 0, 0, 100));
}

export function getCumulativeFundingB(state: GameState, funderId: string, targetId: string): number {
  return Number((state.fundingGivenB?.[funderId]?.[targetId] ?? 0).toFixed(2));
}

export function recordFinancialInfluence(
  state: GameState,
  funderId: string,
  targetId: string,
  amountB: number
): number {
  if (!funderId || !targetId || funderId === targetId || amountB <= 0) return 0;
  const target = state.countries[targetId];
  if (!target) return 0;

  if (!state.influenceByCountry) state.influenceByCountry = {};
  if (!state.influenceByCountry[funderId]) state.influenceByCountry[funderId] = {};
  if (!state.fundingGivenB) state.fundingGivenB = {};
  if (!state.fundingGivenB[funderId]) state.fundingGivenB[funderId] = {};

  state.fundingGivenB[funderId][targetId] = Number(
    ((state.fundingGivenB[funderId][targetId] ?? 0) + amountB).toFixed(2)
  );

  // Leverage scales realistically with amount relative to recipient GDP
  const gdpRatio = amountB / Math.max(12, target.economy.gdpB);
  const gain = Math.round(clamp(gdpRatio * 240 + Math.sqrt(amountB) * 2.2, 2, 32));
  const cur = state.influenceByCountry[funderId][targetId] ?? 0;
  const nextVal = clamp(cur + gain, 0, 100);
  state.influenceByCountry[funderId][targetId] = nextVal;

  // Heavy funding also meaningfully lifts diplomatic relations
  if (state.relations[funderId]?.[targetId] !== undefined) {
    const relLift = Math.round(clamp(gain * 0.45, 2, 16));
    state.relations[funderId][targetId] = clamp(state.relations[funderId][targetId] + relLift, -100, 100);
    state.relations[targetId][funderId] = state.relations[funderId][targetId];
  }

  return Math.max(0, nextVal - cur);
}

// ---------------------------------------------------------------------------
// Political, Economic & Security Tensions System (Peaceful or Military Resolution)
// ---------------------------------------------------------------------------

interface TensionTemplate {
  category: TensionCategory;
  resourceKey?: ResourceKey;
  titleAr: (a: CountryData, b: CountryData) => string;
  titleEn: (a: CountryData, b: CountryData) => string;
  detailAr: (a: CountryData, b: CountryData) => string;
  detailEn: (a: CountryData, b: CountryData) => string;
}

const TENSION_TEMPLATES: TensionTemplate[] = [
  {
    category: 'economic',
    resourceKey: 'gas',
    titleAr: (a, b) => `خلاف أسعار الغاز ورسوم العبور بين ${a.nameAr} و${b.nameAr}`,
    titleEn: (a, b) => `Gas Pricing & Transit Dispute: ${a.nameEn} vs ${b.nameEn}`,
    detailAr: (a, b) => `تصاعدت الخلافات التجارية حول عقود توريد الغاز الطبيعي ورسوم خطوط الأنابيب بين ${a.nameAr} و${b.nameAr}، مما يهدد تكلفة الطاقة والتضخم.`,
    detailEn: (a, b) => `Commercial friction over natural gas tariffs and pipeline transit fees threatens power prices between ${a.nameEn} and ${b.nameEn}.`,
  },
  {
    category: 'economic',
    resourceKey: 'oil',
    titleAr: (a, b) => `توتر حصص إنتاج النفط والتعرفة الجمركية: ${a.nameAr} و${b.nameAr}`,
    titleEn: (a, b) => `Crude Oil Quota & Tariff Clash: ${a.nameEn} vs ${b.nameEn}`,
    detailAr: (a, b) => `فرض رسوم جمركية متبادلة وتنافس على أسواق النفط الخام يضغط على صادرات البلدين.`,
    detailEn: (a, b) => `Reciprocal tariffs and crude oil export rivalry are straining bilateral trade revenues.`,
  },
  {
    category: 'economic',
    resourceKey: 'water',
    titleAr: (a, b) => `نزاع حصص المياه والسدود المشتركة بين ${a.nameAr} و${b.nameAr}`,
    titleEn: (a, b) => `Transboundary Water Rights Dispute: ${a.nameEn} vs ${b.nameEn}`,
    detailAr: (a, b) => `تطالب الأطراف بضمانات ملزمة لتدفق المياه وحماية الزراعة والأمن الغذائي على ضفاف الأنهار المشتركة.`,
    detailEn: (a, b) => `Both capitals demand binding water-flow guarantees to safeguard farming and food security.`,
  },
  {
    category: 'security',
    titleAr: (a, b) => `توتر أمني وحشد عسكري حدودي بين ${a.nameAr} و${b.nameAr}`,
    titleEn: (a, b) => `Border Security & Military Buildup: ${a.nameEn} vs ${b.nameEn}`,
    detailAr: (a, b) => `رصدت الاستخبارات تعزيزات عسكرية وتبادلاً للاتهامات بشأن تأمين الحدود والممرات البحرية.`,
    detailEn: (a, b) => `Intelligence flagged border troop deployments and security accusations along key corridors.`,
  },
  {
    category: 'political',
    titleAr: (a, b) => `أزمة دبلوماسية وتصريحات حادة بين ${a.nameAr} و${b.nameAr}`,
    titleEn: (a, b) => `Diplomatic Standoff: ${a.nameEn} vs ${b.nameEn}`,
    detailAr: (a, b) => `تباين سياسي حاد حول النفوذ الإقليمي والتصويت في المنظمات الدولية يستدعي حواراً عاجلاً لتجنب القطيعة.`,
    detailEn: (a, b) => `Sharp political divergence over regional influence and UN voting demands urgent talks.`,
  },
];

export function ensureInitialTensions(state: GameState): DiplomaticTension[] {
  if (state.tensions && state.tensions.length > 0) return state.tensions;
  const player = state.countries[state.playerCountryId];
  if (!player) return [];
  const peers = Object.values(state.countries)
    .filter((c) => c.id !== player.id)
    .sort((a, b) => (state.relations[player.id]?.[a.id] ?? 0) - (state.relations[player.id]?.[b.id] ?? 0));
  const dateLabel = formatGameDate(state.year, state.month, state.language);
  const picks = [
    peers[0],
    peers[Math.min(2, peers.length - 1)],
    peers[Math.min(5, peers.length - 1)],
  ].filter(Boolean);

  const built: DiplomaticTension[] = [];
  for (let i = 0; i < picks.length; i++) {
    const other = picks[i];
    if (!other || built.some((t) => t.parties.includes(other.id))) continue;
    const tpl = TENSION_TEMPLATES[i % TENSION_TEMPLATES.length];
    const rel = state.relations[player.id]?.[other.id] ?? 0;
    built.push({
      id: `ten_init_${i}_${other.id}`,
      turn: state.turn,
      dateLabel,
      category: tpl.category,
      severity: rel <= -30 ? 'critical' : rel <= 0 ? 'elevated' : 'low',
      parties: [player.id, other.id],
      resourceKey: tpl.resourceKey,
      titleAr: tpl.titleAr(player, other),
      titleEn: tpl.titleEn(player, other),
      detailAr: tpl.detailAr(player, other),
      detailEn: tpl.detailEn(player, other),
      status: 'open',
    });
  }
  return built;
}

export function spawnMonthlyTension(state: GameState): void {
  const current = ensureInitialTensions(state);
  state.tensions = current;
  const openCount = current.filter((t) => t.status === 'open').length;
  if (openCount >= 5) return;

  const player = state.countries[state.playerCountryId];
  if (!player) return;
  const openTargets = new Set(current.filter((t) => t.status === 'open').flatMap((t) => t.parties));
  const candidates = Object.values(state.countries).filter(
    (c) => c.id !== player.id && !openTargets.has(c.id)
  );
  if (candidates.length === 0) return;
  const idx = Math.floor(seededRand(state.turn * 71 + 19) * candidates.length);
  const other = candidates[idx];
  const tpl = TENSION_TEMPLATES[Math.floor(seededRand(state.turn * 43 + 7) * TENSION_TEMPLATES.length)];
  const rel = state.relations[player.id]?.[other.id] ?? 0;
  const dateLabel = formatGameDate(state.year, state.month, state.language);

  const tension: DiplomaticTension = {
    id: `ten_${state.turn}_${other.id}_${Date.now().toString(36).slice(-3)}`,
    turn: state.turn,
    dateLabel,
    category: tpl.category,
    severity: rel <= -25 ? 'critical' : rel <= 10 ? 'elevated' : 'low',
    parties: [player.id, other.id],
    resourceKey: tpl.resourceKey,
    titleAr: tpl.titleAr(player, other),
    titleEn: tpl.titleEn(player, other),
    detailAr: tpl.detailAr(player, other),
    detailEn: tpl.detailEn(player, other),
    status: 'open',
  };
  state.tensions = [tension, ...state.tensions].slice(0, 20);
  state.unreadDiplomacy += 1;
  state.events.unshift({
    id: `ev_ten_${tension.id}`,
    turn: state.turn,
    dateLabel,
    category: tpl.category === 'economic' ? 'energy' : tpl.category === 'security' ? 'political' : 'diplomatic',
    severity: tension.severity === 'critical' ? 'warning' : 'info',
    titleAr: tension.titleAr,
    titleEn: tension.titleEn,
    bodyAr: tension.detailAr,
    bodyEn: tension.detailEn,
    countryId: other.id,
    resolved: false,
  });
}

export function resolveTension(
  state: GameState,
  tensionId: string,
  mode: 'dialogue' | 'concession' | 'mediation' | 'deterrence'
): { state: GameState; ok: boolean; msgAr: string; msgEn: string } {
  const next: GameState = structuredClone(state);
  next.tensions = ensureInitialTensions(next);
  const tension = next.tensions.find((t) => t.id === tensionId);
  if (!tension || tension.status !== 'open') {
    return { state, ok: false, msgAr: 'التوتر غير نشط أو تم حسمه مسبقاً.', msgEn: 'Tension already resolved.' };
  }
  const player = next.countries[next.playerCountryId];
  const otherId = tension.parties.find((p) => p !== player.id) ?? tension.parties[1];
  const other = next.countries[otherId];
  if (!player || !other) return { state, ok: false, msgAr: 'الدولة غير متاحة.', msgEn: 'Country unavailable.' };

  const dateLabel = formatGameDate(next.year, next.month, next.language);
  const inf = getInfluenceScore(next, player.id, other.id);

  if (mode === 'concession') {
    const costB = tension.category === 'economic' ? 1.5 : 1.0;
    if (player.economy.treasuryB < costB) {
      return {
        state,
        ok: false,
        msgAr: `السيولة غير كافية لتقديم التسوية ($${costB}B).`,
        msgEn: `Insufficient treasury for settlement package ($${costB}B).`,
      };
    }
    player.economy.treasuryB = Number((player.economy.treasuryB - costB).toFixed(2));
    other.economy.treasuryB = Number((other.economy.treasuryB + costB).toFixed(2));
    recordFinancialInfluence(next, player.id, other.id, costB);
    next.relations[player.id][other.id] = clamp((next.relations[player.id][other.id] ?? 0) + 18, -100, 100);
    next.relations[other.id][player.id] = next.relations[player.id][other.id];
    tension.status = 'resolved_peaceful';
    tension.resolutionNoteAr = `تسوية اقتصادية وتنازل متبادل ($${costB}B) أنهى التوتر وعزز الثقة (+18).`;
    tension.resolutionNoteEn = `Economic settlement ($${costB}B) peacefully closed the dispute (+18 ties).`;
  } else if (mode === 'dialogue') {
    const relBonus = inf >= 25 ? 14 : 10;
    next.relations[player.id][other.id] = clamp((next.relations[player.id][other.id] ?? 0) + relBonus, -100, 100);
    next.relations[other.id][player.id] = next.relations[player.id][other.id];
    if (tension.resourceKey === 'oil' || tension.resourceKey === 'gas') {
      player.economy.energyIndex = Number(clamp(player.economy.energyIndex + 1.5, 20, 99).toFixed(1));
    }
    tension.status = 'resolved_peaceful';
    tension.resolutionNoteAr = `تم حل التوتر عبر حوار دبلوماسي مباشر ومفاهمة ثنائية (+${relBonus} علاقات).`;
    tension.resolutionNoteEn = `Resolved peacefully via direct diplomatic dialogue (+${relBonus} ties).`;
  } else if (mode === 'mediation') {
    next.relations[player.id][other.id] = clamp((next.relations[player.id][other.id] ?? 0) + 12, -100, 100);
    next.relations[other.id][player.id] = next.relations[player.id][other.id];
    player.government.stability = Number(clamp(player.government.stability + 1.2, 15, 99).toFixed(1));
    tension.status = 'resolved_peaceful';
    tension.resolutionNoteAr = `نجحت الوساطة الدولية/العربية في تهدئة الأزمة ووضع آلية مراقبة سلمية.`;
    tension.resolutionNoteEn = `Regional/international mediation defused the crisis with monitoring terms.`;
  } else {
    // military deterrence (non-war show of force)
    const detCostB = 0.6;
    if (player.economy.treasuryB >= detCostB) {
      player.economy.treasuryB = Number((player.economy.treasuryB - detCostB).toFixed(2));
    }
    player.military.readiness = Number(clamp(player.military.readiness + 2.5, 20, 99).toFixed(1));
    next.relations[player.id][other.id] = clamp((next.relations[player.id][other.id] ?? 0) - 10, -100, 100);
    next.relations[other.id][player.id] = next.relations[player.id][other.id];
    tension.status = 'escalated_military';
    tension.resolutionNoteAr = `ردع عسكري واستعراض قوة رفع جاهزية الجيش (+2.5%) وفرض تهدئة قسرية (-10 علاقات).`;
    tension.resolutionNoteEn = `Military deterrence raised readiness (+2.5%) and forced standoff (-10 ties).`;
  }

  pushGlobalDecision(next, {
    id: `dec_ten_${next.turn}_${Date.now()}`,
    turn: next.turn,
    dateLabel,
    countryId: player.id,
    targetCountryId: other.id,
    category: mode === 'deterrence' ? 'military' : 'diplomatic',
    titleAr: `${mode === 'deterrence' ? 'ردع عسكري' : 'حل سلمي'} لتوتر مع ${other.nameAr}`,
    titleEn: `${mode === 'deterrence' ? 'Military Deterrence' : 'Peaceful Resolution'} with ${other.nameEn}`,
    summaryAr: tension.resolutionNoteAr ?? '',
    summaryEn: tension.resolutionNoteEn ?? '',
    impactAr: mode === 'deterrence' ? 'جاهزية +2.5% · علاقات -10' : 'خفض التوتر وتعزيز الاستقرار والعلاقات',
    impactEn: mode === 'deterrence' ? 'Readiness +2.5% · Ties -10' : 'Tension resolved; stability & ties improved',
    isPlayerAction: true,
  });

  return {
    state: next,
    ok: true,
    msgAr: tension.resolutionNoteAr ?? 'تمت معالجة التوتر.',
    msgEn: tension.resolutionNoteEn ?? 'Tension addressed.',
  };
}

// ---------------------------------------------------------------------------
// Defend Allied Nations During Wars, Revolutions & Terrorism
// ---------------------------------------------------------------------------

export function ensureInitialCrises(state: GameState): AllyCrisis[] {
  if (state.allyCrises && state.allyCrises.length > 0) return state.allyCrises;
  const player = state.countries[state.playerCountryId];
  if (!player) return [];
  const peers = Object.values(state.countries)
    .filter((c) => c.id !== player.id)
    .sort((a, b) => a.government.stability - b.government.stability);
  const dateLabel = formatGameDate(state.year, state.month, state.language, state.day ?? 1);
  const templates: { kind: AllyCrisisKind; titleAr: (c: CountryData) => string; titleEn: (c: CountryData) => string; detailAr: (c: CountryData) => string; detailEn: (c: CountryData) => string; sev: number }[] = [
    {
      kind: 'terrorism',
      titleAr: (c) => `تهديد إرهابي نشط في ${c.nameAr}`,
      titleEn: (c) => `Active Terrorism Threat in ${c.nameEn}`,
      detailAr: (c) => `تشهد ${c.nameAr} هجمات مسلحة تستهدف البنية التحتية وتطلب أسلحة وذخائر وإسعافات عاجلة.`,
      detailEn: (c) => `${c.nameEn} faces militant attacks on key infrastructure and requests arms, supplies, and medical aid.`,
      sev: 62,
    },
    {
      kind: 'revolution',
      titleAr: (c) => `اضطرابات وثورة داخلية في ${c.nameAr}`,
      titleEn: (c) => `Internal Revolution & Unrest in ${c.nameEn}`,
      detailAr: (c) => `تواجه حكومة ${c.nameAr} احتجاجات حادة وأزمة أمنية وتحتاج دعماً طبياً وإغاثياً وإمدادات استقرار.`,
      detailEn: (c) => `${c.nameEn}'s government confronts severe unrest and requests medical relief and stabilizing supplies.`,
      sev: 56,
    },
    {
      kind: 'war',
      titleAr: (c) => `مواجهة حدودية وحرب استنزاف قرب ${c.nameAr}`,
      titleEn: (c) => `Border War Pressure on ${c.nameEn}`,
      detailAr: (c) => `تتعرض ${c.nameAr} لضغوط عسكرية متصاعدة وتستغيث بشحنات أسلحة وإمدادات ومستشفيات ميدانية.`,
      detailEn: (c) => `${c.nameEn} is under escalating military pressure and seeks weapons, logistics, and field hospitals.`,
      sev: 74,
    },
  ];
  const built: AllyCrisis[] = [];
  for (let i = 0; i < Math.min(3, peers.length); i++) {
    const c = peers[i];
    const tpl = templates[i % templates.length];
    built.push({
      id: `cr_init_${i}_${c.id}`,
      turn: state.turn,
      dateLabel,
      countryId: c.id,
      kind: tpl.kind,
      severity: tpl.sev,
      status: 'active',
      titleAr: tpl.titleAr(c),
      titleEn: tpl.titleEn(c),
      detailAr: tpl.detailAr(c),
      detailEn: tpl.detailEn(c),
      aidSentB: 0,
    });
  }
  return built;
}

export function spawnPeriodicCrisis(state: GameState): void {
  const list = ensureInitialCrises(state);
  state.allyCrises = list;
  const activeCount = list.filter((c) => c.status === 'active').length;
  if (activeCount >= 5) return;
  const player = state.countries[state.playerCountryId];
  if (!player) return;
  const busy = new Set(list.filter((c) => c.status === 'active').map((c) => c.countryId));
  const candidates = Object.values(state.countries).filter((c) => c.id !== player.id && !busy.has(c.id));
  if (candidates.length === 0) return;
  const seed = (state.totalDays ?? state.turn * 30) * 13 + 7;
  const c = candidates[Math.floor(seededRand(seed) * candidates.length)];
  const kinds: AllyCrisisKind[] = ['war', 'revolution', 'terrorism'];
  const kind = kinds[Math.floor(seededRand(seed + 5) * kinds.length)];
  const dateLabel = formatGameDate(state.year, state.month, state.language, state.day ?? 1);
  const crisis: AllyCrisis = {
    id: `cr_${state.totalDays ?? state.turn}_${c.id}`,
    turn: state.turn,
    dateLabel,
    countryId: c.id,
    kind,
    severity: kind === 'war' ? 76 : kind === 'terrorism' ? 64 : 58,
    status: 'active',
    titleAr:
      kind === 'war'
        ? `حرب وضغط عسكري على ${c.nameAr}`
        : kind === 'terrorism'
        ? `هجمات إرهابية تهدد استقرار ${c.nameAr}`
        : `ثورة واضطرابات واسعة في ${c.nameAr}`,
    titleEn:
      kind === 'war'
        ? `War Escalation Threatening ${c.nameEn}`
        : kind === 'terrorism'
        ? `Terrorism Surge in ${c.nameEn}`
        : `Revolution & Unrest in ${c.nameEn}`,
    detailAr: `تحتاج ${c.nameAr} إلى تدخل دفاعي أو إغاثي عاجل بالسلاح أو الإمدادات أو الإسعافات الطبية لتثبيت الأمن.`,
    detailEn: `${c.nameEn} requests urgent arms, logistics supplies, medical rescue, or joint defense backing.`,
    aidSentB: 0,
  };
  state.allyCrises = [crisis, ...state.allyCrises].slice(0, 16);
}

export function sendCrisisDefenseAid(
  state: GameState,
  crisisId: string,
  mode: 'weapons' | 'supplies' | 'medical' | 'joint_force'
): { state: GameState; ok: boolean; msgAr: string; msgEn: string } {
  const next: GameState = structuredClone(state);
  next.allyCrises = ensureInitialCrises(next);
  const crisis = next.allyCrises.find((c) => c.id === crisisId);
  if (!crisis || crisis.status !== 'active') {
    return { state, ok: false, msgAr: 'الأزمة غير نشطة أو تمت السيطرة عليها بالفعل.', msgEn: 'Crisis is no longer active.' };
  }
  const player = next.countries[next.playerCountryId];
  const target = next.countries[crisis.countryId];
  if (!player || !target) return { state, ok: false, msgAr: 'الدولة غير متاحة.', msgEn: 'Country unavailable.' };

  const cfg = {
    weapons: { costB: 1.2, cut: 34, stab: 5, ready: 7, rel: 14, labelAr: 'شحنة أسلحة ودفاع جوي', labelEn: 'weapons & air defense' },
    supplies: { costB: 0.55, cut: 22, stab: 3, ready: 4, rel: 9, labelAr: 'إمدادات وذخائر ووقود', labelEn: 'ammo, fuel & logistics' },
    medical: { costB: 0.35, cut: 20, stab: 9, ready: 1, rel: 12, labelAr: 'إسعافات ومستشفيات ميدانية وإغاثة', labelEn: 'medical rescue & field hospitals' },
    joint_force: { costB: 2.4, cut: 58, stab: 10, ready: 12, rel: 22, labelAr: 'قوة تدخل دفاعي مشتركة', labelEn: 'joint rapid defense force' },
  }[mode];

  if (player.economy.treasuryB < cfg.costB) {
    return {
      state,
      ok: false,
      msgAr: `السيولة غير كافية لإرسال ${cfg.labelAr} ($${cfg.costB}B).`,
      msgEn: `Insufficient treasury for ${cfg.labelEn} ($${cfg.costB}B).`,
    };
  }

  player.economy.treasuryB = Number((player.economy.treasuryB - cfg.costB).toFixed(2));
  crisis.aidSentB = Number(((crisis.aidSentB ?? 0) + cfg.costB).toFixed(2));
  crisis.severity = Math.max(0, crisis.severity - cfg.cut);

  target.government.stability = Number(clamp(target.government.stability + cfg.stab, 15, 99).toFixed(1));
  target.military.readiness = Number(clamp(target.military.readiness + cfg.ready, 20, 99).toFixed(1));
  if (mode === 'supplies' || mode === 'weapons') {
    const cap = target.military.ammoCapacity ?? 600000;
    target.military.ammoStock = Math.min(cap, (target.military.ammoStock ?? 120000) + Math.round(cap * 0.2));
  }
  if (mode === 'medical') {
    player.government.stability = Number(clamp(player.government.stability + 0.8, 15, 99).toFixed(1));
  }

  const inflGain = recordFinancialInfluence(next, player.id, target.id, cfg.costB * 1.4);
  if (next.relations[player.id]?.[target.id] !== undefined) {
    next.relations[player.id][target.id] = clamp(next.relations[player.id][target.id] + cfg.rel, -100, 100);
    next.relations[target.id][player.id] = next.relations[player.id][target.id];
  }

  const dateLabel = formatGameDate(next.year, next.month, next.language, next.day ?? 1);
  if (crisis.severity <= 0) {
    crisis.status = 'stabilized';
    crisis.resolutionNoteAr = `تم احتواء الأزمة بالكامل بفضل ${cfg.labelAr} من ${player.nameAr}!`;
    crisis.resolutionNoteEn = `Crisis fully stabilized thanks to ${player.nameEn}'s ${cfg.labelEn}!`;
    next.events.unshift({
      id: `ev_cr_ok_${crisis.id}_${Date.now()}`,
      turn: next.turn,
      dateLabel,
      category: 'diplomatic',
      severity: 'info',
      titleAr: `إنقاذ واستقرار ${target.nameAr} بدعم ${player.nameAr}`,
      titleEn: `${target.nameEn} Stabilized with ${player.nameEn}'s Defense Aid`,
      bodyAr: `نجحت شحنات ${cfg.labelAr} في إنهاء أزمة ${target.nameAr} ورفع العلاقات (+${cfg.rel}) والنفوذ (+${inflGain}%).`,
      bodyEn: `${cfg.labelEn} resolved the crisis in ${target.nameEn}, lifting ties (+${cfg.rel}) and influence (+${inflGain}%).`,
      countryId: target.id,
      resolved: true,
    });
  }

  pushGlobalDecision(next, {
    id: `dec_aid_${Date.now()}`,
    turn: next.turn,
    dateLabel,
    countryId: player.id,
    targetCountryId: target.id,
    category: mode === 'medical' ? 'diplomatic' : 'military',
    titleAr: `دعم دفاعي (${cfg.labelAr}) لصالح ${target.nameAr}`,
    titleEn: `Defense Aid (${cfg.labelEn}) for ${target.nameEn}`,
    summaryAr: `إرسال ${cfg.labelAr} بقيمة $${cfg.costB}B لمساندة ${target.nameAr} (تراجع الخطر -${cfg.cut}%).`,
    summaryEn: `Dispatched $${cfg.costB}B in ${cfg.labelEn} to ${target.nameEn} (threat -${cfg.cut}%).`,
    impactAr: `علاقات +${cfg.rel} · نفوذ +${inflGain}% · المتبقي من الأزمة ${crisis.severity}%`,
    impactEn: `Ties +${cfg.rel} · Influence +${inflGain}% · Crisis remaining ${crisis.severity}%`,
    isPlayerAction: true,
  });

  const msgAr = crisis.status === 'stabilized'
    ? `نجاح كامل! أُرسلت ${cfg.labelAr} ($${cfg.costB}B) وتم تثبيت أمن ${target.nameAr} بالكامل (+${cfg.rel} علاقات · +${inflGain}% نفوذ).`
    : `تم إرسال ${cfg.labelAr} ($${cfg.costB}B) إلى ${target.nameAr} وتراجع الخطر إلى ${crisis.severity}% (+${cfg.rel} علاقات · +${inflGain}% نفوذ).`;
  const msgEn = crisis.status === 'stabilized'
    ? `Success! Dispatched $${cfg.costB}B in ${cfg.labelEn} — ${target.nameEn} is fully stabilized (+${cfg.rel} ties · +${inflGain}% infl.).`
    : `Sent $${cfg.costB}B in ${cfg.labelEn} to ${target.nameEn}; crisis dropped to ${crisis.severity}% (+${cfg.rel} ties · +${inflGain}% infl.).`;

  return { state: next, ok: true, msgAr, msgEn };
}

// ---------------------------------------------------------------------------
// Peaceful & Military Nuclear Agreements
// ---------------------------------------------------------------------------

export function getCountryNuclearInfo(country: CountryData) {
  return country.nuclearProgram ?? {
    status: 'none' as const,
    peacefulLevel: 0,
    militaryLevel: 0,
    enrichmentPct: 0,
    partnerIds: [],
  };
}

export function proposeNuclearAgreement(
  state: GameState,
  partnerId: string,
  mode: 'peaceful' | 'military',
  investmentB: number
): { state: GameState; ok: boolean; msgAr: string; msgEn: string } {
  const next: GameState = structuredClone(state);
  const player = next.countries[next.playerCountryId];
  const partner = next.countries[partnerId];
  if (!player || !partner || partner.id === player.id) {
    return { state, ok: false, msgAr: 'اختر دولة شريكة صالحة.', msgEn: 'Select a valid partner country.' };
  }
  const rel = next.relations[player.id]?.[partner.id] ?? 0;
  const inf = getInfluenceScore(next, player.id, partner.id);
  const minCost = mode === 'military' ? 6 : 2;
  const safeInv = Number(clamp(investmentB || minCost, minCost, 60).toFixed(2));

  if (mode === 'peaceful' && rel < 8 && inf < 25) {
    return {
      state,
      ok: false,
      msgAr: `الاتفاق النووي السلمي مع ${partner.nameAr} يتطلب علاقات +8 على الأقل أو نفوذ 25% (الحالي: ${rel}).`,
      msgEn: `Peaceful nuclear pact with ${partner.nameEn} requires +8 relations or 25% influence (current: ${rel}).`,
    };
  }
  if (mode === 'military' && rel < 45 && inf < 50) {
    return {
      state,
      ok: false,
      msgAr: `الاتفاق النووي العسكري مع ${partner.nameAr} يتطلب ثقة استراتيجية عالية (علاقات +45 أو نفوذ 50%، الحالي: ${rel}).`,
      msgEn: `Military nuclear pact with ${partner.nameEn} requires high trust (+45 ties or 50% influence, current: ${rel}).`,
    };
  }
  if (player.economy.treasuryB < safeInv) {
    return {
      state,
      ok: false,
      msgAr: `السيولة غير كافية لتمويل الاتفاق النووي ($${safeInv}B).`,
      msgEn: `Insufficient treasury for nuclear agreement ($${safeInv}B).`,
    };
  }

  player.economy.treasuryB = Number((player.economy.treasuryB - safeInv).toFixed(2));
  partner.economy.treasuryB = Number((partner.economy.treasuryB + safeInv * 0.5).toFixed(2));
  const durationDays = mode === 'military' ? 75 : 42;
  const dateLabel = formatGameDate(next.year, next.month, next.language, next.day ?? 1);
  const pact: NuclearPactRecord = {
    id: `nuc_${Date.now()}_${partner.id}`,
    parties: [player.id, partner.id],
    mode,
    investmentB: safeInv,
    durationDays,
    elapsedDays: 0,
    status: 'active',
    dateLabel,
    titleAr: mode === 'military'
      ? `اتفاق نووي عسكري مشترك: ${player.nameAr} — ${partner.nameAr}`
      : `اتفاق نووي سلمي للطاقة والعلوم: ${player.nameAr} — ${partner.nameAr}`,
    titleEn: mode === 'military'
      ? `Joint Military Nuclear Pact: ${player.nameEn} – ${partner.nameEn}`
      : `Peaceful Nuclear Energy Pact: ${player.nameEn} – ${partner.nameEn}`,
    unScrutinyNoteAr: mode === 'military'
      ? 'يثير البرنامج العسكري تدقيقاً دولياً وتوتراً دبلوماسياً مع الخصوم الإقليميين.'
      : 'برنامج سلمي تحت رقابة الوكالة الدولية للطاقة الذرية دون عقوبات.',
    unScrutinyNoteEn: mode === 'military'
      ? 'Triggers international scrutiny and diplomatic friction with regional rivals.'
      : 'IAEA-compliant peaceful energy cooperation with minimal UN friction.',
  };

  next.nuclearPacts = [pact, ...(next.nuclearPacts ?? [])].slice(0, 20);
  const pInfo = getCountryNuclearInfo(player);
  player.nuclearProgram = {
    status: mode === 'military' || pInfo.status === 'military' ? 'military' : 'peaceful',
    peacefulLevel: pInfo.peacefulLevel,
    militaryLevel: pInfo.militaryLevel,
    enrichmentPct: Math.min(90, Math.max(pInfo.enrichmentPct, mode === 'military' ? 20 : 5)),
    partnerIds: Array.from(new Set([...pInfo.partnerIds, partner.id])),
  };
  const tInfo = getCountryNuclearInfo(partner);
  partner.nuclearProgram = {
    status: mode === 'military' || tInfo.status === 'military' ? 'military' : 'peaceful',
    peacefulLevel: tInfo.peacefulLevel,
    militaryLevel: tInfo.militaryLevel,
    enrichmentPct: Math.min(90, Math.max(tInfo.enrichmentPct, mode === 'military' ? 20 : 5)),
    partnerIds: Array.from(new Set([...tInfo.partnerIds, player.id])),
  };

  const relBoost = mode === 'military' ? 18 : 12;
  next.relations[player.id][partner.id] = clamp(rel + relBoost, -100, 100);
  next.relations[partner.id][player.id] = next.relations[player.id][partner.id];
  recordFinancialInfluence(next, player.id, partner.id, safeInv * 0.8);

  if (mode === 'military') {
    // International diplomatic pushback from rivals
    Object.values(next.countries).forEach((c) => {
      if (c.id === player.id || c.id === partner.id) return;
      if ((next.relations[player.id]?.[c.id] ?? 0) <= -10) {
        next.relations[player.id][c.id] = clamp(next.relations[player.id][c.id] - 10, -100, 100);
        next.relations[c.id][player.id] = next.relations[player.id][c.id];
      }
    });
  }

  pushGlobalDecision(next, {
    id: `dec_nuc_${Date.now()}`,
    turn: next.turn,
    dateLabel,
    countryId: player.id,
    targetCountryId: partner.id,
    category: mode === 'military' ? 'military' : 'economic',
    titleAr: pact.titleAr,
    titleEn: pact.titleEn,
    summaryAr: `استثمار $${safeInv}B وتنفيذ سريع خلال ${durationDays} يوماً.`,
    summaryEn: `$${safeInv}B pact executing fast in ${durationDays} days.`,
    impactAr: mode === 'military' ? 'ردع استراتيجي ضخم مع تدقيق دولي' : 'طاقة نظيفة + نمو اقتصادي وتقليل بطالة',
    impactEn: mode === 'military' ? 'Major strategic deterrence + global scrutiny' : 'Clean energy + GDP growth + jobs',
    isPlayerAction: true,
  });

  return {
    state: next,
    ok: true,
    msgAr: `تم إطلاق "${pact.titleAr}" ($${safeInv}B) — يكتمل خلال ${durationDays} يوماً!`,
    msgEn: `Launched "${pact.titleEn}" ($${safeInv}B) — completes in ${durationDays} days!`,
  };
}

export function advanceNuclearPactsByDays(state: GameState, days: number): void {
  const dateLabel = formatGameDate(state.year, state.month, state.language, state.day ?? 1);
  for (const pact of state.nuclearPacts ?? []) {
    if (pact.status !== 'active') continue;
    pact.elapsedDays = Math.min(pact.durationDays, pact.elapsedDays + days);
    if (pact.elapsedDays >= pact.durationDays) {
      pact.status = 'completed';
      for (const id of pact.parties) {
        const c = state.countries[id];
        if (!c) continue;
        const info = getCountryNuclearInfo(c);
        if (pact.mode === 'peaceful') {
          c.nuclearProgram = {
            ...info,
            status: info.status === 'military' ? 'military' : 'peaceful',
            peacefulLevel: Math.min(10, info.peacefulLevel + 2),
            enrichmentPct: Math.max(info.enrichmentPct, 5),
          };
          c.economy.energyIndex = Number(clamp(c.economy.energyIndex + 10, 20, 99).toFixed(1));
          c.economy.gdpGrowthPct = Number(clamp(c.economy.gdpGrowthPct + 0.55, -5, 12).toFixed(2));
          c.economy.unemploymentPct = Number(clamp(c.economy.unemploymentPct - 0.5, 1.5, 45).toFixed(1));
        } else {
          c.nuclearProgram = {
            ...info,
            status: 'military',
            militaryLevel: Math.min(10, info.militaryLevel + 2),
            enrichmentPct: Math.max(info.enrichmentPct, 90),
          };
          c.military.readiness = Number(clamp(c.military.readiness + 10, 20, 99).toFixed(1));
          c.government.stability = Number(clamp(c.government.stability + 3, 15, 99).toFixed(1));
        }
      }
      state.events.unshift({
        id: `ev_nuc_done_${pact.id}`,
        turn: state.turn,
        dateLabel,
        category: pact.mode === 'military' ? 'political' : 'energy',
        severity: pact.mode === 'military' ? 'warning' : 'info',
        titleAr: `اكتمل: ${pact.titleAr}`,
        titleEn: `Completed: ${pact.titleEn}`,
        bodyAr: pact.mode === 'military'
          ? 'دخلت القدرات النووية العسكرية المشتركة مرحلة الردع الاستراتيجي الكامل.'
          : 'بدأ تشغيل المفاعلات النووية السلمية لرفع الكهرباء والنمو وتوفير الوظائف.',
        bodyEn: pact.mode === 'military'
          ? 'Joint military nuclear deterrence is now operational.'
          : 'Peaceful nuclear reactors are online, boosting clean power and jobs.',
        countryId: pact.parties[1],
        resolved: true,
      });
    }
  }
}

