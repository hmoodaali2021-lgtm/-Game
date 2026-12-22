import React, { useState } from 'react';
import { STRATEGIC_PROGRAMS } from '../data/strategicData';
import { formatGameDate, formatMoneyB, MINISTRY_META } from '../data/translations';
import {
  getMinistryInvestmentNeedB,
  investInMinistry,
  recalcCountryBudget,
  toggleStrategicProgram,
} from '../engine/simulation';
import type { GameState, MinistryKey } from '../types/game';
import { playSound } from '../services/soundEngine';
import { BarMeter, MiniLineChart } from './MiniChart';

interface ViewProps {
  state: GameState;
  onUpdateState: (updater: (prev: GameState) => GameState) => void;
}

export const PresidencyView: React.FC<ViewProps> = ({ state, onUpdateState }) => {
  const lang = state.language;
  const c = state.countries[state.playerCountryId];
  const head = c.representatives[0];
  const [progCat, setProgCat] = useState<'all' | 'finance' | 'infra' | 'social' | 'security' | 'green' | 'tech'>('all');
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const activePrograms = c.economy.activePrograms ?? [];

  const applyDecree = (kind: 'reform' | 'stimulus' | 'anticorr' | 'security') => {
    onUpdateState((prev) => {
      const next = structuredClone(prev);
      const p = next.countries[next.playerCountryId];
      if (kind === 'reform') {
        p.economy.treasuryB = Math.max(0, Number((p.economy.treasuryB - 0.8).toFixed(2)));
        p.economy.gdpGrowthPct = Number((p.economy.gdpGrowthPct + 0.35).toFixed(2));
        p.government.approval = Math.min(99, p.government.approval + 2);
      } else if (kind === 'stimulus') {
        p.economy.treasuryB = Math.max(0, Number((p.economy.treasuryB - 1.5).toFixed(2)));
        p.population.satisfaction = Math.min(99, p.population.satisfaction + 4);
        p.government.stability = Math.min(99, p.government.stability + 3);
      } else if (kind === 'anticorr') {
        p.government.corruption = Math.max(8, p.government.corruption - 3);
        p.government.approval = Math.min(99, p.government.approval + 3);
      } else {
        p.government.securityIndex = Math.min(99, p.government.securityIndex + 4);
        p.government.stability = Math.min(99, p.government.stability + 2);
        p.government.approval = Math.max(10, p.government.approval - 1);
      }
      recalcCountryBudget(p, next);
      next.updatedAt = new Date().toISOString();
      return next;
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/8 pb-4">
        <div className="flex items-center gap-4">
          <span className="text-4xl">{c.flag}</span>
          <div>
            <h1 className="text-2xl font-bold text-[#f5f7fa]">
              {lang === 'ar' ? `مكتب الرئاسة · ${c.nameAr}` : `Presidential Office · ${c.nameEn}`}
            </h1>
            <p className="text-xs text-[#98a6b5] mt-0.5">
              {lang === 'ar' ? `${head.nameAr} · ${c.government.systemAr} · ${formatGameDate(state.year, state.month, lang)}` : `${head.nameEn} · ${c.government.systemEn} · ${formatGameDate(state.year, state.month, lang)}`}
            </p>
          </div>
        </div>
      </div>

      {/* Top KPI strip */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: lang === 'ar' ? 'الاستقرار السياسي' : 'Stability', val: `${Math.round(c.government.stability)}%`, pct: c.government.stability, color: c.government.stability >= 60 ? '#2ca372' : '#d6942a' },
          { label: lang === 'ar' ? 'شعبية الحكومة' : 'Public Approval', val: `${Math.round(c.government.approval)}%`, pct: c.government.approval, color: '#c9a24b' },
          { label: lang === 'ar' ? 'الأمن القومي' : 'Security Index', val: `${Math.round(c.government.securityIndex)}%`, pct: c.government.securityIndex, color: '#4a80b8' },
          { label: lang === 'ar' ? 'مؤشر الفساد (الأقل أفضل)' : 'Corruption (Lower Better)', val: `${Math.round(c.government.corruption)}%`, pct: c.government.corruption, color: c.government.corruption < 45 ? '#2ca372' : '#cf4a4a' },
        ].map((k) => (
          <div key={k.label} className="rounded-xl border border-white/10 bg-[#131c26] p-4 space-y-2.5">
            <div className="text-xs text-[#8e9dac]">{k.label}</div>
            <div className="text-2xl font-bold text-[#f5f7fa] num">{k.val}</div>
            <BarMeter value={k.pct} color={k.color} />
          </div>
        ))}
      </div>

      <div className="grid lg:grid-cols-12 gap-5">
        {/* Executive decrees */}
        <div className="lg:col-span-6 rounded-xl border border-white/10 bg-[#131c26] p-5 space-y-3">
          <h2 className="text-sm font-bold text-[#f5f7fa]">
            {lang === 'ar' ? 'المراسيم والقرارات الرئاسية السريعة' : 'Executive Policy Decrees'}
          </h2>
          <div className="grid sm:grid-cols-2 gap-3">
            {[
              { id: 'reform', costB: 0.8, ar: 'حزمة إصلاح اقتصادي', en: 'Economic Reform Package', descAr: '+0.35% نمو · +2% شعبية', descEn: '+0.35% growth · +2% approval' },
              { id: 'stimulus', costB: 1.5, ar: 'دعم اجتماعي عاجل', en: 'Social Relief Stimulus', descAr: '+4% رضا · +3% استقرار', descEn: '+4% satisfaction · +3% stability' },
              { id: 'anticorr', costB: 0, ar: 'حملة مكافحة الفساد', en: 'Anti-Corruption Drive', descAr: '-3% فساد · +3% شعبية', descEn: '-3% corruption · +3% approval' },
              { id: 'security', costB: 0, ar: 'تعزيز الاستعداد الأمني', en: 'Security Readiness Order', descAr: '+4% أمن · +2% استقرار · -1% شعبية', descEn: '+4% security · +2% stability · -1% approval' },
            ].map((d) => {
              const afterB = Number(Math.max(0, c.economy.treasuryB - d.costB).toFixed(2));
              const afford = c.economy.treasuryB >= d.costB;
              return (
                <button
                  key={d.id}
                  onClick={() => applyDecree(d.id as 'reform' | 'stimulus' | 'anticorr' | 'security')}
                  disabled={d.costB > 0 && !afford}
                  className="text-start rounded-lg border border-white/10 bg-[#0f1722] p-3.5 hover:border-[#c9a24b]/60 disabled:opacity-40 transition min-h-[68px] active:scale-[0.98]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-[#f0f3f7]">{lang === 'ar' ? d.ar : d.en}</span>
                    {d.costB > 0 && (
                      <span className="text-[11px] font-bold num text-[#e2c170] shrink-0">-${d.costB.toFixed(1)}B</span>
                    )}
                  </div>
                  <div className="text-xs text-[#98a6b5] mt-1 num">{lang === 'ar' ? d.descAr : d.descEn}</div>
                  {d.costB > 0 && (
                    <div className="text-[10.5px] num text-[#7f8ea0] mt-1">
                      {lang === 'ar' ? `الخزينة بعد التنفيذ: ${formatMoneyB(afterB, lang)}` : `Treasury after: ${formatMoneyB(afterB, lang)}`}
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Monthly Briefing */}
        <div className="lg:col-span-6 rounded-xl border border-white/10 bg-[#131c26] p-5 space-y-3">
          <h2 className="text-sm font-bold text-[#f5f7fa]">
            {lang === 'ar' ? 'التقرير التنفيذي الشهري' : 'Monthly Executive Briefing'}
          </h2>
          <div className="divide-y divide-white/8 text-sm">
            {(lang === 'ar' ? state.lastMonthlyReportAr : state.lastMonthlyReportEn).map((line, i) => (
              <p key={i} className="py-2.5 text-[#c5d0dc] leading-relaxed">{line}</p>
            ))}
          </div>
          <div className="pt-2">
            <h3 className="text-xs font-semibold text-[#c9a24b] mb-2">
              {lang === 'ar' ? 'منحنى الاستقرار' : 'Stability Trend'}
            </h3>
            <MiniLineChart
              data={c.economy.history.map((h) => ({ label: h.label.slice(5), value: h.stability }))}
              color="#2ca372"
              suffix="%"
              height={120}
            />
          </div>
        </div>
      </div>

      {/* 20 Realistic Statecraft Programs */}
      <div className="rounded-xl border border-white/10 bg-[#131c26] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#f5f7fa]">
              {lang === 'ar' ? `برامج الإصلاح والدولة الاستراتيجية (20 برنامجاً واقعياً) · ${activePrograms.length} نشط` : `Strategic Statecraft Programs (20 Reforms) · ${activePrograms.length} Active`}
            </h2>
            <p className="text-xs text-[#98a6b5] mt-0.5">
              {lang === 'ar' ? 'كل برنامج يُؤثّر فعلياً كل شهر على الميزانية أو التضخم أو النمو أو الاستقرار أو العلاقات.' : 'Each program runs monthly inside the live simulation affecting budget, growth, inflation, or stability.'}
            </p>
          </div>
          <div className="flex items-center gap-1 overflow-x-auto">
            {([
              ['all', lang === 'ar' ? 'الكل' : 'All'],
              ['finance', lang === 'ar' ? 'مالي' : 'Finance'],
              ['infra', lang === 'ar' ? 'بنية تحتية' : 'Infra'],
              ['social', lang === 'ar' ? 'اجتماعي' : 'Social'],
              ['security', lang === 'ar' ? 'أمن/قوة ناعمة' : 'Security'],
              ['green', lang === 'ar' ? 'بيئة/طاقة' : 'Green'],
              ['tech', lang === 'ar' ? 'تقنية' : 'Tech'],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                onClick={() => setProgCat(key)}
                className={`rounded-md px-2.5 py-1.5 text-xs font-medium whitespace-nowrap min-h-[34px] ${
                  progCat === key ? 'bg-[#c9a24b] text-[#0c1219] font-semibold' : 'bg-[#0f1722] border border-white/10 text-[#98a6b5] hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {notice && (
          <div className={`flex items-center justify-between gap-2 rounded-lg border px-4 py-2 text-xs ${notice.ok ? 'border-[#2ca372]/40 bg-[#2ca372]/10 text-[#7fe6bc]' : 'border-[#cf4a4a]/40 bg-[#cf4a4a]/10 text-[#f2a0a0]'}`}>
            <span>{notice.text}</span>
            <button onClick={() => setNotice(null)} className="text-[#c5d0dc] hover:text-white">×</button>
          </div>
        )}

        <div className="grid md:grid-cols-2 xl:grid-cols-4 gap-3">
          {STRATEGIC_PROGRAMS.filter((p) => progCat === 'all' || p.category === progCat).map((p) => {
            const isActive = activePrograms.includes(p.id);
            const afford = c.economy.treasuryB >= p.upfrontCostB;
            const afterB = Number(Math.max(0, c.economy.treasuryB - p.upfrontCostB).toFixed(2));
            return (
              <div
                key={p.id}
                className={`rounded-lg border p-3.5 flex flex-col justify-between gap-3 ${
                  isActive ? 'border-[#2ca372]/45 bg-[#2ca372]/8' : 'border-white/8 bg-[#0f1722]'
                }`}
              >
                <div className="space-y-1.5">
                  <div className="text-xs font-bold text-[#f0f3f7]">{lang === 'ar' ? p.titleAr : p.titleEn}</div>
                  <p className="text-[11px] text-[#98a6b5] leading-relaxed">{lang === 'ar' ? p.descAr : p.descEn}</p>
                  <div className="text-[11px] text-[#c9a24b]">{lang === 'ar' ? p.impactLabelAr : p.impactLabelEn}</div>
                  <div className="text-[10.5px] num text-[#8e9dac]">
                    {lang === 'ar' ? `تأسيس $${p.upfrontCostB}B · صيانة $${p.monthlyUpkeepM}M/شهر` : `Launch $${p.upfrontCostB}B · $${p.monthlyUpkeepM}M/mo`}
                    {!isActive && (
                      <span className="block text-[#7f8ea0]">
                        {lang === 'ar' ? `متبقٍ بالخزينة: ${formatMoneyB(afterB, lang)}` : `Treasury left: ${formatMoneyB(afterB, lang)}`}
                      </span>
                    )}
                  </div>
                </div>
                <button
                  onClick={() => {
                    const res = toggleStrategicProgram(state, p.id);
                    playSound(res.ok ? 'confirm' : 'error');
                    if (res.ok) onUpdateState(() => res.state);
                    setNotice({ ok: res.ok, text: lang === 'ar' ? res.msgAr : res.msgEn });
                  }}
                  disabled={!isActive && !afford}
                  className={`w-full rounded-md py-2 text-xs font-semibold min-h-[42px] transition active:scale-[0.98] ${
                    isActive
                      ? 'bg-[#2ca372]/25 border border-[#2ca372]/50 text-[#7fe6bc] hover:bg-[#2ca372]/35'
                      : 'bg-[#c9a24b] text-[#0c1219] hover:bg-[#e2c170] disabled:opacity-35'
                  }`}
                >
                  {isActive ? (lang === 'ar' ? 'نشط (إيقاف)' : 'Active (Stop)') : (lang === 'ar' ? `تفعيل (-$${p.upfrontCostB}B)` : `Launch (-$${p.upfrontCostB}B)`)}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export const GovernmentView: React.FC<ViewProps> = ({ state, onUpdateState }) => {
  const lang = state.language;
  const c = state.countries[state.playerCountryId];
  const [allocB, setAllocB] = useState<number>(1.5);
  const [minNotice, setMinNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const handleBudgetChange = (key: MinistryKey, newPct: number) => {
    onUpdateState((prev) => {
      const next = structuredClone(prev);
      const p = next.countries[next.playerCountryId];
      const m = p.government.ministries.find((x) => x.key === key);
      if (m) m.budgetPct = newPct;
      recalcCountryBudget(p, next);
      return next;
    });
  };

  const handleToggleLaw = (lawId: string) => {
    onUpdateState((prev) => {
      const next = structuredClone(prev);
      const p = next.countries[next.playerCountryId];
      const law = p.government.laws.find((l) => l.id === lawId);
      if (law) {
        law.active = !law.active;
        const sign = law.active ? 1 : -1;
        if (law.effects.stability) p.government.stability = Math.max(5, Math.min(99, p.government.stability + law.effects.stability * sign));
        if (law.effects.approval) p.government.approval = Math.max(5, Math.min(99, p.government.approval + law.effects.approval * sign));
        if (law.effects.corruption) p.government.corruption = Math.max(5, Math.min(95, p.government.corruption + law.effects.corruption * sign));
      }
      recalcCountryBudget(p, next);
      return next;
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/8 pb-4">
        <div>
          <h1 className="text-2xl font-bold text-[#f5f7fa]">
            {lang === 'ar' ? 'الحكومة ومجلس الوزراء (17 وزارة)' : 'Government & Cabinet (17 Ministries)'}
          </h1>
          <p className="text-xs text-[#98a6b5] mt-1">
            {lang === 'ar'
              ? `${c.government.systemAr} · البرلمان: ${c.government.parliamentSeats} مقعداً · الانتخابات القادمة: ${c.government.nextElectionMonths > 0 ? `${c.government.nextElectionMonths} شهراً` : 'غير انتخابي'}`
              : `${c.government.systemEn} · Parliament: ${c.government.parliamentSeats} seats · Next election: ${c.government.nextElectionMonths > 0 ? `${c.government.nextElectionMonths} mo` : 'Non-electoral'}`}
          </p>
        </div>
      </div>

      {/* Parliament parties */}
      <div className="rounded-xl border border-white/10 bg-[#131c26] p-5">
        <h2 className="text-sm font-bold text-[#f5f7fa] mb-3">
          {lang === 'ar' ? 'البرلمان والأحزاب السياسية' : 'Parliament & Political Parties'}
        </h2>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {c.government.parties.map((party) => (
            <div key={party.id} className="rounded-lg border border-white/8 bg-[#0f1722] p-3.5 space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-sm font-semibold text-[#f0f3f7]">
                <span className="truncate">{lang === 'ar' ? party.nameAr : party.nameEn}</span>
                <span className="num text-[#c9a24b] shrink-0">{party.seatsPct}%</span>
              </div>
              <div className="text-xs text-[#8e9dac]">
                {lang === 'ar' ? party.ideologyAr : party.ideologyEn} · {party.inCoalition ? (lang === 'ar' ? 'بالائتلاف' : 'Coalition') : (lang === 'ar' ? 'معارضة' : 'Opposition')}
              </div>
              <BarMeter value={party.seatsPct} color={party.inCoalition ? '#2ca372' : '#7f8ea0'} />
            </div>
          ))}
        </div>
      </div>

      {/* All 17 Ministries */}
      <div className="rounded-xl border border-white/10 bg-[#131c26] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-[#f5f7fa]">
              {lang === 'ar' ? 'الوزارات والموازنات القطاعية (استثمار مقيّد بالحاجة فقط)' : 'Ministries & Capped Budget Allocation'}
            </h2>
            <p className="text-[11px] text-[#8e9dac] mt-0.5 num">
              {lang === 'ar'
                ? `يُصرف فقط المبلغ الذي تحتاجه الوزارة ويُرد الفائض تلقائياً إلى الخزينة · فائض الشهر الماضي المُرد: $${(c.economy.lastMinistryRefundB ?? 0).toFixed(2)}B`
                : `Spends only what each ministry needs and refunds surplus to treasury · Last month refund: $${(c.economy.lastMinistryRefundB ?? 0).toFixed(2)}B`}
            </p>
          </div>
          <div className="flex items-center gap-1.5 text-xs">
            <span className="text-[#98a6b5]">{lang === 'ar' ? 'مخصص الاستثمار:' : 'Allocation:'}</span>
            {[0.5, 1.5, 3, 5].map((amt) => (
              <button
                key={amt}
                onClick={() => setAllocB(amt)}
                className={`rounded-md px-2.5 py-1.5 num font-medium min-h-[34px] ${
                  allocB === amt ? 'bg-[#c9a24b] text-[#0c1219] font-bold' : 'bg-[#0f1722] border border-white/10 text-[#b4c0cd]'
                }`}
              >
                ${amt}B
              </button>
            ))}
          </div>
        </div>

        {minNotice && (
          <div className={`flex items-center justify-between gap-2 rounded-lg border px-4 py-2 text-xs ${minNotice.ok ? 'border-[#2ca372]/40 bg-[#2ca372]/10 text-[#7fe6bc]' : 'border-[#cf4a4a]/40 bg-[#cf4a4a]/10 text-[#f2a0a0]'}`}>
            <span>{minNotice.text}</span>
            <button onClick={() => setMinNotice(null)} className="text-[#c5d0dc] hover:text-white">×</button>
          </div>
        )}

        <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-3.5">
          {c.government.ministries.map((m) => {
            const needInfo = getMinistryInvestmentNeedB(c, m.key);
            return (
              <div key={m.key} className="rounded-lg border border-white/8 bg-[#0f1722] p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-[#f0f3f7]">{MINISTRY_META[m.key][lang]}</h3>
                    <p className="text-[11px] text-[#8e9dac]">
                      {lang === 'ar' ? m.ministerNameAr : m.ministerNameEn}
                    </p>
                  </div>
                  <span className="text-xs font-semibold num text-[#c9a24b] whitespace-nowrap">
                    {formatMoneyB(m.annualBudgetB, lang)}
                  </span>
                </div>
                <p className="text-[11px] text-[#7f8ea0]">{lang === 'ar' ? MINISTRY_META[m.key].descAr : MINISTRY_META[m.key].descEn}</p>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#98a6b5]">{lang === 'ar' ? `الأداء: ${Math.round(m.performance)}%` : `Perf: ${Math.round(m.performance)}%`}</span>
                  <span className="num text-[#e6ebf0]">
                    {lang === 'ar' ? `حصة: ${m.budgetPct.toFixed(1)}% (مثالي ${needInfo.optimalPct}%)` : `Share: ${m.budgetPct.toFixed(1)}% (opt ${needInfo.optimalPct}%)`}
                  </span>
                </div>
                {needInfo.excessMonthlyRefundB > 0 && (
                  <div className="text-[11px] text-[#2ca372] num">
                    {lang === 'ar'
                      ? `فائض فوق الحاجة: يُرد $${needInfo.excessMonthlyRefundB.toFixed(2)}B/شهر للخزينة`
                      : `Over cap: $${needInfo.excessMonthlyRefundB.toFixed(2)}B/mo refunded`}
                  </div>
                )}
                <input
                  type="range"
                  min={1}
                  max={25}
                  step={0.5}
                  value={m.budgetPct}
                  onChange={(e) => handleBudgetChange(m.key, Number(e.target.value))}
                  className="w-full brass-slider"
                />
                <button
                  onClick={() => {
                    const res = investInMinistry(state, m.key, allocB);
                    playSound(res.ok ? 'coin' : 'error');
                    if (res.ok) onUpdateState(() => res.state);
                    setMinNotice({ ok: res.ok, text: lang === 'ar' ? res.msgAr : res.msgEn });
                  }}
                  disabled={c.economy.treasuryB <= 0}
                  className="w-full rounded-md border border-[#c9a24b]/40 py-1.5 text-[11px] font-semibold text-[#e2c170] hover:bg-[#c9a24b]/15 disabled:opacity-35 min-h-[34px] num"
                >
                  {needInfo.neededB <= 0.01
                    ? (lang === 'ar' ? 'مكتفية بالكامل (يُرد المبلغ)' : 'At Peak (Refunds All)')
                    : (lang === 'ar' ? `استثمار (الاحتياج $${needInfo.neededB.toFixed(2)}B)` : `Invest (Needs $${needInfo.neededB.toFixed(2)}B)`)}
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Laws & Regulations */}
      <div className="rounded-xl border border-white/10 bg-[#131c26] p-5">
        <h2 className="text-sm font-bold text-[#f5f7fa] mb-3">
          {lang === 'ar' ? 'القوانين والتشريعات الوطنية' : 'Laws & Regulations'}
        </h2>
        <div className="divide-y divide-white/8">
          {c.government.laws.map((law) => (
            <div key={law.id} className="py-3.5 flex flex-wrap items-center justify-between gap-4">
              <div className="max-w-2xl">
                <h3 className="text-sm font-semibold text-[#f0f3f7]">{lang === 'ar' ? law.titleAr : law.titleEn}</h3>
                <p className="text-xs text-[#8e9dac] mt-0.5">{lang === 'ar' ? law.descAr : law.descEn}</p>
              </div>
              <button
                onClick={() => handleToggleLaw(law.id)}
                className={`rounded-lg px-4 py-2 text-xs font-semibold min-h-[40px] whitespace-nowrap transition ${
                  law.active
                    ? 'bg-[#2ca372]/20 border border-[#2ca372]/50 text-[#6fe0b0]'
                    : 'bg-white/6 border border-white/15 text-[#b4c0cd] hover:text-white'
                }`}
              >
                {law.active ? (lang === 'ar' ? 'ساري المفعول' : 'Active') : (lang === 'ar' ? 'تفعيل القانون' : 'Enact Law')}
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
