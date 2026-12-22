import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Building2,
  MessageSquare,
  Search,
  Shield,
  TrendingUp,
  X,
} from 'lucide-react';
import { getWeaponImageUrl } from '../data/equipmentCatalog';
import { formatGameDate, formatMoneyB } from '../data/translations';
import { getEffectiveInvestmentArticles } from '../engine/globalSystems';
import { getEffectiveArmsDeals } from '../engine/simulation';
import type { ArmsDealRecord, GameState } from '../types/game';

interface ArmsMagazineViewProps {
  state: GameState;
  onOpenDiplomacy?: (countryId: string) => void;
  onOpenMilitary?: () => void;
}

type FilterCategory = 'all' | ArmsDealRecord['category'];

const CATEGORY_META: Record<FilterCategory, { ar: string; en: string; color: string }> = {
  all: { ar: 'الكل', en: 'All', color: '#c9a24b' },
  mega_deal: { ar: 'صفقات كبرى', en: 'Mega Deals', color: '#e2c170' },
  aviation: { ar: 'طيران ومقاتلات', en: 'Aviation', color: '#4a9ec9' },
  air_defense: { ar: 'دفاع جوي', en: 'Air Defense', color: '#7ea6e0' },
  naval: { ar: 'بحرية', en: 'Naval', color: '#3aa6b9' },
  armor: { ar: 'دروع ودبابات', en: 'Armor', color: '#c9a24b' },
  artillery: { ar: 'مدفعية وصواريخ', en: 'Artillery', color: '#d6942a' },
  drones: { ar: 'مسيرات', en: 'Drones', color: '#2ca372' },
  embargo: { ar: 'حظر أممي', en: 'Embargo', color: '#cf4a4a' },
};

function getDealCoverImage(deal: ArmsDealRecord): string {
  if (deal.category === 'embargo') {
    return getWeaponImageUrl('Air Defense', 'land', 'Patriot');
  }
  const first = deal.items[0];
  if (first) {
    return getWeaponImageUrl(deal.category === 'air_defense' ? 'Air Defense' : deal.category === 'drones' ? 'Drone' : deal.category === 'artillery' ? 'Artillery' : first.name, first.branch, first.name);
  }
  if (deal.category === 'naval') return getWeaponImageUrl('Frigate', 'naval', 'FREMM');
  if (deal.category === 'armor') return getWeaponImageUrl('Tank', 'land', 'Abrams');
  if (deal.category === 'drones') return getWeaponImageUrl('Drone', 'air', 'TB2');
  return getWeaponImageUrl('Fighter', 'air', 'Rafale');
}

function getSourceLabel(source: ArmsDealRecord['source'], lang: 'ar' | 'en'): string {
  if (source === 'chat') return lang === 'ar' ? 'اتفاق مباشر عبر القادة' : 'Leader Summit Deal';
  if (source === 'procurement') return lang === 'ar' ? 'عقد تسليح وزاري' : 'Ministry Contract';
  if (source === 'ai') return lang === 'ar' ? 'صفقة دولية مرصودة' : 'Global Monitor';
  return lang === 'ar' ? 'رصد افتتاحي للترسانة' : 'Baseline Roster Brief';
}

function getStatusMeta(status: ArmsDealRecord['status'], lang: 'ar' | 'en'): { label: string; color: string } {
  if (status === 'blocked') return { label: lang === 'ar' ? 'معلّق بحظر أممي' : 'Embargoed', color: '#cf4a4a' };
  if (status === 'delivered') return { label: lang === 'ar' ? 'تم التسليم / نشط بالأسطول' : 'In Active Service', color: '#2ca372' };
  return { label: lang === 'ar' ? 'قيد التوريد والتنفيذ' : 'Active Delivery', color: '#e2c170' };
}

