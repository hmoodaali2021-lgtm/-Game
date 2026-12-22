import React, { useMemo, useRef, useState } from 'react';
import {
  Send,
  Search,
  FileSignature,
  ScrollText,
  Users,
  Landmark,
  Shield,
  Brain,
  Check,
  X,
  Plus,
  Rocket,
  Pause,
  Play,
  ChevronRight,
  ChevronLeft,
  Handshake,
  AlertTriangle,
  Flame,
  Swords,
  Droplets,
  TrendingUp,
  Atom,
  HeartPulse,
  PackageCheck,
  ShieldCheck,
} from 'lucide-react';
import {
  CHANNEL_META,
  formatGameDate,
  formatMoneyB,
  getRelationCategory,
  ORG_META,
  RELATION_LABELS,
  RESOURCE_META,
  ROLE_META,
  TREATY_META,
} from '../data/translations';
import { requestDiplomaticReply } from '../services/diplomacyApi';
import { playSound } from '../services/soundEngine';
import {
  ensureInitialCrises,
  ensureInitialTensions,
  getCountryNuclearInfo,
  getCumulativeFundingB,
  getInfluenceScore,
  proposeNuclearAgreement,
  resolveTension,
  sendCrisisDefenseAid,
} from '../engine/globalSystems';
import {
  appealUnSanctions,
  applyTreatyApproval,
  castOrganizationVote,
  executeAgreedChatProposal,
  toggleBilateralProjectStatus,
} from '../engine/simulation';
import type {
  AgreedActionProposal,
  ChatChannel,
  DiplomaticMessage,
  GameState,
  OrgId,
  ResourceKey,
  Summit,
  Treaty,
  TreatyType,
} from '../types/game';

const HALL_IMG = '/src/assets/images/diplomatic_hall_1797676241465.jpg';

interface DiplomacyCenterProps {
  state: GameState;
  initialCountryId?: string;
  onUpdateState: (updater: (prev: GameState) => GameState) => void;
}

type DipTab = 'chat' | 'crises' | 'nuclear' | 'tensions' | 'treaties' | 'summits' | 'orgs';

