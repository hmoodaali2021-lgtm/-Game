import React, { useMemo, useState } from 'react';
import { Globe2, MessageSquare, Search } from 'lucide-react';
import { formatMoneyB } from '../data/translations';
import { getEffectiveGlobalDecisions } from '../engine/globalSystems';
import type { GameState, GlobalDecisionCategory } from '../types/game';

interface GlobalDecisionsViewProps {
  state: GameState;
  onOpenDiplomacy?: (countryId: string) => void;
}

type ScopeFilter = 'all' | 'mine' | 'arab' | 'major';

const CAT_LABELS: Record<'all' | GlobalDecisionCategory, { ar: string; en: string; color: string }> = {
  all: { ar: 'الكل', en: 'All', color: '#c9a24b' },
  economic: { ar: 'اقتصادي', en: 'Economic', color: '#4a9ec9' },
  investment: { ar: 'استثمار ومشاريع', en: 'Investment', color: '#e2c170' },
  military: { ar: 'عسكري', en: 'Military', color: '#cf4a4a' },
  diplomatic: { ar: 'دبلوماسي', en: 'Diplomatic', color: '#2ca372' },
  arab_league: { ar: 'جامعة عربية', en: 'Arab League', color: '#d6942a' },
  un: { ar: 'الأمم المتحدة', en: 'UN', color: '#7ea6e0' },
  domestic: { ar: 'داخلي', en: 'Domestic', color: '#98a6b5' },
};

