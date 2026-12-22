import React, { useMemo, useState } from 'react';
import {
  Shield,
  Plane,
  Anchor,
  Crosshair,
  Building2,
  Handshake,
  Compass,
  Users,
  MapPin,
  Factory,
  Check,
  X,
  Wrench,
  Ban,
  Send,
  Coins,
} from 'lucide-react';
import { EQUIPMENT_CATALOG, getWeaponImageUrl } from '../data/equipmentCatalog';
import { SEA_ZONES } from '../data/strategicData';
import { formatGameDate, formatMoneyB, TREATY_META } from '../data/translations';
import {
  appealUnSanctions,
  applyVictoryControl,
  buildMilitaryBase,
  calculateBranchPower,
  calculateMilitaryPower,
  classifyDealCategory,
  computeDeliveryDateLabel,
  createJointWeaponProgram,
  createPeaceTreatyForConflict,
  deployNavalFleet,
  deployWeaponInsideCountry,
  donateWeaponsToCountry,
  fundTriangularArmsDeal,
  getArmsSupplierStatus,
  getCountryAmmo,
  getDeployedEquipmentQty,
  getDeployedNavalShips,
  getEffectiveBases,
  getExportDemandRating,
  getTotalNavalShips,
  orderAmmunition,
  produceJointWeaponForSelf,
  proposeMilitaryPact,
  pushArmsDealRecord,
  recalcCountryBudget,
  recallNavalFleet,
  removeWeaponDeployment,
  respondToWeaponExportOrder,
  runJointExercise,
  sendFinancialAid,
  serviceEquipmentViaSupplier,
  toggleExportBlacklist,
  toggleGlobalAutoExport,
  toggleWeaponAutoSell,
  transferTroopsBetweenBases,
  updateJointWeaponPrice,
  WEAPON_DESIGN_TEMPLATES,
} from '../engine/simulation';
import type { GameState, SeaZoneId, WeaponDeployment, WeaponDesignType } from '../types/game';
import { playSound } from '../services/soundEngine';
import { BarMeter } from './MiniChart';

interface MilitaryViewProps {
  state: GameState;
  onUpdateState: (updater: (prev: GameState) => GameState) => void;
}

type MilTab =
  | 'land'
  | 'air'
  | 'naval'
  | 'procure'
  | 'coproduce'
  | 'aid'
  | 'deploy'
  | 'bases'
  | 'exercises'
  | 'pacts'
  | 'fleets'
  | 'conflicts';