export const DiplomacyCenter: React.FC<DiplomacyCenterProps> = ({
  state,
  initialCountryId,
  onUpdateState,
}) => {
  const lang = state.language;
  const player = state.countries[state.playerCountryId];
  const otherCountries = useMemo(
    () => Object.values(state.countries).filter((c) => c.id !== player.id),
    [state.countries, player.id]
  );

  const [tab, setTab] = useState<DipTab>('chat');
  const [contactSearch, setContactSearch] = useState('');
  const [chatSearch, setChatSearch] = useState('');
  const [activeCountryId, setActiveCountryId] = useState<string>(
    initialCountryId && initialCountryId !== player.id
      ? initialCountryId
      : otherCountries[0]?.id ?? 'SAU'
  );
  const [selectedRepRole, setSelectedRepRole] = useState<string>('foreign_minister');
  const [channel, setChannel] = useState<ChatChannel>('official');
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [showMemory, setShowMemory] = useState(false);
  const [mobileShowContacts, setMobileShowContacts] = useState(false);
  const [actionNotice, setActionNotice] = useState<{ ok: boolean; text: string } | null>(null);

  // Treaty composer modal
  const [showTreatyComposer, setShowTreatyComposer] = useState(false);
  const [treatyType, setTreatyType] = useState<TreatyType>('trade');
  const [treatyObligation, setTreatyObligation] = useState<number>(0);
  const [treatyYears, setTreatyYears] = useState<number>(5);
  const [treatyTerms, setTreatyTerms] = useState<string>('');

  // Summit composer
  const [summitType, setSummitType] = useState<Summit['type']>('bilateral');
  const [summitTitle, setSummitTitle] = useState('');
  const [summitPartners, setSummitPartners] = useState<string[]>([activeCountryId]);

  const [selectedOrg, setSelectedOrg] = useState<OrgId>('un');

  // Nuclear pact composer
  const [nucMode, setNucMode] = useState<'peaceful' | 'military'>('peaceful');
  const [nucInvB, setNucInvB] = useState<number>(3);

  const scrollEndRef = useRef<HTMLDivElement>(null);

  const target = state.countries[activeCountryId] ?? otherCountries[0];
  const rep =
    target.representatives.find((r) => r.role === selectedRepRole) ?? target.representatives[0];
  const relScore = state.relations[player.id]?.[target.id] ?? 0;
  const relCat = getRelationCategory(relScore);

  const filteredContacts = useMemo(() => {
    const q = contactSearch.trim().toLowerCase();
    return otherCountries.filter((c) => {
      if (!q) return true;
      return (
        c.nameAr.includes(q) ||
        c.nameEn.toLowerCase().includes(q) ||
        c.representatives.some((r) => r.nameAr.includes(q) || r.nameEn.toLowerCase().includes(q))
      );
    });
  }, [otherCountries, contactSearch]);

  const threadMessages = useMemo(() => {
    const q = chatSearch.trim().toLowerCase();
    return state.chats.filter((m) => {
      if (m.countryId !== target.id) return false;
      if (q && !m.text.toLowerCase().includes(q) && !m.text.includes(q)) return false;
      return true;
    });
  }, [state.chats, target.id, chatSearch]);

  const countryMemory = useMemo(
    () => state.diplomaticMemory.filter((m) => m.countryId === target.id),
    [state.diplomaticMemory, target.id]
  );

  const activeTreatiesWithTarget = useMemo(
    () =>
      state.treaties.filter(
        (t) => t.status === 'active' && t.parties.includes(player.id) && t.parties.includes(target.id)
      ),
    [state.treaties, player.id, target.id]
  );

  const sendMessage = async (attachedTreaty?: Treaty) => {
    const text = attachedTreaty
      ? (lang === 'ar'
          ? `نرفق إليكم مسودة رسمية: ${attachedTreaty.titleAr}. ${attachedTreaty.termsAr}`
          : `Attaching formal draft: ${attachedTreaty.titleEn}. ${attachedTreaty.termsEn}`)
      : draft.trim();
    if (!text || sending) return;

    const dateLabel = formatGameDate(state.year, state.month, lang, state.day ?? 1);
    const nowTime = new Date().toLocaleTimeString(lang === 'ar' ? 'ar-EG' : 'en-US', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });

    const playerMsg: DiplomaticMessage = {
      id: `msg_p_${Date.now()}`,
      countryId: target.id,
      representativeId: rep.id,
      channel,
      sender: 'player',
      text,
      timestamp: `${dateLabel} · ${nowTime}`,
      turn: state.turn,
      treatyAttachmentId: attachedTreaty?.id,
    };

    setSending(true);
    if (!attachedTreaty) setDraft('');
    playSound(channel === 'military_hotline' ? 'radar' : 'diplomacy');

    onUpdateState((prev) => ({
      ...prev,
      chats: [...prev.chats, playerMsg],
      treaties: attachedTreaty ? [attachedTreaty, ...prev.treaties] : prev.treaties,
      unreadDiplomacy: 0,
    }));

    const aiReply = await requestDiplomaticReply(
      {
        ...state,
        chats: [...state.chats, playerMsg],
      },
      target.id,
      rep,
      channel,
      text,
      attachedTreaty
    );

    const replyMsg: DiplomaticMessage = {
      id: `msg_a_${Date.now()}`,
      countryId: target.id,
      representativeId: rep.id,
      channel,
      sender: 'ai',
      text: aiReply.replyText,
      timestamp: `${dateLabel} · ${nowTime}`,
      turn: state.turn,
      tone: aiReply.tone,
      aiSource: aiReply.aiSource,
      intent: aiReply.intentDetected,
      treatyAttachmentId: attachedTreaty?.id,
      agreedProposal: aiReply.agreedAction
        ? { ...aiReply.agreedAction, status: 'pending_confirm' }
        : undefined,
    };

    onUpdateState((prev) => {
      let next: GameState = structuredClone(prev);
      next.chats.push(replyMsg);

      // Update bilateral relationship deterministically (bounded)
      const curRel = next.relations[player.id]?.[target.id] ?? 0;
      const newRel = Math.max(-100, Math.min(100, curRel + aiReply.relationshipDelta));
      next.relations[player.id][target.id] = newRel;
      next.relations[target.id][player.id] = newRel;

      // Record diplomatic memory
      if (aiReply.memoryNote) {
        next.diplomaticMemory.unshift({
          id: `mem_${Date.now()}`,
          countryId: target.id,
          turn: next.turn,
          dateLabel,
          fact: aiReply.memoryNote,
          impact: aiReply.relationshipDelta,
          type: attachedTreaty
            ? (aiReply.treatyDecision === 'accept' ? 'treaty_signed' : 'treaty_rejected')
            : 'conversation',
        });
        if (next.diplomaticMemory.length > 120) next.diplomaticMemory.pop();
      }

      // Apply structured treaty decision deterministically
      if (attachedTreaty && aiReply.treatyDecision !== 'none') {
        const mapped =
          aiReply.treatyDecision === 'accept' ? 'accept'
          : aiReply.treatyDecision === 'reject' ? 'reject'
          : aiReply.treatyDecision === 'counteroffer' || aiReply.treatyDecision === 'modify' ? 'counteroffer'
          : 'delay';
        next = applyTreatyApproval(next, attachedTreaty.id, target.id, mapped, aiReply.counterTerms);
      }

      // Immediately execute agreed arms deals, sovereign investments & itemized infra projects right when leader agrees in chat
      const isAutoSovereignProj =
        aiReply.agreedAction?.kind === 'joint_project' &&
        Boolean(
          (aiReply.agreedAction.investmentSectors && aiReply.agreedAction.investmentSectors.length > 0) ||
          (aiReply.agreedAction.annualProfitPct && aiReply.agreedAction.annualProfitPct > 0) ||
          (aiReply.agreedAction.itemizedInfra && aiReply.agreedAction.itemizedInfra.length > 0)
        );
      const shouldAutoExec =
        !attachedTreaty &&
        aiReply.agreedAction?.autoExecute !== false &&
        (aiReply.agreedAction?.kind === 'arms_deal' || isAutoSovereignProj);
      if (shouldAutoExec && aiReply.agreedAction) {
        const execRes = executeAgreedChatProposal(next, target.id, aiReply.agreedAction);
        if (execRes.ok) {
          next = structuredClone(execRes.state);
          const msg = next.chats.find((m) => m.id === replyMsg.id);
          if (msg) {
            msg.agreedProposal = execRes.executedProposal ?? { ...aiReply.agreedAction, status: 'executed' };
            msg.createdEntityLabel = lang === 'ar'
              ? (msg.agreedProposal.titleAr || aiReply.agreedAction.titleAr)
              : (msg.agreedProposal.titleEn || aiReply.agreedAction.titleEn);
          }
          setTimeout(() => {
            playSound(aiReply.agreedAction?.kind === 'arms_deal' ? 'arms_order' : 'peace');
            setActionNotice({ ok: true, text: lang === 'ar' ? execRes.msgAr : execRes.msgEn });
          }, 0);
        } else {
          const msg = next.chats.find((m) => m.id === replyMsg.id);
          if (msg && msg.agreedProposal) {
            msg.agreedProposal.status = 'insufficient_funds';
            msg.agreedProposal.executionNoteAr = execRes.msgAr;
            msg.agreedProposal.executionNoteEn = execRes.msgEn;
          }
          setTimeout(() => {
            playSound('error');
            setActionNotice({ ok: false, text: lang === 'ar' ? execRes.msgAr : execRes.msgEn });
          }, 0);
        }
      }

      next.updatedAt = new Date().toISOString();
      return next;
    });

    setSending(false);
    const isAutoSov =
      aiReply.agreedAction?.kind === 'joint_project' &&
      Boolean(
        (aiReply.agreedAction.investmentSectors && aiReply.agreedAction.investmentSectors.length > 0) ||
        (aiReply.agreedAction.annualProfitPct && aiReply.agreedAction.annualProfitPct > 0) ||
        (aiReply.agreedAction.itemizedInfra && aiReply.agreedAction.itemizedInfra.length > 0)
      );
    const wasAutoExec =
      !attachedTreaty &&
      aiReply.agreedAction?.autoExecute !== false &&
      (aiReply.agreedAction?.kind === 'arms_deal' || isAutoSov);
    if (attachedTreaty && aiReply.treatyDecision === 'accept') {
      playSound('peace');
    } else if (attachedTreaty && aiReply.treatyDecision === 'reject') {
      playSound('error');
    } else if (!wasAutoExec) {
      playSound('confirm');
    }
    setTimeout(() => scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
  };

  const handleExecuteProposal = (messageId: string, proposal: AgreedActionProposal) => {
    const res = executeAgreedChatProposal(state, target.id, proposal);
    if (res.ok) {
      const sfx =
        proposal.kind === 'arms_deal'
          ? 'arms_order'
          : proposal.kind === 'joint_exercise'
          ? 'exercise'
          : proposal.kind === 'base_agreement'
          ? 'deploy'
          : 'peace';
      playSound(sfx);
      const label = lang === 'ar' ? proposal.titleAr : proposal.titleEn;
      onUpdateState(() => {
        const updated = structuredClone(res.state);
        const msg = updated.chats.find((m) => m.id === messageId);
        if (msg) {
          msg.agreedProposal = res.executedProposal ?? { ...(msg.agreedProposal ?? proposal), status: 'executed' };
          msg.createdEntityLabel = label;
        }
        updated.updatedAt = new Date().toISOString();
        return updated;
      });
      setActionNotice({ ok: true, text: lang === 'ar' ? res.msgAr : res.msgEn });
    } else {
      playSound('error');
      onUpdateState((prev) => {
        const updated = structuredClone(prev);
        const msg = updated.chats.find((m) => m.id === messageId);
        if (msg && msg.agreedProposal) {
          msg.agreedProposal.status = 'insufficient_funds';
        }
        return updated;
      });
      setActionNotice({ ok: false, text: lang === 'ar' ? res.msgAr : res.msgEn });
    }
  };

  const handleSubmitTreaty = () => {
    const meta = TREATY_META[treatyType];
    const defaultTermsAr = `تلتزم ${player.nameAr} و${target.nameAr} بتفعيل بنود ${meta.ar} لمدة ${treatyYears} سنوات مع مراجعة دورية مشتركة.`;
    const defaultTermsEn = `${player.nameEn} and ${target.nameEn} enact this ${meta.en} for ${treatyYears} years with joint annual review.`;
    const newTreaty: Treaty = {
      id: `trt_${Date.now()}`,
      type: treatyType,
      titleAr: `${meta.ar}: ${player.nameAr} — ${target.nameAr}`,
      titleEn: `${meta.en}: ${player.nameEn} – ${target.nameEn}`,
      parties: [player.id, target.id],
      proposedBy: player.id,
      status: 'pending',
      termsAr: treatyTerms.trim() || defaultTermsAr,
      termsEn: treatyTerms.trim() || defaultTermsEn,
      financialObligationB: Number(treatyObligation) || 0,
      durationMonths: treatyYears * 12,
      remainingMonths: treatyYears * 12,
      approvals: { [player.id]: true, [target.id]: false },
      enforcementAr: 'لجنة تنفيذ مشتركة وتحديث دوري للالتزامات المالية.',
      enforcementEn: 'Joint implementation committee with periodic fiscal review.',
      conditionsAr: 'عدم وجود عقوبات متبادلة أو حالة حرب نشطة.',
      conditionsEn: 'No active sanctions or state of war between parties.',
    };
    setShowTreatyComposer(false);
    setTreatyTerms('');
    void sendMessage(newTreaty);
  };

  const handleConveneSummit = () => {
    const parts = Array.from(new Set([player.id, ...summitPartners.filter((id) => state.countries[id])]));
    if (parts.length < 2) return;
    const dateLabel = formatGameDate(state.year, state.month, lang, state.day ?? 1);
    const title = summitTitle.trim() || (
      lang === 'ar' ? `قمة ${player.nameAr} الدبلوماسية (${dateLabel})` : `${player.nameEn} Diplomatic Summit (${dateLabel})`
    );
    const newSummit: Summit = {
      id: `sum_${Date.now()}`,
      type: summitType,
      titleAr: title,
      titleEn: title,
      turn: state.turn,
      dateLabel,
      hostCountryId: player.id,
      participants: parts,
      agendaAr: ['مراجعة العلاقات الثنائية والتعاون الاقتصادي', 'أمن الطاقة والتجارة البحرية', 'تهدئة التوترات الإقليمية'],
      agendaEn: ['Bilateral economic & trade cooperation', 'Energy security and maritime routes', 'Regional de-escalation'],
      minutesAr: `انعقدت القمة بمشاركة ${parts.map((id) => state.countries[id].nameAr).join('، ')}، وجرى بحث أولويات الاستقرار والاستثمار المشترك.`,
      minutesEn: `Convened with ${parts.map((id) => state.countries[id].nameEn).join(', ')} focusing on stability and joint investment.`,
      decisionsAr: ['رفع مستوى التنسيق الوزاري المشترك', 'تحسين العلاقات المتبادلة بمقدار +4 نقاط'],
      decisionsEn: ['Upgrade ministerial coordination channels', 'Improve bilateral relations by +4 points'],
      followUpAr: 'متابعة القرارات خلال الربع القادم عبر مركز التواصل الدبلوماسي.',
      followUpEn: 'Track follow-up actions next quarter through the Diplomatic Center.',
      status: 'completed',
    };

    onUpdateState((prev) => {
      const next: GameState = structuredClone(prev);
      next.summits.unshift(newSummit);
      for (const pid of parts) {
        if (pid === player.id) continue;
        next.relations[player.id][pid] = Math.min(100, (next.relations[player.id][pid] ?? 0) + 4);
        next.relations[pid][player.id] = next.relations[player.id][pid];
      }
      next.updatedAt = new Date().toISOString();
      return next;
    });
    setSummitTitle('');
  };

  const quickTemplates = useMemo(() => {
    if (lang === 'ar') {
      if (channel === 'economic_forum') {
        return ['نرغب في رفع حجم التبادل التجاري وخفض الجمارك.', 'هل ترحبون باستثمار مشترك في قطاع الطاقة والموانئ؟', 'نقترح توقيع اتفاقية توريد سلع استراتيجية طويلة الأمد.'];
      }
      if (channel === 'military_hotline') {
        return ['نطلب تنسيقاً فورياً لتجنب أي احتكاك على الحدود.', 'نقترح إجراء مناورات مشتركة لتعزيز الأمن الإقليمي.', 'نود بحث توقيع ميثاق عدم اعتداء وضمانات أمنية.'];
      }
      if (channel === 'mediation') {
        return ['نطرح مبادرة وساطة شاملة لوقف التصعيد.', 'ما هي شروطكم للدخول في هدنة طويلة الأمد؟', 'نلتزم بالضمانات الدولية لتحقيق الاستقرار المشترك.'];
      }
      if (channel === 'press_conference') {
        return ['نعلن اليوم عن فصل جديد من التعاون البناء بين بلدينا.', 'نؤكد دعمنا للاستقرار الإقليمي والحلول الدبلوماسية.', 'اتفقنا على تشكيل لجان وزارية مشتركة لمتابعة الملفات.'];
      }
      return [
        'نرغب في التفاوض على اتفاقية تجارية جديدة.',
        'نقترح عقد قمة ثنائية لمناقشة الطاقة والاستثمار.',
        'نود مراجعة سجل العلاقات والتنسيق الأمني.',
      ];
    }
    if (channel === 'economic_forum') {
      return ['We seek to expand bilateral trade and cut tariffs.', 'Would you partner on energy and port investments?', 'Let us negotiate a long-term supply agreement.'];
    }
    if (channel === 'military_hotline') {
      return ['We request immediate de-escalation on the border.', 'Let us coordinate joint military exercises.', 'We propose a formal non-aggression guarantee.'];
    }
    if (channel === 'mediation') {
      return ['We offer a mediation framework to halt escalation.', 'What conditions enable a lasting ceasefire?', 'Let us anchor peace under mutual guarantees.'];
    }
    if (channel === 'press_conference') {
      return ['We announce a new chapter of bilateral cooperation.', 'Both nations reaffirm support for regional stability.', 'Joint ministerial teams will track next steps.'];
    }
    return [
      'We would like to negotiate a new trade agreement.',
      'Let us convene a bilateral summit on energy and investment.',
      'We want to review our relationship and security coordination.',
    ];
  }, [lang, channel]);

  const negotiationChips = useMemo(() => {
    if (lang === 'ar') {
      return [
        { label: '10 مطارات وطاقة شمسية مقابل...', text: 'نرغب في بناء 10 مطارات و4 محطات طاقة شمسية بقيمة 12 مليار دولار مقابل 15% أرباح سنوية وشراكة نفطية.' },
        { label: 'اتفاق نووي سلمي', text: 'نقترح إبرام اتفاق نووي سلمي لبناء مفاعلات طاقة نظيفة وتبادل الخبرات العلمية.' },
        { label: 'اتفاق نووي عسكري', text: 'ندعوكم لإبرام اتفاق نووي عسكري مشترك لتعزيز الردع الاستراتيجي.' },
        { label: 'نفط وغاز ومعادن', text: 'نقترح توقيع اتفاقية توريد استراتيجية تشمل النفط الخام والغاز الطبيعي والليثيوم واليورانيوم بأسعار متوازنة.' },
        { label: 'أمن المياه والسدود', text: 'نرغب في اتفاقية مياه ملزمة لتنظيم الحصص وحماية الزراعة والأمن الغذائي بين بلدينا.' },
        { label: 'أمن سيبراني وأقمار', text: 'نقترح شراكة أمن سيبراني وأقمار صناعية وتبادل استخباراتي تقني لحماية البنية التحتية.' },
        { label: 'حل التوترات سلمياً', text: 'ندعوكم إلى حوار مباشر لتهدئة التوترات السياسية والاقتصادية الحالية وإغلاق الخلافات سلمياً.' },
        { label: 'مناورة عسكرية مشتركة', text: 'ندعوكم لتنظيم مناورات عسكرية مشتركة لتعزيز الجاهزية والتنسيق الدفاعي.' },
      ];
    }
    return [
      { label: '10 Airports & Solar Deal', text: 'Let us build 10 airports and 4 solar plants worth $12B in exchange for 15% annual profit and oil access.' },
      { label: 'Peaceful Nuclear Pact', text: 'We propose a peaceful nuclear energy pact for clean reactors and scientific exchange.' },
      { label: 'Military Nuclear Pact', text: 'We invite you to form a joint military nuclear deterrence agreement.' },
      { label: 'Oil, Gas & Minerals', text: 'We propose a strategic resource supply pact covering crude oil, natural gas, lithium, and uranium.' },
      { label: 'Water & Dams Pact', text: 'Let us sign a binding water-sharing agreement protecting agriculture and food security.' },
      { label: 'Cyber & Satellites', text: 'We propose a cybersecurity and satellite intelligence partnership to secure critical grids.' },
      { label: 'De-escalate Tensions', text: 'Let us hold direct talks to peacefully resolve current political and economic tensions.' },
      { label: 'Joint Exercise', text: 'We invite your forces to conduct a combined military exercise with us.' },
    ];
  }, [lang]);

  const targetInfluence = getInfluenceScore(state, player.id, target.id);
  const targetFundingB = getCumulativeFundingB(state, player.id, target.id);
  const tensionsList = useMemo(() => ensureInitialTensions(state), [state]);
  const openTensionsCount = tensionsList.filter((t) => t.status === 'open').length;
  const crisesList = useMemo(() => ensureInitialCrises(state), [state]);
  const activeCrisesCount = crisesList.filter((c) => c.status === 'active').length;
  const nuclearPacts = state.nuclearPacts ?? [];
  const activeNuclearCount = nuclearPacts.filter((p) => p.status === 'active').length;
  const strategicKeys: ResourceKey[] = ['oil', 'gas', 'lithium', 'uranium', 'gold', 'phosphate', 'iron', 'copper', 'water'];

  const bilateralProjects = state.bilateralProjects ?? [];
  const activeProjectsCount = bilateralProjects.filter((p) => p.status === 'active').length;
  const org = state.organizations[selectedOrg];

  return (
    <div className="flex flex-col gap-4">
      {/* Compact Header banner */}
      <div className="relative rounded-xl overflow-hidden border border-white/10 min-h-[68px] sm:min-h-[92px] flex items-end">
        <img
          src={HALL_IMG}
          alt=""
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-50"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0c1219] via-[#0c1219]/78 to-[#0c1219]/35" />
        <div className="relative z-10 w-full p-2.5 sm:p-4 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h1 className="text-sm sm:text-lg md:text-xl font-bold text-[#f5f7fa]">
              {lang === 'ar' ? 'مركز التواصل الدبلوماسي العالمي' : 'Global Diplomatic Communication Center'}
            </h1>
            <p className="text-[10.5px] text-[#b4c0cd] mt-0.5 hidden sm:block">
              {lang === 'ar'
                ? `نمط الذكاء الاصطناعي: ${state.aiMode === 'hybrid' ? 'هجين (Gemini + محلي)' : 'محلي مستقل'}`
                : `AI Engine: ${state.aiMode === 'hybrid' ? 'Hybrid (Gemini + Local)' : 'Local Offline'}`}
            </p>
          </div>
          <div className="no-scrollbar flex items-center gap-1 rounded-lg bg-[#0c1219]/85 border border-white/10 p-1 overflow-x-auto max-w-full">
            {([
              ['chat', lang === 'ar' ? 'المحادثات' : 'Chat', Shield],
              ['crises', lang === 'ar' ? `الدفاع والأزمات (${activeCrisesCount})` : `Defense Aid (${activeCrisesCount})`, ShieldCheck],
              ['nuclear', lang === 'ar' ? `النووي (${activeNuclearCount})` : `Nuclear (${activeNuclearCount})`, Atom],
              ['tensions', lang === 'ar' ? `التوترات والموارد (${openTensionsCount})` : `Tensions (${openTensionsCount})`, Flame],
              ['treaties', lang === 'ar' ? `المشاريع (${state.treaties.length + activeProjectsCount})` : `Treaties (${state.treaties.length + activeProjectsCount})`, FileSignature],
              ['summits', lang === 'ar' ? 'القمم' : 'Summits', Users],
              ['orgs', lang === 'ar' ? 'المنظمات' : 'Orgs', Landmark],
            ] as const).map(([key, label, Icon]) => (
              <button
                key={key}
                onClick={() => setTab(key)}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-[11px] sm:text-xs font-medium whitespace-nowrap transition min-h-[34px] ${
                  tab === key ? 'bg-[#c9a24b] text-[#0c1219] font-bold' : 'text-[#b4c0cd] hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{label}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* TAB 1: DIRECT DIPLOMATIC CHAT */}
      {tab === 'chat' && (
        <div className="space-y-3">
          {actionNotice && (
            <div className={`flex items-center justify-between gap-2 rounded-xl border px-4 py-2.5 text-xs ${actionNotice.ok ? 'border-[#2ca372]/45 bg-[#2ca372]/12 text-[#80ebc0]' : 'border-[#cf4a4a]/45 bg-[#cf4a4a]/12 text-[#f2a0a0]'}`}>
              <span>{actionNotice.text}</span>
              <button onClick={() => setActionNotice(null)} className="px-1.5 text-[#c5d0dc] hover:text-white">×</button>
            </div>
          )}

          <div className="grid lg:grid-cols-12 gap-3 sm:gap-4">
          {/* Contacts list — collapsible drawer on mobile */}
          <div className={`${mobileShowContacts ? 'flex' : 'hidden'} lg:flex lg:col-span-4 xl:col-span-3 mobile-chat-box rounded-xl border border-white/10 bg-[#131c26] flex-col`}>
            <div className="p-3 border-b border-white/8 flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#7f8ea0] absolute top-1/2 -translate-y-1/2 start-3" />
                <input
                  value={contactSearch}
                  onChange={(e) => setContactSearch(e.target.value)}
                  placeholder={lang === 'ar' ? 'ابحث عن دولة أو ممثل...' : 'Search nation or envoy...'}
                  className="w-full rounded-lg border border-white/10 bg-[#0c1219] ps-9 pe-3 py-2 text-xs text-[#e6ebf0] placeholder-[#6f7f91] min-h-[40px]"
                />
              </div>
              <button
                onClick={() => setMobileShowContacts(false)}
                className="lg:hidden inline-flex items-center justify-center rounded-lg border border-white/12 p-2 text-[#b4c0cd] min-h-[40px] min-w-[40px]"
                aria-label={lang === 'ar' ? 'إغلاق القائمة' : 'Close list'}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-white/6">
              {filteredContacts.map((c) => {
                const rel = state.relations[player.id]?.[c.id] ?? 0;
                const cat = getRelationCategory(rel);
                const msgCount = state.chats.filter((m) => m.countryId === c.id).length;
                const active = c.id === target.id;
                return (
                  <button
                    key={c.id}
                    onClick={() => { setActiveCountryId(c.id); setShowTreatyComposer(false); setMobileShowContacts(false); }}
                    className={`w-full text-start px-3.5 py-3 flex items-center gap-3 transition min-h-[54px] ${
                      active ? 'bg-[#1c2a3a]' : 'hover:bg-white/4'
                    }`}
                  >
                    <span className="text-2xl shrink-0">{c.flag}</span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-[#f0f3f7] truncate">
                          {lang === 'ar' ? c.nameAr : c.nameEn}
                        </span>
                        <span className="text-[11px] font-semibold num shrink-0" style={{ color: RELATION_LABELS[cat].color }}>
                          {rel > 0 ? `+${rel}` : rel}
                        </span>
                      </div>
                      <div className="text-[10.5px] text-[#8e9dac] truncate mt-0.5 num">
                        {lang === 'ar' ? `بطالة ${c.economy.unemploymentPct}%` : `Unemp. ${c.economy.unemploymentPct}%`}
                        {' · '}
                        {lang === 'ar' ? c.representatives[0].nameAr : c.representatives[0].nameEn}
                        {msgCount > 0 ? ` · ${msgCount}` : ''}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Conversation workspace (compact box) */}
          <div className={`${mobileShowContacts ? 'hidden lg:flex' : 'flex'} lg:col-span-8 xl:col-span-9 mobile-chat-box rounded-xl border border-white/10 bg-[#131c26] flex-col`}>
            {/* Compact Conversation Header */}
            <div className="p-2.5 border-b border-white/8 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <button
                  onClick={() => setMobileShowContacts(true)}
                  className="lg:hidden inline-flex items-center justify-center rounded-lg border border-white/12 bg-[#0c1219] p-1.5 text-[#c9a24b] min-h-[36px] min-w-[36px] shrink-0"
                  aria-label={lang === 'ar' ? 'تغيير الدولة' : 'Switch country'}
                >
                  {lang === 'ar' ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
                </button>
                <div className="w-8 h-8 rounded-full bg-[#1f2e3f] border border-[#c9a24b]/40 flex items-center justify-center text-lg shrink-0">
                  {target.flag}
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                    <span className="text-xs sm:text-sm font-bold text-[#f5f7fa]">
                      {lang === 'ar' ? rep.nameAr : rep.nameEn}
                    </span>
                    <span className="text-[11px] font-medium" style={{ color: RELATION_LABELS[relCat].color }}>
                      ({relScore > 0 ? '+' : ''}{relScore})
                    </span>
                    <span className={`text-[10.5px] num font-semibold ${target.economy.unemploymentPct >= 15 ? 'text-[#f09b9b]' : 'text-[#98a6b5]'}`}>
                      · {lang === 'ar' ? `البطالة ${target.economy.unemploymentPct}%` : `Unemp. ${target.economy.unemploymentPct}%`}
                    </span>
                    {targetInfluence > 0 && (
                      <span className="text-[10.5px] font-semibold text-[#c9a24b] num">
                        · {lang === 'ar' ? `نفوذ ${targetInfluence}%` : `Infl. ${targetInfluence}%`}
                      </span>
                    )}
                  </div>
                  <p className="text-[10px] text-[#8e9dac] truncate">
                    {lang === 'ar' ? `${target.nameAr} · ${rep.titleAr}` : `${target.nameEn} · ${rep.titleEn}`}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <select
                  value={selectedRepRole}
                  onChange={(e) => setSelectedRepRole(e.target.value)}
                  className="rounded-lg border border-white/10 bg-[#0c1219] px-2 py-1 text-[11px] text-[#e6ebf0] min-h-[32px]"
                >
                  {target.representatives.map((r) => (
                    <option key={r.id} value={r.role}>
                      {ROLE_META[r.role][lang]}
                    </option>
                  ))}
                </select>
                <select
                  value={channel}
                  onChange={(e) => setChannel(e.target.value as ChatChannel)}
                  className="rounded-lg border border-white/10 bg-[#0c1219] px-2.5 py-1.5 text-xs text-[#e6ebf0] min-h-[36px]"
                >
                  {(Object.keys(CHANNEL_META) as ChatChannel[]).map((ch) => (
                    <option key={ch} value={ch}>{CHANNEL_META[ch][lang]}</option>
                  ))}
                </select>
                <button
                  onClick={() => setShowMemory((v) => !v)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs min-h-[36px] ${
                    showMemory ? 'border-[#c9a24b] text-[#e2c170] bg-[#c9a24b]/10' : 'border-white/12 text-[#b4c0cd] hover:bg-white/6'
                  }`}
                >
                  <Brain className="w-3.5 h-3.5" />
                  <span>{lang === 'ar' ? `الذاكرة (${countryMemory.length})` : `Memory (${countryMemory.length})`}</span>
                </button>
              </div>
            </div>

            {/* Archive search */}
            <div className="px-3.5 py-2 border-b border-white/6 flex items-center justify-between gap-3 bg-[#0f1620]">
              <input
                value={chatSearch}
                onChange={(e) => setChatSearch(e.target.value)}
                placeholder={lang === 'ar' ? 'بحث في أرشيف المحادثة...' : 'Search archive...'}
                className="flex-1 bg-transparent text-xs text-[#e6ebf0] placeholder-[#6f7f91] focus:outline-none"
              />
              <span className="text-[11px] text-[#7f8ea0] whitespace-nowrap">
                {activeTreatiesWithTarget.length > 0
                  ? (lang === 'ar' ? `${activeTreatiesWithTarget.length} معاهدة نشطة` : `${activeTreatiesWithTarget.length} active treaties`)
                  : (lang === 'ar' ? 'لا معاهدات نشطة' : 'No active treaties')}
              </span>
            </div>

            {/* Memory panel overlay */}
            {showMemory && (
              <div className="p-3.5 border-b border-[#c9a24b]/25 bg-[#101823] max-h-44 overflow-y-auto">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-semibold text-[#c9a24b]">
                    {lang === 'ar' ? 'الذاكرة الدبلوماسية المسجلة' : 'Persistent Diplomatic Memory'}
                  </span>
                  <button onClick={() => setShowMemory(false)} className="text-[#8e9dac] hover:text-white">
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                {countryMemory.length === 0 ? (
                  <p className="text-xs text-[#7f8ea0]">
                    {lang === 'ar' ? 'لا توجد ملاحظات مسجلة بعد مع هذه الدولة.' : 'No recorded memory entries yet.'}
                  </p>
                ) : (
                  <div className="space-y-1.5 text-xs">
                    {countryMemory.map((m) => (
                      <div key={m.id} className="flex items-start justify-between gap-2 text-[#b4c0cd]">
                        <span>{m.dateLabel} · {m.fact}</span>
                        <span className={`num shrink-0 ${m.impact >= 0 ? 'text-[#2ca372]' : 'text-[#cf4a4a]'}`}>
                          {m.impact >= 0 ? `+${m.impact}` : m.impact}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Compact Messages list */}
            <div className="flex-1 overflow-y-auto p-2.5 space-y-2 min-h-[160px]">
              {threadMessages.length === 0 ? (
                <div className="text-center py-4 text-xs text-[#7f8ea0]">
                  <p className="mb-2">
                    {lang === 'ar'
                      ? `ابدأ المحادثة مع ${rep.nameAr} (${target.nameAr}).`
                      : `Start a conversation with ${rep.nameEn} (${target.nameEn}).`}
                  </p>
                  <div className="flex flex-wrap justify-center gap-1.5">
                    {quickTemplates.map((tpl) => (
                      <button
                        key={tpl}
                        onClick={() => setDraft(tpl)}
                        className="rounded-lg border border-white/10 bg-[#0f1620] px-2.5 py-1.5 text-[11px] text-[#b4c0cd] hover:border-[#c9a24b]/50 hover:text-white transition"
                      >
                        {tpl}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                threadMessages.map((m) => {
                  const isPlayer = m.sender === 'player';
                  const attached = m.treatyAttachmentId
                    ? state.treaties.find((t) => t.id === m.treatyAttachmentId)
                    : undefined;
                  return (
                    <div key={m.id} className={`flex flex-col ${isPlayer ? 'items-start' : 'items-end'}`}>
                      <div
                        className={`max-w-[90%] rounded-xl px-3 py-2 text-xs leading-snug border ${
                          isPlayer
                            ? 'bg-[#1f2e3f] border-[#c9a24b]/30 text-[#f0f3f7]'
                            : m.channel === 'secret'
                            ? 'bg-[#211c2b] border-[#8b6cc9]/35 text-[#ece8f5]'
                            : m.channel === 'military_hotline'
                            ? 'bg-[#261a1a] border-[#cf4a4a]/35 text-[#f7e7e7]'
                            : m.channel === 'economic_forum'
                            ? 'bg-[#152420] border-[#2ca372]/35 text-[#e4f5ee]'
                            : m.channel === 'summit' || m.channel === 'press_conference'
                            ? 'bg-[#1e2119] border-[#c9a24b]/35 text-[#f5f2e6]'
                            : 'bg-[#0f1722] border-white/10 text-[#e6ebf0]'
                        }`}
                      >
                        <div className="text-[10px] text-[#8e9dac] mb-0.5">
                          {isPlayer ? (lang === 'ar' ? player.nameAr : player.nameEn) : (lang === 'ar' ? rep.nameAr : rep.nameEn)}
                          {' · '}{CHANNEL_META[m.channel][lang]}
                          {m.aiSource === 'gemini' ? ' · Gemini' : m.aiSource === 'local' ? (lang === 'ar' ? ' · محلي' : ' · Local') : ''}
                        </div>
                        <p>{m.text}</p>
                        {attached && (
                          <div className="mt-1.5 pt-1.5 border-t border-white/10 text-[10.5px] text-[#e2c170] flex items-center gap-1.5">
                            <ScrollText className="w-3 h-3 shrink-0" />
                            <span>
                              {lang === 'ar' ? attached.titleAr : attached.titleEn} · {attached.status}
                            </span>
                          </div>
                        )}
                        {m.agreedProposal && (() => {
                          const prop = m.agreedProposal;
                          const isExecuted = prop.status === 'executed';
                          const isArmsDeal = prop.kind === 'arms_deal';
                          const minRequiredNow = isArmsDeal
                            ? Number((prop.costB * (prop.costB >= 25 ? 0.15 : 0.2)).toFixed(2))
                            : prop.costB;
                          const afterTreasury = Number((player.economy.treasuryB - minRequiredNow).toFixed(2));
                          const canAfford = player.economy.treasuryB >= minRequiredNow;
                          return (
                            <div className="mt-2 rounded-lg border border-[#c9a24b]/45 bg-[#0c1219]/92 p-2.5 space-y-1.5">
                              <div className="flex items-start justify-between gap-2">
                                <div className="flex items-center gap-1 text-[11px] font-bold text-[#e2c170]">
                                  <Handshake className="w-3.5 h-3.5 shrink-0" />
                                  <span>{lang === 'ar' ? prop.titleAr : prop.titleEn}</span>
                                </div>
                                <span className={`text-[9.5px] font-bold px-1.5 py-0.5 rounded-full whitespace-nowrap ${
                                  isExecuted
                                    ? 'bg-[#2ca372]/20 text-[#6fe0b0]'
                                    : prop.status === 'insufficient_funds'
                                    ? 'bg-[#cf4a4a]/20 text-[#f2a0a0]'
                                    : 'bg-[#c9a24b]/20 text-[#e2c170]'
                                }`}>
                                  {isExecuted
                                    ? (lang === 'ar' ? 'نُفّذ' : 'Executed')
                                    : prop.status === 'insufficient_funds'
                                    ? (lang === 'ar' ? 'محظور / سيولة' : 'Blocked')
                                    : (lang === 'ar' ? 'جاهز للاعتماد' : 'Ready')}
                                </span>
                              </div>
                              <p className="text-[10px] text-[#b4c0cd] leading-snug">
                                {lang === 'ar' ? (prop.executionNoteAr ?? prop.summaryAr) : (prop.executionNoteEn ?? prop.summaryEn)}
                              </p>
                              {prop.itemizedInfra && prop.itemizedInfra.length > 0 && (
                                <div className="flex flex-wrap gap-1.5 text-[10px] text-[#f5dc93]">
                                  {prop.itemizedInfra.map((it, idx) => (
                                    <span key={`${it.type}_${idx}`} className="rounded bg-[#c9a24b]/15 border border-[#c9a24b]/30 px-1.5 py-0.5 num font-semibold">
                                      {it.qty} × {lang === 'ar' ? it.labelAr : it.labelEn}
                                    </span>
                                  ))}
                                </div>
                              )}
                              {(prop.exchangeTermsAr || prop.exchangeTermsEn) && (
                                <div className="text-[10px] text-[#6fe0b0] font-medium">
                                  {lang === 'ar' ? prop.exchangeTermsAr : prop.exchangeTermsEn}
                                </div>
                              )}
                              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 text-[10px] num text-[#c5d0dc] bg-[#131c26] rounded-md p-2">
                                <div>
                                  <div className="text-[9px] text-[#7f8ea0]">{lang === 'ar' ? 'القيمة' : 'Value'}</div>
                                  <div className="font-bold text-[#f0f3f7]">{formatMoneyB(prop.costB, lang)}</div>
                                </div>
                                {isArmsDeal && prop.paymentMode ? (
                                  <div>
                                    <div className="text-[9px] text-[#7f8ea0]">{lang === 'ar' ? 'السداد' : 'Terms'}</div>
                                    <div className="font-bold text-[#e2c170]">
                                      {prop.paymentMode === 'installments'
                                        ? (lang === 'ar'
                                            ? `مقدم ${formatMoneyB(prop.downPaymentB ?? 0, lang)}`
                                            : `${formatMoneyB(prop.downPaymentB ?? 0, lang)} down`)
                                        : (lang === 'ar' ? 'كامل' : 'Cash')}
                                    </div>
                                  </div>
                                ) : prop.annualBenefitB > 0 ? (
                                  <div>
                                    <div className="text-[9px] text-[#7f8ea0]">{lang === 'ar' ? 'العائد' : 'Yield'}</div>
                                    <div className="font-bold text-[#2ca372]">+{formatMoneyB(prop.annualBenefitB, lang)}/yr</div>
                                  </div>
                                ) : null}
                                <div>
                                  <div className="text-[9px] text-[#7f8ea0]">{lang === 'ar' ? 'المدة' : 'Duration'}</div>
                                  <div className="font-bold text-[#e6ebf0]">
                                    {prop.durationDays
                                      ? `${prop.durationDays} ${lang === 'ar' ? 'يوم' : 'days'}`
                                      : `${prop.durationMonths} ${lang === 'ar' ? 'شهر' : 'mo'}`}
                                  </div>
                                </div>
                              </div>

                              {isArmsDeal && (prop.ammoAdded || prop.maintenanceCreditB || prop.deliveryDateLabel) && (
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[10.5px] bg-[#101822] border border-white/10 rounded-lg p-2.5">
                                  {prop.ammoAdded ? (
                                    <div>
                                      <div className="text-[9.5px] text-[#7f8ea0]">{lang === 'ar' ? 'الذخائر المضافة' : 'Ammunition Added'}</div>
                                      <div className="num font-bold text-[#6fe0b0]">+{prop.ammoAdded.toLocaleString()}</div>
                                    </div>
                                  ) : null}
                                  {prop.maintenanceCreditB ? (
                                    <div>
                                      <div className="text-[9.5px] text-[#7f8ea0]">{lang === 'ar' ? 'رصيد صيانة وتطوير' : 'Maintenance Credit'}</div>
                                      <div className="num font-bold text-[#60b6e8]">+{formatMoneyB(prop.maintenanceCreditB, lang)}</div>
                                    </div>
                                  ) : null}
                                  {prop.deliveryDateLabel ? (
                                    <div>
                                      <div className="text-[9.5px] text-[#7f8ea0]">{lang === 'ar' ? 'موعد التسليم المحدد' : 'Scheduled Delivery'}</div>
                                      <div className="font-bold text-[#e2c170]">{prop.deliveryDateLabel}</div>
                                    </div>
                                  ) : null}
                                </div>
                              )}

                              {prop.kind === 'joint_project' && (prop.annualProfitPct || (prop.investmentSectors && prop.investmentSectors.length > 0)) && (
                                <div className="rounded-lg border border-[#2ca372]/35 bg-[#101822] p-2.5 space-y-1.5">
                                  <div className="flex items-center justify-between text-[10.5px] font-bold text-[#6fe0b0]">
                                    <span>{lang === 'ar' ? 'توزيع الاستثمار السيادي والأرباح' : 'Sovereign Investment Allocation'}</span>
                                    {prop.annualProfitPct ? (
                                      <span className="num">{prop.annualProfitPct}% {lang === 'ar' ? 'سنوياً' : '/yr'}</span>
                                    ) : null}
                                  </div>
                                  {prop.investmentSectors && prop.investmentSectors.length > 0 && (
                                    <div className="divide-y divide-white/5">
                                      {prop.investmentSectors.map((sec, idx) => (
                                        <div key={`${sec.sector}_${idx}`} className="py-1 flex items-center justify-between text-[10.5px]">
                                          <span className="text-[#dce3ea]">{lang === 'ar' ? sec.labelAr : sec.labelEn}</span>
                                          <span className="num font-bold text-[#e2c170]">{formatMoneyB(sec.amountB, lang)}</span>
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                  {prop.annualProfitPct ? (
                                    <div className="text-[10px] text-[#8e9dac] num">
                                      {lang === 'ar'
                                        ? `عائد شهري متوقع يُودع تلقائياً: ~${formatMoneyB((prop.costB * (prop.annualProfitPct / 100)) / 12, lang)}/شهر`
                                        : `Est. monthly dividend: ~${formatMoneyB((prop.costB * (prop.annualProfitPct / 100)) / 12, lang)}/mo`}
                                    </div>
                                  ) : null}
                                </div>
                              )}

                              {isArmsDeal && prop.diversifiedItems && prop.diversifiedItems.length > 0 && (
                                <div className="rounded-lg border border-white/10 bg-[#101822] p-2.5 space-y-1.5">
                                  <div className="flex items-center justify-between text-[10.5px] font-bold text-[#e2c170]">
                                    <span>
                                      {lang === 'ar'
                                        ? `توزيع الأسلحة المتنوعة (${prop.diversifiedItems.length} منظومات)`
                                        : `Diversified Weapons Package (${prop.diversifiedItems.length} lines)`}
                                    </span>
                                    <span className="num text-[#7f8ea0]">
                                      {prop.diversifiedItems.reduce((s, i) => s + i.quantity, 0)} {lang === 'ar' ? 'وحدة' : 'units'}
                                    </span>
                                  </div>
                                  <div className="max-h-44 overflow-y-auto divide-y divide-white/5">
                                    {prop.diversifiedItems.map((item, idx) => (
                                      <div key={`${item.equipmentId}_${idx}`} className="py-1.5 flex items-center justify-between gap-2 text-[10.5px]">
                                        <div className="min-w-0">
                                          <div className="font-semibold text-[#eef2f6] truncate">
                                            {item.quantity} × {item.name}
                                          </div>
                                          <div className="text-[9.5px] text-[#8e9dac]">
                                            {lang === 'ar' ? item.categoryAr : item.categoryEn} · {lang === 'ar' ? `تسليم ${item.leadMonths} ش` : `${item.leadMonths}m lead`}
                                          </div>
                                        </div>
                                        <div className="num font-bold text-[#c9a24b] shrink-0">
                                          {item.totalCostM >= 1000
                                            ? formatMoneyB(item.totalCostM / 1000, lang)
                                            : `$${Math.round(item.totalCostM)}M`}
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )}

                              {!isExecuted ? (
                                <div className="space-y-1.5">
                                  <div className="text-[10.5px] num text-[#98a6b5] flex items-center justify-between">
                                    <span>
                                      {isArmsDeal && player.economy.treasuryB < prop.costB
                                        ? (lang === 'ar' ? 'المقدم المطلوب الآن:' : 'Down Payment Due:')
                                        : (lang === 'ar' ? 'الخزينة قبل ← بعد:' : 'Treasury Before → After:')}
                                    </span>
                                    <span className={afterTreasury < 0 ? 'text-[#cf4a4a] font-bold' : 'text-[#c9a24b] font-semibold'}>
                                      {formatMoneyB(player.economy.treasuryB, lang)} → {formatMoneyB(Math.max(0, afterTreasury), lang)}
                                    </span>
                                  </div>
                                  <button
                                    onClick={() => handleExecuteProposal(m.id, prop)}
                                    disabled={!canAfford}
                                    className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#c9a24b] px-2.5 py-2 text-[11px] font-bold text-[#0c1219] hover:bg-[#e2c170] disabled:opacity-40 min-h-[36px] active:scale-[0.98] transition"
                                  >
                                    <Rocket className="w-3.5 h-3.5" />
                                    <span>
                                      {canAfford
                                        ? (isArmsDeal
                                            ? (lang === 'ar' ? 'تفعيل الصفقة الآن' : 'Activate Deal')
                                            : (lang === 'ar' ? 'اعتماد وتنفيذ فوري' : 'Approve & Launch'))
                                        : (lang === 'ar' ? `يتطلب ${formatMoneyB(minRequiredNow, lang)}` : `Need ${formatMoneyB(minRequiredNow, lang)}`)}
                                    </span>
                                  </button>
                                </div>
                              ) : (
                                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#6fe0b0]">
                                  <Check className="w-4 h-4 shrink-0" />
                                  <span>
                                    {lang === 'ar'
                                      ? `بدأ التنفيذ الفعلي: ${m.createdEntityLabel ?? prop.titleAr}`
                                      : `Execution started: ${m.createdEntityLabel ?? prop.titleEn}`}
                                  </span>
                                </div>
                              )}
                            </div>
                          );
                        })()}
                      </div>
                      <span className="text-[10px] text-[#6f7f91] mt-1 num px-1">{m.timestamp}</span>
                    </div>
                  );
                })
              )}
              {sending && (
                <div className="text-xs text-[#c9a24b] text-end">
                  {lang === 'ar' ? `جاري انتظار رد ${rep.nameAr}...` : `Awaiting response from ${rep.nameEn}...`}
                </div>
              )}
              <div ref={scrollEndRef} />
            </div>

            {/* Inline treaty proposal composer */}
            {showTreatyComposer && (
              <div className="border-t border-[#c9a24b]/35 bg-[#0f1620] p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#e2c170]">
                    {lang === 'ar' ? `تقديم مسودة معاهدة إلى ${target.nameAr}` : `Attach Treaty Proposal to ${target.nameEn}`}
                  </span>
                  <button onClick={() => setShowTreatyComposer(false)} className="text-[#8e9dac] hover:text-white">
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="grid sm:grid-cols-3 gap-3">
                  <div>
                    <label className="text-[11px] text-[#8e9dac] block mb-1">{lang === 'ar' ? 'نوع الاتفاقية' : 'Treaty Type'}</label>
                    <select
                      value={treatyType}
                      onChange={(e) => {
                        const t = e.target.value as TreatyType;
                        setTreatyType(t);
                        setTreatyYears(TREATY_META[t].defaultYears);
                      }}
                      className="w-full rounded-lg border border-white/10 bg-[#131c26] px-2.5 py-2 text-xs text-[#e6ebf0]"
                    >
                      {(Object.keys(TREATY_META) as TreatyType[]).map((k) => (
                        <option key={k} value={k}>{TREATY_META[k][lang]}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] text-[#8e9dac] block mb-1">{lang === 'ar' ? 'مساهمة مالية سنوية ($B)' : 'Annual Obligation ($B)'}</label>
                    <input
                      type="number"
                      step="0.2"
                      value={treatyObligation}
                      onChange={(e) => setTreatyObligation(Number(e.target.value))}
                      className="w-full rounded-lg border border-white/10 bg-[#131c26] px-2.5 py-2 text-xs text-[#e6ebf0] num"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-[#8e9dac] block mb-1">{lang === 'ar' ? 'المدة (سنوات)' : 'Duration (years)'}</label>
                    <input
                      type="number"
                      min={1}
                      max={20}
                      value={treatyYears}
                      onChange={(e) => setTreatyYears(Number(e.target.value))}
                      className="w-full rounded-lg border border-white/10 bg-[#131c26] px-2.5 py-2 text-xs text-[#e6ebf0] num"
                    />
                  </div>
                </div>
                <input
                  value={treatyTerms}
                  onChange={(e) => setTreatyTerms(e.target.value)}
                  placeholder={lang === 'ar' ? 'شروط وبنود إضافية (اختياري)...' : 'Additional clauses or terms (optional)...'}
                  className="w-full rounded-lg border border-white/10 bg-[#131c26] px-3 py-2 text-xs text-[#e6ebf0]"
                />
                <button
                  onClick={handleSubmitTreaty}
                  disabled={sending}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#c9a24b] px-4 py-2 text-xs font-bold text-[#0c1219] hover:bg-[#e2c170] min-h-[40px]"
                >
                  <FileSignature className="w-4 h-4" />
                  <span>{lang === 'ar' ? 'إرسال المسودة للتفاوض' : 'Send Treaty Draft'}</span>
                </button>
              </div>
            )}

            {/* Quick realistic negotiation chips */}
            <div className="no-scrollbar px-2.5 sm:px-3 pt-2 pb-1 border-t border-white/8 flex items-center gap-1.5 overflow-x-auto bg-[#0f1620]">
              {negotiationChips.map((chip) => (
                <button
                  key={chip.label}
                  onClick={() => setDraft(chip.text)}
                  className="rounded-lg border border-white/10 bg-[#131c26] px-2.5 py-1.5 text-[11px] font-medium text-[#c5d0dc] hover:border-[#c9a24b]/60 hover:text-[#f2d080] whitespace-nowrap min-h-[34px] shrink-0 active:scale-[0.97] transition"
                >
                  {chip.label}
                </button>
              ))}
            </div>

            {/* Input composer */}
            <div className="p-3 pt-2 flex items-end gap-2">
              <button
                onClick={() => setShowTreatyComposer((v) => !v)}
                aria-label={lang === 'ar' ? 'إرفاق معاهدة' : 'Attach treaty'}
                className="p-2.5 rounded-lg border border-white/12 text-[#c9a24b] hover:bg-white/6 min-h-[44px] min-w-[44px] flex items-center justify-center shrink-0"
              >
                <FileSignature className="w-4 h-4" />
              </button>
              <textarea
                rows={1}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void sendMessage();
                  }
                }}
                placeholder={lang === 'ar' ? `اكتب رسالتك الدبلوماسية إلى ${rep.nameAr}...` : `Write diplomatic message to ${rep.nameEn}...`}
                className="flex-1 rounded-lg border border-white/10 bg-[#0c1219] px-3.5 py-2.5 text-sm text-[#e6ebf0] placeholder-[#6f7f91] resize-none min-h-[44px]"
              />
              <button
                onClick={() => void sendMessage()}
                disabled={sending || !draft.trim()}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#c9a24b] px-4 py-2.5 text-sm font-bold text-[#0c1219] hover:bg-[#e2c170] disabled:opacity-45 min-h-[44px] shrink-0"
              >
                <Send className="w-4 h-4" />
                <span className="hidden sm:inline">{lang === 'ar' ? 'إرسال' : 'Send'}</span>
              </button>
            </div>
          </div>
          </div>
        </div>
      )}

      {/* TAB 1B: POLITICAL, ECONOMIC & SECURITY TENSIONS + OIL/GAS/RESOURCES */}
      {tab === 'tensions' && (
        <div className="space-y-4">
          {actionNotice && (
            <div className={`flex items-center justify-between gap-2 rounded-xl border px-4 py-2.5 text-xs ${actionNotice.ok ? 'border-[#2ca372]/45 bg-[#2ca372]/12 text-[#80ebc0]' : 'border-[#cf4a4a]/45 bg-[#cf4a4a]/12 text-[#f2a0a0]'}`}>
              <span>{actionNotice.text}</span>
              <button onClick={() => setActionNotice(null)} className="px-1.5 text-[#c5d0dc] hover:text-white">×</button>
            </div>
          )}

          {/* Active Tensions List */}
          <div className="rounded-xl border border-white/10 bg-[#131c26] p-3.5 sm:p-5 space-y-3 sm:space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-[#f5f7fa] flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-[#d6942a]" />
                  <span>{lang === 'ar' ? `التوترات السياسية والاقتصادية والأمنية (${openTensionsCount} نشط)` : `Political, Economic & Security Tensions (${openTensionsCount} open)`}</span>
                </h2>
                <p className="text-xs text-[#8e9dac] mt-0.5">
                  {lang === 'ar'
                    ? 'اختر حل كل توتر سلمياً عبر الحوار أو الوساطة أو التسوية المالية، أو فرض ردع عسكري.'
                    : 'Resolve disputes peacefully via dialogue, mediation, or settlement — or apply military deterrence.'}
                </p>
              </div>
            </div>

            {tensionsList.length === 0 ? (
              <p className="text-xs text-[#8e9dac] py-4">
                {lang === 'ar' ? 'لا توجد توترات نشطة حالياً.' : 'No active tensions at the moment.'}
              </p>
            ) : (
              <div className="grid md:grid-cols-2 gap-3">
                {tensionsList.map((ten) => {
                  const otherId = ten.parties.find((p) => p !== player.id) ?? ten.parties[0];
                  const other = state.countries[otherId];
                  const infl = other ? getInfluenceScore(state, player.id, other.id) : 0;
                  const catLabel =
                    ten.category === 'economic'
                      ? (lang === 'ar' ? 'اقتصادي وموارد' : 'Economic')
                      : ten.category === 'security'
                      ? (lang === 'ar' ? 'أمني وحدودي' : 'Security')
                      : (lang === 'ar' ? 'سياسي ودبلوماسي' : 'Political');
                  const sevColor =
                    ten.severity === 'critical' ? 'text-[#cf4a4a]' : ten.severity === 'elevated' ? 'text-[#d6942a]' : 'text-[#60b6e8]';
                  const runResolve = (mode: 'dialogue' | 'concession' | 'mediation' | 'deterrence') => {
                    const res = resolveTension(state, ten.id, mode);
                    playSound(res.ok ? (mode === 'deterrence' ? 'radar' : 'peace') : 'error');
                    if (res.ok) onUpdateState(() => res.state);
                    setActionNotice({ ok: res.ok, text: lang === 'ar' ? res.msgAr : res.msgEn });
                  };

                  return (
                    <div key={ten.id} className="rounded-xl border border-white/10 bg-[#0f1722] p-4 flex flex-col gap-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-[#f0f3f7]">{lang === 'ar' ? ten.titleAr : ten.titleEn}</div>
                          <div className="text-[11px] text-[#98a6b5] mt-0.5 flex flex-wrap items-center gap-1.5">
                            <span>{other?.flag} {lang === 'ar' ? other?.nameAr : other?.nameEn}</span>
                            <span>·</span>
                            <span className={sevColor}>{catLabel}</span>
                            {ten.resourceKey && (
                              <>
                                <span>·</span>
                                <span className="text-[#c9a24b]">{RESOURCE_META[ten.resourceKey][lang]}</span>
                              </>
                            )}
                            {infl > 0 && (
                              <>
                                <span>·</span>
                                <span className="text-[#6fe0b0] num">{lang === 'ar' ? `نفوذ ${infl}%` : `Infl. ${infl}%`}</span>
                              </>
                            )}
                          </div>
                        </div>
                        <span className={`text-[11px] font-semibold whitespace-nowrap ${
                          ten.status === 'open' ? 'text-[#d6942a]'
                          : ten.status === 'resolved_peaceful' ? 'text-[#2ca372]'
                          : 'text-[#cf4a4a]'
                        }`}>
                          {ten.status === 'open'
                            ? (lang === 'ar' ? 'مفتوح' : 'Open')
                            : ten.status === 'resolved_peaceful'
                            ? (lang === 'ar' ? 'حُل سلمياً' : 'Peaceful')
                            : (lang === 'ar' ? 'ردع عسكري' : 'Deterrence')}
                        </span>
                      </div>

                      <p className="text-xs text-[#b4c0cd] leading-relaxed">{lang === 'ar' ? ten.detailAr : ten.detailEn}</p>

                      {ten.status === 'open' ? (
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1">
                          <button
                            onClick={() => runResolve('dialogue')}
                            className="rounded-lg bg-[#2ca372] px-2.5 py-2 text-[11px] font-bold text-[#07120d] hover:bg-[#38bd87] min-h-[40px]"
                          >
                            {lang === 'ar' ? 'حوار سلمي' : 'Dialogue'}
                          </button>
                          <button
                            onClick={() => runResolve('mediation')}
                            className="rounded-lg border border-[#c9a24b]/50 px-2.5 py-2 text-[11px] font-semibold text-[#e2c170] hover:bg-[#c9a24b]/10 min-h-[40px]"
                          >
                            {lang === 'ar' ? 'وساطة' : 'Mediation'}
                          </button>
                          <button
                            onClick={() => runResolve('concession')}
                            className="rounded-lg border border-white/15 px-2.5 py-2 text-[11px] font-semibold text-[#dce3ea] hover:bg-white/6 min-h-[40px]"
                          >
                            {lang === 'ar' ? `تسوية $${ten.category === 'economic' ? '1.5' : '1'}B` : `Settle $${ten.category === 'economic' ? '1.5' : '1'}B`}
                          </button>
                          <button
                            onClick={() => runResolve('deterrence')}
                            className="inline-flex items-center justify-center gap-1 rounded-lg border border-[#cf4a4a]/45 px-2.5 py-2 text-[11px] font-semibold text-[#f2a0a0] hover:bg-[#cf4a4a]/10 min-h-[40px]"
                          >
                            <Swords className="w-3.5 h-3.5" />
                            <span>{lang === 'ar' ? 'ردع عسكري' : 'Deterrence'}</span>
                          </button>
                          {other && (
                            <button
                              onClick={() => {
                                setActiveCountryId(other.id);
                                setChannel('mediation');
                                setDraft(lang === 'ar' ? `نرغب في حوار مباشر وعاجل لحل "${ten.titleAr}" بطرق سلمية.` : `We request urgent direct dialogue to peacefully resolve "${ten.titleEn}".`);
                                setTab('chat');
                              }}
                              className="col-span-1 sm:col-span-2 rounded-lg border border-white/15 px-2.5 py-2 text-[11px] font-semibold text-[#98c8f5] hover:bg-white/6 min-h-[40px]"
                            >
                              {lang === 'ar' ? 'مراسلة القائد لحل الخلاف' : 'Message Leader'}
                            </button>
                          )}
                        </div>
                      ) : (
                        <div className="text-[11px] text-[#6fe0b0] pt-1">
                          {lang === 'ar' ? ten.resolutionNoteAr : ten.resolutionNoteEn}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Oil, Gas & Critical Resources Bilateral Snapshot */}
          <div className="rounded-xl border border-white/10 bg-[#131c26] p-3.5 sm:p-5 space-y-3 sm:space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-[#f5f7fa] flex items-center gap-2">
                  <Droplets className="w-4 h-4 text-[#58a6c9]" />
                  <span>{lang === 'ar' ? 'النفط والغاز والموارد الطبيعية الاستراتيجية' : 'Oil, Gas & Strategic Natural Resources'}</span>
                </h2>
                <p className="text-xs text-[#8e9dac] mt-0.5">
                  {lang === 'ar'
                    ? `مقارنة سريعة بين ${player.nameAr} و${target.nameAr} لتحديد فرص التوريد أو النفوذ.`
                    : `Quick bilateral balance comparing ${player.nameEn} vs ${target.nameEn} for supply agreements.`}
                </p>
              </div>
              <select
                value={activeCountryId}
                onChange={(e) => setActiveCountryId(e.target.value)}
                className="rounded-lg border border-white/10 bg-[#0c1219] px-3 py-2 text-xs text-[#e6ebf0] min-h-[40px]"
              >
                {otherCountries.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.flag} {lang === 'ar' ? c.nameAr : c.nameEn}
                  </option>
                ))}
              </select>
            </div>

            {targetInfluence > 0 && (
              <div className="rounded-lg border border-[#c9a24b]/35 bg-[#c9a24b]/10 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="flex items-center gap-1.5 text-[#f2d080] font-semibold">
                  <TrendingUp className="w-4 h-4" />
                  <span>
                    {lang === 'ar'
                      ? `نفوذك السياسي والاقتصادي لدى ${target.nameAr}: ${targetInfluence}%`
                      : `Political & Economic Influence in ${target.nameEn}: ${targetInfluence}%`}
                  </span>
                </span>
                <span className="text-[#dce3ea] num">
                  {lang === 'ar'
                    ? `إجمالي التمويل: ${formatMoneyB(targetFundingB, lang)} (يؤثر في تصويت الأمم المتحدة والجامعة العربية)`
                    : `Total Funding: ${formatMoneyB(targetFundingB, lang)} (boosts UN & Arab League vote alignment)`}
                </span>
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-start border-collapse min-w-[520px]">
                <thead>
                  <tr className="border-b border-white/10 text-[#8e9dac]">
                    <th className="py-2 px-3 text-start">{lang === 'ar' ? 'المورد' : 'Resource'}</th>
                    <th className="py-2 px-3 text-start">{player.flag} {lang === 'ar' ? 'فائضك / عجزك' : 'Your Balance'}</th>
                    <th className="py-2 px-3 text-start">{target.flag} {lang === 'ar' ? `${target.nameAr} (إنتاج/فائض)` : `${target.nameEn} Balance`}</th>
                    <th className="py-2 px-3 text-end">{lang === 'ar' ? 'اتفاقية' : 'Action'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/6">
                  {strategicKeys.map((rk) => {
                    const pr = player.resources[rk];
                    const tr = target.resources[rk];
                    const pBal = pr ? Math.round(pr.production - pr.consumption) : 0;
                    const tBal = tr ? Math.round(tr.production - tr.consumption) : 0;
                    return (
                      <tr key={rk} className="hover:bg-white/4">
                        <td className="py-2.5 px-3 font-semibold text-[#f0f3f7]">{RESOURCE_META[rk][lang]}</td>
                        <td className={`py-2.5 px-3 num font-semibold ${pBal >= 0 ? 'text-[#6fe0b0]' : 'text-[#f2a0a0]'}`}>
                          {pBal >= 0 ? `+${pBal}` : pBal} ({pr?.production ?? 0}/{pr?.consumption ?? 0})
                        </td>
                        <td className={`py-2.5 px-3 num font-semibold ${tBal >= 0 ? 'text-[#6fe0b0]' : 'text-[#f2a0a0]'}`}>
                          {tBal >= 0 ? `+${tBal}` : tBal} ({tr?.production ?? 0}/{tr?.consumption ?? 0})
                        </td>
                        <td className="py-2.5 px-3 text-end">
                          <button
                            onClick={() => {
                              setChannel('economic_forum');
                              setDraft(
                                lang === 'ar'
                                  ? `نقترح توقيع اتفاقية توريد استراتيجية لمورد ${RESOURCE_META[rk].ar} بين ${player.nameAr} و${target.nameAr}.`
                                  : `We propose a strategic ${RESOURCE_META[rk].en} supply agreement between ${player.nameEn} and ${target.nameEn}.`
                              );
                              setTab('chat');
                            }}
                            className="rounded-md border border-[#c9a24b]/40 px-2.5 py-1 text-[11px] font-medium text-[#e2c170] hover:bg-[#c9a24b]/10 min-h-[32px]"
                          >
                            {lang === 'ar' ? 'تفاوض' : 'Negotiate'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 1C: ALLY DEFENSE CRISES (WARS, REVOLUTIONS, TERRORISM) */}
      {tab === 'crises' && (
        <div className="space-y-4">
          {actionNotice && (
            <div className={`flex items-center justify-between gap-2 rounded-xl border px-4 py-2.5 text-xs ${actionNotice.ok ? 'border-[#2ca372]/45 bg-[#2ca372]/12 text-[#80ebc0]' : 'border-[#cf4a4a]/45 bg-[#cf4a4a]/12 text-[#f2a0a0]'}`}>
              <span>{actionNotice.text}</span>
              <button onClick={() => setActionNotice(null)} className="px-1.5 text-[#c5d0dc] hover:text-white">×</button>
            </div>
          )}

          <div className="rounded-xl border border-white/10 bg-[#131c26] p-3.5 sm:p-5 space-y-4">
            <div>
              <h2 className="text-base font-bold text-[#f5f7fa] flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#c9a24b]" />
                <span>{lang === 'ar' ? `الدفاع عن الحلفاء والأزمات النشطة (${activeCrisesCount})` : `Ally Defense & Active Crises (${activeCrisesCount})`}</span>
              </h2>
              <p className="text-xs text-[#8e9dac] mt-0.5">
                {lang === 'ar'
                  ? 'ادعم الدول التي تواجه حروباً أو ثورات أو إرهاباً بالسلاح والإمدادات والإسعافات الطبية لتعزيز النفوذ والعلاقات.'
                  : 'Back nations facing war, revolution, or terrorism with weapons, logistics supplies, medical rescue, or joint defense forces.'}
              </p>
            </div>

            <div className="grid md:grid-cols-2 gap-3">
              {crisesList.map((cr) => {
                const ct = state.countries[cr.countryId];
                const kindLabel =
                  cr.kind === 'war'
                    ? (lang === 'ar' ? 'حرب نشطة' : 'War')
                    : cr.kind === 'terrorism'
                    ? (lang === 'ar' ? 'هجمات إرهابية' : 'Terrorism')
                    : (lang === 'ar' ? 'ثورة واضطرابات' : 'Revolution');
                const sendAid = (mode: 'weapons' | 'supplies' | 'medical' | 'joint_force') => {
                  const res = sendCrisisDefenseAid(state, cr.id, mode);
                  playSound(res.ok ? (mode === 'medical' ? 'peace' : 'arms_order') : 'error');
                  if (res.ok) onUpdateState(() => res.state);
                  setActionNotice({ ok: res.ok, text: lang === 'ar' ? res.msgAr : res.msgEn });
                };
                return (
                  <div key={cr.id} className="rounded-xl border border-white/10 bg-[#0f1722] p-3.5 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-[#f0f3f7]">{lang === 'ar' ? cr.titleAr : cr.titleEn}</div>
                        <div className="text-[11px] text-[#98a6b5] mt-0.5">
                          {ct?.flag} {lang === 'ar' ? ct?.nameAr : ct?.nameEn} · {kindLabel} · {cr.dateLabel}
                        </div>
                      </div>
                      <span className={`text-xs font-bold num shrink-0 ${cr.status === 'active' ? 'text-[#f09b9b]' : 'text-[#6fe0b0]'}`}>
                        {cr.status === 'active' ? `${cr.severity}%` : (lang === 'ar' ? 'مستقرة' : 'Stabilized')}
                      </span>
                    </div>
                    <p className="text-xs text-[#b4c0cd] leading-snug">{lang === 'ar' ? cr.detailAr : cr.detailEn}</p>
                    <div className="h-1.5 w-full rounded-full bg-white/8 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${cr.status === 'active' ? 'bg-[#cf4a4a]' : 'bg-[#2ca372]'}`}
                        style={{ width: `${cr.status === 'active' ? cr.severity : 100}%` }}
                      />
                    </div>
                    {cr.status === 'active' ? (
                      <div className="grid grid-cols-2 gap-1.5 pt-1">
                        <button
                          onClick={() => sendAid('weapons')}
                          className="rounded-lg border border-[#cf4a4a]/45 bg-[#cf4a4a]/15 px-2 py-2 text-[11px] font-bold text-[#ffd1d1] hover:bg-[#cf4a4a]/25 min-h-[38px]"
                        >
                          {lang === 'ar' ? 'أسلحة ودفاع ($1.2B)' : 'Weapons ($1.2B)'}
                        </button>
                        <button
                          onClick={() => sendAid('supplies')}
                          className="inline-flex items-center justify-center gap-1 rounded-lg border border-[#c9a24b]/45 bg-[#c9a24b]/15 px-2 py-2 text-[11px] font-bold text-[#f5dc93] hover:bg-[#c9a24b]/25 min-h-[38px]"
                        >
                          <PackageCheck className="w-3.5 h-3.5 shrink-0" />
                          <span>{lang === 'ar' ? 'إمدادات ($0.55B)' : 'Supplies ($0.55B)'}</span>
                        </button>
                        <button
                          onClick={() => sendAid('medical')}
                          className="inline-flex items-center justify-center gap-1 rounded-lg border border-[#2ca372]/45 bg-[#2ca372]/15 px-2 py-2 text-[11px] font-bold text-[#8ef0c7] hover:bg-[#2ca372]/25 min-h-[38px]"
                        >
                          <HeartPulse className="w-3.5 h-3.5 shrink-0" />
                          <span>{lang === 'ar' ? 'إسعافات ($0.35B)' : 'Medical ($0.35B)'}</span>
                        </button>
                        <button
                          onClick={() => sendAid('joint_force')}
                          className="rounded-lg bg-[#c9a24b] px-2 py-2 text-[11px] font-bold text-[#0c1219] hover:bg-[#e2c170] min-h-[38px]"
                        >
                          {lang === 'ar' ? 'قوة مشتركة ($2.4B)' : 'Joint Force ($2.4B)'}
                        </button>
                      </div>
                    ) : (
                      <div className="text-[11px] font-semibold text-[#6fe0b0]">
                        {lang === 'ar' ? cr.resolutionNoteAr : cr.resolutionNoteEn}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB 1D: PEACEFUL & MILITARY NUCLEAR AGREEMENTS */}
      {tab === 'nuclear' && (
        <div className="space-y-4">
          {actionNotice && (
            <div className={`flex items-center justify-between gap-2 rounded-xl border px-4 py-2.5 text-xs ${actionNotice.ok ? 'border-[#2ca372]/45 bg-[#2ca372]/12 text-[#80ebc0]' : 'border-[#cf4a4a]/45 bg-[#cf4a4a]/12 text-[#f2a0a0]'}`}>
              <span>{actionNotice.text}</span>
              <button onClick={() => setActionNotice(null)} className="px-1.5 text-[#c5d0dc] hover:text-white">×</button>
            </div>
          )}

          <div className="grid lg:grid-cols-12 gap-4">
            <div className="lg:col-span-5 rounded-xl border border-white/10 bg-[#131c26] p-4 space-y-3">
              <h2 className="text-base font-bold text-[#f5f7fa] flex items-center gap-2">
                <Atom className="w-4 h-4 text-[#58a6c9]" />
                <span>{lang === 'ar' ? 'إبرام اتفاق نووي ثنائي' : 'Forge Nuclear Agreement'}</span>
              </h2>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-lg bg-[#0c1219] border border-white/8 p-2.5">
                  <div className="text-[10px] text-[#7f8ea0]">{player.flag} {lang === 'ar' ? 'برنامجك' : 'Your Status'}</div>
                  <div className="font-bold text-[#f0f3f7] mt-0.5">
                    {getCountryNuclearInfo(player).status === 'military'
                      ? (lang === 'ar' ? 'عسكري' : 'Military')
                      : getCountryNuclearInfo(player).status === 'peaceful'
                      ? (lang === 'ar' ? 'سلمي' : 'Peaceful')
                      : (lang === 'ar' ? 'غير متوفر' : 'None')}
                    {' · '}<span className="num text-[#58a6c9]">{getCountryNuclearInfo(player).enrichmentPct}%</span>
                  </div>
                </div>
                <div className="rounded-lg bg-[#0c1219] border border-white/8 p-2.5">
                  <div className="text-[10px] text-[#7f8ea0]">{target.flag} {lang === 'ar' ? target.nameAr : target.nameEn}</div>
                  <div className="font-bold text-[#f0f3f7] mt-0.5">
                    {getCountryNuclearInfo(target).status === 'military'
                      ? (lang === 'ar' ? 'عسكري' : 'Military')
                      : getCountryNuclearInfo(target).status === 'peaceful'
                      ? (lang === 'ar' ? 'سلمي' : 'Peaceful')
                      : (lang === 'ar' ? 'غير متوفر' : 'None')}
                    {' · '}<span className="num text-[#58a6c9]">{getCountryNuclearInfo(target).enrichmentPct}%</span>
                  </div>
                </div>
              </div>

              <div className="space-y-2.5 text-xs">
                <div>
                  <label className="text-[#8e9dac] block mb-1">{lang === 'ar' ? 'الدولة الشريكة' : 'Partner Nation'}</label>
                  <select
                    value={activeCountryId}
                    onChange={(e) => setActiveCountryId(e.target.value)}
                    className="w-full rounded-lg border border-white/10 bg-[#0c1219] px-3 py-2 text-xs text-[#e6ebf0]"
                  >
                    {otherCountries.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.flag} {lang === 'ar' ? c.nameAr : c.nameEn} ({(state.relations[player.id]?.[c.id] ?? 0) >= 0 ? '+' : ''}{state.relations[player.id]?.[c.id] ?? 0})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => { setNucMode('peaceful'); setNucInvB(Math.max(2, nucInvB)); }}
                    className={`rounded-lg border py-2 text-xs font-bold min-h-[38px] ${
                      nucMode === 'peaceful' ? 'border-[#58a6c9] bg-[#58a6c9]/20 text-[#b4e4fa]' : 'border-white/10 text-[#98a6b5]'
                    }`}
                  >
                    {lang === 'ar' ? 'نووي سلمي (42 يوم)' : 'Peaceful (42d)'}
                  </button>
                  <button
                    onClick={() => { setNucMode('military'); setNucInvB(Math.max(6, nucInvB)); }}
                    className={`rounded-lg border py-2 text-xs font-bold min-h-[38px] ${
                      nucMode === 'military' ? 'border-[#cf4a4a] bg-[#cf4a4a]/20 text-[#ffc4c4]' : 'border-white/10 text-[#98a6b5]'
                    }`}
                  >
                    {lang === 'ar' ? 'نووي عسكري (75 يوم)' : 'Military (75d)'}
                  </button>
                </div>
                <div>
                  <label className="text-[#8e9dac] block mb-1">
                    {lang === 'ar' ? `الاستثمار ($B) — الحد الأدنى ${nucMode === 'military' ? '$6B' : '$2B'}` : `Investment ($B) — min ${nucMode === 'military' ? '$6B' : '$2B'}`}
                  </label>
                  <input
                    type="number"
                    min={nucMode === 'military' ? 6 : 2}
                    max={60}
                    step={0.5}
                    value={nucInvB}
                    onChange={(e) => setNucInvB(Number(e.target.value))}
                    className="w-full rounded-lg border border-white/10 bg-[#0c1219] px-3 py-2 text-xs text-[#e6ebf0] num"
                  />
                </div>
                <p className="text-[11px] text-[#8e9dac] leading-relaxed">
                  {nucMode === 'military'
                    ? (lang === 'ar'
                        ? 'يتطلب علاقات +45 أو نفوذ 50%. يمنح ردعاً استراتيجياً كبيراً وجاهزية +10% لكنه قد يثير تدقيقاً وتوتراً مع الخصوم.'
                        : 'Requires +45 ties or 50% influence. Grants major deterrence & +10% readiness with rival diplomatic pushback.')
                    : (lang === 'ar'
                        ? 'يتطلب علاقات +8 أو نفوذ 25%. يرفع مؤشر الطاقة +10 ونمو الناتج ويخفض البطالة تحت إشراف دولي.'
                        : 'Requires +8 ties or 25% influence. Boosts energy +10, GDP growth, and jobs under IAEA safeguards.')}
                </p>
                <button
                  onClick={() => {
                    const res = proposeNuclearAgreement(state, target.id, nucMode, nucInvB);
                    playSound(res.ok ? (nucMode === 'military' ? 'radar' : 'peace') : 'error');
                    if (res.ok) onUpdateState(() => res.state);
                    setActionNotice({ ok: res.ok, text: lang === 'ar' ? res.msgAr : res.msgEn });
                  }}
                  className="w-full rounded-lg bg-[#c9a24b] py-2.5 text-xs font-bold text-[#0c1219] hover:bg-[#e2c170] min-h-[42px]"
                >
                  {nucMode === 'military'
                    ? (lang === 'ar' ? 'توقيع الاتفاق النووي العسكري' : 'Sign Military Nuclear Pact')
                    : (lang === 'ar' ? 'توقيع الاتفاق النووي السلمي' : 'Sign Peaceful Nuclear Pact')}
                </button>
              </div>
            </div>

            <div className="lg:col-span-7 rounded-xl border border-white/10 bg-[#131c26] p-4 space-y-3">
              <h2 className="text-base font-bold text-[#f5f7fa]">
                {lang === 'ar' ? `سجل الاتفاقيات النووية (${nuclearPacts.length})` : `Nuclear Pacts Registry (${nuclearPacts.length})`}
              </h2>
              {nuclearPacts.length === 0 ? (
                <p className="text-xs text-[#8e9dac] py-6">
                  {lang === 'ar'
                    ? 'لا توجد اتفاقيات نووية بعد. يمكنك التوقيع من هنا أو مباشرة عبر المحادثة مع قادة الدول.'
                    : 'No nuclear pacts yet. Sign one here or directly inside leader diplomacy chats.'}
                </p>
              ) : (
                <div className="space-y-2.5">
                  {nuclearPacts.map((np) => {
                    const pct = Math.min(100, Math.round((np.elapsedDays / Math.max(1, np.durationDays)) * 100));
                    return (
                      <div key={np.id} className="rounded-xl border border-white/10 bg-[#0f1722] p-3.5 space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="text-sm font-bold text-[#f0f3f7]">{lang === 'ar' ? np.titleAr : np.titleEn}</div>
                            <div className="text-[11px] text-[#8e9dac]">{np.dateLabel} · ${np.investmentB}B</div>
                          </div>
                          <span className={`text-[11px] font-bold ${np.status === 'completed' ? 'text-[#6fe0b0]' : np.mode === 'military' ? 'text-[#f09b9b]' : 'text-[#7ad1f5]'}`}>
                            {np.status === 'completed'
                              ? (lang === 'ar' ? 'مكتمل' : 'Online')
                              : (np.mode === 'military' ? (lang === 'ar' ? 'عسكري' : 'Military') : (lang === 'ar' ? 'سلمي' : 'Peaceful'))}
                          </span>
                        </div>
                        <div className="space-y-1">
                          <div className="flex justify-between text-[11px] num text-[#b4c0cd]">
                            <span>{lang === 'ar' ? `التقدم: ${np.elapsedDays} / ${np.durationDays} يوم` : `Progress: ${np.elapsedDays}/${np.durationDays} days`}</span>
                            <span>{pct}%</span>
                          </div>
                          <div className="h-2 w-full rounded-full bg-white/8 overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all ${np.status === 'completed' ? 'bg-[#2ca372]' : np.mode === 'military' ? 'bg-[#cf4a4a]' : 'bg-[#58a6c9]'}`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                        <p className="text-[10.5px] text-[#98a6b5]">{lang === 'ar' ? np.unScrutinyNoteAr : np.unScrutinyNoteEn}</p>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: TREATIES & BILATERAL PROJECTS REGISTRY */}
      {tab === 'treaties' && (
        <div className="space-y-4">
          {/* Live Bilateral Projects */}
          <div className="rounded-xl border border-white/10 bg-[#131c26] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-[#f5f7fa]">
                  {lang === 'ar' ? `المشاريع الثنائية قيد التنفيذ (${bilateralProjects.length})` : `Active Bilateral Projects (${bilateralProjects.length})`}
                </h2>
                <p className="text-xs text-[#8e9dac] mt-0.5">
                  {lang === 'ar'
                    ? 'المشاريع المنبثقة من المحادثات المباشرة مع القادة أو مبادرات الذكاء الاصطناعي تُموَّل وتُنفَّذ شهرياً.'
                    : 'Projects launched from direct leader chats or rational AI proposals disburse and advance each month.'}
                </p>
              </div>
              <button
                onClick={() => setTab('chat')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#c9a24b]/50 px-3 py-2 text-xs font-semibold text-[#e2c170] hover:bg-[#c9a24b]/10 min-h-[40px]"
              >
                <Handshake className="w-3.5 h-3.5" />
                <span>{lang === 'ar' ? 'تفاوض على مشروع جديد' : 'Negotiate New Project'}</span>
              </button>
            </div>

            {bilateralProjects.length === 0 ? (
              <p className="text-xs text-[#8e9dac] py-3">
                {lang === 'ar' ? 'لا توجد مشاريع ثنائية نشطة بعد. تفاوض مع رئيس أي دولة في المحادثات لبدء مشروع.' : 'No bilateral projects yet. Negotiate with a head of state in Chat to launch one.'}
              </p>
            ) : (
              <div className="grid md:grid-cols-2 gap-3">
                {bilateralProjects.map((proj) => {
                  const durD = proj.durationDays ?? Math.max(15, proj.durationMonths * 10);
                  const elapD = proj.elapsedDays ?? Math.round((proj.elapsedMonths / Math.max(1, proj.durationMonths)) * durD);
                  const pct = proj.status === 'completed' ? 100 : Math.min(100, Math.round((elapD / Math.max(1, durD)) * 100));
                  const otherId = proj.parties.find((id) => id !== player.id) ?? proj.parties[0];
                  const partner = state.countries[otherId];
                  const sourceLabel =
                    proj.source === 'chat'
                      ? (lang === 'ar' ? 'من محادثة' : 'Chat')
                      : proj.source === 'ai'
                      ? (lang === 'ar' ? 'مبادرة AI' : 'AI')
                      : (lang === 'ar' ? 'يدوي' : 'Manual');
                  return (
                    <div key={proj.id} className="rounded-xl border border-white/10 bg-[#0f1722] p-3.5 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-[#f0f3f7] truncate">{lang === 'ar' ? proj.titleAr : proj.titleEn}</div>
                          <div className="text-[11px] text-[#98a6b5] mt-0.5">
                            {partner?.flag} {lang === 'ar' ? partner?.nameAr : partner?.nameEn} · {sourceLabel}
                          </div>
                        </div>
                        <span className={`text-[11px] font-semibold whitespace-nowrap ${
                          proj.status === 'completed' ? 'text-[#2ca372]'
                          : proj.status === 'paused' ? 'text-[#d6942a]'
                          : 'text-[#c9a24b]'
                        }`}>
                          {proj.status === 'completed'
                            ? (lang === 'ar' ? 'مكتمل' : 'Done')
                            : proj.status === 'paused'
                            ? (lang === 'ar' ? 'متوقف مؤقتاً' : 'Paused')
                            : (lang === 'ar' ? 'جارٍ' : 'Active')}
                        </span>
                      </div>

                      {proj.itemizedInfra && proj.itemizedInfra.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 text-[10px] text-[#f5dc93]">
                          {proj.itemizedInfra.map((it, idx) => (
                            <span key={`${it.type}_${idx}`} className="rounded bg-[#c9a24b]/15 border border-[#c9a24b]/30 px-1.5 py-0.5 num font-semibold">
                              {it.qty} × {lang === 'ar' ? it.labelAr : it.labelEn}
                            </span>
                          ))}
                        </div>
                      )}

                      {(proj.exchangeTermsAr || proj.exchangeTermsEn) && (
                        <div className="text-[10.5px] font-medium text-[#6fe0b0]">
                          {lang === 'ar' ? proj.exchangeTermsAr : proj.exchangeTermsEn}
                        </div>
                      )}

                      <div className="space-y-1">
                        <div className="flex justify-between text-[11px] num text-[#b4c0cd]">
                          <span>{lang === 'ar' ? `التقدم: ${elapD} / ${durD} يوم` : `Progress: ${elapD}/${durD} days`}</span>
                          <span>{pct}%</span>
                        </div>
                        <div className="h-2 w-full rounded-full bg-white/8 overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all ${proj.status === 'completed' ? 'bg-[#2ca372]' : 'bg-[#c9a24b]'}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-2 text-[10.5px] num text-[#98a6b5]">
                        <div>{lang === 'ar' ? 'المدفوع:' : 'Paid:'} ${proj.paidSoFarB.toFixed(2)}B / ${proj.totalCostB.toFixed(2)}B</div>
                        <div>{lang === 'ar' ? 'المدة:' : 'Days:'} {durD}d</div>
                        <div className="text-[#2ca372]">{lang === 'ar' ? 'عائد:' : 'Yield:'} +${proj.expectedAnnualBenefitB.toFixed(2)}B/yr</div>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-1">
                        <span className="text-[10.5px] text-[#8e9dac] truncate">{lang === 'ar' ? proj.rewardSummaryAr : proj.rewardSummaryEn}</span>
                        {proj.status !== 'completed' && (
                          <button
                            onClick={() => onUpdateState((prev) => toggleBilateralProjectStatus(prev, proj.id))}
                            className="inline-flex items-center gap-1 rounded-md border border-white/15 px-2.5 py-1.5 text-[11px] text-[#e6ebf0] hover:bg-white/6 min-h-[34px] shrink-0"
                          >
                            {proj.status === 'active' ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                            <span>{proj.status === 'active' ? (lang === 'ar' ? 'إيقاف' : 'Pause') : (lang === 'ar' ? 'استئناف' : 'Resume')}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Treaties Registry */}
          <div className="rounded-xl border border-white/10 bg-[#131c26] p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <h2 className="text-base font-bold text-[#f5f7fa]">
                {lang === 'ar' ? 'سجل المعاهدات والاتفاقيات الدولية' : 'International Treaties Registry'}
              </h2>
              <button
                onClick={() => { setTab('chat'); setShowTreatyComposer(true); }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#c9a24b] px-3.5 py-2 text-xs font-bold text-[#0c1219] hover:bg-[#e2c170] min-h-[40px]"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{lang === 'ar' ? 'معاهدة جديدة' : 'Propose Treaty'}</span>
              </button>
            </div>
            {state.treaties.length === 0 ? (
              <p className="text-sm text-[#8e9dac] py-6">
                {lang === 'ar' ? 'لا توجد معاهدات مسجلة بعد.' : 'No treaties recorded yet.'}
              </p>
            ) : (
              <div className="divide-y divide-white/8">
                {state.treaties.map((t) => {
                  const pct = t.progressPct ?? Math.round(((t.durationMonths - t.remainingMonths) / Math.max(1, t.durationMonths)) * 100);
                  return (
                    <div key={t.id} className="py-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
                      <div className="space-y-1.5 flex-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-sm">
                          <span className="font-bold text-[#f0f3f7]">{lang === 'ar' ? t.titleAr : t.titleEn}</span>
                          <span className="text-xs text-[#8e9dac]">·</span>
                          <span className={`text-xs font-semibold ${
                            t.status === 'active' ? 'text-[#2ca372]'
                            : t.status === 'rejected' ? 'text-[#cf4a4a]'
                            : 'text-[#d6942a]'
                          }`}>
                            {t.status}
                          </span>
                          {(t.phaseAr || t.phaseEn) && (
                            <span className="text-[11px] text-[#c9a24b]">· {lang === 'ar' ? t.phaseAr : t.phaseEn}</span>
                          )}
                        </div>
                        <p className="text-xs text-[#b4c0cd]">{lang === 'ar' ? t.termsAr : t.termsEn}</p>
                        <div className="max-w-md space-y-1 pt-0.5">
                          <div className="h-1.5 w-full rounded-full bg-white/8 overflow-hidden">
                            <div className="h-full rounded-full bg-[#2ca372] transition-all" style={{ width: `${Math.max(4, Math.min(100, pct))}%` }} />
                          </div>
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-[#8e9dac] num">
                            <span>{TREATY_META[t.type][lang]}</span>
                            <span>{t.remainingMonths} {lang === 'ar' ? 'شهر متبقٍ' : 'mo left'} ({pct}%)</span>
                            <span>${t.financialObligationB}B/yr</span>
                            {t.annualBenefitB ? <span className="text-[#2ca372]">+${t.annualBenefitB}B/yr</span> : null}
                            {t.tradeBoostPct ? <span className="text-[#6fe0b0]">+{t.tradeBoostPct}% {lang === 'ar' ? 'تجارة' : 'trade'}</span> : null}
                          </div>
                        </div>
                        <p className="text-[11px] text-[#7f8ea0]">
                          {lang === 'ar' ? `${t.enforcementAr} · ${t.conditionsAr}` : `${t.enforcementEn} · ${t.conditionsEn}`}
                        </p>
                        {t.counterNote && (
                          <p className="text-xs text-[#e2c170] mt-1">{t.counterNote}</p>
                        )}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {t.status === 'counteroffer' && (
                          <button
                            onClick={() => onUpdateState((prev) => applyTreatyApproval(prev, t.id, t.parties.find((p) => p !== player.id) ?? player.id, 'accept'))}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#2ca372] px-3 py-2 text-xs font-semibold text-white min-h-[40px]"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>{lang === 'ar' ? 'قبول التعديل' : 'Accept Revision'}</span>
                          </button>
                        )}
                        {t.status === 'active' && (
                          <button
                            onClick={() =>
                              onUpdateState((prev) => ({
                                ...prev,
                                treaties: prev.treaties.map((x) => (x.id === t.id ? { ...x, status: 'terminated' } : x)),
                              }))
                            }
                            className="rounded-lg border border-[#cf4a4a]/35 px-3 py-2 text-xs text-[#e87a7a] hover:bg-[#cf4a4a]/10 min-h-[40px]"
                          >
                            {lang === 'ar' ? 'إنهاء' : 'Terminate'}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: INTERNATIONAL SUMMITS */}
      {tab === 'summits' && (
        <div className="grid lg:grid-cols-12 gap-4">
          <div className="lg:col-span-4 rounded-xl border border-white/10 bg-[#131c26] p-5 space-y-4">
            <h2 className="text-base font-bold text-[#f5f7fa]">
              {lang === 'ar' ? 'دعوة إلى قمة أو اجتماع دولي' : 'Convene Summit or Meeting'}
            </h2>
            <div>
              <label className="text-xs text-[#8e9dac] block mb-1">{lang === 'ar' ? 'نوع الاجتماع' : 'Meeting Type'}</label>
              <select
                value={summitType}
                onChange={(e) => setSummitType(e.target.value as Summit['type'])}
                className="w-full rounded-lg border border-white/10 bg-[#0c1219] px-3 py-2 text-sm text-[#e6ebf0]"
              >
                <option value="presidential">{lang === 'ar' ? 'اجتماع رئاسي' : 'Presidential Meeting'}</option>
                <option value="bilateral">{lang === 'ar' ? 'قمة ثنائية' : 'Bilateral Summit'}</option>
                <option value="regional">{lang === 'ar' ? 'قمة إقليمية' : 'Regional Summit'}</option>
                <option value="conference">{lang === 'ar' ? 'مؤتمر دولي' : 'International Conference'}</option>
                <option value="emergency">{lang === 'ar' ? 'جلسة طارئة' : 'Emergency Session'}</option>
                <option value="ministerial">{lang === 'ar' ? 'اجتماع وزاري' : 'Ministerial Meeting'}</option>
              </select>
            </div>
            <div>
              <label className="text-xs text-[#8e9dac] block mb-1">{lang === 'ar' ? 'عنوان القمة' : 'Summit Title'}</label>
              <input
                value={summitTitle}
                onChange={(e) => setSummitTitle(e.target.value)}
                placeholder={lang === 'ar' ? 'مثال: قمة التعاون الاقتصادي' : 'e.g. Energy Cooperation Summit'}
                className="w-full rounded-lg border border-white/10 bg-[#0c1219] px-3 py-2 text-sm text-[#e6ebf0]"
              />
            </div>
            <div>
              <label className="text-xs text-[#8e9dac] block mb-1">{lang === 'ar' ? 'الدول المدعوة' : 'Invited Countries'}</label>
              <div className="max-h-44 overflow-y-auto border border-white/10 rounded-lg divide-y divide-white/6 bg-[#0c1219]">
                {otherCountries.slice(0, 18).map((c) => {
                  const checked = summitPartners.includes(c.id);
                  return (
                    <label key={c.id} className="flex items-center gap-2 px-3 py-2 text-xs hover:bg-white/5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setSummitPartners((prev) =>
                            checked ? prev.filter((x) => x !== c.id) : [...prev, c.id]
                          )
                        }
                      />
                      <span>{c.flag} {lang === 'ar' ? c.nameAr : c.nameEn}</span>
                    </label>
                  );
                })}
              </div>
            </div>
            <button
              onClick={handleConveneSummit}
              disabled={summitPartners.length === 0}
              className="w-full rounded-lg bg-[#c9a24b] py-2.5 text-sm font-bold text-[#0c1219] hover:bg-[#e2c170] disabled:opacity-40 min-h-[44px]"
            >
              {lang === 'ar' ? 'عقد القمة وإصدار المحضر' : 'Convene Summit'}
            </button>
          </div>

          <div className="lg:col-span-8 rounded-xl border border-white/10 bg-[#131c26] p-5 space-y-4">
            <h2 className="text-base font-bold text-[#f5f7fa]">
              {lang === 'ar' ? 'سجل القمم والمحاضر الرسمية' : 'Summit Records & Minutes'}
            </h2>
            <div className="divide-y divide-white/8">
              {state.summits.map((s) => (
                <article key={s.id} className="py-4 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-[#f0f3f7]">{lang === 'ar' ? s.titleAr : s.titleEn}</h3>
                    <span className="text-xs text-[#8e9dac]">{s.dateLabel}</span>
                  </div>
                  <p className="text-xs text-[#b4c0cd] leading-relaxed">{lang === 'ar' ? s.minutesAr : s.minutesEn}</p>
                  <div className="text-xs text-[#98a6b5]">
                    <span className="text-[#c9a24b] font-semibold">{lang === 'ar' ? 'القرارات: ' : 'Decisions: '}</span>
                    {(lang === 'ar' ? s.decisionsAr : s.decisionsEn).join(' · ')}
                  </div>
                </article>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: INTERNATIONAL ORGANIZATIONS */}
      {tab === 'orgs' && (
        <div className="grid lg:grid-cols-12 gap-4">
          <div className="lg:col-span-4 rounded-xl border border-white/10 bg-[#131c26] divide-y divide-white/8 overflow-hidden">
            {(Object.keys(ORG_META) as OrgId[]).map((id) => {
              const item = state.organizations[id];
              const active = id === selectedOrg;
              return (
                <button
                  key={id}
                  onClick={() => setSelectedOrg(id)}
                  className={`w-full text-start px-4 py-3.5 transition ${active ? 'bg-[#1c2a3a]' : 'hover:bg-white/4'}`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-[#f0f3f7]">{lang === 'ar' ? item.nameAr : item.nameEn}</span>
                    <span className="text-xs text-[#c9a24b] num">{item.acronym}</span>
                  </div>
                  <div className="text-xs text-[#8e9dac] mt-0.5">
                    {item.members.length} {lang === 'ar' ? 'دولة عضو' : 'members'} · {lang === 'ar' ? item.headquartersAr : item.headquartersEn}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="lg:col-span-8 rounded-xl border border-white/10 bg-[#131c26] p-5 space-y-5">
            <div>
              <h2 className="text-lg font-bold text-[#f5f7fa]">{lang === 'ar' ? org.nameAr : org.nameEn}</h2>
              <p className="text-xs text-[#b4c0cd] mt-1">{lang === 'ar' ? org.policySummaryAr : org.policySummaryEn}</p>
            </div>

            {selectedOrg === 'un' && player.unSanctions?.active && (
              <div className="rounded-lg border border-[#cf4a4a]/45 bg-[#cf4a4a]/12 p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs space-y-0.5">
                  <div className="font-bold text-[#f7a8a8]">
                    {lang === 'ar'
                      ? `عقوبات أممية نشطة ضد دولتك (المستوى ${player.unSanctions.level}/3)`
                      : `Active UN Sanctions on Your Nation (Level ${player.unSanctions.level}/3)`}
                  </div>
                  <p className="text-[#e6baba]">{lang === 'ar' ? player.unSanctions.reasonAr : player.unSanctions.reasonEn}</p>
                </div>
                <button
                  onClick={() => {
                    const res = appealUnSanctions(state);
                    playSound(res.ok ? 'peace' : 'error');
                    if (res.ok) onUpdateState(() => res.state);
                    setActionNotice({ ok: res.ok, text: lang === 'ar' ? res.msgAr : res.msgEn });
                  }}
                  className="rounded-lg border border-[#f2d080]/50 bg-[#0c1219]/80 px-3 py-2 text-xs font-semibold text-[#f2d080] hover:bg-white/10 min-h-[40px]"
                >
                  {lang === 'ar' ? 'تسوية ورفع العقوبات' : 'Appeal Sanctions'}
                </button>
              </div>
            )}

            <div>
              <h3 className="text-xs font-semibold text-[#c9a24b] mb-3">
                {lang === 'ar' ? 'القرارات والتصويت' : 'Resolutions & Voting'}
              </h3>
              {org.resolutions.length === 0 ? (
                <p className="text-xs text-[#8e9dac]">
                  {lang === 'ar' ? 'لا توجد مشاريع قرارات مفتوحة حالياً في هذه المنظمة.' : 'No open resolutions at this time.'}
                </p>
              ) : (
                <div className="space-y-3">
                  {org.resolutions.map((res) => (
                    <div key={res.id} className="rounded-lg border border-white/10 bg-[#0f1722] p-4 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-[#f0f3f7]">{lang === 'ar' ? res.titleAr : res.titleEn}</span>
                          {res.category && res.category !== 'general' && (
                            <span className="text-[10.5px] font-semibold text-[#c9a24b]">
                              · {res.category === 'war_auth'
                                ? (lang === 'ar' ? 'تفويض هجوم' : 'War Mandate')
                                : res.category === 'condemnation'
                                ? (lang === 'ar' ? 'إدانة وعقوبات' : 'Condemnation')
                                : res.category === 'sanctions'
                                ? (lang === 'ar' ? 'حظر تسليح' : 'Arms Embargo')
                                : (lang === 'ar' ? 'حفظ سلام' : 'Peacekeeping')}
                            </span>
                          )}
                        </div>
                        <span className={`text-xs font-semibold ${res.status === 'passed' ? 'text-[#2ca372]' : res.status === 'rejected' ? 'text-[#cf4a4a]' : 'text-[#d6942a]'}`}>
                          {res.status}
                        </span>
                      </div>
                      <p className="text-xs text-[#98a6b5]">{lang === 'ar' ? res.effectSummaryAr : res.effectSummaryEn}</p>
                      <div className="text-xs text-[#8e9dac] num">
                        {lang === 'ar'
                          ? `مع: ${res.votesFor.length}${res.neededVotes ? ` / مطلوب ${res.neededVotes}` : ''} · ضد: ${res.votesAgainst.length} · امتناع: ${res.votesAbstain.length}`
                          : `For: ${res.votesFor.length}${res.neededVotes ? ` / need ${res.neededVotes}` : ''} · Against: ${res.votesAgainst.length} · Abstain: ${res.votesAbstain.length}`}
                      </div>
                      {res.status === 'open' && (
                        <div className="flex flex-wrap gap-2 pt-1">
                          {(['for', 'against', 'abstain'] as const).map((v) => (
                            <button
                              key={v}
                              onClick={() => onUpdateState((prev) => castOrganizationVote(prev, org.id, res.id, v))}
                              className="rounded-md border border-white/15 px-3 py-1.5 text-xs font-medium text-[#e6ebf0] hover:border-[#c9a24b] hover:bg-[#c9a24b]/10 min-h-[36px]"
                            >
                              {v === 'for' ? (lang === 'ar' ? 'تصويت مع' : 'Vote For') : v === 'against' ? (lang === 'ar' ? 'تصويت ضد' : 'Vote Against') : (lang === 'ar' ? 'امتناع' : 'Abstain')}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {org.members.length > 0 && (
              <div className="border-t border-white/8 pt-3">
                <h3 className="text-xs font-semibold text-[#8e9dac] mb-2">
                  {lang === 'ar' ? 'الدول الأعضاء' : 'Member States'}
                </h3>
                <div className="flex flex-wrap gap-2 text-xs text-[#b4c0cd]">
                  {org.members.map((m) => (
                    <span key={m}>{state.countries[m]?.flag} {lang === 'ar' ? state.countries[m]?.nameAr : state.countries[m]?.nameEn}</span>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
