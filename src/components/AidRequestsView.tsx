import React, { useMemo, useState } from 'react';
import {
  Check,
  HandCoins,
  MessageSquare,
  Scale,
  X,
} from 'lucide-react';
import { formatMoneyB } from '../data/translations';
import { ensureInitialAidRequests, respondToAidRequest } from '../engine/globalSystems';
import { playSound } from '../services/soundEngine';
import type { AidConcessionRequest, GameState } from '../types/game';

interface AidRequestsViewProps {
  state: GameState;
  onUpdateState: (updater: (prev: GameState) => GameState) => void;
  onOpenDiplomacy?: (countryId: string) => void;
  onNotify?: (msg: string) => void;
}

export const AidRequestsView: React.FC<AidRequestsViewProps> = ({
  state,
  onUpdateState,
  onOpenDiplomacy,
  onNotify,
}) => {
  const lang = state.language;
  const player = state.countries[state.playerCountryId];
  const [filter, setFilter] = useState<'pending' | 'all'>('pending');

  const requests = useMemo(() => {
    const list = state.aidRequests && state.aidRequests.length > 0
      ? state.aidRequests
      : ensureInitialAidRequests(state);
    return filter === 'pending' ? list.filter((r) => r.status === 'pending') : list;
  }, [state, filter]);

  const handleAction = (req: AidConcessionRequest, action: 'accept' | 'negotiate' | 'reject') => {
    const res = respondToAidRequest(state, req.id, action);
    playSound(res.ok ? (action === 'reject' ? 'click' : 'coin') : 'error');
    if (res.ok) onUpdateState(() => res.state);
    onNotify?.(lang === 'ar' ? res.msgAr : res.msgEn);
  };

  return (
    <div className="space-y-4">
      <header className="rounded-xl border border-white/10 bg-[#131c26] px-4 py-4 sm:px-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-[11px] font-semibold text-[#c9a24b] flex items-center gap-2">
            <HandCoins className="w-4 h-4" />
            <span>{lang === 'ar' ? 'طلبات التمويل والشراكات الاستراتيجية' : 'Strategic Aid & Concessions Desk'}</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-[#f5f7fa] mt-1">
            {lang === 'ar' ? 'دول تطلب تمويلاً مقابل تنازلات' : 'Funding Requests for Concessions'}
          </h1>
          <p className="text-xs text-[#98a6b5] mt-1">
            {lang === 'ar'
              ? `خزينتك المتاحة: ${formatMoneyB(player.economy.treasuryB, lang)} · اقبل أو فاوض لتخفيض التكلفة وكسب قواعد عسكرية وموارد وموانئ وأصوات أممية.`
              : `Available treasury: ${formatMoneyB(player.economy.treasuryB, lang)} · Accept or negotiate terms to secure bases, resources, ports, or UN votes.`}
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          {([
            ['pending', lang === 'ar' ? 'قيد الانتظار' : 'Pending'],
            ['all', lang === 'ar' ? 'كل الطلبات' : 'All Requests'],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              onClick={() => setFilter(key)}
              className={`px-3.5 py-2 rounded-lg text-xs font-bold min-h-[40px] ${
                filter === key
                  ? 'bg-[#c9a24b] text-[#0c1219]'
                  : 'border border-white/10 bg-[#0e151e] text-[#b4c0cd] hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </header>

      {requests.length === 0 ? (
        <div className="rounded-xl border border-white/10 bg-[#131c26] p-8 text-center text-sm text-[#8e9dac]">
          {lang === 'ar'
            ? 'لا توجد طلبات تمويل معلقة حالياً. قدّم الشهر لوصول مبادرات جديدة من الدول الأقل دخلاً.'
            : 'No pending aid requests right now. Advance the turn to receive new strategic offers.'}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {requests.map((req) => {
            const c = state.countries[req.requesterId];
            if (!c) return null;
            const discounted = Number((req.amountB * 0.72).toFixed(2));
            const purposeLabel =
              req.purpose === 'military'
                ? (lang === 'ar' ? 'تمويل جيش وتسليح' : 'Military Funding')
                : req.purpose === 'economy'
                ? (lang === 'ar' ? 'إنقاذ ودعم اقتصادي' : 'Economic Backing')
                : (lang === 'ar' ? 'تمويل مشروع تنموي' : 'Project Financing');
            const urgencyColor = req.urgency === 'critical' ? '#cf4a4a' : req.urgency === 'high' ? '#d6942a' : '#2ca372';

            return (
              <article
                key={req.id}
                className="rounded-xl border border-white/10 bg-[#131c26] p-5 flex flex-col gap-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 text-base font-extrabold text-[#f5f7fa]">
                      <span>{c.flag}</span>
                      <span>{lang === 'ar' ? c.nameAr : c.nameEn}</span>
                    </div>
                    <div className="text-[11px] text-[#98a6b5] mt-0.5 flex flex-wrap items-center gap-1.5">
                      <span>{purposeLabel}</span>
                      <span>·</span>
                      <span style={{ color: urgencyColor }} className="font-semibold">
                        {req.urgency === 'critical'
                          ? (lang === 'ar' ? 'عاجل جداً' : 'Critical')
                          : req.urgency === 'high'
                          ? (lang === 'ar' ? 'أولوية عالية' : 'High')
                          : (lang === 'ar' ? 'اعتيادي' : 'Standard')}
                      </span>
                      <span>·</span>
                      <span className="num">{req.dateLabel}</span>
                    </div>
                  </div>
                  <div className="text-end shrink-0">
                    <div className="text-[10px] text-[#8e9dac]">{lang === 'ar' ? 'المطلوب' : 'Requested'}</div>
                    <div className="text-xl font-extrabold text-[#e2c170] num">
                      {formatMoneyB(req.counterAmountB ?? req.amountB, lang)}
                    </div>
                  </div>
                </div>

                <p className="text-xs text-[#c5d0dc] leading-relaxed">
                  {lang === 'ar' ? req.reasonAr : req.reasonEn}
                </p>

                <div className="rounded-lg border border-[#2ca372]/30 bg-[#2ca372]/8 p-3 text-xs space-y-1">
                  <div className="font-bold text-[#6fe0b0]">
                    {lang === 'ar' ? 'المقابل المعروض لدولتك:' : 'Offered in Return:'}{' '}
                    {lang === 'ar' ? req.concessionTitleAr : req.concessionTitleEn}
                  </div>
                  <p className="text-[11px] text-[#cbeadd]">
                    {lang === 'ar' ? req.concessionDetailAr : req.concessionDetailEn}
                  </p>
                </div>

                {req.status === 'pending' ? (
                  <div className="mt-auto flex flex-wrap items-center gap-2 pt-1">
                    <button
                      onClick={() => handleAction(req, 'accept')}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#2ca372] px-3 py-2.5 text-xs font-bold text-white hover:bg-[#35b882] min-h-[44px]"
                    >
                      <Check className="w-4 h-4" />
                      <span>{lang === 'ar' ? `موافقة ($${req.amountB}B)` : `Accept ($${req.amountB}B)`}</span>
                    </button>
                    <button
                      onClick={() => handleAction(req, 'negotiate')}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#c9a24b]/55 bg-[#c9a24b]/14 px-3 py-2.5 text-xs font-bold text-[#e2c170] hover:bg-[#c9a24b]/25 min-h-[44px]"
                    >
                      <Scale className="w-4 h-4" />
                      <span>{lang === 'ar' ? `تفاوض ($${discounted}B)` : `Counter ($${discounted}B)`}</span>
                    </button>
                    <button
                      onClick={() => handleAction(req, 'reject')}
                      aria-label={lang === 'ar' ? 'رفض' : 'Reject'}
                      className="inline-flex items-center justify-center rounded-lg border border-white/12 px-3 py-2.5 text-xs text-[#b4c0cd] hover:text-[#f5b0b0] hover:border-[#cf4a4a]/45 min-h-[44px] min-w-[44px]"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <div className="mt-auto pt-1 flex items-center justify-between text-xs">
                    <span className={`font-bold ${req.status === 'rejected' ? 'text-[#cf4a4a]' : 'text-[#2ca372]'}`}>
                      {req.status === 'accepted'
                        ? (lang === 'ar' ? 'تمت الموافقة والتنفيذ' : 'Accepted & Active')
                        : req.status === 'negotiated'
                        ? (lang === 'ar' ? `تم التفاوض والاعتماد ($${req.counterAmountB}B)` : `Negotiated ($${req.counterAmountB}B)`)
                        : (lang === 'ar' ? 'مرفوض' : 'Rejected')}
                    </span>
                    {onOpenDiplomacy && (
                      <button
                        onClick={() => onOpenDiplomacy(c.id)}
                        className="inline-flex items-center gap-1 text-[#e2c170] hover:underline"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        <span>{lang === 'ar' ? 'مراسلة' : 'Chat'}</span>
                      </button>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
