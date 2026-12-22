import { EQUIPMENT_CATALOG } from '../data/equipmentCatalog';
import {
  ARMS_SUPPLIER_COUNTRY_MAP,
  RESOURCE_FACTORY_BLUEPRINTS,
  SEA_ZONES,
  STRATEGIC_PROGRAMS,
} from '../data/strategicData';
import { formatGameDate, MINISTRY_META, RESOURCE_META, TREATY_META } from '../data/translations';
import { evaluateTreatyLocally } from './localDiplomacy';
import {
  advanceNuclearPactsByDays,
  getInfluenceScore,
  proposeNuclearAgreement,
  pushGlobalDecision,
  pushInvestmentArticle,
  recordFinancialInfluence,
  simulateGlobalDecisionsMonth,
  spawnMonthlyAidRequests,
  spawnMonthlyTension,
  spawnPeriodicCrisis,
} from './globalSystems';
import type {
  AgreedActionProposal,
  ArmsDealRecord,
  ArmsPackageLineItem,
  BilateralProject,
  ConflictState,
  CountryData,
  ExportOrderRequest,
  FleetDeployment,
  GameState,
  GlobalEvent,
  JointWeaponProgram,
  MilitaryBase,
  MinistryKey,
  OccupationControlMode,
  OrgId,
  ResourceKey,
  SeaZoneId,
  SponsoredArmsDeal,
  TechBranchKey,
  Treaty,
  WeaponDeployment,
  WeaponDesignType,
} from '../types/game';

export interface SimActionResult {
  state: GameState;
  ok: boolean;
  msgAr: string;
  msgEn: string;
  executedProposal?: AgreedActionProposal;
}

function haversineKm(a: [number, number], b: [number, number]): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b[1] - a[1]);
  const dLon = toRad(b[0] - a[0]);
  const lat1 = toRad(a[1]);
  const lat2 = toRad(b[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return Math.round(6371 * 2 * Math.asin(Math.min(1, Math.sqrt(h))));
}

export function getEffectiveBases(country: CountryData): MilitaryBase[] {
  if (country.military.bases && country.military.bases.length > 0) {
    return country.military.bases.map((b) => ({
      ...b,
      tier: b.tier ?? (b.isOverseas ? 2 : 3),
      annualRentB: b.annualRentB ?? (b.isOverseas ? Number((0.18 + b.troopsK * 0.008).toFixed(2)) : 0),
      supplyLinesPct: b.supplyLinesPct ?? (b.isOverseas ? 78 : 100),
      reachKm: b.reachKm ?? (b.type === 'air' ? 1400 : b.type === 'naval' ? 1600 : 650),
      hostApprovalPct: b.hostApprovalPct ?? (b.isOverseas ? 74 : 100),
    }));
  }
  return [
    {
      id: `base_hq_${country.id}`,
      nameAr: `القيادة المركزية - ${country.capitalAr}`,
      nameEn: `Central HQ - ${country.capitalEn}`,
      hostCountryId: country.id,
      type: 'joint',
      troopsK: country.military.activePersonnelK,
      coords: country.capitalCoords,
      monthlyCostM: Math.round(country.military.activePersonnelK * 0.45),
      readiness: Math.round(country.military.readiness),
      isOverseas: false,
      tier: 3,
      annualRentB: 0,
      supplyLinesPct: 100,
      reachKm: 1200,
      hostApprovalPct: 100,
      infraNoteAr: 'مدارج رئيسية · مخازن استراتيجية · قيادة وسيطرة وطنية',
      infraNoteEn: 'Main runways · Strategic depots · National C4ISR HQ',
    },
  ];
}

export function getTotalNavalShips(country: CountryData): number {
  return country.military.equipment
    .filter((u) => u.branch === 'naval')
    .reduce((sum, u) => sum + u.quantity, 0);
}

export function getDeployedNavalShips(country: CountryData): number {
  return (country.military.fleets ?? []).reduce((sum, f) => sum + f.shipsCount, 0);
}

export function computeDeliveryDateLabel(
  year: number,
  month: number,
  addMonths: number,
  lang: 'ar' | 'en'
): string {
  const total = year * 12 + (month - 1) + Math.max(0, Math.round(addMonths));
  const targetYear = Math.floor(total / 12);
  const targetMonth = (total % 12) + 1;
  return formatGameDate(targetYear, targetMonth, lang);
}

export function getCountryAmmo(country: CountryData): {
  stock: number;
  capacity: number;
  pct: number;
} {
  const capacity =
    country.military.ammoCapacity && country.military.ammoCapacity > 0
      ? Math.round(country.military.ammoCapacity)
      : Math.max(40000, Math.round(country.military.activePersonnelK * 850 + country.economy.gdpB * 20));
  const stock =
    typeof country.military.ammoStock === 'number' && !Number.isNaN(country.military.ammoStock)
      ? Math.max(0, Math.round(country.military.ammoStock))
      : Math.round(capacity * 0.72);
  const pct = Math.max(0, Math.min(100, Math.round((stock / Math.max(1, capacity)) * 100)));
  return { stock, capacity, pct };
}

function ensureAmmoInitialized(country: CountryData): { stock: number; capacity: number } {
  const info = getCountryAmmo(country);
  country.military.ammoCapacity = info.capacity;
  country.military.ammoStock = info.stock;
  return { stock: info.stock, capacity: info.capacity };
}

function addUnitOrIncrement(
  state: GameState,
  target: CountryData,
  item: { equipmentId: string; name: string; quantity: number }
): void {
  const existing = target.military.equipment.find((u) => u.name === item.name);
  if (existing) {
    existing.quantity += item.quantity;
    return;
  }
  const cat = EQUIPMENT_CATALOG.find((c) => c.id === item.equipmentId);
  if (cat) {
    target.military.equipment.push({
      id: `${target.id}_${cat.id}_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      branch: cat.branch,
      category: cat.category,
      name: cat.name,
      manufacturerCountry: cat.manufacturerCountry,
      introYear: cat.introYear,
      status: 'active',
      quantity: item.quantity,
      maintenancePct: 94,
      unitCostM: cat.unitCostM,
      monthlyOpCostM: cat.monthlyOpCostM,
      combatPower: cat.combatPower,
    });
    return;
  }
  const jwp = (state.jointWeaponPrograms ?? []).find((p) => p.id === item.equipmentId);
  if (jwp) {
    const lead = state.countries[jwp.leadCountryId];
    const partner = state.countries[jwp.partnerCountryId];
    const mfgLabel = jwp.isSoloDomestic
      ? `${lead?.nameEn ?? jwp.leadCountryId} (Domestic)`
      : `${lead?.nameEn ?? jwp.leadCountryId} / ${partner?.nameEn ?? jwp.partnerCountryId}`;
    target.military.equipment.push({
      id: `${target.id}_${jwp.id}_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      branch: jwp.branch,
      category: jwp.categoryEn,
      name: jwp.name,
      manufacturerCountry: mfgLabel,
      introYear: state.year,
      status: 'active',
      quantity: item.quantity,
      maintenancePct: 96,
      unitCostM: jwp.unitProdCostM,
      monthlyOpCostM: Number((jwp.unitProdCostM * 0.0045).toFixed(3)),
      combatPower: jwp.combatPower,
    });
  }
}

export function getArmsSupplierStatus(
  state: GameState,
  manufacturerCountry: string
): { allowed: boolean; rel: number | null; priceMult: number; supplierId: string | null; reasonAr: string; reasonEn: string } {
  const player = state.countries[state.playerCountryId];
  const mappedId = ARMS_SUPPLIER_COUNTRY_MAP[manufacturerCountry] ?? null;
  if (manufacturerCountry === 'Domestic') {
    const discount = player.military.domesticDefenseCapacity >= 55 ? 0.9 : 1.0;
    return {
      allowed: true,
      rel: null,
      priceMult: discount,
      supplierId: null,
      reasonAr: discount < 1 ? 'تصنيع محلي (خصم 10%)' : 'تصنيع محلي مباشر',
      reasonEn: discount < 1 ? 'Domestic (10% discount)' : 'Domestic production',
    };
  }
  if (!mappedId || !state.countries[mappedId]) {
    // External major supplier (USA, Russia, France, Germany) — enforce UN arms embargo if active
    if (player.unSanctions?.active && player.unSanctions.level >= 2) {
      return {
        allowed: false,
        rel: null,
        priceMult: 1,
        supplierId: null,
        reasonAr: `حظر تسليح أممي نشط (المستوى ${player.unSanctions.level})`,
        reasonEn: `UN Arms Embargo active (Level ${player.unSanctions.level})`,
      };
    }
    const sanctionSurge = player.unSanctions?.active ? 1.25 : 1.08;
    return {
      allowed: true,
      rel: null,
      priceMult: sanctionSurge,
      supplierId: null,
      reasonAr: player.unSanctions?.active
        ? 'عقوبات أممية — رسوم توريد مشددة (+25%)'
        : 'مورّد دولي (رسوم شحن +8%)',
      reasonEn: player.unSanctions?.active
        ? 'UN sanctions — surcharge (+25%)'
        : 'International supplier (+8% logistics)',
    };
  }
  if (mappedId === player.id) {
    return {
      allowed: true,
      rel: 100,
      priceMult: 0.88,
      supplierId: mappedId,
      reasonAr: 'منتج وطني (خصم 12%)',
      reasonEn: 'National producer (-12%)',
    };
  }
  const rel = state.relations[player.id]?.[mappedId] ?? 0;
  const atWar = state.conflicts.some(
    (c) =>
      c.status === 'active_war' &&
      ((c.attackerId === player.id && c.defenderId === mappedId) ||
        (c.attackerId === mappedId && c.defenderId === player.id))
  );
  if (atWar || rel <= -35) {
    return {
      allowed: false,
      rel,
      priceMult: 1,
      supplierId: mappedId,
      reasonAr: `حظر تصدير بسبب التوتر (${rel})`,
      reasonEn: `Embargoed due to hostile ties (${rel})`,
    };
  }
  if (rel < 0) {
    return {
      allowed: true,
      rel,
      priceMult: 1.25,
      supplierId: mappedId,
      reasonAr: `علاقات فاترة (${rel}) — زيادة سعر 25%`,
      reasonEn: `Tense ties (${rel}) — +25% surcharge`,
    };
  }
  if (rel >= 35) {
    return {
      allowed: true,
      rel,
      priceMult: 0.94,
      supplierId: mappedId,
      reasonAr: `شريك صديق (${rel}) — خصم 6%`,
      reasonEn: `Friendly partner (${rel}) — -6% discount`,
    };
  }
  return {
    allowed: true,
    rel,
    priceMult: 1.0,
    supplierId: mappedId,
    reasonAr: `علاقات محايدة (${rel})`,
    reasonEn: `Neutral ties (${rel})`,
  };
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function rnd(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

export function calculateMilitaryPower(country: CountryData): number {
  const eqPower = country.military.equipment.reduce((acc, u) => {
    const maintFactor = 0.5 + (u.maintenancePct / 100) * 0.5;
    return acc + u.quantity * u.combatPower * maintFactor;
  }, 0);
  const personnelFactor = country.military.activePersonnelK * 12;
  const techBonus = 1 + (country.research.defense?.level ?? 3) * 0.06;
  const readinessBonus = 0.55 + (country.military.readiness / 100) * 0.45;
  const trainingBonus = 0.7 + (country.military.trainingLevel / 100) * 0.3;
  const mobBonus = country.military.mobilized ? 1.15 : 1.0;
  return Math.round((eqPower + personnelFactor) * techBonus * readinessBonus * trainingBonus * mobBonus);
}

export function calculateBranchPower(country: CountryData, branch: 'land' | 'air' | 'naval'): number {
  const raw = country.military.equipment
    .filter((u) => u.branch === branch)
    .reduce((acc, u) => acc + u.quantity * u.combatPower * (0.5 + u.maintenancePct / 200), 0);
  return Math.round(raw * (0.6 + country.military.readiness / 250));
}

export function getEffectiveDebtRatePct(policyRatePct: number): number {
  const safeRate = Number.isFinite(policyRatePct) ? policyRatePct : 4.5;
  return Number(clamp(1.5 + safeRate * 0.22, 1.5, 6.8).toFixed(2));
}

export function clampTradeToGdp(country: CountryData): void {
  const e = country.economy;
  const gdp = Number.isFinite(e.gdpB) && e.gdpB > 0 ? e.gdpB : 10;
  const minTrade = Math.max(0.2, gdp * 0.07);
  const maxExportShare = gdp > 10000 ? 0.22 : gdp > 3000 ? 0.26 : 0.35;
  const maxImportShare = gdp > 10000 ? 0.18 : gdp > 3000 ? 0.24 : 0.31;
  const safeExports = Number.isFinite(e.exportsB) ? e.exportsB : gdp * 0.18;
  const safeImports = Number.isFinite(e.importsB) ? e.importsB : gdp * 0.17;
  e.exportsB = Number(clamp(safeExports, minTrade, Math.max(0.5, gdp * maxExportShare)).toFixed(1));
  e.importsB = Number(clamp(safeImports, minTrade, Math.max(0.5, gdp * maxImportShare)).toFixed(1));
}

export function recalcCountryBudget(country: CountryData, state?: GameState): void {
  const e = country.economy;
  if (!Number.isFinite(e.gdpB) || e.gdpB <= 0) e.gdpB = 10;
  e.debtB = Number(clamp(Number.isFinite(e.debtB) ? e.debtB : 0, 0, Math.max(5, e.gdpB * 2.6)).toFixed(2));
  if (!Number.isFinite(e.treasuryB) || e.treasuryB < 0) e.treasuryB = 0;

  const activeLaws = country.government.laws.filter((l) => l.active);
  const taxEffMod = activeLaws.reduce((a, l) => a + (l.effects.taxEfficiency ?? 0), 0) / 100;
  const corruptionDrag = 1 - (country.government.corruption / 100) * 0.28;

  // Tax revenues
  const taxRateWeighted =
    (e.incomeTaxPct * 0.35 + e.corporateTaxPct * 0.30 + e.vatPct * 0.25 + e.tariffPct * 0.10) / 100;
  const baseTaxRev = e.gdpB * (0.13 + taxRateWeighted * 0.55) * corruptionDrag * (1 + taxEffMod);

  // Resource net export revenue (capped to realistic fiscal royalty share of GDP)
  let resourceNetB = 0;
  for (const key of Object.keys(country.resources) as ResourceKey[]) {
    const r = country.resources[key];
    const netUnits = r.production - r.consumption;
    const priceMult =
      key === 'oil' && state ? state.markets.oilPrice / 78
      : key === 'gas' && state ? state.markets.gasIndex / 100
      : key === 'gold' && state ? state.markets.goldPrice / 2640
      : key === 'lithium' && state ? state.markets.lithiumIndex / 100
      : 1;
    // Scale monthly units into annual USD billions (fiscal royalty/export share)
    resourceNetB += (netUnits * r.exportPrice * priceMult * 12) / 1000 * (netUnits > 0 ? 0.35 : 0.22);
  }
  resourceNetB = clamp(resourceNetB, -e.gdpB * 0.06, e.gdpB * 0.11);

  // Industry surplus contribution (capped to realistic corporate tax/royalty capture)
  const rawIndustryAnnualB = country.industries.reduce(
    (sum, f) => sum + ((f.monthlyOutputM * (f.capacityPct / 100) - f.operatingCostM) * 12) / 1000,
    0
  );
  const industryAnnualB = Math.min(e.gdpB * 0.06, Math.max(0, rawIndustryAnnualB * 0.2));

  // Trade treaty bonus & obligations (capped so signing many treaties never breaks GDP scale)
  let treatyNetB = 0;
  let treatyAnnualObligationB = 0;
  if (state) {
    for (const t of state.treaties) {
      if (t.status !== 'active' || !t.parties.includes(country.id)) continue;
      if (t.type === 'trade' || t.type === 'investment' || t.type === 'strategic_partnership') {
        treatyNetB += e.gdpB * 0.003;
      }
      if (t.proposedBy === country.id) {
        treatyAnnualObligationB += t.financialObligationB;
      } else {
        treatyAnnualObligationB -= t.financialObligationB;
      }
    }
  }
  treatyNetB = Math.min(e.gdpB * 0.03, treatyNetB);
  treatyAnnualObligationB = clamp(treatyAnnualObligationB, -e.gdpB * 0.02, e.gdpB * 0.02);

  const rawRevenueB =
    baseTaxRev +
    resourceNetB +
    industryAnnualB +
    treatyNetB +
    (treatyAnnualObligationB < 0 ? Math.abs(treatyAnnualObligationB) : 0);

  // Realistic sovereign government revenue band: 10% - 34% of GDP
  const minRevB = Math.max(0.4, e.gdpB * 0.10);
  const maxRevB = Math.max(0.6, e.gdpB * 0.34);
  e.annualRevenueB = Number(clamp(rawRevenueB, minRevB, maxRevB).toFixed(2));

  // Expenses: blended sovereign bond coupon + core public payroll + military + subsidies + research + treaties
  const effectiveDebtRate = getEffectiveDebtRatePct(e.interestRatePct);
  const interestAnnualB = e.debtB * (effectiveDebtRate / 100);
  const milOpexAnnualB = (country.military.equipment.reduce((s, u) => s + u.quantity * u.monthlyOpCostM, 0) * 12) / 1000;
  const basesAnnualB = ((country.military.bases ?? []).reduce((s, b) => s + b.monthlyCostM, 0) * 12) / 1000;
  const fleetsAnnualB = ((country.military.fleets ?? []).reduce((s, f) => s + f.monthlyCostM, 0) * 12) / 1000;
  const programsAnnualB = ((e.activePrograms ?? []).reduce((s, pid) => {
    const p = STRATEGIC_PROGRAMS.find((x) => x.id === pid);
    return s + (p ? p.monthlyUpkeepM : 0);
  }, 0) * 12) / 1000;
  const milPersonnelAnnualB = country.military.activePersonnelK * (e.gdpPerCapita / 100000) * 0.12;
  const researchAnnualB = (Object.values(country.research).reduce((s, t) => s + (t.researching ? t.monthlyFundingM : t.monthlyFundingM * 0.25), 0) * 12) / 1000;
  const subsidyActive = country.government.laws.some((l) => l.id.endsWith('_subsidies') && l.active);
  const subsidyCost = subsidyActive ? e.gdpB * 0.018 : 0;

  const baseProgramSpend = e.gdpB * 0.115 + e.annualRevenueB * 0.32;
  const rawExpenseB =
    baseProgramSpend +
    interestAnnualB +
    milOpexAnnualB +
    basesAnnualB +
    fleetsAnnualB +
    programsAnnualB +
    milPersonnelAnnualB +
    researchAnnualB +
    subsidyCost +
    Math.max(0, treatyAnnualObligationB);

  // Realistic sovereign government expenditure band: 11% - 38% of GDP
  const minExpB = Math.max(0.5, e.gdpB * 0.11);
  const maxExpB = Math.max(0.8, e.gdpB * 0.38);
  e.annualExpenseB = Number(clamp(rawExpenseB, minExpB, maxExpB).toFixed(2));

  // Keep exports & imports bounded relative to GDP
  clampTradeToGdp(country);

  // Sync ministry annual budgets from the final capped annual expense
  const totalPct = country.government.ministries.reduce((s, m) => s + m.budgetPct, 0) || 100;
  for (const m of country.government.ministries) {
    m.annualBudgetB = Number(((e.annualExpenseB * (m.budgetPct / totalPct))).toFixed(2));
  }

  e.monthlyBalanceB = Number(((e.annualRevenueB - e.annualExpenseB) / 12).toFixed(2));
}

export function normalizeCampaignEconomy(state: GameState): GameState {
  const next = structuredClone(state);
  for (const c of Object.values(next.countries)) {
    const e = c.economy;
    if (!Number.isFinite(e.gdpB) || e.gdpB <= 0) e.gdpB = 10;
    e.debtB = Number(clamp(Number.isFinite(e.debtB) ? e.debtB : 0, 0, Math.max(5, e.gdpB * 2.6)).toFixed(2));
    if (!Number.isFinite(e.treasuryB) || e.treasuryB < 0) e.treasuryB = 0;
    clampTradeToGdp(c);
    recalcCountryBudget(c, next);
  }
  return next;
}

function getMinistry(country: CountryData, key: MinistryKey) {
  return country.government.ministries.find((m) => m.key === key);
}

function simulateSingleCountryMonth(
  country: CountryData,
  state: GameState,
  isPlayer: boolean,
  turnSeed: number
): void {
  const e = country.economy;
  const p = country.population;
  const g = country.government;

  // 1. Update ministry performance based on budget share & corruption + refund unspent excess above peak cap
  let monthlyMinRefundB = 0;
  const totalPct = g.ministries.reduce((s, m) => s + m.budgetPct, 0) || 100;
  for (const m of g.ministries) {
    const optimalPct = getMinistryOptimalPct(country);
    const targetPerf = clamp(42 + Math.min(m.budgetPct, optimalPct) * 4.5 - g.corruption * 0.25 + (country.research.ai.level * 1.4), 20, 98);
    m.performance = Number((m.performance * 0.8 + targetPerf * 0.2).toFixed(1));
    let refundNoteAr = '';
    let refundNoteEn = '';
    if (m.budgetPct > optimalPct + 0.05) {
      const excessShare = m.budgetPct - optimalPct;
      const excessMonthlyB = (e.annualExpenseB * (excessShare / totalPct)) / 12;
      monthlyMinRefundB += excessMonthlyB;
      refundNoteAr = ` · فائض مُرد $${excessMonthlyB.toFixed(2)}B`;
      refundNoteEn = ` · Refunded $${excessMonthlyB.toFixed(2)}B`;
    }
    m.reportAr = `أداء ${MINISTRY_META[m.key].ar}: ${Math.round(m.performance)}% · الميزانية $${m.annualBudgetB.toFixed(1)} مليار/سنة${refundNoteAr}`;
    m.reportEn = `${MINISTRY_META[m.key].en} efficiency: ${Math.round(m.performance)}% · Budget $${m.annualBudgetB.toFixed(1)}B/yr${refundNoteEn}`;
  }
  e.lastMinistryRefundB = Number(monthlyMinRefundB.toFixed(2));
  if (monthlyMinRefundB > 0) {
    e.treasuryB = Number((e.treasuryB + monthlyMinRefundB).toFixed(2));
    if (isPlayer && monthlyMinRefundB >= 0.05) {
      state.lastMonthlyReportAr.push(`استرداد فائض الوزارات: عاد $${monthlyMinRefundB.toFixed(2)} مليار إلى الخزينة (تم الصرف على قدر الحاجة فقط).`);
      state.lastMonthlyReportEn.push(`Ministry surplus refund: $${monthlyMinRefundB.toFixed(2)}B returned to treasury (spent only what was needed).`);
    }
  }

  // 2. Resource output & reserves
  const energyTechMult = 1 + (country.research.energy.level - 1) * 0.04;
  const agroTechMult = 1 + (country.research.agriculture.level - 1) * 0.05;
  for (const key of Object.keys(country.resources) as ResourceKey[]) {
    const r = country.resources[key];
    const techM = key === 'oil' || key === 'gas' || key === 'coal' ? energyTechMult : key === 'agriculture' ? agroTechMult : 1;
    r.production = Number((r.production * (0.999 + (r.investmentLevel - 5) * 0.0005) * (r.reserves > 20 ? 1 : 0.92)).toFixed(1));
    if (key !== 'water' && key !== 'agriculture' && key !== 'forest') {
      r.reserves = Math.max(0, Number((r.reserves - r.production * 0.04).toFixed(1)));
    }
    if (key === 'oil') r.exportPrice = state.markets.oilPrice;
    if (key === 'gas') r.exportPrice = Number((46 * (state.markets.gasIndex / 100)).toFixed(1));
    if (key === 'gold') r.exportPrice = Number((95 * (state.markets.goldPrice / 2640)).toFixed(1));
    if (key === 'lithium') r.exportPrice = Number((72 * (state.markets.lithiumIndex / 100)).toFixed(1));
    if (key === 'agriculture') r.exportPrice = Number((28 * (state.markets.foodIndex / 100)).toFixed(1));
    // subtle tech effect
    if (rnd(turnSeed + r.investmentLevel) > 0.985 && techM > 1.1) {
      r.production = Number((r.production * 1.005).toFixed(1));
    }
  }

  // 2b. Automated Resource Trading driven by real domestic surplus/deficit AND bilateral country relations
  if (e.autoTradeEnabled === undefined) e.autoTradeEnabled = true;
  if (!e.autoTradeLedger) e.autoTradeLedger = [];
  if (e.autoTradeEnabled) {
    const dateLabel = formatGameDate(state.year, state.month, state.language);
    let autoCashDeltaM = 0;
    let autoExportDeltaM = 0;
    let autoImportDeltaM = 0;
    const newEntries: typeof e.autoTradeLedger = [];
    const otherIds = Object.keys(state.countries).filter((id) => id !== country.id);

    const activeTradePartners = new Set<string>();
    for (const t of state.treaties) {
      if (t.status === 'active' && (t.type === 'trade' || t.type === 'strategic_partnership') && t.parties.includes(country.id)) {
        const oid = t.parties.find((pId) => pId !== country.id);
        if (oid) activeTradePartners.add(oid);
      }
    }

    const pickPartner = (resKey: ResourceKey, mode: 'sell' | 'buy') => {
      let best: { id: string; rel: number; hasTreaty: boolean; score: number } | null = null;
      for (const oid of otherIds) {
        const other = state.countries[oid];
        const rel = state.relations[country.id]?.[oid] ?? 0;
        if (rel < -15) continue; // Embargo hostile nations
        const atWar = state.conflicts.some(
          (c) =>
            c.status === 'active_war' &&
            ((c.attackerId === country.id && c.defenderId === oid) || (c.attackerId === oid && c.defenderId === country.id))
        );
        if (atWar) continue;
        const otherNet = other.resources[resKey].production - other.resources[resKey].consumption;
        const complementary = mode === 'sell' ? otherNet < 0 : otherNet > 0;
        const hasTreaty = activeTradePartners.has(oid);
        const score = rel + (complementary ? 25 : 0) + (hasTreaty ? 18 : 0);
        if (!best || score > best.score) {
          best = { id: oid, rel, hasTreaty, score };
        }
      }
      return best;
    };

    for (const key of Object.keys(country.resources) as ResourceKey[]) {
      const r = country.resources[key];
      const net = r.production - r.consumption;
      if (Math.abs(net) < 0.5) continue;
      const units = Number(Math.min(Math.abs(net), 25).toFixed(1));
      const mode: 'sell' | 'buy' = net > 0.5 ? 'sell' : 'buy';
      const partner = pickPartner(key, mode);
      if (!partner) continue;

      const unitBaseM = Math.max(1, r.exportPrice);
      let priceMult = 1;
      if (mode === 'sell') {
        priceMult = partner.rel >= 60 ? 1.10 : partner.rel >= 25 ? 1.05 : partner.rel < 0 ? 0.94 : 1.0;
        if (partner.hasTreaty) priceMult += 0.04;
      } else {
        priceMult = partner.rel >= 60 ? 0.88 : partner.rel >= 25 ? 0.94 : partner.rel < 0 ? 1.12 : 1.0;
        if (partner.hasTreaty) priceMult -= 0.04;
      }
      priceMult = Number(clamp(priceMult, 0.78, 1.25).toFixed(2));
      const valueM = Number((units * unitBaseM * priceMult).toFixed(1));
      const pName = state.countries[partner.id];

      if (mode === 'sell') {
        autoExportDeltaM += valueM;
        autoCashDeltaM += valueM * 0.08;
        newEntries.push({
          id: `at_s_${state.turn}_${country.id}_${key}`,
          turn: state.turn,
          dateLabel,
          resourceKey: key,
          action: 'sell',
          units,
          valueM,
          counterpartId: partner.id,
          relationScore: partner.rel,
          priceMultiplier: priceMult,
          noteAr: partner.hasTreaty ? `اتفاقية تجارية · ${pName.nameAr}` : `علاقة ${partner.rel >= 60 ? 'حليف' : partner.rel >= 25 ? 'صديقة' : 'محايدة'}`,
          noteEn: partner.hasTreaty ? `Trade Pact · ${pName.nameEn}` : `Rel ${partner.rel >= 0 ? `+${partner.rel}` : partner.rel}`,
        });
      } else {
        autoImportDeltaM += valueM;
        if (e.treasuryB * 1000 > valueM * 0.1) {
          autoCashDeltaM -= valueM * 0.08;
        }
        newEntries.push({
          id: `at_b_${state.turn}_${country.id}_${key}`,
          turn: state.turn,
          dateLabel,
          resourceKey: key,
          action: 'buy',
          units,
          valueM,
          counterpartId: partner.id,
          relationScore: partner.rel,
          priceMultiplier: priceMult,
          noteAr: partner.hasTreaty ? `اتفاقية تجارية · ${pName.nameAr}` : `علاقة ${partner.rel >= 60 ? 'حليف' : partner.rel >= 25 ? 'صديقة' : 'محايدة'}`,
          noteEn: partner.hasTreaty ? `Trade Pact · ${pName.nameEn}` : `Rel ${partner.rel >= 0 ? `+${partner.rel}` : partner.rel}`,
        });
      }

      // Steady trade gently nudges bilateral trust
      if (state.turn % 4 === 0 && isPlayer && partner.rel >= 0 && partner.rel < 95) {
        state.relations[country.id][partner.id] = clamp(partner.rel + 1, -100, 100);
        state.relations[partner.id][country.id] = state.relations[country.id][partner.id];
      }
    }

    if (newEntries.length > 0) {
      newEntries.sort((a, b) => b.valueM - a.valueM);
      e.autoTradeLedger = [...newEntries.slice(0, isPlayer ? 8 : 2), ...e.autoTradeLedger].slice(0, 40);
      e.treasuryB = Number(Math.max(0, e.treasuryB + autoCashDeltaM / 1000).toFixed(2));
      const exportNudgeB = Math.min(e.gdpB * 0.0015, ((autoExportDeltaM * 12) / 1000) * 0.004);
      const importNudgeB = Math.min(e.gdpB * 0.0015, ((autoImportDeltaM * 12) / 1000) * 0.004);
      e.exportsB = Number((e.exportsB + exportNudgeB * 0.2).toFixed(1));
      e.importsB = Number((e.importsB + importNudgeB * 0.2).toFixed(1));
      clampTradeToGdp(country);
    }
  }

  // 3. Industry monthly update
  const mfgTech = 1 + (country.research.manufacturing.level - 1) * 0.045;
  for (const f of country.industries) {
    // Resource-linked factories scale gently with real resource output
    let resFactor = 1;
    if (f.requiredResource && country.resources[f.requiredResource]) {
      const r = country.resources[f.requiredResource];
      resFactor = r.production > 0.2 ? clamp(0.85 + r.production / 60, 0.75, 1.25) : 0.4;
    }
    const targetCap = clamp(55 + (e.consumerDemandIndex / 200) * 35 + (f.maintenancePct - 70) * 0.35, 30, 99);
    f.capacityPct = Number((f.capacityPct * 0.85 + targetCap * 0.15).toFixed(1));
    f.monthlyOutputM = Math.round(f.facilities * 65 * mfgTech * resFactor * (f.capacityPct / 75));
  }

  // 3b. Active Strategic Programs (20 realistic statecraft reforms)
  const programs = e.activePrograms ?? [];
  let progGrowthBonus = 0;
  let progInfTrim = 0;
  let progUnempTrim = 0;
  for (const pid of programs) {
    switch (pid) {
      case 'prog_swf': {
        e.sovereignFundB = Number(((e.sovereignFundB ?? 0) * (1 + 0.05 / 12)).toFixed(2));
        if (e.monthlyBalanceB > 0.3) {
          const alloc = Math.min(0.15, e.monthlyBalanceB * 0.1);
          e.sovereignFundB = Number((e.sovereignFundB + alloc).toFixed(2));
          e.treasuryB = Number(Math.max(0, e.treasuryB - alloc).toFixed(2));
        }
        break;
      }
      case 'prog_cb_anchor': progInfTrim += 0.35; break;
      case 'prog_ppp': progGrowthBonus += 0.45; break;
      case 'prog_rail': e.infrastructureIndex = Number(clamp(e.infrastructureIndex + 0.22, 20, 99).toFixed(1)); break;
      case 'prog_solar':
        e.energyIndex = Number(clamp(e.energyIndex + 0.25, 20, 99).toFixed(1));
        if (country.resources.oil.consumption > 1) {
          country.resources.oil.consumption = Number(Math.max(0.5, country.resources.oil.consumption - 0.05).toFixed(1));
        }
        break;
      case 'prog_grain_res': p.protestRisk = Number(clamp(p.protestRisk - 0.4, 2, 95).toFixed(1)); break;
      case 'prog_ports': e.exportsB = Number((e.exportsB * 1.003).toFixed(1)); break;
      case 'prog_egov': g.corruption = Number(clamp(g.corruption - 0.22, 6, 95).toFixed(1)); break;
      case 'prog_housing': p.housingIndex = Number(clamp(p.housingIndex + 0.28, 20, 99).toFixed(1)); break;
      case 'prog_aml': g.corruption = Number(clamp(g.corruption - 0.15, 6, 95).toFixed(1)); e.investmentIndex = Number(clamp(e.investmentIndex + 0.3, 20, 200).toFixed(1)); break;
      case 'prog_cyber': g.securityIndex = Number(clamp(g.securityIndex + 0.25, 20, 99).toFixed(1)); break;
      case 'prog_tourism': e.currencyReservesB = Number((e.currencyReservesB + 0.08).toFixed(2)); progUnempTrim += 0.04; break;
      case 'prog_vocational': p.educationIndex = Number(clamp(p.educationIndex + 0.22, 20, 99).toFixed(1)); progUnempTrim += 0.08; break;
      case 'prog_dams': country.resources.water.production = Number((country.resources.water.production + 0.15).toFixed(1)); e.agricultureIndex = Number(clamp(e.agricultureIndex + 0.2, 20, 99).toFixed(1)); break;
      case 'prog_bond_refi': if (g.stability > 50 && e.interestRatePct > 2.5) e.interestRatePct = Number(clamp(e.interestRatePct - 0.05, 1, 25).toFixed(2)); break;
      case 'prog_culture':
        if (state.turn % 3 === 0 && isPlayer) {
          for (const oid of Object.keys(state.countries)) {
            if (oid === country.id) continue;
            state.relations[country.id][oid] = clamp((state.relations[country.id][oid] ?? 0) + 1, -100, 100);
            state.relations[oid][country.id] = state.relations[country.id][oid];
          }
        }
        break;
      case 'prog_disaster': g.stability = Number(clamp(g.stability + 0.18, 10, 99).toFixed(1)); break;
      case 'prog_health_uni': p.healthcareIndex = Number(clamp(p.healthcareIndex + 0.28, 20, 99).toFixed(1)); break;
      case 'prog_startups':
        if (country.research.ai.level < 10) country.research.ai.progress = Number(Math.min(99, country.research.ai.progress + 1.8).toFixed(1));
        if (country.research.electronics.level < 10) country.research.electronics.progress = Number(Math.min(99, country.research.electronics.progress + 1.4).toFixed(1));
        break;
      case 'prog_circular':
        if (country.resources.iron.consumption > 1) country.resources.iron.consumption = Number(Math.max(0.5, country.resources.iron.consumption - 0.04).toFixed(1));
        if (country.resources.copper.consumption > 1) country.resources.copper.consumption = Number(Math.max(0.5, country.resources.copper.consumption - 0.03).toFixed(1));
        break;
    }
  }

  // 3c. Deployed Naval Fleets sea presence bonuses
  for (const fleet of country.military.fleets ?? []) {
    const zone = SEA_ZONES.find((z) => z.id === fleet.seaZoneId);
    const val = zone?.tradeValueIdx ?? 7;
    if (fleet.mission === 'escort') {
      e.exportsB = Number((e.exportsB * (1 + val * 0.00025)).toFixed(1));
    } else if (fleet.mission === 'deterrence') {
      g.securityIndex = Number(clamp(g.securityIndex + 0.06, 20, 99).toFixed(1));
    }
    country.military.readiness = Number(clamp(country.military.readiness + 0.04, 25, 100).toFixed(1));
  }

  // 4. Budget & finances
  recalcCountryBudget(country, state);

  const warCostActive = state.conflicts
    .filter((c) => c.status === 'active_war' && (c.attackerId === country.id || c.defenderId === country.id))
    .length * (e.gdpB * 0.004 + 0.15);

  const netCash = e.monthlyBalanceB - warCostActive;
  e.treasuryB = Number((e.treasuryB + netCash).toFixed(2));
  if (e.treasuryB < 0) {
    // Finance deficit through public debt (capped realistically at 260% of GDP)
    e.debtB = Number(Math.min(Math.max(5, e.gdpB * 2.6), e.debtB + Math.abs(e.treasuryB)).toFixed(2));
    e.treasuryB = 0;
  } else if (netCash > 0.2 && e.debtB > e.gdpB * 0.55) {
    const paydown = Math.min(e.debtB, netCash * 0.25);
    e.debtB = Number((e.debtB - paydown).toFixed(2));
    e.treasuryB = Number((e.treasuryB - paydown).toFixed(2));
  }
  e.currencyReservesB = Number(Math.max(0.5, e.treasuryB * 1.35 + (e.exportsB - e.importsB) * 0.05).toFixed(2));

  // 5. GDP growth, inflation, unemployment
  const eduPerf = getMinistry(country, 'education')?.performance ?? 60;
  const indPerf = getMinistry(country, 'industry')?.performance ?? 60;
  const trPerf = getMinistry(country, 'transport')?.performance ?? 60;
  const lawGrowth = g.laws.filter((l) => l.active).reduce((a, l) => a + (l.effects.gdpGrowth ?? 0), 0);
  const taxDrag = (e.corporateTaxPct + e.incomeTaxPct - 35) * -0.04;
  const debtRatio = e.debtB / Math.max(1, e.gdpB);
  const debtPenalty = debtRatio > 1.1 ? -0.9 : debtRatio > 0.85 ? -0.35 : 0;
  const warPenalty = warCostActive > 0 ? -1.8 : 0;
  const strikePenalty = p.strikeActive ? -0.9 : 0;
  const techBonus = (country.research.ai.level + country.research.manufacturing.level) * 0.12;
  const treatyTradeBonus = state.treaties.filter((t) => t.status === 'active' && t.parties.includes(country.id) && (t.type === 'trade' || t.type === 'investment')).length * 0.18;

  const targetGrowth = clamp(
    1.2 + (indPerf - 50) * 0.03 + (eduPerf - 50) * 0.02 + (trPerf - 50) * 0.02 + lawGrowth + progGrowthBonus + taxDrag + debtPenalty + warPenalty + strikePenalty + techBonus + treatyTradeBonus + (rnd(turnSeed + e.gdpB) - 0.5) * 0.6,
    -5.0,
    9.5
  );
  e.gdpGrowthPct = Number((e.gdpGrowthPct * 0.78 + targetGrowth * 0.22).toFixed(2));
  const monthlyGrowth = e.gdpGrowthPct / 12 / 100;
  e.gdpB = Number(Math.max(1, e.gdpB * (1 + monthlyGrowth)).toFixed(2));

  // Inflation dynamics (responds to central bank rate too)
  const oilEffect = (state.markets.oilPrice - 78) * 0.03;
  const deficitPush = e.monthlyBalanceB < -0.5 ? Math.min(2.0, Math.abs(e.monthlyBalanceB) * 0.15) : -0.1;
  const cbAnchor = (e.interestRatePct - 5.5) * -0.22;
  const targetInf = clamp(e.inflationPct * 0.88 + (2.5 + oilEffect + deficitPush + cbAnchor - progInfTrim + (warCostActive > 0 ? 1.8 : 0)) * 0.12, 0.2, 65);
  e.inflationPct = Number(targetInf.toFixed(2));

  // Unemployment dynamics
  const unempShift = (e.gdpGrowthPct > 3.5 ? -0.12 : e.gdpGrowthPct < 1.5 ? 0.15 : 0) - progUnempTrim;
  e.unemploymentPct = Number(clamp(e.unemploymentPct + unempShift, 0.3, 42).toFixed(2));
  p.employmentPct = Number((100 - e.unemploymentPct).toFixed(1));

  // Exchange rate gentle drift from inflation & reserves
  const fxFactor = 1 + Math.max(-0.01, Math.min(0.02, (e.inflationPct - 4) * 0.0007));
  e.exchangeRateToUSD = Number((e.exchangeRateToUSD * fxFactor).toFixed(2));

  // Indices
  e.gdpPerCapita = Math.round((e.gdpB * 1000) / Math.max(0.1, p.totalM));
  e.infrastructureIndex = Number(clamp(e.infrastructureIndex + (trPerf - 58) * 0.02, 20, 99).toFixed(1));
  e.industrialOutputIndex = Number(clamp(e.industrialOutputIndex + (indPerf - 55) * 0.05, 30, 200).toFixed(1));
  e.consumerDemandIndex = Number(clamp(50 + p.satisfaction * 0.8 - e.inflationPct * 0.5, 25, 200).toFixed(1));
  e.investmentIndex = Number(clamp(40 + g.stability * 0.7 - g.corruption * 0.25 + (e.gdpGrowthPct * 4), 20, 200).toFixed(1));
  e.productivityIndex = Number(clamp(45 + country.research.ai.level * 5 + country.research.manufacturing.level * 4 + p.educationIndex * 0.4, 30, 200).toFixed(1));

  // Exports/imports respond to growth, tariffs, and trade treaties within realistic GDP bounds
  const treatyTradeMult = 1 + Math.min(0.25, treatyTradeBonus * 0.06);
  e.exportsB = Number((e.exportsB * (1 + monthlyGrowth * 0.85) * (treatyTradeMult > 1 ? 1.002 : 1)).toFixed(1));
  e.importsB = Number((e.importsB * (1 + monthlyGrowth * 0.75 - (e.tariffPct > 15 ? 0.002 : 0))).toFixed(1));
  clampTradeToGdp(country);

  // 6. Population & Society
  const natGrowthRate = (p.birthRatePer1000 - p.deathRatePer1000) / 1000 / 12;
  const migrationMonthlyM = (p.netMigrationK / 1000) / 12;
  p.totalM = Number(Math.max(0.3, p.totalM * (1 + natGrowthRate) + migrationMonthlyM).toFixed(2));

  const healthPerf = getMinistry(country, 'health')?.performance ?? 60;
  const housingPerf = getMinistry(country, 'housing')?.performance ?? 60;
  p.healthcareIndex = Number(clamp(p.healthcareIndex + (healthPerf - 60) * 0.025 + country.research.medicine.level * 0.02, 20, 99).toFixed(1));
  p.educationIndex = Number(clamp(p.educationIndex + (eduPerf - 60) * 0.025, 20, 99).toFixed(1));
  p.housingIndex = Number(clamp(p.housingIndex + (housingPerf - 60) * 0.02, 20, 99).toFixed(1));
  p.livingStandard = Number(clamp((p.healthcareIndex + p.educationIndex + p.housingIndex + Math.min(100, e.gdpPerCapita / 350)) / 4, 15, 99).toFixed(1));
  p.povertyPct = Number(clamp(100 - p.livingStandard * 1.12, 2, 75).toFixed(1));

  const targetSat = clamp(
    p.livingStandard * 0.58 + (100 - e.unemploymentPct * 1.8) * 0.25 - e.inflationPct * 0.45 - (warCostActive > 0 ? 12 : 0) + (g.laws.some((l) => l.id.endsWith('_subsidies') && l.active) ? 5 : 0),
    10,
    98
  );
  p.satisfaction = Number((p.satisfaction * 0.85 + targetSat * 0.15).toFixed(1));
  p.protestRisk = Number(clamp(100 - p.satisfaction - g.securityIndex * 0.15, 2, 95).toFixed(1));
  p.strikeActive = p.protestRisk > 68 && rnd(turnSeed + p.protestRisk) > 0.65;

  // 7. Government stability, approval, corruption, elections
  const intPerf = getMinistry(country, 'interior')?.performance ?? 60;
  const lawAntiCorr = g.laws.some((l) => l.id.endsWith('_anticorruption') && l.active);
  g.corruption = Number(clamp(g.corruption + (lawAntiCorr ? -0.18 : 0.03), 8, 95).toFixed(1));
  g.securityIndex = Number(clamp(g.securityIndex * 0.9 + (intPerf * 0.65 + g.stability * 0.35) * 0.1, 20, 99).toFixed(1));

  const targetApproval = clamp(p.satisfaction * 0.72 + (e.gdpGrowthPct * 3) + 12 - (e.inflationPct * 0.35), 12, 95);
  g.approval = Number((g.approval * 0.84 + targetApproval * 0.16).toFixed(1));

  const targetStability = clamp(g.approval * 0.45 + g.securityIndex * 0.4 + (100 - g.corruption) * 0.2 - (p.strikeActive ? 8 : 0) - (warCostActive > 0 ? 10 : 0), 10, 98);
  g.stability = Number((g.stability * 0.88 + targetStability * 0.12).toFixed(1));

  if (g.nextElectionMonths > 0) {
    g.nextElectionMonths -= 1;
    if (g.nextElectionMonths === 0) {
      g.nextElectionMonths = 48;
      // Refresh party seats around approval
      const govSupport = clamp(Math.round(g.approval * 0.7), 22, 65);
      if (g.parties.length >= 4) {
        g.parties[0].seatsPct = govSupport;
        g.parties[1].seatsPct = Math.round((100 - govSupport) * 0.38);
        g.parties[2].seatsPct = Math.round((100 - govSupport) * 0.36);
        g.parties[3].seatsPct = 100 - g.parties[0].seatsPct - g.parties[1].seatsPct - g.parties[2].seatsPct;
      }
      if (isPlayer) {
        state.events.unshift({
          id: `evt_elec_${state.turn}_${country.id}`,
          turn: state.turn,
          dateLabel: formatGameDate(state.year, state.month, state.language),
          category: 'political',
          severity: g.approval < 40 ? 'warning' : 'info',
          titleAr: `نتائج الانتخابات الوطنية في ${country.nameAr}`,
          titleEn: `National Election Results in ${country.nameEn}`,
          bodyAr: g.approval >= 45
            ? `احتفظ الائتلاف الحاكم بثقة الناخبين بنسبة تمثيل ${govSupport}% بدعم من استقرار الأداء الحكومي.`
            : `أظهرت الانتخابات تراجعاً في مقاعد الائتلاف إلى ${govSupport}% وسط مطالبات بتحسين المعيشة.`,
          bodyEn: g.approval >= 45
            ? `The governing coalition retained confidence with ${govSupport}% of parliament seats.`
            : `Election results lowered governing seats to ${govSupport}% amid living-cost pressures.`,
          countryId: country.id,
          resolved: true,
        });
      }
    }
  }

  // 8. Research progression
  const techMinistryPerf = getMinistry(country, 'technology')?.performance ?? 60;
  for (const key of Object.keys(country.research) as TechBranchKey[]) {
    const node = country.research[key];
    if (!node.researching || node.level >= 10) continue;
    const gain = (node.monthlyFundingM / (45 + node.level * 28)) * (0.65 + node.institutions * 0.1) * (0.75 + techMinistryPerf / 200);
    node.progress = Number((node.progress + Math.max(0.8, Math.min(28, gain * 8))).toFixed(1));
    if (node.progress >= 100) {
      node.progress = 0;
      node.level += 1;
      if (isPlayer) {
        state.lastMonthlyReportAr.push(`إنجاز علمي: ارتفع مستوى ${key} إلى المستوى ${node.level}.`);
        state.lastMonthlyReportEn.push(`Research breakthrough: ${key} advanced to Level ${node.level}.`);
      }
    }
  }

  // 9. Military procurement & readiness
  const defPerf = getMinistry(country, 'defense')?.performance ?? 60;
  country.military.readiness = Number(
    clamp(country.military.readiness * 0.88 + (defPerf * 0.65 + country.military.trainingLevel * 0.35 + (country.military.mobilized ? 15 : 0)) * 0.12, 25, 100).toFixed(1)
  );
  const completed: string[] = [];
  for (const item of country.military.procurementQueue) {
    item.monthsRemaining -= 1;
    if (item.monthsRemaining <= 0) {
      completed.push(item.id);
      const recipient =
        item.recipientCountryId && state.countries[item.recipientCountryId]
          ? state.countries[item.recipientCountryId]
          : country;
      addUnitOrIncrement(state, recipient, item);
      if (isPlayer) {
        if (recipient.id !== country.id) {
          state.lastMonthlyReportAr.push(`تم تسليم شحنة الدعم العسكري الممولة إلى ${recipient.nameAr}: ${item.quantity} × ${item.name}.`);
          state.lastMonthlyReportEn.push(`Delivered funded proxy arms to ${recipient.nameEn}: ${item.quantity} × ${item.name}.`);
        } else {
          state.lastMonthlyReportAr.push(`تم استلام دفعة عسكرية: ${item.quantity} × ${item.name}.`);
          state.lastMonthlyReportEn.push(`Delivered military order: ${item.quantity} × ${item.name}.`);
        }
      }
    }
  }
  country.military.procurementQueue = country.military.procurementQueue.filter((q) => !completed.includes(q.id));

  // 10. Autonomous RATIONAL AI country decisions (fiscal discipline, priority fit, zero cheating!)
  if (!isPlayer) {
    const debtRatioAI = e.debtB / Math.max(1, e.gdpB);
    const reserveHealthy = e.treasuryB > Math.max(4, e.gdpB * 0.035) && debtRatioAI < 0.78 && e.inflationPct < 14;

    // Smart priority-matched industrial investment (only if keeping 2x safety buffer)
    if (reserveHealthy && rnd(turnSeed + e.treasuryB) > 0.89) {
      const prefCats: Record<CountryData['aiPolicyPriority'], string[]> = {
        energy: ['energy', 'petrochem'],
        tech: ['tech', 'heavy'],
        trade: ['consumer', 'heavy', 'agro'],
        defense: ['defense', 'heavy', 'tech'],
        growth: ['heavy', 'consumer', 'energy'],
        stability: ['agro', 'consumer', 'energy'],
      };
      const prefs = prefCats[country.aiPolicyPriority] ?? ['heavy'];
      const targetFactory =
        country.industries.find((f) => prefs.includes(f.category) && e.treasuryB >= f.buildCostB * 2.2) ??
        country.industries.find((f) => e.treasuryB >= f.buildCostB * 2.5);
      if (targetFactory && e.treasuryB >= targetFactory.buildCostB * 2.2) {
        e.treasuryB = Number((e.treasuryB - targetFactory.buildCostB).toFixed(2));
        targetFactory.facilities += 1;
        targetFactory.workersK += 12;
        targetFactory.monthlyOutputM = Math.round(targetFactory.monthlyOutputM * 1.16);
      }
    }

    // High inflation response: prudent monetary policy
    if (e.inflationPct > 16 && e.interestRatePct < 14) {
      e.interestRatePct = Number((e.interestRatePct + 0.25).toFixed(2));
    } else if (e.inflationPct < 3.5 && e.interestRatePct > 3.5) {
      e.interestRatePct = Number((e.interestRatePct - 0.1).toFixed(2));
    }

    // Low stability response: shift spending smoothly toward health/interior
    if (g.stability < 48) {
      const health = getMinistry(country, 'health');
      const def = getMinistry(country, 'defense');
      if (health && def && def.budgetPct > 8) {
        def.budgetPct -= 0.5;
        health.budgetPct += 0.5;
      }
    }

    // Rational defense procurement capped at 18% of liquid treasury, varied across modern systems
    if (
      reserveHealthy &&
      (country.aiPolicyPriority === 'defense' || country.military.readiness < 62 || rnd(turnSeed + 23) > 0.7) &&
      country.military.procurementQueue.length === 0 &&
      rnd(turnSeed + 9) > 0.86
    ) {
      const maxSpendM = e.treasuryB * 1000 * 0.16;
      const pool = EQUIPMENT_CATALOG.filter(
        (cat) =>
          cat.manufacturerCountry !== 'Domestic' &&
          cat.id !== 'n_carrier' &&
          cat.unitCostM * 1.15 <= maxSpendM &&
          cat.unitCostM >= (e.gdpB > 600 ? 15 : e.gdpB > 120 ? 5 : 1.5) &&
          !(country.unSanctions?.active && country.unSanctions.level >= 2)
      );
      if (pool.length > 0) {
        const pickIdx = Math.floor(rnd(turnSeed + country.economy.gdpB + 41) * pool.length) % pool.length;
        const chosen = pool[pickIdx];
        const maxQty = Math.max(1, Math.min(chosen.branch === 'naval' ? 2 : chosen.unitCostM < 15 ? 24 : 8, Math.floor(maxSpendM / (chosen.unitCostM * 1.15))));
        const qty = Math.max(1, Math.min(maxQty, chosen.branch === 'naval' ? 1 : chosen.unitCostM < 15 ? Math.max(4, Math.floor(maxQty * 0.5)) : Math.max(2, Math.floor(maxQty * 0.6))));
        const baseM = chosen.unitCostM * qty;
        const sparesM = baseM * 0.1;
        const trainM = baseM * 0.05;
        const totalM = Number((baseM + sparesM + trainM).toFixed(1));
        const totalB = Number((totalM / 1000).toFixed(2));
        const lead = chosen.leadMonths ?? (chosen.branch === 'naval' ? 9 : chosen.branch === 'air' ? 6 : 4);
        const mappedSellerId = ARMS_SUPPLIER_COUNTRY_MAP[chosen.manufacturerCountry] ?? undefined;
        const sellerObj = mappedSellerId ? state.countries[mappedSellerId] : undefined;
        e.treasuryB = Number((e.treasuryB - totalB).toFixed(2));
        if (sellerObj) {
          sellerObj.economy.treasuryB = Number((sellerObj.economy.treasuryB + totalB).toFixed(2));
        }
        const deliveryDateLabel = computeDeliveryDateLabel(state.year, state.month, lead, state.language);
        country.military.procurementQueue.push({
          id: `ai_proc_${country.id}_${state.turn}`,
          equipmentId: chosen.id,
          name: chosen.name,
          quantity: qty,
          monthsRemaining: lead,
          leadMonthsTotal: lead,
          costM: totalM,
          unitCostM: chosen.unitCostM,
          sparesCostM: Number(sparesM.toFixed(1)),
          trainingCostM: Number(trainM.toFixed(1)),
          supplier: chosen.manufacturerCountry,
          deliveryDateLabel,
        });
        const sellerNameAr = sellerObj ? sellerObj.nameAr : chosen.manufacturerCountry;
        const sellerNameEn = sellerObj ? sellerObj.nameEn : chosen.manufacturerCountry;
        const catKey = classifyDealCategory(chosen.branch, chosen.category, totalB);
        pushArmsDealRecord(state, {
          id: `ad_ai_${state.turn}_${country.id}_${chosen.id}`,
          turn: state.turn,
          dateLabel: formatGameDate(state.year, state.month, state.language),
          buyerId: country.id,
          sellerId: sellerObj?.id,
          sellerNameAr,
          sellerNameEn,
          valueB: totalB,
          paymentMode: totalB >= 8 ? 'installments' : 'lump_sum',
          source: 'ai',
          category: catKey,
          headlineAr: `${country.nameAr} تتعاقد على ${qty} × ${chosen.name} بقيمة $${totalB >= 1 ? totalB.toFixed(2) + 'B' : Math.round(totalM) + 'M'}`,
          headlineEn: `${country.nameEn} Orders ${qty} × ${chosen.name} ($${totalB >= 1 ? totalB.toFixed(2) + 'B' : Math.round(totalM) + 'M'})`,
          summaryAr: `صفقة تسليح جديدة أبرمتها ${country.nameAr} مع ${sellerNameAr} لتعزيز قدرات (${chosen.categoryAr}) مع تسليم مقرر في ${deliveryDateLabel} (${lead} أشهر) شاملاً قطع الغيار والتدريب.`,
          summaryEn: `New procurement agreement between ${country.nameEn} and ${sellerNameEn} upgrading ${chosen.category} capability (delivery ${deliveryDateLabel}, ${lead}m incl. spares & training).`,
          items: [{ equipmentId: chosen.id, name: chosen.name, branch: chosen.branch, quantity: qty, totalCostM: totalM }],
          leadMonths: lead,
          deliveryDateLabel,
          status: 'active',
          featured: totalB >= 2.5,
        });
      }
    }

    // Rational AI bilateral project initiation with trusted partners (no spam, max 3 active AI projects globally)
    const activeProjs = state.bilateralProjects?.filter((bp) => bp.status === 'active') ?? [];
    if (
      reserveHealthy &&
      e.gdpB > 80 &&
      activeProjs.length < 4 &&
      rnd(turnSeed + 37) > 0.975 &&
      !activeProjs.some((bp) => bp.parties.includes(country.id))
    ) {
      const partnerId = Object.keys(state.countries).find((oid) => {
        if (oid === country.id) return false;
        const rel = state.relations[country.id]?.[oid] ?? 0;
        const other = state.countries[oid];
        return rel >= 48 && other.economy.gdpB > 60 && !activeProjs.some((bp) => bp.parties.includes(oid));
      });
      if (partnerId) {
        const partner = state.countries[partnerId];
        const costB = Number(clamp(Math.min(e.gdpB, partner.economy.gdpB) * 0.004, 0.6, 3.2).toFixed(2));
        if (e.treasuryB >= costB * 2.5) {
          const cat: BilateralProject['category'] =
            country.aiPolicyPriority === 'energy' ? 'energy' : country.aiPolicyPriority === 'tech' ? 'tech' : 'port';
          const proj: BilateralProject = {
            id: `bp_ai_${state.turn}_${country.id}_${partnerId}`,
            titleAr: cat === 'energy' ? `ممر طاقة مشترك: ${country.nameAr} – ${partner.nameAr}` : cat === 'tech' ? `مركز تقني مشترك: ${country.nameAr} – ${partner.nameAr}` : `تطوير موانئ وتجارة: ${country.nameAr} – ${partner.nameAr}`,
            titleEn: cat === 'energy' ? `Joint Energy Corridor: ${country.nameEn} – ${partner.nameEn}` : cat === 'tech' ? `Joint Tech Hub: ${country.nameEn} – ${partner.nameEn}` : `Joint Port Corridor: ${country.nameEn} – ${partner.nameEn}`,
            category: cat,
            parties: [country.id, partnerId],
            initiatedBy: country.id,
            source: 'ai',
            totalCostB: costB,
            paidSoFarB: Number((costB * 0.15).toFixed(2)),
            monthlyCostB: Number(((costB * 0.85) / 10).toFixed(2)),
            expectedAnnualBenefitB: Number((costB * 0.24).toFixed(2)),
            durationMonths: 10,
            elapsedMonths: 0,
            status: 'active',
            startedTurn: state.turn,
            rewardSummaryAr: `+نمو اقتصادي و+${cat === 'energy' ? 'طاقة' : cat === 'tech' ? 'بحث تقني' : 'صادرات'} وعلاقات +5`,
            rewardSummaryEn: `+GDP growth, +${cat} boost, +5 relations`,
          };
          e.treasuryB = Number((e.treasuryB - proj.paidSoFarB).toFixed(2));
          state.bilateralProjects = [proj, ...(state.bilateralProjects ?? [])].slice(0, 24);
          if (partnerId === state.playerCountryId) {
            state.lastMonthlyReportAr.push(`أطلقت ${country.nameAr} مشروعاً ثنائياً مشتركاً معك: ${proj.titleAr} ($${costB}B).`);
            state.lastMonthlyReportEn.push(`${country.nameEn} initiated a joint project with you: ${proj.titleEn} ($${costB}B).`);
          }
        }
      }
    }
  }

  // 11. Append economic history (keep last 24 months)
  const label = `${state.year}-${String(state.month).padStart(2, '0')}`;
  e.history.push({
    turn: state.turn,
    label,
    gdpB: Number(e.gdpB.toFixed(1)),
    treasuryB: Number(e.treasuryB.toFixed(2)),
    debtB: Number(e.debtB.toFixed(2)),
    inflationPct: e.inflationPct,
    stability: g.stability,
    populationM: p.totalM,
  });
  if (e.history.length > 24) {
    e.history.shift();
  }
}

function applyOccupationMonthlyEffects(state: GameState): void {
  for (const country of Object.values(state.countries)) {
    // Monthly UN Sanctions impact
    if (country.unSanctions?.active) {
      const lvl = country.unSanctions.level;
      const drag = lvl === 3 ? 0.008 : lvl === 2 ? 0.004 : 0.0018;
      country.economy.exportsB = Number(Math.max(0.5, country.economy.exportsB * (1 - drag * 2)).toFixed(2));
      country.economy.gdpGrowthPct = Number(clamp(country.economy.gdpGrowthPct - lvl * 0.08, -8, 12).toFixed(2));
      country.economy.inflationPct = Number(clamp(country.economy.inflationPct + lvl * 0.12, 0.5, 45).toFixed(1));
      country.government.stability = Number(clamp(country.government.stability - lvl * 0.25, 8, 99).toFixed(1));
    }

    // Ongoing control benefits & upkeep for overlord
    if (!country.overlordId || !country.controlMode) continue;
    const overlord = state.countries[country.overlordId];
    if (!overlord || overlord.id === country.id) continue;

    if (country.controlMode === 'full_annexation') {
      const upkeepB = Number(clamp(country.economy.gdpB * 0.00055, 0.05, 1.4).toFixed(2));
      const taxTakeB = Number(clamp(country.economy.annualRevenueB * 0.14 / 12, 0.04, 1.8).toFixed(2));
      overlord.economy.treasuryB = Number(Math.max(0, overlord.economy.treasuryB + taxTakeB - upkeepB).toFixed(2));
      // Insurgency risk drains stability slightly over time
      if (state.turn % 3 === 0) {
        overlord.government.stability = Number(clamp(overlord.government.stability - 0.5, 10, 99).toFixed(1));
      }
    } else if (country.controlMode === 'regime_change') {
      const tributeB = Number(clamp(country.economy.annualRevenueB * 0.12 / 12, 0.02, 1.2).toFixed(2));
      overlord.economy.treasuryB = Number((overlord.economy.treasuryB + tributeB).toFixed(2));
      country.economy.treasuryB = Number(Math.max(0, country.economy.treasuryB - tributeB * 0.5).toFixed(2));
      state.relations[overlord.id][country.id] = clamp((state.relations[overlord.id]?.[country.id] ?? 75) + 0.5, -100, 100);
      state.relations[country.id][overlord.id] = state.relations[overlord.id][country.id];
    } else if (country.controlMode === 'resource_seizure') {
      const share = (country.controlResourceSharePct ?? 50) / 100;
      const monthlyResBonusB = Number(
        clamp(
          ((country.resources.oil?.production ?? 0) * state.markets.oilPrice * 0.002 +
            (country.resources.gas?.production ?? 0) * 0.04 +
            (country.resources.gold?.production ?? 0) * 0.06 +
            (country.resources.lithium?.production ?? 0) * 0.04 +
            (country.resources.copper?.production ?? 0) * 0.03) *
            share,
          0.03,
          1.6
        ).toFixed(2)
      );
      overlord.economy.treasuryB = Number((overlord.economy.treasuryB + monthlyResBonusB).toFixed(2));
      const upkeepB = Number((monthlyResBonusB * 0.18).toFixed(2));
      overlord.economy.treasuryB = Number(Math.max(0, overlord.economy.treasuryB - upkeepB).toFixed(2));
    }
  }
}

function chooseAiVictoryControl(state: GameState, victorId: string, loserId: string): OccupationControlMode {
  const victor = state.countries[victorId];
  const loser = state.countries[loserId];
  if (!victor || !loser) return 'reparations_withdrawal';
  const oilDeficit = (victor.resources.oil?.consumption ?? 0) > (victor.resources.oil?.production ?? 0);
  const loserRichRes =
    (loser.resources.oil?.production ?? 0) +
    (loser.resources.gas?.production ?? 0) +
    (loser.resources.gold?.production ?? 0) > 12;
  if (oilDeficit && loserRichRes) return 'resource_seizure';
  if (victor.economy.debtB / Math.max(1, victor.economy.gdpB) > 0.72) return 'reparations_withdrawal';
  if (victor.unSanctions?.active || victor.government.stability < 55) return 'regime_change';
  if (victor.isMajor && loser.economy.gdpB < victor.economy.gdpB * 0.65) return 'full_annexation';
  return 'regime_change';
}

function advanceConflicts(state: GameState): void {
  const weatherOptions: ConflictState['weather'][] = ['clear', 'storm', 'heatwave', 'rain'];
  const dateLabel = formatGameDate(state.year, state.month, state.language);

  for (const conflict of state.conflicts) {
    if (conflict.status !== 'active_war') continue;
    const atk = state.countries[conflict.attackerId];
    const def = state.countries[conflict.defenderId];
    if (!atk || !def) continue;

    // Wait for player's victory settlement choice if pending
    if (conflict.victoryPendingFor === state.playerCountryId) {
      continue;
    }

    conflict.weather = weatherOptions[(state.turn + conflict.startTurn) % weatherOptions.length];
    const terrainMult = conflict.terrain === 'mountain' ? 0.72 : conflict.terrain === 'urban' ? 0.78 : conflict.terrain === 'desert' ? 0.92 : 1.0;
    const weatherMult = conflict.weather === 'storm' ? 0.75 : conflict.weather === 'heatwave' ? 0.88 : 1.0;

    // UN peacekeeping intervention weakens unauthorized aggressor
    const unPeacekeepingPenalty =
      conflict.unMandateStatus === 'condemned' && (conflict.unEscalationMonths ?? 0) >= 6 ? 0.82 : 1.0;
    const unDefenderAid =
      conflict.unMandateStatus === 'condemned' && (conflict.unEscalationMonths ?? 0) >= 6 ? 1.15 : 1.0;

    const atkPower =
      calculateMilitaryPower(atk) *
      (conflict.supplyLevelAttacker / 100) *
      terrainMult *
      weatherMult *
      unPeacekeepingPenalty;
    const defPower = calculateMilitaryPower(def) * (conflict.supplyLevelDefender / 100) * unDefenderAid;
    const ratio = atkPower / Math.max(1, atkPower + defPower);

    const deltaFront = (ratio - 0.5) * 14;
    conflict.frontControlPct = Number(clamp(conflict.frontControlPct + deltaFront, 0, 100).toFixed(1));

    const atkLoss = Math.round(140 + (1 - ratio) * 420);
    const defLoss = Math.round(140 + ratio * 420);
    conflict.attackerLosses += atkLoss;
    conflict.defenderLosses += defLoss;
    const atkCost = Number((atk.economy.gdpB * 0.004 + 0.12).toFixed(2));
    const defCost = Number((def.economy.gdpB * 0.0038 + 0.1).toFixed(2));
    conflict.attackerCostB = Number((conflict.attackerCostB + atkCost).toFixed(2));
    conflict.defenderCostB = Number((conflict.defenderCostB + defCost).toFixed(2));

    // Consume ammunition stockpile and degrade equipment maintenance during active combat
    const atkAmmo = ensureAmmoInitialized(atk);
    const defAmmo = ensureAmmoInitialized(def);
    const atkBurn = Math.max(1200, Math.round(atk.military.activePersonnelK * 28));
    const defBurn = Math.max(1000, Math.round(def.military.activePersonnelK * 24));
    atk.military.ammoStock = Math.max(0, atkAmmo.stock - atkBurn);
    def.military.ammoStock = Math.max(0, defAmmo.stock - defBurn);
    for (const u of atk.military.equipment) {
      if (u.status === 'active') u.maintenancePct = Number(clamp(u.maintenancePct - 0.9, 35, 100).toFixed(1));
    }
    for (const u of def.military.equipment) {
      if (u.status === 'active') u.maintenancePct = Number(clamp(u.maintenancePct - 0.75, 35, 100).toFixed(1));
    }

    conflict.supplyLevelAttacker = clamp(
      conflict.supplyLevelAttacker - (conflict.weather === 'storm' ? 6 : 2) + atk.research.transportation.level * 0.6 - (unPeacekeepingPenalty < 1 ? 4 : 0) - (atk.military.ammoStock === 0 ? 12 : 0),
      25,
      100
    );
    conflict.supplyLevelDefender = clamp(
      conflict.supplyLevelDefender - 2 + def.research.transportation.level * 0.5 + (unDefenderAid > 1 ? 4 : 0) - (def.military.ammoStock === 0 ? 10 : 0),
      35,
      100
    );

    // Diplomatic fallout
    state.relations[atk.id][def.id] = clamp((state.relations[atk.id][def.id] ?? -50) - 5, -100, 100);
    state.relations[def.id][atk.id] = state.relations[atk.id][def.id];

    const logAr = `جولة قتالية (${conflict.weather === 'storm' ? 'عاصفة' : 'مستقر'}): السيطرة الميدانية ${conflict.frontControlPct}% · خسائر ${atk.nameAr}: ${atkLoss} · ${def.nameAr}: ${defLoss}.`;
    const logEn = `Combat turn (${conflict.weather}): Front control ${conflict.frontControlPct}% · Losses ${atk.nameEn}: ${atkLoss} · ${def.nameEn}: ${defLoss}.`;
    conflict.log.unshift({ turn: state.turn, textAr: logAr, textEn: logEn });
    if (conflict.log.length > 12) conflict.log.pop();

    state.lastMonthlyReportAr.push(`جبهة ${atk.nameAr} × ${def.nameAr}: ${logAr}`);
    state.lastMonthlyReportEn.push(`Front ${atk.nameEn} vs ${def.nameEn}: ${logEn}`);

    // UN Escalation if attack proceeded without sufficient UN votes
    if (conflict.unMandateStatus === 'condemned') {
      conflict.unEscalationMonths = (conflict.unEscalationMonths ?? 0) + 1;
      if (conflict.unEscalationMonths === 3 && (!atk.unSanctions || atk.unSanctions.level < 2)) {
        atk.unSanctions = {
          active: true,
          level: 2,
          sinceTurn: state.turn,
          reasonAr: `تصعيد عقوبات الأمم المتحدة وحظر تسليح بسبب استمرار الهجوم غير المفوض على ${def.nameAr}.`,
          reasonEn: `UN escalated to Level 2 sanctions & arms embargo over unauthorized war on ${def.nameEn}.`,
        };
        const un = state.organizations.un;
        if (un) {
          un.resolutions.unshift({
            id: `res_un_emb_${state.turn}_${atk.id}`,
            orgId: 'un',
            category: 'sanctions',
            attackerCountryId: atk.id,
            targetCountryId: def.id,
            titleAr: `حظر تسليح وعقوبات مشددة على ${atk.nameAr}`,
            titleEn: `UN Arms Embargo & Level 2 Sanctions on ${atk.nameEn}`,
            proposedBy: def.id,
            turn: state.turn,
            votesFor: un.members.filter((m) => m !== atk.id).slice(0, Math.max(4, Math.floor(un.members.length * 0.72))),
            votesAgainst: [atk.id],
            votesAbstain: [],
            status: 'passed',
            effectSummaryAr: `حظر توريد الأسلحة الدولية وتقليص التجارة مع ${atk.nameAr} حتى وقف الحرب.`,
            effectSummaryEn: `International arms embargo and trade restrictions on ${atk.nameEn} until ceasefire.`,
          });
        }
        state.events.unshift({
          id: `evt_un_lvl2_${state.turn}_${atk.id}`,
          turn: state.turn,
          dateLabel,
          category: 'sanctions',
          severity: 'critical',
          countryId: atk.id,
          titleAr: `تحرك الأمم المتحدة: حظر تسليح وعقوبات المستوى 2 على ${atk.nameAr}`,
          titleEn: `UN Escalation: Level 2 Arms Embargo on ${atk.nameEn}`,
          bodyAr: `بعد رفض وقف الحرب غير المفوضة ضد ${def.nameAr}، فرضت الأمم المتحدة حظر تسليح دولي وشددت العقوبات الاقتصادية.`,
          bodyEn: `Following defiance of UN warnings against ${def.nameEn}, the UN imposed an arms embargo and expanded sanctions.`,
          resolved: false,
        });
        state.unreadEvents += 1;
        pushArmsDealRecord(state, {
          id: `ad_embargo_${state.turn}_${atk.id}`,
          turn: state.turn,
          dateLabel,
          buyerId: atk.id,
          sellerNameAr: 'الأمم المتحدة / مجلس الأمن',
          sellerNameEn: 'United Nations Security Council',
          valueB: 0,
          paymentMode: 'lump_sum',
          source: 'ai',
          category: 'embargo',
          headlineAr: `قرار أممي عاجل: حظر تسليح دولي شامل على ${atk.nameAr}`,
          headlineEn: `Breaking: UN Security Council Imposes Arms Embargo on ${atk.nameEn}`,
          summaryAr: `أوقفت الأمم المتحدة جميع عقود توريد السلاح الدولية إلى ${atk.nameAr} رداً على استمرار العمليات العسكرية غير المفوضة ضد ${def.nameAr}.`,
          summaryEn: `International arms exports to ${atk.nameEn} have been suspended by UN resolution over ongoing unauthorized operations against ${def.nameEn}.`,
          items: [],
          leadMonths: 0,
          status: 'blocked',
          featured: true,
        });
      } else if (conflict.unEscalationMonths === 6 && (!atk.unSanctions || atk.unSanctions.level < 3)) {
        atk.unSanctions = {
          active: true,
          level: 3,
          sinceTurn: state.turn,
          reasonAr: `تدخل قوات حفظ السلام الأممية وعقوبات شاملة بسبب استمرار الاحتلال/العدوان على ${def.nameAr}.`,
          reasonEn: `UN Peacekeeping Coalition & Level 3 sanctions over unauthorized war on ${def.nameEn}.`,
        };
        const un = state.organizations.un;
        if (un) {
          un.resolutions.unshift({
            id: `res_un_pk_${state.turn}_${atk.id}`,
            orgId: 'un',
            category: 'peacekeeping',
            attackerCountryId: atk.id,
            targetCountryId: def.id,
            titleAr: `نشر تحالف حفظ سلام أممي لردع ${atk.nameAr}`,
            titleEn: `UN Peacekeeping Intervention Against ${atk.nameEn}`,
            proposedBy: def.id,
            turn: state.turn,
            votesFor: un.members.filter((m) => m !== atk.id).slice(0, Math.max(5, Math.floor(un.members.length * 0.78))),
            votesAgainst: [atk.id],
            votesAbstain: [],
            status: 'passed',
            effectSummaryAr: `تقديم دعم لوجستي وعسكري للطرف المدافع ${def.nameAr} وإضعاف إمدادات ${atk.nameAr} حتى الانسحاب.`,
            effectSummaryEn: `Supplies and peacekeeping pressure backing ${def.nameEn} against ${atk.nameEn}.`,
          });
        }
        conflict.log.unshift({
          turn: state.turn,
          textAr: `تحركت قوات حفظ السلام الدولية لدعم ${def.nameAr} والضغط على خطوط إمداد ${atk.nameAr}.`,
          textEn: `UN peacekeeping coalition mobilized to bolster ${def.nameEn} and pressure ${atk.nameEn} supply lines.`,
        });
        state.events.unshift({
          id: `evt_un_lvl3_${state.turn}_${atk.id}`,
          turn: state.turn,
          dateLabel,
          category: 'sanctions',
          severity: 'critical',
          countryId: atk.id,
          titleAr: `تدخل تحالف حفظ السلام الأممي ضد ${atk.nameAr}`,
          titleEn: `UN Peacekeeping Coalition Moves Against ${atk.nameEn}`,
          bodyAr: `فشلت المساعي السلمية بعد غياب تفويض التصويت؛ الأمم المتحدة تفعّل عقوبات المستوى 3 ودعم دفاعي مباشر لصالح ${def.nameAr}.`,
          bodyEn: `With no vote mandate and continued war, the UN triggered Level 3 sanctions and active peacekeeping backing for ${def.nameEn}.`,
          resolved: false,
        });
        state.unreadEvents += 1;
      }
    }

    // Check decisive victory threshold
    if (conflict.frontControlPct >= 75 || conflict.frontControlPct <= 25) {
      const victorId = conflict.frontControlPct >= 75 ? atk.id : def.id;
      const loserId = victorId === atk.id ? def.id : atk.id;
      const victor = state.countries[victorId];
      const loser = state.countries[loserId];
      if (victorId === state.playerCountryId) {
        conflict.victoryPendingFor = victorId;
        conflict.victorId = victorId;
        conflict.log.unshift({
          turn: state.turn,
          textAr: `حسم عسكري! انتصرت ${victor.nameAr} على ${loser.nameAr} — حدد الآن طريقة السيطرة على الدولة أو الحكم أو الموارد.`,
          textEn: `Decisive victory! ${victor.nameEn} defeated ${loser.nameEn} — choose your control mode (annexation, regime change, resources, or reparations).`,
        });
        state.lastMonthlyReportAr.push(`انتصار حاسم على ${loser.nameAr}: يرجى تحديد طريقة السيطرة من شاشة الجيش أو الخريطة.`);
        state.lastMonthlyReportEn.push(`Decisive victory over ${loser.nameEn}: choose occupation control mode in Military or Map view.`);
      } else {
        const aiMode = chooseAiVictoryControl(state, victorId, loserId);
        const applied = applyVictoryControl(state, conflict.id, aiMode);
        // Copy mutated state back cleanly
        state.countries = applied.state.countries;
        state.relations = applied.state.relations;
        state.treaties = applied.state.treaties;
        state.conflicts = applied.state.conflicts;
        state.diplomaticMemory = applied.state.diplomaticMemory;
        state.events = applied.state.events;
        state.unreadEvents = applied.state.unreadEvents;
      }
    }
  }

  applyOccupationMonthlyEffects(state);
}

function maybeSpawnGlobalEvent(state: GameState): void {
  const seed = state.turn * 37 + state.markets.oilPrice;
  if (rnd(seed) < 0.62) return; // ~38% chance per month

  const dateLabel = formatGameDate(state.year, state.month, state.language);
  const templates: Omit<GlobalEvent, 'id' | 'turn' | 'dateLabel' | 'resolved'>[] = [
    {
      category: 'energy',
      severity: 'warning',
      titleAr: 'تقلبات حادة في أسعار النفط العالمية',
      titleEn: 'Global Crude Oil Price Volatility',
      bodyAr: 'أدت اضطرابات الشحن وتعديلات الإنتاج إلى قفزة مفاجئة في أسعار الطاقة العالمية، مما يضغط على الدول المستوردة ويزيد عوائد المصدرين.',
      bodyEn: 'Shipping disruptions and supply adjustments triggered sharp energy price swings affecting importers and exporters.',
      options: [
        { id: 'oil_stabilize', labelAr: 'توسيع احتياطات الطاقة والتنسيق', labelEn: 'Expand Reserves & Coordinate Supply', descAr: 'يهدئ التضخم ويحافظ على الاستقرار.', descEn: 'Moderates inflation and protects stability.', costB: 1.0, effects: { treasuryB: -1.0, inflation: -0.6, stability: 2, oilPricePct: -6 } },
        { id: 'oil_market', labelAr: 'ترك الأسواق تتكيّف ذاتياً', labelEn: 'Let Markets Self-Adjust', descAr: 'دون كلفة فورية لكن مع خطر تضخم.', descEn: 'Zero immediate cost, slight inflation risk.', effects: { inflation: 0.9, oilPricePct: 8 } },
      ],
    },
    {
      category: 'humanitarian',
      severity: 'warning',
      titleAr: 'موجة جفاف تضرب سلاسل الحبوب الإقليمية',
      titleEn: 'Regional Drought Strains Grain Supplies',
      bodyAr: 'انخفاض الأمطار يهدد المحاصيل الزراعية في أجزاء من أفريقيا وآسيا، مما يرفع مؤشر الغذاء العالمي ويزيد مخاطر الاحتجاجات.',
      bodyEn: 'Below-average rainfall threatens harvests across parts of Africa and Asia, lifting global food prices.',
      options: [
        { id: 'food_aid', labelAr: 'دعم الاستيراد الغذائي والمساعدات', labelEn: 'Subsidize Grain Imports & Relief', descAr: 'يرفع الرضا الشعبي ويخفض مخاطر الاحتجاج.', descEn: 'Lifts public satisfaction and reduces unrest.', costB: 1.2, effects: { treasuryB: -1.2, satisfaction: 4, approval: 3, relationsAll: 2, foodPricePct: -4 } },
        { id: 'food_invest', labelAr: 'تمويل مشروعات الري والزراعة الذكية', labelEn: 'Invest in Smart Irrigation', descAr: 'استثمار طويل الأمد في الأمن الغذائي.', descEn: 'Long-term agricultural resilience.', costB: 1.8, effects: { treasuryB: -1.8, gdpGrowth: 0.3, researchBoost: 8 } },
      ],
    },
    {
      category: 'tech',
      severity: 'info',
      titleAr: 'طفرة تقنية في تخزين الطاقة والبطاريات',
      titleEn: 'Breakthrough in Grid Storage & Batteries',
      bodyAr: 'أعلنت مراكز بحثية دولية عن تقنية جديدة لرفع كفاءة تخزين الطاقة الشمسية والليثيوم وتقليل تكلفة الكهرباء الصناعية.',
      bodyEn: 'International research labs announced major efficiency gains in lithium grid storage, reducing industrial power costs.',
      options: [
        { id: 'tech_adopt', labelAr: 'شراء تراخيص وتوطين التقنية', labelEn: 'License & Adopt Technology', descAr: 'يعزز النمو ويسرّع البحث العلمي.', descEn: 'Boosts growth and research progress.', costB: 1.5, effects: { treasuryB: -1.5, gdpGrowth: 0.4, researchBoost: 22 } },
        { id: 'tech_observe', labelAr: 'الانتظار ومراقبة الأسواق', labelEn: 'Wait & Monitor Adoption', descAr: 'لا تكلفة مالية حالية.', descEn: 'No immediate fiscal cost.', effects: { approval: -1 } },
      ],
    },
    {
      category: 'political',
      severity: 'warning',
      titleAr: 'ضغوط عمالية ومطالب بتحسين الأجور',
      titleEn: 'Labor Pressure & Wage Demands',
      bodyAr: 'طالبت نقابات عمالية بمراجعة الأجور ومكافحة ارتفاع تكاليف المعيشة في عدد من القطاعات الصناعية والخدمية.',
      bodyEn: 'Labor unions called for wage adjustments and inflation relief across industrial and public service sectors.',
      options: [
        { id: 'labor_raise', labelAr: 'رفع الحد الأدنى للأجور والدعم', labelEn: 'Increase Minimum Wage & Benefits', descAr: 'يعزز الاستقرار والرضا لكنه يكلف الخزينة.', descEn: 'Raises stability and satisfaction at fiscal cost.', costB: 1.1, effects: { treasuryB: -1.1, satisfaction: 6, stability: 4, approval: 4 } },
        { id: 'labor_negotiate', labelAr: 'حوار وطني وإصلاحات تدريجية', labelEn: 'National Dialogue & Gradual Reforms', descAr: 'توازن معتدل بين الميزانية والشارع.', descEn: 'Balanced fiscal and social compromise.', effects: { satisfaction: 2, stability: 1 } },
      ],
    },
    {
      category: 'diplomatic',
      severity: 'info',
      titleAr: 'مبادرة استثمارية إقليمية في الموانئ واللوجستيات',
      titleEn: 'Regional Port & Logistics Corridor Proposal',
      bodyAr: 'عرضت دول آسيوية وأفريقية إنشاء ممر لوجستي مشترك يخفض زمن الشحن البحري ويعزز التجارة البينية.',
      bodyEn: 'Regional partners proposed a joint maritime corridor to lower shipping times and stimulate bilateral trade.',
      options: [
        { id: 'corr_join', labelAr: 'الانضمام والمساهمة في التمويل', labelEn: 'Join & Co-Finance Corridor', descAr: 'تحسن العلاقات والنمو الاقتصادي.', descEn: 'Boosts bilateral relations and GDP growth.', costB: 1.4, effects: { treasuryB: -1.4, relationsAll: 4, gdpGrowth: 0.45 } },
        { id: 'corr_pass', labelAr: 'الاعتذار حالياً والتركيز الداخلي', labelEn: 'Decline for Now', descAr: 'حفظ السيولة المالية.', descEn: 'Preserves treasury liquidity.', effects: { relationsAll: -1 } },
      ],
    },
  ];

  const pick = templates[Math.floor(rnd(seed + 11) * templates.length)];
  state.events.unshift({
    ...pick,
    id: `evt_${state.turn}_${Math.floor(rnd(seed + 5) * 9999)}`,
    turn: state.turn,
    dateLabel,
    resolved: false,
  });
  if (state.events.length > 35) state.events.pop();
  state.unreadEvents += 1;
}

function completeBilateralProjectEffects(next: GameState, proj: BilateralProject): void {
  proj.status = 'completed';
  proj.completedTurn = next.turn;
  for (const pid of proj.parties) {
    const pc = next.countries[pid];
    if (!pc) continue;
    pc.economy.gdpGrowthPct = Number(clamp(pc.economy.gdpGrowthPct + (proj.annualProfitPct ? 0.45 : 0.35), -5, 12).toFixed(2));
    pc.economy.unemploymentPct = Number(clamp(pc.economy.unemploymentPct - (proj.itemizedInfra ? 0.8 : 0.35), 1.5, 45).toFixed(1));
    if (proj.category === 'energy') pc.economy.energyIndex = Number(clamp(pc.economy.energyIndex + 6, 20, 99).toFixed(1));
    if (proj.category === 'port' || proj.category === 'rail') {
      pc.economy.infrastructureIndex = Number(clamp(pc.economy.infrastructureIndex + 5.5, 20, 99).toFixed(1));
      pc.economy.exportsB = Number((pc.economy.exportsB + Math.min(35, proj.expectedAnnualBenefitB * 0.45)).toFixed(1));
      clampTradeToGdp(pc);
    }
    if (proj.category === 'factory' || proj.category === 'defense') {
      const target = pc.industries[0];
      if (target) {
        target.facilities += proj.totalCostB >= 50 ? 2 : 1;
        target.workersK += proj.totalCostB >= 50 ? 25 : 10;
        target.monthlyOutputM = Math.round(target.monthlyOutputM * (proj.totalCostB >= 50 ? 1.2 : 1.12));
      }
      if (proj.category === 'defense') pc.military.domesticDefenseCapacity = Math.min(100, pc.military.domesticDefenseCapacity + 4);
    }
    if (proj.category === 'tech') {
      pc.research.ai.progress = Math.min(99, pc.research.ai.progress + 25);
      pc.research.electronics.progress = Math.min(99, pc.research.electronics.progress + 22);
    }
    if (proj.category === 'agro') {
      pc.economy.agricultureIndex = Number(clamp(pc.economy.agricultureIndex + 5, 20, 99).toFixed(1));
    }
    if (proj.itemizedInfra && proj.itemizedInfra.length > 0) {
      const count = proj.itemizedInfra.reduce((s, i) => s + i.qty, 0);
      pc.economy.infrastructureIndex = Number(clamp(pc.economy.infrastructureIndex + Math.min(12, count * 0.7), 20, 99).toFixed(1));
      pc.economy.energyIndex = Number(clamp(pc.economy.energyIndex + Math.min(8, count * 0.4), 20, 99).toFixed(1));
    }
  }
  if (proj.parties.length >= 2) {
    const [a, b] = proj.parties;
    if (next.relations[a]?.[b] !== undefined) {
      next.relations[a][b] = clamp(next.relations[a][b] + 5, -100, 100);
      next.relations[b][a] = next.relations[a][b];
    }
  }
  if (proj.parties.includes(next.playerCountryId)) {
    next.lastMonthlyReportAr.push(`اكتمل المشروع المشترك بسرعة: ${proj.titleAr}.`);
    next.lastMonthlyReportEn.push(`Completed fast joint project: ${proj.titleEn}.`);
  }
}

export function advanceDays(prev: GameState, days = 1): GameState {
  const step = Math.max(1, Math.min(30, Math.round(days)));
  let next: GameState = structuredClone(prev);
  const startDay = next.day ?? 1;
  const nextTotalDays = (next.totalDays ?? Math.max(0, (next.turn - 1) * 30)) + step;
  let newDay = startDay + step;

  // Advance fast daily bilateral projects & nuclear agreements every tick
  for (const proj of next.bilateralProjects ?? []) {
    if (proj.status !== 'active') continue;
    const durD = proj.durationDays ?? Math.max(15, proj.durationMonths * 10);
    proj.durationDays = durD;
    proj.elapsedDays = (proj.elapsedDays ?? proj.elapsedMonths * 10) + step;
    proj.elapsedMonths = Math.min(proj.durationMonths, Math.floor((proj.elapsedDays / durD) * proj.durationMonths));
    if (proj.elapsedDays >= durD) {
      completeBilateralProjectEffects(next, proj);
    }
  }
  advanceNuclearPactsByDays(next, step);

  if (Math.floor(nextTotalDays / 25) > Math.floor((nextTotalDays - step) / 25)) {
    spawnPeriodicCrisis(next);
  }

  while (newDay > 30) {
    newDay -= 30;
    next = advanceTurn(next);
  }
  next.day = newDay;
  next.totalDays = nextTotalDays;
  next.updatedAt = new Date().toISOString();
  return next;
}

export function advanceTurn(prev: GameState): GameState {
  const next: GameState = structuredClone(prev);

  next.turn += 1;
  next.month += 1;
  if (next.month > 12) {
    next.month = 1;
    next.year += 1;
  }
  if (next.day === undefined) next.day = 1;

  next.lastMonthlyReportAr = [];
  next.lastMonthlyReportEn = [];

  // 1. Update global markets
  const mSeed = next.turn * 19;
  next.markets.oilPrice = Number(clamp(next.markets.oilPrice + (rnd(mSeed) - 0.5) * 6, 42, 145).toFixed(1));
  next.markets.gasIndex = Number(clamp(next.markets.gasIndex + (rnd(mSeed + 1) - 0.5) * 7, 65, 165).toFixed(1));
  next.markets.foodIndex = Number(clamp(next.markets.foodIndex + (rnd(mSeed + 2) - 0.5) * 5, 78, 160).toFixed(1));
  next.markets.goldPrice = Number(clamp(next.markets.goldPrice + (rnd(mSeed + 3) - 0.5) * 75, 1900, 3600).toFixed(0));
  next.markets.lithiumIndex = Number(clamp(next.markets.lithiumIndex + (rnd(mSeed + 4) - 0.5) * 8, 60, 180).toFixed(1));

  // 2. Simulate every country (player + independent AI nations)
  const ids = Object.keys(next.countries);
  for (let i = 0; i < ids.length; i++) {
    const id = ids[i];
    simulateSingleCountryMonth(next.countries[id], next, id === next.playerCountryId, next.turn * 100 + i);
  }

  // 3. Process treaties duration, implementation phases & subtle relationship improvements
  for (const t of next.treaties) {
    if (t.status !== 'active') continue;
    t.remainingMonths -= 1;
    const elapsed = Math.max(0, t.durationMonths - t.remainingMonths);
    const pct = Math.min(100, Math.round((elapsed / Math.max(1, t.durationMonths)) * 100));
    t.progressPct = pct;
    if (pct < 20) {
      t.phaseAr = 'التصديق والتنفيذ الأولي';
      t.phaseEn = 'Ratification & Kickoff';
    } else if (pct < 65) {
      t.phaseAr = 'التنفيذ المرحلي والتشغيل';
      t.phaseEn = 'Phased Implementation';
    } else if (pct < 92) {
      t.phaseAr = 'التشغيل الكامل والمتابعة';
      t.phaseEn = 'Full Operation & Audit';
    } else {
      t.phaseAr = 'مراجعة التجديد الدوري';
      t.phaseEn = 'Renewal Review';
    }
    if (t.remainingMonths <= 0) {
      t.status = 'expired';
      next.lastMonthlyReportAr.push(`انتهت مدة معاهدة: ${t.titleAr}.`);
      next.lastMonthlyReportEn.push(`Treaty expired: ${t.titleEn}.`);
    } else if (next.turn % 6 === 0 && t.parties.length >= 2) {
      const [a, b] = t.parties;
      if (next.relations[a]?.[b] !== undefined) {
        next.relations[a][b] = clamp(next.relations[a][b] + 1, -100, 100);
        next.relations[b][a] = next.relations[a][b];
      }
    }
  }

  // 3a. Advance active Bilateral Projects (created via Leader Chat, Manual, or Rational AI)
  for (const proj of next.bilateralProjects ?? []) {
    if (proj.status !== 'active') continue;
    const lead = next.countries[proj.initiatedBy];
    if (!lead) continue;
    const partnerId = proj.parties.find((pid) => pid !== proj.initiatedBy);
    const partner = partnerId ? next.countries[partnerId] : undefined;

    if (lead.economy.treasuryB >= proj.monthlyCostB) {
      if (proj.monthlyCostB > 0) {
        lead.economy.treasuryB = Number((lead.economy.treasuryB - proj.monthlyCostB).toFixed(2));
        if ((proj.category === 'defense' || (proj.annualProfitPct && proj.annualProfitPct > 0)) && partner) {
          partner.economy.treasuryB = Number((partner.economy.treasuryB + proj.monthlyCostB).toFixed(2));
        }
        proj.paidSoFarB = Number(Math.min(proj.totalCostB, proj.paidSoFarB + proj.monthlyCostB).toFixed(2));
      }

      // Sovereign Investment monthly dividend return back to investor
      if (proj.annualProfitPct && proj.annualProfitPct > 0) {
        const effectiveCapitalB = Math.max(proj.paidSoFarB, proj.totalCostB * 0.35);
        const monthlyDividendB = Number(((effectiveCapitalB * (proj.annualProfitPct / 100)) / 12).toFixed(2));
        if (monthlyDividendB > 0) {
          lead.economy.treasuryB = Number((lead.economy.treasuryB + monthlyDividendB).toFixed(2));
          if (partner && partner.economy.treasuryB >= monthlyDividendB * 0.5) {
            partner.economy.treasuryB = Number(Math.max(0, partner.economy.treasuryB - monthlyDividendB * 0.5).toFixed(2));
          }
          if (proj.initiatedBy === next.playerCountryId && (next.turn % 3 === 0 || proj.elapsedMonths === 0)) {
            next.lastMonthlyReportAr.push(`عائد أرباح استثمار "${proj.titleAr}": +$${monthlyDividendB.toFixed(2)}B (${proj.annualProfitPct}% سنوياً).`);
            next.lastMonthlyReportEn.push(`Investment dividend from "${proj.titleEn}": +$${monthlyDividendB.toFixed(2)}B (${proj.annualProfitPct}%/yr).`);
          }
        }
      }

      proj.elapsedMonths += 1;
      if (proj.elapsedMonths >= proj.durationMonths) {
        proj.status = 'completed';
        proj.completedTurn = next.turn;
        for (const pid of proj.parties) {
          const pc = next.countries[pid];
          if (!pc) continue;
          pc.economy.gdpGrowthPct = Number(clamp(pc.economy.gdpGrowthPct + (proj.annualProfitPct ? 0.45 : 0.28), -5, 10).toFixed(2));
          if (proj.category === 'energy') pc.economy.energyIndex = Number(clamp(pc.economy.energyIndex + 5, 20, 99).toFixed(1));
          if (proj.category === 'port' || proj.category === 'rail') {
            pc.economy.infrastructureIndex = Number(clamp(pc.economy.infrastructureIndex + 4.5, 20, 99).toFixed(1));
            pc.economy.exportsB = Number((pc.economy.exportsB + Math.min(35, proj.expectedAnnualBenefitB * 0.45)).toFixed(1));
            clampTradeToGdp(pc);
          }
          if (proj.category === 'factory' || proj.category === 'defense') {
            const target = pc.industries[0];
            if (target) {
              target.facilities += proj.totalCostB >= 50 ? 2 : 1;
              target.workersK += proj.totalCostB >= 50 ? 25 : 10;
              target.monthlyOutputM = Math.round(target.monthlyOutputM * (proj.totalCostB >= 50 ? 1.2 : 1.12));
            }
            if (proj.category === 'defense') pc.military.domesticDefenseCapacity = Math.min(100, pc.military.domesticDefenseCapacity + 4);
          }
          if (proj.category === 'tech') {
            pc.research.ai.progress = Math.min(99, pc.research.ai.progress + 25);
            pc.research.electronics.progress = Math.min(99, pc.research.electronics.progress + 22);
          }
          if (proj.category === 'agro') {
            pc.economy.agricultureIndex = Number(clamp(pc.economy.agricultureIndex + 5, 20, 99).toFixed(1));
          }
        }
        if (proj.parties.length >= 2) {
          const [a, b] = proj.parties;
          if (next.relations[a]?.[b] !== undefined) {
            next.relations[a][b] = clamp(next.relations[a][b] + 5, -100, 100);
            next.relations[b][a] = next.relations[a][b];
          }
        }
        if (proj.parties.includes(next.playerCountryId)) {
          next.lastMonthlyReportAr.push(`اكتمل المشروع المشترك بنجاح: ${proj.titleAr} (${proj.rewardSummaryAr}).`);
          next.lastMonthlyReportEn.push(`Completed joint project: ${proj.titleEn} (${proj.rewardSummaryEn}).`);
        }
      }
    } else if (proj.initiatedBy === next.playerCountryId) {
      proj.status = 'paused';
      next.lastMonthlyReportAr.push(`توقف مؤقت للمشروع ${proj.titleAr} لعدم كفاية السيولة ($${proj.monthlyCostB}B/شهر).`);
      next.lastMonthlyReportEn.push(`Paused project ${proj.titleEn} due to insufficient monthly liquidity ($${proj.monthlyCostB}B/mo).`);
    }
  }

  // 3a-1. Advance triangular proxy arms sponsorship (maintenance & monthly financial aid)
  for (const cid of Object.keys(next.countries)) {
    const funder = next.countries[cid];
    const deals = funder.military.sponsoredDeals;
    if (!deals || deals.length === 0) continue;
    for (const deal of deals) {
      if (!deal.active) continue;
      const recipient = next.countries[deal.recipientId];
      if (!recipient) {
        deal.active = false;
        continue;
      }
      const monthlyTotalB = Number((deal.monthlyMaintenanceB + deal.monthlyAidB).toFixed(3));
      if (funder.economy.treasuryB >= monthlyTotalB) {
        funder.economy.treasuryB = Number((funder.economy.treasuryB - monthlyTotalB).toFixed(2));
        if (deal.monthlyAidB > 0) {
          recipient.economy.treasuryB = Number((recipient.economy.treasuryB + deal.monthlyAidB).toFixed(2));
        }
        const recUnit = recipient.military.equipment.find((u) => u.name === deal.weaponName);
        if (recUnit) {
          recUnit.maintenancePct = Number(clamp(recUnit.maintenancePct + 1.5, 0, 100).toFixed(1));
        }
        if (next.relations[funder.id]?.[recipient.id] !== undefined && next.turn % 4 === 0) {
          next.relations[funder.id][recipient.id] = clamp(next.relations[funder.id][recipient.id] + 1, -100, 100);
          next.relations[recipient.id][funder.id] = next.relations[funder.id][recipient.id];
        }
        deal.elapsedMonths += 1;
        if (deal.elapsedMonths >= deal.durationMonths) {
          deal.active = false;
          if (funder.id === next.playerCountryId) {
            next.lastMonthlyReportAr.push(`انتهت مدة تمويل صيانة ودعم صفقة ${deal.weaponName} المخصصة لـ ${recipient.nameAr}.`);
            next.lastMonthlyReportEn.push(`Ended funded maintenance & aid term for ${deal.weaponName} delivered to ${recipient.nameEn}.`);
          }
        }
      } else if (funder.id === next.playerCountryId) {
        deal.active = false;
        next.lastMonthlyReportAr.push(`توقف تمويل صيانة ودعم ${recipient.nameAr} لعدم كفاية السيولة ($${monthlyTotalB.toFixed(2)}B/شهر).`);
        next.lastMonthlyReportEn.push(`Paused sponsorship for ${recipient.nameEn} due to insufficient liquidity ($${monthlyTotalB.toFixed(2)}B/mo).`);
      }
    }
  }

  // 3a-2. Advance Joint Weapon Co-Production Programs & Global Export Market Buyer Orders
  advanceJointWeaponPrograms(next);

  // 3b. Automatic trade & military agreements driven by bilateral relations
  if (next.autoTreatiesEnabled !== false) {
    applyAutoTreatiesStep(next, 1, 2);
  }

  // 4. Advance active wars/conflicts
  advanceConflicts(next);

  // 5. Generate dynamic global events, world decisions across all 57 nations, aid requests & tensions
  maybeSpawnGlobalEvent(next);
  simulateGlobalDecisionsMonth(next);
  if (next.turn % 2 === 0 || (next.aidRequests ?? []).filter((r) => r.status === 'pending').length < 2) {
    spawnMonthlyAidRequests(next);
  }
  if (next.turn % 2 === 1 || (next.tensions ?? []).filter((t) => t.status === 'open').length < 2) {
    spawnMonthlyTension(next);
  }

  // 6. Summary line for player
  const p = next.countries[next.playerCountryId];
  next.lastMonthlyReportAr.unshift(
    `${formatGameDate(next.year, next.month, 'ar')} — الرصيد الشهري: ${p.economy.monthlyBalanceB >= 0 ? '+' : ''}$${p.economy.monthlyBalanceB.toFixed(2)} مليار · الخزينة: $${p.economy.treasuryB.toFixed(1)} مليار · الاستقرار: ${Math.round(p.government.stability)}%.`
  );
  next.lastMonthlyReportEn.unshift(
    `${formatGameDate(next.year, next.month, 'en')} — Monthly balance: ${p.economy.monthlyBalanceB >= 0 ? '+' : ''}$${p.economy.monthlyBalanceB.toFixed(2)}B · Treasury: $${p.economy.treasuryB.toFixed(1)}B · Stability: ${Math.round(p.government.stability)}%.`
  );

  next.updatedAt = new Date().toISOString();
  return next;
}

export function applyTreatyApproval(
  state: GameState,
  treatyId: string,
  approvingCountryId: string,
  decision: 'accept' | 'reject' | 'counteroffer' | 'delay',
  note?: string
): GameState {
  const next: GameState = structuredClone(state);
  const treaty = next.treaties.find((t) => t.id === treatyId);
  if (!treaty) return next;

  const dateLabel = formatGameDate(next.year, next.month, next.language);
  const otherId = treaty.parties.find((p) => p !== next.playerCountryId) ?? approvingCountryId;

  if (decision === 'accept') {
    treaty.approvals[approvingCountryId] = true;
    const allApproved = treaty.parties.every((pid) => treaty.approvals[pid]);
    if (allApproved) {
      treaty.status = 'active';
      treaty.effectiveTurn = next.turn;
      const boost = TREATY_META[treaty.type].relBoost;
      for (const a of treaty.parties) {
        for (const b of treaty.parties) {
          if (a === b) continue;
          next.relations[a][b] = clamp((next.relations[a][b] ?? 0) + boost, -100, 100);
        }
      }
      // If peace treaty, end conflict between parties
      if (treaty.type === 'peace') {
        for (const c of next.conflicts) {
          if (treaty.parties.includes(c.attackerId) && treaty.parties.includes(c.defenderId)) {
            c.status = 'peace';
          }
        }
      }
      next.diplomaticMemory.unshift({
        id: `mem_trt_${Date.now()}`,
        countryId: otherId,
        turn: next.turn,
        dateLabel,
        fact: next.language === 'ar' ? `تم توقيع وتفعيل ${treaty.titleAr}.` : `Signed and activated ${treaty.titleEn}.`,
        impact: boost,
        type: 'treaty_signed',
      });
    }
  } else if (decision === 'reject') {
    treaty.status = 'rejected';
    treaty.counterNote = note;
    if (next.relations[next.playerCountryId]?.[otherId] !== undefined) {
      next.relations[next.playerCountryId][otherId] = clamp(next.relations[next.playerCountryId][otherId] - 4, -100, 100);
      next.relations[otherId][next.playerCountryId] = next.relations[next.playerCountryId][otherId];
    }
    next.diplomaticMemory.unshift({
      id: `mem_rej_${Date.now()}`,
      countryId: otherId,
      turn: next.turn,
      dateLabel,
      fact: next.language === 'ar' ? `رُفض مقترح ${treaty.titleAr}.` : `Rejected proposal: ${treaty.titleEn}.`,
      impact: -4,
      type: 'treaty_rejected',
    });
  } else if (decision === 'counteroffer') {
    treaty.status = 'counteroffer';
    treaty.counterNote = note;
  } else {
    treaty.status = 'pending';
    treaty.counterNote = note;
  }

  next.updatedAt = new Date().toISOString();
  return next;
}

export function resolveEventOption(state: GameState, eventId: string, optionId: string): GameState {
  const next: GameState = structuredClone(state);
  const evt = next.events.find((e) => e.id === eventId);
  if (!evt || evt.resolved) return next;
  const opt = evt.options?.find((o) => o.id === optionId);
  if (!opt) return next;

  const p = next.countries[next.playerCountryId];
  const ef = opt.effects;
  if (ef.treasuryB) {
    if (ef.treasuryB < 0 && p.economy.treasuryB + ef.treasuryB < 0) {
      p.economy.debtB = Number((p.economy.debtB + Math.abs(p.economy.treasuryB + ef.treasuryB)).toFixed(2));
      p.economy.treasuryB = 0;
    } else {
      p.economy.treasuryB = Number((p.economy.treasuryB + ef.treasuryB).toFixed(2));
    }
  }
  if (ef.stability) p.government.stability = clamp(p.government.stability + ef.stability, 5, 99);
  if (ef.approval) p.government.approval = clamp(p.government.approval + ef.approval, 5, 99);
  if (ef.satisfaction) p.population.satisfaction = clamp(p.population.satisfaction + ef.satisfaction, 5, 99);
  if (ef.inflation) p.economy.inflationPct = Number(clamp(p.economy.inflationPct + ef.inflation, 0.1, 65).toFixed(2));
  if (ef.gdpGrowth) p.economy.gdpGrowthPct = Number(clamp(p.economy.gdpGrowthPct + ef.gdpGrowth, -5, 10).toFixed(2));
  if (ef.oilPricePct) next.markets.oilPrice = Number(clamp(next.markets.oilPrice * (1 + ef.oilPricePct / 100), 40, 150).toFixed(1));
  if (ef.foodPricePct) next.markets.foodIndex = Number(clamp(next.markets.foodIndex * (1 + ef.foodPricePct / 100), 70, 170).toFixed(1));
  if (ef.relationsAll) {
    for (const id of Object.keys(next.countries)) {
      if (id === p.id) continue;
      next.relations[p.id][id] = clamp((next.relations[p.id][id] ?? 0) + ef.relationsAll, -100, 100);
      next.relations[id][p.id] = next.relations[p.id][id];
    }
  }
  if (ef.researchBoost) {
    for (const node of Object.values(p.research)) {
      if (node.researching && node.level < 10) {
        node.progress = Math.min(99, node.progress + ef.researchBoost);
      }
    }
  }

  evt.resolved = true;
  evt.chosenOptionId = optionId;
  next.unreadEvents = Math.max(0, next.unreadEvents - 1);
  next.updatedAt = new Date().toISOString();
  return next;
}

export function castOrganizationVote(
  state: GameState,
  orgId: OrgId,
  resId: string,
  vote: 'for' | 'against' | 'abstain'
): GameState {
  const next: GameState = structuredClone(state);
  const org = next.organizations[orgId];
  const res = org?.resolutions.find((r) => r.id === resId);
  if (!res || res.status !== 'open') return next;
  const pid = next.playerCountryId;

  res.votesFor = res.votesFor.filter((id) => id !== pid);
  res.votesAgainst = res.votesAgainst.filter((id) => id !== pid);
  res.votesAbstain = res.votesAbstain.filter((id) => id !== pid);

  if (vote === 'for') res.votesFor.push(pid);
  else if (vote === 'against') res.votesAgainst.push(pid);
  else res.votesAbstain.push(pid);
  res.playerVote = vote;

  // Deterministic resolution decision once player votes
  const remaining = org.members.filter(
    (m) => m !== pid && !res.votesFor.includes(m) && !res.votesAgainst.includes(m) && !res.votesAbstain.includes(m)
  );
  for (const m of remaining) {
    const rel = next.relations[m]?.[res.proposedBy] ?? 0;
    if (rel >= 10) res.votesFor.push(m);
    else if (rel <= -30) res.votesAgainst.push(m);
    else res.votesAbstain.push(m);
  }
  res.status = res.votesFor.length >= res.votesAgainst.length ? 'passed' : 'rejected';

  if (res.status === 'passed') {
    if (resId === 'res_un_food_2025') {
      next.markets.foodIndex = Number(clamp(next.markets.foodIndex * 0.95, 70, 170).toFixed(1));
      next.countries[pid].government.stability = clamp(next.countries[pid].government.stability + 2, 0, 100);
    } else if (resId === 'res_al_trade_2025') {
      for (const m of org.members) {
        if (m === pid) continue;
        next.relations[pid][m] = clamp((next.relations[pid][m] ?? 0) + 4, -100, 100);
        next.relations[m][pid] = next.relations[pid][m];
      }
    }
  }
  next.updatedAt = new Date().toISOString();
  return next;
}

export interface UnVotePreview {
  votesFor: string[];
  votesAgainst: string[];
  votesAbstain: string[];
  neededVotes: number;
  totalMembers: number;
  wouldPass: boolean;
  reasonAr: string;
  reasonEn: string;
}

export function previewUnAttackVote(state: GameState, attackerId: string, targetId: string): UnVotePreview {
  const un = state.organizations.un;
  const members = (un?.members && un.members.length >= 3)
    ? un.members
    : Object.keys(state.countries).slice(0, 15);
  const attacker = state.countries[attackerId];
  const target = state.countries[targetId];
  const votesFor: string[] = [];
  const votesAgainst: string[] = [];
  const votesAbstain: string[] = [];

  for (const m of members) {
    if (m === attackerId) {
      votesFor.push(m);
      continue;
    }
    if (m === targetId) {
      votesAgainst.push(m);
      continue;
    }
    const relToAtk = state.relations[m]?.[attackerId] ?? 0;
    const relToTarget = state.relations[m]?.[targetId] ?? 0;
    const targetHasDefensePact = state.treaties.some(
      (t) => t.status === 'active' && (t.type === 'mutual_defense' || t.type === 'defense_coop') && t.parties.includes(m) && t.parties.includes(targetId)
    );
    const targetSanctioned = Boolean(target?.unSanctions?.active);
    const atkSanctioned = Boolean(attacker?.unSanctions?.active);

    const inflToAtk = getInfluenceScore(state, attackerId, m);
    const inflToTgt = getInfluenceScore(state, targetId, m);

    const score =
      relToAtk * 0.65 -
      relToTarget * 0.55 +
      inflToAtk * 0.55 -
      inflToTgt * 0.4 +
      (targetSanctioned ? 35 : 0) -
      (atkSanctioned ? 40 : 0) -
      (targetHasDefensePact ? 45 : 0);

    if (score >= 22) votesFor.push(m);
    else if (score <= -8) votesAgainst.push(m);
    else votesAbstain.push(m);
  }

  const neededVotes = Math.ceil(members.length * 0.6);
  const wouldPass = votesFor.length >= neededVotes;
  return {
    votesFor,
    votesAgainst,
    votesAbstain,
    neededVotes,
    totalMembers: members.length,
    wouldPass,
    reasonAr: wouldPass
      ? `يتوافر دعم أممي كافٍ (${votesFor.length}/${neededVotes} صوتاً) لتفويض التدخل العسكري.`
      : `الأصوات غير كافية (${votesFor.length}/${neededVotes} صوتاً) — الهجوم بدون تفويض سيؤدي لتحرك الأمم المتحدة وعقوبات دولية.`,
    reasonEn: wouldPass
      ? `Sufficient UN backing (${votesFor.length}/${neededVotes} votes) to authorize intervention.`
      : `Insufficient UN votes (${votesFor.length}/${neededVotes}) — attacking anyway triggers UN condemnation, sanctions, and peacekeeping escalation.`,
  };
}

export function requestUnAttackVote(state: GameState, targetId: string): SimActionResult {
  const next: GameState = structuredClone(state);
  const pid = next.playerCountryId;
  const attacker = next.countries[pid];
  const target = next.countries[targetId];
  if (!attacker || !target || pid === targetId) {
    return { state, ok: false, msgAr: 'الدولة المستهدفة غير صالحة.', msgEn: 'Invalid target country.' };
  }
  const preview = previewUnAttackVote(next, pid, targetId);
  const dateLabel = formatGameDate(next.year, next.month, next.language);
  const resId = `res_war_auth_${next.turn}_${pid}_${targetId}`;
  const un = next.organizations.un;
  if (un) {
    un.resolutions = un.resolutions.filter((r) => !(r.category === 'war_auth' && r.attackerCountryId === pid && r.targetCountryId === targetId));
    un.resolutions.unshift({
      id: resId,
      orgId: 'un',
      category: 'war_auth',
      attackerCountryId: pid,
      targetCountryId: targetId,
      neededVotes: preview.neededVotes,
      titleAr: `طلب تفويض أممي للعمل العسكري ضد ${target.nameAr}`,
      titleEn: `UN Mandate Vote for Action Against ${target.nameEn}`,
      proposedBy: pid,
      turn: next.turn,
      votesFor: preview.votesFor,
      votesAgainst: preview.votesAgainst,
      votesAbstain: preview.votesAbstain,
      playerVote: 'for',
      status: preview.wouldPass ? 'passed' : 'rejected',
      effectSummaryAr: preview.wouldPass
        ? `حصل الطلب على ${preview.votesFor.length}/${preview.neededVotes} صوتاً — التفويض الأممي جاهز.`
        : `رُفض الطلب (${preview.votesFor.length}/${preview.neededVotes} صوتاً) — أي هجوم الآن سيستدعي تحرك الأمم المتحدة.`,
      effectSummaryEn: preview.wouldPass
        ? `Passed with ${preview.votesFor.length}/${preview.neededVotes} votes — UN mandate granted.`
        : `Rejected (${preview.votesFor.length}/${preview.neededVotes} votes) — attacking now triggers UN action.`,
    });
  }
  next.diplomaticMemory.unshift({
    id: `mem_un_vote_${Date.now()}`,
    countryId: targetId,
    turn: next.turn,
    dateLabel,
    fact: preview.wouldPass
      ? (next.language === 'ar' ? `صوّتت الأمم المتحدة لصالح تفويض عسكري ضد ${target.nameAr} (${preview.votesFor.length}/${preview.neededVotes}).` : `UN authorized military mandate vs ${target.nameEn} (${preview.votesFor.length}/${preview.neededVotes}).`)
      : (next.language === 'ar' ? `رفضت الأمم المتحدة تفويض الهجوم على ${target.nameAr} (${preview.votesFor.length}/${preview.neededVotes}).` : `UN rejected attack mandate vs ${target.nameEn} (${preview.votesFor.length}/${preview.neededVotes}).`),
    impact: preview.wouldPass ? -10 : -18,
    type: 'conflict',
  });
  next.updatedAt = new Date().toISOString();
  return {
    state: next,
    ok: preview.wouldPass,
    msgAr: preview.reasonAr,
    msgEn: preview.reasonEn,
  };
}

function triggerUnBacklash(state: GameState, attackerId: string, targetId: string, conflict: ConflictState): void {
  const atk = state.countries[attackerId];
  const def = state.countries[targetId];
  const un = state.organizations.un;
  if (!atk || !def) return;
  const dateLabel = formatGameDate(state.year, state.month, state.language);

  conflict.unMandateStatus = 'condemned';
  conflict.unSanctionsActive = true;
  conflict.unEscalationMonths = 0;

  atk.unSanctions = {
    active: true,
    level: atk.unSanctions?.level ? (Math.min(3, Math.max(1, atk.unSanctions.level)) as 1 | 2 | 3) : 1,
    sinceTurn: state.turn,
    reasonAr: `إدانة أممية وعقوبات أولية بعد شن هجوم على ${def.nameAr} دون أصوات كافية في الأمم المتحدة.`,
    reasonEn: `UN condemnation and Level 1 sanctions after attacking ${def.nameEn} without sufficient UN votes.`,
  };

  // Sharp relations penalty across UN members
  const memberIds = un?.members ?? Object.keys(state.countries).slice(0, 15);
  for (const id of memberIds) {
    if (id === attackerId || id === targetId) continue;
    state.relations[attackerId][id] = clamp((state.relations[attackerId][id] ?? 0) - 12, -100, 100);
    state.relations[id][attackerId] = state.relations[attackerId][id];
  }
  atk.government.stability = clamp(atk.government.stability - 8, 10, 99);

  if (un) {
    const condId = `res_un_cond_${state.turn}_${attackerId}_${targetId}`;
    conflict.unResolutionId = condId;
    un.resolutions.unshift({
      id: condId,
      orgId: 'un',
      category: 'condemnation',
      attackerCountryId: attackerId,
      targetCountryId: targetId,
      titleAr: `قرار إدانة وعقوبات أممية ضد ${atk.nameAr}`,
      titleEn: `UN Condemnation & Sanctions Against ${atk.nameEn}`,
      proposedBy: def.id,
      turn: state.turn,
      votesFor: memberIds.filter((m) => m !== attackerId),
      votesAgainst: [attackerId],
      votesAbstain: [],
      status: 'passed',
      effectSummaryAr: `تحركت الأمم المتحدة لعدم حصول الهجوم على الأصوات الكافية: عقوبات اقتصادية المستوى 1، وتصعيد لحظر تسليح وقوات حفظ سلام إذا استمرت الحرب.`,
      effectSummaryEn: `UN acted after vote shortfall: Level 1 sanctions now, escalating to arms embargo (mo 3) & peacekeeping coalition (mo 6).`,
    });
  }

  conflict.log.unshift({
    turn: state.turn,
    textAr: `تحركت الأمم المتحدة! لعدم حصول الهجوم على الأصوات الكافية، صدر قرار إدانة وتفعيل عقوبات المستوى 1 ضد ${atk.nameAr}.`,
    textEn: `UN Action! Lacking sufficient votes, UN passed condemnation and Level 1 sanctions against ${atk.nameEn}.`,
  });

  state.events.unshift({
    id: `evt_un_act_${state.turn}_${attackerId}_${targetId}`,
    turn: state.turn,
    dateLabel,
    category: 'sanctions',
    severity: 'critical',
    countryId: attackerId,
    titleAr: `تحرك عاجل من الأمم المتحدة ضد هجوم ${atk.nameAr}`,
    titleEn: `Emergency UN Action Against ${atk.nameEn} Offensive`,
    bodyAr: `بسبب شن هجوم على ${def.nameAr} دون الحصول على الأصوات اللازمة في الأمم المتحدة، صدر قرار إدانة دولي مع تفعيل عقوبات المستوى 1 والتحذير من حظر تسليح وتدخل حفظ سلام خلال الأشهر القادمة.`,
    bodyEn: `Because ${atk.nameEn} attacked ${def.nameEn} without sufficient UN authorization votes, the UN activated Level 1 sanctions and warned of an arms embargo and peacekeeping intervention.`,
    resolved: false,
  });
  state.unreadEvents += 1;
}

export function startConflict(state: GameState, targetId: string, mode: 'crisis' | 'active_war'): GameState {
  const next: GameState = structuredClone(state);
  const pid = next.playerCountryId;
  if (pid === targetId || !next.countries[targetId]) return next;

  const existing = next.conflicts.find(
    (c) =>
      (c.attackerId === pid && c.defenderId === targetId) ||
      (c.attackerId === targetId && c.defenderId === pid)
  );
  if (existing && existing.status !== 'peace') {
    if (mode === 'active_war' && existing.status !== 'active_war') {
      existing.status = 'active_war';
      next.countries[pid].military.mobilized = true;
      next.countries[targetId].military.mobilized = true;
      const hasPass = next.organizations.un?.resolutions.some(
        (r) => r.category === 'war_auth' && r.attackerCountryId === pid && r.targetCountryId === targetId && r.status === 'passed'
      );
      if (hasPass) {
        existing.unMandateStatus = 'authorized';
      } else {
        triggerUnBacklash(next, pid, targetId, existing);
      }
    }
    return next;
  }

  const terrains: ConflictState['terrain'][] = ['desert', 'urban', 'mountain', 'coastal', 'plains'];
  const terrain = terrains[(next.turn + targetId.charCodeAt(0)) % terrains.length];

  next.relations[pid][targetId] = clamp(next.relations[pid][targetId] - (mode === 'active_war' ? 50 : 25), -100, 100);
  next.relations[targetId][pid] = next.relations[pid][targetId];

  const hasPassedUnVote =
    mode === 'active_war' &&
    Boolean(
      next.organizations.un?.resolutions.some(
        (r) =>
          r.category === 'war_auth' &&
          r.attackerCountryId === pid &&
          r.targetCountryId === targetId &&
          r.status === 'passed'
      )
    );

  const newConflict: ConflictState = {
    id: `cnf_${pid}_${targetId}_${next.turn}`,
    attackerId: pid,
    defenderId: targetId,
    startTurn: next.turn,
    status: mode,
    frontControlPct: 50,
    terrain,
    weather: 'clear',
    attackerLosses: 0,
    defenderLosses: 0,
    attackerCostB: 0,
    defenderCostB: 0,
    supplyLevelAttacker: 92,
    supplyLevelDefender: 92,
    tensionLevel: mode === 'active_war' ? 100 : 68,
    unMandateStatus: mode === 'active_war' ? (hasPassedUnVote ? 'authorized' : 'condemned') : 'none',
    log: [
      {
        turn: next.turn,
        textAr: mode === 'active_war'
          ? hasPassedUnVote
            ? `بدأت عملية عسكرية بتفويض أممي ضد ${next.countries[targetId].nameAr}.`
            : `اندلعت مواجهة عسكرية دون تفويض أممي كافٍ مع ${next.countries[targetId].nameAr}.`
          : `تصاعدت أزمة دبلوماسية مع ${next.countries[targetId].nameAr}.`,
        textEn: mode === 'active_war'
          ? hasPassedUnVote
            ? `UN-authorized military campaign began against ${next.countries[targetId].nameEn}.`
            : `Unauthorized military conflict began with ${next.countries[targetId].nameEn}.`
          : `Diplomatic crisis escalated with ${next.countries[targetId].nameEn}.`,
      },
    ],
  };

  if (mode === 'active_war') {
    next.countries[pid].military.mobilized = true;
    next.countries[targetId].military.mobilized = true;
    if (hasPassedUnVote) {
      // Minimal global penalty under UN mandate
      for (const id of Object.keys(next.countries)) {
        if (id === pid || id === targetId) continue;
        next.relations[pid][id] = clamp(next.relations[pid][id] - 2, -100, 100);
      }
      next.countries[pid].government.stability = clamp(next.countries[pid].government.stability - 2, 10, 99);
    } else {
      triggerUnBacklash(next, pid, targetId, newConflict);
    }
  }

  next.conflicts.unshift(newConflict);

  next.diplomaticMemory.unshift({
    id: `mem_war_${Date.now()}`,
    countryId: targetId,
    turn: next.turn,
    dateLabel: formatGameDate(next.year, next.month, next.language),
    fact: mode === 'active_war'
      ? (next.language === 'ar'
        ? `أعلنت ${next.countries[pid].nameAr} الحرب على ${next.countries[targetId].nameAr}${hasPassedUnVote ? ' (بتفويض أممي)' : ' (دون تفويض أممي)'}.`
        : `${next.countries[pid].nameEn} declared war on ${next.countries[targetId].nameEn}${hasPassedUnVote ? ' (UN authorized)' : ' (unauthorized)'}.`)
      : (next.language === 'ar' ? `نشبت أزمة دبلوماسية مع ${next.countries[targetId].nameAr}.` : `Diplomatic crisis opened with ${next.countries[targetId].nameEn}.`),
    impact: mode === 'active_war' ? (hasPassedUnVote ? -20 : -45) : -15,
    type: 'conflict',
  });

  return next;
}

export function applyVictoryControl(
  state: GameState,
  conflictId: string,
  mode: OccupationControlMode
): SimActionResult {
  const next: GameState = structuredClone(state);
  const conflict = next.conflicts.find((c) => c.id === conflictId);
  if (!conflict) {
    return { state, ok: false, msgAr: 'النزاع غير موجود.', msgEn: 'Conflict not found.' };
  }
  const victorId =
    conflict.victorId ??
    (conflict.frontControlPct >= 50 ? conflict.attackerId : conflict.defenderId);
  const loserId = victorId === conflict.attackerId ? conflict.defenderId : conflict.attackerId;
  const victor = next.countries[victorId];
  const loser = next.countries[loserId];
  if (!victor || !loser) {
    return { state, ok: false, msgAr: 'بيانات الدول غير مكتملة.', msgEn: 'Country records missing.' };
  }

  const dateLabel = formatGameDate(next.year, next.month, next.language);
  conflict.status = 'peace';
  conflict.victorId = victorId;
  conflict.victoryPendingFor = undefined;
  conflict.controlOutcome = mode;
  victor.military.mobilized = false;
  loser.military.mobilized = false;

  let summaryAr = '';
  let summaryEn = '';

  if (mode === 'full_annexation') {
    loser.overlordId = victorId;
    loser.controlMode = 'full_annexation';
    loser.controlSinceTurn = next.turn;
    loser.controlResourceSharePct = 65;

    const gdpGainB = Number((loser.economy.gdpB * 0.35).toFixed(2));
    const treasTakeB = Number((loser.economy.treasuryB * 0.5).toFixed(2));
    victor.economy.gdpB = Number((victor.economy.gdpB + gdpGainB).toFixed(2));
    victor.economy.treasuryB = Number((victor.economy.treasuryB + treasTakeB).toFixed(2));
    loser.economy.treasuryB = Number(Math.max(0, loser.economy.treasuryB - treasTakeB).toFixed(2));

    // Transfer 60% of resource production immediately
    for (const k of Object.keys(loser.resources) as ResourceKey[]) {
      const takeProd = Number((loser.resources[k].production * 0.6).toFixed(1));
      victor.resources[k].production = Number((victor.resources[k].production + takeProd).toFixed(1));
      loser.resources[k].production = Number(Math.max(0, loser.resources[k].production - takeProd).toFixed(1));
    }

    for (const id of Object.keys(next.countries)) {
      if (id === victorId || id === loserId) continue;
      next.relations[victorId][id] = clamp((next.relations[victorId][id] ?? 0) - 14, -100, 100);
      next.relations[id][victorId] = next.relations[victorId][id];
    }
    victor.government.stability = clamp(victor.government.stability - 6, 15, 99);
    summaryAr = `ضم وسيطرة كاملة على ${loser.nameAr}: تم دمج +$${gdpGainB}B من الناتج و60% من الموارد و$${treasTakeB}B من الخزينة (مع تكلفة إشراف واحتجاجات دولية).`;
    summaryEn = `Full annexation of ${loser.nameEn}: absorbed +$${gdpGainB}B GDP, 60% resources & $${treasTakeB}B treasury (occupation upkeep & backlash apply).`;
  } else if (mode === 'regime_change') {
    loser.overlordId = victorId;
    loser.controlMode = 'regime_change';
    loser.controlSinceTurn = next.turn;
    loser.controlResourceSharePct = 20;

    next.relations[victorId][loserId] = 82;
    next.relations[loserId][victorId] = 82;
    loser.government.stability = clamp(loser.government.stability - 10, 25, 95);

    for (const id of Object.keys(next.countries)) {
      if (id === victorId || id === loserId) continue;
      next.relations[victorId][id] = clamp((next.relations[victorId][id] ?? 0) - 6, -100, 100);
      next.relations[id][victorId] = next.relations[victorId][id];
    }

    next.treaties.unshift({
      id: `trt_puppet_${next.turn}_${loserId}`,
      type: 'mutual_defense',
      titleAr: `ميثاق حكومة موالية: ${victor.nameAr} — ${loser.nameAr}`,
      titleEn: `Aligned Regime Pact: ${victor.nameEn} – ${loser.nameEn}`,
      parties: [victorId, loserId],
      proposedBy: victorId,
      status: 'active',
      termsAr: 'حكومة موالية ملتزمة بالتحالف الدفاعي وتحويل 12% من الإيرادات السنوية كدعم تحالفي.',
      termsEn: 'Loyal administration aligned in mutual defense with 12% annual revenue tribute.',
      financialObligationB: Number((loser.economy.annualRevenueB * 0.12).toFixed(2)),
      durationMonths: 120,
      remainingMonths: 120,
      effectiveTurn: next.turn,
      createdTurn: next.turn,
      progressPct: 100,
      phaseAr: 'تنصيب الحكومة الموالية وتنفيذ الميثاق',
      phaseEn: 'Installed & Aligned',
      approvals: { [victorId]: true, [loserId]: true },
      enforcementAr: 'ضمان أمني مباشر من الدولة المنتصرة.',
      enforcementEn: 'Enforced by victorious security guarantee.',
      conditionsAr: 'استقرار الحكومة المحلية واستمرار التحالف.',
      conditionsEn: 'Subject to loyal government continuity.',
    });
    summaryAr = `الاستيلاء على الحكم في ${loser.nameAr}: نُصّبت حكومة موالية (علاقة +82) مع تحالف دفاعي دائم وحصة 12% من الإيرادات شهرياً.`;
    summaryEn = `Regime change in ${loser.nameEn}: loyal government installed (+82 rel), mutual defense pact & 12% revenue tribute.`;
  } else if (mode === 'resource_seizure') {
    loser.overlordId = victorId;
    loser.controlMode = 'resource_seizure';
    loser.controlSinceTurn = next.turn;
    loser.controlResourceSharePct = 50;

    for (const k of ['oil', 'gas', 'gold', 'lithium', 'uranium', 'iron', 'copper', 'phosphate'] as ResourceKey[]) {
      const takeProd = Number((loser.resources[k].production * 0.5).toFixed(1));
      victor.resources[k].production = Number((victor.resources[k].production + takeProd).toFixed(1));
      loser.resources[k].production = Number(Math.max(0, loser.resources[k].production - takeProd).toFixed(1));
    }
    next.relations[victorId][loserId] = -35;
    next.relations[loserId][victorId] = -35;
    for (const id of Object.keys(next.countries)) {
      if (id === victorId || id === loserId) continue;
      next.relations[victorId][id] = clamp((next.relations[victorId][id] ?? 0) - 9, -100, 100);
      next.relations[id][victorId] = next.relations[victorId][id];
    }
    summaryAr = `الاستيلاء على موارد ${loser.nameAr}: تم نقل 50% من إنتاج النفط والغاز والمعادن الاستراتيجية لصالح ${victor.nameAr}.`;
    summaryEn = `Resource control imposed on ${loser.nameEn}: 50% of oil, gas, and strategic mineral output redirected to ${victor.nameEn}.`;
  } else {
    // reparations_withdrawal
    const cashRepB = Number(clamp(loser.economy.treasuryB * 0.35 + loser.economy.gdpB * 0.03, 0.4, 25).toFixed(2));
    victor.economy.treasuryB = Number((victor.economy.treasuryB + cashRepB).toFixed(2));
    loser.economy.treasuryB = Number(Math.max(0, loser.economy.treasuryB - Math.min(loser.economy.treasuryB, cashRepB)).toFixed(2));
    next.relations[victorId][loserId] = clamp((next.relations[victorId][loserId] ?? -40) + 30, -100, 100);
    next.relations[loserId][victorId] = next.relations[victorId][loserId];
    for (const id of Object.keys(next.countries)) {
      if (id === victorId || id === loserId) continue;
      next.relations[victorId][id] = clamp((next.relations[victorId][id] ?? 0) + 4, -100, 100);
      next.relations[id][victorId] = next.relations[victorId][id];
    }
    // Ease UN sanctions if withdrawn cleanly
    if (victor.unSanctions?.active && victor.unSanctions.level <= 2) {
      victor.unSanctions = undefined;
    }
    summaryAr = `انسحاب مقابل تعويضات من ${loser.nameAr}: استلام $${cashRepB}B وتحسن الصورة الدولية (+4 علاقات).`;
    summaryEn = `Withdrawal & reparations from ${loser.nameEn}: received $${cashRepB}B and lifted international tension (+4 rel).`;
  }

  conflict.log.unshift({ turn: next.turn, textAr: summaryAr, textEn: summaryEn });
  next.events.unshift({
    id: `evt_vic_${next.turn}_${loserId}`,
    turn: next.turn,
    dateLabel,
    category: 'political',
    severity: 'warning',
    countryId: loserId,
    titleAr: `حسم السيطرة على ${loser.nameAr} لصالح ${victor.nameAr}`,
    titleEn: `Victory Settlement: ${victor.nameEn} Controls Outcome in ${loser.nameEn}`,
    bodyAr: summaryAr,
    bodyEn: summaryEn,
    resolved: false,
  });
  next.unreadEvents += 1;
  recalcCountryBudget(victor, next);
  recalcCountryBudget(loser, next);
  next.updatedAt = new Date().toISOString();

  return { state: next, ok: true, msgAr: summaryAr, msgEn: summaryEn };
}

export function releaseControlledCountry(state: GameState, targetCountryId: string): SimActionResult {
  const next: GameState = structuredClone(state);
  const pid = next.playerCountryId;
  const target = next.countries[targetCountryId];
  if (!target || target.overlordId !== pid) {
    return { state, ok: false, msgAr: 'هذه الدولة ليست تحت سيطرتك.', msgEn: 'This nation is not under your control.' };
  }
  target.overlordId = undefined;
  target.controlMode = undefined;
  target.controlSinceTurn = undefined;
  target.controlResourceSharePct = undefined;

  next.relations[pid][targetCountryId] = clamp((next.relations[pid][targetCountryId] ?? 0) + 25, -100, 100);
  next.relations[targetCountryId][pid] = next.relations[pid][targetCountryId];
  for (const id of Object.keys(next.countries)) {
    if (id === pid || id === targetCountryId) continue;
    next.relations[pid][id] = clamp((next.relations[pid][id] ?? 0) + 6, -100, 100);
    next.relations[id][pid] = next.relations[pid][id];
  }
  // Lift UN sanctions when no remaining annexed/occupied targets exist and no active condemned wars
  const activeCondemned = next.conflicts.some((c) => c.status === 'active_war' && c.attackerId === pid && c.unMandateStatus === 'condemned');
  if (!activeCondemned && next.countries[pid].unSanctions?.active) {
    next.countries[pid].unSanctions = undefined;
  }
  next.updatedAt = new Date().toISOString();
  return {
    state: next,
    ok: true,
    msgAr: `تم إنهاء السيطرة واستعادة سيادة ${target.nameAr} (+6 علاقات دولية).`,
    msgEn: `Released control and restored sovereignty to ${target.nameEn} (+6 global rel).`,
  };
}

export function appealUnSanctions(state: GameState): SimActionResult {
  const next: GameState = structuredClone(state);
  const pid = next.playerCountryId;
  const player = next.countries[pid];
  if (!player.unSanctions?.active) {
    return { state, ok: false, msgAr: 'لا توجد عقوبات أممية نشطة حالياً.', msgEn: 'No active UN sanctions to appeal.' };
  }
  const activeCondemned = next.conflicts.some((c) => c.status === 'active_war' && c.attackerId === pid && c.unMandateStatus === 'condemned');
  if (activeCondemned) {
    return {
      state,
      ok: false,
      msgAr: 'لا يمكن رفع العقوبات أثناء استمرار حرب غير مفوضة — أوقف القتال أو وقّع سلاماً أولاً.',
      msgEn: 'Cannot lift sanctions during an active unauthorized war — ceasefire or withdraw first.',
    };
  }
  const costB = Number((0.4 + player.unSanctions.level * 0.35).toFixed(2));
  if (player.economy.treasuryB < costB) {
    return {
      state,
      ok: false,
      msgAr: `تتطلب تسوية التعويضات الدبلوماسية $${costB}B.`,
      msgEn: `Diplomatic settlement requires $${costB}B.`,
    };
  }
  player.economy.treasuryB = Number((player.economy.treasuryB - costB).toFixed(2));
  player.unSanctions = undefined;
  for (const id of Object.keys(next.countries)) {
    if (id === pid) continue;
    next.relations[pid][id] = clamp((next.relations[pid][id] ?? 0) + 5, -100, 100);
    next.relations[id][pid] = next.relations[pid][id];
  }
  recalcCountryBudget(player, next);
  next.updatedAt = new Date().toISOString();
  return {
    state: next,
    ok: true,
    msgAr: `وافقت الأمم المتحدة على رفع العقوبات بعد تسوية تعويضات بقيمة $${costB}B.`,
    msgEn: `UN lifted sanctions following a $${costB}B diplomatic settlement.`,
  };
}

export function createPeaceTreatyForConflict(state: GameState, conflictId: string, ceasefireOnly = false): GameState {
  const next: GameState = structuredClone(state);
  const c = next.conflicts.find((x) => x.id === conflictId);
  if (!c) return next;
  const pid = next.playerCountryId;
  const otherId = c.attackerId === pid ? c.defenderId : c.attackerId;

  if (ceasefireOnly) {
    c.status = 'ceasefire';
    c.log.unshift({
      turn: next.turn,
      textAr: 'تم التوافق على وقف مؤقت لإطلاق النار لبدء مفاوضات السلام.',
      textEn: 'Temporary ceasefire enacted to open peace negotiations.',
    });
    return next;
  }

  c.status = 'peace';
  next.countries[pid].military.mobilized = false;
  next.countries[otherId].military.mobilized = false;
  next.relations[pid][otherId] = clamp(next.relations[pid][otherId] + 25, -100, 100);
  next.relations[otherId][pid] = next.relations[pid][otherId];
  const treaty: Treaty = {
    id: `trt_peace_${Date.now()}`,
    type: 'peace',
    titleAr: `معاهدة سلام بين ${next.countries[pid].nameAr} و${next.countries[otherId].nameAr}`,
    titleEn: `Peace Treaty: ${next.countries[pid].nameEn} – ${next.countries[otherId].nameEn}`,
    parties: [pid, otherId],
    proposedBy: pid,
    status: 'active',
    termsAr: 'وقف دائم للأعمال القتالية، انسحاب من خطوط التماس، وبدء إعادة الإعمار والتبادل الدبلوماسي.',
    termsEn: 'Permanent cessation of hostilities, pullback from frontlines, and post-war recovery framework.',
    financialObligationB: 0,
    durationMonths: 180,
    remainingMonths: 180,
    effectiveTurn: next.turn,
    approvals: { [pid]: true, [otherId]: true },
    enforcementAr: 'برعاية الأمم المتحدة والوسطاء الإقليميين.',
    enforcementEn: 'Guaranteed under UN and regional observer framework.',
    conditionsAr: 'عدم تكرار التصعيد العسكري والالتزام بالحدود الدولية.',
    conditionsEn: 'No renewed escalation and mutual recognition of borders.',
  };
  next.treaties.unshift(treaty);
  return next;
}

export function runJointExercise(
  state: GameState,
  partnerId: string,
  branch: 'land' | 'air' | 'naval' | 'combined'
): SimActionResult {
  const next: GameState = structuredClone(state);
  const player = next.countries[next.playerCountryId];
  const partner = next.countries[partnerId];
  if (!partner || partnerId === player.id) {
    return { state, ok: false, msgAr: 'يرجى اختيار دولة شريكة صالحة.', msgEn: 'Please select a valid partner nation.' };
  }
  const rel = next.relations[player.id]?.[partnerId] ?? 0;
  if (rel < -15) {
    return {
      state,
      ok: false,
      msgAr: `لا يمكن تنفيذ مناورات مع ${partner.nameAr} بسبب توتر العلاقات (${rel}).`,
      msgEn: `Cannot hold joint exercises with ${partner.nameEn} due to strained relations (${rel}).`,
    };
  }
  const fuelCostM = branch === 'combined' ? 240 : branch === 'air' ? 210 : branch === 'naval' ? 220 : 120;
  const ammoCostM = branch === 'combined' ? 260 : branch === 'land' ? 140 : branch === 'air' ? 150 : 170;
  const logisticsCostM = branch === 'combined' ? 150 : branch === 'naval' ? 110 : 90;
  const costB = Number(((fuelCostM + ammoCostM + logisticsCostM) / 1000).toFixed(2));
  const durationDays = branch === 'combined' ? 21 : branch === 'naval' ? 16 : 12;

  if (player.economy.treasuryB < costB) {
    return {
      state,
      ok: false,
      msgAr: `السيولة غير كافية — يتطلب التدريب $${costB} مليار (وقود $${fuelCostM}M · ذخيرة $${ammoCostM}M · إمداد $${logisticsCostM}M).`,
      msgEn: `Insufficient treasury — requires $${costB}B (fuel $${fuelCostM}M · ammo $${ammoCostM}M · logistics $${logisticsCostM}M).`,
    };
  }

  player.economy.treasuryB = Number((player.economy.treasuryB - costB).toFixed(2));
  const readinessGain = branch === 'combined' ? 4.5 : 3.0;
  const trainingGain = branch === 'combined' ? 5.0 : 3.5;
  const relationGain = branch === 'combined' ? 7 : 5;
  const interoperabilityGain = branch === 'combined' ? 8 : 5;

  const opNames: Record<typeof branch, { ar: string; en: string }> = {
    land: { ar: `درع البر — ${partner.nameAr}`, en: `Iron Shield — ${partner.nameEn}` },
    air: { ar: `نسور السماء — ${partner.nameAr}`, en: `Sky Eagles — ${partner.nameEn}` },
    naval: { ar: `موجة الردع — ${partner.nameAr}`, en: `Deterrence Tide — ${partner.nameEn}` },
    combined: { ar: `النجم الساطع المشترك — ${partner.nameAr}`, en: `Bright Horizon — ${partner.nameEn}` },
  };

  const exAmmo = ensureAmmoInitialized(player);
  const ammoUsed = branch === 'combined' ? 4500 : branch === 'air' ? 2400 : branch === 'naval' ? 1800 : 3200;
  player.military.ammoStock = Math.max(0, exAmmo.stock - ammoUsed);
  for (const u of player.military.equipment) {
    if (branch === 'combined' || u.branch === branch) {
      u.maintenancePct = Number(clamp(u.maintenancePct - 0.5, 35, 100).toFixed(1));
    }
  }

  player.military.readiness = Number(clamp(player.military.readiness + readinessGain, 0, 100).toFixed(1));
  player.military.trainingLevel = Number(clamp(player.military.trainingLevel + trainingGain, 0, 100).toFixed(1));
  partner.military.trainingLevel = Number(clamp(partner.military.trainingLevel + 1.5, 0, 100).toFixed(1));
  next.relations[player.id][partnerId] = clamp(rel + relationGain, -100, 100);
  next.relations[partnerId][player.id] = next.relations[player.id][partnerId];

  const dateLabel = formatGameDate(next.year, next.month, next.language);
  player.military.exercises = [
    {
      id: `ex_${next.turn}_${partnerId}_${Date.now()}`,
      nameAr: opNames[branch].ar,
      nameEn: opNames[branch].en,
      partnerId,
      branch,
      turn: next.turn,
      dateLabel,
      costB,
      durationDays,
      readinessGain,
      trainingGain,
      relationGain,
      interoperabilityGain,
      fuelCostM,
      ammoCostM,
      logisticsCostM,
    },
    ...(player.military.exercises ?? []),
  ].slice(0, 20);

  next.diplomaticMemory.unshift({
    id: `mem_ex_${Date.now()}`,
    countryId: partnerId,
    turn: next.turn,
    dateLabel,
    fact: next.language === 'ar'
      ? `اكتملت مناورة ${opNames[branch].ar} (${durationDays} يوماً · $${costB}B).`
      : `Completed ${opNames[branch].en} (${durationDays} days · $${costB}B).`,
    impact: relationGain,
    type: 'aid',
  });
  next.updatedAt = new Date().toISOString();
  return {
    state: next,
    ok: true,
    msgAr: `اكتملت مناورة ${opNames[branch].ar} (${durationDays} يوماً): جاهزية +${readinessGain}، تدريب +${trainingGain}، علاقات +${relationGain} (التكلفة $${costB}B).`,
    msgEn: `${opNames[branch].en} (${durationDays}d) complete: readiness +${readinessGain}, training +${trainingGain}, rel +${relationGain} ($${costB}B).`,
  };
}

export function buildMilitaryBase(
  state: GameState,
  payload: {
    nameAr: string;
    nameEn: string;
    hostCountryId: string;
    type: 'land' | 'air' | 'naval' | 'joint';
    troopsK: number;
    tier?: 1 | 2 | 3;
  }
): SimActionResult {
  const next: GameState = structuredClone(state);
  const player = next.countries[next.playerCountryId];
  const host = next.countries[payload.hostCountryId];
  if (!host) {
    return { state, ok: false, msgAr: 'الدولة المضيفة غير صالحة.', msgEn: 'Invalid host country.' };
  }
  const tier: 1 | 2 | 3 = payload.tier ?? 2;
  const isOverseas = host.id !== player.id;
  const rel = next.relations[player.id]?.[host.id] ?? 100;
  if (isOverseas) {
    const hasDefensePact = next.treaties.some(
      (t) =>
        t.status === 'active' &&
        (t.type === 'defense_coop' || t.type === 'mutual_defense') &&
        t.parties.includes(player.id) &&
        t.parties.includes(host.id)
    );
    if (!hasDefensePact && rel < 25) {
      return {
        state,
        ok: false,
        msgAr: `إنشاء قاعدة في ${host.nameAr} يتطلب علاقة ≥ 25 أو ميثاق دفاع مشترك.`,
        msgEn: `Overseas base in ${host.nameEn} requires relations ≥ 25 or a defense pact.`,
      };
    }
  }
  const tierMult = tier === 3 ? 1.8 : tier === 2 ? 1.25 : 0.85;
  const buildCostB = Number(((isOverseas ? 1.55 : 0.78) * tierMult).toFixed(2));
  if (player.economy.treasuryB < buildCostB) {
    return {
      state,
      ok: false,
      msgAr: `السيولة غير كافية — تكلفة الإنشاء $${buildCostB} مليار.`,
      msgEn: `Insufficient treasury — build cost $${buildCostB}B.`,
    };
  }

  // Materialize bases array lazily if missing
  if (!player.military.bases || player.military.bases.length === 0) {
    player.military.bases = getEffectiveBases(player);
  }
  const hq = player.military.bases[0];
  const troops = Math.max(1, Math.min(payload.troopsK, Math.max(0, hq.troopsK - 1)));
  if (hq.troopsK - troops < 1) {
    return { state, ok: false, msgAr: 'يجب إبقاء قوات كافية في القيادة المركزية.', msgEn: 'Must keep minimum troops at Central HQ.' };
  }

  hq.troopsK = Number((hq.troopsK - troops).toFixed(1));
  player.economy.treasuryB = Number((player.economy.treasuryB - buildCostB).toFixed(2));
  const distKm = isOverseas ? haversineKm(player.capitalCoords, host.capitalCoords) : 250;
  const supplyLinesPct = isOverseas ? Math.round(clamp(96 - distKm / 140 + (tier * 3), 48, 95)) : 100;
  const annualRentB = isOverseas
    ? Number((clamp(host.economy.gdpB * 0.0004, 0.08, 0.65) * tierMult).toFixed(2))
    : 0;
  if (isOverseas && annualRentB > 0) {
    host.economy.treasuryB = Number((host.economy.treasuryB + annualRentB * 0.5).toFixed(2));
  }
  const reachKm = (payload.type === 'air' ? 1100 : payload.type === 'naval' ? 1400 : 500) + (tier - 1) * 350;
  const hostApprovalPct = isOverseas ? Math.round(clamp(55 + rel * 0.4, 40, 96)) : 100;

  const jitterLon = isOverseas ? 1.6 : (player.military.bases.length % 3 - 1) * 1.1;
  const jitterLat = isOverseas ? -1.1 : ((player.military.bases.length + 1) % 3 - 1) * 0.9;
  const infraAr =
    tier === 3
      ? 'قيادة استراتيجية متكاملة · مدارج ثقيلة · أرصفة عميقة · دفاع جوي'
      : tier === 2
      ? 'قاعدة إقليمية · مخازن وقود وذخيرة · صيانة وإمداد'
      : 'نقطة أمامية · مهبط تكتيكي · مركز استطلاع واتصال';
  const infraEn =
    tier === 3
      ? 'Strategic hub · Heavy runways · Deep piers · Air defense'
      : tier === 2
      ? 'Regional base · Fuel & ammo depots · Logistics bay'
      : 'Forward outpost · Tactical strip · Recon & comms';

  const monthlyCostM = Math.round(
    (isOverseas ? 16 + troops * 2.1 + (annualRentB * 1000) / 12 : 7 + troops * 1.1) * (tier === 3 ? 1.2 : 1.0)
  );

  const newBase: MilitaryBase = {
    id: `base_${next.turn}_${Date.now()}`,
    nameAr: payload.nameAr.trim() || `قاعدة ${host.capitalAr}`,
    nameEn: payload.nameEn.trim() || `${host.capitalEn} Base`,
    hostCountryId: host.id,
    type: payload.type,
    troopsK: troops,
    coords: [host.capitalCoords[0] + jitterLon, host.capitalCoords[1] + jitterLat],
    monthlyCostM,
    readiness: isOverseas ? Math.min(92, Math.round(supplyLinesPct)) : 90,
    isOverseas,
    tier,
    annualRentB,
    supplyLinesPct,
    reachKm,
    hostApprovalPct,
    infraNoteAr: infraAr,
    infraNoteEn: infraEn,
  };
  player.military.bases.push(newBase);
  recalcCountryBudget(player, next);
  next.updatedAt = new Date().toISOString();
  return {
    state: next,
    ok: true,
    msgAr: `تم إنشاء ${newBase.nameAr} (المستوى ${tier}) بتكلفة $${buildCostB}B · إمداد ${supplyLinesPct}% · مدى ${reachKm}كم${isOverseas ? ` · إيجار $${annualRentB}B/سنة` : ''}.`,
    msgEn: `Established ${newBase.nameEn} (Tier ${tier}) for $${buildCostB}B · supply ${supplyLinesPct}% · reach ${reachKm}km${isOverseas ? ` · rent $${annualRentB}B/yr` : ''}.`,
  };
}

export function transferTroopsBetweenBases(
  state: GameState,
  fromBaseId: string,
  toBaseId: string,
  troopsK: number
): SimActionResult {
  const next: GameState = structuredClone(state);
  const player = next.countries[next.playerCountryId];
  if (!player.military.bases || player.military.bases.length === 0) {
    player.military.bases = getEffectiveBases(player);
  }
  const from = player.military.bases.find((b) => b.id === fromBaseId);
  const to = player.military.bases.find((b) => b.id === toBaseId);
  if (!from || !to || from.id === to.id) {
    return { state, ok: false, msgAr: 'يرجى اختيار قاعدتين مختلفتين.', msgEn: 'Select two different bases.' };
  }
  const qty = Math.max(1, Math.round(troopsK));
  if (from.troopsK < qty + 1) {
    return { state, ok: false, msgAr: 'القوات في القاعدة المصدر غير كافية للنقل.', msgEn: 'Insufficient troops at source base.' };
  }
  const transportCostB = Number(((from.isOverseas || to.isOverseas ? 0.12 : 0.04) * (qty / 5)).toFixed(2));
  if (player.economy.treasuryB < transportCostB) {
    return { state, ok: false, msgAr: `تكلفة النقل $${transportCostB} مليار غير متوفرة.`, msgEn: `Insufficient treasury for transfer ($${transportCostB}B).` };
  }
  from.troopsK = Number((from.troopsK - qty).toFixed(1));
  to.troopsK = Number((to.troopsK + qty).toFixed(1));
  player.economy.treasuryB = Number((player.economy.treasuryB - transportCostB).toFixed(2));
  next.updatedAt = new Date().toISOString();
  return {
    state: next,
    ok: true,
    msgAr: `تم نقل ${qty} ألف جندي من ${from.nameAr} إلى ${to.nameAr}.`,
    msgEn: `Transferred ${qty}K troops from ${from.nameEn} to ${to.nameEn}.`,
  };
}

export function deployNavalFleet(
  state: GameState,
  payload: {
    nameAr: string;
    nameEn: string;
    seaZoneId: SeaZoneId;
    shipsCount: number;
    mission: 'patrol' | 'escort' | 'deterrence' | 'blockade';
  }
): SimActionResult {
  const next: GameState = structuredClone(state);
  const player = next.countries[next.playerCountryId];
  const totalShips = getTotalNavalShips(player);
  const deployed = getDeployedNavalShips(player);
  const avail = totalShips - deployed;
  if (totalShips === 0) {
    return { state, ok: false, msgAr: 'لا تمتلك دولتك سفناً حربية في الأسطول حالياً.', msgEn: 'Your nation currently has no naval vessels.' };
  }
  const ships = Math.max(1, Math.min(payload.shipsCount, avail));
  if (avail < 1) {
    return { state, ok: false, msgAr: 'جميع السفن الحربية منتشرة حالياً في البحار.', msgEn: 'All naval ships are already deployed at sea.' };
  }
  const zone = SEA_ZONES.find((z) => z.id === payload.seaZoneId);
  if (!zone) {
    return { state, ok: false, msgAr: 'منطقة بحرية غير صالحة.', msgEn: 'Invalid sea zone.' };
  }
  const navalUnits = player.military.equipment.filter((u) => u.branch === 'naval');
  const flagship = navalUnits[0]?.name ?? 'Task Force Vessel';
  const avgPower = navalUnits.length > 0
    ? navalUnits.reduce((s, u) => s + u.combatPower * u.quantity, 0) / Math.max(1, totalShips)
    : 50;

  const monthlyCostM = Math.round(ships * (payload.mission === 'blockade' ? 14 : payload.mission === 'deterrence' ? 11 : 7));
  const deployCostB = Number((ships * 0.03).toFixed(2));
  if (player.economy.treasuryB < deployCostB) {
    return { state, ok: false, msgAr: `السيولة غير كافية لتكلفة الإبحار ($${deployCostB}B).`, msgEn: `Insufficient treasury for deployment ($${deployCostB}B).` };
  }

  player.economy.treasuryB = Number((player.economy.treasuryB - deployCostB).toFixed(2));
  const fleet: FleetDeployment = {
    id: `flt_${next.turn}_${Date.now()}`,
    nameAr: payload.nameAr.trim() || `مجموعة مهام ${zone.nameAr}`,
    nameEn: payload.nameEn.trim() || `${zone.nameEn} Task Group`,
    seaZoneId: zone.id,
    shipsCount: ships,
    flagshipName: flagship,
    mission: payload.mission,
    monthlyCostM,
    combatPower: Math.round(ships * avgPower),
    deployedTurn: next.turn,
  };
  player.military.fleets = [...(player.military.fleets ?? []), fleet];
  recalcCountryBudget(player, next);
  next.updatedAt = new Date().toISOString();
  return {
    state: next,
    ok: true,
    msgAr: `تم نشر ${fleet.nameAr} (${ships} سفن) في ${zone.nameAr}.`,
    msgEn: `Deployed ${fleet.nameEn} (${ships} ships) to ${zone.nameEn}.`,
  };
}

export function recallNavalFleet(state: GameState, fleetId: string): SimActionResult {
  const next: GameState = structuredClone(state);
  const player = next.countries[next.playerCountryId];
  const existing = (player.military.fleets ?? []).find((f) => f.id === fleetId);
  if (!existing) return { state, ok: false, msgAr: 'الأسطول غير موجود.', msgEn: 'Fleet not found.' };
  player.military.fleets = (player.military.fleets ?? []).filter((f) => f.id !== fleetId);
  recalcCountryBudget(player, next);
  next.updatedAt = new Date().toISOString();
  return {
    state: next,
    ok: true,
    msgAr: `عاد ${existing.nameAr} إلى الموانئ الوطنية.`,
    msgEn: `${existing.nameEn} returned to home port.`,
  };
}

export function proposeMilitaryPact(
  state: GameState,
  partnerId: string,
  type: 'defense_coop' | 'mutual_defense' | 'non_aggression',
  financialObligationB = 0
): SimActionResult {
  const next: GameState = structuredClone(state);
  const player = next.countries[next.playerCountryId];
  const partner = next.countries[partnerId];
  if (!partner || partnerId === player.id) {
    return { state, ok: false, msgAr: 'اختر دولة شريكة صالحة.', msgEn: 'Select a valid partner country.' };
  }
  const already = next.treaties.some(
    (t) => t.status === 'active' && t.type === type && t.parties.includes(player.id) && t.parties.includes(partnerId)
  );
  if (already) {
    return { state, ok: false, msgAr: 'هذا الميثاق سارٍ بالفعل مع هذه الدولة.', msgEn: 'This military pact is already active.' };
  }
  const rel = next.relations[player.id]?.[partnerId] ?? 0;
  const evalRes = evaluateTreatyLocally(partner, player, rel, type, financialObligationB, next.language);
  const titleAr = `${TREATY_META[type].ar}: ${player.nameAr} – ${partner.nameAr}`;
  const titleEn = `${TREATY_META[type].en}: ${player.nameEn} – ${partner.nameEn}`;
  const treaty: Treaty = {
    id: `trt_mil_${next.turn}_${Date.now()}`,
    type,
    titleAr,
    titleEn,
    parties: [player.id, partnerId],
    proposedBy: player.id,
    status: evalRes.decision === 'accept' ? 'active' : evalRes.decision === 'counteroffer' ? 'counteroffer' : evalRes.decision === 'reject' ? 'rejected' : 'pending',
    termsAr: `إطار رسمي لـ ${TREATY_META[type].ar} يشمل تنسيق الجاهزية والمعلومات العسكرية والالتزام بعدم الاعتداء المتبادل.`,
    termsEn: `Formal ${TREATY_META[type].en} covering defense coordination, intelligence sharing, and mutual security guarantees.`,
    financialObligationB,
    durationMonths: 60,
    remainingMonths: 60,
    effectiveTurn: evalRes.decision === 'accept' ? next.turn : undefined,
    approvals: { [player.id]: true, [partnerId]: evalRes.decision === 'accept' },
    enforcementAr: 'التزامات متبادلة عبر وزارتي الدفاع والخارجية.',
    enforcementEn: 'Enforced jointly via Defense and Foreign Ministries.',
    conditionsAr: 'عدم الانخراط في تحالفات معادية للطرف الآخر.',
    conditionsEn: 'Non-participation in hostile coalitions against the partner.',
    counterNote: evalRes.counterTerms,
  };
  next.treaties.unshift(treaty);

  if (evalRes.decision === 'accept') {
    const boost = TREATY_META[type].relBoost;
    next.relations[player.id][partnerId] = clamp(rel + boost, -100, 100);
    next.relations[partnerId][player.id] = next.relations[player.id][partnerId];
    return {
      state: next,
      ok: true,
      msgAr: `وافقت ${partner.nameAr} وتم تفعيل ${TREATY_META[type].ar} (+${boost} علاقات).`,
      msgEn: `${partner.nameEn} accepted and activated the ${TREATY_META[type].en} (+${boost} relations).`,
    };
  }
  return {
    state: next,
    ok: false,
    msgAr: `رد ${partner.nameAr}: ${evalRes.reason}`,
    msgEn: `${partner.nameEn} response: ${evalRes.reason}`,
  };
}

export function buildResourceFactory(state: GameState, blueprintId: string): SimActionResult {
  const next: GameState = structuredClone(state);
  const player = next.countries[next.playerCountryId];
  const bp = RESOURCE_FACTORY_BLUEPRINTS.find((b) => b.id === blueprintId);
  if (!bp) {
    return { state, ok: false, msgAr: 'مخطط المصنع غير معروف.', msgEn: 'Factory blueprint not found.' };
  }
  const res = player.resources[bp.resourceKey];
  const resLabelAr = RESOURCE_META[bp.resourceKey].ar;
  const resLabelEn = RESOURCE_META[bp.resourceKey].en;
  if (!res || (res.production < bp.minProduction && res.reserves < bp.minReserves)) {
    return {
      state,
      ok: false,
      msgAr: `لا يمكن بناء ${bp.nameAr}: مورد (${resLabelAr}) غير كافٍ محلياً (إنتاج ${res?.production ?? 0}، احتياطي ${res?.reserves ?? 0}). لا يتم إنشاء موارد وهمية.`,
      msgEn: `Cannot build ${bp.nameEn}: insufficient domestic ${resLabelEn} (output ${res?.production ?? 0}, reserves ${res?.reserves ?? 0}). No fake resources created.`,
    };
  }
  if (player.economy.treasuryB < bp.buildCostB) {
    return {
      state,
      ok: false,
      msgAr: `السيولة غير كافية — تكلفة البناء $${bp.buildCostB} مليار.`,
      msgEn: `Insufficient treasury — build cost $${bp.buildCostB}B.`,
    };
  }

  player.economy.treasuryB = Number((player.economy.treasuryB - bp.buildCostB).toFixed(2));
  const existing = player.industries.find((f) => f.id === `${player.id}_${bp.id}` || f.requiredResource === bp.resourceKey);
  if (existing) {
    existing.facilities += 1;
    existing.workersK += bp.workersK;
    existing.monthlyOutputM += bp.monthlyOutputM;
    existing.operatingCostM += bp.operatingCostM;
  } else {
    player.industries.push({
      id: `${player.id}_${bp.id}`,
      nameAr: bp.nameAr,
      nameEn: bp.nameEn,
      category: bp.category,
      requiredResource: bp.resourceKey,
      facilities: 1,
      capacityPct: 78,
      workersK: bp.workersK,
      monthlyOutputM: bp.monthlyOutputM,
      operatingCostM: bp.operatingCostM,
      maintenancePct: 90,
      buildCostB: bp.buildCostB,
    });
  }
  recalcCountryBudget(player, next);
  next.updatedAt = new Date().toISOString();
  return {
    state: next,
    ok: true,
    msgAr: `تم إنشاء ${bp.nameAr} اعتماداً على موارد (${resLabelAr}) المتوفرة فعلياً.`,
    msgEn: `Constructed ${bp.nameEn} powered by verified domestic ${resLabelEn}.`,
  };
}

export function toggleStrategicProgram(state: GameState, programId: string): SimActionResult {
  const next: GameState = structuredClone(state);
  const player = next.countries[next.playerCountryId];
  const prog = STRATEGIC_PROGRAMS.find((p) => p.id === programId);
  if (!prog) {
    return { state, ok: false, msgAr: 'البرنامج غير موجود.', msgEn: 'Program not found.' };
  }
  const active = player.economy.activePrograms ?? [];
  if (active.includes(programId)) {
    player.economy.activePrograms = active.filter((id) => id !== programId);
    recalcCountryBudget(player, next);
    next.updatedAt = new Date().toISOString();
    return {
      state: next,
      ok: true,
      msgAr: `تم إيقاف برنامج: ${prog.titleAr}.`,
      msgEn: `Deactivated program: ${prog.titleEn}.`,
    };
  }
  if (player.economy.treasuryB < prog.upfrontCostB) {
    return {
      state,
      ok: false,
      msgAr: `السيولة غير كافية لتفعيل البرنامج ($${prog.upfrontCostB} مليار).`,
      msgEn: `Insufficient treasury to launch ($${prog.upfrontCostB}B).`,
    };
  }
  player.economy.treasuryB = Number((player.economy.treasuryB - prog.upfrontCostB).toFixed(2));
  player.economy.activePrograms = [...active, programId];
  if (programId === 'prog_swf') {
    player.economy.sovereignFundB = Number(((player.economy.sovereignFundB ?? 0) + prog.upfrontCostB).toFixed(2));
  }
  recalcCountryBudget(player, next);
  next.updatedAt = new Date().toISOString();
  return {
    state: next,
    ok: true,
    msgAr: `تم تفعيل برنامج: ${prog.titleAr}.`,
    msgEn: `Activated program: ${prog.titleEn}.`,
  };
}

export function setCentralBankRate(state: GameState, ratePct: number): GameState {
  const next: GameState = structuredClone(state);
  const player = next.countries[next.playerCountryId];
  player.economy.interestRatePct = Number(clamp(ratePct, 1, 25).toFixed(2));
  recalcCountryBudget(player, next);
  next.updatedAt = new Date().toISOString();
  return next;
}

export function toggleAutoTrade(state: GameState): GameState {
  const next: GameState = structuredClone(state);
  const player = next.countries[next.playerCountryId];
  player.economy.autoTradeEnabled = !(player.economy.autoTradeEnabled ?? true);
  next.updatedAt = new Date().toISOString();
  return next;
}

export function getDeployedEquipmentQty(country: CountryData, equipmentId: string): number {
  return (country.military.weaponDeployments ?? [])
    .filter((d) => d.equipmentId === equipmentId)
    .reduce((sum, d) => sum + d.quantity, 0);
}

export function deployWeaponInsideCountry(
  state: GameState,
  payload: {
    equipmentId: string;
    quantity: number;
    regionIndex: number;
    role: WeaponDeployment['role'];
  }
): SimActionResult {
  const next: GameState = structuredClone(state);
  const player = next.countries[next.playerCountryId];
  const eq = player.military.equipment.find((u) => u.id === payload.equipmentId);
  if (!eq) {
    return { state, ok: false, msgAr: 'المعدة العسكرية غير موجودة في الترسانة.', msgEn: 'Equipment not found in arsenal.' };
  }
  const alreadyDeployed = getDeployedEquipmentQty(player, eq.id);
  const available = Math.max(0, eq.quantity - alreadyDeployed);
  const qty = Math.max(1, Math.min(Math.round(payload.quantity), available));
  if (available < 1) {
    return {
      state,
      ok: false,
      msgAr: `جميع وحدات (${eq.name}) منتشرة بالفعل داخل الدولة.`,
      msgEn: `All (${eq.name}) units are already stationed domestically.`,
    };
  }
  const divisions = player.divisions.length > 0
    ? player.divisions
    : [{ nameAr: player.capitalAr, nameEn: player.capitalEn, populationM: player.population.totalM, economicSharePct: 100, infrastructurePct: 75 }];
  const idx = Math.max(0, Math.min(divisions.length - 1, payload.regionIndex));
  const div = divisions[idx];

  // Spread domestic regional markers cleanly around the capital
  const angle = (idx / Math.max(1, divisions.length)) * Math.PI * 2 + 0.4;
  const dist = idx === 0 ? 0.25 : 1.15 + (idx % 2) * 0.55;
  const coords: [number, number] = [
    Number((player.capitalCoords[0] + Math.cos(angle) * dist * 1.15).toFixed(2)),
    Number((player.capitalCoords[1] + Math.sin(angle) * dist * 0.85).toFixed(2)),
  ];

  const dep: WeaponDeployment = {
    id: `wdp_${next.turn}_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
    equipmentId: eq.id,
    equipmentName: eq.name,
    branch: eq.branch,
    quantity: qty,
    regionNameAr: div.nameAr,
    regionNameEn: div.nameEn,
    coords,
    role: payload.role,
    deployedTurn: next.turn,
  };
  player.military.weaponDeployments = [dep, ...(player.military.weaponDeployments ?? [])];
  player.military.readiness = Number(clamp(player.military.readiness + 0.4, 25, 100).toFixed(1));
  next.updatedAt = new Date().toISOString();
  return {
    state: next,
    ok: true,
    msgAr: `تم نشر ${qty} × ${eq.name} في ${div.nameAr} داخل الدولة.`,
    msgEn: `Stationed ${qty} × ${eq.name} in ${div.nameEn}.`,
  };
}

export function removeWeaponDeployment(state: GameState, deploymentId: string): SimActionResult {
  const next: GameState = structuredClone(state);
  const player = next.countries[next.playerCountryId];
  const exists = (player.military.weaponDeployments ?? []).find((d) => d.id === deploymentId);
  if (!exists) return { state, ok: false, msgAr: 'الموقع غير موجود.', msgEn: 'Deployment not found.' };
  player.military.weaponDeployments = (player.military.weaponDeployments ?? []).filter((d) => d.id !== deploymentId);
  next.updatedAt = new Date().toISOString();
  return {
    state: next,
    ok: true,
    msgAr: `تمت إعادة ${exists.quantity} × ${exists.equipmentName} إلى الاحتياط المركزي.`,
    msgEn: `Recalled ${exists.quantity} × ${exists.equipmentName} to central reserve.`,
  };
}

export type CheatAction =
  | 'add_cash_50b'
  | 'add_cash_500b'
  | 'zero_debt'
  | 'max_stability'
  | 'max_military'
  | 'instant_orders'
  | 'max_tech'
  | 'all_allies'
  | 'boost_gdp'
  | 'fill_resources';

export function applyCheatAction(state: GameState, action: CheatAction): SimActionResult {
  if (!state.cheatModeEnabled) {
    return {
      state,
      ok: false,
      msgAr: 'فعّل وضع الغش أولاً لاستخدام أدوات التحكم السريع.',
      msgEn: 'Enable Cheat Mode first to use sandbox overrides.',
    };
  }
  const next: GameState = structuredClone(state);
  const p = next.countries[next.playerCountryId];

  let msgAr = '';
  let msgEn = '';

  switch (action) {
    case 'add_cash_50b':
      p.economy.treasuryB = Number((p.economy.treasuryB + 50).toFixed(2));
      msgAr = 'تمت إضافة +$50 مليار إلى الخزينة.';
      msgEn = 'Added +$50B to treasury.';
      break;
    case 'add_cash_500b':
      p.economy.treasuryB = Number((p.economy.treasuryB + 500).toFixed(2));
      msgAr = 'تمت إضافة +$500 مليار إلى الخزينة.';
      msgEn = 'Added +$500B to treasury.';
      break;
    case 'zero_debt':
      p.economy.debtB = 0;
      p.economy.inflationPct = 2.0;
      msgAr = 'تم تصفير الدين العام وخفض التضخم إلى 2%.';
      msgEn = 'Public debt cleared and inflation set to 2%.';
      break;
    case 'max_stability':
      p.government.stability = 99;
      p.government.approval = 99;
      p.government.corruption = 5;
      p.government.securityIndex = 99;
      p.population.satisfaction = 98;
      p.population.protestRisk = 2;
      p.population.strikeActive = false;
      msgAr = 'تم رفع الاستقرار والشعبية والأمن والرضا إلى الحد الأقصى.';
      msgEn = 'Maxed stability, approval, security, and satisfaction.';
      break;
    case 'max_military':
      p.military.readiness = 100;
      p.military.trainingLevel = 100;
      p.military.domesticDefenseCapacity = 100;
      p.military.equipment.forEach((u) => { u.maintenancePct = 100; });
      msgAr = 'تم رفع جاهزية الجيش والتدريب والصيانة إلى 100%.';
      msgEn = 'Maxed military readiness, training, and maintenance to 100%.';
      break;
    case 'instant_orders': {
      let delivered = 0;
      for (const item of p.military.procurementQueue) {
        const existing = p.military.equipment.find((u) => u.name === item.name);
        if (existing) {
          existing.quantity += item.quantity;
        } else {
          const cat = EQUIPMENT_CATALOG.find((c) => c.id === item.equipmentId);
          if (cat) {
            p.military.equipment.push({
              id: `${p.id}_${cat.id}_${Date.now()}_${delivered}`,
              branch: cat.branch,
              category: cat.category,
              name: cat.name,
              manufacturerCountry: cat.manufacturerCountry,
              introYear: cat.introYear,
              status: 'active',
              quantity: item.quantity,
              maintenancePct: 100,
              unitCostM: cat.unitCostM,
              monthlyOpCostM: cat.monthlyOpCostM,
              combatPower: cat.combatPower,
            });
          }
        }
        delivered += item.quantity;
      }
      p.military.procurementQueue = [];
      msgAr = `تم تسليم جميع صفقات الأسلحة المعلقة فوراً (${delivered} وحدة).`;
      msgEn = `Delivered all pending arms orders immediately (${delivered} units).`;
      break;
    }
    case 'max_tech':
      for (const k of Object.keys(p.research) as TechBranchKey[]) {
        p.research[k].level = 10;
        p.research[k].progress = 0;
      }
      msgAr = 'تمت ترقية جميع مسارات البحث والتقنية إلى المستوى 10.';
      msgEn = 'Upgraded all research branches to Level 10.';
      break;
    case 'all_allies':
      for (const id of Object.keys(next.countries)) {
        if (id === p.id) continue;
        next.relations[p.id][id] = 100;
        next.relations[id][p.id] = 100;
      }
      msgAr = 'تم رفع العلاقات مع جميع دول العالم إلى +100 (حلفاء).';
      msgEn = 'Raised diplomatic relations with all nations to +100.';
      break;
    case 'boost_gdp':
      p.economy.gdpB = Number((p.economy.gdpB * 1.5).toFixed(2));
      p.economy.gdpGrowthPct = 9.0;
      p.economy.gdpPerCapita = Math.round((p.economy.gdpB * 1000) / Math.max(0.1, p.population.totalM));
      msgAr = 'تمت مضاعفة الناتج المحلي بنسبة +50% ونمو سنوي 9%.';
      msgEn = 'Boosted GDP by +50% with 9% growth.';
      break;
    case 'fill_resources':
      for (const k of Object.keys(p.resources) as ResourceKey[]) {
        p.resources[k].reserves = Math.max(p.resources[k].reserves, 800);
        p.resources[k].production = Math.max(p.resources[k].production, 45);
        p.resources[k].investmentLevel = 10;
      }
      msgAr = '[وضع الغش] تمت تعبئة جميع الموارد الطبيعية للدولة (تجاوز قواعد الواقعية).';
      msgEn = '[Cheat] Filled all domestic natural resources (overrides realism lock).';
      break;
  }

  recalcCountryBudget(p, next);
  next.updatedAt = new Date().toISOString();
  return { state: next, ok: true, msgAr, msgEn };
}

export function getMinistryOptimalPct(country: CountryData): number {
  const g = country.government;
  const aiLvl = country.research.ai?.level ?? 1;
  // Share needed to hit 98% max ministry performance
  const needed = (98 - 42 + g.corruption * 0.25 - aiLvl * 1.4) / 4.5;
  return Number(clamp(needed, 4.5, 16.5).toFixed(1));
}

export function getMinistryInvestmentNeedB(country: CountryData, key: MinistryKey): { neededB: number; optimalPct: number; excessPct: number; excessMonthlyRefundB: number } {
  const m = country.government.ministries.find((x) => x.key === key);
  const optimalPct = getMinistryOptimalPct(country);
  if (!m) return { neededB: 0, optimalPct, excessPct: 0, excessMonthlyRefundB: 0 };
  const totalPct = country.government.ministries.reduce((s, x) => s + x.budgetPct, 0) || 100;
  const excessPct = Number(Math.max(0, m.budgetPct - optimalPct).toFixed(1));
  const excessMonthlyRefundB = Number(((country.economy.annualExpenseB * (excessPct / totalPct)) / 12).toFixed(2));
  const gapPerf = Math.max(0, 98 - m.performance);
  const gapShare = Math.max(0, optimalPct - m.budgetPct);
  const neededB = Number(Math.max(0, gapPerf * 0.045 + gapShare * 0.14).toFixed(2));
  return { neededB, optimalPct, excessPct, excessMonthlyRefundB };
}

export function investInMinistry(state: GameState, key: MinistryKey, allocatedB: number): SimActionResult & { spentB: number; refundB: number } {
  const next: GameState = structuredClone(state);
  const p = next.countries[next.playerCountryId];
  const m = p.government.ministries.find((x) => x.key === key);
  if (!m) {
    return { state, ok: false, spentB: 0, refundB: allocatedB, msgAr: 'الوزارة غير موجودة.', msgEn: 'Ministry not found.' };
  }
  const budgetCap = Math.max(0, Number(Math.min(allocatedB, p.economy.treasuryB).toFixed(2)));
  if (budgetCap <= 0) {
    return { state, ok: false, spentB: 0, refundB: 0, msgAr: 'السيولة في الخزينة غير كافية للاستثمار.', msgEn: 'Insufficient treasury liquidity.' };
  }
  const { neededB, optimalPct } = getMinistryInvestmentNeedB(p, key);
  if (neededB <= 0.01) {
    return {
      state: next,
      ok: true,
      spentB: 0,
      refundB: budgetCap,
      msgAr: `${MINISTRY_META[key].ar} مكتفية تماماً (${Math.round(m.performance)}%) — لم يُنفق شيء ورُدّ كامل المبلغ $${budgetCap.toFixed(2)}B للخزينة.`,
      msgEn: `${MINISTRY_META[key].en} is already at peak efficiency (${Math.round(m.performance)}%) — $0 spent, $${budgetCap.toFixed(2)}B refunded to treasury.`,
    };
  }
  const spentB = Number(Math.min(budgetCap, neededB).toFixed(2));
  const refundB = Number(Math.max(0, allocatedB - spentB).toFixed(2));
  const ratio = spentB / Math.max(0.01, neededB);
  p.economy.treasuryB = Number((p.economy.treasuryB - spentB).toFixed(2));
  p.economy.lastInvestmentRefundB = refundB;
  m.performance = Number(clamp(m.performance + (98 - m.performance) * Math.min(1, ratio), 20, 98).toFixed(1));
  if (m.budgetPct < optimalPct) {
    m.budgetPct = Number(clamp(m.budgetPct + (optimalPct - m.budgetPct) * Math.min(1, ratio), 1, 25).toFixed(1));
  }
  recalcCountryBudget(p, next);
  next.updatedAt = new Date().toISOString();
  return {
    state: next,
    ok: true,
    spentB,
    refundB,
    msgAr: refundB > 0
      ? `استثمار ${MINISTRY_META[key].ar}: تم إنفاق $${spentB.toFixed(2)}B فقط (كامل احتياج الوزارة) ورُدّ الفائض $${refundB.toFixed(2)}B لخزينة الدولة.`
      : `تم استثمار $${spentB.toFixed(2)}B في ${MINISTRY_META[key].ar} ورفع الأداء إلى ${Math.round(m.performance)}%.`,
    msgEn: refundB > 0
      ? `${MINISTRY_META[key].en}: spent only $${spentB.toFixed(2)}B needed and refunded $${refundB.toFixed(2)}B back to treasury.`
      : `Invested $${spentB.toFixed(2)}B into ${MINISTRY_META[key].en} (performance ${Math.round(m.performance)}%).`,
  };
}

export function getResourceInvestmentNeedB(country: CountryData, key: ResourceKey): number {
  const r = country.resources[key];
  if (!r || r.reserves <= 0 || r.investmentLevel >= 10) return 0;
  const remainingLevels = 10 - r.investmentLevel;
  // Realistic scaling: lower reserves need less expansion capital
  const reserveFactor = clamp(r.reserves / 220, 0.25, 1.0);
  return Number((remainingLevels * 1.2 * reserveFactor).toFixed(2));
}

export function investInResourceSector(state: GameState, key: ResourceKey, allocatedB: number): SimActionResult & { spentB: number; refundB: number } {
  const next: GameState = structuredClone(state);
  const p = next.countries[next.playerCountryId];
  const r = p.resources[key];
  if (!r || r.reserves <= 0) {
    return { state, ok: false, spentB: 0, refundB: allocatedB, msgAr: 'المورد غير متوفر محلياً ولا يمكن الاستثمار فيه.', msgEn: 'Resource unavailable domestically.' };
  }
  const neededB = getResourceInvestmentNeedB(p, key);
  if (neededB <= 0.01) {
    return {
      state: next,
      ok: true,
      spentB: 0,
      refundB: allocatedB,
      msgAr: `قطاع ${RESOURCE_META[key].ar} بلغ السعة القصوى (م10) — لم يُنفق شيء ورُدّ $${allocatedB.toFixed(2)}B للخزينة.`,
      msgEn: `${RESOURCE_META[key].en} is at max level (L10) — $0 spent, $${allocatedB.toFixed(2)}B refunded.`,
    };
  }
  const budgetCap = Number(Math.min(allocatedB, p.economy.treasuryB).toFixed(2));
  if (budgetCap <= 0) {
    return { state, ok: false, spentB: 0, refundB: 0, msgAr: 'السيولة في الخزينة غير كافية.', msgEn: 'Insufficient treasury liquidity.' };
  }
  const spentB = Number(Math.min(budgetCap, neededB).toFixed(2));
  const refundB = Number(Math.max(0, allocatedB - spentB).toFixed(2));
  const unitCostB = Number((1.2 * clamp(r.reserves / 220, 0.25, 1.0)).toFixed(2));
  const levelsGain = Math.max(0.2, Math.min(10 - r.investmentLevel, spentB / Math.max(0.15, unitCostB)));
  const newLevel = Math.min(10, Math.round((r.investmentLevel + levelsGain) * 10) / 10);
  const effectiveStep = newLevel - r.investmentLevel;
  r.investmentLevel = Math.min(10, Math.round(newLevel));
  if (effectiveStep > 0) {
    r.production = Number((r.production * (1 + effectiveStep * 0.14)).toFixed(1));
  }
  p.economy.treasuryB = Number((p.economy.treasuryB - spentB).toFixed(2));
  p.economy.lastInvestmentRefundB = refundB;
  recalcCountryBudget(p, next);
  next.updatedAt = new Date().toISOString();
  return {
    state: next,
    ok: true,
    spentB,
    refundB,
    msgAr: refundB > 0
      ? `قطاع ${RESOURCE_META[key].ar}: أُنفق $${spentB.toFixed(2)}B فقط حسب الحاجة ورُدّ $${refundB.toFixed(2)}B إلى خزينة الدولة.`
      : `تم تطوير ${RESOURCE_META[key].ar} بمبلغ $${spentB.toFixed(2)}B (المستوى ${r.investmentLevel}).`,
    msgEn: refundB > 0
      ? `${RESOURCE_META[key].en}: spent only $${spentB.toFixed(2)}B needed and refunded $${refundB.toFixed(2)}B to treasury.`
      : `Expanded ${RESOURCE_META[key].en} with $${spentB.toFixed(2)}B (Level ${r.investmentLevel}).`,
  };
}

export function getIndustryInvestmentNeedB(country: CountryData, factoryId: string): number {
  const f = country.industries.find((x) => x.id === factoryId);
  if (!f) return 0;
  const maintNeedB = Math.max(0, 100 - f.maintenancePct) * 0.025;
  const capNeedB = Math.max(0, 98 - f.capacityPct) * 0.03;
  // Total capital needed for full optimization + one expansion facility
  return Number((maintNeedB + capNeedB + f.buildCostB).toFixed(2));
}

export function investInIndustrySector(state: GameState, factoryId: string, allocatedB: number): SimActionResult & { spentB: number; refundB: number } {
  const next: GameState = structuredClone(state);
  const p = next.countries[next.playerCountryId];
  const f = p.industries.find((x) => x.id === factoryId);
  if (!f) {
    return { state, ok: false, spentB: 0, refundB: allocatedB, msgAr: 'القطاع الصناعي غير موجود.', msgEn: 'Industry sector not found.' };
  }
  const budgetCap = Number(Math.min(allocatedB, p.economy.treasuryB).toFixed(2));
  if (budgetCap <= 0) {
    return { state, ok: false, spentB: 0, refundB: 0, msgAr: 'السيولة في الخزينة غير كافية.', msgEn: 'Insufficient treasury liquidity.' };
  }
  const maintNeedB = Number((Math.max(0, 100 - f.maintenancePct) * 0.025).toFixed(2));
  const capNeedB = Number((Math.max(0, 98 - f.capacityPct) * 0.03).toFixed(2));
  let remaining = budgetCap;
  let spentB = 0;

  if (maintNeedB > 0 && remaining > 0) {
    const use = Math.min(remaining, maintNeedB);
    f.maintenancePct = Number(clamp(f.maintenancePct + use / 0.025, 0, 100).toFixed(1));
    spentB += use;
    remaining -= use;
  }
  if (capNeedB > 0 && remaining > 0) {
    const use = Math.min(remaining, capNeedB);
    f.capacityPct = Number(clamp(f.capacityPct + use / 0.03, 0, 98).toFixed(1));
    spentB += use;
    remaining -= use;
  }
  if (remaining >= f.buildCostB) {
    f.facilities += 1;
    f.workersK += 15;
    f.monthlyOutputM = Math.round(f.monthlyOutputM * 1.12);
    spentB += f.buildCostB;
    remaining -= f.buildCostB;
  }

  spentB = Number(spentB.toFixed(2));
  const refundB = Number(Math.max(0, allocatedB - spentB).toFixed(2));
  p.economy.treasuryB = Number((p.economy.treasuryB - spentB).toFixed(2));
  p.economy.lastInvestmentRefundB = refundB;
  recalcCountryBudget(p, next);
  next.updatedAt = new Date().toISOString();
  return {
    state: next,
    ok: true,
    spentB,
    refundB,
    msgAr: refundB > 0
      ? `${f.nameAr}: أُنفق $${spentB.toFixed(2)}B فقط حسب احتياج القطاع ورُدّ الباقي $${refundB.toFixed(2)}B إلى خزينة الدولة.`
      : `${f.nameAr}: تم استثمار كامل المبلغ $${spentB.toFixed(2)}B بنجاح.`,
    msgEn: refundB > 0
      ? `${f.nameEn}: spent only $${spentB.toFixed(2)}B needed and refunded $${refundB.toFixed(2)}B to treasury.`
      : `${f.nameEn}: invested $${spentB.toFixed(2)}B successfully.`,
  };
}

export function toggleAutoTreaties(state: GameState): GameState {
  const next: GameState = structuredClone(state);
  next.autoTreatiesEnabled = next.autoTreatiesEnabled === false ? true : false;
  next.updatedAt = new Date().toISOString();
  return next;
}

function hasActiveTreatyBetween(state: GameState, a: string, b: string, type: Treaty['type']): boolean {
  return state.treaties.some(
    (t) => t.status === 'active' && t.type === type && t.parties.includes(a) && t.parties.includes(b)
  );
}

function applyAutoTreatiesStep(state: GameState, maxPlayerPerRun = 1, maxAiPerRun = 2): { signed: number; terminated: number } {
  const ids = Object.keys(state.countries);
  const pid = state.playerCountryId;
  const dateLabel = formatGameDate(state.year, state.month, state.language);
  let signed = 0;
  let terminated = 0;
  let playerSigned = 0;
  let aiSigned = 0;

  // 1. Terminate active trade/military agreements if bilateral relations drop sharply (<= -30)
  for (const t of state.treaties) {
    if (t.status !== 'active' || t.parties.length < 2) continue;
    if (t.type !== 'trade' && t.type !== 'defense_coop' && t.type !== 'mutual_defense') continue;
    const [a, b] = t.parties;
    const rel = state.relations[a]?.[b] ?? 0;
    if (rel <= -30) {
      t.status = 'terminated';
      terminated += 1;
      if (t.parties.includes(pid)) {
        const oid = a === pid ? b : a;
        const other = state.countries[oid];
        state.lastMonthlyReportAr.push(`أُلغيت ${t.titleAr} تلقائياً بسبب تدهور العلاقات مع ${other?.nameAr ?? oid} (${rel}).`);
        state.lastMonthlyReportEn.push(`Auto-terminated ${t.titleEn} due to deteriorated ties with ${other?.nameEn ?? oid} (${rel}).`);
      }
    }
  }

  // 2. Auto-sign player trade & military agreements based on current relations
  const playerCandidates = ids
    .filter((id) => id !== pid)
    .map((id) => ({ id, rel: state.relations[pid]?.[id] ?? 0 }))
    .filter((x) => x.rel >= 45)
    .sort((a, b) => b.rel - a.rel);

  for (const cand of playerCandidates) {
    if (playerSigned >= maxPlayerPerRun) break;
    const partner = state.countries[cand.id];
    const player = state.countries[pid];
    let targetType: Treaty['type'] | null = null;
    if (cand.rel >= 80 && !hasActiveTreatyBetween(state, pid, cand.id, 'mutual_defense')) {
      targetType = 'mutual_defense';
    } else if (cand.rel >= 60 && !hasActiveTreatyBetween(state, pid, cand.id, 'defense_coop')) {
      targetType = 'defense_coop';
    } else if (cand.rel >= 45 && !hasActiveTreatyBetween(state, pid, cand.id, 'trade')) {
      targetType = 'trade';
    }
    if (!targetType) continue;

    const meta = TREATY_META[targetType];
    const trt: Treaty = {
      id: `trt_auto_${state.turn}_${pid}_${cand.id}_${targetType}`,
      type: targetType,
      titleAr: `${meta.ar} (تلقائية): ${player.nameAr} – ${partner.nameAr}`,
      titleEn: `Auto ${meta.en}: ${player.nameEn} – ${partner.nameEn}`,
      parties: [pid, cand.id],
      proposedBy: pid,
      status: 'active',
      termsAr: `اتفاقية مُبرَمة تلقائياً بناءً على مستوى العلاقات المرتفع (+${cand.rel}) بين البلدين لتبادل المنافع الاقتصادية أو الدفاعية.`,
      termsEn: `Automatically executed treaty triggered by strong bilateral relations (+${cand.rel}).`,
      financialObligationB: 0,
      durationMonths: 60,
      remainingMonths: 60,
      effectiveTurn: state.turn,
      approvals: { [pid]: true, [cand.id]: true },
      enforcementAr: 'تفعيل تلقائي مرتبط بمستوى العلاقات الدبلوماسية.',
      enforcementEn: 'Auto-enforced and indexed to bilateral relationship health.',
      conditionsAr: 'تستمر ما دامت العلاقات فوق -30.',
      conditionsEn: 'Remains active while relations stay above -30.',
    };
    state.treaties.unshift(trt);
    state.diplomaticMemory.unshift({
      id: `mem_auto_${Date.now()}_${cand.id}`,
      countryId: cand.id,
      turn: state.turn,
      dateLabel,
      fact: state.language === 'ar' ? `أُبرمت ${meta.ar} تلقائياً مع ${partner.nameAr} (+${cand.rel}).` : `Auto-signed ${meta.en} with ${partner.nameEn} (+${cand.rel}).`,
      impact: 3,
      type: 'treaty_signed',
    });
    state.lastMonthlyReportAr.push(`اتفاقية تلقائية: تم توقيع ${meta.ar} مع ${partner.nameAr} بناءً على متانة العلاقات (+${cand.rel}).`);
    state.lastMonthlyReportEn.push(`Auto-treaty: Signed ${meta.en} with ${partner.nameEn} due to strong relations (+${cand.rel}).`);
    playerSigned += 1;
    signed += 1;
  }

  // 3. Auto-sign AI-to-AI agreements so the whole world evolves
  for (let i = 0; i < ids.length && aiSigned < maxAiPerRun; i++) {
    const a = ids[(state.turn * 7 + i) % ids.length];
    if (a === pid) continue;
    for (let j = 0; j < ids.length && aiSigned < maxAiPerRun; j++) {
      const b = ids[(state.turn * 11 + j) % ids.length];
      if (b === a || b === pid) continue;
      const rel = state.relations[a]?.[b] ?? 0;
      if (rel < 55) continue;
      const type: Treaty['type'] | null =
        rel >= 65 && !hasActiveTreatyBetween(state, a, b, 'defense_coop')
          ? 'defense_coop'
          : !hasActiveTreatyBetween(state, a, b, 'trade')
            ? 'trade'
            : null;
      if (!type) continue;
      const ca = state.countries[a];
      const cb = state.countries[b];
      state.treaties.unshift({
        id: `trt_ai_${state.turn}_${a}_${b}_${type}`,
        type,
        titleAr: `${TREATY_META[type].ar}: ${ca.nameAr} – ${cb.nameAr}`,
        titleEn: `${TREATY_META[type].en}: ${ca.nameEn} – ${cb.nameEn}`,
        parties: [a, b],
        proposedBy: a,
        status: 'active',
        termsAr: `شراكة تلقائية بين ${ca.nameAr} و${cb.nameAr} (+${rel}).`,
        termsEn: `Autonomous bilateral pact between ${ca.nameEn} and ${cb.nameEn} (+${rel}).`,
        financialObligationB: 0,
        durationMonths: 48,
        remainingMonths: 48,
        effectiveTurn: state.turn,
        approvals: { [a]: true, [b]: true },
        enforcementAr: 'التزام ثنائي مستند إلى العلاقات.',
        enforcementEn: 'Bilateral enforcement tied to relations.',
        conditionsAr: 'تُعلّق تلقائياً عند التوتر الشديد.',
        conditionsEn: 'Auto-suspended on sharp diplomatic fallout.',
      });
      aiSigned += 1;
      signed += 1;
    }
  }
  return { signed, terminated };
}

export function syncAutoTreatiesNow(state: GameState): SimActionResult {
  const next: GameState = structuredClone(state);
  const { signed, terminated } = applyAutoTreatiesStep(next, 3, 2);
  next.updatedAt = new Date().toISOString();
  if (signed === 0 && terminated === 0) {
    return {
      state: next,
      ok: true,
      msgAr: 'لا توجد اتفاقيات تجارية أو عسكرية جديدة مستحقة حالياً — حسّن علاقاتك فوق +45 (تجارية) أو +60 (عسكرية).',
      msgEn: 'No new auto-treaties eligible — raise relations above +45 (trade) or +60 (military).',
    };
  }
  return {
    state: next,
    ok: true,
    msgAr: `تمت المواءمة التلقائية حسب العلاقات: توقيع ${signed} اتفاقية جديدة وإلغاء ${terminated}.`,
    msgEn: `Auto-synced treaties by relations: ${signed} signed, ${terminated}.`,
  };
}

export function toggleBilateralProjectStatus(state: GameState, projectId: string): GameState {
  const next: GameState = structuredClone(state);
  const proj = (next.bilateralProjects ?? []).find((p) => p.id === projectId);
  if (!proj || proj.status === 'completed') return next;
  proj.status = proj.status === 'active' ? 'paused' : 'active';
  next.updatedAt = new Date().toISOString();
  return next;
}

export function classifyDealCategory(
  branch: 'land' | 'air' | 'naval',
  category: string,
  totalB = 0
): ArmsDealRecord['category'] {
  if (totalB >= 10) return 'mega_deal';
  const k = category.toLowerCase();
  if (branch === 'naval') return 'naval';
  if (k.includes('air defense') || k.includes('missile defense') || k.includes('sam')) return 'air_defense';
  if (k.includes('drone') || k.includes('ucav')) return 'drones';
  if (k.includes('artillery') || k.includes('mlrs') || k.includes('ballistic')) return 'artillery';
  if (branch === 'air') return 'aviation';
  return 'armor';
}

export function pushArmsDealRecord(state: GameState, record: ArmsDealRecord): void {
  const existing = state.armsDeals ?? [];
  const deduped = existing.filter((d) => d.id !== record.id);
  state.armsDeals = [record, ...deduped].slice(0, 80);
}

/**
 * Returns live recorded arms deals combined with an initial editorial briefing
 * grounded strictly in the real starting equipment rosters inside the simulation.
 */
export function getEffectiveArmsDeals(state: GameState): ArmsDealRecord[] {
  const recorded = state.armsDeals ?? [];
  const seed: ArmsDealRecord[] = [];
  const dateLabel = formatGameDate(state.year, Math.max(1, state.month - (state.turn > 1 ? 1 : 0)), state.language);
  const featuredIds = ['EGY', 'SAU', 'CHN', 'IND', 'TUR', 'KOR', 'JPN', 'PAK'];

  for (const cid of featuredIds) {
    const c = state.countries[cid];
    if (!c || c.military.equipment.length === 0) continue;
    // Choose a notable imported or flagship unit in this country's real starting roster
    const sorted = [...c.military.equipment].sort((a, b) => b.unitCostM * Math.min(b.quantity, 40) - a.unitCostM * Math.min(a.quantity, 40));
    const flagship = sorted[0];
    if (!flagship) continue;
    const secondary = sorted[1];
    const displayQty = Math.min(flagship.quantity, flagship.branch === 'naval' ? 4 : flagship.unitCostM >= 50 ? 24 : 60);
    const estValueM = Number((flagship.unitCostM * displayQty + (secondary ? secondary.unitCostM * Math.min(secondary.quantity, 8) : 0)).toFixed(1));
    const estValueB = Number((estValueM / 1000).toFixed(2));
    const mappedSellerId = ARMS_SUPPLIER_COUNTRY_MAP[flagship.manufacturerCountry] ?? undefined;
    const sellerObj = mappedSellerId && mappedSellerId !== c.id ? state.countries[mappedSellerId] : undefined;
    const sellerAr = sellerObj ? sellerObj.nameAr : flagship.manufacturerCountry === 'Domestic' ? 'التصنيع المحلي' : flagship.manufacturerCountry;
    const sellerEn = sellerObj ? sellerObj.nameEn : flagship.manufacturerCountry;
    const items = [
      {
        equipmentId: flagship.id,
        name: flagship.name,
        branch: flagship.branch,
        quantity: displayQty,
        totalCostM: Number((flagship.unitCostM * displayQty).toFixed(1)),
      },
      ...(secondary
        ? [{
            equipmentId: secondary.id,
            name: secondary.name,
            branch: secondary.branch,
            quantity: Math.min(secondary.quantity, 8),
            totalCostM: Number((secondary.unitCostM * Math.min(secondary.quantity, 8)).toFixed(1)),
          }]
        : []),
    ];
    seed.push({
      id: `baseline_deal_${cid}`,
      turn: 1,
      dateLabel,
      buyerId: cid,
      sellerId: sellerObj?.id,
      sellerNameAr: sellerAr,
      sellerNameEn: sellerEn,
      valueB: estValueB,
      paymentMode: estValueB >= 5 ? 'installments' : 'lump_sum',
      source: 'baseline',
      category: classifyDealCategory(flagship.branch, flagship.category, estValueB),
      headlineAr: `ملف افتتاحي: تقييم برنامج تحديث ${c.nameAr} (${flagship.name})`,
      headlineEn: `Opening Brief: ${c.nameEn} Force Modernization (${flagship.name})`,
      summaryAr: `تقرير افتتاحي يرصد الأنظمة الرئيسية ضمن ترسانة ${c.nameAr} النشطة بالتعاون مع ${sellerAr}، بقيمة تقديرية مرجعية للأسطول المرصود نحو $${estValueB.toFixed(2)}B.`,
      summaryEn: `Opening intelligence digest tracking active flagship systems in ${c.nameEn}'s roster supplied by ${sellerEn} (indicative fleet value ~$${estValueB.toFixed(2)}B).`,
      items,
      leadMonths: 6,
      status: 'delivered',
      featured: cid === 'CHN' || cid === 'SAU',
    });
  }

  return [...recorded, ...seed.filter((s) => !recorded.some((r) => r.id === s.id))];
}

type ArmsBucketKey = 'fighters' | 'air_defense' | 'tanks_armor' | 'artillery' | 'drones_heli' | 'naval' | 'support_air';

function classifyEquipmentBucket(cat: { branch: 'land' | 'air' | 'naval'; category: string; name: string }): ArmsBucketKey {
  const k = `${cat.category} ${cat.name}`.toLowerCase();
  if (cat.branch === 'naval') return 'naval';
  if (k.includes('air defense') || k.includes('patriot') || k.includes('s-400') || k.includes('hq-9') || k.includes('samp/t') || k.includes('thaad') || k.includes('nasams') || k.includes('pantsir')) return 'air_defense';
  if (k.includes('drone') || k.includes('ucav') || k.includes('helicopter') || k.includes('apache') || k.includes('chinook') || k.includes('ka-52') || k.includes('tb2') || k.includes('akinci') || k.includes('wing loong') || k.includes('mq-9')) return 'drones_heli';
  if (k.includes('transport') || k.includes('early warning') || k.includes('awacs') || k.includes('recon') || k.includes('c-130') || k.includes('c-17')) return 'support_air';
  if (cat.branch === 'air') return 'fighters';
  if (k.includes('artillery') || k.includes('mlrs') || k.includes('himars') || k.includes('ballistic') || k.includes('iskander')) return 'artillery';
  return 'tanks_armor';
}

export function buildDiversifiedArmsPackage(
  state: GameState,
  buyerId: string,
  sellerId: string,
  targetBudgetB: number
): { items: ArmsPackageLineItem[]; totalCostB: number; sellerMatchedCount: number } {
  const buyer = state.countries[buyerId];
  const seller = state.countries[sellerId];
  const safeBudgetB = Math.max(0.15, Math.min(500, Number(targetBudgetB) || 2.5));
  const targetBudgetM = safeBudgetB * 1000;
  const rel = state.relations[buyerId]?.[sellerId] ?? 0;
  // Bilateral direct-deal price multiplier: warm allies receive up to 10% bulk discount
  const dealMult = rel >= 60 ? 0.92 : rel >= 30 ? 0.96 : buyer?.unSanctions?.active ? 1.2 : 1.0;
  const overheadMult = 1.15; // 10% spares + 5% training baked into contract line items

  // 1. Measure buyer's current + queued inventory across all 7 capability buckets
  const currentCounts: Record<ArmsBucketKey, number> = {
    fighters: 0,
    air_defense: 0,
    tanks_armor: 0,
    artillery: 0,
    drones_heli: 0,
    naval: 0,
    support_air: 0,
  };
  if (buyer) {
    for (const u of buyer.military.equipment) {
      const b = classifyEquipmentBucket({ branch: u.branch, category: u.category, name: u.name });
      currentCounts[b] += u.quantity;
    }
    for (const q of buyer.military.procurementQueue) {
      const cat = EQUIPMENT_CATALOG.find((e) => e.id === q.equipmentId);
      if (cat) {
        const b = classifyEquipmentBucket(cat);
        currentCounts[b] += q.quantity;
      }
    }
  }

  // 2. Compute realistic army-need weights (weakest gaps automatically receive larger share)
  const scale = Math.max(0.6, Math.min(4, ((buyer?.military.activePersonnelK ?? 120) / 140) + safeBudgetB / 80));
  const desiredTargets: Record<ArmsBucketKey, number> = {
    fighters: Math.round(60 * scale),
    air_defense: Math.round(14 * scale),
    tanks_armor: Math.round(260 * scale),
    artillery: Math.round(110 * scale),
    drones_heli: Math.round(55 * scale),
    naval: Math.round(12 * scale),
    support_air: Math.round(18 * scale),
  };

  const baseShare: Record<ArmsBucketKey, number> = {
    fighters: 0.25,
    air_defense: 0.16,
    tanks_armor: 0.17,
    artillery: 0.08,
    drones_heli: 0.1,
    naval: safeBudgetB >= 3 || currentCounts.naval > 0 ? 0.18 : 0.0,
    support_air: 0.06,
  };

  const weights: Record<ArmsBucketKey, number> = { ...baseShare };
  let totalWeight = 0;
  (Object.keys(baseShare) as ArmsBucketKey[]).forEach((bucket) => {
    if (baseShare[bucket] <= 0) {
      weights[bucket] = 0;
      return;
    }
    const deficitRatio = clamp(1.35 - currentCounts[bucket] / Math.max(1, desiredTargets[bucket]), 0.35, 1.8);
    // Keep very small deals focused on 2-4 high-impact land/air categories
    if (safeBudgetB < 1.2 && (bucket === 'naval' || bucket === 'support_air')) {
      weights[bucket] = 0;
      return;
    }
    weights[bucket] = baseShare[bucket] * deficitRatio;
    totalWeight += weights[bucket];
  });
  if (totalWeight <= 0) {
    weights.fighters = 0.4;
    weights.tanks_armor = 0.35;
    weights.air_defense = 0.25;
    totalWeight = 1;
  }

  // 3. Helper to select best-fit system prioritizing Seller B's domestic manufacturing
  const sellerNameLow = (seller?.nameEn ?? '').toLowerCase();
  const isFromSeller = (cat: (typeof EQUIPMENT_CATALOG)[number]) => {
    if (!seller) return false;
    if (ARMS_SUPPLIER_COUNTRY_MAP[cat.manufacturerCountry] === seller.id) return true;
    const mLow = cat.manufacturerCountry.toLowerCase();
    return Boolean(sellerNameLow && mLow.includes(sellerNameLow));
  };

  const pickBestSystem = (bucket: ArmsBucketKey, bucketBudgetM: number, preferModern: boolean) => {
    const pool = EQUIPMENT_CATALOG.filter(
      (cat) => classifyEquipmentBucket(cat) === bucket && cat.manufacturerCountry !== 'Domestic' && cat.id !== 'n_carrier'
    );
    const affordable = pool.filter((cat) => cat.unitCostM * dealMult * overheadMult <= bucketBudgetM * 1.15);
    const candidates = affordable.length > 0 ? affordable : pool;
    const sellerPool = candidates.filter(isFromSeller);
    const finalPool = sellerPool.length > 0 ? sellerPool : candidates;
    const sorted = [...finalPool].sort((a, b) =>
      preferModern
        ? b.combatPower / Math.max(1, b.unitCostM) + b.combatPower * 0.004 - (a.combatPower / Math.max(1, a.unitCostM) + a.combatPower * 0.004)
        : a.unitCostM - b.unitCostM
    );
    return sorted[0] ?? pool[0] ?? EQUIPMENT_CATALOG[0];
  };

  const items: ArmsPackageLineItem[] = [];
  let remainingM = targetBudgetM;
  let sellerMatchedCount = 0;

  const orderedBuckets: ArmsBucketKey[] = (['fighters', 'air_defense', 'naval', 'tanks_armor', 'drones_heli', 'artillery', 'support_air'] as ArmsBucketKey[]).filter(
    (b) => weights[b] > 0
  );

  for (const bucket of orderedBuckets) {
    const shareM = targetBudgetM * (weights[bucket] / totalWeight);
    const allocM = Math.min(shareM, remainingM);
    if (allocM < 40) continue;

    // For mega-deals, include a carrier/LHD slot inside naval if budget allows
    const primaryCat =
      bucket === 'naval' && allocM >= 6000
        ? EQUIPMENT_CATALOG.find((c) => c.id === (isFromSeller(EQUIPMENT_CATALOG.find((x) => x.id === 'n_type075')!) ? 'n_type075' : 'n_destroyer')) ?? pickBestSystem(bucket, allocM, true)
        : pickBestSystem(bucket, allocM, true);

    const effectiveUnitM = Number((primaryCat.unitCostM * dealMult * overheadMult).toFixed(2));
    if (effectiveUnitM <= 0) continue;

    // For large allocations (> $3B per bucket), split 65/35 with a complementary system for real diversification
    const canSplit = allocM >= 2500 && bucket !== 'support_air';
    const firstBudgetM = canSplit ? allocM * 0.65 : allocM;
    const qty1 = Math.max(1, Math.floor(firstBudgetM / effectiveUnitM));
    const lineCost1 = Number((qty1 * effectiveUnitM).toFixed(1));
    if (lineCost1 > remainingM * 1.04) continue;

    if (isFromSeller(primaryCat)) sellerMatchedCount += 1;
    const leadBase1 = primaryCat.leadMonths ?? (primaryCat.branch === 'naval' ? 10 : primaryCat.branch === 'air' ? 6 : 4);
    // 50% faster realistic delivery schedules
    const lead1 = Math.max(2, Math.round(Math.min(18, Math.max(3, leadBase1 + (qty1 >= 40 ? 3 : qty1 >= 15 ? 2 : 0))) * 0.5));
    items.push({
      equipmentId: primaryCat.id,
      name: primaryCat.name,
      categoryAr: primaryCat.categoryAr,
      categoryEn: primaryCat.category,
      branch: primaryCat.branch,
      quantity: qty1,
      unitCostM: Number((primaryCat.unitCostM * dealMult).toFixed(1)),
      totalCostM: lineCost1,
      leadMonths: lead1,
    });
    remainingM -= lineCost1;

    if (canSplit && remainingM > 150) {
      const altPool = EQUIPMENT_CATALOG.filter(
        (cat) => classifyEquipmentBucket(cat) === bucket && cat.id !== primaryCat.id && cat.manufacturerCountry !== 'Domestic' && cat.id !== 'n_carrier'
      );
      const sellerAlt = altPool.filter(isFromSeller);
      const chosenAlt = (sellerAlt.length > 0 ? sellerAlt : altPool).sort((a, b) => b.combatPower - a.combatPower)[0];
      if (chosenAlt) {
        const altUnitM = Number((chosenAlt.unitCostM * dealMult * overheadMult).toFixed(2));
        const altBudgetM = Math.min(allocM * 0.35, remainingM);
        const qty2 = Math.floor(altBudgetM / altUnitM);
        if (qty2 >= 1) {
          const lineCost2 = Number((qty2 * altUnitM).toFixed(1));
          if (isFromSeller(chosenAlt)) sellerMatchedCount += 1;
          const leadBase2 = chosenAlt.leadMonths ?? (chosenAlt.branch === 'naval' ? 9 : chosenAlt.branch === 'air' ? 6 : 4);
          items.push({
            equipmentId: chosenAlt.id,
            name: chosenAlt.name,
            categoryAr: chosenAlt.categoryAr,
            categoryEn: chosenAlt.category,
            branch: chosenAlt.branch,
            quantity: qty2,
            unitCostM: Number((chosenAlt.unitCostM * dealMult).toFixed(1)),
            totalCostM: lineCost2,
            leadMonths: Math.max(2, Math.round(Math.min(18, Math.max(3, leadBase2 + (qty2 >= 40 ? 2 : 1))) * 0.5)),
          });
          remainingM -= lineCost2;
        }
      }
    }
  }

  // 4. Fill remaining gap using versatile armored / drone / artillery units so total matches the agreed contract closely
  if (remainingM >= 20 && items.length > 0) {
    const fillerPool = ['l_mrap', 'l_ifv', 'a_tb2', 'a_wingloong', 'l_k9', 'l_himars', 'l_pantsir']
      .map((id) => EQUIPMENT_CATALOG.find((c) => c.id === id))
      .filter((c): c is (typeof EQUIPMENT_CATALOG)[number] => Boolean(c));
    const fillerCat = fillerPool.find(isFromSeller) ?? fillerPool[0];
    if (fillerCat) {
      const unitM = Number((fillerCat.unitCostM * dealMult * overheadMult).toFixed(2));
      const addQty = Math.floor(remainingM / unitM);
      if (addQty >= 1) {
        const existing = items.find((i) => i.equipmentId === fillerCat.id);
        const addCostM = Number((addQty * unitM).toFixed(1));
        if (existing) {
          existing.quantity += addQty;
          existing.totalCostM = Number((existing.totalCostM + addCostM).toFixed(1));
        } else {
          items.push({
            equipmentId: fillerCat.id,
            name: fillerCat.name,
            categoryAr: fillerCat.categoryAr,
            categoryEn: fillerCat.category,
            branch: fillerCat.branch,
            quantity: addQty,
            unitCostM: Number((fillerCat.unitCostM * dealMult).toFixed(1)),
            totalCostM: addCostM,
            leadMonths: fillerCat.leadMonths ?? 4,
          });
        }
        remainingM -= addCostM;
      }
    }
  }

  // Fallback if budget was ultra-small
  if (items.length === 0) {
    const cat = EQUIPMENT_CATALOG.find((e) => e.id === 'a_tb2') ?? EQUIPMENT_CATALOG[0];
    const unitM = Number((cat.unitCostM * dealMult * overheadMult).toFixed(2));
    const qty = Math.max(1, Math.round(targetBudgetM / Math.max(1, unitM)));
    items.push({
      equipmentId: cat.id,
      name: cat.name,
      categoryAr: cat.categoryAr,
      categoryEn: cat.category,
      branch: cat.branch,
      quantity: qty,
      unitCostM: Number((cat.unitCostM * dealMult).toFixed(1)),
      totalCostM: Number((qty * unitM).toFixed(1)),
      leadMonths: cat.leadMonths ?? 4,
    });
  }

  const totalCostM = items.reduce((s, i) => s + i.totalCostM, 0);
  return {
    items,
    totalCostB: Number((totalCostM / 1000).toFixed(2)),
    sellerMatchedCount,
  };
}

export function executeAgreedChatProposal(
  state: GameState,
  targetCountryId: string,
  proposal: AgreedActionProposal
): SimActionResult {
  const next: GameState = structuredClone(state);
  const player = next.countries[next.playerCountryId];
  const partner = next.countries[targetCountryId];
  if (!partner) {
    return { state, ok: false, msgAr: 'الدولة الشريكة غير موجودة.', msgEn: 'Partner nation not found.' };
  }
  const dateLabel = formatGameDate(next.year, next.month, next.language);

  if (proposal.kind === 'joint_exercise') {
    const branch = proposal.exerciseBranch ?? 'combined';
    return runJointExercise(next, partner.id, branch);
  }

  if (proposal.kind === 'base_agreement') {
    return buildMilitaryBase(next, {
      nameAr: proposal.titleAr,
      nameEn: proposal.titleEn,
      hostCountryId: partner.id,
      type: proposal.baseType ?? 'joint',
      troopsK: 8,
      tier: 2,
    });
  }

  if (proposal.kind === 'arms_deal') {
    if (player.unSanctions?.active && player.unSanctions.level >= 2) {
      return {
        state,
        ok: false,
        msgAr: `لا يمكن تنفيذ صفقة الأسلحة حالياً بسبب حظر التسليح الأممي (المستوى ${player.unSanctions.level}).`,
        msgEn: `Cannot execute arms deal due to active UN Arms Embargo (Level ${player.unSanctions.level}).`,
      };
    }

    const requestedB = Math.max(0.15, Math.min(500, Number(proposal.costB) || 2.5));
    const bd = proposal.armsBreakdown;
    const rel = next.relations[player.id]?.[partner.id] ?? 0;
    const dealMult = rel >= 60 ? 0.92 : rel >= 30 ? 0.96 : player?.unSanctions?.active ? 1.2 : 1.0;
    const sellerNameLow = partner.nameEn.toLowerCase();
    const isFromSeller = (cat: (typeof EQUIPMENT_CATALOG)[number]) =>
      ARMS_SUPPLIER_COUNTRY_MAP[cat.manufacturerCountry] === partner.id ||
      (sellerNameLow && cat.manufacturerCountry.toLowerCase().includes(sellerNameLow));

    const buildBucketItems = (bucketKey: ArmsBucketKey, allocB: number): ArmsPackageLineItem[] => {
      if (allocB <= 0.02) return [];
      const allocM = allocB * 1000;
      const pool = EQUIPMENT_CATALOG.filter(
        (cat) => classifyEquipmentBucket(cat) === bucketKey && cat.manufacturerCountry !== 'Domestic' && cat.id !== 'n_carrier'
      );
      const sellerPool = pool.filter(isFromSeller);
      const chosenPool = (sellerPool.length > 0 ? sellerPool : pool).sort((a, b) => b.combatPower - a.combatPower);
      const chosen = chosenPool[0];
      if (!chosen) return [];
      const effUnitM = Number((chosen.unitCostM * dealMult * 1.1).toFixed(2));
      const qty = Math.max(1, Math.round(allocM / Math.max(0.5, effUnitM)));
      const totalM = Number((qty * effUnitM).toFixed(1));
      const lead = Math.min(18, Math.max(3, (chosen.leadMonths ?? (chosen.branch === 'naval' ? 9 : chosen.branch === 'air' ? 6 : 4)) + (qty >= 30 ? 2 : 0)));
      return [{
        equipmentId: chosen.id,
        name: chosen.name,
        categoryAr: chosen.categoryAr,
        categoryEn: chosen.category,
        branch: chosen.branch,
        quantity: qty,
        unitCostM: Number((chosen.unitCostM * dealMult).toFixed(1)),
        totalCostM: totalM,
        leadMonths: lead,
      }];
    };

    let items: ArmsPackageLineItem[] = [];
    let ammoB = 0;
    let maintenanceB = 0;
    let explicitWeaponAllocatedB = 0;

    if (bd && Object.keys(bd).length > 0) {
      ammoB = Math.max(0, Number(bd.ammoB || 0));
      maintenanceB = Math.max(0, Number(bd.maintenanceB || 0));
      const bucketMap: Array<[keyof typeof bd, ArmsBucketKey]> = [
        ['airDefenseB', 'air_defense'],
        ['aviationB', 'fighters'],
        ['navalB', 'naval'],
        ['armorB', 'tanks_armor'],
        ['artilleryB', 'artillery'],
        ['dronesB', 'drones_heli'],
      ];
      for (const [k, bk] of bucketMap) {
        const val = Math.max(0, Number(bd[k] || 0));
        if (val > 0) {
          const built = buildBucketItems(bk, val);
          items.push(...built);
          explicitWeaponAllocatedB += val;
        }
      }
      const remainderB = Math.max(0, requestedB - explicitWeaponAllocatedB - ammoB - maintenanceB);
      if (remainderB >= 0.35) {
        const extraPkg = buildDiversifiedArmsPackage(next, player.id, partner.id, remainderB);
        items.push(...extraPkg.items);
      }
    } else {
      const pkg = buildDiversifiedArmsPackage(next, player.id, partner.id, requestedB);
      items = pkg.items;
    }

    const weaponsCostB = Number((items.reduce((s, i) => s + i.totalCostM, 0) / 1000).toFixed(2));
    const actualTotalB = Number(Math.max(weaponsCostB + ammoB + maintenanceB, bd ? requestedB : weaponsCostB).toFixed(2));
    const canPayCash = player.economy.treasuryB >= actualTotalB;
    const useInstallments = proposal.paymentMode === 'installments' || !canPayCash;
    const durationMonths = Math.max(6, Math.min(120, Math.round(proposal.durationMonths || (actualTotalB >= 80 ? 48 : actualTotalB >= 25 ? 36 : 24))));
    const downPct = actualTotalB >= 25 ? 0.15 : 0.2;
    const downPaymentB = useInstallments ? Number((actualTotalB * downPct).toFixed(2)) : actualTotalB;

    if (player.economy.treasuryB < downPaymentB) {
      return {
        state,
        ok: false,
        msgAr: `السيولة غير كافية حتى لدفع مقدم الصفقة (${Math.round(downPct * 100)}% = $${downPaymentB.toFixed(2)}B من أصل $${actualTotalB.toFixed(2)}B). الخزينة الحالية: $${player.economy.treasuryB.toFixed(2)}B.`,
        msgEn: `Insufficient treasury for down payment (${Math.round(downPct * 100)}% = $${downPaymentB.toFixed(2)}B of $${actualTotalB.toFixed(2)}B). Treasury: $${player.economy.treasuryB.toFixed(2)}B.`,
      };
    }

    // 1. Transfer funds immediately from buyer (Country A) to seller (Country B)
    player.economy.treasuryB = Number((player.economy.treasuryB - downPaymentB).toFixed(2));
    partner.economy.treasuryB = Number((partner.economy.treasuryB + downPaymentB).toFixed(2));
    const remainingB = useInstallments ? Number(Math.max(0, actualTotalB - downPaymentB).toFixed(2)) : 0;
    const monthlyInstallmentB = useInstallments && remainingB > 0
      ? Number((remainingB / durationMonths).toFixed(2))
      : 0;

    // 2. Apply immediate Ammunition & Maintenance/Upgrade clauses
    let ammoAdded = 0;
    if (ammoB > 0) {
      const curAmmo = ensureAmmoInitialized(player);
      ammoAdded = Math.round(ammoB * 25000);
      const neededCap = curAmmo.stock + ammoAdded;
      player.military.ammoCapacity = Math.max(curAmmo.capacity, neededCap);
      player.military.ammoStock = neededCap;
    }
    if (maintenanceB > 0) {
      player.military.maintenanceCreditsM = Number(((player.military.maintenanceCreditsM ?? 0) + maintenanceB * 1000).toFixed(1));
      for (const u of player.military.equipment) {
        u.maintenancePct = 100;
      }
      player.military.readiness = Number(clamp(player.military.readiness + Math.min(12, maintenanceB * 0.6), 0, 100).toFixed(1));
      player.military.domesticDefenseCapacity = Math.min(100, player.military.domesticDefenseCapacity + Math.min(10, Math.round(maintenanceB * 0.4)));
    }

    // 3. Immediately activate ALL weapon orders in buyer's procurement queue with exact delivery dates
    const baseTs = Date.now();
    let maxLead = 4;
    for (let idx = 0; idx < items.length; idx++) {
      const item = items[idx];
      if (item.leadMonths > maxLead) maxLead = item.leadMonths;
      const baseM = Number((item.totalCostM / 1.15).toFixed(1));
      const sparesM = Number((baseM * 0.1).toFixed(1));
      const trainingM = Number((item.totalCostM - baseM - sparesM).toFixed(1));
      const delDate = computeDeliveryDateLabel(next.year, next.month, item.leadMonths, next.language);
      player.military.procurementQueue.push({
        id: `chat_ord_${next.turn}_${baseTs}_${idx}`,
        equipmentId: item.equipmentId,
        name: item.name,
        quantity: item.quantity,
        monthsRemaining: item.leadMonths,
        leadMonthsTotal: item.leadMonths,
        costM: item.totalCostM,
        unitCostM: item.unitCostM,
        sparesCostM: sparesM,
        trainingCostM: trainingM,
        supplier: partner.nameEn,
        deliveryDateLabel: delDate,
      });
    }
    const deliveryDateLabel = computeDeliveryDateLabel(next.year, next.month, maxLead, next.language);

    // 4. Create structured bilateral installment contract if financed over time
    if (useInstallments && remainingB > 0) {
      const projId = `bp_arms_${next.turn}_${baseTs}`;
      const proj: BilateralProject = {
        id: projId,
        titleAr: `عقد تمويل صفقة أسلحة ($${actualTotalB.toFixed(1)}B) — ${partner.nameAr}`,
        titleEn: `Arms Financing Pact ($${actualTotalB.toFixed(1)}B) — ${partner.nameEn}`,
        category: 'defense',
        parties: [player.id, partner.id],
        initiatedBy: player.id,
        source: 'chat',
        totalCostB: actualTotalB,
        paidSoFarB: downPaymentB,
        monthlyCostB: monthlyInstallmentB,
        expectedAnnualBenefitB: 0,
        durationMonths,
        elapsedMonths: 0,
        status: 'active',
        startedTurn: next.turn,
        rewardSummaryAr: `توريد ${items.length} فئات سلاح${ammoB > 0 ? ` + ذخائر $${ammoB}B` : ''}${maintenanceB > 0 ? ` + صيانة وتطوير $${maintenanceB}B` : ''}`,
        rewardSummaryEn: `${items.length} weapon lines${ammoB > 0 ? ` + $${ammoB}B ammo` : ''}${maintenanceB > 0 ? ` + $${maintenanceB}B maintenance` : ''}`,
      };
      next.bilateralProjects = [proj, ...(next.bilateralProjects ?? [])].slice(0, 30);
    }

    // 5. Register official defense arms agreement treaty
    const totalUnits = items.reduce((s, i) => s + i.quantity, 0);
    const clauseSummaryAr = [
      items.length > 0 ? `${totalUnits} وحدة (${items.length} منظومات)` : '',
      ammoB > 0 ? `ذخائر $${ammoB}B (${ammoAdded.toLocaleString()} وحدة)` : '',
      maintenanceB > 0 ? `صيانة وتطوير $${maintenanceB}B` : '',
    ].filter(Boolean).join(' + ');
    const clauseSummaryEn = [
      items.length > 0 ? `${totalUnits} units (${items.length} systems)` : '',
      ammoB > 0 ? `$${ammoB}B ammo (${ammoAdded.toLocaleString()} rounds)` : '',
      maintenanceB > 0 ? `$${maintenanceB}B maintenance & upgrades` : '',
    ].filter(Boolean).join(' + ');

    next.treaties.unshift({
      id: `trt_arms_${next.turn}_${baseTs}`,
      type: 'defense_coop',
      titleAr: `اتفاقية تسليح ($${actualTotalB.toFixed(1)}B): ${player.nameAr} ← ${partner.nameAr}`,
      titleEn: `Arms Pact ($${actualTotalB.toFixed(1)}B): ${player.nameEn} ← ${partner.nameEn}`,
      parties: [player.id, partner.id],
      proposedBy: player.id,
      status: 'active',
      termsAr: useInstallments
        ? `${clauseSummaryAr} بقيمة $${actualTotalB.toFixed(2)}B (مقدم $${downPaymentB.toFixed(2)}B + $${monthlyInstallmentB.toFixed(2)}B/شهر لمدة ${durationMonths} شهر · التسليم بحلول ${deliveryDateLabel}).`
        : `${clauseSummaryAr} بقيمة $${actualTotalB.toFixed(2)}B مدفوعة بالكامل (التسليم بحلول ${deliveryDateLabel}).`,
      termsEn: useInstallments
        ? `${clauseSummaryEn} worth $${actualTotalB.toFixed(2)}B ($${downPaymentB.toFixed(2)}B down + $${monthlyInstallmentB.toFixed(2)}B/mo for ${durationMonths}m · delivery by ${deliveryDateLabel}).`
        : `${clauseSummaryEn} worth $${actualTotalB.toFixed(2)}B paid in full (delivery by ${deliveryDateLabel}).`,
      financialObligationB: useInstallments ? Number((monthlyInstallmentB * 12).toFixed(2)) : 0,
      durationMonths,
      remainingMonths: durationMonths,
      effectiveTurn: next.turn,
      createdTurn: next.turn,
      progressPct: useInstallments ? Math.round(downPct * 100) : 25,
      phaseAr: 'تم تفعيل خطوط التوريد والتصنيع',
      phaseEn: 'Procurement & Delivery Active',
      approvals: { [player.id]: true, [partner.id]: true },
      enforcementAr: 'تسليم متدرج بمواعيد محددة وقطع غيار وصيانة عبر المورد الأصلي.',
      enforcementEn: 'Scheduled deliveries with supplier-backed spares & maintenance.',
      conditionsAr: 'عدم وجود حظر تسليح أممي أو حالة حرب بين البلدين.',
      conditionsEn: 'No active UN arms embargo or bilateral conflict.',
    });

    const relGain = actualTotalB >= 80 ? 10 : actualTotalB >= 30 ? 7 : actualTotalB >= 8 ? 5 : 4;
    next.relations[player.id][partner.id] = clamp((next.relations[player.id][partner.id] ?? 0) + relGain, -100, 100);
    next.relations[partner.id][player.id] = next.relations[player.id][partner.id];

    const execNoteAr = useInstallments
      ? `تم التنفيذ الفوري: ${clauseSummaryAr} — مقدم $${downPaymentB.toFixed(2)}B + $${monthlyInstallmentB.toFixed(2)}B/شهر لمدة ${durationMonths} شهر · التسليم بحلول ${deliveryDateLabel}.`
      : `تم السداد الكامل والتنفيذ الفوري: ${clauseSummaryAr} بقيمة $${actualTotalB.toFixed(2)}B · التسليم بحلول ${deliveryDateLabel}.`;
    const execNoteEn = useInstallments
      ? `Activated: ${clauseSummaryEn} — $${downPaymentB.toFixed(2)}B down + $${monthlyInstallmentB.toFixed(2)}B/mo for ${durationMonths}m · delivery by ${deliveryDateLabel}.`
      : `Paid in full & activated: ${clauseSummaryEn} worth $${actualTotalB.toFixed(2)}B · delivery by ${deliveryDateLabel}.`;

    next.diplomaticMemory.unshift({
      id: `mem_chat_arms_${baseTs}`,
      countryId: partner.id,
      turn: next.turn,
      dateLabel,
      fact: next.language === 'ar'
        ? `توقيع وتفعيل صفقة أسلحة مفصلة بقيمة $${actualTotalB.toFixed(2)}B (${clauseSummaryAr}) مع ${partner.nameAr}.`
        : `Activated itemized arms deal worth $${actualTotalB.toFixed(2)}B (${clauseSummaryEn}) with ${partner.nameEn}.`,
      impact: relGain,
      type: 'treaty_signed',
    });

    next.events.unshift({
      id: `ev_arms_deal_${baseTs}`,
      turn: next.turn,
      dateLabel,
      category: 'diplomatic',
      severity: actualTotalB >= 30 ? 'warning' : 'info',
      titleAr: `تفعيل صفقة تسليح كبرى: ${player.nameAr} ← ${partner.nameAr} ($${actualTotalB.toFixed(1)}B)`,
      titleEn: `Major Arms Deal Activated: ${player.nameEn} ← ${partner.nameEn} ($${actualTotalB.toFixed(1)}B)`,
      bodyAr: execNoteAr,
      bodyEn: execNoteEn,
      countryId: partner.id,
      resolved: true,
    });
    next.unreadEvents += 1;

    pushArmsDealRecord(next, {
      id: `ad_chat_${next.turn}_${baseTs}`,
      turn: next.turn,
      dateLabel,
      buyerId: player.id,
      sellerId: partner.id,
      sellerNameAr: partner.nameAr,
      sellerNameEn: partner.nameEn,
      valueB: actualTotalB,
      paymentMode: useInstallments ? 'installments' : 'lump_sum',
      source: 'chat',
      category: actualTotalB >= 10 ? 'mega_deal' : classifyDealCategory(items[0]?.branch ?? 'air', items[0]?.categoryEn ?? 'Fighter', actualTotalB),
      headlineAr: `صفقة تسليح مفصلة: ${player.nameAr} تشتري من ${partner.nameAr} بقيمة $${actualTotalB.toFixed(1)}B`,
      headlineEn: `Itemized Arms Deal: ${player.nameEn} Buys $${actualTotalB.toFixed(1)}B Package from ${partner.nameEn}`,
      summaryAr: execNoteAr,
      summaryEn: execNoteEn,
      items: items.map((it) => ({
        equipmentId: it.equipmentId,
        name: it.name,
        branch: it.branch,
        quantity: it.quantity,
        totalCostM: it.totalCostM,
      })),
      leadMonths: maxLead,
      deliveryDateLabel,
      status: 'active',
      featured: true,
    });

    pushGlobalDecision(next, {
      id: `dec_arms_${next.turn}_${baseTs}`,
      turn: next.turn,
      dateLabel,
      countryId: player.id,
      targetCountryId: partner.id,
      category: 'military',
      titleAr: `صفقة تسليح كبرى: ${player.nameAr} ← ${partner.nameAr} ($${actualTotalB.toFixed(1)}B)`,
      titleEn: `Major Arms Deal: ${player.nameEn} ← ${partner.nameEn} ($${actualTotalB.toFixed(1)}B)`,
      summaryAr: execNoteAr,
      summaryEn: execNoteEn,
      impactAr: `${items.length} منظومات · علاقات +${relGain}.`,
      impactEn: `${items.length} systems · Relations +${relGain}.`,
      valueB: actualTotalB,
      isPlayerAction: true,
    });

    recalcCountryBudget(player, next);
    recalcCountryBudget(partner, next);
    next.updatedAt = new Date().toISOString();

    const executedProposal: AgreedActionProposal = {
      ...proposal,
      costB: actualTotalB,
      durationMonths,
      status: 'executed',
      paymentMode: useInstallments ? 'installments' : 'lump_sum',
      downPaymentB,
      monthlyInstallmentB,
      diversifiedItems: items,
      ammoAdded: ammoAdded > 0 ? ammoAdded : undefined,
      maintenanceCreditB: maintenanceB > 0 ? maintenanceB : undefined,
      deliveryDateLabel,
      executionNoteAr: execNoteAr,
      executionNoteEn: execNoteEn,
    };

    return {
      state: next,
      ok: true,
      msgAr: `تم تطبيق صفقة الأسلحة فوراً ($${actualTotalB.toFixed(2)}B): ${clauseSummaryAr}.`,
      msgEn: `Arms deal immediately activated ($${actualTotalB.toFixed(2)}B): ${clauseSummaryEn}.`,
      executedProposal,
    };
  }

  if (proposal.kind === 'joint_project') {
    const isSovereignInv = Boolean(
      (proposal.investmentSectors && proposal.investmentSectors.length > 0) ||
      (proposal.annualProfitPct && proposal.annualProfitPct > 0)
    );
    const maxCap = isSovereignInv ? 500 : Math.max(1.5, player.economy.gdpB * 0.08);
    const costB = Number(clamp(proposal.costB || 1.2, 0.3, maxCap).toFixed(2));
    const canPayCash = isSovereignInv && player.economy.treasuryB >= costB && proposal.paymentMode === 'lump_sum';
    const downPct = costB >= 50 ? 0.15 : 0.2;
    const downPaymentB = canPayCash ? costB : Number((costB * downPct).toFixed(2));
    if (player.economy.treasuryB < downPaymentB) {
      return {
        state,
        ok: false,
        msgAr: `السيولة غير كافية لدفع مقدم الاستثمار/المشروع ($${downPaymentB.toFixed(2)}B).`,
        msgEn: `Insufficient treasury for investment/project down payment ($${downPaymentB.toFixed(2)}B).`,
      };
    }
    const rawDur = Math.max(2, Math.min(60, proposal.durationMonths || (costB >= 80 ? 12 : costB >= 20 ? 6 : 3)));
    // Fast daily project execution (days instead of waiting years!)
    const duration = Math.max(1, Math.round(rawDur * 0.5));
    const durationDays = proposal.durationDays ?? Math.max(15, Math.min(120, Math.round(duration * 14)));
    const remainingB = canPayCash ? 0 : Number(Math.max(0, costB - downPaymentB).toFixed(2));
    const monthlyCostB = remainingB > 0 ? Number((remainingB / duration).toFixed(2)) : 0;
    const cat = proposal.projectCategory ?? (proposal.investmentSectors?.[0]?.sector === 'ports' ? 'port' : proposal.investmentSectors?.[0]?.sector === 'energy' ? 'energy' : 'factory');
    const annualProfitPct = isSovereignInv ? Number(clamp(proposal.annualProfitPct ?? 12, 4, 28).toFixed(1)) : undefined;
    const expectedAnnualBenefitB = annualProfitPct
      ? Number((costB * (annualProfitPct / 100)).toFixed(2))
      : Number((proposal.annualBenefitB || costB * 0.28).toFixed(2));
    const projId = `bp_chat_${next.turn}_${Date.now()}`;
    const proj: BilateralProject = {
      id: projId,
      titleAr: proposal.titleAr,
      titleEn: proposal.titleEn,
      category: cat,
      parties: [player.id, partner.id],
      initiatedBy: player.id,
      source: 'chat',
      totalCostB: costB,
      paidSoFarB: downPaymentB,
      monthlyCostB,
      expectedAnnualBenefitB,
      annualProfitPct,
      sectorBreakdown: proposal.investmentSectors,
      durationMonths: duration,
      elapsedMonths: 0,
      durationDays,
      elapsedDays: 0,
      exchangeTermsAr: proposal.exchangeTermsAr,
      exchangeTermsEn: proposal.exchangeTermsEn,
      itemizedInfra: proposal.itemizedInfra,
      status: 'active',
      startedTurn: next.turn,
      rewardSummaryAr: proposal.exchangeTermsAr
        ? `${proposal.exchangeTermsAr} · التنفيذ خلال ${durationDays} يوماً`
        : annualProfitPct
        ? `عائد أرباح سنوي ${annualProfitPct}% ($${expectedAnnualBenefitB.toFixed(1)}B/سنة) + تنفيذ خلال ${durationDays} يوماً`
        : proposal.summaryAr,
      rewardSummaryEn: proposal.exchangeTermsEn
        ? `${proposal.exchangeTermsEn} · ${durationDays} days`
        : annualProfitPct
        ? `${annualProfitPct}% annual profit ($${expectedAnnualBenefitB.toFixed(1)}B/yr) · ${durationDays}d`
        : proposal.summaryEn,
    };
    player.economy.treasuryB = Number((player.economy.treasuryB - downPaymentB).toFixed(2));
    let totalFactoriesBuilt = 0;
    let totalJobsCreatedK = 0;
    let totalInfraGain = 0;
    let totalEnergyGain = 0;
    const isMega = costB >= 100;
    if (isSovereignInv || isMega || (proposal.itemizedInfra && proposal.itemizedInfra.length > 0)) {
      partner.economy.treasuryB = Number((partner.economy.treasuryB + downPaymentB).toFixed(2));
      if (proposal.itemizedInfra && proposal.itemizedInfra.length > 0) {
        const totalUnits = proposal.itemizedInfra.reduce((sum, i) => sum + i.qty, 0);
        const infraBoost = Number(Math.min(16, totalUnits * 0.65 + costB * 0.1).toFixed(1));
        partner.economy.infrastructureIndex = Number(clamp(partner.economy.infrastructureIndex + infraBoost, 20, 99).toFixed(1));
        partner.economy.unemploymentPct = Number(clamp(partner.economy.unemploymentPct - Math.min(4.5, totalUnits * 0.16), 1.5, 45).toFixed(1));
        totalInfraGain += infraBoost;
        totalJobsCreatedK += Math.round(totalUnits * 12);
      }
      const sectorsToApply = (proposal.investmentSectors && proposal.investmentSectors.length > 0)
        ? proposal.investmentSectors
        : [{ sector: (cat === 'port' ? 'ports' : cat === 'rail' ? 'rail' : cat === 'energy' ? 'energy' : cat === 'agro' ? 'agro' : cat === 'tech' ? 'tech' : 'industry') as 'industry' | 'ports' | 'energy' | 'rail' | 'tech' | 'agro', amountB: costB, labelAr: 'القطاعات الإنتاجية والبنية التحتية', labelEn: 'Productive Sectors & Infrastructure' }];

      // Immediately execute real on-the-ground physical expansion proportional to deal value
      for (const sec of sectorsToApply) {
        const scale = Math.max(0.5, sec.amountB / 20);
        if (sec.sector === 'ports' || sec.sector === 'rail') {
          const ig = Number(Math.min(18, scale * 2.4).toFixed(1));
          partner.economy.infrastructureIndex = Number(clamp(partner.economy.infrastructureIndex + ig, 20, 99).toFixed(1));
          partner.economy.exportsB = Number((partner.economy.exportsB + Math.min(85, sec.amountB * 0.45)).toFixed(1));
          player.economy.exportsB = Number((player.economy.exportsB + Math.min(40, sec.amountB * 0.18)).toFixed(1));
          totalInfraGain += ig;
          totalJobsCreatedK += Math.round(scale * 22);
        } else if (sec.sector === 'energy') {
          const eg = Number(Math.min(18, scale * 2.6).toFixed(1));
          partner.economy.energyIndex = Number(clamp(partner.economy.energyIndex + eg, 20, 99).toFixed(1));
          if (partner.resources.oil) partner.resources.oil.production = Math.round(partner.resources.oil.production * (1 + Math.min(0.25, scale * 0.03)));
          if (partner.resources.gas) partner.resources.gas.production = Math.round(partner.resources.gas.production * (1 + Math.min(0.25, scale * 0.03)));
          totalEnergyGain += eg;
          totalJobsCreatedK += Math.round(scale * 16);
        } else if (sec.sector === 'agro') {
          partner.economy.agricultureIndex = Number(clamp(partner.economy.agricultureIndex + Math.min(16, scale * 2.2), 20, 99).toFixed(1));
          if (partner.resources.agriculture) partner.resources.agriculture.production = Math.round(partner.resources.agriculture.production * (1 + Math.min(0.3, scale * 0.04)));
          totalJobsCreatedK += Math.round(scale * 30);
        } else if (sec.sector === 'tech') {
          partner.research.ai.progress = Math.min(99, partner.research.ai.progress + Math.round(Math.min(50, scale * 10)));
          partner.research.electronics.progress = Math.min(99, partner.research.electronics.progress + Math.round(Math.min(50, scale * 9)));
          totalJobsCreatedK += Math.round(scale * 18);
          totalFactoriesBuilt += Math.max(1, Math.min(4, Math.round(scale * 0.5)));
        } else {
          const newFactories = Math.max(1, Math.min(8, Math.round(scale * 0.9)));
          const newJobsK = Math.round(newFactories * (sec.amountB >= 60 ? 28 : 16));
          totalFactoriesBuilt += newFactories;
          totalJobsCreatedK += newJobsK;
          if (partner.industries[0]) {
            partner.industries[0].facilities += newFactories;
            partner.industries[0].workersK += newJobsK;
            partner.industries[0].monthlyOutputM = Math.round(partner.industries[0].monthlyOutputM * (1 + Math.min(0.85, newFactories * 0.1)));
          }
          partner.economy.industrialOutputIndex = Number(clamp(partner.economy.industrialOutputIndex + Math.min(30, newFactories * 3.5), 20, 200).toFixed(1));
        }
      }
      // Real GDP & employment spillover on the ground
      const gdpLiftPct = Number(Math.min(4.5, costB / 65).toFixed(2));
      partner.economy.gdpB = Number((partner.economy.gdpB + costB * 0.18).toFixed(1));
      partner.economy.gdpGrowthPct = Number(clamp(partner.economy.gdpGrowthPct + gdpLiftPct * 0.4, -5, 12).toFixed(2));
      partner.population.employmentPct = Number(clamp(partner.population.employmentPct + Math.min(4, totalJobsCreatedK / 120), 40, 99).toFixed(1));
      player.economy.gdpGrowthPct = Number(clamp(player.economy.gdpGrowthPct + Math.min(1.2, gdpLiftPct * 0.18), -5, 12).toFixed(2));
      clampTradeToGdp(partner);
      clampTradeToGdp(player);

      // Publish Mega-Investment Cover Story in Magazines & Global News immediately!
      const artHeadlineAr = isMega
        ? `استثمار تاريخي ضخم: ${player.nameAr} تضخ $${costB.toFixed(0)} مليار في ${partner.nameAr} لبناء ${totalFactoriesBuilt || 2} مجمعاً صناعياً وتطوير الموانئ`
        : `شراكة استثمارية كبرى: ${player.nameAr} تستثمر $${costB.toFixed(1)} مليار في قطاعات ${partner.nameAr}`;
      const artHeadlineEn = isMega
        ? `Historic Mega-Investment: ${player.nameEn} Commits $${costB.toFixed(0)}B to ${partner.nameEn} (${totalFactoriesBuilt || 2} Plants & Ports)`
        : `Major Investment Deal: ${player.nameEn} Invests $${costB.toFixed(1)}B in ${partner.nameEn}`;
      const artSummaryAr = `بدأ التنفيذ الفعلي على أرض الواقع في ${partner.nameAr}: بناء ${totalFactoriesBuilt || 1} منشأة إنتاجية، خلق ${totalJobsCreatedK.toLocaleString()} ألف فرصة عمل، رفع البنية التحتية (+${totalInfraGain.toFixed(1)}) والطاقة (+${totalEnergyGain.toFixed(1)}) مقابل عائد أرباح سنوي ${annualProfitPct ?? 12}% (~$${expectedAnnualBenefitB.toFixed(1)}B/سنة) لـ ${player.nameAr}.`;
      const artSummaryEn = `Groundbreaking started in ${partner.nameEn}: ${totalFactoriesBuilt || 1} new facilities, ${totalJobsCreatedK.toLocaleString()}K jobs, infrastructure +${totalInfraGain.toFixed(1)}, energy +${totalEnergyGain.toFixed(1)}, delivering ${annualProfitPct ?? 12}% annual profit (~$${expectedAnnualBenefitB.toFixed(1)}B/yr) to ${player.nameEn}.`;

      pushInvestmentArticle(next, {
        id: `inv_art_${next.turn}_${Date.now()}`,
        turn: next.turn,
        dateLabel,
        investorId: player.id,
        hostId: partner.id,
        amountB: costB,
        annualProfitPct: annualProfitPct ?? 12,
        annualReturnB: expectedAnnualBenefitB,
        headlineAr: artHeadlineAr,
        headlineEn: artHeadlineEn,
        summaryAr: artSummaryAr,
        summaryEn: artSummaryEn,
        sectors: sectorsToApply,
        factoriesBuilt: totalFactoriesBuilt || 1,
        jobsCreatedK: totalJobsCreatedK,
        infraGain: Number(totalInfraGain.toFixed(1)),
        energyGain: Number(totalEnergyGain.toFixed(1)),
        gdpBoostPct: gdpLiftPct,
        featured: true,
        source: 'chat',
      });

      next.events.unshift({
        id: `ev_mega_inv_${next.turn}_${Date.now()}`,
        turn: next.turn,
        dateLabel,
        category: 'economic',
        severity: isMega ? 'warning' : 'info',
        titleAr: artHeadlineAr,
        titleEn: artHeadlineEn,
        bodyAr: artSummaryAr,
        bodyEn: artSummaryEn,
        countryId: partner.id,
        resolved: true,
      });
      next.unreadEvents += 1;

      pushGlobalDecision(next, {
        id: `dec_inv_${next.turn}_${Date.now()}`,
        turn: next.turn,
        dateLabel,
        countryId: player.id,
        targetCountryId: partner.id,
        category: 'investment',
        titleAr: artHeadlineAr,
        titleEn: artHeadlineEn,
        summaryAr: artSummaryAr,
        summaryEn: artSummaryEn,
        impactAr: `${totalFactoriesBuilt || 1} مصنع · ${totalJobsCreatedK}K وظيفة · عائد ${annualProfitPct ?? 12}%/سنة.`,
        impactEn: `${totalFactoriesBuilt || 1} plants · ${totalJobsCreatedK}K jobs · ${annualProfitPct ?? 12}%/yr ROI.`,
        valueB: costB,
        isPlayerAction: true,
      });
    }
    next.bilateralProjects = [proj, ...(next.bilateralProjects ?? [])].slice(0, 30);

    // Link an active bilateral investment treaty automatically
    next.treaties.unshift({
      id: `trt_proj_${next.turn}_${Date.now()}`,
      type: cat === 'energy' ? 'energy' : cat === 'tech' ? 'tech_exchange' : 'investment',
      titleAr: proposal.titleAr,
      titleEn: proposal.titleEn,
      parties: [player.id, partner.id],
      proposedBy: player.id,
      status: 'active',
      termsAr: annualProfitPct
        ? `استثمار سيادي مباشر بقيمة $${costB.toFixed(1)}B من ${player.nameAr} في ${partner.nameAr} بعائد أرباح ${annualProfitPct}% سنوياً ($${expectedAnnualBenefitB.toFixed(1)}B/سنة).`
        : proposal.summaryAr,
      termsEn: annualProfitPct
        ? `Direct sovereign investment of $${costB.toFixed(1)}B by ${player.nameEn} into ${partner.nameEn} at ${annualProfitPct}% annual profit ($${expectedAnnualBenefitB.toFixed(1)}B/yr).`
        : proposal.summaryEn,
      financialObligationB: Number((monthlyCostB * 12).toFixed(2)),
      durationMonths: Math.max(duration * 2, 36),
      remainingMonths: Math.max(duration * 2, 36),
      effectiveTurn: next.turn,
      createdTurn: next.turn,
      progressPct: Math.round((downPaymentB / Math.max(0.1, costB)) * 100),
      phaseAr: isSovereignInv ? 'تحويل الدفعة الأولى وصرف الأرباح الشهرية' : 'التصديق وبدء الإنشاء',
      phaseEn: isSovereignInv ? 'Initial Tranche Active & Dividends Flowing' : 'Ratified & Breaking Ground',
      annualBenefitB: expectedAnnualBenefitB,
      bilateralProjectId: projId,
      approvals: { [player.id]: true, [partner.id]: true },
      enforcementAr: isSovereignInv
        ? 'توزيع شهري مباشر للأرباح السيادية في خزينة المستثمر ومتابعة ربع سنوية.'
        : 'لجنة تنفيذ ثنائية مشتركة تتابع الصرف الشهري والإنجاز.',
      enforcementEn: isSovereignInv
        ? 'Monthly sovereign dividend transfers directly to investor treasury.'
        : 'Joint bilateral steering committee tracking monthly disbursements.',
      conditionsAr: 'استمرار التمويل وعدم وجود حالة حرب أو عقوبات.',
      conditionsEn: 'Continued funding and absence of war or sanctions.',
    });

    const relGain = costB >= 50 ? 12 : 6;
    if (isSovereignInv || costB >= 5) {
      recordFinancialInfluence(next, player.id, partner.id, costB);
    }
    next.relations[player.id][partner.id] = clamp((next.relations[player.id][partner.id] ?? 0) + relGain, -100, 100);
    next.relations[partner.id][player.id] = next.relations[player.id][partner.id];
    const execNoteAr = annualProfitPct
      ? `تم تفعيل الاستثمار السيادي بقيمة $${costB.toFixed(1)}B (دفعة أولى $${downPaymentB.toFixed(2)}B${monthlyCostB > 0 ? ` + $${monthlyCostB.toFixed(2)}B/شهر` : ''}) بعائد ${annualProfitPct}% سنوياً.`
      : `تم إنشاء المشروع المشترك (مقدم $${downPaymentB.toFixed(2)}B + $${monthlyCostB.toFixed(2)}B/شهر لمدة ${duration} أشهر).`;
    const execNoteEn = annualProfitPct
      ? `Activated $${costB.toFixed(1)}B sovereign investment ($${downPaymentB.toFixed(2)}B upfront${monthlyCostB > 0 ? ` + $${monthlyCostB.toFixed(2)}B/mo` : ''}) earning ${annualProfitPct}%/yr.`
      : `Launched joint project ($${downPaymentB.toFixed(2)}B down + $${monthlyCostB.toFixed(2)}B/mo for ${duration}m).`;

    next.diplomaticMemory.unshift({
      id: `mem_chat_proj_${Date.now()}`,
      countryId: partner.id,
      turn: next.turn,
      dateLabel,
      fact: next.language === 'ar' ? `انطلاق استثمار/مشروع عبر المحادثة: ${proj.titleAr} ($${costB}B).` : `Launched investment/project via chat: ${proj.titleEn} ($${costB}B).`,
      impact: relGain,
      type: 'treaty_signed',
    });
    recalcCountryBudget(player, next);
    recalcCountryBudget(partner, next);
    next.updatedAt = new Date().toISOString();
    const executedProposal: AgreedActionProposal = {
      ...proposal,
      costB,
      durationMonths: duration,
      annualProfitPct,
      annualBenefitB: expectedAnnualBenefitB,
      downPaymentB,
      monthlyInstallmentB: monthlyCostB,
      paymentMode: canPayCash ? 'lump_sum' : 'installments',
      status: 'executed',
      executionNoteAr: execNoteAr,
      executionNoteEn: execNoteEn,
    };
    return {
      state: next,
      ok: true,
      msgAr: execNoteAr,
      msgEn: execNoteEn,
      executedProposal,
    };
  }

  // Default: 'treaty'
  const tType = proposal.treatyType ?? 'trade';
  if (tType === 'nuclear_peaceful' || tType === 'nuclear_military') {
    const mode = proposal.nuclearMode ?? (tType === 'nuclear_military' ? 'military' : 'peaceful');
    const nucRes = proposeNuclearAgreement(next, partner.id, mode, proposal.costB || (mode === 'military' ? 6 : 2.8));
    if (!nucRes.ok) {
      return { state, ok: false, msgAr: nucRes.msgAr, msgEn: nucRes.msgEn };
    }
    return {
      state: nucRes.state,
      ok: true,
      msgAr: nucRes.msgAr,
      msgEn: nucRes.msgEn,
      executedProposal: {
        ...proposal,
        status: 'executed',
        executionNoteAr: nucRes.msgAr,
        executionNoteEn: nucRes.msgEn,
      },
    };
  }
  const dur = Math.max(12, Math.min(180, proposal.durationMonths || TREATY_META[tType].defaultYears * 12));
  const exists = next.treaties.some(
    (t) => t.status === 'active' && t.type === tType && t.parties.includes(player.id) && t.parties.includes(partner.id)
  );
  if (exists) {
    return {
      state,
      ok: false,
      msgAr: `توجد بالفعل معاهدة نشطة من نوع (${TREATY_META[tType].ar}) مع ${partner.nameAr}.`,
      msgEn: `An active ${TREATY_META[tType].en} already exists with ${partner.nameEn}.`,
    };
  }
  const benefitB = Number((proposal.annualBenefitB || Math.max(0.25, Math.min(player.economy.gdpB, partner.economy.gdpB) * 0.004)).toFixed(2));
  const newTreaty: Treaty = {
    id: `trt_chat_${next.turn}_${Date.now()}`,
    type: tType,
    titleAr: proposal.titleAr || `${TREATY_META[tType].ar}: ${player.nameAr} — ${partner.nameAr}`,
    titleEn: proposal.titleEn || `${TREATY_META[tType].en}: ${player.nameEn} – ${partner.nameEn}`,
    parties: [player.id, partner.id],
    proposedBy: player.id,
    status: 'active',
    termsAr: proposal.summaryAr,
    termsEn: proposal.summaryEn,
    financialObligationB: Number((proposal.costB || 0).toFixed(2)),
    durationMonths: dur,
    remainingMonths: dur,
    effectiveTurn: next.turn,
    createdTurn: next.turn,
    progressPct: 8,
    phaseAr: 'التصديق والتنفيذ الأولي',
    phaseEn: 'Ratification & Kickoff',
    annualBenefitB: benefitB,
    tradeBoostPct: tType === 'trade' ? 6 : tType === 'energy' ? 4 : 2,
    approvals: { [player.id]: true, [partner.id]: true },
    enforcementAr: 'متابعة مشتركة عبر اللجان الوزارية وتقييم ربع سنوي.',
    enforcementEn: 'Joint ministerial implementation committee with quarterly audits.',
    conditionsAr: 'استقرار العلاقات فوق -25 وعدم وجود عقوبات متبادلة.',
    conditionsEn: 'Bilateral ties above -25 with no mutual sanctions.',
  };
  next.treaties.unshift(newTreaty);
  const boost = TREATY_META[tType].relBoost;
  next.relations[player.id][partner.id] = clamp((next.relations[player.id][partner.id] ?? 0) + Math.min(12, boost), -100, 100);
  next.relations[partner.id][player.id] = next.relations[player.id][partner.id];
  next.diplomaticMemory.unshift({
    id: `mem_chat_trt_${Date.now()}`,
    countryId: partner.id,
    turn: next.turn,
    dateLabel,
    fact: next.language === 'ar' ? `تم الاتفاق المباشر وتوقيع ${newTreaty.titleAr}.` : `Directly agreed and signed ${newTreaty.titleEn}.`,
    impact: Math.min(10, boost),
    type: 'treaty_signed',
  });
  recalcCountryBudget(player, next);
  next.updatedAt = new Date().toISOString();
  return {
    state: next,
    ok: true,
    msgAr: `تم توقيع وتفعيل المعاهدة مباشرة بعد موافقة ${partner.nameAr}: ${newTreaty.titleAr}.`,
    msgEn: `Signed and activated treaty after ${partner.nameEn} agreed: ${newTreaty.titleEn}.`,
  };
}

// ---------------------------------------------------------------------------
// Joint Weapon Co-Production & Global Export Market
// ---------------------------------------------------------------------------

export interface WeaponDesignTemplate {
  type: WeaponDesignType;
  branch: 'land' | 'air' | 'naval';
  categoryAr: string;
  categoryEn: string;
  rdCostB: number;
  devMonths: number;
  unitProdCostM: number;
  suggestedPriceM: number;
  combatPower: number;
  typicalMinQty: number;
  typicalMaxQty: number;
}

export const WEAPON_DESIGN_TEMPLATES: WeaponDesignTemplate[] = [
  { type: 'fighter', branch: 'air', categoryAr: 'مقاتلة متعددة المهام', categoryEn: 'Multirole Fighter', rdCostB: 4.8, devMonths: 4, unitProdCostM: 58, suggestedPriceM: 86, combatPower: 265, typicalMinQty: 2, typicalMaxQty: 14 },
  { type: 'tank', branch: 'land', categoryAr: 'دبابة قتال رئيسية', categoryEn: 'Main Battle Tank', rdCostB: 1.6, devMonths: 3, unitProdCostM: 6.2, suggestedPriceM: 9.8, combatPower: 99, typicalMinQty: 8, typicalMaxQty: 42 },
  { type: 'air_defense', branch: 'land', categoryAr: 'منظومة دفاع جوي', categoryEn: 'Air Defense Battery', rdCostB: 2.6, devMonths: 3, unitProdCostM: 145, suggestedPriceM: 225, combatPower: 275, typicalMinQty: 1, typicalMaxQty: 4 },
  { type: 'drone', branch: 'air', categoryAr: 'طائرة مسيرة هجومية', categoryEn: 'Armed UCAV Drone', rdCostB: 0.9, devMonths: 2, unitProdCostM: 7.5, suggestedPriceM: 13.5, combatPower: 82, typicalMinQty: 4, typicalMaxQty: 24 },
  { type: 'artillery', branch: 'land', categoryAr: 'مدفعية ذاتية الحركة / راجمة', categoryEn: 'SP Artillery / MLRS', rdCostB: 0.75, devMonths: 2, unitProdCostM: 3.4, suggestedPriceM: 5.8, combatPower: 66, typicalMinQty: 6, typicalMaxQty: 30 },
  { type: 'ifv', branch: 'land', categoryAr: 'مدرعة قتال مشاة', categoryEn: 'Infantry Fighting Vehicle', rdCostB: 0.85, devMonths: 2, unitProdCostM: 2.2, suggestedPriceM: 3.8, combatPower: 44, typicalMinQty: 10, typicalMaxQty: 48 },
  { type: 'frigate', branch: 'naval', categoryAr: 'فرقاطة متعددة المهام', categoryEn: 'Stealth Frigate', rdCostB: 3.8, devMonths: 4, unitProdCostM: 360, suggestedPriceM: 540, combatPower: 395, typicalMinQty: 1, typicalMaxQty: 2 },
  { type: 'submarine', branch: 'naval', categoryAr: 'غواصة تقليدية متقدمة', categoryEn: 'Attack Submarine', rdCostB: 4.4, devMonths: 5, unitProdCostM: 390, suggestedPriceM: 590, combatPower: 530, typicalMinQty: 1, typicalMaxQty: 2 },
];

export function getExportDemandRating(unitProdCostM: number, exportPriceM: number): {
  ratio: number;
  score: number;
  labelAr: string;
  labelEn: string;
  color: string;
} {
  const ratio = exportPriceM / Math.max(0.5, unitProdCostM);
  if (ratio <= 1.25) return { ratio, score: 0.92, labelAr: 'طلب عالمي مرتفع جداً', labelEn: 'Very High Demand', color: '#2ca372' };
  if (ratio <= 1.65) return { ratio, score: 0.72, labelAr: 'طلب قوي ومتوازن', labelEn: 'Strong Demand', color: '#4a9ec9' };
  if (ratio <= 2.1) return { ratio, score: 0.45, labelAr: 'طلب متوسط', labelEn: 'Moderate Demand', color: '#e2c170' };
  if (ratio <= 2.75) return { ratio, score: 0.22, labelAr: 'طلب محدود (سعر مرتفع)', labelEn: 'Limited (High Price)', color: '#d6942a' };
  return { ratio, score: 0.08, labelAr: 'ضعيف جداً (مبالغ بالسعر)', labelEn: 'Very Weak (Overpriced)', color: '#cf4a4a' };
}

function generateExportOrdersForProgram(state: GameState, prog: JointWeaponProgram, maxNew: number): number {
  if (prog.status !== 'listed' || !prog.listedOnMarket) return 0;
  const pendingCount = prog.orders.filter((o) => o.status === 'pending').length;
  if (pendingCount >= 6) return 0;

  const tpl = WEAPON_DESIGN_TEMPLATES.find((t) => t.type === prog.weaponType) ?? WEAPON_DESIGN_TEMPLATES[0];
  const demand = getExportDemandRating(prog.unitProdCostM, prog.exportPriceM);
  const existingPendingBuyers = new Set(prog.orders.filter((o) => o.status === 'pending').map((o) => o.buyerId));
  const dateLabel = formatGameDate(state.year, state.month, state.language);

  const leadCountry = state.countries[prog.leadCountryId];
  const banned = new Set([
    ...(leadCountry?.military.exportBlacklist ?? []),
    ...(prog.exportBlacklist ?? []),
  ]);

  const candidates = Object.values(state.countries).filter((c) => {
    if (c.id === prog.leadCountryId || (!prog.isSoloDomestic && c.id === prog.partnerCountryId)) return false;
    if (banned.has(c.id)) return false;
    if (existingPendingBuyers.has(c.id)) return false;
    if (c.unSanctions?.active && c.unSanctions.level >= 2) return false;
    const atWarWithLead = state.conflicts.some(
      (cf) => cf.status === 'active_war' && ((cf.attackerId === prog.leadCountryId && cf.defenderId === c.id) || (cf.attackerId === c.id && cf.defenderId === prog.leadCountryId))
    );
    if (atWarWithLead) return false;
    const rel = state.relations[prog.leadCountryId]?.[c.id] ?? 0;
    if (rel < -20) return false;
    const maxSpendM = c.economy.treasuryB * 1000 * 0.28;
    return maxSpendM >= prog.exportPriceM * tpl.typicalMinQty;
  });

  if (candidates.length === 0) return 0;
  // Sort roughly by relation + readiness need + deterministic turn variance
  const scored = candidates
    .map((c) => {
      const rel = state.relations[prog.leadCountryId]?.[c.id] ?? 0;
      const hash = Math.abs(Math.sin(state.turn * 17.3 + c.economy.gdpB * 0.37 + prog.name.length * 7.1));
      const priorityBoost = c.aiPolicyPriority === 'defense' ? 0.22 : 0;
      const score = demand.score * 0.5 + ((rel + 30) / 130) * 0.28 + priorityBoost + hash * 0.35;
      return { c, rel, score, hash };
    })
    .sort((a, b) => b.score - a.score);

  let created = 0;
  for (const entry of scored) {
    if (created >= maxNew || prog.orders.filter((o) => o.status === 'pending').length >= 6) break;
    // Probability gate driven by price attractiveness
    if (created > 0 && entry.score < 0.72) continue;
    const buyer = entry.c;
    // Scale export orders realistically strictly by buyer's actual army size, readiness gap & fiscal capacity (~10% treasury)
    const sizeFactor = clamp(buyer.military.activePersonnelK / 220 + buyer.economy.gdpB / 750, 0.28, 1.35);
    const needFactor = buyer.military.readiness < 65 ? 1.15 : buyer.military.readiness < 80 ? 0.9 : 0.65;
    const maxAffordableQty = Math.floor((buyer.economy.treasuryB * 1000 * 0.12) / Math.max(0.5, prog.exportPriceM));
    if (maxAffordableQty < tpl.typicalMinQty) continue;
    const realisticCap = Math.max(tpl.typicalMinQty, Math.round(tpl.typicalMaxQty * sizeFactor * needFactor));
    const desiredQty = Math.round(tpl.typicalMinQty + entry.hash * Math.max(1, realisticCap - tpl.typicalMinQty));
    const qty = Math.max(tpl.typicalMinQty, Math.min(realisticCap, maxAffordableQty, desiredQty));
    const totalValueM = Number((qty * prog.exportPriceM).toFixed(1));
    const playerShareM = Number((totalValueM * (prog.costSharePct / 100)).toFixed(1));
    const partnerShareM = Number((totalValueM - playerShareM).toFixed(1));

    const order: ExportOrderRequest = {
      id: `exp_ord_${state.turn}_${buyer.id}_${Date.now().toString(36).slice(-4)}_${created}`,
      programId: prog.id,
      buyerId: buyer.id,
      quantity: qty,
      unitPriceM: prog.exportPriceM,
      totalValueM,
      playerShareM,
      partnerShareM,
      relationScore: entry.rel,
      requestedTurn: state.turn,
      dateLabel,
      status: 'pending',
      noteAr: `تطلب وزارة الدفاع في ${buyer.nameAr} شراء ${qty} وحدة من "${prog.name}" لتحديث قدراتها (${prog.categoryAr}).`,
      noteEn: `${buyer.nameEn}'s Defense Ministry requests ${qty} units of "${prog.name}" to modernize its ${prog.categoryEn} fleet.`,
    };
    prog.orders.unshift(order);
    created += 1;

    state.lastMonthlyReportAr.push(`طلب شراء دولي جديد: ${buyer.nameAr} تطلب ${qty} × "${prog.name}" بقيمة $${totalValueM >= 1000 ? (totalValueM / 1000).toFixed(2) + 'B' : Math.round(totalValueM) + 'M'}.`);
    state.lastMonthlyReportEn.push(`New export order: ${buyer.nameEn} requests ${qty} × "${prog.name}" ($${totalValueM >= 1000 ? (totalValueM / 1000).toFixed(2) + 'B' : Math.round(totalValueM) + 'M'}).`);
  }

  return created;
}

function advanceJointWeaponPrograms(state: GameState): void {
  const programs = state.jointWeaponPrograms ?? [];
  if (programs.length === 0) return;
  const dateLabel = formatGameDate(state.year, state.month, state.language);

  for (const prog of programs) {
    if (prog.status === 'developing') {
      prog.devMonthsElapsed += 1;
      if (prog.devMonthsElapsed >= prog.devMonthsTotal) {
        prog.status = 'listed';
        prog.listedOnMarket = true;
        prog.readyTurn = state.turn;
        const lead = state.countries[prog.leadCountryId];
        const partner = state.countries[prog.partnerCountryId];
        if (lead) lead.military.domesticDefenseCapacity = Math.min(100, lead.military.domesticDefenseCapacity + 5);
        if (partner) partner.military.domesticDefenseCapacity = Math.min(100, partner.military.domesticDefenseCapacity + 5);

        state.lastMonthlyReportAr.push(`اكتمل تطوير السلاح المشترك "${prog.name}" وتم طرحه للتصدير في السوق العالمية بسعر $${prog.exportPriceM}M للوحدة.`);
        state.lastMonthlyReportEn.push(`Joint weapon "${prog.name}" entered global export market at $${prog.exportPriceM}M/unit.`);
        state.events.unshift({
          id: `evt_jwp_launch_${state.turn}_${prog.id}`,
          turn: state.turn,
          dateLabel,
          category: 'tech',
          severity: 'info',
          countryId: prog.leadCountryId,
          titleAr: `طرح منظومة "${prog.name}" في سوق السلاح العالمية`,
          titleEn: `"${prog.name}" Debuts on the Global Arms Market`,
          bodyAr: `أنهت ${lead?.nameAr ?? prog.leadCountryId} و${partner?.nameAr ?? prog.partnerCountryId} تطوير (${prog.categoryAr}) وفتحت باب طلبات الشراء الدولية بسعر $${prog.exportPriceM}M للوحدة.`,
          bodyEn: `${lead?.nameEn ?? prog.leadCountryId} and ${partner?.nameEn ?? prog.partnerCountryId} launched "${prog.name}" for global export at $${prog.exportPriceM}M per unit.`,
          resolved: true,
        });
        state.unreadEvents += 1;
        pushArmsDealRecord(state, {
          id: `ad_jwp_launch_${prog.id}`,
          turn: state.turn,
          dateLabel,
          buyerId: prog.leadCountryId,
          sellerId: prog.partnerCountryId,
          sellerNameAr: partner?.nameAr ?? prog.partnerCountryId,
          sellerNameEn: partner?.nameEn ?? prog.partnerCountryId,
          valueB: prog.rdCostB,
          paymentMode: 'lump_sum',
          source: 'ai',
          category: classifyDealCategory(prog.branch, prog.categoryEn, prog.rdCostB),
          headlineAr: `إطلاق عالمي: "${prog.name}" تدخل السوق الدولية بسعر $${prog.exportPriceM}M للوحدة`,
          headlineEn: `Global Launch: "${prog.name}" Enters Export Market at $${prog.exportPriceM}M/unit`,
          summaryAr: `مشروع تصنيع مشترك بين ${lead?.nameAr ?? ''} و${partner?.nameAr ?? ''} اكتمل تطويره وبدأ استقبال طلبات الشراء من الدول الأجنبية.`,
          summaryEn: `Co-developed system by ${lead?.nameEn ?? ''} and ${partner?.nameEn ?? ''} completed trials and is now open for export orders.`,
          items: [{ equipmentId: prog.id, name: prog.name, branch: prog.branch, quantity: 1, totalCostM: prog.exportPriceM }],
          leadMonths: 0,
          status: 'delivered',
          featured: true,
        });

        // Immediately attract 2 initial interested foreign buyers on debut!
        generateExportOrdersForProgram(state, prog, 2);
      }
    } else if (prog.status === 'listed' && prog.listedOnMarket) {
      generateExportOrdersForProgram(state, prog, 1);

      // Auto-sell valid pending orders to non-blacklisted nations if enabled globally or per weapon
      const lead = state.countries[prog.leadCountryId];
      const autoSell = Boolean(prog.autoSellEnabled || lead?.military.autoExportEnabled);
      if (autoSell && lead) {
        const banned = new Set([
          ...(lead.military.exportBlacklist ?? []),
          ...(prog.exportBlacklist ?? []),
        ]);
        const pendingIds = prog.orders
          .filter((o) => o.status === 'pending' && !banned.has(o.buyerId))
          .map((o) => o.id);
        for (const oid of pendingIds) {
          const order = prog.orders.find((o) => o.id === oid);
          if (!order || order.status !== 'pending') continue;
          const buyer = state.countries[order.buyerId];
          if (!buyer || (buyer.unSanctions?.active && buyer.unSanctions.level >= 2)) continue;
          const totalB = order.totalValueM / 1000;
          if (buyer.economy.treasuryB < totalB) continue;
          const partner = prog.isSoloDomestic ? undefined : state.countries[prog.partnerCountryId];
          buyer.economy.treasuryB = Number((buyer.economy.treasuryB - totalB).toFixed(2));
          const playerPayoutB = prog.isSoloDomestic ? totalB : order.playerShareM / 1000;
          const partnerPayoutB = prog.isSoloDomestic ? 0 : order.partnerShareM / 1000;
          lead.economy.treasuryB = Number((lead.economy.treasuryB + playerPayoutB).toFixed(2));
          if (partner && partner.id !== lead.id) {
            partner.economy.treasuryB = Number((partner.economy.treasuryB + partnerPayoutB).toFixed(2));
          }
          const netMarginM = Math.max(0, (order.unitPriceM - prog.unitProdCostM) * order.quantity);
          prog.unitsSold += order.quantity;
          prog.totalExportRevenueM = Number((prog.totalExportRevenueM + order.totalValueM).toFixed(1));
          prog.playerNetProfitM = Number((prog.playerNetProfitM + netMarginM * (prog.isSoloDomestic ? 1 : prog.costSharePct / 100)).toFixed(1));
          order.status = 'approved';
          const leadMonths = Math.max(3, prog.branch === 'naval' ? 8 : prog.branch === 'air' ? 5 : 4);
          const deliveryDateLabel = computeDeliveryDateLabel(state.year, state.month, leadMonths, state.language);
          buyer.military.procurementQueue.push({
            id: `exp_auto_${state.turn}_${order.id}`,
            equipmentId: prog.id,
            name: prog.name,
            quantity: order.quantity,
            monthsRemaining: leadMonths,
            leadMonthsTotal: leadMonths,
            costM: order.totalValueM,
            unitCostM: order.unitPriceM,
            supplier: prog.isSoloDomestic ? `${lead.nameEn} (Domestic)` : `${lead.nameEn} / ${partner?.nameEn ?? ''}`,
            deliveryDateLabel,
          });
          pushArmsDealRecord(state, {
            id: `ad_autoexp_${state.turn}_${order.id}`,
            turn: state.turn,
            dateLabel,
            buyerId: buyer.id,
            sellerId: lead.id,
            sellerNameAr: prog.isSoloDomestic ? lead.nameAr : `${lead.nameAr} / ${partner?.nameAr ?? ''}`,
            sellerNameEn: prog.isSoloDomestic ? lead.nameEn : `${lead.nameEn} / ${partner?.nameEn ?? ''}`,
            valueB: Number(totalB.toFixed(2)),
            paymentMode: 'lump_sum',
            source: 'ai',
            category: classifyDealCategory(prog.branch, prog.categoryEn, totalB),
            headlineAr: `بيع تلقائي: ${buyer.nameAr} تشتري ${order.quantity} × "${prog.name}"`,
            headlineEn: `Auto-Export: ${buyer.nameEn} Buys ${order.quantity} × "${prog.name}"`,
            summaryAr: `تم البيع التلقائي لدولة غير محظورة (التسليم: ${deliveryDateLabel}) ودخلت الخزينة $${playerPayoutB.toFixed(2)}B.`,
            summaryEn: `Auto-sold to approved nation (delivery: ${deliveryDateLabel}), earning $${playerPayoutB.toFixed(2)}B.`,
            items: [{ equipmentId: prog.id, name: prog.name, branch: prog.branch, quantity: order.quantity, totalCostM: order.totalValueM }],
            leadMonths,
            deliveryDateLabel,
            status: 'active',
            featured: totalB >= 1.5,
          });
          state.lastMonthlyReportAr.push(`بيع تلقائي لسلاح "${prog.name}": ${order.quantity} وحدة إلى ${buyer.nameAr} (+$${playerPayoutB.toFixed(2)}B).`);
          state.lastMonthlyReportEn.push(`Auto-exported "${prog.name}": ${order.quantity} units to ${buyer.nameEn} (+$${playerPayoutB.toFixed(2)}B).`);
        }
      }
    }
  }
}

export function createJointWeaponProgram(
  state: GameState,
  input: {
    partnerCountryId: string;
    name: string;
    weaponType: WeaponDesignType;
    exportPriceM: number;
    playerSharePct: number;
    isSoloDomestic?: boolean;
  }
): SimActionResult {
  const next: GameState = structuredClone(state);
  const player = next.countries[next.playerCountryId];
  const isSolo = Boolean(input.isSoloDomestic);
  const partner = isSolo ? player : next.countries[input.partnerCountryId];
  const cleanName = input.name.trim().slice(0, 60);
  if (!cleanName) {
    return { state, ok: false, msgAr: 'يرجى إدخال اسم للسلاح الجديد.', msgEn: 'Please enter a name for the new weapon.' };
  }
  if (!isSolo && (!partner || partner.id === player.id)) {
    return { state, ok: false, msgAr: 'يرجى اختيار دولة شريكة صالحة أو تفعيل التصنيع المحلي الفردي.', msgEn: 'Please select a valid partner or enable solo domestic manufacturing.' };
  }
  if (!isSolo) {
    const atWar = next.conflicts.some(
      (c) => c.status === 'active_war' && ((c.attackerId === player.id && c.defenderId === partner.id) || (c.attackerId === partner.id && c.defenderId === player.id))
    );
    if (atWar) {
      return { state, ok: false, msgAr: 'لا يمكن توقيع اتفاقية تصنيع مشترك أثناء حالة حرب.', msgEn: 'Cannot sign co-production pact while at war.' };
    }
  }

  const sharePct = isSolo ? 100 : Math.round(clamp(input.playerSharePct || 55, 30, 80));
  const rel = isSolo ? 100 : (next.relations[player.id]?.[partner.id] ?? 0);
  const minRel = sharePct >= 60 ? 0 : 10;
  if (!isSolo && rel < minRel) {
    return {
      state,
      ok: false,
      msgAr: `علاقاتك مع ${partner.nameAr} (${rel}) غير كافية. المطلوب +${minRel} على الأقل لتوقيع اتفاقية التصنيع المشترك.`,
      msgEn: `Relations with ${partner.nameEn} (${rel}) are too low. Minimum +${minRel} required for co-production.`,
    };
  }

  const tpl = WEAPON_DESIGN_TEMPLATES.find((t) => t.type === input.weaponType) ?? WEAPON_DESIGN_TEMPLATES[0];
  const playerRdB = isSolo ? tpl.rdCostB : Number((tpl.rdCostB * (sharePct / 100)).toFixed(2));
  const partnerRdB = isSolo ? 0 : Number((tpl.rdCostB - playerRdB).toFixed(2));
  if (player.economy.treasuryB < playerRdB) {
    return {
      state,
      ok: false,
      msgAr: `السيولة غير كافية لتكلفة التطوير (${sharePct}% = $${playerRdB.toFixed(2)}B من إجمالي $${tpl.rdCostB.toFixed(2)}B).`,
      msgEn: `Insufficient treasury for R&D cost (${sharePct}% = $${playerRdB.toFixed(2)}B of $${tpl.rdCostB.toFixed(2)}B).`,
    };
  }

  const safePriceM = Number(Math.max(tpl.unitProdCostM * 0.9, Math.min(tpl.unitProdCostM * 5, Number(input.exportPriceM) || tpl.suggestedPriceM)).toFixed(1));
  const id = `jwp_${next.turn}_${Date.now().toString(36)}`;
  const dateLabel = formatGameDate(next.year, next.month, next.language);

  player.economy.treasuryB = Number((player.economy.treasuryB - playerRdB).toFixed(2));
  if (!isSolo && partner.economy.treasuryB >= partnerRdB * 0.5) {
    partner.economy.treasuryB = Number(Math.max(0, partner.economy.treasuryB - partnerRdB).toFixed(2));
  }

  const program: JointWeaponProgram = {
    id,
    name: cleanName,
    weaponType: tpl.type,
    branch: tpl.branch,
    categoryAr: tpl.categoryAr,
    categoryEn: tpl.categoryEn,
    leadCountryId: player.id,
    partnerCountryId: isSolo ? player.id : partner.id,
    costSharePct: sharePct,
    rdCostB: tpl.rdCostB,
    rdPaidB: tpl.rdCostB,
    unitProdCostM: tpl.unitProdCostM,
    exportPriceM: safePriceM,
    combatPower: tpl.combatPower,
    devMonthsTotal: tpl.devMonths,
    devMonthsElapsed: 0,
    status: 'developing',
    listedOnMarket: false,
    isSoloDomestic: isSolo,
    autoSellEnabled: false,
    exportBlacklist: [],
    startedTurn: next.turn,
    unitsSold: 0,
    totalExportRevenueM: 0,
    playerNetProfitM: 0,
    orders: [],
  };
  next.jointWeaponPrograms = [program, ...(next.jointWeaponPrograms ?? [])];

  if (!isSolo) {
    next.treaties.unshift({
      id: `trt_coprod_${next.turn}_${Date.now()}`,
      type: 'tech_exchange',
      titleAr: `اتفاقية تصنيع مشترك: "${cleanName}" (${player.nameAr} + ${partner.nameAr})`,
      titleEn: `Co-Production Pact: "${cleanName}" (${player.nameEn} + ${partner.nameEn})`,
      parties: [player.id, partner.id],
      proposedBy: player.id,
      status: 'active',
      termsAr: `تطوير وإنتاج مشترك لمنظومة ${tpl.categoryAr} "${cleanName}" بحصة ${sharePct}% لـ ${player.nameAr} و${100 - sharePct}% لـ ${partner.nameAr} وتقاسم أرباح التصدير العالمي بنفس النسبة.`,
      termsEn: `Joint R&D and export of ${tpl.categoryEn} "${cleanName}" (${sharePct}% ${player.nameEn} / ${100 - sharePct}% ${partner.nameEn} equity & profit split).`,
      financialObligationB: 0,
      durationMonths: 120,
      remainingMonths: 120,
      effectiveTurn: next.turn,
      createdTurn: next.turn,
      progressPct: 10,
      phaseAr: 'مرحلة التصميم والنماذج الأولية',
      phaseEn: 'Design & Prototyping',
      approvals: { [player.id]: true, [partner.id]: true },
      enforcementAr: 'ملكية فكرية مشتركة وتقاسم عائدات التصدير لكل صفقة معتمدة.',
      enforcementEn: 'Shared IP and automatic export profit split on every approved sale.',
      conditionsAr: 'عدم وجود حرب أو عقوبات متبادلة بين الشريكين.',
      conditionsEn: 'No active conflict or mutual sanctions between partners.',
    });
    next.relations[player.id][partner.id] = clamp(rel + 6, -100, 100);
    next.relations[partner.id][player.id] = next.relations[player.id][partner.id];
  } else {
    player.military.domesticDefenseCapacity = Math.min(100, player.military.domesticDefenseCapacity + 3);
  }

  const readyDate = computeDeliveryDateLabel(next.year, next.month, tpl.devMonths, next.language);
  pushArmsDealRecord(next, {
    id: `ad_jwp_start_${id}`,
    turn: next.turn,
    dateLabel,
    buyerId: player.id,
    sellerId: isSolo ? player.id : partner.id,
    sellerNameAr: isSolo ? `${player.nameAr} (تصنيع وطني 100%)` : partner.nameAr,
    sellerNameEn: isSolo ? `${player.nameEn} (100% Domestic)` : partner.nameEn,
    valueB: tpl.rdCostB,
    paymentMode: 'lump_sum',
    source: 'procurement',
    category: classifyDealCategory(tpl.branch, tpl.categoryEn, tpl.rdCostB),
    headlineAr: isSolo
      ? `تصنيع محلي خالص: ${player.nameAr} تطوّر "${cleanName}" بدون شركاء`
      : `اتفاقية تصنيع مشترك: ${player.nameAr} و${partner.nameAr} تطوّران "${cleanName}"`,
    headlineEn: isSolo
      ? `Solo Domestic Program: ${player.nameEn} Develops "${cleanName}"`
      : `Co-Production Deal: ${player.nameEn} & ${partner.nameEn} Develop "${cleanName}"`,
    summaryAr: isSolo
      ? `مشروع تصنيع محلي سيادي 100% بقيمة $${tpl.rdCostB.toFixed(2)}B لإنتاج (${tpl.categoryAr}) خلال ${tpl.devMonths} أشهر (جاهز ${readyDate}) بسعر تصدير $${safePriceM}M وأرباح كاملة لخزينة الدولة.`
      : `مشروع تطوير وتصنيع مشترك بقيمة $${tpl.rdCostB.toFixed(2)}B لإنتاج (${tpl.categoryAr}) خلال ${tpl.devMonths} أشهر (جاهز ${readyDate}) تمهيداً لطرحها بسعر $${safePriceM}M في السوق العالمية.`,
    summaryEn: isSolo
      ? `100% sovereign domestic R&D ($${tpl.rdCostB.toFixed(2)}B) for "${cleanName}" ready ${readyDate} with full export profits kept nationally.`
      : `$${tpl.rdCostB.toFixed(2)}B co-development program for "${cleanName}" ready ${readyDate} before global export at $${safePriceM}M/unit.`,
    items: [{ equipmentId: id, name: cleanName, branch: tpl.branch, quantity: 1, totalCostM: tpl.rdCostB * 1000 }],
    leadMonths: tpl.devMonths,
    deliveryDateLabel: readyDate,
    status: 'active',
    featured: true,
  });

  recalcCountryBudget(player, next);
  next.updatedAt = new Date().toISOString();
  return {
    state: next,
    ok: true,
    msgAr: isSolo
      ? `انطلق التصنيع المحلي الفردي "${cleanName}" بدون شركاء (التكلفة $${playerRdB.toFixed(2)}B · أرباح 100% · جاهز ${readyDate}).`
      : `تم توقيع اتفاقية تصنيع "${cleanName}" مع ${partner.nameAr} (حصتك $${playerRdB.toFixed(2)}B · جاهز ${readyDate}).`,
    msgEn: isSolo
      ? `Launched 100% domestic solo program "${cleanName}" ($${playerRdB.toFixed(2)}B · ready ${readyDate}).`
      : `Launched co-production of "${cleanName}" with ${partner.nameEn} ($${playerRdB.toFixed(2)}B share · ready ${readyDate}).`,
  };
}

export function updateJointWeaponPrice(
  state: GameState,
  programId: string,
  newPriceM: number,
  listedOnMarket: boolean
): SimActionResult {
  const next: GameState = structuredClone(state);
  const prog = (next.jointWeaponPrograms ?? []).find((p) => p.id === programId);
  if (!prog) return { state, ok: false, msgAr: 'المشروع غير موجود.', msgEn: 'Program not found.' };
  const clampedPrice = Number(Math.max(prog.unitProdCostM * 0.9, Math.min(prog.unitProdCostM * 5, Number(newPriceM) || prog.exportPriceM)).toFixed(1));
  prog.exportPriceM = clampedPrice;
  if (prog.status === 'listed' || prog.status === 'suspended') {
    prog.listedOnMarket = listedOnMarket;
    prog.status = listedOnMarket ? 'listed' : 'suspended';
  }
  next.updatedAt = new Date().toISOString();
  return {
    state: next,
    ok: true,
    msgAr: `تم تحديث سعر "${prog.name}" إلى $${clampedPrice}M للوحدة (${prog.listedOnMarket ? 'معروض في السوق' : 'موقوف مؤقتاً'}).`,
    msgEn: `Updated "${prog.name}" price to $${clampedPrice}M/unit (${prog.listedOnMarket ? 'Listed' : 'Paused'}).`,
  };
}

export function produceJointWeaponForSelf(
  state: GameState,
  programId: string,
  quantity: number
): SimActionResult {
  const next: GameState = structuredClone(state);
  const prog = (next.jointWeaponPrograms ?? []).find((p) => p.id === programId);
  if (!prog || prog.status === 'developing') {
    return { state, ok: false, msgAr: 'لا يمكن الإنتاج قبل اكتمال مرحلة التطوير.', msgEn: 'Weapon is still in development.' };
  }
  const player = next.countries[next.playerCountryId];
  const qty = Math.max(1, Math.min(100, Math.round(quantity || 1)));
  const totalM = Number((prog.unitProdCostM * qty).toFixed(1));
  const totalB = totalM / 1000;
  if (player.economy.treasuryB < totalB) {
    return {
      state,
      ok: false,
      msgAr: `السيولة غير كافية لإنتاج ${qty} × "${prog.name}" بسعر التكلفة ($${totalB.toFixed(2)}B).`,
      msgEn: `Insufficient treasury to produce ${qty} × "${prog.name}" at cost ($${totalB.toFixed(2)}B).`,
    };
  }
  const lead = Math.max(2, prog.branch === 'naval' ? 6 : prog.branch === 'air' ? 4 : 3);
  player.economy.treasuryB = Number((player.economy.treasuryB - totalB).toFixed(2));
  player.military.procurementQueue.push({
    id: `self_jwp_${next.turn}_${Date.now()}`,
    equipmentId: prog.id,
    name: prog.name,
    quantity: qty,
    monthsRemaining: lead,
    leadMonthsTotal: lead,
    costM: totalM,
    unitCostM: prog.unitProdCostM,
    supplier: 'Joint Domestic Production',
  });
  recalcCountryBudget(player, next);
  next.updatedAt = new Date().toISOString();
  return {
    state: next,
    ok: true,
    msgAr: `بدأ تصنيع ${qty} × "${prog.name}" لجيشك بسعر التكلفة ($${totalB.toFixed(2)}B · تسليم خلال ${lead} أشهر).`,
    msgEn: `Started domestic batch of ${qty} × "${prog.name}" at cost ($${totalB.toFixed(2)}B · ${lead}m lead).`,
  };
}

export function respondToWeaponExportOrder(
  state: GameState,
  programId: string,
  orderId: string,
  approve: boolean
): SimActionResult {
  const next: GameState = structuredClone(state);
  const prog = (next.jointWeaponPrograms ?? []).find((p) => p.id === programId);
  if (!prog) return { state, ok: false, msgAr: 'المشروع غير موجود.', msgEn: 'Program not found.' };
  const order = prog.orders.find((o) => o.id === orderId);
  if (!order || order.status !== 'pending') {
    return { state, ok: false, msgAr: 'الطلب لم يعد متاحاً.', msgEn: 'Order is no longer pending.' };
  }
  const buyer = next.countries[order.buyerId];
  const player = next.countries[next.playerCountryId];
  const partner = next.countries[prog.partnerCountryId];
  if (!buyer || !player) return { state, ok: false, msgAr: 'الدولة المشترية غير موجودة.', msgEn: 'Buyer not found.' };

  if (!approve) {
    order.status = 'rejected';
    next.relations[player.id][buyer.id] = clamp((next.relations[player.id][buyer.id] ?? 0) - 2, -100, 100);
    next.relations[buyer.id][player.id] = next.relations[player.id][buyer.id];
    next.updatedAt = new Date().toISOString();
    return {
      state: next,
      ok: true,
      msgAr: `تم رفض طلب ${buyer.nameAr} لشراء ${order.quantity} × "${prog.name}".`,
      msgEn: `Rejected ${buyer.nameEn}'s order for ${order.quantity} × "${prog.name}".`,
    };
  }

  if (buyer.unSanctions?.active && buyer.unSanctions.level >= 2) {
    return {
      state,
      ok: false,
      msgAr: `لا يمكن التصدير إلى ${buyer.nameAr} بسبب حظر التسليح الأممي النشط.`,
      msgEn: `Cannot export to ${buyer.nameEn} due to active UN arms embargo.`,
    };
  }

  const totalB = order.totalValueM / 1000;
  if (buyer.economy.treasuryB < totalB) {
    order.status = 'rejected';
    next.updatedAt = new Date().toISOString();
    return {
      state: next,
      ok: false,
      msgAr: `اعتذرت ${buyer.nameAr} لعدم كفاية سيولتها الحالية لإتمام السداد ($${totalB.toFixed(2)}B).`,
      msgEn: `${buyer.nameEn} lacks current liquidity to complete payment ($${totalB.toFixed(2)}B).`,
    };
  }

  // Execute export sale & profit split!
  buyer.economy.treasuryB = Number((buyer.economy.treasuryB - totalB).toFixed(2));
  const playerPayoutB = order.playerShareM / 1000;
  const partnerPayoutB = order.partnerShareM / 1000;
  player.economy.treasuryB = Number((player.economy.treasuryB + playerPayoutB).toFixed(2));
  if (partner) partner.economy.treasuryB = Number((partner.economy.treasuryB + partnerPayoutB).toFixed(2));

  // Track pure net profit (export price minus unit manufacturing cost)
  const netMarginM = Math.max(0, (order.unitPriceM - prog.unitProdCostM) * order.quantity);
  prog.unitsSold += order.quantity;
  prog.totalExportRevenueM = Number((prog.totalExportRevenueM + order.totalValueM).toFixed(1));
  prog.playerNetProfitM = Number((prog.playerNetProfitM + netMarginM * (prog.costSharePct / 100)).toFixed(1));
  order.status = 'approved';

  const lead = Math.max(3, prog.branch === 'naval' ? 8 : prog.branch === 'air' ? 5 : 4);
  const deliveryDateLabel = computeDeliveryDateLabel(next.year, next.month, lead, next.language);
  buyer.military.procurementQueue.push({
    id: `exp_del_${next.turn}_${order.id}`,
    equipmentId: prog.id,
    name: prog.name,
    quantity: order.quantity,
    monthsRemaining: lead,
    leadMonthsTotal: lead,
    costM: order.totalValueM,
    unitCostM: order.unitPriceM,
    supplier: prog.isSoloDomestic ? `${player.nameEn} (Domestic)` : `${player.nameEn} / ${partner?.nameEn ?? ''}`,
    deliveryDateLabel,
  });

  const relBoost = order.totalValueM >= 1500 ? 6 : order.totalValueM >= 500 ? 4 : 3;
  next.relations[player.id][buyer.id] = clamp((next.relations[player.id][buyer.id] ?? 0) + relBoost, -100, 100);
  next.relations[buyer.id][player.id] = next.relations[player.id][buyer.id];
  if (partner && partner.id !== player.id) {
    next.relations[player.id][partner.id] = clamp((next.relations[player.id][partner.id] ?? 0) + 2, -100, 100);
    next.relations[partner.id][player.id] = next.relations[player.id][partner.id];
  }

  const dateLabel = formatGameDate(next.year, next.month, next.language);
  pushArmsDealRecord(next, {
    id: `ad_exp_${next.turn}_${order.id}`,
    turn: next.turn,
    dateLabel,
    buyerId: buyer.id,
    sellerId: player.id,
    sellerNameAr: prog.isSoloDomestic ? `${player.nameAr} (تصنيع وطني)` : `${player.nameAr} / ${partner?.nameAr ?? ''}`,
    sellerNameEn: prog.isSoloDomestic ? `${player.nameEn} (Domestic)` : `${player.nameEn} / ${partner?.nameEn ?? ''}`,
    valueB: Number(totalB.toFixed(2)),
    paymentMode: 'lump_sum',
    source: 'ai',
    category: classifyDealCategory(prog.branch, prog.categoryEn, totalB),
    headlineAr: `صفقة تصدير: ${buyer.nameAr} تشتري ${order.quantity} × "${prog.name}" بقيمة $${totalB >= 1 ? totalB.toFixed(2) + 'B' : Math.round(order.totalValueM) + 'M'}`,
    headlineEn: `Export Sale: ${buyer.nameEn} Buys ${order.quantity} × "${prog.name}" ($${totalB >= 1 ? totalB.toFixed(2) + 'B' : Math.round(order.totalValueM) + 'M'})`,
    summaryAr: `أتمت ${player.nameAr} تصدير المنظومة إلى ${buyer.nameAr} (التسليم: ${deliveryDateLabel}) بحصة $${playerPayoutB.toFixed(2)}B لخزينة ${player.nameAr}.`,
    summaryEn: `${player.nameEn} exported "${prog.name}" to ${buyer.nameEn} (delivery ${deliveryDateLabel}, revenue share: $${playerPayoutB.toFixed(2)}B).`,
    items: [{ equipmentId: prog.id, name: prog.name, branch: prog.branch, quantity: order.quantity, totalCostM: order.totalValueM }],
    leadMonths: lead,
    deliveryDateLabel,
    status: 'active',
    featured: totalB >= 1.5,
  });

  recalcCountryBudget(player, next);
  recalcCountryBudget(buyer, next);
  next.updatedAt = new Date().toISOString();
  return {
    state: next,
    ok: true,
    msgAr: `تمت الموافقة والبيع! دخلت خزينتك $${order.playerShareM >= 1000 ? (order.playerShareM / 1000).toFixed(2) + 'B' : Math.round(order.playerShareM) + 'M'} من صفقة "${prog.name}" إلى ${buyer.nameAr} (التسليم ${deliveryDateLabel}).`,
    msgEn: `Approved & sold! Received $${order.playerShareM >= 1000 ? (order.playerShareM / 1000).toFixed(2) + 'B' : Math.round(order.playerShareM) + 'M'} from ${buyer.nameEn} for "${prog.name}" (delivery ${deliveryDateLabel}).`,
  };
}

// ---------------------------------------------------------------------------
// Ammunition, Supplier Maintenance, Auto-Export Blacklist & Aid / Proxy Arms
// ---------------------------------------------------------------------------

export function orderAmmunition(
  state: GameState,
  amountB: number,
  supplierId?: string
): SimActionResult {
  const next: GameState = structuredClone(state);
  const player = next.countries[next.playerCountryId];
  const safeB = Number(clamp(Number(amountB) || 0.5, 0.1, 100).toFixed(2));
  if (player.unSanctions?.active && player.unSanctions.level >= 2) {
    return {
      state,
      ok: false,
      msgAr: `لا يمكن استيراد الذخائر حالياً بسبب حظر التسليح الأممي (المستوى ${player.unSanctions.level}).`,
      msgEn: `Cannot import ammunition due to active UN arms embargo (Level ${player.unSanctions.level}).`,
    };
  }
  if (player.economy.treasuryB < safeB) {
    return {
      state,
      ok: false,
      msgAr: `السيولة غير كافية لشراء ذخائر بقيمة $${safeB.toFixed(2)}B.`,
      msgEn: `Insufficient treasury to purchase $${safeB.toFixed(2)}B in ammunition.`,
    };
  }
  const supplier = supplierId && supplierId !== player.id ? next.countries[supplierId] : undefined;
  const cur = ensureAmmoInitialized(player);
  const roundsAdded = Math.round(safeB * 25000);
  player.economy.treasuryB = Number((player.economy.treasuryB - safeB).toFixed(2));
  if (supplier) {
    supplier.economy.treasuryB = Number((supplier.economy.treasuryB + safeB).toFixed(2));
    next.relations[player.id][supplier.id] = clamp((next.relations[player.id][supplier.id] ?? 0) + 1, -100, 100);
    next.relations[supplier.id][player.id] = next.relations[player.id][supplier.id];
  }
  const newStock = cur.stock + roundsAdded;
  player.military.ammoCapacity = Math.max(cur.capacity, newStock);
  player.military.ammoStock = newStock;
  player.military.readiness = Number(clamp(player.military.readiness + Math.min(4, safeB * 0.4), 0, 100).toFixed(1));
  recalcCountryBudget(player, next);
  next.updatedAt = new Date().toISOString();
  return {
    state: next,
    ok: true,
    msgAr: `تم تزويد الجيش بـ ${roundsAdded.toLocaleString()} وحدة ذخيرة بقيمة $${safeB.toFixed(2)}B${supplier ? ` من ${supplier.nameAr}` : ''}.`,
    msgEn: `Replenished ${roundsAdded.toLocaleString()} ammunition units for $${safeB.toFixed(2)}B${supplier ? ` from ${supplier.nameEn}` : ''}.`,
  };
}

export function serviceEquipmentViaSupplier(
  state: GameState,
  equipmentId: string
): SimActionResult {
  const next: GameState = structuredClone(state);
  const player = next.countries[next.playerCountryId];
  const unit = player.military.equipment.find((u) => u.id === equipmentId);
  if (!unit) {
    return { state, ok: false, msgAr: 'المنظومة غير موجودة في جرد الجيش.', msgEn: 'Weapon unit not found in inventory.' };
  }
  if (unit.maintenancePct >= 99.5) {
    return { state, ok: false, msgAr: `منظومة ${unit.name} في جاهزية كاملة بالفعل (100%).`, msgEn: `${unit.name} is already at 100% maintenance.` };
  }
  const isDomestic = unit.manufacturerCountry.includes('Domestic') || unit.manufacturerCountry.includes(player.nameEn);
  const supStatus = isDomestic
    ? { allowed: true, rel: 100, priceMult: 0.7, supplierId: null, reasonAr: 'صيانة وطنية محلية', reasonEn: 'Domestic depot maintenance' }
    : getArmsSupplierStatus(next, unit.manufacturerCountry);

  if (!supStatus.allowed) {
    return {
      state,
      ok: false,
      msgAr: `تعذر الحصول على قطع غيار ${unit.name} من المورد (${unit.manufacturerCountry}): ${supStatus.reasonAr}.`,
      msgEn: `Cannot obtain spare parts for ${unit.name} from ${unit.manufacturerCountry}: ${supStatus.reasonEn}.`,
    };
  }

  const missingPct = Math.max(0, 100 - unit.maintenancePct);
  const fleetValueM = Math.max(20, unit.quantity * unit.unitCostM);
  const rawCostM = Number((fleetValueM * (missingPct / 100) * 0.08 * supStatus.priceMult).toFixed(1));
  const creditsM = player.military.maintenanceCreditsM ?? 0;
  const creditUsedM = Number(Math.min(creditsM, rawCostM).toFixed(1));
  const cashNeededM = Number(Math.max(0, rawCostM - creditUsedM).toFixed(1));
  const cashNeededB = cashNeededM / 1000;

  if (player.economy.treasuryB < cashNeededB) {
    return {
      state,
      ok: false,
      msgAr: `السيولة غير كافية لصيانة ${unit.name} ($${cashNeededM.toFixed(1)}M بعد خصم الرصيد المسبق $${creditUsedM.toFixed(1)}M).`,
      msgEn: `Insufficient treasury to service ${unit.name} ($${cashNeededM.toFixed(1)}M after $${creditUsedM.toFixed(1)}M prepaid credit).`,
    };
  }

  player.military.maintenanceCreditsM = Number((creditsM - creditUsedM).toFixed(1));
  player.economy.treasuryB = Number((player.economy.treasuryB - cashNeededB).toFixed(2));
  if (supStatus.supplierId && next.countries[supStatus.supplierId] && cashNeededB > 0) {
    next.countries[supStatus.supplierId].economy.treasuryB = Number(
      (next.countries[supStatus.supplierId].economy.treasuryB + cashNeededB).toFixed(2)
    );
  }
  unit.maintenancePct = 100;
  player.military.readiness = Number(clamp(player.military.readiness + 0.8, 0, 100).toFixed(1));
  recalcCountryBudget(player, next);
  next.updatedAt = new Date().toISOString();
  return {
    state: next,
    ok: true,
    msgAr: `تمت صيانة ${unit.name} عبر المورد (${unit.manufacturerCountry}) إلى 100%${creditUsedM > 0 ? ` — خُصم $${creditUsedM.toFixed(1)}M من الرصيد المسبق` : ''}${cashNeededM > 0 ? ` + $${cashNeededM.toFixed(1)}M نقداً` : ''}.`,
    msgEn: `Serviced ${unit.name} via ${unit.manufacturerCountry} to 100%${creditUsedM > 0 ? ` ($${creditUsedM.toFixed(1)}M prepaid credit)` : ''}${cashNeededM > 0 ? ` + $${cashNeededM.toFixed(1)}M cash` : ''}.`,
  };
}

export function sendFinancialAid(
  state: GameState,
  recipientId: string,
  amountB: number
): SimActionResult {
  const next: GameState = structuredClone(state);
  const player = next.countries[next.playerCountryId];
  const recipient = next.countries[recipientId];
  const safeB = Number(clamp(Number(amountB) || 1, 0.1, 200).toFixed(2));
  if (!recipient || recipient.id === player.id) {
    return { state, ok: false, msgAr: 'يرجى اختيار دولة مستفيدة صالحة.', msgEn: 'Please choose a valid recipient nation.' };
  }
  if (player.economy.treasuryB < safeB) {
    return {
      state,
      ok: false,
      msgAr: `السيولة غير كافية لإرسال مساعدات بقيمة $${safeB.toFixed(2)}B.`,
      msgEn: `Insufficient treasury to send $${safeB.toFixed(2)}B financial aid.`,
    };
  }
  player.economy.treasuryB = Number((player.economy.treasuryB - safeB).toFixed(2));
  recipient.economy.treasuryB = Number((recipient.economy.treasuryB + safeB).toFixed(2));
  const inflGain = recordFinancialInfluence(next, player.id, recipient.id, safeB);
  const relGain = Math.min(20, Math.max(3, Math.round(safeB * 1.4 + 2)));
  next.relations[player.id][recipient.id] = clamp((next.relations[player.id][recipient.id] ?? 0) + relGain, -100, 100);
  next.relations[recipient.id][player.id] = next.relations[player.id][recipient.id];
  const dateLabel = formatGameDate(next.year, next.month, next.language);
  next.diplomaticMemory.unshift({
    id: `mem_aid_${Date.now()}`,
    countryId: recipient.id,
    turn: next.turn,
    dateLabel,
    fact: next.language === 'ar'
      ? `قدّمت ${player.nameAr} مساعدات مالية مباشرة بقيمة $${safeB.toFixed(2)}B لـ ${recipient.nameAr} (نفوذ +${inflGain}%).`
      : `${player.nameEn} sent $${safeB.toFixed(2)}B direct financial aid to ${recipient.nameEn} (Influence +${inflGain}%).`,
    impact: relGain,
    type: 'aid',
  });
  recalcCountryBudget(player, next);
  recalcCountryBudget(recipient, next);
  next.updatedAt = new Date().toISOString();
  return {
    state: next,
    ok: true,
    msgAr: `تم تحويل مساعدات مالية بقيمة $${safeB.toFixed(2)}B إلى ${recipient.nameAr} (العلاقات +${relGain} · نفوذ +${inflGain}%).`,
    msgEn: `Transferred $${safeB.toFixed(2)}B financial aid to ${recipient.nameEn} (Relations +${relGain} · Influence +${inflGain}%).`,
  };
}

export function donateWeaponsToCountry(
  state: GameState,
  recipientId: string,
  equipmentId: string,
  quantity: number
): SimActionResult {
  const next: GameState = structuredClone(state);
  const player = next.countries[next.playerCountryId];
  const recipient = next.countries[recipientId];
  if (!recipient || recipient.id === player.id) {
    return { state, ok: false, msgAr: 'يرجى اختيار دولة مستفيدة صالحة.', msgEn: 'Please choose a valid recipient nation.' };
  }
  const unit = player.military.equipment.find((u) => u.id === equipmentId);
  const qty = Math.max(1, Math.round(quantity || 1));
  if (!unit || unit.quantity < qty) {
    return { state, ok: false, msgAr: 'الكمية المطلوبة غير متوفرة في مخزون الجيش.', msgEn: 'Insufficient weapon quantity in your inventory.' };
  }
  if (recipient.unSanctions?.active && recipient.unSanctions.level >= 2) {
    return {
      state,
      ok: false,
      msgAr: `لا يمكن إرسال أسلحة إلى ${recipient.nameAr} بسبب حظر التسليح الأممي.`,
      msgEn: `Cannot donate arms to ${recipient.nameEn} due to UN arms embargo.`,
    };
  }
  unit.quantity -= qty;
  if (unit.quantity <= 0) {
    player.military.equipment = player.military.equipment.filter((u) => u.id !== unit.id);
  }
  const existing = recipient.military.equipment.find((u) => u.name === unit.name);
  if (existing) {
    existing.quantity += qty;
  } else {
    recipient.military.equipment.push({
      ...unit,
      id: `${recipient.id}_don_${Date.now()}`,
      quantity: qty,
    });
  }
  const valueB = Number(((qty * unit.unitCostM) / 1000).toFixed(2));
  const relGain = Math.min(22, Math.max(4, Math.round(valueB * 2.2 + 4)));
  next.relations[player.id][recipient.id] = clamp((next.relations[player.id][recipient.id] ?? 0) + relGain, -100, 100);
  next.relations[recipient.id][player.id] = next.relations[player.id][recipient.id];
  const dateLabel = formatGameDate(next.year, next.month, next.language);
  pushArmsDealRecord(next, {
    id: `ad_don_${next.turn}_${Date.now()}`,
    turn: next.turn,
    dateLabel,
    buyerId: recipient.id,
    sellerId: player.id,
    sellerNameAr: `${player.nameAr} (منحة عسكرية)`,
    sellerNameEn: `${player.nameEn} (Military Aid)`,
    valueB,
    paymentMode: 'lump_sum',
    source: 'procurement',
    category: classifyDealCategory(unit.branch, unit.category, valueB),
    headlineAr: `دعم لوجستي: ${player.nameAr} تسلّم ${qty} × ${unit.name} كمنحة لـ ${recipient.nameAr}`,
    headlineEn: `Military Aid: ${player.nameEn} Donates ${qty} × ${unit.name} to ${recipient.nameEn}`,
    summaryAr: `شحنة أسلحة فورية بقيمة تقديرية $${valueB.toFixed(2)}B كدعم دفاعي ولوجستي.`,
    summaryEn: `Direct military equipment transfer valued at ~$${valueB.toFixed(2)}B.`,
    items: [{ equipmentId: unit.id, name: unit.name, branch: unit.branch, quantity: qty, totalCostM: qty * unit.unitCostM }],
    leadMonths: 0,
    deliveryDateLabel: dateLabel,
    status: 'delivered',
    funderId: player.id,
    featured: valueB >= 1.5,
  });
  recalcCountryBudget(player, next);
  next.updatedAt = new Date().toISOString();
  return {
    state: next,
    ok: true,
    msgAr: `تم إرسال ${qty} × ${unit.name} كدعم عسكري مباشر إلى ${recipient.nameAr} (العلاقات +${relGain}).`,
    msgEn: `Transferred ${qty} × ${unit.name} as military aid to ${recipient.nameEn} (Relations +${relGain}).`,
  };
}

export function fundTriangularArmsDeal(
  state: GameState,
  input: {
    supplierId: string;
    recipientId: string;
    equipmentId: string;
    quantity: number;
    monthlyAidB?: number;
    durationMonths?: number;
  }
): SimActionResult {
  const next: GameState = structuredClone(state);
  const player = next.countries[next.playerCountryId];
  const supplier = next.countries[input.supplierId];
  const recipient = next.countries[input.recipientId];
  const cat = EQUIPMENT_CATALOG.find((c) => c.id === input.equipmentId);
  if (!supplier || !recipient || !cat || recipient.id === player.id || supplier.id === recipient.id) {
    return { state, ok: false, msgAr: 'يرجى تحديد المورّد والدولة المستفيدة ونوع السلاح بشكل صحيح.', msgEn: 'Please select valid supplier, recipient, and weapon system.' };
  }
  if (recipient.unSanctions?.active && recipient.unSanctions.level >= 2) {
    return {
      state,
      ok: false,
      msgAr: `لا يمكن تمويل تسليح ${recipient.nameAr} بسبب حظر التسليح الأممي النشط.`,
      msgEn: `Cannot fund arms for ${recipient.nameEn} due to UN arms embargo.`,
    };
  }
  const qty = Math.max(1, Math.min(200, Math.round(input.quantity || 1)));
  const relSup = next.relations[player.id]?.[supplier.id] ?? 0;
  const priceMult = relSup >= 50 ? 0.94 : 1.02;
  const baseM = cat.unitCostM * qty * priceMult;
  const sparesM = baseM * 0.1;
  const trainM = baseM * 0.05;
  const totalM = Number((baseM + sparesM + trainM).toFixed(1));
  const purchaseCostB = Number((totalM / 1000).toFixed(2));
  if (player.economy.treasuryB < purchaseCostB) {
    return {
      state,
      ok: false,
      msgAr: `السيولة غير كافية لتمويل الصفقة الثلاثية ($${purchaseCostB.toFixed(2)}B).`,
      msgEn: `Insufficient treasury to fund triangular deal ($${purchaseCostB.toFixed(2)}B).`,
    };
  }
  const monthlyAidB = Number(clamp(Number(input.monthlyAidB || 0), 0, 50).toFixed(2));
  const monthlyMaintenanceB = Number(((cat.monthlyOpCostM * qty) / 1000).toFixed(3));
  const durationMonths = Math.max(6, Math.min(60, Math.round(input.durationMonths || 24)));
  const lead = Math.max(2, cat.leadMonths ?? (cat.branch === 'naval' ? 8 : cat.branch === 'air' ? 5 : 4));
  const deliveryDateLabel = computeDeliveryDateLabel(next.year, next.month, lead, next.language);

  player.economy.treasuryB = Number((player.economy.treasuryB - purchaseCostB).toFixed(2));
  supplier.economy.treasuryB = Number((supplier.economy.treasuryB + purchaseCostB).toFixed(2));

  // Deliver directly into recipient's procurement queue (funded by player)
  recipient.military.procurementQueue.push({
    id: `proxy_ord_${next.turn}_${Date.now()}`,
    equipmentId: cat.id,
    name: cat.name,
    quantity: qty,
    monthsRemaining: lead,
    leadMonthsTotal: lead,
    costM: totalM,
    unitCostM: cat.unitCostM,
    sparesCostM: Number(sparesM.toFixed(1)),
    trainingCostM: Number(trainM.toFixed(1)),
    supplier: supplier.nameEn,
    deliveryDateLabel,
    recipientCountryId: recipient.id,
  });

  const deal: SponsoredArmsDeal = {
    id: `spon_${next.turn}_${Date.now()}`,
    funderId: player.id,
    supplierId: supplier.id,
    supplierNameAr: supplier.nameAr,
    supplierNameEn: supplier.nameEn,
    recipientId: recipient.id,
    weaponName: cat.name,
    quantity: qty,
    purchaseCostB,
    monthlyMaintenanceB,
    monthlyAidB,
    startTurn: next.turn,
    durationMonths,
    elapsedMonths: 0,
    active: true,
  };
  player.military.sponsoredDeals = [deal, ...(player.military.sponsoredDeals ?? [])].slice(0, 20);

  next.relations[player.id][recipient.id] = clamp((next.relations[player.id][recipient.id] ?? 0) + 12, -100, 100);
  next.relations[recipient.id][player.id] = next.relations[player.id][recipient.id];
  next.relations[player.id][supplier.id] = clamp((next.relations[player.id][supplier.id] ?? 0) + 4, -100, 100);
  next.relations[supplier.id][player.id] = next.relations[player.id][supplier.id];
  const inflGain = recordFinancialInfluence(next, player.id, recipient.id, purchaseCostB + monthlyAidB * 6);
  if (purchaseCostB >= 3) {
    recordFinancialInfluence(next, player.id, supplier.id, purchaseCostB * 0.35);
  }

  const dateLabel = formatGameDate(next.year, next.month, next.language);
  pushArmsDealRecord(next, {
    id: `ad_proxy_${next.turn}_${Date.now()}`,
    turn: next.turn,
    dateLabel,
    buyerId: recipient.id,
    sellerId: supplier.id,
    sellerNameAr: supplier.nameAr,
    sellerNameEn: supplier.nameEn,
    valueB: purchaseCostB,
    paymentMode: 'lump_sum',
    source: 'procurement',
    category: classifyDealCategory(cat.branch, cat.category, purchaseCostB),
    headlineAr: `صفقة ثلاثية مموّلة: ${player.nameAr} تشتري من ${supplier.nameAr} لصالح ${recipient.nameAr}`,
    headlineEn: `Triangular Deal: ${player.nameEn} Funds ${supplier.nameEn} Arms Delivered to ${recipient.nameEn}`,
    summaryAr: `تكفلت ${player.nameAr} بتكلفة ${qty} × ${cat.name} ($${purchaseCostB.toFixed(2)}B) وصيانة $${monthlyMaintenanceB.toFixed(3)}B/شهر${monthlyAidB > 0 ? ` ودعم مالي $${monthlyAidB}B/شهر` : ''} لمدة ${durationMonths} شهراً (التسليم ${deliveryDateLabel}).`,
    summaryEn: `${player.nameEn} funded ${qty} × ${cat.name} ($${purchaseCostB.toFixed(2)}B) with ongoing maintenance & aid for ${durationMonths}m (delivery ${deliveryDateLabel}).`,
    items: [{ equipmentId: cat.id, name: cat.name, branch: cat.branch, quantity: qty, totalCostM: totalM }],
    leadMonths: lead,
    deliveryDateLabel,
    status: 'active',
    funderId: player.id,
    featured: true,
  });

  recalcCountryBudget(player, next);
  recalcCountryBudget(supplier, next);
  next.updatedAt = new Date().toISOString();
  return {
    state: next,
    ok: true,
    msgAr: `تم تمويل الصفقة الثلاثية! اشتريت ${qty} × ${cat.name} من ${supplier.nameAr} لتُسلّم إلى ${recipient.nameAr} (${deliveryDateLabel}) مع تكفّل الصيانة والدعم لمدة ${durationMonths} شهراً (نفوذ +${inflGain}%).`,
    msgEn: `Triangular deal activated! Bought ${qty} × ${cat.name} from ${supplier.nameEn} delivered to ${recipient.nameEn} (${deliveryDateLabel}) with funded maintenance & aid for ${durationMonths}m (Influence +${inflGain}%).`,
  };
}

export function toggleWeaponAutoSell(
  state: GameState,
  programId: string,
  enabled: boolean
): SimActionResult {
  const next: GameState = structuredClone(state);
  const prog = (next.jointWeaponPrograms ?? []).find((p) => p.id === programId);
  if (!prog) return { state, ok: false, msgAr: 'السلاح غير موجود.', msgEn: 'Program not found.' };
  prog.autoSellEnabled = enabled;
  next.updatedAt = new Date().toISOString();
  return {
    state: next,
    ok: true,
    msgAr: `تم ${enabled ? 'تفعيل' : 'إيقاف'} البيع التلقائي لسلاح "${prog.name}" للدول غير المحظورة.`,
    msgEn: `${enabled ? 'Enabled' : 'Disabled'} auto-export selling for "${prog.name}".`,
  };
}

export function toggleGlobalAutoExport(
  state: GameState,
  enabled: boolean
): SimActionResult {
  const next: GameState = structuredClone(state);
  const player = next.countries[next.playerCountryId];
  player.military.autoExportEnabled = enabled;
  next.updatedAt = new Date().toISOString();
  return {
    state: next,
    ok: true,
    msgAr: `تم ${enabled ? 'تفعيل' : 'إيقاف'} البيع التلقائي لجميع أسلحتك المصنّعة محلياً والمشتركة.`,
    msgEn: `${enabled ? 'Enabled' : 'Disabled'} global auto-export selling for player-made weapons.`,
  };
}

export function toggleExportBlacklist(
  state: GameState,
  countryId: string,
  programId?: string
): SimActionResult {
  const next: GameState = structuredClone(state);
  const player = next.countries[next.playerCountryId];
  const target = next.countries[countryId];
  if (!target || target.id === player.id) {
    return { state, ok: false, msgAr: 'دولة غير صالحة.', msgEn: 'Invalid country.' };
  }
  if (programId) {
    const prog = (next.jointWeaponPrograms ?? []).find((p) => p.id === programId);
    if (!prog) return { state, ok: false, msgAr: 'السلاح غير موجود.', msgEn: 'Program not found.' };
    const list = new Set(prog.exportBlacklist ?? []);
    const bannedNow = !list.has(countryId);
    if (bannedNow) list.add(countryId);
    else list.delete(countryId);
    prog.exportBlacklist = Array.from(list);
    next.updatedAt = new Date().toISOString();
    return {
      state: next,
      ok: true,
      msgAr: bannedNow
        ? `تم فرض حظر تصدير "${prog.name}" إلى ${target.nameAr}.`
        : `تم رفع حظر تصدير "${prog.name}" عن ${target.nameAr}.`,
      msgEn: bannedNow
        ? `Banned ${target.nameEn} from buying "${prog.name}".`
        : `Lifted export ban on ${target.nameEn} for "${prog.name}".`,
    };
  }
  const list = new Set(player.military.exportBlacklist ?? []);
  const bannedNow = !list.has(countryId);
  if (bannedNow) list.add(countryId);
  else list.delete(countryId);
  player.military.exportBlacklist = Array.from(list);
  next.updatedAt = new Date().toISOString();
  return {
    state: next,
    ok: true,
    msgAr: bannedNow
      ? `تم إضافة ${target.nameAr} إلى قائمة حظر تصدير الأسلحة الوطنية.`
      : `تم رفع الحظر عن ${target.nameAr} من قائمة تصدير الأسلحة.`,
    msgEn: bannedNow
      ? `Added ${target.nameEn} to national arms export blacklist.`
      : `Removed ${target.nameEn} from national arms export blacklist.`,
  };
}