export const ArmsMagazineView: React.FC<ArmsMagazineViewProps> = ({
  state,
  onOpenDiplomacy,
  onOpenMilitary,
}) => {
  const lang = state.language;
  const isRtl = lang === 'ar';
  const [edition, setEdition] = useState<'arms' | 'investments'>('arms');
  const [category, setCategory] = useState<FilterCategory>('all');
  const [onlyMine, setOnlyMine] = useState(false);
  const [query, setQuery] = useState('');
  const [selectedDeal, setSelectedDeal] = useState<ArmsDealRecord | null>(null);

  const allDeals = useMemo(() => getEffectiveArmsDeals(state), [state]);
  const investmentArticles = useMemo(() => getEffectiveInvestmentArticles(state), [state]);
  const liveDealsCount = (state.armsDeals ?? []).length;

  const filteredDeals = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allDeals.filter((d) => {
      if (category !== 'all' && d.category !== category) return false;
      if (onlyMine && d.buyerId !== state.playerCountryId && d.sellerId !== state.playerCountryId) return false;
      if (q) {
        const buyer = state.countries[d.buyerId];
        const hay = [
          d.headlineAr,
          d.headlineEn,
          d.sellerNameAr,
          d.sellerNameEn,
          buyer?.nameAr ?? '',
          buyer?.nameEn ?? '',
          ...d.items.map((i) => i.name),
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allDeals, category, onlyMine, query, state.countries, state.playerCountryId]);

  // Featured cover story: prioritize latest embargo or mega chat deal, else largest live deal, else top featured
  const coverDeal = useMemo(() => {
    if (filteredDeals.length === 0) return null;
    const liveMega = filteredDeals.find((d) => d.source === 'chat' && d.valueB >= 10);
    if (liveMega) return liveMega;
    const latestLive = filteredDeals.find((d) => d.source !== 'baseline' && d.featured);
    if (latestLive) return latestLive;
    return [...filteredDeals].sort((a, b) => b.valueB - a.valueB)[0];
  }, [filteredDeals]);

  const gridDeals = useMemo(
    () => filteredDeals.filter((d) => d.id !== coverDeal?.id),
    [filteredDeals, coverDeal]
  );

  // Market analytics derived strictly from real tracked deals
  const stats = useMemo(() => {
    const validDeals = allDeals.filter((d) => d.category !== 'embargo');
    const totalVolB = validDeals.reduce((s, d) => s + d.valueB, 0);
    const largest = [...validDeals].sort((a, b) => b.valueB - a.valueB)[0] ?? null;
    const activeCount = validDeals.filter((d) => d.status === 'active').length;

    const importerTotals: Record<string, number> = {};
    const exporterTotals: Record<string, { labelAr: string; labelEn: string; val: number; id?: string }> = {};
    for (const d of validDeals) {
      importerTotals[d.buyerId] = (importerTotals[d.buyerId] ?? 0) + d.valueB;
      const exKey = d.sellerId ?? d.sellerNameEn;
      if (!exporterTotals[exKey]) {
        exporterTotals[exKey] = { labelAr: d.sellerNameAr, labelEn: d.sellerNameEn, val: 0, id: d.sellerId };
      }
      exporterTotals[exKey].val += d.valueB;
    }

    const topImporters = Object.entries(importerTotals)
      .map(([id, val]) => ({ id, val, c: state.countries[id] }))
      .filter((x) => Boolean(x.c))
      .sort((a, b) => b.val - a.val)
      .slice(0, 5);

    const topExporters = Object.values(exporterTotals)
      .sort((a, b) => b.val - a.val)
      .slice(0, 5);

    const embargoed = Object.values(state.countries).filter(
      (c) => c.unSanctions?.active && c.unSanctions.level >= 2
    );

    return {
      totalVolB,
      largest,
      activeCount,
      topImporters,
      topExporters,
      embargoed,
    };
  }, [allDeals, state.countries]);

  const issueNumber = String(state.turn).padStart(2, '0');
  const dateLabel = formatGameDate(state.year, state.month, lang);
  const DirArrow = isRtl ? ArrowLeft : ArrowRight;

  return (
    <div className="space-y-5 pb-8">
      {/* Dual Edition Switcher: Arms Magazine vs Mega-Investments Magazine */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#131c26] p-2">
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setEdition('arms')}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold min-h-[42px] transition ${
              edition === 'arms'
                ? 'bg-[#c9a24b] text-[#0c1219]'
                : 'text-[#b4c0cd] hover:text-white'
            }`}
          >
            <Shield className="w-4 h-4" />
            <span>{lang === 'ar' ? 'مجلة التسليح والصفقات' : 'Global Arms Review'}</span>
          </button>
          <button
            onClick={() => setEdition('investments')}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold min-h-[42px] transition ${
              edition === 'investments'
                ? 'bg-[#2ca372] text-white'
                : 'text-[#b4c0cd] hover:text-white'
            }`}
          >
            <Building2 className="w-4 h-4" />
            <span>
              {lang === 'ar'
                ? `مجلة الاستثمارات الكبرى (${investmentArticles.length})`
                : `Mega-Investments (${investmentArticles.length})`}
            </span>
          </button>
        </div>
        <span className="text-[11px] text-[#8e9dac] num px-2">
          {lang === 'ar' ? `العدد ${issueNumber} · ${dateLabel}` : `Issue #${issueNumber} · ${dateLabel}`}
        </span>
      </div>

      {edition === 'investments' ? (
        <div className="space-y-5">
          <header className="border-t-2 border-b border-[#2ca372]/60 bg-gradient-to-b from-[#132420] to-[#0f1722] rounded-xl px-5 py-6 sm:px-7">
            <div className="text-[11px] font-semibold tracking-wider text-[#6fe0b0] uppercase mb-2">
              {lang === 'ar'
                ? 'ملحق الاقتصاد والاستثمار السيادي · تنفيذ فوري على أرض الواقع'
                : 'SOVEREIGN INVESTMENT & MEGA-PROJECTS DESK'}
            </div>
            <h1 className="text-2xl sm:text-4xl font-extrabold text-[#f5f7fa]">
              {lang === 'ar' ? 'مجلة الاستثمارات والمشاريع القارية' : 'Mega-Investments Journal'}
            </h1>
            <p className="text-sm text-[#a6c2ba] mt-2 max-w-2xl leading-relaxed">
              {lang === 'ar'
                ? 'تغطية صحفية مباشرة لجميع الاستثمارات السيادية (+100 مليار دولار) المنفذة عبر محادثات القادة، مع رصد المصانع المبنية وفرص العمل والعوائد السنوية.'
                : 'Live editorial coverage of sovereign mega-investments ($100B+) sealed via leader diplomacy, detailing factories built, jobs created, and annual ROI.'}
            </p>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mt-5 pt-4 border-t border-white/10">
              <div>
                <div className="text-[11px] text-[#8e9dac]">{lang === 'ar' ? 'إجمالي الاستثمارات المنشورة' : 'Total Published Volume'}</div>
                <div className="text-xl font-bold text-[#6fe0b0] num mt-0.5">
                  {formatMoneyB(investmentArticles.reduce((s, a) => s + a.amountB, 0), lang)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#8e9dac]">{lang === 'ar' ? 'إجمالي المصانع والمجمعات' : 'Factories Built'}</div>
                <div className="text-xl font-bold text-[#f5f7fa] num mt-0.5">
                  {investmentArticles.reduce((s, a) => s + a.factoriesBuilt, 0)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#8e9dac]">{lang === 'ar' ? 'فرص العمل المستحدثة' : 'Jobs Created'}</div>
                <div className="text-xl font-bold text-[#e2c170] num mt-0.5">
                  {investmentArticles.reduce((s, a) => s + a.jobsCreatedK, 0).toLocaleString()}K
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#8e9dac]">{lang === 'ar' ? 'العائد السنوي للمستثمرين' : 'Annual Investor ROI'}</div>
                <div className="text-xl font-bold text-[#7ea6e0] num mt-0.5">
                  {formatMoneyB(investmentArticles.reduce((s, a) => s + a.annualReturnB, 0), lang)}
                </div>
              </div>
            </div>
          </header>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {investmentArticles.map((art) => {
              const inv = state.countries[art.investorId];
              const host = state.countries[art.hostId];
              const isMega = art.amountB >= 100;
              return (
                <article
                  key={art.id}
                  className={`rounded-2xl border p-5 sm:p-6 flex flex-col gap-3 ${
                    isMega
                      ? 'border-[#c9a24b]/55 bg-gradient-to-b from-[#1a222d] to-[#111923]'
                      : 'border-white/10 bg-[#131c26]'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <span className={`font-bold ${isMega ? 'text-[#e2c170]' : 'text-[#6fe0b0]'}`}>
                      {isMega
                        ? (lang === 'ar' ? 'تغطية خاصة · استثمار تاريخي (+$100B)' : 'SPECIAL REPORT · MEGA DEAL')
                        : (lang === 'ar' ? 'استثمار استراتيجي' : 'Strategic Investment')}
                      {' · '}
                      <span className="text-[#8e9dac] font-normal num">{art.dateLabel}</span>
                    </span>
                    <span className="num text-base font-extrabold text-[#e2c170]">
                      {formatMoneyB(art.amountB, lang)}
                    </span>
                  </div>

                  <h2 className="text-lg font-extrabold text-[#f5f7fa] leading-snug">
                    {lang === 'ar' ? art.headlineAr : art.headlineEn}
                  </h2>

                  <p className="text-xs text-[#c5d0dc] leading-relaxed">
                    {lang === 'ar' ? art.summaryAr : art.summaryEn}
                  </p>

                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5 rounded-xl bg-[#0c1219] border border-white/8 p-3 text-xs">
                    <div>
                      <div className="text-[10px] text-[#7f8ea0]">{lang === 'ar' ? 'مصانع جديدة' : 'Factories'}</div>
                      <div className="font-bold text-[#f5f7fa] num">{art.factoriesBuilt}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[#7f8ea0]">{lang === 'ar' ? 'وظائف' : 'Jobs'}</div>
                      <div className="font-bold text-[#6fe0b0] num">{art.jobsCreatedK}K</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[#7f8ea0]">{lang === 'ar' ? 'بنية / طاقة' : 'Infra / Energy'}</div>
                      <div className="font-bold text-[#7ea6e0] num">+{art.infraGain} / +{art.energyGain}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[#7f8ea0]">{lang === 'ar' ? 'الأرباح' : 'Profit ROI'}</div>
                      <div className="font-bold text-[#e2c170] num">{art.annualProfitPct}%/yr</div>
                    </div>
                  </div>

                  <div className="mt-auto pt-2 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-[#dbe3ec]">
                      {inv?.flag} {lang === 'ar' ? inv?.nameAr : inv?.nameEn}
                      <span className="mx-1.5 text-[#c9a24b]">→</span>
                      {host?.flag} {lang === 'ar' ? host?.nameAr : host?.nameEn}
                    </span>
                    {onOpenDiplomacy && host && host.id !== state.playerCountryId && (
                      <button
                        onClick={() => onOpenDiplomacy(host.id)}
                        className="inline-flex items-center gap-1 text-[#e2c170] font-semibold hover:underline"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        <span>{lang === 'ar' ? 'توسيع الاستثمار' : 'Expand Deal'}</span>
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      ) : (
        <>
      {/* Editorial Magazine Masthead */}
      <header className="border-t-2 border-b border-[#c9a24b]/60 bg-gradient-to-b from-[#16202c] to-[#0f1722] rounded-xl px-5 py-6 sm:px-7">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold tracking-wider text-[#c9a24b] uppercase border-b border-white/10 pb-2.5 mb-4">
          <div className="flex items-center gap-2">
            <BookOpen className="w-3.5 h-3.5" />
            <span>
              {lang === 'ar'
                ? `العدد ${issueNumber} · ${dateLabel} · نشرة الدفاع والتسليح الدولي`
                : `ISSUE #${issueNumber} · ${dateLabel} · INTERNATIONAL DEFENSE DESK`}
            </span>
          </div>
          <span className="num text-[#98a6b5]">
            {lang === 'ar'
              ? `${liveDealsCount} صفقة مباشرة مرصودة`
              : `${liveDealsCount} live deals logged`}
          </span>
        </div>

        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-[#f5f7fa]">
              {lang === 'ar' ? 'المرصد العسكري والتسليح' : 'Global Arms Review'}
            </h1>
            <p className="text-sm text-[#98a6b5] mt-2 max-w-2xl leading-relaxed">
              {lang === 'ar'
                ? 'مجلة متخصصة ترصد صفقات السلاح الثنائية، عقود التوريد والتصنيع، موازين الاستيراد والتصدير، وقرارات حظر التسليح الدولية لحظة بلحظة.'
                : 'A dedicated defense journal tracking bilateral arms packages, procurement contracts, exporter rankings, and UN embargo bulletins in real time.'}
            </p>
          </div>
          {onOpenMilitary && (
            <button
              onClick={onOpenMilitary}
              className="shrink-0 inline-flex items-center gap-2 rounded-lg border border-[#c9a24b]/50 bg-[#c9a24b]/12 px-4 py-2.5 text-xs font-bold text-[#e2c170] hover:bg-[#c9a24b]/22 min-h-[42px] transition"
            >
              <Shield className="w-4 h-4" />
              <span>{lang === 'ar' ? 'إبرام صفقة تسليح جديدة' : 'Open Defense Procurement'}</span>
            </button>
          )}
        </div>

        {/* Hairline Summary KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mt-6 pt-5 border-t border-white/10">
          <div>
            <div className="text-[11px] text-[#8e9dac]">
              {lang === 'ar' ? 'إجمالي قيمة الصفقات المرصودة' : 'Total Tracked Deal Volume'}
            </div>
            <div className="text-xl font-bold text-[#f5f7fa] num mt-0.5">
              {formatMoneyB(stats.totalVolB, lang)}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-[#8e9dac]">
              {lang === 'ar' ? 'أكبر عقد تسليح في العدد' : 'Largest Contract Recorded'}
            </div>
            <div className="text-xl font-bold text-[#e2c170] num mt-0.5">
              {stats.largest ? formatMoneyB(stats.largest.valueB, lang) : '$0'}
            </div>
            {stats.largest && (
              <div className="text-[10.5px] text-[#7f8ea0] truncate mt-0.5">
                {state.countries[stats.largest.buyerId]?.flag}{' '}
                {lang === 'ar'
                  ? `${state.countries[stats.largest.buyerId]?.nameAr} ← ${stats.largest.sellerNameAr}`
                  : `${state.countries[stats.largest.buyerId]?.nameEn} ← ${stats.largest.sellerNameEn}`}
              </div>
            )}
          </div>
          <div>
            <div className="text-[11px] text-[#8e9dac]">
              {lang === 'ar' ? 'عقود قيد التوريد الفعلي' : 'Active Deliveries'}
            </div>
            <div className="text-xl font-bold text-[#2ca372] num mt-0.5">
              {stats.activeCount}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-[#8e9dac]">
              {lang === 'ar' ? 'دول تحت حظر تسليح أممي' : 'Active UN Arms Embargoes'}
            </div>
            <div className={`text-xl font-bold num mt-0.5 ${stats.embargoed.length > 0 ? 'text-[#cf4a4a]' : 'text-[#98a6b5]'}`}>
              {stats.embargoed.length}
            </div>
          </div>
        </div>
      </header>

      {/* Filter & Search Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {(Object.keys(CATEGORY_META) as FilterCategory[]).map((cat) => {
            const active = category === cat;
            return (
              <button
                key={cat}
                onClick={() => setCategory(cat)}
                className={`shrink-0 px-3 py-1.5 rounded-lg text-xs font-semibold border transition min-h-[36px] ${
                  active
                    ? 'border-[#c9a24b] bg-[#c9a24b] text-[#0c1219]'
                    : 'border-white/10 bg-[#131c26] text-[#98a6b5] hover:text-white hover:border-white/25'
                }`}
              >
                {CATEGORY_META[cat][lang]}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          <div className="relative flex-1 sm:w-56">
            <Search className="w-3.5 h-3.5 text-[#7f8ea0] absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={lang === 'ar' ? 'ابحث بدولة أو سلاح...' : 'Search country or weapon...'}
              className="w-full rounded-lg border border-white/10 bg-[#131c26] ps-8 pe-3 py-2 text-xs text-[#e6ebf0] placeholder-[#6f7f91]"
            />
          </div>
          <button
            onClick={() => setOnlyMine((v) => !v)}
            className={`shrink-0 rounded-lg border px-3 py-2 text-xs font-semibold transition min-h-[36px] ${
              onlyMine
                ? 'border-[#c9a24b] bg-[#c9a24b]/18 text-[#e2c170]'
                : 'border-white/10 bg-[#131c26] text-[#98a6b5] hover:text-white'
            }`}
          >
            {lang === 'ar' ? 'صفقات دولتي' : 'My Nation'}
          </button>
        </div>
      </div>

      {/* Hero Cover Story */}
      {coverDeal ? (() => {
        const buyer = state.countries[coverDeal.buyerId];
        const statusMeta = getStatusMeta(coverDeal.status, lang);
        const catMeta = CATEGORY_META[coverDeal.category];
        return (
          <article
            onClick={() => setSelectedDeal(coverDeal)}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') setSelectedDeal(coverDeal); }}
            className="group relative overflow-hidden rounded-2xl border border-[#c9a24b]/35 bg-[#101822] min-h-[300px] sm:min-h-[360px] flex flex-col justify-end hover:border-[#c9a24b]/70 transition"
          >
            <img
              src={getDealCoverImage(coverDeal)}
              alt={lang === 'ar' ? coverDeal.headlineAr : coverDeal.headlineEn}
              className="absolute inset-0 w-full h-full object-cover opacity-55 group-hover:scale-[1.03] transition duration-500"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0a0f15] via-[#0c1219]/80 to-[#0c1219]/20" />
            <div className="relative z-10 p-5 sm:p-8 space-y-3">
              <div className="flex flex-wrap items-center gap-3 text-[11px] font-bold">
                <span style={{ color: catMeta.color }} className="uppercase tracking-wider">
                  {lang === 'ar' ? 'تقرير الغلاف · ' : 'COVER REPORT · '}
                  {catMeta[lang]}
                </span>
                <span className="text-[#98a6b5]">·</span>
                <span className="text-[#c5d0dc]">{coverDeal.dateLabel}</span>
                <span className="text-[#98a6b5]">·</span>
                <span style={{ color: statusMeta.color }}>{statusMeta.label}</span>
              </div>

              <h2 className="text-2xl sm:text-3xl font-extrabold text-[#f5f7fa] leading-tight max-w-3xl">
                {lang === 'ar' ? coverDeal.headlineAr : coverDeal.headlineEn}
              </h2>

              <p className="text-sm text-[#c5d0dc] max-w-3xl leading-relaxed">
                {lang === 'ar' ? coverDeal.summaryAr : coverDeal.summaryEn}
              </p>

              <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-white/15">
                <div className="flex flex-wrap items-center gap-4 text-xs">
                  <span className="font-semibold text-[#eef2f6]">
                    {buyer?.flag} {lang === 'ar' ? buyer?.nameAr : buyer?.nameEn}
                    <span className="mx-2 text-[#c9a24b]">←</span>
                    {coverDeal.sellerId ? `${state.countries[coverDeal.sellerId]?.flag ?? ''} ` : ''}
                    {lang === 'ar' ? coverDeal.sellerNameAr : coverDeal.sellerNameEn}
                  </span>
                  {coverDeal.valueB > 0 && (
                    <span className="num text-base font-extrabold text-[#e2c170]">
                      {formatMoneyB(coverDeal.valueB, lang)}
                    </span>
                  )}
                  <span className="text-[#8e9dac] text-[11px]">
                    {getSourceLabel(coverDeal.source, lang)}
                  </span>
                </div>
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#e2c170]">
                  <span>{lang === 'ar' ? 'قراءة التقرير الكامل' : 'Read Full Brief'}</span>
                  <DirArrow className="w-3.5 h-3.5" />
                </span>
              </div>
            </div>
          </article>
        );
      })() : (
        <div className="rounded-xl border border-white/10 bg-[#131c26] p-8 text-center text-sm text-[#8e9dac]">
          {lang === 'ar'
            ? 'لا توجد أخبار أو صفقات تطابق التصفية الحالية.'
            : 'No arms news or deals match the current filter.'}
        </div>
      )}

      {/* Editorial Grid of Deals & Briefings */}
      {gridDeals.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between border-b border-white/10 pb-2">
            <h3 className="text-sm font-bold text-[#f0f3f7] uppercase tracking-wider">
              {lang === 'ar' ? 'أحدث التقارير وصفقات التسليح' : 'Latest Defense Reports & Deals'}
            </h3>
            <span className="text-[11px] num text-[#7f8ea0]">
              {gridDeals.length} {lang === 'ar' ? 'تقرير' : 'reports'}
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {gridDeals.map((deal) => {
              const buyer = state.countries[deal.buyerId];
              const catMeta = CATEGORY_META[deal.category];
              const statusMeta = getStatusMeta(deal.status, lang);
              return (
                <article
                  key={deal.id}
                  onClick={() => setSelectedDeal(deal)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') setSelectedDeal(deal); }}
                  className="group rounded-xl border border-white/10 bg-[#131c26] overflow-hidden flex flex-col hover:border-[#c9a24b]/55 transition"
                >
                  <div className="relative aspect-[16/9] bg-[#0c1219] overflow-hidden">
                    <img
                      src={getDealCoverImage(deal)}
                      alt={lang === 'ar' ? deal.headlineAr : deal.headlineEn}
                      className="w-full h-full object-cover opacity-85 group-hover:scale-[1.04] transition duration-300"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#131c26] via-transparent to-transparent" />
                    <div className="absolute bottom-2.5 inset-x-3 flex items-center justify-between gap-2 text-[10.5px] font-bold">
                      <span style={{ color: catMeta.color }} className="bg-[#0c1219]/85 px-2 py-0.5 rounded">
                        {catMeta[lang]}
                      </span>
                      {deal.valueB > 0 && (
                        <span className="num bg-[#0c1219]/85 text-[#f5f7fa] px-2 py-0.5 rounded border border-white/10">
                          {formatMoneyB(deal.valueB, lang)}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="p-4 flex-1 flex flex-col gap-2.5">
                    <div className="flex items-center justify-between text-[10.5px] text-[#7f8ea0]">
                      <span>{deal.dateLabel}</span>
                      <span style={{ color: statusMeta.color }} className="font-semibold">
                        {statusMeta.label}
                      </span>
                    </div>
                    <h4 className="text-sm font-bold text-[#f0f3f7] leading-snug line-clamp-2">
                      {lang === 'ar' ? deal.headlineAr : deal.headlineEn}
                    </h4>
                    <p className="text-xs text-[#98a6b5] leading-relaxed line-clamp-2">
                      {lang === 'ar' ? deal.summaryAr : deal.summaryEn}
                    </p>
                    <div className="mt-auto pt-2.5 border-t border-white/8 flex items-center justify-between gap-2 text-[11px]">
                      <span className="truncate font-semibold text-[#c5d0dc]">
                        {buyer?.flag} {lang === 'ar' ? buyer?.nameAr : buyer?.nameEn} ←{' '}
                        {lang === 'ar' ? deal.sellerNameAr : deal.sellerNameEn}
                      </span>
                      <span className="text-[#c9a24b] shrink-0 text-[10.5px] font-bold">
                        {deal.items.length > 0
                          ? (lang === 'ar' ? `${deal.items.length} منظومات` : `${deal.items.length} lines`)
                          : (lang === 'ar' ? 'قرار أممي' : 'UN Action')}
                      </span>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* Market Desk: Top Importers, Top Exporters & UN Embargoes */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-4 pt-2">
        {/* Top Importers */}
        <div className="rounded-xl border border-white/10 bg-[#131c26] p-5 space-y-3">
          <div className="flex items-center gap-2 text-xs font-bold text-[#e2c170] uppercase tracking-wider border-b border-white/10 pb-2">
            <TrendingUp className="w-4 h-4" />
            <span>{lang === 'ar' ? 'أكبر الدول المستوردة للسلاح' : 'Top Arms Importers'}</span>
          </div>
          <div className="space-y-2.5">
            {stats.topImporters.map((row, idx) => {
              const maxVal = stats.topImporters[0]?.val || 1;
              const pct = Math.max(6, Math.round((row.val / maxVal) * 100));
              return (
                <div key={row.id} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[#e6ebf0] font-semibold">
                      <span className="num text-[#7f8ea0] me-2">#{idx + 1}</span>
                      {row.c?.flag} {lang === 'ar' ? row.c?.nameAr : row.c?.nameEn}
                    </span>
                    <span className="num font-bold text-[#c9a24b]">{formatMoneyB(row.val, lang)}</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-white/8 overflow-hidden">
                    <div className="h-full bg-[#c9a24b] rounded-full" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Top Exporters */}
        <div className="rounded-xl border border-white/10 bg-[#131c26] p-5 space-y-3">
          <div className="flex items-center gap-2 text-xs font-bold text-[#4a9ec9] uppercase tracking-wider border-b border-white/10 pb-2">
            <Shield className="w-4 h-4" />
            <span>{lang === 'ar' ? 'أبرز الدول والمصنّعين المصدّرين' : 'Leading Arms Suppliers'}</span>
          </div>
          <div className="space-y-2.5">
            {stats.topExporters.map((row, idx) => {
              const maxVal = stats.topExporters[0]?.val || 1;
              const pct = Math.max(6, Math.round((row.val / maxVal) * 100));
              return (
                <div key={row.labelEn} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[#e6ebf0] font-semibold truncate pe-2">
                      <span className="num text-[#7f8ea0] me-2">#{idx + 1}</span>
                      {row.id ? `${state.countries[row.id]?.flag ?? ''} ` : ''}
                      {lang === 'ar' ? row.labelAr : row.labelEn}
                    </span>
                    <span className="num font-bold text-[#4a9ec9] shrink-0">{formatMoneyB(row.val, lang)}</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-white/8 overflow-hidden">
                    <div className="h-full bg-[#4a9ec9] rounded-full" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Active UN Embargoes */}
        <div className="rounded-xl border border-white/10 bg-[#131c26] p-5 space-y-3">
          <div className="flex items-center gap-2 text-xs font-bold text-[#cf4a4a] uppercase tracking-wider border-b border-white/10 pb-2">
            <AlertTriangle className="w-4 h-4" />
            <span>{lang === 'ar' ? 'رصد حظر التسليح الأممي' : 'UN Arms Embargo Watch'}</span>
          </div>
          {stats.embargoed.length === 0 ? (
            <p className="text-xs text-[#8e9dac] leading-relaxed py-3">
              {lang === 'ar'
                ? 'لا توجد دول خاضعة لحظر تسليح أممي نشط حالياً. أي هجوم غير مفوّض من الأمم المتحدة يستمر 3 أشهر يُفعّل حظر التسليح فوراً.'
                : 'No nations are currently under an active UN arms embargo. Unauthorized wars lasting 3+ months trigger immediate Level 2 embargoes.'}
            </p>
          ) : (
            <div className="space-y-2">
              {stats.embargoed.map((c) => (
                <div key={c.id} className="rounded-lg border border-[#cf4a4a]/35 bg-[#cf4a4a]/10 p-3 text-xs space-y-1">
                  <div className="flex items-center justify-between font-bold text-[#f2a0a0]">
                    <span>{c.flag} {lang === 'ar' ? c.nameAr : c.nameEn}</span>
                    <span className="num">L{c.unSanctions?.level}</span>
                  </div>
                  <p className="text-[11px] text-[#d9b3b3]">
                    {lang === 'ar' ? c.unSanctions?.reasonAr : c.unSanctions?.reasonEn}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Full Editorial Article Modal */}
      {selectedDeal && (() => {
        const buyer = state.countries[selectedDeal.buyerId];
        const statusMeta = getStatusMeta(selectedDeal.status, lang);
        const catMeta = CATEGORY_META[selectedDeal.category];
        const targetDipId = selectedDeal.sellerId && selectedDeal.sellerId !== state.playerCountryId
          ? selectedDeal.sellerId
          : selectedDeal.buyerId !== state.playerCountryId
          ? selectedDeal.buyerId
          : null;
        return (
          <div
            className="fixed inset-0 z-50 bg-black/78 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6"
            onClick={() => setSelectedDeal(null)}
          >
            <div
              className="w-full max-w-2xl max-h-[88vh] overflow-y-auto rounded-2xl border border-[#c9a24b]/40 bg-[#101822] shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="relative aspect-[16/8] bg-[#0c1219] overflow-hidden">
                <img
                  src={getDealCoverImage(selectedDeal)}
                  alt={lang === 'ar' ? selectedDeal.headlineAr : selectedDeal.headlineEn}
                  className="w-full h-full object-cover opacity-80"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#101822] via-[#101822]/40 to-transparent" />
                <button
                  onClick={() => setSelectedDeal(null)}
                  aria-label={lang === 'ar' ? 'إغلاق' : 'Close'}
                  className="absolute top-3 end-3 rounded-full bg-black/65 p-2 text-white hover:bg-black/85 min-w-[38px] min-h-[38px] flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
                <div className="absolute bottom-3 inset-x-5 flex flex-wrap items-center gap-2 text-[11px] font-bold">
                  <span style={{ color: catMeta.color }}>{catMeta[lang]}</span>
                  <span className="text-[#8e9dac]">·</span>
                  <span className="text-[#c5d0dc]">{selectedDeal.dateLabel}</span>
                  <span className="text-[#8e9dac]">·</span>
                  <span style={{ color: statusMeta.color }}>{statusMeta.label}</span>
                </div>
              </div>

              <div className="p-5 sm:p-6 space-y-4">
                <h2 className="text-xl sm:text-2xl font-extrabold text-[#f5f7fa] leading-snug">
                  {lang === 'ar' ? selectedDeal.headlineAr : selectedDeal.headlineEn}
                </h2>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-xl bg-[#131c26] border border-white/10 p-3.5 text-xs">
                  <div>
                    <div className="text-[10px] text-[#7f8ea0]">{lang === 'ar' ? 'المشتري' : 'Buyer'}</div>
                    <div className="font-bold text-[#f0f3f7] mt-0.5 truncate">
                      {buyer?.flag} {lang === 'ar' ? buyer?.nameAr : buyer?.nameEn}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-[#7f8ea0]">{lang === 'ar' ? 'المورّد' : 'Supplier'}</div>
                    <div className="font-bold text-[#f0f3f7] mt-0.5 truncate">
                      {lang === 'ar' ? selectedDeal.sellerNameAr : selectedDeal.sellerNameEn}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-[#7f8ea0]">{lang === 'ar' ? 'القيمة' : 'Value'}</div>
                    <div className="font-bold text-[#e2c170] num mt-0.5">
                      {selectedDeal.valueB > 0 ? formatMoneyB(selectedDeal.valueB, lang) : '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-[#7f8ea0]">{lang === 'ar' ? 'السداد والتسليم' : 'Terms'}</div>
                    <div className="font-bold text-[#c5d0dc] mt-0.5">
                      {selectedDeal.category === 'embargo'
                        ? (lang === 'ar' ? 'حظر فوري' : 'Immediate Ban')
                        : selectedDeal.paymentMode === 'installments'
                        ? (lang === 'ar' ? `أقساط · ${selectedDeal.leadMonths} ش` : `Installments · ${selectedDeal.leadMonths}m`)
                        : (lang === 'ar' ? `نقدي · ${selectedDeal.leadMonths} ش` : `Cash · ${selectedDeal.leadMonths}m`)}
                    </div>
                  </div>
                </div>

                <p className="text-sm text-[#c5d0dc] leading-relaxed">
                  {lang === 'ar' ? selectedDeal.summaryAr : selectedDeal.summaryEn}
                </p>

                <div className="text-[11px] text-[#7f8ea0]">
                  {lang === 'ar' ? 'المصدر التحريري: ' : 'Source Desk: '}
                  <span className="text-[#b4c0cd] font-semibold">{getSourceLabel(selectedDeal.source, lang)}</span>
                </div>

                {selectedDeal.items.length > 0 && (
                  <div className="rounded-xl border border-white/10 bg-[#131c26] overflow-hidden">
                    <div className="px-4 py-2.5 border-b border-white/10 text-xs font-bold text-[#e2c170] flex items-center justify-between">
                      <span>{lang === 'ar' ? 'تفاصيل المنظومات المتعاقد عليها' : 'Contracted Weapon Systems'}</span>
                      <span className="num text-[#8e9dac]">
                        {selectedDeal.items.reduce((s, i) => s + i.quantity, 0)} {lang === 'ar' ? 'وحدة' : 'units'}
                      </span>
                    </div>
                    <div className="divide-y divide-white/5">
                      {selectedDeal.items.map((it, i) => (
                        <div key={`${it.equipmentId}_${i}`} className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs">
                          <div>
                            <div className="font-semibold text-[#eef2f6]">
                              {it.quantity} × {it.name}
                            </div>
                            <div className="text-[10.5px] text-[#7f8ea0] uppercase">
                              {it.branch === 'air'
                                ? (lang === 'ar' ? 'قوات جوية' : 'Air Force')
                                : it.branch === 'naval'
                                ? (lang === 'ar' ? 'قوات بحرية' : 'Navy')
                                : (lang === 'ar' ? 'قوات برية / دفاع جوي' : 'Land / Air Defense')}
                            </div>
                          </div>
                          <div className="num font-bold text-[#c9a24b] shrink-0">
                            {it.totalCostM >= 1000
                              ? formatMoneyB(it.totalCostM / 1000, lang)
                              : `$${Math.round(it.totalCostM)}M`}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
                  {targetDipId && onOpenDiplomacy && (
                    <button
                      onClick={() => {
                        setSelectedDeal(null);
                        onOpenDiplomacy(targetDipId);
                      }}
                      className="inline-flex items-center gap-2 rounded-lg border border-[#c9a24b]/50 bg-[#c9a24b]/15 px-4 py-2.5 text-xs font-bold text-[#e2c170] hover:bg-[#c9a24b]/25 min-h-[42px]"
                    >
                      <MessageSquare className="w-4 h-4" />
                      <span>
                        {lang === 'ar'
                          ? `مراسلة ${state.countries[targetDipId]?.nameAr}`
                          : `Message ${state.countries[targetDipId]?.nameEn}`}
                      </span>
                    </button>
                  )}
                  <button
                    onClick={() => setSelectedDeal(null)}
                    className="rounded-lg bg-white/10 px-4 py-2.5 text-xs font-semibold text-[#e6ebf0] hover:bg-white/15 min-h-[42px]"
                  >
                    {lang === 'ar' ? 'إغلاق' : 'Close'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
        </>
      )}
    </div>
  );
};
