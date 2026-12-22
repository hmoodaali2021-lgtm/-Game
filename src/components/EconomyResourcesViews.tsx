import React, { useState } from 'react';
import { RESOURCE_FACTORY_BLUEPRINTS } from '../data/strategicData';
import { getCompanyArchetype, getFactoryImageUrl, getSectorCategoryLabel } from '../data/industryImages';
import { formatMoneyB, formatPopM, RESOURCE_META } from '../data/translations';
import {
  buildResourceFactory,
  getEffectiveDebtRatePct,
  getIndustryInvestmentNeedB,
  getResourceInvestmentNeedB,
  investInIndustrySector,
  investInResourceSector,
  recalcCountryBudget,
  setCentralBankRate,
  toggleAutoTrade,
} from '../engine/simulation';
import type { GameState, ResourceKey } from '../types/game';
import { playSound } from '../services/soundEngine';
import { BarMeter, MiniLineChart } from './MiniChart';

interface ViewProps {
  state: GameState;
  onUpdateState: (updater: (prev: GameState) => GameState) => void;
}

export const EconomyView: React.FC<ViewProps> = ({ state, onUpdateState }) => {
  const lang = state.language;
  const c = state.countries[state.playerCountryId];
  const e = c.economy;
  const debtRatio = (e.debtB / Math.max(1, e.gdpB)) * 100;

  const setTax = (field: 'incomeTaxPct' | 'corporateTaxPct' | 'vatPct' | 'tariffPct', val: number) => {
    onUpdateState((prev) => {
      const next = structuredClone(prev);
      const p = next.countries[next.playerCountryId];
      p.economy[field] = val;
      recalcCountryBudget(p, next);
      return next;
    });
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-white/8 pb-4">
        <h1 className="text-2xl font-bold text-[#f5f7fa]">
          {lang === 'ar' ? 'الاقتصاد والمالية العامة' : 'Economy & Public Finance'}
        </h1>
        <p className="text-xs text-[#98a6b5] mt-1">
          {lang === 'ar' ? `العملة: ${c.currencyNameAr} (${c.currencyCode}) · سعر الصرف مقابل الدولار: ${e.exchangeRateToUSD}` : `Currency: ${c.currencyNameEn} (${c.currencyCode}) · FX vs USD: ${e.exchangeRateToUSD}`}
        </p>
      </div>

      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { k: lang === 'ar' ? 'الناتج المحلي الإجمالي' : 'GDP', v: formatMoneyB(e.gdpB, lang), sub: `${e.gdpGrowthPct >= 0 ? '+' : ''}${e.gdpGrowthPct}% ${lang === 'ar' ? 'سنوياً' : 'yr'}` },
          { k: lang === 'ar' ? 'الخزينة والصندوق السيادي' : 'Treasury & SWF', v: formatMoneyB(e.treasuryB, lang), sub: `${lang === 'ar' ? 'سيادي:' : 'SWF:'} ${formatMoneyB(e.sovereignFundB ?? 0, lang)} · ${lang === 'ar' ? 'عملات:' : 'FX:'} ${formatMoneyB(e.currencyReservesB, lang)}` },
          { k: lang === 'ar' ? 'الدين العام' : 'Public Debt', v: formatMoneyB(e.debtB, lang), sub: `${debtRatio.toFixed(1)}% ${lang === 'ar' ? 'من الناتج' : 'of GDP'} · ${e.interestRatePct}%` },
          { k: lang === 'ar' ? 'الميزان الشهري' : 'Monthly Fiscal Balance', v: `${e.monthlyBalanceB >= 0 ? '+' : ''}${formatMoneyB(e.monthlyBalanceB, lang)}`, sub: `${lang === 'ar' ? 'التضخم:' : 'Inflation:'} ${e.inflationPct}%` },
        ].map((item) => (
          <div key={item.k} className="rounded-xl border border-white/10 bg-[#131c26] p-4">
            <div className="text-xs text-[#8e9dac]">{item.k}</div>
            <div className="text-xl font-bold text-[#f5f7fa] num mt-1">{item.v}</div>
            <div className="text-xs text-[#98a6b5] num mt-1">{item.sub}</div>
          </div>
        ))}
      </div>

      {/* Charts */}
      <div className="grid lg:grid-cols-2 gap-4">
        <div className="rounded-xl border border-white/10 bg-[#131c26] p-5">
          <h2 className="text-sm font-bold text-[#f5f7fa] mb-3">{lang === 'ar' ? 'تطور الناتج المحلي ($ مليار)' : 'GDP Trajectory ($B)'}</h2>
          <MiniLineChart data={e.history.map((h) => ({ label: h.label.slice(5), value: h.gdpB }))} color="#c9a24b" prefix="$" />
        </div>
        <div className="rounded-xl border border-white/10 bg-[#131c26] p-5">
          <h2 className="text-sm font-bold text-[#f5f7fa] mb-3">{lang === 'ar' ? 'السيولة في الخزينة ($ مليار)' : 'Treasury Balance ($B)'}</h2>
          <MiniLineChart data={e.history.map((h) => ({ label: h.label.slice(5), value: h.treasuryB }))} color="#2ca372" prefix="$" />
        </div>
      </div>

      {/* Tax policy & Annual Budget */}
      <div className="grid lg:grid-cols-12 gap-4">
        <div className="lg:col-span-6 rounded-xl border border-white/10 bg-[#131c26] p-5 space-y-4">
          <h2 className="text-sm font-bold text-[#f5f7fa]">{lang === 'ar' ? 'السياسة الضريبية والرسوم' : 'Taxation & Customs'}</h2>
          {([
            ['incomeTaxPct', lang === 'ar' ? 'ضريبة الدخل' : 'Income Tax', 45],
            ['corporateTaxPct', lang === 'ar' ? 'ضريبة الشركات' : 'Corporate Tax', 40],
            ['vatPct', lang === 'ar' ? 'ضريبة القيمة المضافة' : 'VAT', 25],
            ['tariffPct', lang === 'ar' ? 'التعرفة الجمركية' : 'Import Tariffs', 35],
          ] as const).map(([field, label, max]) => (
            <div key={field} className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#c5d0dc]">{label}</span>
                <span className="num text-[#c9a24b] font-semibold">{e[field]}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={max}
                step={1}
                value={e[field]}
                onChange={(ev) => setTax(field, Number(ev.target.value))}
                className="w-full brass-slider"
              />
            </div>
          ))}
          <div className="space-y-1.5 border-t border-white/8 pt-3">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#c5d0dc]">{lang === 'ar' ? 'سعر فائدة البنك المركزي' : 'Central Bank Interest Rate'}</span>
              <span className="num text-[#c9a24b] font-semibold">{e.interestRatePct}%</span>
            </div>
            <input
              type="range"
              min={1}
              max={25}
              step={0.5}
              value={e.interestRatePct}
              onChange={(ev) => onUpdateState((prev) => setCentralBankRate(prev, Number(ev.target.value)))}
              className="w-full brass-slider"
            />
          </div>
          <div className="flex items-center justify-between border-t border-white/8 pt-3">
            <span className="text-xs text-[#c5d0dc]">
              {lang === 'ar' ? 'التجارة التلقائية للمنتجات حسب الحاجة' : 'Auto-Trade Surplus & Deficit'}
            </span>
            <button
              onClick={() => onUpdateState((prev) => toggleAutoTrade(prev))}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold min-h-[36px] ${
                (e.autoTradeEnabled ?? true)
                  ? 'bg-[#2ca372]/20 border border-[#2ca372]/50 text-[#6fe0b0]'
                  : 'border border-white/15 text-[#98a6b5]'
              }`}
            >
              {(e.autoTradeEnabled ?? true) ? (lang === 'ar' ? 'مفعّلة' : 'Enabled') : (lang === 'ar' ? 'متوقفة' : 'Paused')}
            </button>
          </div>
        </div>

        <div className="lg:col-span-6 rounded-xl border border-white/10 bg-[#131c26] p-5 space-y-3">
          <h2 className="text-sm font-bold text-[#f5f7fa]">{lang === 'ar' ? 'ملخص الموازنة السنوية' : 'Annual Budget Summary'}</h2>
          <div className="divide-y divide-white/8 text-sm">
            {[
              [lang === 'ar' ? 'الإيرادات السنوية المتوقعة' : 'Projected Annual Revenue', formatMoneyB(e.annualRevenueB, lang), '#2ca372'],
              [lang === 'ar' ? 'النفقات السنوية المتوقعة' : 'Projected Annual Expense', formatMoneyB(e.annualExpenseB, lang), '#d6942a'],
              [
                lang === 'ar'
                  ? `فوائد الدين العام / سنة (${getEffectiveDebtRatePct(e.interestRatePct)}%)`
                  : `Annual Debt Interest (${getEffectiveDebtRatePct(e.interestRatePct)}%)`,
                formatMoneyB((e.debtB * getEffectiveDebtRatePct(e.interestRatePct)) / 100, lang),
                '#cf4a4a',
              ],
              [lang === 'ar' ? 'الصادرات / الواردات' : 'Exports / Imports', `${formatMoneyB(e.exportsB, lang)} / ${formatMoneyB(e.importsB, lang)}`, '#e6ebf0'],
              [lang === 'ar' ? 'مؤشر الإنتاج الصناعي' : 'Industrial Output Index', `${e.industrialOutputIndex}`, '#e6ebf0'],
              [lang === 'ar' ? 'مؤشر الطلب الاستهلاكي' : 'Consumer Demand Index', `${e.consumerDemandIndex}`, '#e6ebf0'],
              [lang === 'ar' ? 'مؤشر الاستثمار' : 'Investment Index', `${e.investmentIndex}`, '#e6ebf0'],
              [lang === 'ar' ? 'الإنتاجية الكلية' : 'Productivity Index', `${e.productivityIndex}`, '#e6ebf0'],
            ].map(([k, v, col]) => (
              <div key={k} className="flex items-center justify-between py-2">
                <span className="text-[#98a6b5]">{k}</span>
                <span className="font-semibold num" style={{ color: col }}>{v}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

export const PopulationView: React.FC<ViewProps> = ({ state }) => {
  const lang = state.language;
  const c = state.countries[state.playerCountryId];
  const p = c.population;

  return (
    <div className="space-y-6">
      <div className="border-b border-white/8 pb-4">
        <h1 className="text-2xl font-bold text-[#f5f7fa]">{lang === 'ar' ? 'السكان والمجتمع والخدمات' : 'Population & Society'}</h1>
        <p className="text-xs text-[#98a6b5] mt-1">
          {lang === 'ar' ? `عدد السكان: ${formatPopM(p.totalM, lang)} · دخل الفرد: $${c.economy.gdpPerCapita.toLocaleString()}` : `Population: ${formatPopM(p.totalM, lang)} · GDP/Capita: $${c.economy.gdpPerCapita.toLocaleString()}`}
        </p>
      </div>

      {p.strikeActive && (
        <div className="rounded-xl border border-[#cf4a4a]/40 bg-[#cf4a4a]/10 p-4 text-sm text-[#f2a0a0]">
          {lang === 'ar'
            ? 'تنبيه اجتماعي: توجد إضرابات أو احتجاجات عمالية نشطة تؤثر على الإنتاج والاستقرار. ارفع الرضا الشعبي أو خفف التضخم.'
            : 'Social alert: Active strikes/protests are reducing output and stability. Raise public satisfaction or ease inflation.'}
        </div>
      )}

      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          [lang === 'ar' ? 'معدل المواليد' : 'Birth Rate', `${p.birthRatePer1000}/1000`],
          [lang === 'ar' ? 'معدل الوفيات' : 'Death Rate', `${p.deathRatePer1000}/1000`],
          [lang === 'ar' ? 'صافي الهجرة السنوية' : 'Net Migration', `${p.netMigrationK > 0 ? '+' : ''}${p.netMigrationK}K`],
          [lang === 'ar' ? 'البطالة / الفقر' : 'Unemployment / Poverty', `${c.economy.unemploymentPct}% / ${p.povertyPct}%`],
        ].map(([k, v]) => (
          <div key={k} className="rounded-xl border border-white/10 bg-[#131c26] p-4">
            <div className="text-xs text-[#8e9dac]">{k}</div>
            <div className="text-xl font-bold text-[#f5f7fa] num mt-1">{v}</div>
          </div>
        ))}
      </div>

      <div className="rounded-xl border border-white/10 bg-[#131c26] p-5 grid md:grid-cols-2 gap-6">
        {[
          [lang === 'ar' ? 'التعليم' : 'Education', p.educationIndex, '#4a80b8'],
          [lang === 'ar' ? 'الرعاية الصحية' : 'Healthcare', p.healthcareIndex, '#2ca372'],
          [lang === 'ar' ? 'الإسكان' : 'Housing', p.housingIndex, '#c9a24b'],
          [lang === 'ar' ? 'مستوى المعيشة' : 'Living Standard', p.livingStandard, '#58a6c9'],
          [lang === 'ar' ? 'الرضا الشعبي' : 'Public Satisfaction', p.satisfaction, '#2ca372'],
          [lang === 'ar' ? 'مخاطر الاحتجاج' : 'Protest Risk', p.protestRisk, p.protestRisk > 55 ? '#cf4a4a' : '#d6942a'],
        ].map(([label, val, color]) => (
          <div key={String(label)} className="space-y-2">
            <div className="flex items-center justify-between text-sm">
              <span className="text-[#c5d0dc]">{label}</span>
              <span className="num font-semibold text-[#f0f3f7]">{Math.round(Number(val))}%</span>
            </div>
            <BarMeter value={Number(val)} color={String(color)} />
          </div>
        ))}
      </div>
    </div>
  );
};

export const IndustryView: React.FC<ViewProps> = ({ state, onUpdateState }) => {
  const lang = state.language;
  const c = state.countries[state.playerCountryId];
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [allocB, setAllocB] = useState<number>(3);

  const expandSector = (id: string) => {
    const result = investInIndustrySector(state, id, allocB);
    playSound(result.ok ? 'coin' : 'error');
    if (result.ok) onUpdateState(() => result.state);
    setNotice({ ok: result.ok, text: lang === 'ar' ? result.msgAr : result.msgEn });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/8 pb-4">
        <div>
          <h1 className="text-2xl font-bold text-[#f5f7fa]">{lang === 'ar' ? 'الصناعة والمصانع الوطنية' : 'Industry & Manufacturing'}</h1>
          <p className="text-xs text-[#98a6b5] mt-1">
            {lang === 'ar'
              ? `الخزينة المتاحة: ${formatMoneyB(c.economy.treasuryB, lang)} · يُنفق فقط ما يحتاجه القطاع ويُرد الباقي للخزينة`
              : `Treasury: ${formatMoneyB(c.economy.treasuryB, lang)} · Spends only needed amount & refunds excess`}
          </p>
        </div>
        <div className="flex items-center gap-1.5 text-xs">
          <span className="text-[#98a6b5]">{lang === 'ar' ? 'مخصص الاستثمار:' : 'Allocate:'}</span>
          {[1, 3, 6, 10].map((amt) => (
            <button
              key={amt}
              onClick={() => setAllocB(amt)}
              className={`rounded-md px-2.5 py-1.5 num font-medium min-h-[34px] ${
                allocB === amt ? 'bg-[#c9a24b] text-[#0c1219] font-bold' : 'bg-[#131c26] border border-white/10 text-[#b4c0cd]'
              }`}
            >
              ${amt}B
            </button>
          ))}
        </div>
      </div>

      {notice && (
        <div className={`flex items-center justify-between gap-2 rounded-lg border px-4 py-2.5 text-xs ${notice.ok ? 'border-[#2ca372]/40 bg-[#2ca372]/10 text-[#7fe6bc]' : 'border-[#cf4a4a]/40 bg-[#cf4a4a]/10 text-[#f2a0a0]'}`}>
          <span>{notice.text}</span>
          <button onClick={() => setNotice(null)} className="text-[#c5d0dc] hover:text-white">×</button>
        </div>
      )}

      <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
        {c.industries.map((f) => {
          const needB = getIndustryInvestmentNeedB(c, f.id);
          const actualSpendB = Number(Math.min(allocB, Math.max(0.01, needB), c.economy.treasuryB).toFixed(2));
          const treasuryAfterB = Number(Math.max(0, c.economy.treasuryB - actualSpendB).toFixed(2));
          const canAfford = c.economy.treasuryB > 0 && needB > 0;
          const imgUrl = getFactoryImageUrl(f.category, lang === 'ar' ? f.nameAr : f.nameEn);
          const companyName = getCompanyArchetype(f.category, lang === 'ar' ? c.nameAr : c.nameEn, lang);
          const sectorLabel = getSectorCategoryLabel(f.category, lang);
          const netMonthlyM = f.monthlyOutputM - f.operatingCostM;
          return (
            <div key={f.id} className="rounded-xl border border-white/10 bg-[#131c26] overflow-hidden flex flex-col justify-between">
              <div className="relative h-36 w-full bg-[#0c1219] overflow-hidden">
                <img
                  src={imgUrl}
                  alt={lang === 'ar' ? f.nameAr : f.nameEn}
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover block"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#131c26] via-[#131c26]/35 to-transparent" />
                <div className="absolute bottom-2.5 inset-x-4 flex items-end justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[10.5px] font-semibold text-[#e2c170] truncate">{sectorLabel}</div>
                    <h2 className="text-sm font-bold text-[#f5f7fa] truncate">{lang === 'ar' ? f.nameAr : f.nameEn}</h2>
                  </div>
                  <span className="num text-xs font-bold text-[#f5f7fa] shrink-0">{f.facilities} {lang === 'ar' ? 'منشأة' : 'plants'}</span>
                </div>
              </div>
              <div className="p-4 pt-2.5 flex flex-col justify-between gap-3 flex-1">
                <div className="space-y-2.5">
                  <div className="text-[11px] text-[#98a6b5] truncate">{companyName}</div>
                  <div className="grid grid-cols-2 gap-x-2 gap-y-1 text-xs text-[#98a6b5] num">
                    <div>{lang === 'ar' ? 'العمالة:' : 'Workers:'} {f.workersK}K</div>
                    <div>{lang === 'ar' ? 'الإنتاج:' : 'Output:'} ${f.monthlyOutputM}M</div>
                    <div>{lang === 'ar' ? 'التشغيل:' : 'Opex:'} ${f.operatingCostM}M</div>
                    <div className={netMonthlyM >= 0 ? 'text-[#2ca372]' : 'text-[#cf4a4a]'}>
                      {lang === 'ar' ? 'الصافي:' : 'Net:'} {netMonthlyM >= 0 ? '+' : ''}${netMonthlyM}M
                    </div>
                  </div>
                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px] text-[#8e9dac]">
                      <span>{lang === 'ar' ? 'نسبة التشغيل والصيانة' : 'Capacity & Maint.'}</span>
                      <span className="num">{Math.round(f.capacityPct)}% · {f.maintenancePct}%</span>
                    </div>
                    <BarMeter value={f.capacityPct} color="#2ca372" />
                  </div>
                  <div className="rounded-lg bg-[#0c1219]/80 border border-white/6 px-3 py-2 text-[11px] num space-y-0.5">
                    <div className="flex justify-between text-[#c5d0dc]">
                      <span>{lang === 'ar' ? 'الاحتياج الكامل للتطوير:' : 'Full Upgrade Need:'}</span>
                      <span className="font-semibold text-[#e2c170]">${needB.toFixed(2)}B</span>
                    </div>
                    <div className="flex justify-between text-[#98a6b5]">
                      <span>{lang === 'ar' ? 'الصرف الفعلي ← المتبقي بالخزينة:' : 'Actual Spend → Left:'}</span>
                      <span className="font-semibold text-[#f0f3f7]">-${actualSpendB.toFixed(2)}B → {formatMoneyB(treasuryAfterB, lang)}</span>
                    </div>
                  </div>
                </div>
                <button
                  onClick={() => expandSector(f.id)}
                  disabled={!canAfford}
                  className="w-full rounded-lg bg-[#c9a24b] py-2.5 text-xs font-bold text-[#0c1219] hover:bg-[#e2c170] disabled:opacity-40 min-h-[44px] active:scale-[0.98] transition"
                >
                  {needB <= 0
                    ? (lang === 'ar' ? 'القطاع مكتمل بالكامل' : 'Fully Upgraded')
                    : (lang === 'ar'
                      ? `تطوير الآن (-$${actualSpendB.toFixed(2)}B · يرد الفائض)`
                      : `Upgrade Now (-$${actualSpendB.toFixed(2)}B · Refunds Excess)`)}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Resource-Linked Factory Construction (Strict No Fake Data) */}
      <div className="space-y-4 pt-2 border-t border-white/8">
        <div>
          <h2 className="text-lg font-bold text-[#f5f7fa]">
            {lang === 'ar' ? 'إنشاء مصانع وشركات جديدة حسب الموارد الفعلية للدولة' : 'Resource-Linked Factory Blueprints'}
          </h2>
          <p className="text-xs text-[#98a6b5] mt-1">
            {lang === 'ar'
              ? 'كل مصنع مقيّد بتوفر المورد الطبيعي فعلياً في بيانات الدولة دون إنشاء أي موارد وهمية.'
              : 'Every factory strictly requires verified domestic resource production or reserves — zero fabricated data.'}
          </p>
        </div>

        <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
          {RESOURCE_FACTORY_BLUEPRINTS.map((bp) => {
            const res = c.resources[bp.resourceKey];
            const eligible = res && (res.production >= bp.minProduction || res.reserves >= bp.minReserves);
            const afford = c.economy.treasuryB >= bp.buildCostB;
            const treasuryAfterB = Number(Math.max(0, c.economy.treasuryB - bp.buildCostB).toFixed(2));
            const netMonthlyM = bp.monthlyOutputM - bp.operatingCostM;
            const imgUrl = getFactoryImageUrl(bp.category, lang === 'ar' ? bp.nameAr : bp.nameEn);
            return (
              <div
                key={bp.id}
                className={`rounded-xl border overflow-hidden flex flex-col justify-between ${
                  eligible ? 'border-white/12 bg-[#131c26]' : 'border-white/6 bg-[#0f1620]/70 opacity-80'
                }`}
              >
                <div className="relative h-32 w-full bg-[#0c1219] overflow-hidden">
                  <img
                    src={imgUrl}
                    alt={lang === 'ar' ? bp.nameAr : bp.nameEn}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    className={`w-full h-full object-cover block ${!eligible ? 'grayscale opacity-55' : ''}`}
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#131c26] via-[#131c26]/30 to-transparent" />
                  <div className="absolute bottom-2 inset-x-4 flex items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-[#f0f3f7] truncate">{lang === 'ar' ? bp.nameAr : bp.nameEn}</h3>
                    <span className={`text-[11px] font-bold whitespace-nowrap ${eligible ? 'text-[#6fe0b0]' : 'text-[#f2a0a0]'}`}>
                      {eligible ? (lang === 'ar' ? 'متاح' : 'Eligible') : (lang === 'ar' ? 'غير متوفر' : 'Locked')}
                    </span>
                  </div>
                </div>
                <div className="p-4 pt-2.5 flex flex-col justify-between gap-3 flex-1">
                  <div className="space-y-2">
                    <p className="text-[11px] text-[#8e9dac] leading-relaxed">{lang === 'ar' ? bp.descAr : bp.descEn}</p>
                    <div className="text-[11px] num text-[#c5d0dc]">
                      {RESOURCE_META[bp.resourceKey][lang]}: {lang === 'ar' ? 'إنتاج' : 'Out'} {res?.production ?? 0} ({lang === 'ar' ? 'حد' : 'min'} {bp.minProduction}) · {lang === 'ar' ? 'احتياطي' : 'Res'} {res?.reserves ?? 0} ({lang === 'ar' ? 'حد' : 'min'} {bp.minReserves})
                    </div>
                    <div className="rounded-lg bg-[#0c1219]/80 border border-white/6 px-3 py-2 text-[11px] num space-y-0.5">
                      <div className="flex justify-between text-[#c5d0dc]">
                        <span>{lang === 'ar' ? 'ربح شهري متوقع / عمالة:' : 'Est. Net/mo / Workers:'}</span>
                        <span className="text-[#2ca372] font-semibold">+${netMonthlyM}M · {bp.workersK}K</span>
                      </div>
                      <div className="flex justify-between text-[#98a6b5]">
                        <span>{lang === 'ar' ? 'التكلفة ← المتبقي بالخزينة:' : 'Cost → Treasury Left:'}</span>
                        <span className={afford ? 'text-[#f0f3f7]' : 'text-[#cf4a4a]'}>
                          -${bp.buildCostB.toFixed(2)}B → {formatMoneyB(treasuryAfterB, lang)}
                        </span>
                      </div>
                    </div>
                  </div>
                  <button
                    onClick={() => {
                      const result = buildResourceFactory(state, bp.id);
                      playSound(result.ok ? 'coin' : 'error');
                      if (result.ok) onUpdateState(() => result.state);
                      setNotice({ ok: result.ok, text: lang === 'ar' ? result.msgAr : result.msgEn });
                    }}
                    disabled={!eligible || !afford}
                    className="w-full rounded-lg bg-[#c9a24b] py-2.5 text-xs font-bold text-[#0c1219] hover:bg-[#e2c170] disabled:opacity-35 min-h-[44px] active:scale-[0.98] transition"
                  >
                    {!eligible
                      ? (lang === 'ar' ? 'المورد المحلي غير كافٍ' : 'Insufficient Domestic Resource')
                      : !afford
                      ? (lang === 'ar' ? `السيولة لا تكفي ($${bp.buildCostB.toFixed(2)}B)` : `Need $${bp.buildCostB.toFixed(2)}B`)
                      : (lang === 'ar' ? `تشييد المصنع (-$${bp.buildCostB.toFixed(2)}B)` : `Construct Factory (-$${bp.buildCostB.toFixed(2)}B)`)}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export const ResourcesView: React.FC<ViewProps> = ({ state, onUpdateState }) => {
  const lang = state.language;
  const c = state.countries[state.playerCountryId];
  const [allocB, setAllocB] = useState<number>(2.5);
  const [resNotice, setResNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const investResource = (key: ResourceKey) => {
    const result = investInResourceSector(state, key, allocB);
    playSound(result.ok ? 'coin' : 'error');
    if (result.ok) onUpdateState(() => result.state);
    setResNotice({ ok: result.ok, text: lang === 'ar' ? result.msgAr : result.msgEn });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/8 pb-4">
        <div>
          <h1 className="text-2xl font-bold text-[#f5f7fa]">{lang === 'ar' ? 'الموارد الطبيعية والتداول التلقائي' : 'Natural Resources & Auto-Trade'}</h1>
          <p className="text-xs text-[#98a6b5] mt-1 num">
            {lang === 'ar'
              ? `النفط: $${state.markets.oilPrice}/برميل · الغاز: ${state.markets.gasIndex} · الغذاء: ${state.markets.foodIndex} · الذهب: $${state.markets.goldPrice}/أوقية`
              : `Oil: $${state.markets.oilPrice}/bbl · Gas idx: ${state.markets.gasIndex} · Food idx: ${state.markets.foodIndex} · Gold: $${state.markets.goldPrice}/oz`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 text-xs">
            {[1.2, 2.5, 5].map((amt) => (
              <button
                key={amt}
                onClick={() => setAllocB(amt)}
                className={`rounded-md px-2.5 py-1.5 num font-medium min-h-[36px] ${
                  allocB === amt ? 'bg-[#c9a24b] text-[#0c1219] font-bold' : 'bg-[#131c26] border border-white/10 text-[#b4c0cd]'
                }`}
              >
                ${amt}B
              </button>
            ))}
          </div>
          <button
            onClick={() => onUpdateState((prev) => toggleAutoTrade(prev))}
            className={`rounded-lg px-4 py-2 text-xs font-semibold min-h-[40px] whitespace-nowrap ${
              (c.economy.autoTradeEnabled ?? true)
                ? 'bg-[#2ca372]/20 border border-[#2ca372]/50 text-[#6fe0b0]'
                : 'border border-white/15 text-[#b4c0cd]'
            }`}
          >
            {(c.economy.autoTradeEnabled ?? true)
              ? (lang === 'ar' ? 'الشراء والبيع التلقائي: نشط' : 'Auto-Trade: Active')
              : (lang === 'ar' ? 'الشراء والبيع التلقائي: متوقف' : 'Auto-Trade: Paused')}
          </button>
        </div>
      </div>

      {resNotice && (
        <div className={`flex items-center justify-between gap-2 rounded-lg border px-4 py-2.5 text-xs ${resNotice.ok ? 'border-[#2ca372]/40 bg-[#2ca372]/10 text-[#7fe6bc]' : 'border-[#cf4a4a]/40 bg-[#cf4a4a]/10 text-[#f2a0a0]'}`}>
          <span>{resNotice.text}</span>
          <button onClick={() => setResNotice(null)} className="text-[#c5d0dc] hover:text-white">×</button>
        </div>
      )}

      <div className="overflow-x-auto rounded-xl border border-white/10 bg-[#131c26]">
        <table className="w-full text-sm">
          <thead className="border-b border-white/10 text-xs text-[#8e9dac]">
            <tr>
              <th className="text-start py-3 px-4 font-medium">{lang === 'ar' ? 'المورد' : 'Resource'}</th>
              <th className="text-start py-3 px-4 font-medium">{lang === 'ar' ? 'الاحتياطي' : 'Reserves'}</th>
              <th className="text-start py-3 px-4 font-medium">{lang === 'ar' ? 'الإنتاج' : 'Production'}</th>
              <th className="text-start py-3 px-4 font-medium">{lang === 'ar' ? 'الاستهلاك' : 'Consumption'}</th>
              <th className="text-start py-3 px-4 font-medium">{lang === 'ar' ? 'الصافي' : 'Net Balance'}</th>
              <th className="text-start py-3 px-4 font-medium">{lang === 'ar' ? 'الاحتياج / التطوير' : 'Need / Invest'}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/6">
            {(Object.keys(RESOURCE_META) as ResourceKey[]).map((key) => {
              const r = c.resources[key];
              const net = r.production - r.consumption;
              const needB = getResourceInvestmentNeedB(c, key);
              const actualSpendB = Number(Math.min(allocB, Math.max(0.01, needB), c.economy.treasuryB).toFixed(2));
              const afterB = Number(Math.max(0, c.economy.treasuryB - actualSpendB).toFixed(2));
              return (
                <tr key={key} className="hover:bg-white/3">
                  <td className="py-3 px-4 font-semibold text-[#f0f3f7]">{RESOURCE_META[key][lang]}</td>
                  <td className="py-3 px-4 num text-[#b4c0cd]">{r.reserves}</td>
                  <td className="py-3 px-4 num text-[#e6ebf0]">{r.production}</td>
                  <td className="py-3 px-4 num text-[#98a6b5]">{r.consumption}</td>
                  <td className={`py-3 px-4 num font-semibold ${net >= 0 ? 'text-[#2ca372]' : 'text-[#cf4a4a]'}`}>
                    {net >= 0 ? `+${net.toFixed(1)}` : net.toFixed(1)}
                  </td>
                  <td className="py-3 px-4">
                    <div className="flex flex-col gap-1">
                      <button
                        onClick={() => investResource(key)}
                        disabled={c.economy.treasuryB <= 0 || r.investmentLevel >= 10 || r.reserves <= 0}
                        className="rounded-md border border-[#c9a24b]/40 px-3 py-1.5 text-xs text-[#e2c170] hover:bg-[#c9a24b]/15 disabled:opacity-35 whitespace-nowrap min-h-[38px] num"
                      >
                        {r.reserves <= 0
                          ? (lang === 'ar' ? 'غير متوفر محلياً' : 'Unavailable')
                          : r.investmentLevel >= 10
                            ? (lang === 'ar' ? 'السعة القصوى (م10)' : 'Maxed (L10)')
                            : (lang === 'ar'
                              ? `تطوير (-$${actualSpendB.toFixed(2)}B) · م${r.investmentLevel}`
                              : `Expand (-$${actualSpendB.toFixed(2)}B) · L${r.investmentLevel}`)}
                      </button>
                      {r.reserves > 0 && r.investmentLevel < 10 && (
                        <span className="text-[10px] num text-[#7f8ea0] whitespace-nowrap">
                          {lang === 'ar'
                            ? `احتياج $${needB.toFixed(2)}B · متبقٍ ${formatMoneyB(afterB, lang)}`
                            : `Need $${needB.toFixed(2)}B · Left ${formatMoneyB(afterB, lang)}`}
                        </span>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Auto-Trade Ledger */}
      <div className="rounded-xl border border-white/10 bg-[#131c26] overflow-x-auto">
        <div className="p-4 border-b border-white/8 text-sm font-bold text-[#f0f3f7]">
          {lang === 'ar' ? 'سجل الصفقات التلقائية الشهرية حسب العلاقات الثنائية' : 'Monthly Auto-Trade Ledger (By Relations)'}
        </div>
        {(c.economy.autoTradeLedger ?? []).length === 0 ? (
          <p className="p-5 text-xs text-[#8e9dac]">
            {lang === 'ar' ? 'تُسجَّل عمليات الشراء والبيع التلقائية والشريك التجاري هنا عند التقدم بالشهر التالي.' : 'Automated trades and partner nations will appear here after advancing a month.'}
          </p>
        ) : (
          <table className="w-full text-xs">
            <thead className="border-b border-white/8 text-[#8e9dac]">
              <tr>
                <th className="text-start py-2.5 px-4">{lang === 'ar' ? 'التاريخ' : 'Date'}</th>
                <th className="text-start py-2.5 px-4">{lang === 'ar' ? 'العملية' : 'Action'}</th>
                <th className="text-start py-2.5 px-4">{lang === 'ar' ? 'المورد' : 'Resource'}</th>
                <th className="text-start py-2.5 px-4">{lang === 'ar' ? 'الدولة الشريكة' : 'Partner'}</th>
                <th className="text-start py-2.5 px-4">{lang === 'ar' ? 'العلاقة' : 'Rel'}</th>
                <th className="text-start py-2.5 px-4">{lang === 'ar' ? 'الكمية' : 'Units'}</th>
                <th className="text-start py-2.5 px-4">{lang === 'ar' ? 'القيمة' : 'Value'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/6">
              {(c.economy.autoTradeLedger ?? []).slice(0, 14).map((row) => {
                const cp = row.counterpartId ? state.countries[row.counterpartId] : undefined;
                const relVal = row.relationScore ?? (cp ? state.relations[c.id]?.[cp.id] ?? 0 : undefined);
                return (
                  <tr key={row.id}>
                    <td className="py-2 px-4 text-[#98a6b5] whitespace-nowrap">{row.dateLabel}</td>
                    <td className={`py-2 px-4 font-semibold whitespace-nowrap ${row.action === 'sell' ? 'text-[#2ca372]' : 'text-[#d6942a]'}`}>
                      {row.action === 'sell' ? (lang === 'ar' ? 'بيع فائض' : 'Sell') : (lang === 'ar' ? 'شراء عجز' : 'Buy')}
                    </td>
                    <td className="py-2 px-4 text-[#e6ebf0]">{RESOURCE_META[row.resourceKey][lang]}</td>
                    <td className="py-2 px-4 text-[#c5d0dc] whitespace-nowrap">
                      {cp ? `${cp.flag} ${lang === 'ar' ? cp.nameAr : cp.nameEn}` : '—'}
                    </td>
                    <td className={`py-2 px-4 num font-semibold ${relVal !== undefined && relVal >= 45 ? 'text-[#2ca372]' : relVal !== undefined && relVal < 0 ? 'text-[#cf4a4a]' : 'text-[#98a6b5]'}`}>
                      {relVal !== undefined ? (relVal >= 0 ? `+${relVal}` : relVal) : '—'}
                    </td>
                    <td className="py-2 px-4 num text-[#c5d0dc]">{row.units}</td>
                    <td className="py-2 px-4 num text-[#f0f3f7]">
                      ${row.valueM}M {row.priceMultiplier && row.priceMultiplier !== 1 ? `(${Math.round((row.priceMultiplier - 1) * 100) >= 0 ? '+' : ''}${Math.round((row.priceMultiplier - 1) * 100)}%)` : ''}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};
