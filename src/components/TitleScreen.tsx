import React, { useMemo, useRef, useState } from 'react';
import { Globe, Play, Search, Upload, Trash2, Languages } from 'lucide-react';
import { COUNTRY_SEEDS } from '../data/countrySeeds';
import { formatGameDate, formatMoneyB, formatPopM } from '../data/translations';
import type { CampaignSummary, Language } from '../types/game';
import { PWAInstallButton } from './PWAControls';

const HERO_IMG = '/src/assets/images/hero_world_nations_1797676240186.jpg';

interface TitleScreenProps {
  lang: Language;
  onToggleLang: () => void;
  campaigns: CampaignSummary[];
  onStartNew: (countryId: string) => void;
  onResume: (campaignId: string) => void;
  onDeleteCampaign: (campaignId: string) => void;
  onImportSave: (file: File) => void;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({
  lang,
  onToggleLang,
  campaigns,
  onStartNew,
  onResume,
  onDeleteCampaign,
  onImportSave,
}) => {
  const [view, setView] = useState<'home' | 'select'>('home');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'arab' | 'asia' | 'africa'>('all');
  const [selectedId, setSelectedId] = useState<string>('EGY');
  const fileRef = useRef<HTMLInputElement>(null);

  const filteredCountries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return COUNTRY_SEEDS.filter((c) => {
      if (filter === 'arab' && !c.orgs.includes('arab_league')) return false;
      if (filter === 'asia' && c.continent !== 'Asia') return false;
      if (filter === 'africa' && c.continent !== 'Africa') return false;
      if (!q) return true;
      return (
        c.nameAr.includes(q) ||
        c.nameEn.toLowerCase().includes(q) ||
        c.capitalAr.includes(q) ||
        c.capitalEn.toLowerCase().includes(q)
      );
    });
  }, [search, filter]);

  const selected = COUNTRY_SEEDS.find((c) => c.id === selectedId) ?? COUNTRY_SEEDS[0];

  return (
    <div className="relative min-h-[100dvh] bg-[#0c1219] text-[#e6ebf0] flex flex-col overflow-x-clip">
      {/* Background atmospheric globe */}
      <div className="fixed inset-0 z-0 pointer-events-none">
        <img
          src={HERO_IMG}
          alt=""
          referrerPolicy="no-referrer"
          className="h-full w-full object-cover opacity-45"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0c1219] via-[#0c1219]/75 to-[#0c1219]/50" />
      </div>

      {/* Top minimal bar */}
      <header className="relative z-10 pt-safe px-safe flex items-center justify-between gap-2 px-3 sm:px-6 md:px-10 py-3 sm:py-4 border-b border-white/8">
        <div className="flex items-center gap-2 whitespace-nowrap shrink-0">
          <Globe className="w-5 h-5 text-[#c9a24b]" />
          <span className="text-base sm:text-lg font-bold tracking-tight text-[#f0f3f7]">
            {lang === 'ar' ? 'أمَم العالم' : 'WORLD NATIONS'}
          </span>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={onToggleLang}
            className="inline-flex items-center gap-2 rounded-lg border border-white/12 px-3 py-2 text-xs font-medium text-[#e6ebf0] hover:bg-white/6 transition whitespace-nowrap shrink-0 min-h-[40px]"
          >
            <Languages className="w-3.5 h-3.5 text-[#c9a24b]" />
            <span>{lang === 'ar' ? 'English' : 'العربية'}</span>
          </button>
          <PWAInstallButton lang={lang} compact />
        </div>
      </header>

      <input
        ref={fileRef}
        type="file"
        accept="application/json,.json"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onImportSave(f);
          e.target.value = '';
        }}
      />

      {view === 'home' ? (
        <main className="relative z-10 flex-1 flex flex-col justify-center max-w-6xl w-full mx-auto px-4 sm:px-6 md:px-10 py-6 sm:py-12 pb-safe">
          <div className="grid lg:grid-cols-12 gap-6 sm:gap-10 items-stretch">
            <div className="lg:col-span-7 flex flex-col justify-center">
              <p className="text-[11px] sm:text-xs font-medium text-[#c9a24b] mb-2 sm:mb-3 tracking-wide">
                {lang === 'ar'
                  ? `محاكاة جيوسياسية كبرى · آسيا وأفريقيا · ${COUNTRY_SEEDS.length} دولة قابلة للعب`
                  : `Grand Strategy Simulation · Asia & Africa · ${COUNTRY_SEEDS.length} Playable Nations`}
              </p>
              <h1 className="text-2xl sm:text-4xl md:text-6xl font-bold leading-tight text-[#f5f7fa] mb-3 sm:mb-5" style={{ textWrap: 'balance' }}>
                {lang === 'ar' ? 'قد دولتك عبر الاقتصاد والسياسة والدبلوماسية' : 'Lead your nation across economy, defense, and diplomacy'}
              </h1>
              <p className="text-sm sm:text-base text-[#b4c0cd] leading-relaxed max-w-2xl mb-5 sm:mb-8">
                {lang === 'ar'
                  ? 'أدِر 17 وزارة وموازنة شهرية مترابطة، طوّر الصناعة والموارد والبحث العلمي، وقُد مفاوضات حقيقية مع ممثلي الدول بالذكاء الاصطناعي في عالم يستمر في التطور حتى عندما لا تتخذ قراراً.'
                  : 'Direct 17 ministries, interconnected monthly budgets, natural resources, industry, military forces, and live AI diplomatic negotiations in an evolving world.'}
              </p>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  onClick={() => setView('select')}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#c9a24b] px-6 py-3 text-sm font-bold text-[#0c1219] hover:bg-[#e2c170] transition min-h-[48px] whitespace-nowrap"
                >
                  <Play className="w-4 h-4" />
                  <span>{lang === 'ar' ? 'حملة جديدة' : 'New Campaign'}</span>
                </button>
                {campaigns.length > 0 && (
                  <button
                    onClick={() => onResume(campaigns[0].campaignId)}
                    className="inline-flex items-center gap-2 rounded-lg border border-[#c9a24b]/45 bg-[#131c26]/90 px-5 py-3 text-sm font-semibold text-[#e6ebf0] hover:bg-[#192431] transition min-h-[48px] whitespace-nowrap"
                  >
                    <span>{lang === 'ar' ? `متابعة: ${campaigns[0].playerCountryNameAr}` : `Resume: ${campaigns[0].playerCountryNameEn}`}</span>
                  </button>
                )}
                <button
                  onClick={() => fileRef.current?.click()}
                  className="inline-flex items-center gap-2 rounded-lg border border-white/12 px-4 py-3 text-sm font-medium text-[#b4c0cd] hover:bg-white/6 hover:text-white transition min-h-[48px] whitespace-nowrap"
                >
                  <Upload className="w-4 h-4" />
                  <span>{lang === 'ar' ? 'استيراد حفظ' : 'Import Save'}</span>
                </button>
              </div>

              <p className="mt-6 text-xs text-[#7f8ea0]">
                {lang === 'ar'
                  ? 'يعمل التطبيق بالكامل دون اتصال بالإنترنت مع حفظ محلي دائم. الأرقام الأساسية تمثل تقديرات تاريخية تقريبية (مرجع 2024) لأغراض المحاكاة.'
                  : 'Fully playable offline with persistent local storage. Baseline country figures are approximate 2024 reference estimates for simulation.'}
              </p>
            </div>

            <div className="lg:col-span-5 flex flex-col justify-center">
              <div className="rounded-xl border border-white/10 bg-[#131c26]/88 backdrop-blur-md p-6">
                <h2 className="text-sm font-semibold text-[#e6ebf0] mb-4">
                  {lang === 'ar' ? 'الحملات المحفوظة' : 'Saved Campaigns'}
                </h2>
                {campaigns.length === 0 ? (
                  <p className="text-sm text-[#8e9dac] py-6 leading-relaxed">
                    {lang === 'ar'
                      ? 'لا توجد حملات محفوظة بعد. اختر «حملة جديدة» لاختيار دولتك وبدء القيادة.'
                      : 'No saved campaigns yet. Choose New Campaign to pick your country and begin.'}
                  </p>
                ) : (
                  <div className="divide-y divide-white/8">
                    {campaigns.slice(0, 5).map((c) => (
                      <div key={c.campaignId} className="flex items-center justify-between gap-3 py-3">
                        <button
                          onClick={() => onResume(c.campaignId)}
                          className="flex-1 text-start flex items-center gap-3 min-w-0 hover:opacity-85 transition"
                        >
                          <span className="text-2xl shrink-0">{c.flag}</span>
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-[#f0f3f7] truncate">
                              {lang === 'ar' ? c.playerCountryNameAr : c.playerCountryNameEn}
                            </div>
                            <div className="text-xs text-[#8e9dac] num truncate">
                              {formatGameDate(c.year, c.month, lang)} · {formatMoneyB(c.gdpB, lang)}
                            </div>
                          </div>
                        </button>
                        <button
                          onClick={() => onDeleteCampaign(c.campaignId)}
                          aria-label={lang === 'ar' ? 'حذف الحملة' : 'Delete campaign'}
                          className="p-2 text-[#7f8ea0] hover:text-[#cf4a4a] transition min-h-[40px] min-w-[40px] flex items-center justify-center"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </main>
      ) : (
        <main className="relative z-10 flex-1 max-w-7xl w-full mx-auto px-4 md:px-10 py-6">
          <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
            <div>
              <h1 className="text-2xl font-bold text-[#f5f7fa]">
                {lang === 'ar' ? 'اختر الدولة التي ستقودها' : 'Select Your Nation'}
              </h1>
              <p className="text-xs text-[#8e9dac] mt-1">
                {lang === 'ar'
                  ? 'القارات المتاحة حالياً: آسيا وأفريقيا (البنية جاهزة لإضافة أوروبا والأمريكيتين وأوقيانوسيا).'
                  : 'Initial regions: Asia & Africa (architecture ready for Europe, Americas, and Oceania).'}
              </p>
            </div>
            <button
              onClick={() => setView('home')}
              className="rounded-lg border border-white/12 px-4 py-2 text-xs font-medium text-[#b4c0cd] hover:bg-white/6 min-h-[40px]"
            >
              {lang === 'ar' ? 'رجوع' : 'Back'}
            </button>
          </div>

          <div className="grid lg:grid-cols-12 gap-6">
            <div className="lg:col-span-8">
              <div className="flex flex-wrap items-center gap-3 mb-4">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="w-4 h-4 text-[#7f8ea0] absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder={lang === 'ar' ? 'ابحث باسم الدولة أو العاصمة...' : 'Search nation or capital...'}
                    className="w-full rounded-lg border border-white/10 bg-[#131c26]/90 ps-10 pe-4 py-2.5 text-sm text-[#e6ebf0] placeholder-[#6f7f91]"
                  />
                </div>
                <div className="no-scrollbar flex items-center gap-1 rounded-lg bg-[#131c26] p-1 border border-white/8 overflow-x-auto max-w-full">
                  {([
                    ['all', lang === 'ar' ? 'الكل' : 'All'],
                    ['arab', lang === 'ar' ? 'العربية' : 'Arab World'],
                    ['asia', lang === 'ar' ? 'آسيا' : 'Asia'],
                    ['africa', lang === 'ar' ? 'أفريقيا' : 'Africa'],
                  ] as const).map(([key, label]) => (
                    <button
                      key={key}
                      onClick={() => setFilter(key)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition min-h-[34px] shrink-0 ${
                        filter === key ? 'bg-[#c9a24b] text-[#0c1219] font-semibold' : 'text-[#98a6b5] hover:text-white'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5 max-h-[54dvh] sm:max-h-[62dvh] overflow-y-auto pe-1">
                {filteredCountries.map((c) => {
                  const active = c.id === selected.id;
                  return (
                    <button
                      key={c.id}
                      onClick={() => setSelectedId(c.id)}
                      className={`text-start rounded-lg border p-3.5 transition ${
                        active
                          ? 'border-[#c9a24b] bg-[#1a2634]'
                          : 'border-white/8 bg-[#131c26]/85 hover:border-white/20 hover:bg-[#182330]'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 mb-2">
                        <span className="text-xl">{c.flag}</span>
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-[#f0f3f7] truncate">
                            {lang === 'ar' ? c.nameAr : c.nameEn}
                          </div>
                          <div className="text-xs text-[#8e9dac] truncate">
                            {lang === 'ar' ? c.capitalAr : c.capitalEn}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center justify-between text-xs text-[#98a6b5] num">
                        <span>{formatMoneyB(c.gdpB, lang)}</span>
                        <span>{formatPopM(c.populationM, lang)}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="lg:col-span-4">
              <div className="rounded-xl border border-white/10 bg-[#131c26]/95 p-6 sticky top-6">
                <div className="flex items-center gap-3 mb-4">
                  <span className="text-4xl">{selected.flag}</span>
                  <div>
                    <h2 className="text-xl font-bold text-[#f5f7fa]">
                      {lang === 'ar' ? selected.nameAr : selected.nameEn}
                    </h2>
                    <p className="text-xs text-[#98a6b5]">
                      {lang === 'ar' ? `${selected.capitalAr} · ${selected.systemAr}` : `${selected.capitalEn} · ${selected.systemEn}`}
                    </p>
                  </div>
                </div>

                <div className="divide-y divide-white/8 text-sm mb-6">
                  {[
                    [lang === 'ar' ? 'الناتج المحلي' : 'GDP', formatMoneyB(selected.gdpB, lang)],
                    [lang === 'ar' ? 'السكان' : 'Population', formatPopM(selected.populationM, lang)],
                    [lang === 'ar' ? 'النمو الاقتصادي' : 'GDP Growth', `${selected.gdpGrowthPct}%`],
                    [lang === 'ar' ? 'معدل البطالة' : 'Unemployment', `${selected.unemploymentPct}%`],
                    [lang === 'ar' ? 'الدين العام / الناتج' : 'Debt / GDP', `${selected.debtPctGdp}%`],
                    [lang === 'ar' ? 'الاستقرار السياسي' : 'Stability', `${selected.stability}/100`],
                    [lang === 'ar' ? 'القوات النشطة' : 'Active Troops', `${selected.milPersonnelK.toLocaleString()}K`],
                    [lang === 'ar' ? 'العملة' : 'Currency', `${lang === 'ar' ? selected.currencyNameAr : selected.currencyNameEn} (${selected.currencyCode})`],
                  ].map(([k, v]) => (
                    <div key={k} className="flex items-center justify-between py-2.5">
                      <span className="text-[#8e9dac]">{k}</span>
                      <span className="text-[#f0f3f7] font-semibold num">{v}</span>
                    </div>
                  ))}
                </div>

                <p className="text-[11px] text-[#7f8ea0] leading-relaxed mb-5">
                  {lang === 'ar'
                    ? 'بيانات أساسية تقريبية لعام 2024 مستندة إلى نطاقات البنك الدولي وصندوق النقد والأمم المتحدة لأغراض المحاكاة.'
                    : 'Approximate 2024 baseline figures based on World Bank / IMF / UN indicative scales for simulation.'}
                </p>

                <button
                  onClick={() => onStartNew(selected.id)}
                  className="w-full rounded-lg bg-[#c9a24b] py-3 text-sm font-bold text-[#0c1219] hover:bg-[#e2c170] transition min-h-[48px]"
                >
                  {lang === 'ar' ? `بدء الحكم في ${selected.nameAr}` : `Start Campaign as ${selected.nameEn}`}
                </button>
              </div>
            </div>
          </div>
        </main>
      )}
    </div>
  );
};
