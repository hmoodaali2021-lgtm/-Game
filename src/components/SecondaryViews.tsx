import React, { useMemo, useRef, useState } from 'react';
import { Download, Upload, Save, Trash2, PlusCircle, Languages, Sliders, Volume2 } from 'lucide-react';
import { formatGameDate, formatMoneyB, formatPopM, RESOURCE_META, TECH_META } from '../data/translations';
import {
  applyCheatAction,
  calculateMilitaryPower,
  resolveEventOption,
  syncAutoTreatiesNow,
  toggleAutoTrade,
  toggleAutoTreaties,
  type CheatAction,
} from '../engine/simulation';
import {
  getAmbientMode,
  getSoundVolume,
  isSoundEnabled,
  playSound,
  setAmbientMode,
  setSoundEnabled,
  setSoundVolume,
  type AmbientMode,
  type SoundEffect,
} from '../services/soundEngine';
import type { CampaignSummary, GameState, TechBranchKey } from '../types/game';
import { BarMeter, MiniLineChart } from './MiniChart';
import { PWAInstallButton } from './PWAControls';

interface ViewProps {
  state: GameState;
  onUpdateState: (updater: (prev: GameState) => GameState) => void;
}

export const ResearchView: React.FC<ViewProps> = ({ state, onUpdateState }) => {
  const lang = state.language;
  const c = state.countries[state.playerCountryId];

  const toggleResearch = (key: TechBranchKey) => {
    onUpdateState((prev) => {
      const next = structuredClone(prev);
      const node = next.countries[next.playerCountryId].research[key];
      node.researching = !node.researching;
      return next;
    });
  };

  const setFunding = (key: TechBranchKey, val: number) => {
    onUpdateState((prev) => {
      const next = structuredClone(prev);
      next.countries[next.playerCountryId].research[key].monthlyFundingM = val;
      return next;
    });
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-white/8 pb-4">
        <h1 className="text-2xl font-bold text-[#f5f7fa]">{lang === 'ar' ? 'البحث العلمي والتكنولوجيا' : 'Research & Technology'}</h1>
        <p className="text-xs text-[#98a6b5] mt-1">
          {lang === 'ar' ? '11 مساراً علمياً تتطلب تمويلاً ومؤسسات بحثية ووقتاً للارتقاء بالاقتصاد والجيش.' : '11 science branches driven by monthly funding, research institutions, and time.'}
        </p>
      </div>

      <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
        {(Object.keys(TECH_META) as TechBranchKey[]).map((key) => {
          const node = c.research[key];
          return (
            <div key={key} className="rounded-xl border border-white/10 bg-[#131c26] p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-[#f0f3f7]">{TECH_META[key][lang]}</h2>
                  <p className="text-[11px] text-[#8e9dac] mt-0.5">
                    {lang === 'ar' ? TECH_META[key].descAr : TECH_META[key].descEn}
                  </p>
                </div>
                <span className="num text-xs font-bold text-[#c9a24b] shrink-0">L{node.level}</span>
              </div>
              <div className="space-y-1">
                <div className="flex justify-between text-[11px] text-[#8e9dac] num">
                  <span>{node.institutions} {lang === 'ar' ? 'مؤسسة بحثية' : 'inst.'}</span>
                  <span>{Math.round(node.progress)}%</span>
                </div>
                <BarMeter value={node.progress} color={node.researching ? '#2ca372' : '#526378'} />
              </div>
              <div className="flex items-center justify-between gap-3">
                <input
                  type="range"
                  min={10}
                  max={400}
                  step={10}
                  value={node.monthlyFundingM}
                  onChange={(e) => setFunding(key, Number(e.target.value))}
                  className="flex-1 brass-slider"
                />
                <span className="text-xs num text-[#e6ebf0] w-16 text-end">${node.monthlyFundingM}M</span>
              </div>
              <button
                onClick={() => toggleResearch(key)}
                className={`w-full rounded-lg py-2 text-xs font-semibold min-h-[38px] ${
                  node.researching
                    ? 'bg-[#2ca372]/20 border border-[#2ca372]/50 text-[#6fe0b0]'
                    : 'border border-white/15 text-[#b4c0cd] hover:text-white'
                }`}
              >
                {node.researching ? (lang === 'ar' ? 'البحث نشط' : 'Researching') : (lang === 'ar' ? 'تفعيل المسار' : 'Resume Research')}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const TradeView: React.FC<ViewProps> = ({ state, onUpdateState }) => {
  const lang = state.language;
  const c = state.countries[state.playerCountryId];
  const balance = c.economy.exportsB - c.economy.importsB;
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const autoTreatiesOn = state.autoTreatiesEnabled !== false;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/8 pb-4">
        <div>
          <h1 className="text-2xl font-bold text-[#f5f7fa]">{lang === 'ar' ? 'التجارة الدولية والاتفاقيات التلقائية' : 'International Trade & Auto-Treaties'}</h1>
          <p className="text-xs text-[#98a6b5] mt-1">
            {lang === 'ar'
              ? 'العلاقة ≥ +45: اتفاقية تجارية تلقائية · ≥ +60: تعاون عسكري · ≥ +80: دفاع مشترك · ≤ -30: إلغاء تلقائي'
              : 'Rel ≥ +45: auto trade pact · ≥ +60: defense coop · ≥ +80: mutual defense · ≤ -30: auto-terminate'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => onUpdateState((prev) => toggleAutoTrade(prev))}
            className={`rounded-lg px-3.5 py-2 text-xs font-semibold min-h-[40px] whitespace-nowrap ${
              (c.economy.autoTradeEnabled ?? true)
                ? 'bg-[#2ca372]/20 border border-[#2ca372]/50 text-[#6fe0b0]'
                : 'border border-white/15 text-[#b4c0cd]'
            }`}
          >
            {(c.economy.autoTradeEnabled ?? true)
              ? (lang === 'ar' ? 'تداول تلقائي: مفعّل' : 'Auto-Trade: ON')
              : (lang === 'ar' ? 'تداول تلقائي: متوقف' : 'Auto-Trade: OFF')}
          </button>
          <button
            onClick={() => onUpdateState((prev) => toggleAutoTreaties(prev))}
            className={`rounded-lg px-3.5 py-2 text-xs font-semibold min-h-[40px] whitespace-nowrap ${
              autoTreatiesOn
                ? 'bg-[#4a80b8]/20 border border-[#4a80b8]/50 text-[#9dc4ef]'
                : 'border border-white/15 text-[#b4c0cd]'
            }`}
          >
            {autoTreatiesOn
              ? (lang === 'ar' ? 'اتفاقيات تلقائية: مفعّلة' : 'Auto-Treaties: ON')
              : (lang === 'ar' ? 'اتفاقيات تلقائية: متوقفة' : 'Auto-Treaties: OFF')}
          </button>
          <button
            onClick={() => {
              const res = syncAutoTreatiesNow(state);
              playSound('peace');
              onUpdateState(() => res.state);
              setSyncNotice(lang === 'ar' ? res.msgAr : res.msgEn);
            }}
            className="rounded-lg bg-[#c9a24b] px-4 py-2 text-xs font-bold text-[#0c1219] hover:bg-[#e2c170] min-h-[40px] whitespace-nowrap"
          >
            {lang === 'ar' ? 'مواءمة الاتفاقيات الآن' : 'Sync Treaties Now'}
          </button>
        </div>
      </div>

      {syncNotice && (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-[#c9a24b]/40 bg-[#c9a24b]/10 px-4 py-2.5 text-xs text-[#f2d080]">
          <span>{syncNotice}</span>
          <button onClick={() => setSyncNotice(null)} className="text-[#c5d0dc] hover:text-white">×</button>
        </div>
      )}

      <div className="grid sm:grid-cols-3 gap-4">
        <div className="rounded-xl border border-white/10 bg-[#131c26] p-4">
          <div className="text-xs text-[#8e9dac]">{lang === 'ar' ? 'الصادرات السنوية' : 'Exports'}</div>
          <div className="text-xl font-bold text-[#2ca372] num mt-1">{formatMoneyB(c.economy.exportsB, lang)}</div>
        </div>
        <div className="rounded-xl border border-white/10 bg-[#131c26] p-4">
          <div className="text-xs text-[#8e9dac]">{lang === 'ar' ? 'الواردات السنوية' : 'Imports'}</div>
          <div className="text-xl font-bold text-[#d6942a] num mt-1">{formatMoneyB(c.economy.importsB, lang)}</div>
        </div>
        <div className="rounded-xl border border-white/10 bg-[#131c26] p-4">
          <div className="text-xs text-[#8e9dac]">{lang === 'ar' ? 'الميزان التجاري' : 'Trade Balance'}</div>
          <div className={`text-xl font-bold num mt-1 ${balance >= 0 ? 'text-[#2ca372]' : 'text-[#cf4a4a]'}`}>
            {balance >= 0 ? '+' : ''}{formatMoneyB(balance, lang)}
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-white/10 bg-[#131c26] overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="border-b border-white/10 text-xs text-[#8e9dac]">
            <tr>
              <th className="text-start py-3 px-4">{lang === 'ar' ? 'الشريك التجاري' : 'Partner'}</th>
              <th className="text-start py-3 px-4">{lang === 'ar' ? 'السلع الرئيسية' : 'Primary Goods'}</th>
              <th className="text-start py-3 px-4">{lang === 'ar' ? 'حجم التبادل' : 'Volume'}</th>
              <th className="text-start py-3 px-4">{lang === 'ar' ? 'العلاقة' : 'Relation'}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/6">
            {c.tradePartners.map((tp) => {
              const p = state.countries[tp.countryId];
              const rel = state.relations[c.id]?.[tp.countryId] ?? 0;
              return (
                <tr key={tp.countryId}>
                  <td className="py-3 px-4 font-semibold text-[#f0f3f7]">
                    {p ? `${p.flag} ${lang === 'ar' ? p.nameAr : p.nameEn}` : tp.countryId}
                  </td>
                  <td className="py-3 px-4 text-xs text-[#b4c0cd]">{lang === 'ar' ? tp.primaryGoodsAr : tp.primaryGoodsEn}</td>
                  <td className="py-3 px-4 num text-[#c9a24b] font-semibold">${tp.volumeB}B</td>
                  <td className="py-3 px-4 num text-xs text-[#98a6b5]">{rel > 0 ? `+${rel}` : rel}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {(c.economy.autoTradeLedger ?? []).length > 0 && (
        <div className="rounded-xl border border-white/10 bg-[#131c26] overflow-x-auto">
          <div className="p-4 border-b border-white/8 text-sm font-bold text-[#f0f3f7]">
            {lang === 'ar' ? 'أحدث عمليات الشراء والبيع التلقائية حسب العلاقات' : 'Recent Automated Resource Trades (By Relations)'}
          </div>
          <table className="w-full text-xs">
            <thead className="border-b border-white/8 text-[#8e9dac]">
              <tr>
                <th className="text-start py-2.5 px-4">{lang === 'ar' ? 'التاريخ' : 'Date'}</th>
                <th className="text-start py-2.5 px-4">{lang === 'ar' ? 'النوع' : 'Type'}</th>
                <th className="text-start py-2.5 px-4">{lang === 'ar' ? 'المنتج' : 'Resource'}</th>
                <th className="text-start py-2.5 px-4">{lang === 'ar' ? 'الشريك' : 'Partner'}</th>
                <th className="text-start py-2.5 px-4">{lang === 'ar' ? 'العلاقة' : 'Rel'}</th>
                <th className="text-start py-2.5 px-4">{lang === 'ar' ? 'الكمية' : 'Units'}</th>
                <th className="text-start py-2.5 px-4">{lang === 'ar' ? 'القيمة' : 'Value'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/6">
              {(c.economy.autoTradeLedger ?? []).slice(0, 10).map((row) => {
                const cp = row.counterpartId ? state.countries[row.counterpartId] : undefined;
                const relVal = row.relationScore ?? (cp ? state.relations[c.id]?.[cp.id] ?? 0 : undefined);
                return (
                  <tr key={row.id}>
                    <td className="py-2 px-4 text-[#98a6b5] whitespace-nowrap">{row.dateLabel}</td>
                    <td className={`py-2 px-4 font-semibold ${row.action === 'sell' ? 'text-[#2ca372]' : 'text-[#d6942a]'}`}>
                      {row.action === 'sell' ? (lang === 'ar' ? 'بيع' : 'Sell') : (lang === 'ar' ? 'شراء' : 'Buy')}
                    </td>
                    <td className="py-2 px-4 text-[#e6ebf0]">{RESOURCE_META[row.resourceKey][lang]}</td>
                    <td className="py-2 px-4 text-[#c5d0dc] whitespace-nowrap">{cp ? `${cp.flag} ${lang === 'ar' ? cp.nameAr : cp.nameEn}` : '—'}</td>
                    <td className={`py-2 px-4 num font-semibold ${relVal !== undefined && relVal >= 45 ? 'text-[#2ca372]' : relVal !== undefined && relVal < 0 ? 'text-[#cf4a4a]' : 'text-[#98a6b5]'}`}>
                      {relVal !== undefined ? (relVal >= 0 ? `+${relVal}` : relVal) : '—'}
                    </td>
                    <td className="py-2 px-4 num">{row.units}</td>
                    <td className="py-2 px-4 num">${row.valueM}M</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

export const IntelligenceView: React.FC<ViewProps> = ({ state }) => {
  const lang = state.language;
  const c = state.countries[state.playerCountryId];
  const rivals = Object.values(state.countries)
    .filter((o) => o.id !== c.id)
    .map((o) => ({
      country: o,
      rel: state.relations[c.id]?.[o.id] ?? 0,
      power: calculateMilitaryPower(o),
    }))
    .sort((a, b) => a.rel - b.rel)
    .slice(0, 10);

  return (
    <div className="space-y-6">
      <div className="border-b border-white/8 pb-4">
        <h1 className="text-2xl font-bold text-[#f5f7fa]">{lang === 'ar' ? 'الأمن الوطني والاستخبارات' : 'Intelligence & National Security'}</h1>
        <p className="text-xs text-[#98a6b5] mt-1">
          {lang === 'ar' ? `مؤشر الأمن الداخلي: ${Math.round(c.government.securityIndex)}% · مخاطر الاحتجاج: ${Math.round(c.population.protestRisk)}%` : `Internal Security: ${Math.round(c.government.securityIndex)}% · Unrest Risk: ${Math.round(c.population.protestRisk)}%`}
        </p>
      </div>

      <div className="rounded-xl border border-white/10 bg-[#131c26] overflow-x-auto">
        <div className="p-4 border-b border-white/8 text-sm font-bold text-[#f0f3f7]">
          {lang === 'ar' ? 'تقييم التوتر والموازنة العسكرية للدول الإقليمية' : 'Regional Tension & Capability Assessment'}
        </div>
        <table className="w-full text-sm">
          <thead className="border-b border-white/10 text-xs text-[#8e9dac]">
            <tr>
              <th className="text-start py-3 px-4">{lang === 'ar' ? 'الدولة' : 'Country'}</th>
              <th className="text-start py-3 px-4">{lang === 'ar' ? 'العلاقة' : 'Relation'}</th>
              <th className="text-start py-3 px-4">{lang === 'ar' ? 'القوة العسكرية' : 'Mil. Power'}</th>
              <th className="text-start py-3 px-4">{lang === 'ar' ? 'الاستقرار' : 'Stability'}</th>
              <th className="text-start py-3 px-4">{lang === 'ar' ? 'الأولوية' : 'Focus'}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/6">
            {rivals.map(({ country, rel, power }) => (
              <tr key={country.id}>
                <td className="py-3 px-4 font-semibold text-[#f0f3f7]">
                  {country.flag} {lang === 'ar' ? country.nameAr : country.nameEn}
                </td>
                <td className={`py-3 px-4 num font-semibold ${rel < -20 ? 'text-[#cf4a4a]' : rel < 15 ? 'text-[#d6942a]' : 'text-[#2ca372]'}`}>
                  {rel > 0 ? `+${rel}` : rel}
                </td>
                <td className="py-3 px-4 num text-[#b4c0cd]">{power.toLocaleString()}</td>
                <td className="py-3 px-4 num text-[#98a6b5]">{Math.round(country.government.stability)}%</td>
                <td className="py-3 px-4 text-xs text-[#98a6b5]">{country.aiPolicyPriority}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export const NewsView: React.FC<ViewProps> = ({ state, onUpdateState }) => {
  const lang = state.language;

  return (
    <div className="space-y-6">
      <div className="border-b border-white/8 pb-4">
        <h1 className="text-2xl font-bold text-[#f5f7fa]">{lang === 'ar' ? 'الأخبار والأحداث العالمية' : 'Global News & Events'}</h1>
      </div>

      <div className="space-y-4">
        {state.events.map((evt) => (
          <article key={evt.id} className="rounded-xl border border-white/10 bg-[#131c26] p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-[#f0f3f7]">{lang === 'ar' ? evt.titleAr : evt.titleEn}</h2>
              <span className={`text-xs font-medium ${evt.severity === 'critical' ? 'text-[#cf4a4a]' : evt.severity === 'warning' ? 'text-[#d6942a]' : 'text-[#8e9dac]'}`}>
                {evt.dateLabel} · {evt.resolved ? (lang === 'ar' ? 'تمت المعالجة' : 'Resolved') : (lang === 'ar' ? 'ينتظر قراراً' : 'Action Needed')}
              </span>
            </div>
            <p className="text-sm text-[#c5d0dc] leading-relaxed">{lang === 'ar' ? evt.bodyAr : evt.bodyEn}</p>
            {!evt.resolved && evt.options && (
              <div className="grid sm:grid-cols-2 gap-3 pt-2">
                {evt.options.map((opt) => (
                  <button
                    key={opt.id}
                    onClick={() => onUpdateState((prev) => resolveEventOption(prev, evt.id, opt.id))}
                    className="text-start rounded-lg border border-white/12 bg-[#0f1722] p-3.5 hover:border-[#c9a24b] transition"
                  >
                    <div className="text-sm font-semibold text-[#e2c170]">{lang === 'ar' ? opt.labelAr : opt.labelEn}</div>
                    <div className="text-xs text-[#98a6b5] mt-1">{lang === 'ar' ? opt.descAr : opt.descEn}</div>
                  </button>
                ))}
              </div>
            )}
          </article>
        ))}
      </div>
    </div>
  );
};

export const StatsView: React.FC<ViewProps> = ({ state }) => {
  const lang = state.language;
  const [sortBy, setSortBy] = useState<'gdp' | 'pop' | 'mil' | 'stab'>('gdp');
  const player = state.countries[state.playerCountryId];

  const rows = useMemo(() => {
    const list = Object.values(state.countries).map((c) => ({
      c,
      mil: calculateMilitaryPower(c),
    }));
    list.sort((a, b) => {
      if (sortBy === 'gdp') return b.c.economy.gdpB - a.c.economy.gdpB;
      if (sortBy === 'pop') return b.c.population.totalM - a.c.population.totalM;
      if (sortBy === 'mil') return b.mil - a.mil;
      return b.c.government.stability - a.c.government.stability;
    });
    return list;
  }, [state.countries, sortBy]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/8 pb-4">
        <h1 className="text-2xl font-bold text-[#f5f7fa]">{lang === 'ar' ? 'الإحصاءات والتصنيفات العالمية' : 'Statistics & World Rankings'}</h1>
        <div className="flex items-center gap-1 rounded-lg bg-[#131c26] p-1 border border-white/10">
          {([
            ['gdp', lang === 'ar' ? 'الناتج' : 'GDP'],
            ['pop', lang === 'ar' ? 'السكان' : 'Pop'],
            ['mil', lang === 'ar' ? 'الجيش' : 'Military'],
            ['stab', lang === 'ar' ? 'الاستقرار' : 'Stability'],
          ] as const).map(([k, lbl]) => (
            <button
              key={k}
              onClick={() => setSortBy(k)}
              className={`px-3 py-1.5 text-xs rounded-md font-medium whitespace-nowrap ${sortBy === k ? 'bg-[#c9a24b] text-[#0c1219] font-semibold' : 'text-[#98a6b5] hover:text-white'}`}
            >
              {lbl}
            </button>
          ))}
        </div>
      </div>

      <div className="grid lg:grid-cols-2 gap-4">
        <div className="rounded-xl border border-white/10 bg-[#131c26] p-5">
          <h2 className="text-sm font-bold text-[#f0f3f7] mb-3">{lang === 'ar' ? 'مسار التضخم (%)' : 'Inflation History (%)'}</h2>
          <MiniLineChart data={player.economy.history.map((h) => ({ label: h.label.slice(5), value: h.inflationPct }))} color="#d6942a" suffix="%" />
        </div>
        <div className="rounded-xl border border-white/10 bg-[#131c26] p-5">
          <h2 className="text-sm font-bold text-[#f0f3f7] mb-3">{lang === 'ar' ? 'مسار الدين العام ($B)' : 'Public Debt History ($B)'}</h2>
          <MiniLineChart data={player.economy.history.map((h) => ({ label: h.label.slice(5), value: h.debtB }))} color="#cf4a4a" prefix="$" />
        </div>
      </div>

      <div className="rounded-xl border border-white/10 bg-[#131c26] overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="border-b border-white/10 text-xs text-[#8e9dac]">
            <tr>
              <th className="text-start py-3 px-4">#</th>
              <th className="text-start py-3 px-4">{lang === 'ar' ? 'الدولة' : 'Nation'}</th>
              <th className="text-start py-3 px-4">{lang === 'ar' ? 'الناتج المحلي' : 'GDP'}</th>
              <th className="text-start py-3 px-4">{lang === 'ar' ? 'السكان' : 'Population'}</th>
              <th className="text-start py-3 px-4">{lang === 'ar' ? 'القوة العسكرية' : 'Mil. Power'}</th>
              <th className="text-start py-3 px-4">{lang === 'ar' ? 'الاستقرار' : 'Stability'}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/6">
            {rows.map((r, idx) => (
              <tr key={r.c.id} className={r.c.id === player.id ? 'bg-[#c9a24b]/10' : 'hover:bg-white/3'}>
                <td className="py-2.5 px-4 num text-xs text-[#8e9dac]">{idx + 1}</td>
                <td className="py-2.5 px-4 font-semibold text-[#f0f3f7]">
                  {r.c.flag} {lang === 'ar' ? r.c.nameAr : r.c.nameEn}
                </td>
                <td className="py-2.5 px-4 num text-xs">{formatMoneyB(r.c.economy.gdpB, lang)}</td>
                <td className="py-2.5 px-4 num text-xs text-[#b4c0cd]">{formatPopM(r.c.population.totalM, lang)}</td>
                <td className="py-2.5 px-4 num text-xs text-[#c9a24b]">{r.mil.toLocaleString()}</td>
                <td className="py-2.5 px-4 num text-xs text-[#98a6b5]">{Math.round(r.c.government.stability)}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

interface SettingsViewProps extends ViewProps {
  campaigns: CampaignSummary[];
  onManualSave: () => void;
  onExport: () => void;
  onImport: (file: File) => void;
  onLoadCampaign: (id: string) => void;
  onDeleteCampaign: (id: string) => void;
  onReturnTitle: () => void;
  onToggleLang: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  state,
  onUpdateState,
  campaigns,
  onManualSave,
  onExport,
  onImport,
  onLoadCampaign,
  onDeleteCampaign,
  onReturnTitle,
  onToggleLang,
}) => {
  const lang = state.language;
  const fileRef = useRef<HTMLInputElement>(null);
  const [cheatNotice, setCheatNotice] = useState<string | null>(null);
  const [sfxEnabled, setSfxEnabled] = useState<boolean>(() => isSoundEnabled());
  const [sfxVolume, setSfxVolume] = useState<number>(() => Math.round(getSoundVolume() * 100));
  const [ambient, setAmbient] = useState<AmbientMode>(() => getAmbientMode());

  const testSounds: { id: SoundEffect; ar: string; en: string }[] = [
    { id: 'artillery', ar: 'قصف مدفعي', en: 'Artillery Blast' },
    { id: 'jet', ar: 'مقاتلة نفاثة', en: 'Fighter Jet' },
    { id: 'radar', ar: 'رادار دفاع جوي', en: 'Radar Ping' },
    { id: 'naval_horn', ar: 'صفارة بارجة', en: 'Warship Horn' },
    { id: 'war_alert', ar: 'إنذار الحرب', en: 'War Alert' },
    { id: 'exercise', ar: 'مناورة عسكرية', en: 'Military Drill' },
    { id: 'arms_order', ar: 'صفقة سلاح', en: 'Arms Lock' },
    { id: 'peace', ar: 'معاهدة سلام', en: 'Peace Fanfare' },
  ];

  const cheatButtons: { id: CheatAction; ar: string; en: string }[] = [
    { id: 'add_cash_50b', ar: '+$50 مليار للخزينة', en: '+$50B Treasury' },
    { id: 'add_cash_500b', ar: '+$500 مليار للخزينة', en: '+$500B Treasury' },
    { id: 'zero_debt', ar: 'تصفير الدين وخفض التضخم', en: 'Zero Debt & 2% Inflation' },
    { id: 'max_stability', ar: 'أقصى استقرار وشعبية ورضا', en: 'Max Stability & Approval' },
    { id: 'max_military', ar: 'جاهزية وتدريب الجيش 100%', en: 'Max Military 100%' },
    { id: 'instant_orders', ar: 'تسليم صفقات الأسلحة فوراً', en: 'Instant Arms Delivery' },
    { id: 'max_tech', ar: 'ترقية كل الأبحاث لمستوى 10', en: 'Max All Tech (L10)' },
    { id: 'all_allies', ar: 'علاقات +100 مع كل الدول', en: 'All Nations +100 Ally' },
    { id: 'boost_gdp', ar: 'رفع الناتج المحلي +50%', en: 'Boost GDP +50%' },
    { id: 'fill_resources', ar: 'تعبئة كل الموارد (تجاوز الواقعية)', en: 'Fill All Resources' },
  ];

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="border-b border-white/8 pb-4">
        <h1 className="text-2xl font-bold text-[#f5f7fa]">{lang === 'ar' ? 'الإعدادات والحفظ والعمل دون اتصال' : 'Settings, Saves & Offline Mode'}</h1>
      </div>

      <input
        ref={fileRef}
        type="file"
        accept="application/json,.json"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onImport(f);
          e.target.value = '';
        }}
      />

      <div className="rounded-xl border border-white/10 bg-[#131c26] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-[#f0f3f7]">{lang === 'ar' ? 'اللغة واتجاه الواجهة' : 'Language & Direction'}</h2>
            <p className="text-xs text-[#8e9dac]">{lang === 'ar' ? 'العربية (RTL) هي اللغة الأساسية مع دعم الإنجليزية.' : 'Arabic (RTL) primary with full English (LTR) support.'}</p>
          </div>
          <button
            onClick={onToggleLang}
            className="inline-flex items-center gap-2 rounded-lg border border-white/15 px-4 py-2 text-xs font-semibold text-[#e6ebf0] hover:bg-white/6 min-h-[40px]"
          >
            <Languages className="w-4 h-4 text-[#c9a24b]" />
            <span>{lang === 'ar' ? 'Switch to English' : 'التبديل إلى العربية'}</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/8 pt-4">
          <div>
            <h2 className="text-sm font-bold text-[#f0f3f7]">{lang === 'ar' ? 'وضع الذكاء الاصطناعي الدبلوماسي' : 'Diplomatic AI Mode'}</h2>
            <p className="text-xs text-[#8e9dac]">
              {lang === 'ar'
                ? 'هجين: يستخدم Gemini عبر الخادم عند توفر الاتصال ويعود تلقائياً للمحرك المحلي عند انقطاع الشبكة.'
                : 'Hybrid: Uses server-side Gemini when online and automatically falls back to local deterministic AI offline.'}
            </p>
          </div>
          <div className="flex gap-1 rounded-lg bg-[#0c1219] p-1 border border-white/10">
            <button
              onClick={() => onUpdateState((p) => ({ ...p, aiMode: 'hybrid' }))}
              className={`px-3 py-1.5 rounded text-xs font-medium min-h-[34px] ${state.aiMode === 'hybrid' ? 'bg-[#c9a24b] text-[#0c1219] font-semibold' : 'text-[#98a6b5]'}`}
            >
              {lang === 'ar' ? 'هجين' : 'Hybrid'}
            </button>
            <button
              onClick={() => onUpdateState((p) => ({ ...p, aiMode: 'offline' }))}
              className={`px-3 py-1.5 rounded text-xs font-medium min-h-[34px] ${state.aiMode === 'offline' ? 'bg-[#c9a24b] text-[#0c1219] font-semibold' : 'text-[#98a6b5]'}`}
            >
              {lang === 'ar' ? 'محلي فقط' : 'Offline Only'}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/8 pt-4">
          <div>
            <h2 className="text-sm font-bold text-[#f0f3f7]">{lang === 'ar' ? 'تثبيت التطبيق (PWA)' : 'Install App (PWA)'}</h2>
            <p className="text-xs text-[#8e9dac]">{lang === 'ar' ? 'ثبّت اللعبة على هاتف Android أو الحاسوب للعمل دون إنترنت.' : 'Install on Android or desktop for full offline play.'}</p>
          </div>
          <PWAInstallButton lang={lang} />
        </div>
      </div>

      {/* Audio & War Sound Effects */}
      <div className="rounded-xl border border-white/10 bg-[#131c26] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Volume2 className="w-4 h-4 text-[#c9a24b] mt-0.5 shrink-0" />
            <div>
              <h2 className="text-sm font-bold text-[#f0f3f7]">
                {lang === 'ar' ? 'الأصوات الحربية والعسكرية وأصوات الأزرار' : 'War, Military & Interactive UI Audio'}
              </h2>
              <p className="text-xs text-[#8e9dac]">
                {lang === 'ar'
                  ? 'مؤثرات صوتية تفاعلية للأزرار، القصف المدفعي، الطيران الحربي، الرادار، الأساطيل وإنذار الحرب (تعمل دون إنترنت).'
                  : 'Procedural offline audio for button clicks, artillery, jets, radar, naval horns, and war alerts.'}
              </p>
            </div>
          </div>
          <button
            data-silent
            onClick={() => {
              const next = !sfxEnabled;
              setSoundEnabled(next);
              setSfxEnabled(next);
              if (next) playSound('confirm');
            }}
            className={`rounded-lg px-4 py-2 text-xs font-bold min-h-[38px] ${
              sfxEnabled
                ? 'bg-[#2ca372]/20 border border-[#2ca372]/50 text-[#6fe0b0]'
                : 'border border-white/15 text-[#98a6b5]'
            }`}
          >
            {sfxEnabled ? (lang === 'ar' ? 'الصوت: مفعّل' : 'Audio: ON') : (lang === 'ar' ? 'الصوت: مكتوم' : 'Audio: OFF')}
          </button>
        </div>

        <div className="grid sm:grid-cols-2 gap-4 border-t border-white/8 pt-4">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#c5d0dc]">{lang === 'ar' ? 'مستوى الصوت العام' : 'Master Volume'}</span>
              <span className="num text-[#c9a24b] font-semibold">{sfxVolume}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={sfxVolume}
              onChange={(e) => {
                const v = Number(e.target.value);
                setSfxVolume(v);
                setSoundVolume(v / 100);
              }}
              className="w-full brass-slider"
            />
          </div>

          <div className="space-y-1.5">
            <div className="text-xs text-[#c5d0dc]">{lang === 'ar' ? 'الأجواء الخلفية المستمرة' : 'Ambient Background'}</div>
            <div className="flex gap-1.5">
              {([
                ['off', lang === 'ar' ? 'إيقاف' : 'Off'],
                ['command', lang === 'ar' ? 'غرفة القيادة' : 'Command'],
                ['war', lang === 'ar' ? 'أجواء الحرب' : 'War Zone'],
              ] as const).map(([mode, label]) => (
                <button
                  key={mode}
                  onClick={() => {
                    setAmbient(mode);
                    setAmbientMode(mode);
                  }}
                  className={`flex-1 rounded-md py-1.5 text-xs font-medium min-h-[36px] ${
                    ambient === mode
                      ? 'bg-[#c9a24b] text-[#0c1219] font-bold'
                      : 'bg-[#0f1722] border border-white/10 text-[#98a6b5]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="border-t border-white/8 pt-4 space-y-2">
          <div className="text-xs text-[#98a6b5]">{lang === 'ar' ? 'تجربة المؤثرات الصوتية:' : 'Test Sound Effects:'}</div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {testSounds.map((s) => (
              <button
                key={s.id}
                data-silent
                onClick={() => {
                  if (!sfxEnabled) {
                    setSoundEnabled(true);
                    setSfxEnabled(true);
                  }
                  playSound(s.id);
                }}
                className="rounded-lg border border-white/12 bg-[#0f1722] px-3 py-2 text-xs text-[#e6ebf0] hover:border-[#c9a24b]/60 hover:text-[#f2d080] min-h-[38px]"
              >
                {lang === 'ar' ? s.ar : s.en}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Save / Load Actions */}
      <div className="rounded-xl border border-white/10 bg-[#131c26] p-5 space-y-4">
        <h2 className="text-sm font-bold text-[#f0f3f7]">{lang === 'ar' ? 'إدارة الحفظ والحملات' : 'Save & Campaign Manager'}</h2>
        <div className="flex flex-wrap gap-2.5">
          <button
            onClick={onManualSave}
            className="inline-flex items-center gap-2 rounded-lg bg-[#c9a24b] px-4 py-2 text-xs font-bold text-[#0c1219] hover:bg-[#e2c170] min-h-[42px]"
          >
            <Save className="w-4 h-4" />
            <span>{lang === 'ar' ? 'حفظ يدوي الآن' : 'Save Now'}</span>
          </button>
          <button
            onClick={onExport}
            className="inline-flex items-center gap-2 rounded-lg border border-white/15 px-4 py-2 text-xs font-medium text-[#e6ebf0] hover:bg-white/6 min-h-[42px]"
          >
            <Download className="w-4 h-4" />
            <span>{lang === 'ar' ? 'تصدير ملف حفظ JSON' : 'Export Save JSON'}</span>
          </button>
          <button
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-lg border border-white/15 px-4 py-2 text-xs font-medium text-[#e6ebf0] hover:bg-white/6 min-h-[42px]"
          >
            <Upload className="w-4 h-4" />
            <span>{lang === 'ar' ? 'استيراد حفظ' : 'Import Save'}</span>
          </button>
          <button
            onClick={onReturnTitle}
            className="inline-flex items-center gap-2 rounded-lg border border-white/15 px-4 py-2 text-xs font-medium text-[#e6ebf0] hover:bg-white/6 min-h-[42px]"
          >
            <PlusCircle className="w-4 h-4" />
            <span>{lang === 'ar' ? 'حملة جديدة / الشاشة الرئيسية' : 'New Campaign / Title'}</span>
          </button>
        </div>

        <div className="divide-y divide-white/8 pt-2">
          {campaigns.map((cmp) => (
            <div key={cmp.campaignId} className="flex items-center justify-between gap-3 py-2.5 text-sm">
              <button
                onClick={() => onLoadCampaign(cmp.campaignId)}
                className="flex-1 text-start flex items-center gap-3 hover:opacity-85"
              >
                <span className="text-xl">{cmp.flag}</span>
                <div>
                  <div className="font-semibold text-[#f0f3f7]">
                    {lang === 'ar' ? cmp.playerCountryNameAr : cmp.playerCountryNameEn}
                    {cmp.campaignId === state.campaignId ? (lang === 'ar' ? ' (الحالية)' : ' (Active)') : ''}
                  </div>
                  <div className="text-xs text-[#8e9dac] num">
                    {formatGameDate(cmp.year, cmp.month, lang)} · {formatMoneyB(cmp.gdpB, lang)}
                  </div>
                </div>
              </button>
              <button
                onClick={() => onDeleteCampaign(cmp.campaignId)}
                aria-label={lang === 'ar' ? 'حذف' : 'Delete'}
                className="p-2 text-[#7f8ea0] hover:text-[#cf4a4a]"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Cheat / Sandbox Mode */}
      <div className="rounded-xl border border-[#c9a24b]/30 bg-[#131c26] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Sliders className="w-4 h-4 text-[#c9a24b] mt-0.5 shrink-0" />
            <div>
              <h2 className="text-sm font-bold text-[#f5f7fa]">
                {lang === 'ar' ? 'وضع الغش والتحكم الحر (Sandbox / Cheat Mode)' : 'Cheat / Sandbox Mode'}
              </h2>
              <p className="text-xs text-[#8e9dac]">
                {lang === 'ar'
                  ? 'خيار اختياري لتجربة السيناريوهات وتفعيل صلاحيات مالية وعسكرية ودبلوماسية فورية.'
                  : 'Optional sandbox toggle granting instant economic, military, tech, and diplomatic overrides.'}
              </p>
            </div>
          </div>
          <button
            onClick={() => onUpdateState((prev) => ({ ...prev, cheatModeEnabled: !prev.cheatModeEnabled }))}
            className={`rounded-lg px-4 py-2 text-xs font-bold min-h-[40px] whitespace-nowrap transition ${
              state.cheatModeEnabled
                ? 'bg-[#c9a24b] text-[#0c1219]'
                : 'border border-white/15 text-[#b4c0cd] hover:text-white'
            }`}
          >
            {state.cheatModeEnabled
              ? (lang === 'ar' ? 'وضع الغش: مفعّل' : 'Cheat Mode: ON')
              : (lang === 'ar' ? 'تفعيل وضع الغش' : 'Enable Cheat Mode')}
          </button>
        </div>

        {cheatNotice && (
          <div className="rounded-lg border border-[#2ca372]/40 bg-[#2ca372]/10 px-3.5 py-2 text-xs text-[#7fe6bc] flex justify-between">
            <span>{cheatNotice}</span>
            <button onClick={() => setCheatNotice(null)}>×</button>
          </div>
        )}

        {state.cheatModeEnabled && (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5 pt-1">
            {cheatButtons.map((btn) => (
              <button
                key={btn.id}
                onClick={() => {
                  const res = applyCheatAction(state, btn.id);
                  if (res.ok) onUpdateState(() => res.state);
                  setCheatNotice(lang === 'ar' ? res.msgAr : res.msgEn);
                }}
                className="rounded-lg border border-[#c9a24b]/30 bg-[#0f1722] px-3 py-2.5 text-xs font-semibold text-[#e2c170] hover:bg-[#c9a24b]/15 min-h-[42px] transition text-start"
              >
                {lang === 'ar' ? btn.ar : btn.en}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Data sources disclaimer */}
      <div className="rounded-xl border border-white/8 bg-[#0f1722] p-4 text-xs text-[#8e9dac] leading-relaxed">
        <div className="font-semibold text-[#c5d0dc] mb-1">
          {lang === 'ar' ? 'مصادر البيانات والشفافية' : 'Data Sources & Baseline Notice'}
        </div>
        {lang === 'ar'
          ? 'تستخدم اللعبة تقديرات أساسية تقريبية لعام 2024 مستوحاة من نطاقات البنك الدولي وصندوق النقد الدولي والأمم المتحدة لأغراض المحاكاة الاستراتيجية فقط، ولا تُقدَّم كإحصاءات تاريخية رسمية حيّة. أسعار ومواصفات المعدات العسكرية استرشادية لأغراض التوازن داخل اللعبة.'
          : 'Baseline figures represent approximate 2024 estimates modeled on World Bank, IMF, and UN indicative scales for grand strategy simulation only, not verified live feeds. Equipment costs and ratings are indicative simulation parameters.'}
      </div>
    </div>
  );
};