export const MilitaryView: React.FC<MilitaryViewProps> = ({ state, onUpdateState }) => {
  const lang = state.language;
  const c = state.countries[state.playerCountryId];
  const m = c.military;
  const [tab, setTab] = useState<MilTab>('land');
  const [qtyMap, setQtyMap] = useState<Record<string, number>>({});
  const [supplierFilter, setSupplierFilter] = useState<string>('ALL');
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const foreignCountries = useMemo(
    () => Object.values(state.countries).filter((x) => x.id !== c.id).sort((a, b) => (lang === 'ar' ? a.nameAr.localeCompare(b.nameAr) : a.nameEn.localeCompare(b.nameEn))),
    [state.countries, c.id, lang]
  );

  // Bases form state
  const bases = getEffectiveBases(c);
  const [baseName, setBaseName] = useState('');
  const [baseHost, setBaseHost] = useState(c.id);
  const [baseType, setBaseType] = useState<'land' | 'air' | 'naval' | 'joint'>('joint');
  const [baseTier, setBaseTier] = useState<1 | 2 | 3>(2);
  const [baseTroops, setBaseTroops] = useState(10);
  const [fromBase, setFromBase] = useState(bases[0]?.id ?? '');
  const [toBase, setToBase] = useState(bases[1]?.id ?? bases[0]?.id ?? '');
  const [transferTroops, setTransferTroops] = useState(5);

  // Exercises form state
  const [exPartner, setExPartner] = useState(foreignCountries[0]?.id ?? '');
  const [exBranch, setExBranch] = useState<'land' | 'air' | 'naval' | 'combined'>('combined');

  // Pacts form state
  const [pactPartner, setPactPartner] = useState(foreignCountries[0]?.id ?? '');
  const [pactType, setPactType] = useState<'defense_coop' | 'mutual_defense' | 'non_aggression'>('defense_coop');
  const [pactOfferB, setPactOfferB] = useState(0);

  // Naval fleets form state
  const totalShips = getTotalNavalShips(c);
  const deployedShips = getDeployedNavalShips(c);
  const availableShips = Math.max(0, totalShips - deployedShips);
  const [fleetName, setFleetName] = useState('');
  const [fleetZone, setFleetZone] = useState<SeaZoneId>('red_sea');
  const [fleetShips, setFleetShips] = useState(Math.max(1, Math.min(3, availableShips || 1)));
  const [fleetMission, setFleetMission] = useState<'patrol' | 'escort' | 'deterrence' | 'blockade'>('patrol');

  // Domestic weapon deployment form state
  const [depEqId, setDepEqId] = useState(m.equipment[0]?.id ?? '');
  const [depQty, setDepQty] = useState(1);
  const [depRegionIdx, setDepRegionIdx] = useState(0);
  const [depRole, setDepRole] = useState<WeaponDeployment['role']>('border_defense');
  const activeDepEq = m.equipment.find((u) => u.id === depEqId) ?? m.equipment[0];
  const activeDepAvail = activeDepEq ? Math.max(0, activeDepEq.quantity - getDeployedEquipmentQty(c, activeDepEq.id)) : 0;
  const domesticDivisions = c.divisions.length > 0
    ? c.divisions
    : [{ nameAr: c.capitalAr, nameEn: c.capitalEn, populationM: c.population.totalM, economicSharePct: 100, infrastructurePct: 75 }];
  const weaponDeployments = m.weaponDeployments ?? [];

  // Joint weapon co-production & export market form state
  const jointPrograms = state.jointWeaponPrograms ?? [];
  const pendingExportOrdersCount = jointPrograms.reduce(
    (sum, p) => sum + p.orders.filter((o) => o.status === 'pending').length,
    0
  );
  const [jwName, setJwName] = useState('');
  const [jwPartner, setJwPartner] = useState(
    foreignCountries.find((x) => (state.relations[c.id]?.[x.id] ?? 0) >= 15)?.id ?? foreignCountries[0]?.id ?? ''
  );
  const [jwType, setJwType] = useState<WeaponDesignType>('fighter');
  const [jwSharePct, setJwSharePct] = useState(55);
  const [jwPriceM, setJwPriceM] = useState(86);
  const [jwSoloDomestic, setJwSoloDomestic] = useState(false);
  const [banPickId, setBanPickId] = useState(foreignCountries[0]?.id ?? '');
  const [priceDrafts, setPriceDrafts] = useState<Record<string, number>>({});
  const [selfQtyDrafts, setSelfQtyDrafts] = useState<Record<string, number>>({});
  const activeJwTpl = WEAPON_DESIGN_TEMPLATES.find((t) => t.type === jwType) ?? WEAPON_DESIGN_TEMPLATES[0];

  // Ammo purchase state
  const [ammoBuyB, setAmmoBuyB] = useState(1);

  // Aid, Weapon Donations & Triangular Proxy Arms state
  const [aidRecipient, setAidRecipient] = useState(foreignCountries[0]?.id ?? '');
  const [aidAmountB, setAidAmountB] = useState(5);
  const [donRecipient, setDonRecipient] = useState(foreignCountries[0]?.id ?? '');
  const [donEqId, setDonEqId] = useState(m.equipment[0]?.id ?? '');
  const [donQty, setDonQty] = useState(2);
  const [proxySupplier, setProxySupplier] = useState(
    foreignCountries.find((x) => x.id === 'CHN')?.id ?? foreignCountries[0]?.id ?? ''
  );
  const [proxyRecipient, setProxyRecipient] = useState(
    foreignCountries.find((x) => x.id === 'JOR')?.id ?? foreignCountries[1]?.id ?? foreignCountries[0]?.id ?? ''
  );
  const [proxyEqId, setProxyEqId] = useState('l_hq9');
  const [proxyQty, setProxyQty] = useState(2);
  const [proxyMonthlyAidB, setProxyMonthlyAidB] = useState(0.5);
  const [proxyDurationM, setProxyDurationM] = useState(24);
  const ammoInfo = getCountryAmmo(c);
  const exportBlacklist = m.exportBlacklist ?? [];

  const showResult = (ok: boolean, msgAr: string, msgEn: string) => {
    setNotice({ ok, text: lang === 'ar' ? msgAr : msgEn });
  };

  const totalPower = calculateMilitaryPower(c);
  const landPwr = calculateBranchPower(c, 'land');
  const airPwr = calculateBranchPower(c, 'air');
  const navalPwr = calculateBranchPower(c, 'naval');

  const suppliers = useMemo(() => {
    const uniq = Array.from(new Set(EQUIPMENT_CATALOG.map((e) => e.manufacturerCountry)));
    return ['ALL', ...uniq];
  }, []);

  const buyUnit = (catalogId: string) => {
    const cat = EQUIPMENT_CATALOG.find((e) => e.id === catalogId);
    if (!cat) return;
    const status = getArmsSupplierStatus(state, cat.manufacturerCountry);
    if (!status.allowed) {
      playSound('error');
      showResult(false, status.reasonAr, status.reasonEn);
      return;
    }
    const qty = Math.max(1, qtyMap[catalogId] ?? 1);
    const unitAdjustedM = cat.unitCostM * status.priceMult;
    const baseM = unitAdjustedM * qty;
    const sparesM = baseM * 0.1;
    const trainM = baseM * 0.05;
    const totalM = Number((baseM + sparesM + trainM).toFixed(1));
    const totalCostB = totalM / 1000;
    const lead = cat.leadMonths ?? (cat.branch === 'naval' ? 9 : cat.branch === 'air' ? 6 : 4);
    if (c.economy.treasuryB < totalCostB) {
      playSound('error');
      showResult(
        false,
        `السيولة غير كافية — يتطلب $${totalCostB.toFixed(2)}B (سلاح $${(baseM / 1000).toFixed(2)}B + قطع غيار $${(sparesM / 1000).toFixed(2)}B + تدريب $${(trainM / 1000).toFixed(2)}B).`,
        `Insufficient treasury — requires $${totalCostB.toFixed(2)}B (unit $${(baseM / 1000).toFixed(2)}B + spares $${(sparesM / 1000).toFixed(2)}B + training $${(trainM / 1000).toFixed(2)}B).`
      );
      return;
    }
    playSound('arms_order');
    onUpdateState((prev) => {
      const next = structuredClone(prev);
      const p = next.countries[next.playerCountryId];
      p.economy.treasuryB = Number((p.economy.treasuryB - totalCostB).toFixed(2));
      const deliveryDateLabel = computeDeliveryDateLabel(next.year, next.month, lead, next.language);
      p.military.procurementQueue.push({
        id: `ord_${Date.now()}`,
        equipmentId: cat.id,
        name: cat.name,
        quantity: qty,
        monthsRemaining: lead,
        leadMonthsTotal: lead,
        costM: totalM,
        unitCostM: Number(unitAdjustedM.toFixed(1)),
        sparesCostM: Number(sparesM.toFixed(1)),
        trainingCostM: Number(trainM.toFixed(1)),
        supplier: cat.manufacturerCountry,
        deliveryDateLabel,
      });
      if (status.supplierId && status.supplierId !== p.id) {
        const cur = next.relations[p.id]?.[status.supplierId] ?? 0;
        const boost = Math.min(4, Math.max(1, Math.round(totalCostB * 3)));
        next.relations[p.id][status.supplierId] = Math.min(100, cur + boost);
        next.relations[status.supplierId][p.id] = next.relations[p.id][status.supplierId];
      }
      const sellerCountry = status.supplierId ? next.countries[status.supplierId] : undefined;
      const sellerAr = sellerCountry ? sellerCountry.nameAr : cat.manufacturerCountry === 'Domestic' ? 'التصنيع المحلي' : cat.manufacturerCountry;
      const sellerEn = sellerCountry ? sellerCountry.nameEn : cat.manufacturerCountry;
      pushArmsDealRecord(next, {
        id: `ad_proc_${next.turn}_${Date.now()}`,
        turn: next.turn,
        dateLabel: formatGameDate(next.year, next.month, next.language),
        buyerId: p.id,
        sellerId: sellerCountry?.id,
        sellerNameAr: sellerAr,
        sellerNameEn: sellerEn,
        valueB: Number(totalCostB.toFixed(2)),
        paymentMode: 'lump_sum',
        source: 'procurement',
        category: classifyDealCategory(cat.branch, cat.category, totalCostB),
        headlineAr: `${p.nameAr} تتعاقد على ${qty} × ${cat.name} من ${sellerAr}`,
        headlineEn: `${p.nameEn} Contracts ${qty} × ${cat.name} from ${sellerEn}`,
        summaryAr: `عقد تسليح مباشر بقيمة $${totalCostB.toFixed(2)}B يشمل 10% قطع غيار و5% تدريب، مع تسليم مقرر في ${deliveryDateLabel} (${lead} أشهر).`,
        summaryEn: `Direct procurement contract worth $${totalCostB.toFixed(2)}B (incl. 10% spares & 5% training), delivery ${deliveryDateLabel} (${lead} months).`,
        items: [{ equipmentId: cat.id, name: cat.name, branch: cat.branch, quantity: qty, totalCostM: totalM }],
        leadMonths: lead,
        deliveryDateLabel,
        status: 'active',
        featured: totalCostB >= 2,
      });
      recalcCountryBudget(p, next);
      return next;
    });
    showResult(
      true,
      `تم توقيع عقد شراء ${qty} × ${cat.name} من ${cat.manufacturerCountry} بإجمالي $${totalCostB.toFixed(2)}B (تسليم خلال ${lead} أشهر، شامل قطع الغيار والتدريب).`,
      `Ordered ${qty} × ${cat.name} from ${cat.manufacturerCountry} for $${totalCostB.toFixed(2)}B (${lead} mo lead, incl. spares & training).`
    );
  };

  const toggleMobilize = () => {
    playSound(!m.mobilized ? 'war_alert' : 'toggle');
    onUpdateState((prev) => {
      const next = structuredClone(prev);
      next.countries[next.playerCountryId].military.mobilized = !next.countries[next.playerCountryId].military.mobilized;
      return next;
    });
  };

  const setTraining = (val: number) => {
    onUpdateState((prev) => {
      const next = structuredClone(prev);
      next.countries[next.playerCountryId].military.trainingLevel = val;
      return next;
    });
  };

  const filteredEq = m.equipment.filter((u) => u.branch === tab);
  const myConflicts = state.conflicts.filter((x) => x.attackerId === c.id || x.defenderId === c.id);
  const milTreaties = state.treaties.filter(
    (t) =>
      t.parties.includes(c.id) &&
      (t.type === 'defense_coop' || t.type === 'mutual_defense' || t.type === 'non_aggression')
  );

  const branchLabel = (b: 'land' | 'air' | 'naval' | 'combined' | 'joint') => {
    if (lang === 'ar') {
      return b === 'land' ? 'بري' : b === 'air' ? 'جوي' : b === 'naval' ? 'بحري' : b === 'combined' ? 'مشترك' : 'مشترك';
    }
    return b.charAt(0).toUpperCase() + b.slice(1);
  };

  const missionLabel = (ms: 'patrol' | 'escort' | 'deterrence' | 'blockade') => {
    if (lang === 'ar') {
      return ms === 'patrol' ? 'دورية استطلاع' : ms === 'escort' ? 'مرافقة وحماية التجارة' : ms === 'deterrence' ? 'ردع بحري' : 'حصار بحري';
    }
    return ms.charAt(0).toUpperCase() + ms.slice(1);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/8 pb-4">
        <div>
          <h1 className="text-2xl font-bold text-[#f5f7fa]">
            {lang === 'ar' ? 'القوات المسلحة والدفاع والأساطيل' : 'Armed Forces, Bases & Fleets'}
          </h1>
          <p className="text-xs text-[#98a6b5] mt-1">
            {lang === 'ar' ? `${m.doctrineAr} · أرقام الترسانة تقديرية لأغراض المحاكاة` : `${m.doctrineEn} · Indicative fleet baselines for simulation`}
          </p>
        </div>
        <button
          onClick={toggleMobilize}
          className={`rounded-lg px-4 py-2 text-xs font-bold min-h-[42px] whitespace-nowrap transition ${
            m.mobilized
              ? 'bg-[#cf4a4a] text-white'
              : 'border border-[#c9a24b]/50 text-[#e2c170] hover:bg-[#c9a24b]/15'
          }`}
        >
          {m.mobilized
            ? (lang === 'ar' ? 'إلغاء التعبئة العامة' : 'Stand Down Mobilization')
            : (lang === 'ar' ? 'إعلان التعبئة (+15% قوة)' : 'Mobilize Reserves (+15%)')}
        </button>
      </div>

      {notice && (
        <div
          className={`flex items-center justify-between gap-3 rounded-lg border px-4 py-2.5 text-xs ${
            notice.ok
              ? 'border-[#2ca372]/40 bg-[#2ca372]/10 text-[#7fe6bc]'
              : 'border-[#cf4a4a]/40 bg-[#cf4a4a]/10 text-[#f2a0a0]'
          }`}
        >
          <span>{notice.text}</span>
          <button onClick={() => setNotice(null)} className="text-[#c5d0dc] hover:text-white">×</button>
        </div>
      )}

      {/* Overview KPIs */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { k: lang === 'ar' ? 'القوة القتالية الإجمالية' : 'Total Combat Power', v: totalPower.toLocaleString(), sub: `${lang === 'ar' ? 'البر/الجو/البحر:' : 'L/A/N:'} ${Math.round(landPwr / 100)}/${Math.round(airPwr / 100)}/${Math.round(navalPwr / 100)}` },
          { k: lang === 'ar' ? 'الأفراد (نشط / احتياط)' : 'Personnel (Active / Reserve)', v: `${m.activePersonnelK}K`, sub: `${lang === 'ar' ? 'احتياط:' : 'Reserve:'} ${m.reservePersonnelK}K` },
          { k: lang === 'ar' ? 'الجاهزية القتالية' : 'Readiness', v: `${Math.round(m.readiness)}%`, pct: m.readiness },
          { k: lang === 'ar' ? 'مستوى التدريب' : 'Training Level', v: `${Math.round(m.trainingLevel)}%`, pct: m.trainingLevel },
        ].map((item) => (
          <div key={item.k} className="rounded-xl border border-white/10 bg-[#131c26] p-4 space-y-2">
            <div className="text-xs text-[#8e9dac]">{item.k}</div>
            <div className="text-xl font-bold text-[#f5f7fa] num">{item.v}</div>
            {item.pct !== undefined ? <BarMeter value={item.pct} color="#c9a24b" /> : <div className="text-[11px] text-[#8e9dac] num">{item.sub}</div>}
          </div>
        ))}
      </div>

      {/* Ammunition Stockpile & Prepaid Supplier Maintenance Bar */}
      <div className="grid md:grid-cols-12 gap-4">
        <div className="md:col-span-8 rounded-xl border border-white/10 bg-[#131c26] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex-1 space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[#e6ebf0]">
                {lang === 'ar' ? 'مخزون الذخائر المتبقي للجيش' : 'Remaining Ammunition Stockpile'}
              </span>
              <span className="num font-bold text-[#e2c170]">
                {ammoInfo.stock.toLocaleString()} / {ammoInfo.capacity.toLocaleString()} ({ammoInfo.pct}%)
              </span>
            </div>
            <BarMeter value={ammoInfo.pct} color={ammoInfo.pct < 30 ? '#cf4a4a' : '#2ca372'} />
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <input
              type="number"
              min={0.2}
              max={50}
              step={0.5}
              value={ammoBuyB}
              onChange={(e) => setAmmoBuyB(Number(e.target.value))}
              className="w-20 rounded-lg border border-white/12 bg-[#0c1219] px-2.5 py-2 text-xs num font-bold text-[#f5f7fa] min-h-[40px]"
            />
            <button
              onClick={() => {
                const res = orderAmmunition(state, ammoBuyB);
                if (res.ok) {
                  playSound('arms_order');
                  onUpdateState(() => res.state);
                } else {
                  playSound('error');
                }
                showResult(res.ok, res.msgAr, res.msgEn);
              }}
              className="rounded-lg bg-[#c9a24b] px-3 py-2 text-xs font-bold text-[#0c1219] hover:bg-[#e2c170] whitespace-nowrap min-h-[40px]"
            >
              {lang === 'ar' ? `شراء ذخائر $${ammoBuyB}B` : `Buy Ammo $${ammoBuyB}B`}
            </button>
          </div>
        </div>
        <div className="md:col-span-4 rounded-xl border border-white/10 bg-[#131c26] p-4 flex flex-col justify-center">
          <div className="text-[11px] text-[#8e9dac]">
            {lang === 'ar' ? 'رصيد الصيانة والتطوير المسبق' : 'Prepaid Maintenance Credits'}
          </div>
          <div className="text-xl font-bold text-[#60b6e8] num mt-0.5">
            {((m.maintenanceCreditsM ?? 0) >= 1000
              ? formatMoneyB((m.maintenanceCreditsM ?? 0) / 1000, lang)
              : `$${Math.round(m.maintenanceCreditsM ?? 0)}M`)}
          </div>
          <div className="text-[10.5px] text-[#7f8ea0] mt-0.5">
            {lang === 'ar' ? 'يُخصم أولاً عند صيانة القطع عبر المورد' : 'Used first when servicing via supplier'}
          </div>
        </div>
      </div>

      {/* Training control */}
      <div className="rounded-xl border border-white/10 bg-[#131c26] p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="text-sm font-medium text-[#e6ebf0]">
          {lang === 'ar' ? `كثافة التدريب العسكري: ${m.trainingLevel}%` : `Training Intensity: ${m.trainingLevel}%`}
        </div>
        <input
          type="range"
          min={25}
          max={100}
          value={m.trainingLevel}
          onChange={(e) => setTraining(Number(e.target.value))}
          className="w-60 brass-slider"
        />
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {([
          ['land', lang === 'ar' ? 'البرية' : 'Land', Shield],
          ['air', lang === 'ar' ? 'الجوية' : 'Air', Plane],
          ['naval', lang === 'ar' ? 'البحرية' : 'Navy', Anchor],
          ['procure', lang === 'ar' ? 'شراء الأسلحة' : 'Arms Deals', Shield],
          ['coproduce', lang === 'ar' ? `تصنيع وطني/مشترك (${pendingExportOrdersCount})` : `Mfg & Export (${pendingExportOrdersCount})`, Factory],
          ['aid', lang === 'ar' ? `دعم وتمويل (${(m.sponsoredDeals ?? []).filter((d) => d.active).length})` : `Aid & Proxy (${(m.sponsoredDeals ?? []).filter((d) => d.active).length})`, Send],
          ['deploy', lang === 'ar' ? `نشر داخل الدولة (${weaponDeployments.length})` : `Deploy (${weaponDeployments.length})`, MapPin],
          ['bases', lang === 'ar' ? `القواعد (${bases.length})` : `Bases (${bases.length})`, Building2],
          ['exercises', lang === 'ar' ? 'المناورات المشتركة' : 'Joint Drills', Users],
          ['pacts', lang === 'ar' ? `المواثيق (${milTreaties.length})` : `Pacts (${milTreaties.length})`, Handshake],
          ['fleets', lang === 'ar' ? `الأساطيل (${(m.fleets ?? []).length})` : `Sea Fleets (${(m.fleets ?? []).length})`, Compass],
          ['conflicts', lang === 'ar' ? `النزاعات (${myConflicts.length})` : `Conflicts (${myConflicts.length})`, Crosshair],
        ] as const).map(([key, label, Icon]) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold whitespace-nowrap min-h-[40px] ${
              tab === key ? 'bg-[#c9a24b] text-[#0c1219]' : 'bg-[#131c26] border border-white/10 text-[#b4c0cd] hover:text-white'
            }`}
          >
            <Icon className="w-3.5 h-3.5" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {(tab === 'land' || tab === 'air' || tab === 'naval') && (
        <div className="overflow-x-auto rounded-xl border border-white/10 bg-[#131c26]">
          {filteredEq.length === 0 ? (
            <p className="p-6 text-sm text-[#8e9dac]">
              {lang === 'ar' ? 'لا توجد وحدات مسجلة في هذا الفرع حالياً. يمكنك الشراء من تبويب شراء الأسلحة.' : 'No active units in this branch. Acquire equipment via Arms Deals.'}
            </p>
          ) : (
            <table className="w-full text-sm">
              <thead className="border-b border-white/10 text-xs text-[#8e9dac]">
                <tr>
                  <th className="text-start py-3 px-4">{lang === 'ar' ? 'المعدّة' : 'Equipment'}</th>
                  <th className="text-start py-3 px-4">{lang === 'ar' ? 'المنشأ' : 'Origin'}</th>
                  <th className="text-start py-3 px-4">{lang === 'ar' ? 'سنة الدخول' : 'Intro'}</th>
                  <th className="text-start py-3 px-4">{lang === 'ar' ? 'الكمية' : 'Qty'}</th>
                  <th className="text-start py-3 px-4">{lang === 'ar' ? 'الصيانة' : 'Maint.'}</th>
                  <th className="text-start py-3 px-4">{lang === 'ar' ? 'التشغيل/شهر' : 'Opex/mo'}</th>
                  <th className="text-end py-3 px-4">{lang === 'ar' ? 'صيانة المورد' : 'Supplier Service'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/6">
                {filteredEq.map((u) => (
                  <tr key={u.id} className="hover:bg-white/3">
                    <td className="py-2.5 px-4">
                      <div className="flex items-center gap-3">
                        <img
                          src={getWeaponImageUrl(u.category, u.branch, u.name)}
                          alt={u.name}
                          loading="lazy"
                          className="w-20 h-11 rounded-md object-cover border border-white/10 bg-[#0c1219] shrink-0 block"
                        />
                        <div className="min-w-0">
                          <div className="font-semibold text-[#f0f3f7] truncate">{u.name}</div>
                          <div className="text-[11px] text-[#7f8ea0]">{u.category} · {u.status}</div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-xs text-[#b4c0cd]">{u.manufacturerCountry}</td>
                    <td className="py-3 px-4 num text-xs text-[#98a6b5]">{u.introYear}</td>
                    <td className="py-3 px-4 num font-semibold text-[#c9a24b]">{u.quantity}</td>
                    <td className={`py-3 px-4 num text-xs font-semibold ${u.maintenancePct < 75 ? 'text-[#cf4a4a]' : 'text-[#e6ebf0]'}`}>{u.maintenancePct}%</td>
                    <td className="py-3 px-4 num text-xs text-[#98a6b5]">${(u.monthlyOpCostM * u.quantity).toFixed(1)}M</td>
                    <td className="py-3 px-4 text-end">
                      <button
                        disabled={u.maintenancePct >= 99.5}
                        onClick={() => {
                          const res = serviceEquipmentViaSupplier(state, u.id);
                          if (res.ok) {
                            playSound('confirm');
                            onUpdateState(() => res.state);
                          } else {
                            playSound('error');
                          }
                          showResult(res.ok, res.msgAr, res.msgEn);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#60b6e8]/40 bg-[#60b6e8]/10 px-2.5 py-1.5 text-[11px] font-semibold text-[#90d0f5] hover:bg-[#60b6e8]/20 disabled:opacity-35 whitespace-nowrap min-h-[36px]"
                      >
                        <Wrench className="w-3.5 h-3.5" />
                        <span>{u.maintenancePct >= 99.5 ? (lang === 'ar' ? 'مكتملة' : '100%') : (lang === 'ar' ? 'صيانة عبر المورد' : 'Service')}</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* Enhanced Arms Procurement with Supplier Filter, Spares/Training Breakdown & Lead Progress */}
      {tab === 'procure' && (
        <div className="space-y-4">
          {m.procurementQueue.length > 0 && (
            <div className="rounded-xl border border-[#c9a24b]/30 bg-[#131c26] p-4 space-y-2">
              <h3 className="text-xs font-bold text-[#c9a24b]">{lang === 'ar' ? 'عقود التسليح قيد التصنيع والتسليم' : 'Active Procurement Contracts'}</h3>
              <div className="divide-y divide-white/8 text-xs">
                {m.procurementQueue.map((q) => {
                  const totalLead = q.leadMonthsTotal ?? Math.max(q.monthsRemaining, 4);
                  const donePct = Math.max(5, Math.min(100, Math.round(((totalLead - q.monthsRemaining) / Math.max(1, totalLead)) * 100)));
                  return (
                    <div key={q.id} className="py-2.5 space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-[#f0f3f7]">{q.quantity} × {q.name} {q.supplier ? `· ${q.supplier}` : ''}</span>
                        <span className="num text-[#c9a24b]">
                          {q.deliveryDateLabel ? `${q.deliveryDateLabel} · ` : ''}{q.monthsRemaining} / {totalLead} {lang === 'ar' ? 'شهر متبقٍ' : 'mo left'} · ${q.costM.toFixed(1)}M
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-white/8 overflow-hidden">
                        <div className="h-full rounded-full bg-[#c9a24b] transition-all" style={{ width: `${donePct}%` }} />
                      </div>
                      {(q.sparesCostM || q.trainingCostM) ? (
                        <div className="text-[10.5px] num text-[#8e9dac]">
                          {lang === 'ar'
                            ? `الوحدة $${q.unitCostM ?? 0}M · قطع الغيار $${q.sparesCostM ?? 0}M · التدريب $${q.trainingCostM ?? 0}M`
                            : `Unit $${q.unitCostM ?? 0}M · Spares $${q.sparesCostM ?? 0}M · Training $${q.trainingCostM ?? 0}M`}
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 overflow-x-auto max-w-full">
              {suppliers.map((sup) => (
                <button
                  key={sup}
                  onClick={() => setSupplierFilter(sup)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap min-h-[38px] ${
                    supplierFilter === sup ? 'bg-[#c9a24b] text-[#0c1219] font-semibold' : 'bg-[#131c26] border border-white/10 text-[#98a6b5] hover:text-white'
                  }`}
                >
                  {sup === 'ALL' ? (lang === 'ar' ? 'كل الموردين' : 'All Suppliers') : sup}
                </button>
              ))}
            </div>
            <div className="text-xs text-[#98a6b5] num">{lang === 'ar' ? `الخزينة المتاحة: ${formatMoneyB(c.economy.treasuryB, lang)}` : `Treasury: ${formatMoneyB(c.economy.treasuryB, lang)}`}</div>
          </div>

          <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-3">
            {EQUIPMENT_CATALOG.filter((cat) => supplierFilter === 'ALL' || cat.manufacturerCountry === supplierFilter).map((cat) => {
              const qty = qtyMap[cat.id] ?? 1;
              const supStatus = getArmsSupplierStatus(state, cat.manufacturerCountry);
              const unitM = cat.unitCostM * supStatus.priceMult;
              const baseM = unitM * qty;
              const sparesM = baseM * 0.1;
              const trainM = baseM * 0.05;
              const costB = (baseM + sparesM + trainM) / 1000;
              const lead = cat.leadMonths ?? (cat.branch === 'naval' ? 9 : cat.branch === 'air' ? 6 : 4);
              const afterB = Number(Math.max(0, c.economy.treasuryB - costB).toFixed(2));
              const afford = supStatus.allowed && c.economy.treasuryB >= costB;
              return (
                <div key={cat.id} className="rounded-xl border border-white/10 bg-[#131c26] overflow-hidden flex flex-col justify-between">
                  <div className="relative h-36 w-full bg-[#0c1219] overflow-hidden">
                    <img
                      src={getWeaponImageUrl(cat.category, cat.branch, cat.name)}
                      alt={cat.name}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover block"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#131c26] via-transparent to-transparent" />
                  </div>
                  <div className="p-4 pt-2 flex flex-col justify-between gap-3 flex-1">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="text-sm font-semibold text-[#f0f3f7]">{cat.name}</div>
                        <span className="text-[11px] num text-[#c9a24b] shrink-0">{lang === 'ar' ? `قوة ${cat.combatPower}` : `Pwr ${cat.combatPower}`}</span>
                      </div>
                      <div className="text-[11px] text-[#8e9dac] mt-0.5">
                        {lang === 'ar' ? cat.categoryAr : cat.category} · {cat.manufacturerCountry} · {cat.introYear} · {lead} {lang === 'ar' ? 'شهر تسليم' : 'mo lead'}
                      </div>
                      <div className={`text-[11px] mt-1 ${!supStatus.allowed ? 'text-[#cf4a4a]' : supStatus.priceMult > 1.1 ? 'text-[#d6942a]' : 'text-[#2ca372]'}`}>
                        {lang === 'ar' ? supStatus.reasonAr : supStatus.reasonEn}
                      </div>
                      <div className="mt-2 rounded-lg bg-[#0c1219]/80 border border-white/6 px-2.5 py-2 text-[10.5px] num space-y-0.5 text-[#98a6b5]">
                        <div className="flex justify-between">
                          <span>{lang === 'ar' ? `السلاح (${qty}) + غيار 10% + تدريب 5%` : `Unit (${qty}) + 10% spares + 5% train`}</span>
                          <span className="text-[#e2c170] font-semibold">${costB.toFixed(2)}B</span>
                        </div>
                        <div className="flex justify-between">
                          <span>{lang === 'ar' ? 'الخزينة بعد الصفقة:' : 'Treasury After:'}</span>
                          <span className={afford ? 'text-[#f0f3f7]' : 'text-[#cf4a4a]'}>{formatMoneyB(afterB, lang)}</span>
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min={1}
                        max={20}
                        value={qty}
                        onChange={(e) => setQtyMap((p) => ({ ...p, [cat.id]: Math.max(1, Math.min(20, Number(e.target.value))) }))}
                        className="w-16 rounded-md border border-white/12 bg-[#0c1219] px-2 py-1.5 text-xs num text-[#e6ebf0] min-h-[42px]"
                      />
                      <button
                        onClick={() => buyUnit(cat.id)}
                        disabled={!afford}
                        className="flex-1 rounded-md bg-[#c9a24b] py-2 text-xs font-bold text-[#0c1219] hover:bg-[#e2c170] disabled:opacity-35 min-h-[42px] active:scale-[0.98] transition"
                      >
                        {!supStatus.allowed
                          ? (lang === 'ar' ? 'محظور' : 'Embargoed')
                          : (lang === 'ar' ? `توقيع العقد (-$${costB.toFixed(2)}B)` : `Order (-$${costB.toFixed(2)}B)`)}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Solo Domestic & Joint Weapon Co-Production & Global Export Market */}
      {tab === 'coproduce' && (() => {
        const effectiveSharePct = jwSoloDomestic ? 100 : jwSharePct;
        const playerRdB = jwSoloDomestic ? activeJwTpl.rdCostB : Number((activeJwTpl.rdCostB * (effectiveSharePct / 100)).toFixed(2));
        const partnerRdB = jwSoloDomestic ? 0 : Number((activeJwTpl.rdCostB - playerRdB).toFixed(2));
        const partnerObj = state.countries[jwPartner];
        const partnerRel = partnerObj ? (state.relations[c.id]?.[partnerObj.id] ?? 0) : 0;
        const minRelNeeded = jwSharePct >= 60 ? 0 : 10;
        const relOk = jwSoloDomestic || partnerRel >= minRelNeeded;
        const affordRd = c.economy.treasuryB >= playerRdB;
        const afterTreasury = Number((c.economy.treasuryB - playerRdB).toFixed(2));
        const demand = getExportDemandRating(activeJwTpl.unitProdCostM, jwPriceM);
        const unitMarginM = Number((jwPriceM - activeJwTpl.unitProdCostM).toFixed(1));
        const canLaunch = Boolean(jwName.trim()) && relOk && affordRd;

        const handleCreateProgram = () => {
          const res = createJointWeaponProgram(state, {
            partnerCountryId: jwSoloDomestic ? c.id : jwPartner,
            name: jwName,
            weaponType: jwType,
            exportPriceM: jwPriceM,
            playerSharePct: effectiveSharePct,
            isSoloDomestic: jwSoloDomestic,
          });
          if (res.ok) {
            playSound('arms_order');
            onUpdateState(() => res.state);
            setJwName('');
          } else {
            playSound('error');
          }
          showResult(res.ok, res.msgAr, res.msgEn);
        };

        return (
          <div className="space-y-5">
            {/* Global Auto-Export Toggle & Country Ban List Controls */}
            <div className="grid lg:grid-cols-2 gap-4">
              <div className="rounded-xl border border-white/10 bg-[#131c26] p-4 flex items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-bold text-[#f5f7fa]">
                    {lang === 'ar' ? 'تفعيل البيع التلقائي للأسلحة المصنّعة' : 'Auto-Export Selling (Global)'}
                  </div>
                  <div className="text-[11px] text-[#8e9dac]">
                    {lang === 'ar'
                      ? 'بيع تلقائي لأي دولة غير محظورة تطلب شراء أسلحتك المحلية أو المشتركة.'
                      : 'Automatically approve valid purchase orders from non-blacklisted nations.'}
                  </div>
                </div>
                <button
                  onClick={() => {
                    const res = toggleGlobalAutoExport(state, !m.autoExportEnabled);
                    playSound('toggle');
                    onUpdateState(() => res.state);
                    showResult(res.ok, res.msgAr, res.msgEn);
                  }}
                  className={`rounded-lg px-3.5 py-2 text-xs font-bold whitespace-nowrap min-h-[40px] ${
                    m.autoExportEnabled
                      ? 'bg-[#2ca372] text-[#0c1219]'
                      : 'border border-white/15 bg-[#0c1219] text-[#b4c0cd]'
                  }`}
                >
                  {m.autoExportEnabled ? (lang === 'ar' ? 'مفعّل' : 'ON') : (lang === 'ar' ? 'متوقف' : 'OFF')}
                </button>
              </div>

              <div className="rounded-xl border border-white/10 bg-[#131c26] p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-sm font-bold text-[#f5f7fa] flex items-center gap-1.5">
                    <Ban className="w-4 h-4 text-[#cf4a4a]" />
                    <span>{lang === 'ar' ? 'حظر تصدير الأسلحة لدول معينة' : 'Arms Export Blacklist'}</span>
                  </div>
                  <span className="num text-[11px] text-[#f2a0a0] font-semibold">
                    {exportBlacklist.length} {lang === 'ar' ? 'محظورة' : 'banned'}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={banPickId}
                    onChange={(e) => setBanPickId(e.target.value)}
                    className="flex-1 rounded-lg border border-white/12 bg-[#0c1219] px-3 py-2 text-xs text-[#f5f7fa] min-h-[38px]"
                  >
                    {foreignCountries.map((fc) => (
                      <option key={fc.id} value={fc.id}>
                        {fc.flag} {lang === 'ar' ? fc.nameAr : fc.nameEn} {exportBlacklist.includes(fc.id) ? (lang === 'ar' ? '(محظورة)' : '(Banned)') : ''}
                      </option>
                    ))}
                  </select>
                  <button
                    onClick={() => {
                      const res = toggleExportBlacklist(state, banPickId);
                      playSound('toggle');
                      onUpdateState(() => res.state);
                      showResult(res.ok, res.msgAr, res.msgEn);
                    }}
                    className="rounded-lg bg-[#cf4a4a]/20 border border-[#cf4a4a]/40 px-3 py-2 text-xs font-bold text-[#f2a0a0] hover:bg-[#cf4a4a]/30 whitespace-nowrap min-h-[38px]"
                  >
                    {exportBlacklist.includes(banPickId)
                      ? (lang === 'ar' ? 'رفع الحظر' : 'Unban')
                      : (lang === 'ar' ? 'فرض حظر' : 'Ban')}
                  </button>
                </div>
                {exportBlacklist.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {exportBlacklist.map((bid) => {
                      const bc = state.countries[bid];
                      if (!bc) return null;
                      return (
                        <button
                          key={bid}
                          onClick={() => {
                            const res = toggleExportBlacklist(state, bid);
                            onUpdateState(() => res.state);
                            showResult(res.ok, res.msgAr, res.msgEn);
                          }}
                          className="inline-flex items-center gap-1 rounded bg-[#cf4a4a]/15 border border-[#cf4a4a]/30 px-2 py-0.5 text-[10.5px] text-[#f2a0a0]"
                        >
                          <span>{bc.flag} {lang === 'ar' ? bc.nameAr : bc.nameEn}</span>
                          <X className="w-3 h-3" />
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Design & Co-Production / Solo Domestic Form */}
            <div className="rounded-xl border border-[#c9a24b]/35 bg-[#131c26] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
                <div>
                  <h2 className="text-base font-bold text-[#f5f7fa]">
                    {jwSoloDomestic
                      ? (lang === 'ar' ? 'تصنيع محلي عسكري بدون شراكات (أرباح 100%)' : 'Solo Domestic Weapon Manufacturing (100% Owned)')
                      : (lang === 'ar' ? 'اتفاقية تصنيع مشترك لسلاح جديد وتصديره عالمياً' : 'Joint Weapon Co-Production & Export Agreement')}
                  </h2>
                  <p className="text-xs text-[#98a6b5] mt-0.5">
                    {jwSoloDomestic
                      ? (lang === 'ar' ? 'تطوير وطني خالص دون شريك أجنبي مع كامل حقوق الملكية وعوائد التصدير لخزينتك.' : 'Develop fully domestic weapons with zero foreign partners and keep 100% of export revenue.')
                      : (lang === 'ar' ? 'صمّم سلاحاً جديداً مع دولة شريكة، سمِّه وحدد سعر بيعه العالمي لتبدأ الدول بطلب شرائه.' : 'Co-develop a new weapon with a partner nation, name it, set its export price, and review incoming buyer requests.')}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => setJwSoloDomestic(true)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-bold min-h-[38px] ${
                      jwSoloDomestic ? 'bg-[#c9a24b] text-[#0c1219]' : 'bg-[#0c1219] border border-white/12 text-[#98a6b5]'
                    }`}
                  >
                    {lang === 'ar' ? 'محلي فردي (100%)' : 'Solo Domestic'}
                  </button>
                  <button
                    onClick={() => setJwSoloDomestic(false)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-bold min-h-[38px] ${
                      !jwSoloDomestic ? 'bg-[#c9a24b] text-[#0c1219]' : 'bg-[#0c1219] border border-white/12 text-[#98a6b5]'
                    }`}
                  >
                    {lang === 'ar' ? 'تصنيع مشترك' : 'Co-Production'}
                  </button>
                </div>
              </div>

              <div className="grid lg:grid-cols-12 gap-5">
                {/* Preview Card */}
                <div className="lg:col-span-4 rounded-xl overflow-hidden border border-white/10 bg-[#0c1219] flex flex-col">
                  <div className="relative aspect-[16/10] bg-[#0a0f15] overflow-hidden">
                    <img
                      src={getWeaponImageUrl(activeJwTpl.categoryEn, activeJwTpl.branch, activeJwTpl.type)}
                      alt={activeJwTpl.categoryEn}
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#0c1219] via-[#0c1219]/25 to-transparent" />
                    <div className="absolute bottom-2.5 inset-x-3">
                      <div className="text-sm font-extrabold text-[#f5f7fa] truncate">
                        {jwName.trim() || (lang === 'ar' ? 'اسم المنظومة الجديدة' : 'New Weapon Name')}
                      </div>
                      <div className="text-[11px] text-[#e2c170]">
                        {lang === 'ar' ? activeJwTpl.categoryAr : activeJwTpl.categoryEn}
                      </div>
                    </div>
                  </div>
                  <div className="p-3.5 grid grid-cols-2 gap-2.5 text-[11px] num">
                    <div>
                      <div className="text-[#7f8ea0]">{lang === 'ar' ? 'القوة القتالية' : 'Combat Power'}</div>
                      <div className="font-bold text-[#f0f3f7]">{activeJwTpl.combatPower}</div>
                    </div>
                    <div>
                      <div className="text-[#7f8ea0]">{lang === 'ar' ? 'مدة التطوير' : 'Dev Time'}</div>
                      <div className="font-bold text-[#f0f3f7]">{activeJwTpl.devMonths} {lang === 'ar' ? 'أشهر' : 'mo'}</div>
                    </div>
                    <div>
                      <div className="text-[#7f8ea0]">{lang === 'ar' ? 'تكلفة التصنيع' : 'Unit Cost'}</div>
                      <div className="font-bold text-[#98a6b5]">${activeJwTpl.unitProdCostM}M</div>
                    </div>
                    <div>
                      <div className="text-[#7f8ea0]">{lang === 'ar' ? 'الربح / وحدة' : 'Margin / Unit'}</div>
                      <div className={`font-bold ${unitMarginM >= 0 ? 'text-[#2ca372]' : 'text-[#cf4a4a]'}`}>
                        {unitMarginM >= 0 ? '+' : ''}${unitMarginM}M
                      </div>
                    </div>
                  </div>
                </div>

                {/* Controls */}
                <div className="lg:col-span-8 space-y-4">
                  <div className="grid sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] text-[#98a6b5] mb-1">
                        {lang === 'ar' ? 'اسم السلاح الجديد' : 'Weapon Name'}
                      </label>
                      <input
                        type="text"
                        value={jwName}
                        onChange={(e) => setJwName(e.target.value)}
                        maxLength={60}
                        placeholder={lang === 'ar' ? 'مثال: صقر النيل 5 / درع الشرق' : 'e.g. Desert Falcon MK-V'}
                        className="w-full rounded-lg border border-white/12 bg-[#0c1219] px-3 py-2.5 text-sm text-[#f5f7fa] placeholder-[#6f7f91] min-h-[44px]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#98a6b5] mb-1">
                        {lang === 'ar' ? 'فئة السلاح' : 'Weapon Class'}
                      </label>
                      <select
                        value={jwType}
                        onChange={(e) => {
                          const t = e.target.value as WeaponDesignType;
                          setJwType(t);
                          const tpl = WEAPON_DESIGN_TEMPLATES.find((x) => x.type === t);
                          if (tpl) setJwPriceM(tpl.suggestedPriceM);
                        }}
                        className="w-full rounded-lg border border-white/12 bg-[#0c1219] px-3 py-2.5 text-sm text-[#f5f7fa] min-h-[44px]"
                      >
                        {WEAPON_DESIGN_TEMPLATES.map((t) => (
                          <option key={t.type} value={t.type}>
                            {lang === 'ar' ? `${t.categoryAr} (تطوير $${t.rdCostB}B)` : `${t.categoryEn} (R&D $${t.rdCostB}B)`}
                          </option>
                        ))}
                      </select>
                    </div>
                    {!jwSoloDomestic && (
                    <div>
                      <label className="block text-[11px] text-[#98a6b5] mb-1">
                        {lang === 'ar' ? 'الدولة الشريكة بالتصنيع' : 'Co-Production Partner'}
                      </label>
                      <select
                        value={jwPartner}
                        onChange={(e) => setJwPartner(e.target.value)}
                        className="w-full rounded-lg border border-white/12 bg-[#0c1219] px-3 py-2.5 text-sm text-[#f5f7fa] min-h-[44px]"
                      >
                        {foreignCountries.map((fc) => {
                          const r = state.relations[c.id]?.[fc.id] ?? 0;
                          return (
                            <option key={fc.id} value={fc.id}>
                              {fc.flag} {lang === 'ar' ? fc.nameAr : fc.nameEn} ({r >= 0 ? `+${r}` : r})
                            </option>
                          );
                        })}
                      </select>
                      <div className={`text-[10.5px] mt-1 ${relOk ? 'text-[#2ca372]' : 'text-[#cf4a4a]'}`}>
                        {relOk
                          ? (lang === 'ar' ? `✓ العلاقات كافية (+${partnerRel})` : `✓ Partner willing (${partnerRel})`)
                          : (lang === 'ar' ? `يتطلب علاقات +${minRelNeeded} على الأقل (الحالي ${partnerRel})` : `Requires +${minRelNeeded} relations (now ${partnerRel})`)}
                      </div>
                    </div>
                    )}
                    <div>
                      <label className="block text-[11px] text-[#98a6b5] mb-1">
                        {lang === 'ar' ? 'سعر البيع العالمي للوحدة ($M)' : 'Global Export Price ($M/unit)'}
                      </label>
                      <input
                        type="number"
                        step="0.5"
                        min={Number((activeJwTpl.unitProdCostM * 0.9).toFixed(1))}
                        max={Number((activeJwTpl.unitProdCostM * 5).toFixed(1))}
                        value={jwPriceM}
                        onChange={(e) => setJwPriceM(Number(e.target.value))}
                        className="w-full rounded-lg border border-white/12 bg-[#0c1219] px-3 py-2.5 text-sm num text-[#e2c170] font-bold min-h-[44px]"
                      />
                      <div className="text-[10.5px] mt-1 font-semibold" style={{ color: demand.color }}>
                        {lang === 'ar' ? demand.labelAr : demand.labelEn}
                      </div>
                    </div>
                  </div>

                  {/* Equity Share Slider */}
                  {!jwSoloDomestic && (
                  <div className="rounded-lg bg-[#0c1219] border border-white/8 p-3.5 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="text-[#c5d0dc] font-semibold">
                        {lang === 'ar' ? 'نسبة حصتك في التطوير وأرباح التصدير:' : 'Your Equity & Export Profit Share:'}
                      </span>
                      <span className="num font-bold text-[#e2c170]">
                        {jwSharePct}% {lang === 'ar' ? c.nameAr : c.nameEn} / {100 - jwSharePct}% {partnerObj ? (lang === 'ar' ? partnerObj.nameAr : partnerObj.nameEn) : ''}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={30}
                      max={80}
                      step={5}
                      value={jwSharePct}
                      onChange={(e) => setJwSharePct(Number(e.target.value))}
                      className="w-full brass-slider"
                    />
                    <div className="grid grid-cols-3 gap-2 text-[11px] num pt-1">
                      <div>
                        <div className="text-[#7f8ea0]">{lang === 'ar' ? 'حصتك الآن' : 'Your R&D Cost'}</div>
                        <div className="font-bold text-[#f0f3f7]">${playerRdB.toFixed(2)}B</div>
                      </div>
                      <div>
                        <div className="text-[#7f8ea0]">{lang === 'ar' ? 'حصة الشريك' : 'Partner Share'}</div>
                        <div className="font-bold text-[#98a6b5]">${partnerRdB.toFixed(2)}B</div>
                      </div>
                      <div>
                        <div className="text-[#7f8ea0]">{lang === 'ar' ? 'الخزينة بعد' : 'Treasury After'}</div>
                        <div className={`font-bold ${afterTreasury < 0 ? 'text-[#cf4a4a]' : 'text-[#c9a24b]'}`}>
                          {formatMoneyB(Math.max(0, afterTreasury), lang)}
                        </div>
                      </div>
                    </div>
                  </div>
                  )}

                  <button
                    onClick={handleCreateProgram}
                    disabled={!canLaunch}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#c9a24b] px-4 py-3 text-sm font-bold text-[#0c1219] hover:bg-[#e2c170] disabled:opacity-40 min-h-[46px] active:scale-[0.98] transition"
                  >
                    <Factory className="w-4 h-4" />
                    <span>
                      {jwSoloDomestic
                        ? (lang === 'ar' ? `بدء التصنيع المحلي الفردي 100% (-$${playerRdB.toFixed(2)}B)` : `Start 100% Domestic Program (-$${playerRdB.toFixed(2)}B)`)
                        : (lang === 'ar' ? `توقيع اتفاقية التصنيع المشترك والبدء بالتطوير (-$${playerRdB.toFixed(2)}B)` : `Sign Co-Production Pact & Start R&D (-$${playerRdB.toFixed(2)}B)`)}
                    </span>
                  </button>
                </div>
              </div>
            </div>

            {/* Active Joint Programs & Incoming Export Purchase Orders */}
            {jointPrograms.length === 0 ? (
              <div className="rounded-xl border border-white/10 bg-[#131c26] p-8 text-center text-sm text-[#8e9dac]">
                {lang === 'ar'
                  ? 'لم تبدأ أي اتفاقية تصنيع مشترك بعد. صمّم أول سلاح مشترك أعلاه واطرحه في سوق السلاح العالمية لتصلك طلبات الشراء.'
                  : 'No co-production programs yet. Design your first joint weapon above to list it on the global market and receive foreign orders.'}
              </div>
            ) : (
              <div className="space-y-4">
                {jointPrograms.map((prog) => {
                  const partner = state.countries[prog.partnerCountryId];
                  const progressPct = Math.min(100, Math.round((prog.devMonthsElapsed / Math.max(1, prog.devMonthsTotal)) * 100));
                  const progDemand = getExportDemandRating(prog.unitProdCostM, prog.exportPriceM);
                  const draftPrice = priceDrafts[prog.id] ?? prog.exportPriceM;
                  const selfQty = selfQtyDrafts[prog.id] ?? 4;
                  const selfCostB = Number(((prog.unitProdCostM * selfQty) / 1000).toFixed(2));
                  const pendingOrders = prog.orders.filter((o) => o.status === 'pending');
                  const pastOrders = prog.orders.filter((o) => o.status !== 'pending').slice(0, 4);

                  return (
                    <div key={prog.id} className="rounded-xl border border-white/12 bg-[#131c26] overflow-hidden">
                      {/* Header */}
                      <div className="p-4 sm:p-5 border-b border-white/10 flex flex-col lg:flex-row gap-4">
                        <div className="w-full lg:w-52 h-32 rounded-lg overflow-hidden border border-white/10 bg-[#0c1219] shrink-0">
                          <img
                            src={getWeaponImageUrl(prog.categoryEn, prog.branch, prog.weaponType)}
                            alt={prog.name}
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="flex-1 space-y-2.5">
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div>
                              <h3 className="text-lg font-extrabold text-[#f5f7fa]">{prog.name}</h3>
                              <div className="text-xs text-[#98a6b5] mt-0.5">
                                {lang === 'ar' ? prog.categoryAr : prog.categoryEn} · {c.flag}{' '}
                                {prog.isSoloDomestic
                                  ? (lang === 'ar' ? `${c.nameAr} (تصنيع وطني 100%)` : `${c.nameEn} (100% Domestic)`)
                                  : `${lang === 'ar' ? c.nameAr : c.nameEn} (${prog.costSharePct}%) + ${partner?.flag ?? ''} ${lang === 'ar' ? partner?.nameAr : partner?.nameEn} (${100 - prog.costSharePct}%)`}
                              </div>
                            </div>
                            <span
                              className={`text-[11px] font-bold px-2.5 py-1 rounded ${
                                prog.status === 'developing'
                                  ? 'bg-[#4a80b8]/20 text-[#9fc8f0]'
                                  : prog.listedOnMarket
                                  ? 'bg-[#2ca372]/20 text-[#6fe0b0]'
                                  : 'bg-[#d6942a]/20 text-[#f3ca7e]'
                              }`}
                            >
                              {prog.status === 'developing'
                                ? (lang === 'ar' ? `قيد التطوير (${prog.devMonthsElapsed}/${prog.devMonthsTotal} ش)` : `Developing (${prog.devMonthsElapsed}/${prog.devMonthsTotal}m)`)
                                : prog.listedOnMarket
                                ? (lang === 'ar' ? 'معروض في السوق العالمية' : 'Live on Global Market')
                                : (lang === 'ar' ? 'موقوف مؤقتاً' : 'Listing Paused')}
                            </span>
                          </div>

                          {prog.status === 'developing' && (
                            <div className="space-y-1">
                              <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                                <div className="h-full bg-[#4a80b8] rounded-full transition-all" style={{ width: `${progressPct}%` }} />
                              </div>
                              <div className="text-[11px] text-[#8e9dac]">
                                {lang === 'ar'
                                  ? `يتبقى ${prog.devMonthsTotal - prog.devMonthsElapsed} أشهر لطرح المنظومة في السوق العالمية واستقبال طلبات الشراء.`
                                  : `${prog.devMonthsTotal - prog.devMonthsElapsed} months until global export debut.`}
                              </div>
                            </div>
                          )}

                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs num pt-1">
                            <div>
                              <div className="text-[#7f8ea0]">{lang === 'ar' ? 'سعر التصدير' : 'Export Price'}</div>
                              <div className="font-bold text-[#e2c170]">${prog.exportPriceM}M</div>
                            </div>
                            <div>
                              <div className="text-[#7f8ea0]">{lang === 'ar' ? 'تكلفة التصنيع' : 'Prod. Cost'}</div>
                              <div className="font-bold text-[#98a6b5]">${prog.unitProdCostM}M</div>
                            </div>
                            <div>
                              <div className="text-[#7f8ea0]">{lang === 'ar' ? 'الوحدات المباعة' : 'Units Exported'}</div>
                              <div className="font-bold text-[#f0f3f7]">{prog.unitsSold}</div>
                            </div>
                            <div>
                              <div className="text-[#7f8ea0]">{lang === 'ar' ? 'صافي ربحك' : 'Your Net Profit'}</div>
                              <div className="font-bold text-[#2ca372]">
                                {prog.playerNetProfitM >= 1000
                                  ? formatMoneyB(prog.playerNetProfitM / 1000, lang)
                                  : `$${Math.round(prog.playerNetProfitM)}M`}
                              </div>
                            </div>
                          </div>

                          {/* Controls: Price Update, Toggle Listing & Domestic Self-Batch */}
                          {prog.status !== 'developing' && (
                            <div className="flex flex-wrap items-center gap-2 pt-2">
                              <div className="flex items-center gap-1.5 bg-[#0c1219] border border-white/10 rounded-lg px-2.5 py-1.5">
                                <span className="text-[10.5px] text-[#8e9dac]">{lang === 'ar' ? 'السعر $M:' : 'Price $M:'}</span>
                                <input
                                  type="number"
                                  step="0.5"
                                  value={draftPrice}
                                  onChange={(e) => setPriceDrafts((p) => ({ ...p, [prog.id]: Number(e.target.value) }))}
                                  className="w-20 bg-transparent text-xs num font-bold text-[#e2c170] focus:outline-none"
                                />
                                <button
                                  onClick={() => {
                                    const res = updateJointWeaponPrice(state, prog.id, draftPrice, prog.listedOnMarket);
                                    if (res.ok) { playSound('confirm'); onUpdateState(() => res.state); }
                                    showResult(res.ok, res.msgAr, res.msgEn);
                                  }}
                                  className="rounded bg-[#c9a24b]/20 px-2 py-1 text-[10.5px] font-bold text-[#e2c170] hover:bg-[#c9a24b]/35"
                                >
                                  {lang === 'ar' ? 'تحديث' : 'Set'}
                                </button>
                              </div>

                              <button
                                onClick={() => {
                                  const res = updateJointWeaponPrice(state, prog.id, prog.exportPriceM, !prog.listedOnMarket);
                                  if (res.ok) { playSound('toggle'); onUpdateState(() => res.state); }
                                  showResult(res.ok, res.msgAr, res.msgEn);
                                }}
                                className="rounded-lg border border-white/15 bg-[#0f1722] px-3 py-1.5 text-[11px] font-semibold text-[#c5d0dc] hover:border-[#c9a24b] min-h-[36px]"
                              >
                                {prog.listedOnMarket
                                  ? (lang === 'ar' ? 'إيقاف العرض مؤقتاً' : 'Pause Listing')
                                  : (lang === 'ar' ? 'إعادة العرض بالسوق' : 'Resume Listing')}
                              </button>

                              <button
                                onClick={() => {
                                  const res = toggleWeaponAutoSell(state, prog.id, !prog.autoSellEnabled);
                                  if (res.ok) { playSound('toggle'); onUpdateState(() => res.state); }
                                  showResult(res.ok, res.msgAr, res.msgEn);
                                }}
                                className={`rounded-lg px-3 py-1.5 text-[11px] font-bold min-h-[36px] ${
                                  prog.autoSellEnabled
                                    ? 'bg-[#2ca372]/25 border border-[#2ca372]/50 text-[#6fe0b0]'
                                    : 'border border-white/15 bg-[#0f1722] text-[#98a6b5]'
                                }`}
                              >
                                {prog.autoSellEnabled
                                  ? (lang === 'ar' ? 'بيع تلقائي: مفعّل' : 'Auto-Sell: ON')
                                  : (lang === 'ar' ? 'بيع تلقائي: متوقف' : 'Auto-Sell: OFF')}
                              </button>

                              <span className="text-[10.5px] font-semibold" style={{ color: progDemand.color }}>
                                {lang === 'ar' ? progDemand.labelAr : progDemand.labelEn}
                              </span>

                              <div className="flex items-center gap-1.5 ms-auto">
                                <input
                                  type="number"
                                  min={1}
                                  max={100}
                                  value={selfQty}
                                  onChange={(e) => setSelfQtyDrafts((p) => ({ ...p, [prog.id]: Math.max(1, Math.min(100, Number(e.target.value))) }))}
                                  className="w-14 rounded-lg border border-white/12 bg-[#0c1219] px-2 py-1.5 text-xs num text-[#f0f3f7] min-h-[36px]"
                                />
                                <button
                                  onClick={() => {
                                    const res = produceJointWeaponForSelf(state, prog.id, selfQty);
                                    if (res.ok) { playSound('arms_order'); onUpdateState(() => res.state); } else playSound('error');
                                    showResult(res.ok, res.msgAr, res.msgEn);
                                  }}
                                  className="rounded-lg border border-[#c9a24b]/50 bg-[#c9a24b]/15 px-3 py-1.5 text-[11px] font-bold text-[#e2c170] hover:bg-[#c9a24b]/25 min-h-[36px]"
                                >
                                  {lang === 'ar' ? `تصنيع لجيشك ($${selfCostB.toFixed(2)}B)` : `Build for Army ($${selfCostB.toFixed(2)}B)`}
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Incoming Foreign Purchase Orders */}
                      <div className="p-4 sm:p-5 bg-[#0f1620] space-y-3">
                        <div className="flex items-center justify-between text-xs font-bold text-[#e2c170]">
                          <span>
                            {lang === 'ar'
                              ? `طلبات الشراء الواردة من الدول (${pendingOrders.length})`
                              : `Incoming Foreign Purchase Orders (${pendingOrders.length})`}
                          </span>
                          {prog.status === 'listed' && (
                            <span className="text-[10.5px] font-normal text-[#7f8ea0]">
                              {lang === 'ar' ? 'تصل طلبات جديدة شهرياً حسب السعر والعلاقات' : 'New orders arrive monthly based on price & relations'}
                            </span>
                          )}
                        </div>

                        {pendingOrders.length === 0 ? (
                          <p className="text-xs text-[#7f8ea0]">
                            {prog.status === 'developing'
                              ? (lang === 'ar' ? 'ستصل أولى طلبات الشراء فور اكتمال التطوير وطرح السلاح بالسوق.' : 'Initial purchase requests will arrive once development completes.')
                              : (lang === 'ar' ? 'لا توجد طلبات معلقة حالياً — تقدّم شهراً أو خفّض السعر لزيادة الطلب العالمي.' : 'No pending orders yet — advance a month or lower price to boost demand.')}
                          </p>
                        ) : (
                          <div className="grid md:grid-cols-2 gap-3">
                            {pendingOrders.map((ord) => {
                              const buyer = state.countries[ord.buyerId];
                              return (
                                <div key={ord.id} className="rounded-xl border border-[#c9a24b]/30 bg-[#131c26] p-3.5 space-y-2.5">
                                  <div className="flex items-start justify-between gap-2">
                                    <div>
                                      <div className="text-sm font-bold text-[#f5f7fa]">
                                        {buyer?.flag} {lang === 'ar' ? buyer?.nameAr : buyer?.nameEn}
                                      </div>
                                      <div className="text-[10.5px] text-[#8e9dac]">
                                        {ord.dateLabel} · {lang === 'ar' ? 'العلاقة:' : 'Rel:'}{' '}
                                        <span className={`num ${ord.relationScore >= 0 ? 'text-[#2ca372]' : 'text-[#cf4a4a]'}`}>
                                          {ord.relationScore >= 0 ? `+${ord.relationScore}` : ord.relationScore}
                                        </span>
                                      </div>
                                    </div>
                                    <div className="text-end num">
                                      <div className="text-sm font-extrabold text-[#e2c170]">
                                        {ord.totalValueM >= 1000
                                          ? formatMoneyB(ord.totalValueM / 1000, lang)
                                          : `$${Math.round(ord.totalValueM)}M`}
                                      </div>
                                      <div className="text-[10px] text-[#2ca372]">
                                        {lang === 'ar' ? 'حصتك:' : 'Your share:'} +
                                        {ord.playerShareM >= 1000
                                          ? formatMoneyB(ord.playerShareM / 1000, lang)
                                          : `$${Math.round(ord.playerShareM)}M`}
                                      </div>
                                    </div>
                                  </div>
                                  <p className="text-[11px] text-[#b4c0cd] leading-relaxed">
                                    {lang === 'ar' ? ord.noteAr : ord.noteEn}
                                  </p>
                                  <div className="flex items-center gap-2 pt-1">
                                    <button
                                      onClick={() => {
                                        const res = respondToWeaponExportOrder(state, prog.id, ord.id, true);
                                        if (res.ok) { playSound('coin'); onUpdateState(() => res.state); } else playSound('error');
                                        showResult(res.ok, res.msgAr, res.msgEn);
                                      }}
                                      className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#2ca372] px-3 py-2 text-xs font-bold text-[#0c1219] hover:bg-[#3cc18a] min-h-[42px]"
                                    >
                                      <Check className="w-3.5 h-3.5" />
                                      <span>{lang === 'ar' ? 'موافقة وبيع' : 'Approve & Sell'}</span>
                                    </button>
                                    <button
                                      onClick={() => {
                                        const res = respondToWeaponExportOrder(state, prog.id, ord.id, false);
                                        if (res.ok) { playSound('toggle'); onUpdateState(() => res.state); }
                                        showResult(res.ok, res.msgAr, res.msgEn);
                                      }}
                                      className="inline-flex items-center justify-center gap-1 rounded-lg border border-white/15 px-3 py-2 text-xs font-semibold text-[#b4c0cd] hover:text-white min-h-[42px]"
                                    >
                                      <X className="w-3.5 h-3.5" />
                                      <span>{lang === 'ar' ? 'رفض' : 'Decline'}</span>
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {pastOrders.length > 0 && (
                          <div className="pt-2 border-t border-white/8 flex flex-wrap gap-2 text-[10.5px] text-[#7f8ea0]">
                            {pastOrders.map((po) => {
                              const b = state.countries[po.buyerId];
                              return (
                                <span key={po.id} className={po.status === 'approved' ? 'text-[#6fe0b0]' : 'text-[#8e9dac]'}>
                                  {po.status === 'approved' ? '✓' : '×'} {b?.flag} {po.quantity}×{' '}
                                  ({po.totalValueM >= 1000 ? formatMoneyB(po.totalValueM / 1000, lang) : `$${Math.round(po.totalValueM)}M`})
                                </span>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })()}

      {/* Domestic Weapon Deployment Inside Country */}
      {tab === 'deploy' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-white/10 bg-[#131c26] p-5 grid lg:grid-cols-12 gap-5">
            <div className="lg:col-span-4 rounded-lg overflow-hidden border border-white/10 bg-[#0c1219] relative h-48 lg:h-auto lg:min-h-[190px]">
              {activeDepEq ? (
                <>
                  <img
                    src={getWeaponImageUrl(activeDepEq.category, activeDepEq.branch, activeDepEq.name)}
                    alt={activeDepEq.name}
                    className="w-full h-full lg:absolute lg:inset-0 object-cover block"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#0c1219] via-[#0c1219]/25 to-transparent flex items-end p-3">
                    <div>
                      <div className="text-sm font-bold text-[#f5f7fa]">{activeDepEq.name}</div>
                      <div className="text-[11px] text-[#c9a24b] num">
                        {lang === 'ar' ? `المتاح للنشر: ${activeDepAvail} / ${activeDepEq.quantity}` : `Available: ${activeDepAvail} / ${activeDepEq.quantity}`}
                      </div>
                    </div>
                  </div>
                </>
              ) : (
                <div className="p-5 text-xs text-[#8e9dac]">{lang === 'ar' ? 'لا توجد أسلحة متاحة.' : 'No equipment available.'}</div>
              )}
            </div>

            <div className="lg:col-span-8 space-y-3">
              <h2 className="text-sm font-bold text-[#f5f7fa]">
                {lang === 'ar' ? 'نشر وتوزيع الأسلحة في المواقع والمناطق داخل الدولة' : 'Station Weapons Across Domestic Regions'}
              </h2>
              <p className="text-xs text-[#8e9dac]">
                {lang === 'ar'
                  ? 'اختر السلاح والمنطقة الإدارية والدور العملياتي ليظهر موقعه مباشرة على الخريطة العالمية (طبقة العسكرية).'
                  : 'Select equipment, internal region, and defense role to plot stationed forces directly on the World Map.'}
              </p>
              <div className="grid sm:grid-cols-2 gap-3 text-xs">
                <select
                  value={activeDepEq?.id ?? ''}
                  onChange={(e) => setDepEqId(e.target.value)}
                  className="rounded-lg border border-white/12 bg-[#0c1219] px-3 py-2 text-[#f0f3f7] min-h-[40px]"
                >
                  {m.equipment.map((u) => {
                    const rem = Math.max(0, u.quantity - getDeployedEquipmentQty(c, u.id));
                    return (
                      <option key={u.id} value={u.id}>
                        {u.name} ({lang === 'ar' ? `متاح ${rem}` : `avail ${rem}`})
                      </option>
                    );
                  })}
                </select>
                <select
                  value={depRegionIdx}
                  onChange={(e) => setDepRegionIdx(Number(e.target.value))}
                  className="rounded-lg border border-white/12 bg-[#0c1219] px-3 py-2 text-[#f0f3f7] min-h-[40px]"
                >
                  {domesticDivisions.map((d, idx) => (
                    <option key={d.nameEn} value={idx}>
                      {lang === 'ar' ? d.nameAr : d.nameEn}
                    </option>
                  ))}
                </select>
                <select
                  value={depRole}
                  onChange={(e) => setDepRole(e.target.value as WeaponDeployment['role'])}
                  className="rounded-lg border border-white/12 bg-[#0c1219] px-3 py-2 text-[#f0f3f7] min-h-[40px]"
                >
                  <option value="border_defense">{lang === 'ar' ? 'حماية الحدود' : 'Border Defense'}</option>
                  <option value="air_defense">{lang === 'ar' ? 'مظلة دفاع جوي' : 'Air Defense Umbrella'}</option>
                  <option value="strike_reserve">{lang === 'ar' ? 'قوة ردع واحتياط' : 'Strike Reserve'}</option>
                  <option value="coastal_guard">{lang === 'ar' ? 'دفاع ساحلي وبحري' : 'Coastal Guard'}</option>
                  <option value="hq_garrison">{lang === 'ar' ? 'حماية العاصمة والقيادة' : 'Capital Garrison'}</option>
                </select>
                <input
                  type="number"
                  min={1}
                  max={Math.max(1, activeDepAvail)}
                  value={Math.min(depQty, Math.max(1, activeDepAvail))}
                  onChange={(e) => setDepQty(Math.max(1, Math.min(Math.max(1, activeDepAvail), Number(e.target.value))))}
                  className="rounded-lg border border-white/12 bg-[#0c1219] px-3 py-2 text-[#f0f3f7] num min-h-[40px]"
                />
              </div>
              <button
                onClick={() => {
                  if (!activeDepEq) return;
                  const res = deployWeaponInsideCountry(state, {
                    equipmentId: activeDepEq.id,
                    quantity: Math.min(depQty, Math.max(1, activeDepAvail)),
                    regionIndex: depRegionIdx,
                    role: depRole,
                  });
                  if (res.ok) {
                    const sfx =
                      depRole === 'air_defense'
                        ? 'radar'
                        : activeDepEq.branch === 'air'
                          ? 'jet'
                          : activeDepEq.branch === 'naval'
                            ? 'naval_horn'
                            : 'deploy';
                    playSound(sfx);
                    onUpdateState(() => res.state);
                  } else {
                    playSound('error');
                  }
                  showResult(res.ok, res.msgAr, res.msgEn);
                }}
                disabled={!activeDepEq || activeDepAvail < 1}
                className="rounded-lg bg-[#c9a24b] px-5 py-2.5 text-xs font-bold text-[#0c1219] hover:bg-[#e2c170] disabled:opacity-35 min-h-[40px]"
              >
                {lang === 'ar' ? 'تثبيت ونشر الموقع على الخريطة' : 'Deploy & Pin on Map'}
              </button>
            </div>
          </div>

          <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-3">
            {weaponDeployments.length === 0 ? (
              <div className="md:col-span-2 xl:col-span-3 rounded-xl border border-white/10 bg-[#131c26] p-6 text-center text-xs text-[#8e9dac]">
                {lang === 'ar' ? 'لم تنشر أسلحة في مواقع داخلية بعد.' : 'No weapons deployed to domestic regions yet.'}
              </div>
            ) : (
              weaponDeployments.map((wd) => {
                const roleLabelAr: Record<WeaponDeployment['role'], string> = {
                  border_defense: 'حماية الحدود',
                  air_defense: 'دفاع جوي',
                  strike_reserve: 'ردع واحتياط',
                  coastal_guard: 'دفاع ساحلي',
                  hq_garrison: 'حماية العاصمة',
                };
                return (
                  <div key={wd.id} className="rounded-xl border border-white/10 bg-[#131c26] overflow-hidden flex flex-col">
                    <img
                      src={getWeaponImageUrl(wd.equipmentName, wd.branch, wd.equipmentName)}
                      alt={wd.equipmentName}
                      loading="lazy"
                      className="h-28 w-full object-cover bg-[#0c1219] block"
                    />
                    <div className="p-3.5 flex items-center justify-between gap-2">
                      <div className="text-xs space-y-0.5 min-w-0">
                        <div className="font-bold text-[#f0f3f7] truncate">{wd.quantity} × {wd.equipmentName}</div>
                        <div className="text-[#c9a24b]">{lang === 'ar' ? wd.regionNameAr : wd.regionNameEn}</div>
                        <div className="text-[#8e9dac]">{lang === 'ar' ? roleLabelAr[wd.role] : wd.role.replace('_', ' ')}</div>
                      </div>
                      <button
                        onClick={() => {
                          const res = removeWeaponDeployment(state, wd.id);
                          if (res.ok) onUpdateState(() => res.state);
                          showResult(res.ok, res.msgAr, res.msgEn);
                        }}
                        className="rounded-md border border-white/15 px-2.5 py-1.5 text-[11px] text-[#e6ebf0] hover:bg-white/6 min-h-[34px] shrink-0"
                      >
                        {lang === 'ar' ? 'سحب' : 'Recall'}
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* Military Bases & Troop Transfers */}
      {tab === 'bases' && (() => {
        const isOverseas = baseHost !== c.id;
        const tierMult = baseTier === 3 ? 1.8 : baseTier === 2 ? 1.25 : 0.85;
        const estBuildCostB = Number(((isOverseas ? 1.55 : 0.78) * tierMult).toFixed(2));
        const hostObj = state.countries[baseHost];
        const estAnnualRentB = isOverseas && hostObj
          ? Number((Math.min(0.65, Math.max(0.08, hostObj.economy.gdpB * 0.0004)) * tierMult).toFixed(2))
          : 0;
        const afterBaseTreasuryB = Number(Math.max(0, c.economy.treasuryB - estBuildCostB).toFixed(2));
        const canAffordBase = c.economy.treasuryB >= estBuildCostB;
        return (
        <div className="space-y-4">
          <div className="grid lg:grid-cols-2 gap-4">
            {/* Build Base */}
            <div className="rounded-xl border border-white/10 bg-[#131c26] p-5 space-y-3">
              <h2 className="text-sm font-bold text-[#f5f7fa]">
                {lang === 'ar' ? 'إنشاء قاعدة عسكرية جديدة (مستويات واقعية)' : 'Establish Tiered Military Base'}
              </h2>
              <div className="grid sm:grid-cols-2 gap-3 text-xs">
                <input
                  value={baseName}
                  onChange={(e) => setBaseName(e.target.value)}
                  placeholder={lang === 'ar' ? 'اسم القاعدة (اختياري)' : 'Base name (optional)'}
                  className="rounded-lg border border-white/12 bg-[#0c1219] px-3 py-2 text-[#f0f3f7] min-h-[42px]"
                />
                <select
                  value={baseHost}
                  onChange={(e) => setBaseHost(e.target.value)}
                  className="rounded-lg border border-white/12 bg-[#0c1219] px-3 py-2 text-[#f0f3f7] min-h-[42px]"
                >
                  <option value={c.id}>{c.flag} {lang === 'ar' ? `${c.nameAr} (داخلي)` : `${c.nameEn} (Domestic)`}</option>
                  {foreignCountries.map((fc) => (
                    <option key={fc.id} value={fc.id}>
                      {fc.flag} {lang === 'ar' ? `${fc.nameAr} (علاقة ${state.relations[c.id]?.[fc.id] ?? 0}) · خارجي` : `${fc.nameEn} (Rel ${state.relations[c.id]?.[fc.id] ?? 0}) · Overseas`}
                    </option>
                  ))}
                </select>
                <select
                  value={baseType}
                  onChange={(e) => setBaseType(e.target.value as typeof baseType)}
                  className="rounded-lg border border-white/12 bg-[#0c1219] px-3 py-2 text-[#f0f3f7] min-h-[42px]"
                >
                  <option value="joint">{lang === 'ar' ? 'قاعدة مشتركة' : 'Joint Base'}</option>
                  <option value="land">{lang === 'ar' ? 'قاعدة برية' : 'Land Base'}</option>
                  <option value="air">{lang === 'ar' ? 'قاعدة جوية' : 'Air Base'}</option>
                  <option value="naval">{lang === 'ar' ? 'قاعدة بحرية' : 'Naval Base'}</option>
                </select>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={baseTroops}
                  onChange={(e) => setBaseTroops(Math.max(1, Number(e.target.value)))}
                  placeholder={lang === 'ar' ? 'القوات (ألف)' : 'Troops (K)'}
                  className="rounded-lg border border-white/12 bg-[#0c1219] px-3 py-2 text-[#f0f3f7] num min-h-[42px]"
                />
              </div>
              <div className="grid grid-cols-3 gap-2 text-xs">
                {([
                  [1, lang === 'ar' ? 'مستوى 1: أمامية' : 'Tier 1: Forward'],
                  [2, lang === 'ar' ? 'مستوى 2: إقليمية' : 'Tier 2: Regional'],
                  [3, lang === 'ar' ? 'مستوى 3: استراتيجية' : 'Tier 3: Strategic'],
                ] as const).map(([t, label]) => (
                  <button
                    key={t}
                    onClick={() => setBaseTier(t)}
                    className={`rounded-lg border py-2 px-2 text-[11px] font-semibold min-h-[40px] ${
                      baseTier === t ? 'border-[#c9a24b] bg-[#c9a24b]/20 text-[#f2d080]' : 'border-white/10 bg-[#0c1219] text-[#98a6b5]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="rounded-lg bg-[#0c1219]/85 border border-white/8 px-3 py-2.5 text-[11px] num space-y-1">
                <div className="flex justify-between text-[#c5d0dc]">
                  <span>{lang === 'ar' ? 'تكلفة البناء الفعلية:' : 'Actual Build Cost:'}</span>
                  <span className="font-bold text-[#e2c170]">${estBuildCostB.toFixed(2)}B</span>
                </div>
                {isOverseas && (
                  <div className="flex justify-between text-[#98a6b5]">
                    <span>{lang === 'ar' ? 'إيجار سنوي للدولة المضيفة:' : 'Est. Annual Host Rent:'}</span>
                    <span className="text-[#f0f3f7]">${estAnnualRentB.toFixed(2)}B/yr</span>
                  </div>
                )}
                <div className="flex justify-between text-[#98a6b5]">
                  <span>{lang === 'ar' ? 'الخزينة بعد التشييد:' : 'Treasury After:'}</span>
                  <span className={canAffordBase ? 'text-[#2ca372] font-semibold' : 'text-[#cf4a4a] font-semibold'}>{formatMoneyB(afterBaseTreasuryB, lang)}</span>
                </div>
              </div>
              <p className="text-[11px] text-[#8e9dac]">
                {lang === 'ar'
                  ? 'القواعد الخارجية تتطلب علاقة ≥ 25 أو ميثاق دفاع مشترك وتُحسب خطوط الإمداد حسب المسافة الجغرافية.'
                  : 'Overseas bases require relations ≥ 25 or a defense pact; supply lines scale by Haversine distance.'}
              </p>
              <button
                onClick={() => {
                  const res = buildMilitaryBase(state, {
                    nameAr: baseName,
                    nameEn: baseName,
                    hostCountryId: baseHost,
                    type: baseType,
                    troopsK: baseTroops,
                    tier: baseTier,
                  });
                  playSound(res.ok ? 'deploy' : 'error');
                  if (res.ok) {
                    onUpdateState(() => res.state);
                    setBaseName('');
                  }
                  showResult(res.ok, res.msgAr, res.msgEn);
                }}
                disabled={!canAffordBase}
                className="w-full rounded-lg bg-[#c9a24b] py-2.5 text-xs font-bold text-[#0c1219] hover:bg-[#e2c170] disabled:opacity-35 min-h-[44px] active:scale-[0.98] transition"
              >
                {lang === 'ar' ? `تشييد القاعدة (-$${estBuildCostB.toFixed(2)}B)` : `Construct Base (-$${estBuildCostB.toFixed(2)}B)`}
              </button>
            </div>

            {/* Transfer Troops */}
            <div className="rounded-xl border border-white/10 bg-[#131c26] p-5 space-y-3">
              <h2 className="text-sm font-bold text-[#f5f7fa]">
                {lang === 'ar' ? 'نقل القوات بين القواعد العسكرية' : 'Transfer Troops Between Bases'}
              </h2>
              <div className="space-y-3 text-xs">
                <select
                  value={fromBase}
                  onChange={(e) => setFromBase(e.target.value)}
                  className="w-full rounded-lg border border-white/12 bg-[#0c1219] px-3 py-2 text-[#f0f3f7] min-h-[42px]"
                >
                  {bases.map((b) => (
                    <option key={b.id} value={b.id}>
                      {lang === 'ar' ? `من: ${b.nameAr} (${b.troopsK}K)` : `From: ${b.nameEn} (${b.troopsK}K)`}
                    </option>
                  ))}
                </select>
                <select
                  value={toBase}
                  onChange={(e) => setToBase(e.target.value)}
                  className="w-full rounded-lg border border-white/12 bg-[#0c1219] px-3 py-2 text-[#f0f3f7] min-h-[42px]"
                >
                  {bases.map((b) => (
                    <option key={b.id} value={b.id}>
                      {lang === 'ar' ? `إلى: ${b.nameAr} (${b.troopsK}K)` : `To: ${b.nameEn} (${b.troopsK}K)`}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={transferTroops}
                  onChange={(e) => setTransferTroops(Math.max(1, Number(e.target.value)))}
                  className="w-full rounded-lg border border-white/12 bg-[#0c1219] px-3 py-2 text-[#f0f3f7] num min-h-[42px]"
                />
              </div>
              <button
                onClick={() => {
                  const res = transferTroopsBetweenBases(state, fromBase, toBase, transferTroops);
                  playSound(res.ok ? 'deploy' : 'error');
                  if (res.ok) onUpdateState(() => res.state);
                  showResult(res.ok, res.msgAr, res.msgEn);
                }}
                disabled={bases.length < 2}
                className="w-full rounded-lg border border-[#c9a24b]/50 py-2.5 text-xs font-semibold text-[#e2c170] hover:bg-[#c9a24b]/15 disabled:opacity-35 min-h-[44px]"
              >
                {lang === 'ar' ? 'تنفيذ أمر نقل القوات' : 'Execute Troop Transfer'}
              </button>
            </div>
          </div>

          {/* Active Bases Detailed Table */}
          <div className="overflow-x-auto rounded-xl border border-white/10 bg-[#131c26]">
            <table className="w-full text-sm">
              <thead className="border-b border-white/10 text-xs text-[#8e9dac]">
                <tr>
                  <th className="text-start py-3 px-4">{lang === 'ar' ? 'القاعدة والبنية' : 'Base & Infra'}</th>
                  <th className="text-start py-3 px-4">{lang === 'ar' ? 'المضيف' : 'Host'}</th>
                  <th className="text-start py-3 px-4">{lang === 'ar' ? 'المستوى/النوع' : 'Tier/Type'}</th>
                  <th className="text-start py-3 px-4">{lang === 'ar' ? 'القوات' : 'Troops'}</th>
                  <th className="text-start py-3 px-4">{lang === 'ar' ? 'الإمداد / المدى' : 'Supply / Reach'}</th>
                  <th className="text-start py-3 px-4">{lang === 'ar' ? 'التشغيل / الإيجار' : 'Upkeep / Rent'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/6">
                {bases.map((b) => {
                  const host = state.countries[b.hostCountryId];
                  const supplyPct = b.supplyLinesPct ?? (b.isOverseas ? 78 : 100);
                  return (
                    <tr key={b.id}>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-[#f0f3f7]">{lang === 'ar' ? b.nameAr : b.nameEn}</div>
                        {(b.infraNoteAr || b.infraNoteEn) && (
                          <div className="text-[10.5px] text-[#7f8ea0] mt-0.5">{lang === 'ar' ? b.infraNoteAr : b.infraNoteEn}</div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs text-[#b4c0cd]">
                        <div>{host?.flag} {lang === 'ar' ? host?.nameAr : host?.nameEn}</div>
                        {b.isOverseas && (
                          <div className="text-[10.5px] text-[#8e9dac] num">
                            {lang === 'ar' ? `قبول المضيف: ${b.hostApprovalPct ?? 75}%` : `Host approval: ${b.hostApprovalPct ?? 75}%`}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs text-[#98a6b5] whitespace-nowrap">
                        T{b.tier ?? 2} · {branchLabel(b.type)}
                      </td>
                      <td className="py-3 px-4 num font-semibold text-[#c9a24b]">{b.troopsK}K</td>
                      <td className="py-3 px-4 num text-xs">
                        <div className={supplyPct >= 80 ? 'text-[#2ca372]' : supplyPct >= 60 ? 'text-[#d6942a]' : 'text-[#cf4a4a]'}>
                          {supplyPct}%
                        </div>
                        <div className="text-[10.5px] text-[#8e9dac]">{b.reachKm ?? 800} km</div>
                      </td>
                      <td className="py-3 px-4 num text-xs text-[#98a6b5] whitespace-nowrap">
                        <div>${b.monthlyCostM}M/mo</div>
                        {b.annualRentB ? <div className="text-[10.5px] text-[#e2c170]">+${b.annualRentB}B/yr</div> : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
        );
      })()}

      {/* Joint Military Exercises */}
      {tab === 'exercises' && (() => {
        const fuelCostM = exBranch === 'combined' ? 240 : exBranch === 'air' ? 210 : exBranch === 'naval' ? 220 : 120;
        const ammoCostM = exBranch === 'combined' ? 260 : exBranch === 'land' ? 140 : exBranch === 'air' ? 150 : 170;
        const logisticsCostM = exBranch === 'combined' ? 150 : exBranch === 'naval' ? 110 : 90;
        const exCostB = Number(((fuelCostM + ammoCostM + logisticsCostM) / 1000).toFixed(2));
        const exDays = exBranch === 'combined' ? 21 : exBranch === 'naval' ? 16 : 12;
        const exAfterB = Number(Math.max(0, c.economy.treasuryB - exCostB).toFixed(2));
        const canAffordEx = c.economy.treasuryB >= exCostB;
        return (
        <div className="space-y-4">
          <div className="rounded-xl border border-white/10 bg-[#131c26] p-5 space-y-4">
            <h2 className="text-sm font-bold text-[#f5f7fa]">
              {lang === 'ar' ? 'تنظيم مناورات وتدريبات مشتركة (تفصيل التكلفة والعمليات)' : 'Launch Joint Military Exercise (Itemized Breakdown)'}
            </h2>
            <div className="grid sm:grid-cols-3 gap-3 text-xs">
              <select
                value={exPartner}
                onChange={(e) => setExPartner(e.target.value)}
                className="rounded-lg border border-white/12 bg-[#0c1219] px-3 py-2 text-[#f0f3f7] min-h-[44px]"
              >
                {foreignCountries.map((fc) => (
                  <option key={fc.id} value={fc.id}>
                    {fc.flag} {lang === 'ar' ? `${fc.nameAr} (علاقة ${state.relations[c.id]?.[fc.id] ?? 0})` : `${fc.nameEn} (Rel ${state.relations[c.id]?.[fc.id] ?? 0})`}
                  </option>
                ))}
              </select>
              <select
                value={exBranch}
                onChange={(e) => setExBranch(e.target.value as typeof exBranch)}
                className="rounded-lg border border-white/12 bg-[#0c1219] px-3 py-2 text-[#f0f3f7] min-h-[44px]"
              >
                <option value="land">{lang === 'ar' ? 'برية — درع البر ($0.35B · 12 يوم)' : 'Land — Iron Shield ($0.35B · 12d)'}</option>
                <option value="air">{lang === 'ar' ? 'جوية — نسور السماء ($0.45B · 12 يوم)' : 'Air — Sky Eagles ($0.45B · 12d)'}</option>
                <option value="naval">{lang === 'ar' ? 'بحرية — موجة الردع ($0.50B · 16 يوم)' : 'Naval — Deterrence Tide ($0.50B · 16d)'}</option>
                <option value="combined">{lang === 'ar' ? 'مشتركة — النجم الساطع ($0.65B · 21 يوم)' : 'Combined — Bright Horizon ($0.65B · 21d)'}</option>
              </select>
              <button
                onClick={() => {
                  const res = runJointExercise(state, exPartner, exBranch);
                  if (res.ok) {
                    playSound(exBranch === 'air' ? 'jet' : exBranch === 'naval' ? 'naval_horn' : 'exercise');
                    onUpdateState(() => res.state);
                  } else {
                    playSound('error');
                  }
                  showResult(res.ok, res.msgAr, res.msgEn);
                }}
                disabled={!canAffordEx}
                className="rounded-lg bg-[#c9a24b] px-4 py-2 text-xs font-bold text-[#0c1219] hover:bg-[#e2c170] disabled:opacity-35 min-h-[44px] active:scale-[0.98] transition"
              >
                {lang === 'ar' ? `إطلاق المناورة (-$${exCostB.toFixed(2)}B)` : `Run Exercise (-$${exCostB.toFixed(2)}B)`}
              </button>
            </div>

            <div className="grid sm:grid-cols-4 gap-2 text-[11px] num bg-[#0c1219]/85 border border-white/8 rounded-lg p-3 text-[#c5d0dc]">
              <div><span className="text-[#7f8ea0]">{lang === 'ar' ? 'وقود:' : 'Fuel:'}</span> ${fuelCostM}M</div>
              <div><span className="text-[#7f8ea0]">{lang === 'ar' ? 'ذخيرة:' : 'Ammo:'}</span> ${ammoCostM}M</div>
              <div><span className="text-[#7f8ea0]">{lang === 'ar' ? 'إمداد:' : 'Logistics:'}</span> ${logisticsCostM}M</div>
              <div>
                <span className="text-[#7f8ea0]">{lang === 'ar' ? `${exDays} يوم · متبقٍ:` : `${exDays}d · Left:`}</span>{' '}
                <span className={canAffordEx ? 'text-[#2ca372] font-bold' : 'text-[#cf4a4a] font-bold'}>{formatMoneyB(exAfterB, lang)}</span>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-white/10 bg-[#131c26] p-5">
            <h3 className="text-xs font-bold text-[#c9a24b] mb-3">{lang === 'ar' ? 'سجل المناورات والتدريبات السابقة' : 'Joint Exercise History'}</h3>
            {(m.exercises ?? []).length === 0 ? (
              <p className="text-xs text-[#8e9dac]">{lang === 'ar' ? 'لم تُنفّذ مناورات مشتركة بعد.' : 'No joint exercises recorded yet.'}</p>
            ) : (
              <div className="divide-y divide-white/8 text-xs">
                {(m.exercises ?? []).map((ex) => {
                  const p = state.countries[ex.partnerId];
                  return (
                    <div key={ex.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 py-3">
                      <div>
                        <div className="font-semibold text-[#f0f3f7]">
                          {p?.flag} {lang === 'ar' ? (ex.nameAr ?? `${p?.nameAr} · ${branchLabel(ex.branch)}`) : (ex.nameEn ?? `${p?.nameEn} · ${branchLabel(ex.branch)}`)}
                        </div>
                        <div className="text-[10.5px] num text-[#8e9dac] mt-0.5">
                          {ex.dateLabel} · {ex.durationDays ?? 14} {lang === 'ar' ? 'يوماً' : 'days'}
                          {ex.fuelCostM ? ` · ${lang === 'ar' ? 'وقود' : 'fuel'} $${ex.fuelCostM}M · ${lang === 'ar' ? 'ذخيرة' : 'ammo'} $${ex.ammoCostM}M · ${lang === 'ar' ? 'إمداد' : 'log'} $${ex.logisticsCostM}M` : ''}
                        </div>
                      </div>
                      <div className="num text-[#2ca372] whitespace-nowrap font-medium">
                        ${ex.costB}B · +{ex.readinessGain} {lang === 'ar' ? 'جاهزية' : 'ready'} · +{ex.interoperabilityGain ?? 5} {lang === 'ar' ? 'توافق' : 'interop'} · +{ex.relationGain} {lang === 'ar' ? 'علاقة' : 'rel'}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
        );
      })()}

      {/* Military Pacts */}
      {tab === 'pacts' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-white/10 bg-[#131c26] p-5 space-y-4">
            <h2 className="text-sm font-bold text-[#f5f7fa]">
              {lang === 'ar' ? 'اقتراح وتوقيع المواثيق العسكرية والأمنية' : 'Propose Military & Defense Pacts'}
            </h2>
            <div className="grid sm:grid-cols-4 gap-3 text-xs">
              <select
                value={pactPartner}
                onChange={(e) => setPactPartner(e.target.value)}
                className="rounded-lg border border-white/12 bg-[#0c1219] px-3 py-2 text-[#f0f3f7] min-h-[42px]"
              >
                {foreignCountries.map((fc) => (
                  <option key={fc.id} value={fc.id}>
                    {fc.flag} {lang === 'ar' ? `${fc.nameAr} (${state.relations[c.id]?.[fc.id] ?? 0})` : `${fc.nameEn} (${state.relations[c.id]?.[fc.id] ?? 0})`}
                  </option>
                ))}
              </select>
              <select
                value={pactType}
                onChange={(e) => setPactType(e.target.value as typeof pactType)}
                className="rounded-lg border border-white/12 bg-[#0c1219] px-3 py-2 text-[#f0f3f7] min-h-[42px]"
              >
                <option value="non_aggression">{TREATY_META.non_aggression[lang]}</option>
                <option value="defense_coop">{TREATY_META.defense_coop[lang]}</option>
                <option value="mutual_defense">{TREATY_META.mutual_defense[lang]}</option>
              </select>
              <input
                type="number"
                step={0.5}
                min={0}
                max={10}
                value={pactOfferB}
                onChange={(e) => setPactOfferB(Math.max(0, Number(e.target.value)))}
                placeholder={lang === 'ar' ? 'التزام سنوي $B' : 'Annual $B'}
                className="rounded-lg border border-white/12 bg-[#0c1219] px-3 py-2 text-[#f0f3f7] num min-h-[42px]"
              />
              <button
                onClick={() => {
                  const res = proposeMilitaryPact(state, pactPartner, pactType, pactOfferB);
                  playSound(res.ok ? 'peace' : 'error');
                  onUpdateState(() => res.state);
                  showResult(res.ok, res.msgAr, res.msgEn);
                }}
                className="rounded-lg bg-[#c9a24b] px-4 py-2 text-xs font-bold text-[#0c1219] hover:bg-[#e2c170] min-h-[42px]"
              >
                {lang === 'ar' ? 'تقديم الميثاق' : 'Submit Pact'}
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-white/10 bg-[#131c26] p-5 space-y-2">
            <h3 className="text-xs font-bold text-[#c9a24b] mb-2">{lang === 'ar' ? 'المواثيق العسكرية الحالية' : 'Military Treaties Record'}</h3>
            {milTreaties.length === 0 ? (
              <p className="text-xs text-[#8e9dac]">{lang === 'ar' ? 'لا توجد مواثيق عسكرية مبرمة حتى الآن.' : 'No military pacts active yet.'}</p>
            ) : (
              <div className="divide-y divide-white/8 text-xs">
                {milTreaties.map((t) => (
                  <div key={t.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                    <div>
                      <div className="font-semibold text-[#f0f3f7]">{lang === 'ar' ? t.titleAr : t.titleEn}</div>
                      <div className="text-[#8e9dac] mt-0.5">{t.counterNote ?? (lang === 'ar' ? t.termsAr : t.termsEn)}</div>
                    </div>
                    <span className={`font-semibold ${t.status === 'active' ? 'text-[#2ca372]' : t.status === 'rejected' ? 'text-[#cf4a4a]' : 'text-[#d6942a]'}`}>
                      {t.status} · {t.remainingMonths}m
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Naval Fleet Deployment at Sea */}
      {tab === 'fleets' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-white/10 bg-[#131c26] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-[#f5f7fa]">
                {lang === 'ar' ? 'نشر الأساطيل البحرية في الممرات والمحيطات' : 'Deploy Naval Fleets to Strategic Seas'}
              </h2>
              <span className="text-xs num text-[#c9a24b]">
                {lang === 'ar' ? `السفن المتاحة للنشر: ${availableShips} / ${totalShips}` : `Available Vessels: ${availableShips} / ${totalShips}`}
              </span>
            </div>
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <input
                value={fleetName}
                onChange={(e) => setFleetName(e.target.value)}
                placeholder={lang === 'ar' ? 'اسم الأسطول (اختياري)' : 'Fleet name (optional)'}
                className="rounded-lg border border-white/12 bg-[#0c1219] px-3 py-2 text-[#f0f3f7] min-h-[40px]"
              />
              <select
                value={fleetZone}
                onChange={(e) => setFleetZone(e.target.value as SeaZoneId)}
                className="rounded-lg border border-white/12 bg-[#0c1219] px-3 py-2 text-[#f0f3f7] min-h-[40px]"
              >
                {SEA_ZONES.map((z) => (
                  <option key={z.id} value={z.id}>
                    {lang === 'ar' ? z.nameAr : z.nameEn}
                  </option>
                ))}
              </select>
              <select
                value={fleetMission}
                onChange={(e) => setFleetMission(e.target.value as typeof fleetMission)}
                className="rounded-lg border border-white/12 bg-[#0c1219] px-3 py-2 text-[#f0f3f7] min-h-[40px]"
              >
                <option value="patrol">{missionLabel('patrol')}</option>
                <option value="escort">{missionLabel('escort')}</option>
                <option value="deterrence">{missionLabel('deterrence')}</option>
                <option value="blockade">{missionLabel('blockade')}</option>
              </select>
              <input
                type="number"
                min={1}
                max={Math.max(1, availableShips)}
                value={fleetShips}
                onChange={(e) => setFleetShips(Math.max(1, Math.min(Math.max(1, availableShips), Number(e.target.value))))}
                className="rounded-lg border border-white/12 bg-[#0c1219] px-3 py-2 text-[#f0f3f7] num min-h-[40px]"
              />
            </div>
            <button
              onClick={() => {
                const res = deployNavalFleet(state, {
                  nameAr: fleetName,
                  nameEn: fleetName,
                  seaZoneId: fleetZone,
                  shipsCount: fleetShips,
                  mission: fleetMission,
                });
                if (res.ok) {
                  playSound('naval_horn');
                  onUpdateState(() => res.state);
                  setFleetName('');
                } else {
                  playSound('error');
                }
                showResult(res.ok, res.msgAr, res.msgEn);
              }}
              disabled={availableShips < 1}
              className="rounded-lg bg-[#c9a24b] px-5 py-2.5 text-xs font-bold text-[#0c1219] hover:bg-[#e2c170] disabled:opacity-35 min-h-[42px]"
            >
              {lang === 'ar' ? 'إرسال الأسطول إلى المنطقة البحرية' : 'Deploy Fleet to Sea Zone'}
            </button>
          </div>

          <div className="grid md:grid-cols-2 gap-3">
            {(m.fleets ?? []).length === 0 ? (
              <div className="md:col-span-2 rounded-xl border border-white/10 bg-[#131c26] p-6 text-center text-xs text-[#8e9dac]">
                {lang === 'ar' ? 'لا توجد أساطيل منتشرة في البحار حالياً. تظهر الأساطيل المنشورة مباشرة على الخريطة العالمية.' : 'No active sea deployments. Deployed fleets appear live on the World Map.'}
              </div>
            ) : (
              (m.fleets ?? []).map((f) => {
                const z = SEA_ZONES.find((s) => s.id === f.seaZoneId);
                return (
                  <div key={f.id} className="rounded-xl border border-white/10 bg-[#131c26] p-4 flex items-center justify-between gap-3">
                    <div className="space-y-1 text-xs">
                      <div className="text-sm font-bold text-[#f0f3f7]">{lang === 'ar' ? f.nameAr : f.nameEn}</div>
                      <div className="text-[#c9a24b]">{lang === 'ar' ? z?.nameAr : z?.nameEn} · {missionLabel(f.mission)}</div>
                      <div className="text-[#8e9dac] num">{f.shipsCount} {lang === 'ar' ? 'سفن' : 'ships'} · {lang === 'ar' ? 'قوة' : 'pwr'} {f.combatPower} · ${f.monthlyCostM}M/mo</div>
                    </div>
                    <button
                      onClick={() => {
                        const res = recallNavalFleet(state, f.id);
                        if (res.ok) onUpdateState(() => res.state);
                        showResult(res.ok, res.msgAr, res.msgEn);
                      }}
                      className="rounded-lg border border-white/15 px-3 py-2 text-xs text-[#e6ebf0] hover:bg-white/6 min-h-[38px] whitespace-nowrap"
                    >
                      {lang === 'ar' ? 'استدعاء' : 'Recall'}
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {tab === 'conflicts' && (
        <div className="space-y-4">
          {c.unSanctions?.active && (
            <div className="rounded-xl border border-[#cf4a4a]/45 bg-[#cf4a4a]/12 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5 text-xs">
                <div className="font-bold text-[#f7a8a8]">
                  {lang === 'ar'
                    ? `عقوبات الأمم المتحدة نشطة — المستوى ${c.unSanctions.level}/3`
                    : `UN Sanctions Active — Level ${c.unSanctions.level}/3`}
                </div>
                <p className="text-[#e6baba]">
                  {lang === 'ar' ? c.unSanctions.reasonAr : c.unSanctions.reasonEn}
                </p>
              </div>
              <button
                onClick={() => {
                  const res = appealUnSanctions(state);
                  playSound(res.ok ? 'peace' : 'error');
                  if (res.ok) onUpdateState(() => res.state);
                  showResult(res.ok, res.msgAr, res.msgEn);
                }}
                className="rounded-lg border border-[#f2d080]/50 bg-[#0c1219]/80 px-3.5 py-2 text-xs font-semibold text-[#f2d080] hover:bg-white/10 min-h-[42px] whitespace-nowrap shrink-0"
              >
                {lang === 'ar' ? 'تسوية ورفع العقوبات' : 'Appeal & Lift Sanctions'}
              </button>
            </div>
          )}

          {myConflicts.length === 0 ? (
            <div className="rounded-xl border border-white/10 bg-[#131c26] p-8 text-center text-sm text-[#8e9dac]">
              {lang === 'ar'
                ? 'دولتك في حالة سلام حالياً. يمكنك إدارة الأزمات من الخريطة العالمية.'
                : 'Your nation is currently at peace. Crises and conflicts can be initiated from the World Map.'}
            </div>
          ) : (
            myConflicts.map((cf) => {
              const otherId = cf.attackerId === c.id ? cf.defenderId : cf.attackerId;
              const other = state.countries[otherId];
              const isAttacker = cf.attackerId === c.id;
              const playerFrontPct = isAttacker ? cf.frontControlPct : Number((100 - cf.frontControlPct).toFixed(1));
              const canClaimVictory =
                cf.status === 'active_war' &&
                (cf.victoryPendingFor === c.id || playerFrontPct >= 68);
              const unLabel =
                cf.unMandateStatus === 'authorized'
                  ? (lang === 'ar' ? 'تفويض أممي ✓' : 'UN Authorized ✓')
                  : cf.unMandateStatus === 'condemned'
                  ? (lang === 'ar' ? `إدانة أممية (تصعيد ${cf.unEscalationMonths ?? 0}/6)` : `UN Condemned (Escalation ${cf.unEscalationMonths ?? 0}/6)`)
                  : null;
              return (
                <div key={cf.id} className="rounded-xl border border-white/10 bg-[#131c26] p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="text-base font-bold text-[#f5f7fa]">
                        {c.flag} {lang === 'ar' ? c.nameAr : c.nameEn} × {other?.flag} {lang === 'ar' ? other?.nameAr : other?.nameEn}
                      </h3>
                      <p className="text-xs text-[#98a6b5] mt-0.5 flex flex-wrap items-center gap-2">
                        <span>{cf.status} · {cf.terrain} · {cf.weather}</span>
                        {unLabel && (
                          <span className={cf.unMandateStatus === 'authorized' ? 'text-[#2ca372] font-semibold' : 'text-[#cf4a4a] font-semibold'}>
                            · {unLabel}
                          </span>
                        )}
                      </p>
                    </div>
                    {cf.status !== 'peace' && (
                      <div className="flex gap-2">
                        <button
                          onClick={() => {
                            playSound('confirm');
                            onUpdateState((prev) => createPeaceTreatyForConflict(prev, cf.id, true));
                          }}
                          className="rounded-lg border border-white/15 px-3 py-2 text-xs text-[#e6ebf0] hover:bg-white/6 min-h-[40px]"
                        >
                          {lang === 'ar' ? 'وقف إطلاق نار' : 'Ceasefire'}
                        </button>
                        <button
                          onClick={() => {
                            playSound('peace');
                            onUpdateState((prev) => createPeaceTreatyForConflict(prev, cf.id, false));
                          }}
                          className="rounded-lg bg-[#2ca372] px-3 py-2 text-xs font-semibold text-white min-h-[40px]"
                        >
                          {lang === 'ar' ? 'معاهدة سلام' : 'Peace Treaty'}
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Victory Control Mode Selector */}
                  {canClaimVictory && (
                    <div className="rounded-xl border border-[#c9a24b]/55 bg-[#0c1219]/92 p-4 space-y-3">
                      <div>
                        <h4 className="text-sm font-bold text-[#f2d080]">
                          {lang === 'ar'
                            ? `انتصار ميداني (${playerFrontPct}%) — اختر طريقة السيطرة على ${other?.nameAr}`
                            : `Dominance Achieved (${playerFrontPct}%) — Choose Control Over ${other?.nameEn}`}
                        </h4>
                        <p className="text-[11px] text-[#98a6b5] mt-0.5">
                          {lang === 'ar'
                            ? 'يحدد الفائز مصير الدولة المهزومة: الضم الكامل، أو الاستيلاء على الحكم، أو الموارد، أو التعويضات.'
                            : 'Select how you wish to assert control over the defeated nation.'}
                        </p>
                      </div>
                      <div className="grid sm:grid-cols-2 gap-2.5">
                        {([
                          {
                            mode: 'full_annexation',
                            ar: 'الاستيلاء على الدولة (ضم كامل)',
                            en: 'Full Annexation',
                            descAr: '+35% ناتج محلي · +60% موارد · +50% خزينة · -14 علاقات دولية',
                            descEn: '+35% GDP · +60% resources · +50% treasury · -14 global rel',
                          },
                          {
                            mode: 'regime_change',
                            ar: 'الاستيلاء على الحكم (حكومة موالية)',
                            en: 'Regime Change (Puppet)',
                            descAr: 'تحالف دفاعي · علاقة +82 · تحويل 12% إيرادات سنوياً · -6 علاقات',
                            descEn: 'Defense pact · +82 rel · 12% revenue tribute · -6 global rel',
                          },
                          {
                            mode: 'resource_seizure',
                            ar: 'الاستيلاء على الموارد والثروات',
                            en: 'Resource Seizure',
                            descAr: 'تحويل 50% من النفط والغاز والمعادن الاستراتيجية · -9 علاقات',
                            descEn: '50% oil, gas & strategic mineral output redirected · -9 rel',
                          },
                          {
                            mode: 'reparations_withdrawal',
                            ar: 'انسحاب مقابل تعويضات حرب',
                            en: 'Reparations & Withdrawal',
                            descAr: 'تعويض مالي فوري + رفع العقوبات الأممية المخففة · +4 علاقات',
                            descEn: 'Cash reparations + eases UN penalties · +4 global rel',
                          },
                        ] as const).map((opt) => (
                          <button
                            key={opt.mode}
                            onClick={() => {
                              const res = applyVictoryControl(state, cf.id, opt.mode);
                              playSound(res.ok ? 'peace' : 'error');
                              if (res.ok) onUpdateState(() => res.state);
                              showResult(res.ok, res.msgAr, res.msgEn);
                            }}
                            className="text-start rounded-lg border border-white/12 bg-[#131c26] p-3 hover:border-[#c9a24b] hover:bg-[#1a2634] transition min-h-[68px] active:scale-[0.98]"
                          >
                            <div className="text-xs font-bold text-[#f5f7fa]">{lang === 'ar' ? opt.ar : opt.en}</div>
                            <div className="text-[10.5px] text-[#b4c0cd] mt-1 num">{lang === 'ar' ? opt.descAr : opt.descEn}</div>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {cf.status === 'peace' && cf.controlOutcome && (
                    <div className="rounded-lg border border-[#2ca372]/35 bg-[#2ca372]/10 px-3 py-2 text-xs text-[#7fe6bc]">
                      {lang === 'ar'
                        ? `النتيجة المعتمدة: ${
                            cf.controlOutcome === 'full_annexation' ? 'ضم وسيطرة كاملة'
                            : cf.controlOutcome === 'regime_change' ? 'تغيير الحكم وتنصيب حكومة موالية'
                            : cf.controlOutcome === 'resource_seizure' ? 'الاستيلاء على الموارد الطبيعية'
                            : 'انسحاب مقابل تعويضات حرب'
                          }`
                        : `Settled Outcome: ${cf.controlOutcome.replace(/_/g, ' ')}`}
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <div className="flex justify-between text-xs text-[#b4c0cd] num">
                      <span>{lang === 'ar' ? 'السيطرة الميدانية لصالحنا' : 'Our Front Control'}</span>
                      <span>{playerFrontPct}%</span>
                    </div>
                    <BarMeter value={playerFrontPct} color={playerFrontPct >= 68 ? '#2ca372' : '#c9a24b'} />
                  </div>
                  <div className="grid sm:grid-cols-3 gap-3 text-xs num text-[#98a6b5]">
                    <div>{lang === 'ar' ? 'خسائرنا:' : 'Our Losses:'} {isAttacker ? cf.attackerLosses : cf.defenderLosses}</div>
                    <div>{lang === 'ar' ? 'التكلفة:' : 'War Cost:'} ${isAttacker ? cf.attackerCostB : cf.defenderCostB}B</div>
                    <div>{lang === 'ar' ? 'الإمداد:' : 'Supply:'} {Math.round(isAttacker ? cf.supplyLevelAttacker : cf.supplyLevelDefender)}%</div>
                  </div>
                  <div className="border-t border-white/8 pt-3 space-y-1 text-xs text-[#b4c0cd]">
                    {cf.log.slice(0, 4).map((l, idx) => (
                      <div key={idx}>{lang === 'ar' ? l.textAr : l.textEn}</div>
                    ))}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}
      {/* Foreign Financial Aid, Weapon Donations & Triangular Proxy Arms Financing */}
      {tab === 'aid' && (() => {
        const proxyCat = EQUIPMENT_CATALOG.find((e) => e.id === proxyEqId) ?? EQUIPMENT_CATALOG[0];
        const proxyEstB = Number((((proxyCat?.unitCostM ?? 50) * proxyQty * 1.15) / 1000).toFixed(2));
        const proxyMaintB = Number((((proxyCat?.monthlyOpCostM ?? 0.5) * proxyQty) / 1000).toFixed(3));
        const activeSponsored = m.sponsoredDeals ?? [];
        const donUnit = m.equipment.find((u) => u.id === donEqId) ?? m.equipment[0];
        return (
          <div className="space-y-5">
            <div className="grid lg:grid-cols-2 gap-4">
              {/* Direct Financial Aid */}
              <div className="rounded-xl border border-white/10 bg-[#131c26] p-5 space-y-3">
                <div className="flex items-center gap-2 text-sm font-bold text-[#f5f7fa]">
                  <Coins className="w-4 h-4 text-[#c9a24b]" />
                  <span>{lang === 'ar' ? 'إرسال مساعدات مالية مباشرة' : 'Send Direct Financial Aid'}</span>
                </div>
                <select
                  value={aidRecipient}
                  onChange={(e) => setAidRecipient(e.target.value)}
                  className="w-full rounded-lg border border-white/12 bg-[#0c1219] px-3 py-2.5 text-sm text-[#f5f7fa] min-h-[42px]"
                >
                  {foreignCountries.map((fc) => (
                    <option key={fc.id} value={fc.id}>
                      {fc.flag} {lang === 'ar' ? fc.nameAr : fc.nameEn}
                    </option>
                  ))}
                </select>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={0.5}
                    max={100}
                    step={0.5}
                    value={aidAmountB}
                    onChange={(e) => setAidAmountB(Number(e.target.value))}
                    className="flex-1 rounded-lg border border-white/12 bg-[#0c1219] px-3 py-2.5 text-sm num font-bold text-[#e2c170] min-h-[42px]"
                  />
                  <button
                    onClick={() => {
                      const res = sendFinancialAid(state, aidRecipient, aidAmountB);
                      if (res.ok) { playSound('peace'); onUpdateState(() => res.state); } else { playSound('error'); }
                      showResult(res.ok, res.msgAr, res.msgEn);
                    }}
                    className="rounded-lg bg-[#c9a24b] px-4 py-2.5 text-xs font-bold text-[#0c1219] hover:bg-[#e2c170] whitespace-nowrap min-h-[42px]"
                  >
                    {lang === 'ar' ? `تحويل $${aidAmountB}B` : `Send $${aidAmountB}B`}
                  </button>
                </div>
              </div>

              {/* Donate Weapons from Inventory */}
              <div className="rounded-xl border border-white/10 bg-[#131c26] p-5 space-y-3">
                <div className="flex items-center gap-2 text-sm font-bold text-[#f5f7fa]">
                  <Shield className="w-4 h-4 text-[#2ca372]" />
                  <span>{lang === 'ar' ? 'إرسال أسلحة من المخزون كدعم لوجستي' : 'Donate Weapons from Inventory'}</span>
                </div>
                <select
                  value={donRecipient}
                  onChange={(e) => setDonRecipient(e.target.value)}
                  className="w-full rounded-lg border border-white/12 bg-[#0c1219] px-3 py-2.5 text-sm text-[#f5f7fa] min-h-[42px]"
                >
                  {foreignCountries.map((fc) => (
                    <option key={fc.id} value={fc.id}>
                      {fc.flag} {lang === 'ar' ? fc.nameAr : fc.nameEn}
                    </option>
                  ))}
                </select>
                <div className="grid grid-cols-3 gap-2">
                  <select
                    value={donUnit?.id ?? ''}
                    onChange={(e) => setDonEqId(e.target.value)}
                    className="col-span-2 rounded-lg border border-white/12 bg-[#0c1219] px-3 py-2.5 text-xs text-[#f5f7fa] min-h-[42px]"
                  >
                    {m.equipment.map((u) => (
                      <option key={u.id} value={u.id}>{u.name} ({u.quantity})</option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={1}
                    max={donUnit?.quantity ?? 1}
                    value={donQty}
                    onChange={(e) => setDonQty(Number(e.target.value))}
                    className="rounded-lg border border-white/12 bg-[#0c1219] px-2.5 py-2.5 text-xs num font-bold text-[#f5f7fa] min-h-[42px]"
                  />
                </div>
                <button
                  disabled={!donUnit}
                  onClick={() => {
                    if (!donUnit) return;
                    const res = donateWeaponsToCountry(state, donRecipient, donUnit.id, donQty);
                    if (res.ok) { playSound('arms_order'); onUpdateState(() => res.state); } else { playSound('error'); }
                    showResult(res.ok, res.msgAr, res.msgEn);
                  }}
                  className="w-full rounded-lg bg-[#2ca372] px-4 py-2.5 text-xs font-bold text-[#0c1219] hover:bg-[#3cc088] disabled:opacity-40 min-h-[42px]"
                >
                  {lang === 'ar' ? 'إرسال شحنة الأسلحة فوراً' : 'Transfer Weapons Now'}
                </button>
              </div>
            </div>

            {/* Triangular Proxy Arms Financing */}
            <div className="rounded-xl border border-[#c9a24b]/35 bg-[#131c26] p-5 space-y-4">
              <div>
                <h2 className="text-base font-bold text-[#f5f7fa]">
                  {lang === 'ar' ? 'تمويل شراء أسلحة لدولة ثالثة (صفقة ثلاثية)' : 'Triangular Proxy Arms Financing'}
                </h2>
                <p className="text-xs text-[#98a6b5] mt-0.5">
                  {lang === 'ar'
                    ? 'مثال: تشتري دولتك أسلحة من الصين وتُسلّم مباشرة للأردن بينما تتكفل بالتكلفة والصيانة والدعم المالي الشهري.'
                    : 'Buy weapons from a supplier (e.g., China) delivered directly to an ally (e.g., Jordan) while covering cost, maintenance & aid.'}
                </p>
              </div>
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] text-[#98a6b5] mb-1">{lang === 'ar' ? 'الدولة المورّدة' : 'Supplier'}</label>
                  <select
                    value={proxySupplier}
                    onChange={(e) => setProxySupplier(e.target.value)}
                    className="w-full rounded-lg border border-white/12 bg-[#0c1219] px-3 py-2 text-xs text-[#f5f7fa] min-h-[42px]"
                  >
                    {foreignCountries.map((fc) => (
                      <option key={fc.id} value={fc.id}>{fc.flag} {lang === 'ar' ? fc.nameAr : fc.nameEn}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-[#98a6b5] mb-1">{lang === 'ar' ? 'الدولة المستفيدة' : 'Recipient Ally'}</label>
                  <select
                    value={proxyRecipient}
                    onChange={(e) => setProxyRecipient(e.target.value)}
                    className="w-full rounded-lg border border-white/12 bg-[#0c1219] px-3 py-2 text-xs text-[#f5f7fa] min-h-[42px]"
                  >
                    {foreignCountries.map((fc) => (
                      <option key={fc.id} value={fc.id}>{fc.flag} {lang === 'ar' ? fc.nameAr : fc.nameEn}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-[#98a6b5] mb-1">{lang === 'ar' ? 'السلاح' : 'Weapon System'}</label>
                  <select
                    value={proxyEqId}
                    onChange={(e) => setProxyEqId(e.target.value)}
                    className="w-full rounded-lg border border-white/12 bg-[#0c1219] px-3 py-2 text-xs text-[#f5f7fa] min-h-[42px]"
                  >
                    {EQUIPMENT_CATALOG.filter((e) => e.manufacturerCountry !== 'Domestic').map((eq) => (
                      <option key={eq.id} value={eq.id}>{eq.name} (${eq.unitCostM}M)</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-[#98a6b5] mb-1">{lang === 'ar' ? 'الكمية' : 'Quantity'}</label>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={proxyQty}
                    onChange={(e) => setProxyQty(Number(e.target.value))}
                    className="w-full rounded-lg border border-white/12 bg-[#0c1219] px-3 py-2 text-xs num font-bold text-[#f5f7fa] min-h-[42px]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[#98a6b5] mb-1">{lang === 'ar' ? 'دعم مالي شهري ($B)' : 'Monthly Aid ($B)'}</label>
                  <input
                    type="number"
                    min={0}
                    max={20}
                    step={0.1}
                    value={proxyMonthlyAidB}
                    onChange={(e) => setProxyMonthlyAidB(Number(e.target.value))}
                    className="w-full rounded-lg border border-white/12 bg-[#0c1219] px-3 py-2 text-xs num font-bold text-[#6fe0b0] min-h-[42px]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[#98a6b5] mb-1">{lang === 'ar' ? 'مدة الرعاية (شهر)' : 'Sponsorship (mo)'}</label>
                  <input
                    type="number"
                    min={6}
                    max={60}
                    value={proxyDurationM}
                    onChange={(e) => setProxyDurationM(Number(e.target.value))}
                    className="w-full rounded-lg border border-white/12 bg-[#0c1219] px-3 py-2 text-xs num font-bold text-[#f5f7fa] min-h-[42px]"
                  />
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/8 text-xs num">
                <div className="text-[#98a6b5]">
                  {lang === 'ar'
                    ? `التكلفة التقديرية الآن: $${proxyEstB.toFixed(2)}B · صيانة شهرية: $${proxyMaintB.toFixed(3)}B + دعم $${proxyMonthlyAidB}B`
                    : `Upfront Cost: ~$${proxyEstB.toFixed(2)}B · Monthly Maint: $${proxyMaintB.toFixed(3)}B + Aid $${proxyMonthlyAidB}B`}
                </div>
                <button
                  onClick={() => {
                    const res = fundTriangularArmsDeal(state, {
                      supplierId: proxySupplier,
                      recipientId: proxyRecipient,
                      equipmentId: proxyEqId,
                      quantity: proxyQty,
                      monthlyAidB: proxyMonthlyAidB,
                      durationMonths: proxyDurationM,
                    });
                    if (res.ok) { playSound('arms_order'); onUpdateState(() => res.state); } else { playSound('error'); }
                    showResult(res.ok, res.msgAr, res.msgEn);
                  }}
                  className="rounded-lg bg-[#c9a24b] px-5 py-2.5 text-xs font-bold text-[#0c1219] hover:bg-[#e2c170] min-h-[44px]"
                >
                  {lang === 'ar' ? 'تفعيل الصفقة الثلاثية' : 'Activate Proxy Deal'}
                </button>
              </div>
            </div>

            {/* Active Sponsored Deals List */}
            {activeSponsored.length > 0 && (
              <div className="rounded-xl border border-white/10 bg-[#131c26] p-4 space-y-2.5">
                <h3 className="text-xs font-bold text-[#c9a24b]">
                  {lang === 'ar' ? 'الصفقات الثلاثية الممولة (الصيانة والدعم)' : 'Active Sponsored Deals'}
                </h3>
                <div className="divide-y divide-white/8">
                  {activeSponsored.map((d) => {
                    const rec = state.countries[d.recipientId];
                    return (
                      <div key={d.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div>
                          <div className="font-semibold text-[#f0f3f7]">
                            {d.quantity} × {d.weaponName} ← {rec?.flag} {lang === 'ar' ? rec?.nameAr : rec?.nameEn}
                          </div>
                          <div className="text-[11px] text-[#8e9dac]">
                            {lang === 'ar' ? `المورّد: ${d.supplierNameAr}` : `Supplier: ${d.supplierNameEn}`} · {d.elapsedMonths}/{d.durationMonths} {lang === 'ar' ? 'شهر' : 'mo'}
                          </div>
                        </div>
                        <div className="num text-end">
                          <div className="font-bold text-[#e2c170]">${(d.monthlyMaintenanceB + d.monthlyAidB).toFixed(2)}B/{lang === 'ar' ? 'ش' : 'mo'}</div>
                          <div className={`text-[10.5px] ${d.active ? 'text-[#6fe0b0]' : 'text-[#8e9dac]'}`}>
                            {d.active ? (lang === 'ar' ? 'نشط' : 'Active') : (lang === 'ar' ? 'مكتمل/متوقف' : 'Ended')}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        );
      })()}
    </div>
  );
};
