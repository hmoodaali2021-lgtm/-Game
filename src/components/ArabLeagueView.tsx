import React, { useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Coins,
  Globe,
  HandHeart,
  Landmark,
  Send,
  Shield,
  Sparkles,
  Users,
  Vote,
} from 'lucide-react';
import { formatGameDate, formatMoneyB } from '../data/translations';
import {
  ensureArabLeagueState,
  generateLocalArabLeagueReplies,
  getArabLeagueMembers,
  proposeArabLeagueInitiative,
  sendArabLeagueSupport,
} from '../engine/globalSystems';
import { playSound } from '../services/soundEngine';
import type { ArabLeagueInitiative, ArabLeagueMessage, GameState } from '../types/game';

interface ArabLeagueViewProps {
  state: GameState;
  onUpdateState: (updater: (prev: GameState) => GameState) => void;
  onOpenDiplomacy?: (countryId: string) => void;
  onNotify?: (msg: string) => void;
}

type SummitTab = 'hall' | 'support' | 'initiatives';

export const ArabLeagueView: React.FC<ArabLeagueViewProps> = ({
  state,
  onUpdateState,
  onOpenDiplomacy,
  onNotify,
}) => {
  const lang = state.language;
  const player = state.countries[state.playerCountryId];
  const league = useMemo(() => ensureArabLeagueState(state), [state]);
  const members = useMemo(() => getArabLeagueMembers(state), [state]);
  const peerMembers = useMemo(() => members.filter((m) => m.id !== player.id), [members, player.id]);

  const [tab, setTab] = useState<SummitTab>('hall');
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [supportTarget, setSupportTarget] = useState<string>('ALL');
  const [moneyPerCountryB, setMoneyPerCountryB] = useState(2);
  const [ammoPerCountry, setAmmoPerCountry] = useState(25000);
  const [initCategory, setInitCategory] = useState<ArabLeagueInitiative['category']>('economy');
  const [initTitle, setInitTitle] = useState('');
  const [initSummary, setInitSummary] = useState('');
  const [initPoolB, setInitPoolB] = useState(5);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const quickPrompts = lang === 'ar'
    ? [
        'نطرح خطة تكامل صناعي وموانئ عربية مشتركة باستثمارات متبادلة',
        'كيف نؤسس صندوق ذخيرة ودفاع عربي مشترك لدعم الدول الأقل قدرة؟',
        'ندعو لتوحيد الصوت العربي داخل الأمم المتحدة ودعم السيادة الوطنية',
        'من يحتاج تمويلاً عاجلاً للطاقة أو الغذاء وما التسهيلات المتاحة؟',
      ]
    : [
        'Let us launch a joint Arab industrial and port investment corridor.',
        'How should we structure a joint Arab defense & munitions reserve?',
        'We call for a unified Arab bloc vote inside the United Nations.',
        'Which members urgently need energy or food financing, and what terms work?',
      ];

  const handleSendMessage = async (textOverride?: string) => {
    const text = (textOverride ?? draft).trim();
    if (!text || sending) return;
    setDraft('');
    setSending(true);
    playSound('diplomacy');

    const dateLabel = formatGameDate(state.year, state.month, lang);
    const playerMsg: ArabLeagueMessage = {
      id: `al_p_${Date.now()}`,
      turn: state.turn,
      timestamp: dateLabel,
      senderType: 'player',
      countryId: player.id,
      speakerNameAr: player.representatives[0]?.nameAr ?? player.nameAr,
      speakerNameEn: player.representatives[0]?.nameEn ?? player.nameEn,
      speakerTitleAr: `${player.representatives[0]?.titleAr ?? 'رئيس الدولة'} · ${player.nameAr}`,
      speakerTitleEn: `${player.representatives[0]?.titleEn ?? 'Head of State'} · ${player.nameEn}`,
      text,
    };

    onUpdateState((prev) => {
      const next = structuredClone(prev);
      next.arabLeague = ensureArabLeagueState(next);
      next.arabLeague.messages = [...next.arabLeague.messages, playerMsg].slice(-80);
      return next;
    });

    let leaderReplies: ArabLeagueMessage[] = [];
    if (state.aiMode !== 'offline') {
      try {
        const res = await fetch('/api/arab-league/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            language: lang,
            playerMessage: text,
            agendaTopic: lang === 'ar' ? league.agendaTopicAr : league.agendaTopicEn,
            playerCountry: {
              id: player.id,
              nameAr: player.nameAr,
              nameEn: player.nameEn,
              gdpB: player.economy.gdpB,
              treasuryB: player.economy.treasuryB,
            },
            participants: peerMembers.map((m) => ({
              id: m.id,
              nameAr: m.nameAr,
              nameEn: m.nameEn,
              gdpB: m.economy.gdpB,
              treasuryB: m.economy.treasuryB,
              stability: Math.round(m.government.stability),
              readiness: Math.round(m.military.readiness),
              relationToPlayer: state.relations[player.id]?.[m.id] ?? 0,
              priority: m.aiPolicyPriority,
            })),
          }),
        });
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data.replies) && data.replies.length > 0) {
            leaderReplies = data.replies.map((r: { countryId: string; text: string; tone?: ArabLeagueMessage['tone'] }, i: number) => {
              const c = state.countries[r.countryId];
              const rep = c?.representatives[0];
              return {
                id: `al_ai_${Date.now()}_${i}`,
                turn: state.turn,
                timestamp: dateLabel,
                senderType: 'leader' as const,
                countryId: r.countryId,
                speakerNameAr: rep?.nameAr ?? c?.nameAr ?? r.countryId,
                speakerNameEn: rep?.nameEn ?? c?.nameEn ?? r.countryId,
                speakerTitleAr: `${rep?.titleAr ?? 'رئيس الدولة'} · ${c?.nameAr ?? ''}`,
                speakerTitleEn: `${rep?.titleEn ?? 'Head of State'} · ${c?.nameEn ?? ''}`,
                text: r.text,
                tone: r.tone ?? 'neutral',
                aiSource: 'gemini' as const,
              };
            });
          }
        }
      } catch {
        // Silent graceful fallback to local summit engine
      }
    }

    if (leaderReplies.length === 0) {
      leaderReplies = generateLocalArabLeagueReplies(state, text);
    }

    onUpdateState((prev) => {
      const next = structuredClone(prev);
      next.arabLeague = ensureArabLeagueState(next);
      next.arabLeague.messages = [...next.arabLeague.messages, ...leaderReplies].slice(-80);
      return next;
    });

    setSending(false);
    setTimeout(() => chatEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
  };

  const handleSupport = (type: 'money' | 'arms_ammo' | 'political') => {
    const targetIds = supportTarget === 'ALL' ? peerMembers.map((m) => m.id) : [supportTarget];
    const amt = type === 'money' ? moneyPerCountryB : type === 'arms_ammo' ? ammoPerCountry : 1;
    const res = sendArabLeagueSupport(state, targetIds, type, amt);
    playSound(res.ok ? (type === 'money' ? 'coin' : type === 'arms_ammo' ? 'confirm' : 'diplomacy') : 'error');
    if (res.ok) onUpdateState(() => res.state);
    onNotify?.(lang === 'ar' ? res.msgAr : res.msgEn);
  };

  const handleProposeInitiative = (preset?: {
    cat: ArabLeagueInitiative['category'];
    titleAr: string;
    titleEn: string;
    summaryAr: string;
    summaryEn: string;
    poolB: number;
  }) => {
    const cat = preset?.cat ?? initCategory;
    const tAr = preset?.titleAr ?? (initTitle.trim() || 'مبادرة التكامل الاقتصادي العربي');
    const tEn = preset?.titleEn ?? (initTitle.trim() || 'Arab Economic Integration Initiative');
    const sAr = preset?.summaryAr ?? (initSummary.trim() || 'حزمة تعاون وتنسيق مشترك بين الدول الأعضاء داخل جامعة الدول العربية.');
    const sEn = preset?.summaryEn ?? (initSummary.trim() || 'Joint cooperation framework among Arab League member states.');
    const pool = preset?.poolB ?? initPoolB;

    const res = proposeArabLeagueInitiative(state, cat, tAr, tEn, sAr, sEn, pool);
    playSound(res.ok ? 'confirm' : 'error');
    if (res.ok) {
      onUpdateState(() => res.state);
      setInitTitle('');
      setInitSummary('');
    }
    onNotify?.(lang === 'ar' ? res.msgAr : res.msgEn);
  };

  const totalMoneyCost = supportTarget === 'ALL' ? moneyPerCountryB * peerMembers.length : moneyPerCountryB;
  const totalAmmoCostB = Number(((supportTarget === 'ALL' ? ammoPerCountry * peerMembers.length : ammoPerCountry) / 45000).toFixed(2));

  return (
    <div className="space-y-4">
      {/* Compact Summit Header */}
      <header className="rounded-xl border border-[#c9a24b]/30 bg-gradient-to-b from-[#16212e] to-[#101822] px-4 py-4 sm:px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="text-[11px] font-semibold text-[#c9a24b] tracking-wide flex items-center gap-2">
            <Landmark className="w-4 h-4" />
            <span>
              {lang === 'ar'
                ? `جامعة الدول العربية · الدورة ${league.sessionNumber} · ${members.length} دولة عضو`
                : `Arab League Summit · Session ${league.sessionNumber} · ${members.length} States`}
            </span>
          </div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-[#f5f7fa] mt-1">
            {lang === 'ar' ? 'قاعة القمة والعمل العربي المشترك' : 'Arab League Summit Hall'}
          </h1>
          <div className="text-xs text-[#98a6b5] mt-1 flex flex-wrap items-center gap-2 num">
            <span>{lang === 'ar' ? 'الدعم المالي الموزّع:' : 'Aid Disbursed:'} <strong className="text-[#e2c170]">{formatMoneyB(league.totalAidDisbursedB, lang)}</strong></span>
            <span>·</span>
            <span>{lang === 'ar' ? 'الذخائر المشتركة:' : 'Ammo Shared:'} <strong className="text-[#6fe0b0]">{league.totalAmmoShared.toLocaleString()}</strong></span>
            <span>·</span>
            <span>{lang === 'ar' ? 'مواقف التأييد السياسي:' : 'Political Backing:'} <strong className="text-[#7ea6e0]">{league.politicalBackingCount}</strong></span>
          </div>
        </div>

        {/* Clean Underline Sub-Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto shrink-0">
          {([
            ['hall', lang === 'ar' ? 'قاعة الدردشة' : 'Summit Chat', Users],
            ['support', lang === 'ar' ? 'دعم العرب' : 'Arab Aid', HandHeart],
            ['initiatives', lang === 'ar' ? 'المبادرات والتصويت' : 'Initiatives', Vote],
          ] as const).map(([key, label, Icon]) => {
            const active = tab === key;
            return (
              <button
                key={key}
                onClick={() => setTab(key)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold min-h-[40px] whitespace-nowrap transition ${
                  active
                    ? 'bg-[#c9a24b] text-[#0c1219]'
                    : 'border border-white/10 bg-[#131c26] text-[#b4c0cd] hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </header>

      {/* Member Strip (compact horizontal scroll for landscape & mobile) */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {members.map((m) => {
          const rel = state.relations[player.id]?.[m.id] ?? 0;
          const isMe = m.id === player.id;
          return (
            <button
              key={m.id}
              onClick={() => !isMe && onOpenDiplomacy?.(m.id)}
              className={`shrink-0 rounded-lg border px-2.5 py-1.5 text-start min-h-[44px] transition ${
                isMe
                  ? 'border-[#c9a24b]/60 bg-[#c9a24b]/12'
                  : 'border-white/10 bg-[#131c26] hover:border-[#c9a24b]/45'
              }`}
            >
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#f0f3f7] whitespace-nowrap">
                <span>{m.flag}</span>
                <span>{lang === 'ar' ? m.nameAr : m.nameEn}</span>
              </div>
              <div className="text-[10px] text-[#8e9dac] num whitespace-nowrap mt-0.5">
                {formatMoneyB(m.economy.treasuryB, lang)}
                {!isMe && ` · ${rel >= 0 ? '+' : ''}${rel}`}
              </div>
            </button>
          );
        })}
      </div>

      {/* TAB 1: Live Multi-Leader Summit Chat */}
      {tab === 'hall' && (
        <div className="mobile-chat-box rounded-xl border border-white/10 bg-[#131c26] flex flex-col">
          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {league.messages.map((msg) => {
              const isPlayer = msg.senderType === 'player';
              const isProto = msg.senderType === 'protocol';
              const c = msg.countryId ? state.countries[msg.countryId] : undefined;
              if (isProto) {
                return (
                  <div key={msg.id} className="rounded-lg border border-[#c9a24b]/25 bg-[#c9a24b]/8 px-3.5 py-2 text-xs text-[#e2c170] text-center">
                    <span className="font-bold me-1.5">{lang === 'ar' ? msg.speakerNameAr : msg.speakerNameEn}:</span>
                    <span>{msg.text}</span>
                  </div>
                );
              }
              return (
                <div
                  key={msg.id}
                  className={`flex ${isPlayer ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[88%] sm:max-w-[78%] rounded-xl px-4 py-3 text-xs leading-relaxed border ${
                      isPlayer
                        ? 'border-[#c9a24b]/50 bg-[#c9a24b]/14 text-[#f5f7fa]'
                        : 'border-white/10 bg-[#0e151e] text-[#dbe3ec]'
                    }`}
                  >
                    <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] mb-1">
                      {c && <span className="text-sm">{c.flag}</span>}
                      <span className="font-bold text-[#e2c170]">
                        {lang === 'ar' ? msg.speakerNameAr : msg.speakerNameEn}
                      </span>
                      <span className="text-[#6f7f91]">·</span>
                      <span className="text-[#8e9dac]">
                        {lang === 'ar' ? msg.speakerTitleAr : msg.speakerTitleEn}
                      </span>
                      {msg.aiSource === 'gemini' && (
                        <Sparkles className="w-3 h-3 text-[#2ca372] ms-1" />
                      )}
                    </div>
                    <p>{msg.text}</p>
                    <div className="text-[10px] text-[#6f7f91] mt-1 num">{msg.timestamp}</div>
                  </div>
                </div>
              );
            })}
            <div ref={chatEndRef} />
          </div>

          <div className="border-t border-white/10 p-3 space-y-2 bg-[#0f1722] rounded-b-xl">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {quickPrompts.map((qp, i) => (
                <button
                  key={i}
                  onClick={() => void handleSendMessage(qp)}
                  disabled={sending}
                  className="shrink-0 rounded-lg border border-white/10 bg-[#16212e] px-2.5 py-1.5 text-[11px] text-[#c5d0dc] hover:border-[#c9a24b]/50 hover:text-[#f2d080] transition whitespace-nowrap min-h-[34px]"
                >
                  {qp}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleSendMessage();
                  }
                }}
                placeholder={
                  lang === 'ar'
                    ? 'وجّه كلمة أو مقترح عمل لقادة الدول العربية...'
                    : 'Address Arab League leaders or propose an agenda item...'
                }
                className="flex-1 rounded-lg border border-white/12 bg-[#131c26] px-3.5 py-2.5 text-xs text-[#f5f7fa] placeholder-[#6f7f91] min-h-[44px]"
              />
              <button
                onClick={() => void handleSendMessage()}
                disabled={sending || !draft.trim()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#c9a24b] px-4 py-2.5 text-xs font-bold text-[#0c1219] hover:bg-[#e2c170] disabled:opacity-50 min-h-[44px] shrink-0"
              >
                <Send className="w-4 h-4" />
                <span>{sending ? (lang === 'ar' ? 'جاري الرد...' : 'Replying...') : (lang === 'ar' ? 'إلقاء الكلمة' : 'Address')}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: Direct Aid (Money, Arms & Ammo, Political Backing) */}
      {tab === 'support' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-3 rounded-xl border border-white/10 bg-[#131c26] p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-xs font-bold text-[#f0f3f7]">
                {lang === 'ar' ? 'الجهة المستفيدة من الدعم العربي' : 'Target Arab League Recipient(s)'}
              </div>
              <div className="text-[11px] text-[#8e9dac] mt-0.5">
                {lang === 'ar'
                  ? `متاح بالخزينة: ${formatMoneyB(player.economy.treasuryB, lang)} · الذخائر: ${(player.military.ammoStock ?? 0).toLocaleString()} وحدة`
                  : `Treasury: ${formatMoneyB(player.economy.treasuryB, lang)} · Ammo: ${(player.military.ammoStock ?? 0).toLocaleString()} units`}
              </div>
            </div>
            <select
              value={supportTarget}
              onChange={(e) => setSupportTarget(e.target.value)}
              className="rounded-lg border border-[#c9a24b]/40 bg-[#0e151e] px-3 py-2 text-xs text-[#f0f3f7] min-h-[44px] min-w-[220px]"
            >
              <option value="ALL">
                {lang === 'ar'
                  ? `جميع الدول العربية (${peerMembers.length} دولة)`
                  : `All Arab League Members (${peerMembers.length})`}
              </option>
              {peerMembers.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.flag} {lang === 'ar' ? m.nameAr : m.nameEn} ({formatMoneyB(m.economy.treasuryB, lang)})
                </option>
              ))}
            </select>
          </div>

          {/* Money Aid Card */}
          <div className="rounded-xl border border-white/10 bg-[#131c26] p-5 flex flex-col gap-3">
            <div className="flex items-center gap-2 text-sm font-bold text-[#e2c170]">
              <Coins className="w-4 h-4" />
              <span>{lang === 'ar' ? 'مساعدات مالية مباشرة' : 'Financial Aid Package'}</span>
            </div>
            <p className="text-xs text-[#98a6b5] leading-relaxed">
              {lang === 'ar'
                ? 'تحويل فوري لدعم الخزينة والاستقرار الداخلي لدى الأشقاء العرب.'
                : 'Immediate cash transfer bolstering treasury reserves and domestic stability.'}
            </p>
            <label className="text-[11px] text-[#98a6b5] flex items-center justify-between num">
              <span>{lang === 'ar' ? 'المبلغ لكل دولة ($B):' : 'Per Country ($B):'}</span>
              <strong className="text-[#f5f7fa]">${moneyPerCountryB}B</strong>
            </label>
            <input
              type="range"
              min={0.5}
              max={25}
              step={0.5}
              value={moneyPerCountryB}
              onChange={(e) => setMoneyPerCountryB(Number(e.target.value))}
              className="brass-slider w-full"
            />
            <div className="text-xs num text-[#98a6b5]">
              {lang === 'ar' ? 'الإجمالي المطلوب: ' : 'Total Cost: '}
              <strong className="text-[#e2c170]">{formatMoneyB(totalMoneyCost, lang)}</strong>
            </div>
            <button
              onClick={() => handleSupport('money')}
              className="mt-auto rounded-lg bg-[#c9a24b] py-2.5 text-xs font-bold text-[#0c1219] hover:bg-[#e2c170] min-h-[44px]"
            >
              {lang === 'ar' ? 'صرف الدعم المالي' : 'Disburse Cash Aid'}
            </button>
          </div>

          {/* Arms & Ammo Card */}
          <div className="rounded-xl border border-white/10 bg-[#131c26] p-5 flex flex-col gap-3">
            <div className="flex items-center gap-2 text-sm font-bold text-[#6fe0b0]">
              <Shield className="w-4 h-4" />
              <span>{lang === 'ar' ? 'إمداد أسلحة وذخائر' : 'Arms & Ammo Logistics'}</span>
            </div>
            <p className="text-xs text-[#98a6b5] leading-relaxed">
              {lang === 'ar'
                ? 'شحن ذخائر ومعدات لوجستية لرفع جاهزية الجيوش العربية فوراً.'
                : 'Ship munitions and logistics packages to lift Arab military readiness.'}
            </p>
            <label className="text-[11px] text-[#98a6b5] flex items-center justify-between num">
              <span>{lang === 'ar' ? 'الذخيرة لكل دولة:' : 'Ammo Per Country:'}</span>
              <strong className="text-[#f5f7fa]">{ammoPerCountry.toLocaleString()}</strong>
            </label>
            <input
              type="range"
              min={5000}
              max={100000}
              step={5000}
              value={ammoPerCountry}
              onChange={(e) => setAmmoPerCountry(Number(e.target.value))}
              className="brass-slider w-full"
            />
            <div className="text-xs num text-[#98a6b5]">
              {lang === 'ar' ? 'التكلفة اللوجستية: ' : 'Logistics Cost: '}
              <strong className="text-[#6fe0b0]">{formatMoneyB(totalAmmoCostB, lang)}</strong>
            </div>
            <button
              onClick={() => handleSupport('arms_ammo')}
              className="mt-auto rounded-lg bg-[#2ca372] py-2.5 text-xs font-bold text-white hover:bg-[#35b882] min-h-[44px]"
            >
              {lang === 'ar' ? 'إرسال السلاح والذخائر' : 'Send Arms & Ammo'}
            </button>
          </div>

          {/* Political Backing Card */}
          <div className="rounded-xl border border-white/10 bg-[#131c26] p-5 flex flex-col gap-3">
            <div className="flex items-center gap-2 text-sm font-bold text-[#7ea6e0]">
              <Globe className="w-4 h-4" />
              <span>{lang === 'ar' ? 'دعم سياسي وتنسيق أممي' : 'Political & UN Backing'}</span>
            </div>
            <p className="text-xs text-[#98a6b5] leading-relaxed">
              {lang === 'ar'
                ? 'إعلان تأييد دبلوماسي شامل داخل الجامعة والأمم المتحدة يعزز الاستقرار والعلاقات (+12) بدون تكلفة مالية.'
                : 'Issue full diplomatic backing inside the Arab League & UN, lifting stability and relations (+12) at zero cash cost.'}
            </p>
            <div className="text-xs text-[#b4c0cd] num">
              {lang === 'ar' ? 'التكلفة المالية: $0 · الأثر: علاقات +12، استقرار +2.5%' : 'Cost: $0 · Impact: Relations +12, Stability +2.5%'}
            </div>
            <button
              onClick={() => handleSupport('political')}
              className="mt-auto rounded-lg bg-[#4a80b8] py-2.5 text-xs font-bold text-white hover:bg-[#5c94cf] min-h-[44px]"
            >
              {lang === 'ar' ? 'إعلان التأييد السياسي' : 'Declare Political Support'}
            </button>
          </div>
        </div>
      )}

      {/* TAB 3: Initiatives & Roll-Call Voting */}
      {tab === 'initiatives' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-xl border border-white/10 bg-[#131c26] p-5 space-y-3">
            <h2 className="text-sm font-bold text-[#f0f3f7]">
              {lang === 'ar' ? 'طرح مبادرة أو اتفاقية عربية جديدة' : 'Propose Joint Arab Initiative'}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {([
                {
                  cat: 'food_energy' as const,
                  titleAr: 'صندوق الأمن الغذائي والربط الكهربائي العربي',
                  titleEn: 'Arab Food Security & Power Grid Fund',
                  summaryAr: 'تمويل مشترك لرفع إنتاج الغذاء وربط شبكات الكهرباء بين الأعضاء.',
                  summaryEn: 'Shared fund boosting agriculture and interconnected power grids.',
                  poolB: 8,
                },
                {
                  cat: 'defense' as const,
                  titleAr: 'ميثاق التنسيق الدفاعي وتصنيع الذخيرة',
                  titleEn: 'Arab Joint Defense & Munitions Pact',
                  summaryAr: 'رفع جاهزية الجيوش العربية وتطوير خطوط ذخيرة إقليمية.',
                  summaryEn: 'Raises Arab force readiness and regional munitions capacity.',
                  poolB: 6,
                },
                {
                  cat: 'political' as const,
                  titleAr: 'قرار توحيد التصويت العربي في الأمم المتحدة',
                  titleEn: 'Unified Arab UN Voting Directive',
                  summaryAr: 'تنسيق المواقف السياسية والسيادية داخل مجلس الأمن والجمعية العامة.',
                  summaryEn: 'Aligns Arab sovereign positions inside the UN Security Council.',
                  poolB: 0,
                },
                {
                  cat: 'infrastructure' as const,
                  titleAr: 'بنك الموانئ والسكك الحديدية العربية',
                  titleEn: 'Arab Ports & Rail Infrastructure Bank',
                  summaryAr: 'تطوير الممرات التجارية والموانئ لرفع الصادرات العربية البينية.',
                  summaryEn: 'Develops maritime ports and rail corridors to lift intra-Arab trade.',
                  poolB: 10,
                },
              ]).map((p) => (
                <button
                  key={p.titleEn}
                  onClick={() => handleProposeInitiative(p)}
                  className="text-start rounded-lg border border-white/10 bg-[#0e151e] p-3 hover:border-[#c9a24b]/55 transition min-h-[44px]"
                >
                  <div className="text-xs font-bold text-[#f0f3f7]">
                    {lang === 'ar' ? p.titleAr : p.titleEn}
                  </div>
                  <div className="text-[11px] text-[#c9a24b] num mt-1">
                    {p.poolB > 0 ? formatMoneyB(p.poolB, lang) : (lang === 'ar' ? 'قرار سياسي ($0)' : 'Political ($0)')}
                  </div>
                </button>
              ))}
            </div>

            <div className="pt-3 border-t border-white/10 space-y-2.5">
              <div className="text-xs font-semibold text-[#c5d0dc]">
                {lang === 'ar' ? 'أو صغ مبادرة مخصصة للتصويت:' : 'Or Draft a Custom Resolution:'}
              </div>
              <input
                type="text"
                value={initTitle}
                onChange={(e) => setInitTitle(e.target.value)}
                placeholder={lang === 'ar' ? 'عنوان المبادرة أو الاتفاقية...' : 'Initiative title...'}
                className="w-full rounded-lg border border-white/12 bg-[#0e151e] px-3 py-2 text-xs text-[#f5f7fa] min-h-[42px]"
              />
              <textarea
                rows={2}
                value={initSummary}
                onChange={(e) => setInitSummary(e.target.value)}
                placeholder={lang === 'ar' ? 'ملخص البنود والأهداف...' : 'Summary of terms and goals...'}
                className="w-full rounded-lg border border-white/12 bg-[#0e151e] px-3 py-2 text-xs text-[#f5f7fa]"
              />
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={initCategory}
                  onChange={(e) => setInitCategory(e.target.value as ArabLeagueInitiative['category'])}
                  className="rounded-lg border border-white/12 bg-[#0e151e] px-2.5 py-2 text-xs text-[#f0f3f7] min-h-[40px]"
                >
                  <option value="economy">{lang === 'ar' ? 'اقتصادية' : 'Economy'}</option>
                  <option value="defense">{lang === 'ar' ? 'دفاعية' : 'Defense'}</option>
                  <option value="food_energy">{lang === 'ar' ? 'غذاء وطاقة' : 'Food & Energy'}</option>
                  <option value="infrastructure">{lang === 'ar' ? 'بنية وموانئ' : 'Infrastructure'}</option>
                  <option value="political">{lang === 'ar' ? 'سياسية' : 'Political'}</option>
                </select>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step={1}
                  value={initPoolB}
                  onChange={(e) => setInitPoolB(Math.max(0, Number(e.target.value)))}
                  className="w-24 rounded-lg border border-white/12 bg-[#0e151e] px-2.5 py-2 text-xs text-[#f0f3f7] num min-h-[40px]"
                />
                <span className="text-[11px] text-[#8e9dac]">{lang === 'ar' ? 'مليار $' : '$B pool'}</span>
                <button
                  onClick={() => handleProposeInitiative()}
                  className="ms-auto rounded-lg bg-[#c9a24b] px-4 py-2 text-xs font-bold text-[#0c1219] hover:bg-[#e2c170] min-h-[40px]"
                >
                  {lang === 'ar' ? 'طرح للتصويت' : 'Call Vote'}
                </button>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-white/10 bg-[#131c26] p-5 space-y-3">
            <h2 className="text-sm font-bold text-[#f0f3f7]">
              {lang === 'ar' ? 'سجل قرارات القمة العربية' : 'Summit Resolutions Log'}
            </h2>
            {league.initiatives.length === 0 ? (
              <p className="text-xs text-[#8e9dac] py-6 text-center">
                {lang === 'ar'
                  ? 'لم تُطرح مبادرات للتصويت بعد. اختر إحدى المبادرات الجاهزة أو اكتب مقترحاً جديداً.'
                  : 'No summit resolutions yet. Pick a preset or draft a custom proposal.'}
              </p>
            ) : (
              <div className="space-y-2.5 max-h-[420px] overflow-y-auto">
                {league.initiatives.map((init) => (
                  <div key={init.id} className="rounded-lg border border-white/10 bg-[#0e151e] p-3.5 space-y-1.5">
                    <div className="flex items-start justify-between gap-2 text-xs">
                      <span className="font-bold text-[#f0f3f7]">
                        {lang === 'ar' ? init.titleAr : init.titleEn}
                      </span>
                      <span className={`font-bold shrink-0 flex items-center gap-1 ${init.status === 'passed' ? 'text-[#2ca372]' : 'text-[#cf4a4a]'}`}>
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {init.status === 'passed' ? (lang === 'ar' ? 'مُقرّ' : 'Passed') : (lang === 'ar' ? 'مرفوض' : 'Rejected')}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#98a6b5]">{lang === 'ar' ? init.summaryAr : init.summaryEn}</p>
                    <div className="text-[10.5px] num text-[#8e9dac] flex items-center gap-3">
                      <span className="text-[#2ca372]">{lang === 'ar' ? 'مؤيد' : 'For'}: {init.votesFor.length}</span>
                      <span>·</span>
                      <span>{lang === 'ar' ? 'ممتنع' : 'Abstain'}: {init.votesAbstain.length}</span>
                      <span>·</span>
                      <span className="text-[#cf4a4a]">{lang === 'ar' ? 'معارض' : 'Against'}: {init.votesAgainst.length}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