export const GlobalDecisionsView: React.FC<GlobalDecisionsViewProps> = ({
  state,
  onOpenDiplomacy,
}) => {
  const lang = state.language;
  const [scope, setScope] = useState<ScopeFilter>('all');
  const [category, setCategory] = useState<'all' | GlobalDecisionCategory>('all');
  const [countryFilter, setCountryFilter] = useState<string>('ALL');
  const [query, setQuery] = useState('');

  const allDecisions = useMemo(() => getEffectiveGlobalDecisions(state), [state]);
  const countryList = useMemo(
    () => Object.values(state.countries).sort((a, b) => (lang === 'ar' ? a.nameAr.localeCompare(b.nameAr) : a.nameEn.localeCompare(b.nameEn))),
    [state.countries, lang]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allDecisions.filter((d) => {
      const c = state.countries[d.countryId];
      if (!c) return false;
      if (scope === 'mine' && !d.isPlayerAction && d.countryId !== state.playerCountryId) return false;
      if (scope === 'arab' && !c.organizations.includes('arab_league')) return false;
      if (scope === 'major' && !c.isMajor) return false;
      if (category !== 'all' && d.category !== category) return false;
      if (countryFilter !== 'ALL' && d.countryId !== countryFilter && d.targetCountryId !== countryFilter) return false;
      if (q) {
        const hay = `${c.nameAr} ${c.nameEn} ${d.titleAr} ${d.titleEn} ${d.summaryAr} ${d.summaryEn}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allDecisions, scope, category, countryFilter, query, state.countries, state.playerCountryId]);

  const representedCount = useMemo(
    () => new Set(allDecisions.map((d) => d.countryId)).size,
    [allDecisions]
  );

  return (
    <div className="space-y-4">
      <header className="rounded-xl border border-white/10 bg-[#131c26] px-4 py-4 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-[11px] font-semibold text-[#c9a24b] flex items-center gap-2">
              <Globe2 className="w-4 h-4" />
              <span>
                {lang === 'ar'
                  ? `سجل القرارات العالمية · تغطية ${representedCount} / ${countryList.length} دولة`
                  : `Global Decisions Registry · ${representedCount} / ${countryList.length} Nations`}
              </span>
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold text-[#f5f7fa] mt-1">
              {lang === 'ar' ? 'جميع قرارات العالم والدول' : 'World & National Decisions'}
            </h1>
          </div>
          <span className="text-xs num text-[#98a6b5]">
            {filtered.length} {lang === 'ar' ? 'قرار مرصود' : 'decisions'}
          </span>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          {([
            ['all', lang === 'ar' ? 'كل الدول' : 'All Nations'],
            ['mine', lang === 'ar' ? 'قراراتي' : 'My Decisions'],
            ['arab', lang === 'ar' ? 'الدول العربية' : 'Arab States'],
            ['major', lang === 'ar' ? 'القوى الكبرى' : 'Major Powers'],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              onClick={() => setScope(key)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold min-h-[36px] transition ${
                scope === key
                  ? 'bg-[#c9a24b] text-[#0c1219]'
                  : 'border border-white/10 bg-[#0e151e] text-[#98a6b5] hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}

          <select
            value={countryFilter}
            onChange={(e) => setCountryFilter(e.target.value)}
            className="rounded-lg border border-white/10 bg-[#0e151e] px-3 py-1.5 text-xs text-[#f0f3f7] min-h-[36px]"
          >
            <option value="ALL">{lang === 'ar' ? 'اختر دولة (57)...' : 'Select Country (57)...'}</option>
            {countryList.map((c) => (
              <option key={c.id} value={c.id}>
                {c.flag} {lang === 'ar' ? c.nameAr : c.nameEn}
              </option>
            ))}
          </select>

          <div className="relative flex-1 min-w-[160px] max-w-xs">
            <Search className="w-3.5 h-3.5 text-[#7f8ea0] absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={lang === 'ar' ? 'بحث في القرارات...' : 'Search decisions...'}
              className="w-full rounded-lg border border-white/10 bg-[#0e151e] ps-8 pe-3 py-1.5 text-xs text-[#f0f3f7] min-h-[36px]"
            />
          </div>
        </div>

        <div className="mt-2.5 flex items-center gap-1.5 overflow-x-auto pb-1">
          {(Object.keys(CAT_LABELS) as Array<'all' | GlobalDecisionCategory>).map((cat) => (
            <button
              key={cat}
              onClick={() => setCategory(cat)}
              className={`shrink-0 px-2.5 py-1 rounded text-[11px] font-semibold transition min-h-[32px] ${
                category === cat
                  ? 'bg-white/14 text-[#f5f7fa] border border-[#c9a24b]/55'
                  : 'text-[#8e9dac] hover:text-white'
              }`}
            >
              {CAT_LABELS[cat][lang]}
            </button>
          ))}
        </div>
      </header>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
        {filtered.map((d) => {
          const c = state.countries[d.countryId];
          if (!c) return null;
          const tgt = d.targetCountryId ? state.countries[d.targetCountryId] : undefined;
          const meta = CAT_LABELS[d.category] ?? CAT_LABELS.domestic;
          return (
            <article
              key={d.id}
              className="rounded-xl border border-white/10 bg-[#131c26] p-4 flex flex-col gap-2"
            >
              <div className="flex items-center justify-between gap-2 text-[10.5px]">
                <span style={{ color: meta.color }} className="font-bold">
                  {meta[lang]} · <span className="text-[#8e9dac] num font-normal">{d.dateLabel}</span>
                </span>
                {d.valueB !== undefined && d.valueB > 0 && (
                  <span className="num font-bold text-[#e2c170]">{formatMoneyB(d.valueB, lang)}</span>
                )}
              </div>
              <div className="text-xs font-semibold text-[#c5d0dc]">
                {c.flag} {lang === 'ar' ? c.nameAr : c.nameEn}
                {tgt && (
                  <span className="text-[#8e9dac]"> → {tgt.flag} {lang === 'ar' ? tgt.nameAr : tgt.nameEn}</span>
                )}
              </div>
              <h3 className="text-sm font-bold text-[#f5f7fa] leading-snug">
                {lang === 'ar' ? d.titleAr : d.titleEn}
              </h3>
              <p className="text-xs text-[#98a6b5] leading-relaxed">
                {lang === 'ar' ? d.summaryAr : d.summaryEn}
              </p>
              <div className="mt-auto pt-2 border-t border-white/8 flex items-center justify-between gap-2 text-[11px]">
                <span className="text-[#6fe0b0] truncate">{lang === 'ar' ? d.impactAr : d.impactEn}</span>
                {c.id !== state.playerCountryId && onOpenDiplomacy && (
                  <button
                    onClick={() => onOpenDiplomacy(c.id)}
                    className="shrink-0 inline-flex items-center gap-1 text-[#e2c170] font-semibold hover:underline"
                  >
                    <MessageSquare className="w-3 h-3" />
                    <span>{lang === 'ar' ? 'تواصل' : 'Chat'}</span>
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
};
