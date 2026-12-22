import React, { useCallback, useEffect, useState } from 'react';
import {
  Map,
  Crown,
  Landmark,
  TrendingUp,
  Users,
  Factory,
  Gem,
  Shield,
  MessageSquare,
  FlaskConical,
  Ship,
  Eye,
  Newspaper,
  BarChart3,
  Settings,
  ChevronRight,
  ChevronLeft,
  Play,
  Pause,
  Save,
  Menu,
  X,
  FastForward,
  Sliders,
  Volume2,
  VolumeX,
  BookOpen,
  Globe2,
  HandCoins,
  Smartphone,
} from 'lucide-react';
import { createNewCampaign } from './data/worldBuilder';
import { formatGameDate, formatMoneyB, NAV_LABELS } from './data/translations';
import {
  advanceDays,
  applyCheatAction,
  normalizeCampaignEconomy,
  previewUnAttackVote,
  releaseControlledCountry,
  requestUnAttackVote,
  startConflict,
  type CheatAction,
} from './engine/simulation';
import {
  attachGlobalClickSounds,
  isSoundEnabled,
  playSound,
  setSoundEnabled,
} from './services/soundEngine';
import {
  deleteCampaign,
  exportSaveToFile,
  getLastCampaign,
  listCampaigns,
  loadCampaign,
  saveCampaign,
  validateImportedSave,
} from './services/storage';
import type { CampaignSummary, GameState, Language, NavSection } from './types/game';
import { TitleScreen } from './components/TitleScreen';
import { WorldMapView } from './components/WorldMapView';
import { DiplomacyCenter } from './components/DiplomacyCenter';
import { GovernmentView, PresidencyView } from './components/PresidencyGovViews';
import {
  EconomyView,
  IndustryView,
  PopulationView,
  ResourcesView,
} from './components/EconomyResourcesViews';
import { MilitaryView } from './components/MilitaryView';
import { ArmsMagazineView } from './components/ArmsMagazineView';
import { ArabLeagueView } from './components/ArabLeagueView';
import { AidRequestsView } from './components/AidRequestsView';
import { GlobalDecisionsView } from './components/GlobalDecisionsView';
import {
  IntelligenceView,
  NewsView,
  ResearchView,
  SettingsView,
  StatsView,
  TradeView,
} from './components/SecondaryViews';
import { OfflineIndicator } from './components/PWAControls';

type NavGroupKey = 'command' | 'economy_group' | 'defense_group' | 'diplomacy_group' | 'world_group';

interface NavGroupDef {
  key: NavGroupKey;
  labelAr: string;
  labelEn: string;
  icon: React.ComponentType<{ className?: string }>;
  defaultSection: NavSection;
  items: { key: NavSection; icon: React.ComponentType<{ className?: string }> }[];
}

const NAV_GROUPS: NavGroupDef[] = [
  {
    key: 'command',
    labelAr: 'القيادة',
    labelEn: 'Command',
    icon: Map,
    defaultSection: 'map',
    items: [
      { key: 'map', icon: Map },
      { key: 'presidency', icon: Crown },
      { key: 'government', icon: Landmark },
      { key: 'population', icon: Users },
      { key: 'stats', icon: BarChart3 },
      { key: 'settings', icon: Settings },
    ],
  },
  {
    key: 'economy_group',
    labelAr: 'الاقتصاد',
    labelEn: 'Economy',
    icon: TrendingUp,
    defaultSection: 'economy',
    items: [
      { key: 'economy', icon: TrendingUp },
      { key: 'industry', icon: Factory },
      { key: 'resources', icon: Gem },
      { key: 'trade', icon: Ship },
      { key: 'research', icon: FlaskConical },
    ],
  },
  {
    key: 'defense_group',
    labelAr: 'الدفاع',
    labelEn: 'Defense',
    icon: Shield,
    defaultSection: 'military',
    items: [
      { key: 'military', icon: Shield },
      { key: 'intelligence', icon: Eye },
    ],
  },
  {
    key: 'diplomacy_group',
    labelAr: 'الدبلوماسية',
    labelEn: 'Diplomacy',
    icon: MessageSquare,
    defaultSection: 'diplomacy',
    items: [
      { key: 'diplomacy', icon: MessageSquare },
      { key: 'arab_league', icon: Landmark },
      { key: 'aid_requests', icon: HandCoins },
    ],
  },
  {
    key: 'world_group',
    labelAr: 'العالم',
    labelEn: 'World',
    icon: Globe2,
    defaultSection: 'global_decisions',
    items: [
      { key: 'global_decisions', icon: Globe2 },
      { key: 'arms_magazine', icon: BookOpen },
      { key: 'news', icon: Newspaper },
    ],
  },
];

function getGroupForSection(sec: NavSection): NavGroupDef {
  return NAV_GROUPS.find((g) => g.items.some((i) => i.key === sec)) ?? NAV_GROUPS[0];
}

export default function App() {
  const [gameState, setGameState] = useState<GameState | null>(null);
  const [campaigns, setCampaigns] = useState<CampaignSummary[]>([]);
  const [lang, setLang] = useState<Language>('ar');
  const [section, setSection] = useState<NavSection>('map');
  const [selectedMapCountryId, setSelectedMapCountryId] = useState<string>('EGY');
  const [dipInitialCountryId, setDipInitialCountryId] = useState<string | undefined>(undefined);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [cheatBarOpen, setCheatBarOpen] = useState(false);
  const [pendingWarTargetId, setPendingWarTargetId] = useState<string | null>(null);
  const [soundOn, setSoundOn] = useState<boolean>(() => isSoundEnabled());
  const [booting, setBooting] = useState(true);

  useEffect(() => {
    const detach = attachGlobalClickSounds();
    return detach;
  }, []);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 2600);
  }, []);

  // Sync RTL / LTR direction on <html>
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  }, [lang]);

  // Initial load of saved campaigns
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const list = await listCampaigns();
        if (active) setCampaigns(list);
      } finally {
        if (active) setBooting(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const refreshCampaigns = useCallback(async () => {
    const list = await listCampaigns();
    setCampaigns(list);
  }, []);

  const persistState = useCallback(async (next: GameState, notify = false) => {
    try {
      await saveCampaign(next);
      await refreshCampaigns();
      if (notify) {
        playSound('confirm');
        showToast(next.language === 'ar' ? 'تم حفظ الحملة محلياً.' : 'Campaign saved locally.');
      }
    } catch {
      if (notify) {
        playSound('error');
        showToast(next.language === 'ar' ? 'تعذر الحفظ المحلي.' : 'Could not save locally.');
      }
    }
  }, [refreshCampaigns, showToast]);

  const updateGameState = useCallback((updater: (prev: GameState) => GameState) => {
    setGameState((prev) => {
      if (!prev) return prev;
      const next = updater(prev);
      void saveCampaign(next).then(() => refreshCampaigns()).catch(() => undefined);
      return next;
    });
  }, [refreshCampaigns]);

  // Auto-advance daily clock when not paused
  useEffect(() => {
    if (!gameState || gameState.paused) return;
    const timer = setInterval(() => {
      updateGameState((prev) => advanceDays(prev, 1));
    }, 1800);
    return () => clearInterval(timer);
  }, [gameState?.paused, gameState?.campaignId, updateGameState]);

  const handleStartNew = async (countryId: string) => {
    const fresh = createNewCampaign(countryId, lang);
    setGameState(fresh);
    setSelectedMapCountryId(countryId);
    setSection('map');
    await persistState(fresh, false);
    showToast(lang === 'ar' ? 'بدأت الحملة بنجاح.' : 'Campaign started.');
  };

  const handleResume = async (campaignId: string) => {
    const loaded = await loadCampaign(campaignId) ?? await getLastCampaign();
    if (!loaded) {
      showToast(lang === 'ar' ? 'لم يُعثر على ملف الحفظ.' : 'Save not found.');
      return;
    }
    const normalized = normalizeCampaignEconomy({ ...loaded, paused: true });
    setLang(normalized.language ?? lang);
    setGameState(normalized);
    setSelectedMapCountryId(normalized.playerCountryId);
    setSection('map');
    void saveCampaign(normalized).then(() => refreshCampaigns()).catch(() => undefined);
  };

  const handleDeleteCampaign = async (campaignId: string) => {
    await deleteCampaign(campaignId);
    await refreshCampaigns();
    if (gameState?.campaignId === campaignId) {
      setGameState(null);
    }
  };

  const handleImportSave = async (file: File) => {
    try {
      const text = await file.text();
      const imported = normalizeCampaignEconomy({ ...validateImportedSave(text), paused: true });
      await persistState(imported, false);
      setLang(imported.language ?? 'ar');
      setGameState(imported);
      setSelectedMapCountryId(imported.playerCountryId);
      setSection('map');
      showToast(lang === 'ar' ? 'تم استيراد الحملة بنجاح.' : 'Campaign imported.');
    } catch {
      showToast(lang === 'ar' ? 'ملف الحفظ غير صالح.' : 'Invalid save file.');
    }
  };

  const handleToggleLang = () => {
    const nextLang: Language = lang === 'ar' ? 'en' : 'ar';
    setLang(nextLang);
    if (gameState) {
      updateGameState((prev) => ({ ...prev, language: nextLang }));
    }
  };

  const handleAdvanceDays = (days = 1) => {
    playSound('turn');
    updateGameState((prev) => advanceDays(prev, days));
  };

  const handleOpenDiplomacy = (countryId: string) => {
    playSound('diplomacy');
    setDipInitialCountryId(countryId);
    setSection('diplomacy');
  };

  const handleQuickCheat = (action: CheatAction) => {
    if (!gameState) return;
    const res = applyCheatAction(gameState, action);
    if (res.ok) {
      playSound(action === 'add_cash_50b' || action === 'add_cash_500b' || action === 'zero_debt' ? 'coin' : 'cheat');
      updateGameState(() => res.state);
    } else {
      playSound('error');
    }
    showToast(lang === 'ar' ? res.msgAr : res.msgEn);
  };

  const handleToggleSound = () => {
    const next = !soundOn;
    setSoundEnabled(next);
    setSoundOn(next);
    if (next) playSound('toggle');
  };

  if (booting) {
    return (
      <div className="min-h-[100dvh] bg-[#0c1219] flex items-center justify-center text-sm text-[#98a6b5] px-4 text-center">
        {lang === 'ar' ? 'جاري تحميل أمَم العالم...' : 'Loading WORLD NATIONS...'}
      </div>
    );
  }

  if (!gameState) {
    return (
      <>
        <TitleScreen
          lang={lang}
          onToggleLang={handleToggleLang}
          campaigns={campaigns}
          onStartNew={(id) => void handleStartNew(id)}
          onResume={(id) => void handleResume(id)}
          onDeleteCampaign={(id) => void handleDeleteCampaign(id)}
          onImportSave={(f) => void handleImportSave(f)}
        />
        <OfflineIndicator lang={lang} />
        {toast && (
          <div className="fixed top-4 start-1/2 -translate-x-1/2 z-50 max-w-[calc(100vw-2rem)] text-center rounded-lg border border-[#c9a24b]/40 bg-[#192431] px-4 py-2 text-xs text-[#f0f3f7] shadow-xl">
            {toast}
          </div>
        )}
      </>
    );
  }

  const player = gameState.countries[gameState.playerCountryId];
  const openEventsCount = gameState.events.filter((e) => !e.resolved).length;
  const pendingAidCount = (gameState.aidRequests ?? []).filter((r) => r.status === 'pending').length;
  const activeGroup = getGroupForSection(section);
  const CollapseIcon = lang === 'ar' ? (sidebarOpen ? ChevronRight : ChevronLeft) : (sidebarOpen ? ChevronLeft : ChevronRight);

  const handleRequestLandscape = async () => {
    try {
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      }
      const orient = screen.orientation as unknown as { lock?: (m: string) => Promise<void> };
      if (orient?.lock) {
        await orient.lock('landscape');
        showToast(lang === 'ar' ? 'تم تفعيل الوضع الأفقي.' : 'Landscape mode activated.');
        return;
      }
    } catch {
      // Fallback hint if browser restricts orientation lock
    }
    showToast(lang === 'ar' ? 'قم بتدوير الهاتف أفقياً للوضع العريض المريح.' : 'Rotate your device horizontally for landscape cockpit mode.');
  };

  return (
    <div className="min-h-[100dvh] bg-[#0c1219] text-[#e6ebf0] flex flex-col max-w-full overflow-x-clip">
      {/* Compact Sticky Top Command Bar — cleanly fits 320px+ phones */}
      <header className="landscape-header sticky top-0 z-30 h-[54px] lg:h-14 pt-safe px-safe border-b border-white/10 bg-[#0e151e]/96 backdrop-blur-md px-2 sm:px-4 md:px-5 flex items-center justify-between gap-1.5 sm:gap-3 shadow-lg">
        <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0">
          <button
            onClick={() => setMobileMenuOpen(true)}
            aria-label={lang === 'ar' ? 'القائمة السريعة' : 'Quick Menu'}
            className="lg:hidden inline-flex items-center justify-center p-1.5 sm:p-2 rounded-lg text-[#b4c0cd] hover:text-white hover:bg-white/6 min-h-[38px] min-w-[38px] shrink-0"
          >
            <Menu className="w-5 h-5" />
          </button>
          <button
            onClick={() => setSidebarOpen((v) => !v)}
            aria-label={lang === 'ar' ? 'إظهار/إخفاء القائمة' : 'Toggle sidebar'}
            className="hidden lg:inline-flex items-center justify-center p-2 rounded-lg text-[#98a6b5] hover:text-white hover:bg-white/6 min-h-[36px] min-w-[36px]"
          >
            <CollapseIcon className="w-4 h-4" />
          </button>
          <span className="text-xl sm:text-2xl shrink-0">{player.flag}</span>
          <div className="min-w-0 leading-tight">
            <div className="text-[13px] sm:text-sm font-bold text-[#f5f7fa] truncate">
              {lang === 'ar' ? player.nameAr : player.nameEn}
            </div>
            <div className="text-[10.5px] sm:text-[11px] text-[#98a6b5] num whitespace-nowrap truncate">
              {formatGameDate(gameState.year, gameState.month, lang, gameState.day ?? 1)} · {formatMoneyB(player.economy.treasuryB, lang)}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1 sm:gap-2 shrink-0">
          <button
            onClick={() => void handleRequestLandscape()}
            aria-label={lang === 'ar' ? 'الوضع الأفقي' : 'Landscape Mode'}
            title={lang === 'ar' ? 'الوضع الأفقي' : 'Landscape Mode'}
            className="hidden sm:inline-flex lg:hidden items-center justify-center p-2 rounded-lg border border-white/12 text-[#b4c0cd] hover:text-white hover:bg-white/6 min-h-[36px] min-w-[36px] transition"
          >
            <Smartphone className="w-4 h-4 rotate-90" />
          </button>
          <button
            onClick={handleToggleSound}
            data-silent
            aria-label={soundOn ? (lang === 'ar' ? 'كتم الصوت' : 'Mute audio') : (lang === 'ar' ? 'تفعيل الصوت' : 'Unmute audio')}
            title={soundOn ? (lang === 'ar' ? 'كتم الصوت' : 'Mute audio') : (lang === 'ar' ? 'تفعيل الصوت' : 'Unmute audio')}
            className={`hidden sm:inline-flex items-center justify-center p-2 rounded-lg border min-h-[36px] min-w-[36px] transition ${
              soundOn
                ? 'border-[#2ca372]/45 bg-[#2ca372]/12 text-[#6fe0b0]'
                : 'border-white/12 text-[#8e9dac] hover:text-white hover:bg-white/6'
            }`}
          >
            {soundOn ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
          </button>
          <button
            onClick={() => setCheatBarOpen((v) => !v)}
            aria-label={lang === 'ar' ? 'وضع الغش السريع' : 'Quick Cheat Mode'}
            title={lang === 'ar' ? 'وضع الغش السريع' : 'Quick Cheat Mode'}
            className={`hidden sm:inline-flex items-center justify-center p-2 rounded-lg border min-h-[38px] min-w-[38px] transition ${
              gameState.cheatModeEnabled
                ? 'border-[#d6942a]/60 bg-[#d6942a]/15 text-[#f2b857]'
                : 'border-white/12 text-[#b4c0cd] hover:text-white hover:bg-white/6'
            }`}
          >
            <Sliders className="w-4 h-4" />
          </button>
          <button
            onClick={() => void persistState(gameState, true)}
            aria-label={lang === 'ar' ? 'حفظ' : 'Save'}
            className="hidden sm:inline-flex items-center justify-center p-2 rounded-lg border border-white/12 text-[#b4c0cd] hover:text-white hover:bg-white/6 min-h-[38px] min-w-[38px]"
          >
            <Save className="w-4 h-4" />
          </button>
          <button
            onClick={() => updateGameState((prev) => ({ ...prev, paused: !prev.paused }))}
            aria-label={gameState.paused ? (lang === 'ar' ? 'تشغيل تلقائي' : 'Auto-play') : (lang === 'ar' ? 'إيقاف مؤقت' : 'Pause')}
            className={`inline-flex items-center justify-center p-2 rounded-lg border min-h-[38px] min-w-[38px] transition ${
              gameState.paused
                ? 'border-white/12 text-[#b4c0cd] hover:text-white hover:bg-white/6'
                : 'border-[#2ca372]/50 bg-[#2ca372]/15 text-[#6fe0b0]'
            }`}
          >
            {gameState.paused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
          </button>
          <button
            onClick={() => handleAdvanceDays(7)}
            className="hidden sm:inline-flex items-center gap-1 rounded-lg border border-[#c9a24b]/45 bg-[#131c26] px-2.5 py-2 text-xs font-bold text-[#e2c170] hover:bg-[#c9a24b]/15 transition min-h-[38px] whitespace-nowrap shrink-0 android-press"
          >
            <span>{lang === 'ar' ? '+7 أيام' : '+7d'}</span>
          </button>
          <button
            onClick={() => handleAdvanceDays(1)}
            className="inline-flex items-center gap-1 rounded-lg bg-[#c9a24b] px-2.5 sm:px-3.5 py-2 text-xs font-bold text-[#0c1219] hover:bg-[#e2c170] transition min-h-[38px] whitespace-nowrap shrink-0 android-press"
          >
            <FastForward className="w-3.5 h-3.5" />
            <span className="sm:hidden">{lang === 'ar' ? '+1 يوم' : '+1d'}</span>
            <span className="hidden sm:inline">{lang === 'ar' ? 'اليوم التالي' : 'Next Day'}</span>
          </button>
        </div>
      </header>

      {cheatBarOpen && (
        <div className="sticky top-[52px] lg:top-14 z-20 border-b border-[#d6942a]/30 bg-[#121922]/98 backdrop-blur-md px-3 md:px-5 py-2.5">
          <div className="max-w-[1380px] mx-auto flex flex-wrap items-center gap-2">
            <button
              onClick={() => {
                updateGameState((prev) => ({ ...prev, cheatModeEnabled: !prev.cheatModeEnabled }));
                showToast(
                  !gameState.cheatModeEnabled
                    ? (lang === 'ar' ? 'تم تفعيل وضع الغش.' : 'Cheat Mode enabled.')
                    : (lang === 'ar' ? 'تم تعطيل وضع الغش.' : 'Cheat Mode disabled.')
                );
              }}
              className={`rounded-lg px-3 py-1.5 text-[11px] font-bold border min-h-[34px] transition ${
                gameState.cheatModeEnabled
                  ? 'border-[#d6942a] bg-[#d6942a]/20 text-[#f2b857]'
                  : 'border-white/15 bg-white/5 text-[#b4c0cd] hover:text-white'
              }`}
            >
              {gameState.cheatModeEnabled
                ? (lang === 'ar' ? 'وضع الغش: مفعّل' : 'Cheat: ON')
                : (lang === 'ar' ? 'تفعيل وضع الغش' : 'Enable Cheat')}
            </button>
            {gameState.cheatModeEnabled && (
              <>
                {([
                  ['add_cash_50b', '+$50B', '+$50B'],
                  ['add_cash_500b', '+$500B', '+$500B'],
                  ['zero_debt', 'تصفير الدين', 'Zero Debt'],
                  ['max_stability', 'أقصى استقرار', 'Max Stability'],
                  ['max_military', 'جاهزية 100%', 'Max Military'],
                  ['instant_orders', 'تسليم الأسلحة', 'Instant Arms'],
                  ['max_tech', 'تقنية L10', 'Max Tech L10'],
                  ['all_allies', 'حلفاء +100', 'Allies +100'],
                  ['boost_gdp', 'ناتج +50%', 'GDP +50%'],
                  ['fill_resources', 'تعبئة الموارد', 'Fill Resources'],
                ] as const).map(([key, labelAr, labelEn]) => (
                  <button
                    key={key}
                    onClick={() => handleQuickCheat(key)}
                    className="rounded-lg border border-white/12 bg-[#1a2431] px-2.5 py-1.5 text-[11px] font-medium text-[#e6ebf0] hover:border-[#c9a24b]/60 hover:text-[#f2d080] min-h-[34px] transition whitespace-nowrap"
                  >
                    {lang === 'ar' ? labelAr : labelEn}
                  </button>
                ))}
              </>
            )}
            <button
              onClick={() => setCheatBarOpen(false)}
              aria-label={lang === 'ar' ? 'إغلاق' : 'Close'}
              className="ms-auto p-1.5 text-[#8e9dac] hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      <div className="flex-1 flex min-h-0">
        {/* Desktop Sidebar + Landscape Phone Slim Rail (5 Clean Grouped Hubs) */}
        <aside
          className={`landscape-rail hidden lg:flex flex-col shrink-0 border-e border-white/8 bg-[#101822] transition-all duration-200 ${
            sidebarOpen ? 'w-52' : 'w-16'
          }`}
        >
          <nav className="flex-1 overflow-y-auto py-3 px-1.5 space-y-1.5">
            {NAV_GROUPS.map((group) => {
              const GroupIcon = group.icon;
              const isGroupActive = activeGroup.key === group.key;
              const badgeCount =
                group.key === 'diplomacy_group'
                  ? gameState.unreadDiplomacy + pendingAidCount
                  : group.key === 'world_group'
                  ? openEventsCount
                  : 0;
              return (
                <div key={group.key} className="space-y-0.5">
                  <button
                    onClick={() => {
                      setSection(group.defaultSection);
                      if (group.defaultSection === 'diplomacy' && gameState.unreadDiplomacy > 0) {
                        updateGameState((p) => ({ ...p, unreadDiplomacy: 0 }));
                      }
                    }}
                    title={lang === 'ar' ? group.labelAr : group.labelEn}
                    className={`relative w-full flex flex-col lg:flex-row items-center justify-center lg:justify-start gap-0.5 lg:gap-2.5 rounded-xl px-1.5 lg:px-3 py-2 text-[10px] lg:text-xs font-bold transition min-h-[44px] ${
                      isGroupActive
                        ? 'bg-[#c9a24b]/18 text-[#f2d080]'
                        : 'text-[#98a6b5] hover:bg-white/6 hover:text-[#e6ebf0]'
                    }`}
                  >
                    <GroupIcon className={`w-4 h-4 shrink-0 ${isGroupActive ? 'text-[#c9a24b]' : ''}`} />
                    <span className={`${sidebarOpen ? 'lg:flex-1 lg:text-start lg:text-xs' : 'lg:hidden'} truncate whitespace-nowrap leading-none`}>
                      {lang === 'ar' ? group.labelAr : group.labelEn}
                    </span>
                    {badgeCount > 0 && (
                      <span className="num text-[9.5px] lg:text-[11px] font-bold text-[#c9a24b] lg:ms-auto absolute top-1 end-1 lg:static">
                        {badgeCount}
                      </span>
                    )}
                  </button>
                </div>
              );
            })}
          </nav>
        </aside>

        {/* Main workspace viewport */}
        <main className="landscape-main flex-1 min-w-0 p-2.5 sm:p-3.5 md:p-5 pb-[calc(76px+env(safe-area-inset-bottom,0px))] lg:pb-8 overflow-x-clip">
          <div className="max-w-[1380px] mx-auto space-y-2.5 sm:space-y-3">
            {/* Smooth Grouped Sub-Tab Strip (1-tap access inside active hub!) */}
            {activeGroup.items.length > 1 && (
              <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-1 border-b border-white/8">
                {activeGroup.items.map(({ key, icon: ItemIcon }) => {
                  const active = section === key;
                  const itemBadge =
                    key === 'news'
                      ? openEventsCount
                      : key === 'aid_requests'
                      ? pendingAidCount
                      : key === 'diplomacy'
                      ? gameState.unreadDiplomacy
                      : 0;
                  return (
                    <button
                      key={key}
                      onClick={() => {
                        setSection(key);
                        if (key === 'diplomacy' && gameState.unreadDiplomacy > 0) {
                          updateGameState((p) => ({ ...p, unreadDiplomacy: 0 }));
                        }
                      }}
                      className={`shrink-0 inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold min-h-[38px] whitespace-nowrap transition ${
                        active
                          ? 'bg-[#c9a24b] text-[#0c1219] font-bold'
                          : 'bg-[#131c26] text-[#98a6b5] hover:text-white border border-white/8'
                      }`}
                    >
                      <ItemIcon className="w-3.5 h-3.5" />
                      <span>{NAV_LABELS[key][lang]}</span>
                      {itemBadge > 0 && (
                        <span className={`num text-[10px] font-bold ${active ? 'text-[#0c1219]' : 'text-[#c9a24b]'}`}>
                          {itemBadge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            {gameState.conflicts.some((cf) => cf.victoryPendingFor === gameState.playerCountryId) && section !== 'military' && (
              <div className="mb-4 rounded-xl border border-[#c9a24b]/55 bg-[#c9a24b]/14 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#f2d080]">
                  {lang === 'ar'
                    ? 'حسم عسكري! يرجى اختيار طريقة السيطرة على الدولة المهزومة (ضم، تغيير حكم، موارد، أو تعويضات).'
                    : 'Victory reached! Select your control mode over the defeated state.'}
                </span>
                <button
                  onClick={() => setSection('military')}
                  className="rounded-lg bg-[#c9a24b] px-3.5 py-2 text-xs font-bold text-[#0c1219] min-h-[38px]"
                >
                  {lang === 'ar' ? 'تحديد السيطرة الآن' : 'Choose Control'}
                </button>
              </div>
            )}
            {section === 'map' && (
              <WorldMapView
                state={gameState}
                selectedCountryId={selectedMapCountryId}
                onSelectCountry={setSelectedMapCountryId}
                onOpenDiplomacy={handleOpenDiplomacy}
                onStartCrisis={(id) => {
                  playSound('radar');
                  updateGameState((prev) => startConflict(prev, id, 'crisis'));
                  showToast(lang === 'ar' ? 'تصاعدت أزمة دبلوماسية.' : 'Diplomatic crisis initiated.');
                }}
                onDeclareWar={(id) => {
                  playSound('radar');
                  setPendingWarTargetId(id);
                }}
                onReleaseCountry={(id) => {
                  const res = releaseControlledCountry(gameState, id);
                  playSound(res.ok ? 'peace' : 'error');
                  if (res.ok) updateGameState(() => res.state);
                  showToast(lang === 'ar' ? res.msgAr : res.msgEn);
                }}
                onUpdateState={updateGameState}
                onNotify={showToast}
              />
            )}
            {section === 'presidency' && <PresidencyView state={gameState} onUpdateState={updateGameState} />}
            {section === 'government' && <GovernmentView state={gameState} onUpdateState={updateGameState} />}
            {section === 'economy' && <EconomyView state={gameState} onUpdateState={updateGameState} />}
            {section === 'population' && <PopulationView state={gameState} onUpdateState={updateGameState} />}
            {section === 'industry' && <IndustryView state={gameState} onUpdateState={updateGameState} />}
            {section === 'resources' && <ResourcesView state={gameState} onUpdateState={updateGameState} />}
            {section === 'military' && <MilitaryView state={gameState} onUpdateState={updateGameState} />}
            {section === 'diplomacy' && (
              <DiplomacyCenter
                state={gameState}
                initialCountryId={dipInitialCountryId}
                onUpdateState={updateGameState}
              />
            )}
            {section === 'arab_league' && (
              <ArabLeagueView
                state={gameState}
                onUpdateState={updateGameState}
                onOpenDiplomacy={handleOpenDiplomacy}
                onNotify={showToast}
              />
            )}
            {section === 'aid_requests' && (
              <AidRequestsView
                state={gameState}
                onUpdateState={updateGameState}
                onOpenDiplomacy={handleOpenDiplomacy}
                onNotify={showToast}
              />
            )}
            {section === 'global_decisions' && (
              <GlobalDecisionsView
                state={gameState}
                onOpenDiplomacy={handleOpenDiplomacy}
              />
            )}
            {section === 'research' && <ResearchView state={gameState} onUpdateState={updateGameState} />}
            {section === 'trade' && <TradeView state={gameState} onUpdateState={updateGameState} />}
            {section === 'intelligence' && <IntelligenceView state={gameState} onUpdateState={updateGameState} />}
            {section === 'news' && <NewsView state={gameState} onUpdateState={updateGameState} />}
            {section === 'arms_magazine' && (
              <ArmsMagazineView
                state={gameState}
                onOpenDiplomacy={(countryId) => handleOpenDiplomacy(countryId)}
                onOpenMilitary={() => setSection('military')}
              />
            )}
            {section === 'stats' && <StatsView state={gameState} onUpdateState={updateGameState} />}
            {section === 'settings' && (
              <SettingsView
                state={gameState}
                onUpdateState={updateGameState}
                campaigns={campaigns}
                onManualSave={() => void persistState(gameState, true)}
                onExport={() => { exportSaveToFile(gameState); showToast(lang === 'ar' ? 'تم تنزيل ملف الحفظ.' : 'Save exported.'); }}
                onImport={(f) => void handleImportSave(f)}
                onLoadCampaign={(id) => void handleResume(id)}
                onDeleteCampaign={(id) => void handleDeleteCampaign(id)}
                onReturnTitle={() => setGameState(null)}
                onToggleLang={handleToggleLang}
              />
            )}
          </div>
        </main>
      </div>

      {/* Mobile Portrait Bottom Thumb Bar (5 grouped hubs, safe-area aware, hidden in landscape mode where slim rail takes over) */}
      <nav className="landscape-hide-bar bottom-nav-safe lg:hidden fixed bottom-0 left-0 right-0 z-30 rounded-t-2xl border-t border-white/12 bg-[#0e151e]/97 backdrop-blur-md shadow-[0_-8px_24px_rgba(0,0,0,0.45)] grid grid-cols-5 px-1 px-safe">
        {NAV_GROUPS.map((group) => {
          const Icon = group.icon;
          const active = activeGroup.key === group.key;
          const badge =
            group.key === 'diplomacy_group'
              ? gameState.unreadDiplomacy + pendingAidCount
              : group.key === 'world_group'
              ? openEventsCount
              : 0;
          return (
            <button
              key={group.key}
              onClick={() => {
                setSection(group.defaultSection);
                if (group.defaultSection === 'diplomacy' && gameState.unreadDiplomacy > 0) {
                  updateGameState((p) => ({ ...p, unreadDiplomacy: 0 }));
                }
              }}
              className={`relative android-press flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold min-h-[44px] transition ${
                active ? 'text-[#f2d080]' : 'text-[#8e9dac]'
              }`}
            >
              {active && (
                <span className="absolute top-0 inset-x-4 h-[2.5px] rounded-b-full bg-[#c9a24b]" />
              )}
              <span className="relative">
                <Icon className="w-[18px] h-[18px]" />
                {badge > 0 && (
                  <span className="absolute -top-1 -end-2 min-w-[14px] h-[14px] px-0.5 rounded-full bg-[#cf4a4a] text-[9px] font-bold text-white flex items-center justify-center num">
                    {badge > 9 ? '9+' : badge}
                  </span>
                )}
              </span>
              <span className="truncate">{lang === 'ar' ? group.labelAr : group.labelEn}</span>
            </button>
          );
        })}
      </nav>

      {/* Mobile Grouped Bottom Sheet (optional quick jump) */}
      {mobileMenuOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 bg-black/72 backdrop-blur-sm flex items-end"
          onClick={() => setMobileMenuOpen(false)}
        >
          <div
            className="w-full max-h-[82vh] rounded-t-3xl border-t border-white/15 bg-[#131c26] overflow-y-auto px-4 pt-2.5 pb-8 pb-safe shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1 rounded-full bg-white/25 mx-auto" />
            <div className="flex items-center justify-between px-1">
              <h2 className="text-base font-bold text-[#f5f7fa]">
                {lang === 'ar' ? 'أقسام إدارة الدولة' : 'State Departments'}
              </h2>
              <button
                onClick={() => setMobileMenuOpen(false)}
                aria-label={lang === 'ar' ? 'إغلاق' : 'Close'}
                className="p-2 rounded-full bg-white/6 text-[#b4c0cd] min-h-[40px] min-w-[40px] flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {/* Quick utility strip for phones (so header stays sleek on narrow screens) */}
            <div className="grid grid-cols-5 gap-1.5">
              <button
                onClick={() => { handleAdvanceDays(7); setMobileMenuOpen(false); }}
                className="android-press flex flex-col items-center justify-center gap-1 rounded-xl border border-[#c9a24b]/40 bg-[#0f1722] p-2 text-[10px] font-bold text-[#e2c170] min-h-[52px]"
              >
                <FastForward className="w-4 h-4 text-[#c9a24b]" />
                <span>{lang === 'ar' ? '+7 أيام' : '+7d'}</span>
              </button>
              <button
                onClick={() => { void persistState(gameState, true); setMobileMenuOpen(false); }}
                className="android-press flex flex-col items-center justify-center gap-1 rounded-xl border border-white/10 bg-[#0f1722] p-2 text-[10px] font-semibold text-[#dce3ea] min-h-[52px]"
              >
                <Save className="w-4 h-4 text-[#c9a24b]" />
                <span>{lang === 'ar' ? 'حفظ' : 'Save'}</span>
              </button>
              <button
                onClick={handleToggleSound}
                data-silent
                className={`android-press flex flex-col items-center justify-center gap-1 rounded-xl border p-2 text-[10px] font-semibold min-h-[52px] ${
                  soundOn ? 'border-[#2ca372]/45 bg-[#2ca372]/12 text-[#6fe0b0]' : 'border-white/10 bg-[#0f1722] text-[#98a6b5]'
                }`}
              >
                {soundOn ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
                <span>{lang === 'ar' ? 'الصوت' : 'Sound'}</span>
              </button>
              <button
                onClick={() => { setCheatBarOpen((v) => !v); setMobileMenuOpen(false); }}
                className={`android-press flex flex-col items-center justify-center gap-1 rounded-xl border p-2 text-[10px] font-semibold min-h-[52px] ${
                  gameState.cheatModeEnabled ? 'border-[#d6942a]/60 bg-[#d6942a]/15 text-[#f2b857]' : 'border-white/10 bg-[#0f1722] text-[#dce3ea]'
                }`}
              >
                <Sliders className="w-4 h-4" />
                <span>{lang === 'ar' ? 'غش' : 'Cheat'}</span>
              </button>
              <button
                onClick={() => { void handleRequestLandscape(); setMobileMenuOpen(false); }}
                className="android-press flex flex-col items-center justify-center gap-1 rounded-xl border border-white/10 bg-[#0f1722] p-2 text-[10px] font-semibold text-[#dce3ea] min-h-[52px]"
              >
                <Smartphone className="w-4 h-4 rotate-90 text-[#58a6c9]" />
                <span>{lang === 'ar' ? 'أفقي' : 'Rotate'}</span>
              </button>
            </div>
            {NAV_GROUPS.map((group) => (
              <div key={group.key} className="space-y-2">
                <div className="text-xs font-bold text-[#c9a24b] px-1">
                  {lang === 'ar' ? group.labelAr : group.labelEn}
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {group.items.map(({ key, icon: Icon }) => (
                    <button
                      key={key}
                      onClick={() => {
                        setSection(key);
                        setMobileMenuOpen(false);
                      }}
                      className={`android-press flex flex-col items-center justify-center gap-1 rounded-xl border p-2.5 text-[11px] font-semibold min-h-[60px] ${
                        section === key
                          ? 'border-[#c9a24b] bg-[#c9a24b]/16 text-[#f2d080]'
                          : 'border-white/10 bg-[#0f1722] text-[#c5d0dc]'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                      <span className="text-center leading-tight">{NAV_LABELS[key][lang]}</span>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* UN War Authorization Vote Modal */}
      {pendingWarTargetId && gameState.countries[pendingWarTargetId] && (() => {
        const tgt = gameState.countries[pendingWarTargetId];
        const preview = previewUnAttackVote(gameState, gameState.playerCountryId, pendingWarTargetId);
        return (
          <div
            className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
            onClick={() => setPendingWarTargetId(null)}
          >
            <div
              className="w-full sm:max-w-lg max-h-[90dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl border border-white/15 bg-[#131c26] p-4 sm:p-5 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] sm:pb-5 space-y-4 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="w-10 h-1 rounded-full bg-white/25 mx-auto sm:hidden" />
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-[#f5f7fa]">
                    {lang === 'ar'
                      ? `تصويت الأمم المتحدة قبل الهجوم على ${tgt.flag} ${tgt.nameAr}`
                      : `UN Vote Check Before Attacking ${tgt.flag} ${tgt.nameEn}`}
                  </h2>
                  <p className="text-xs text-[#98a6b5] mt-1">
                    {lang === 'ar' ? preview.reasonAr : preview.reasonEn}
                  </p>
                </div>
                <button
                  onClick={() => setPendingWarTargetId(null)}
                  className="p-1.5 text-[#8e9dac] hover:text-white min-h-[36px] min-w-[36px]"
                  aria-label={lang === 'ar' ? 'إغلاق' : 'Close'}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-3 gap-2 text-center num text-xs bg-[#0c1219] border border-white/8 rounded-xl p-3">
                <div>
                  <div className="text-[10px] text-[#7f8ea0]">{lang === 'ar' ? 'مؤيد' : 'For'}</div>
                  <div className="text-lg font-bold text-[#2ca372]">{preview.votesFor.length}</div>
                </div>
                <div>
                  <div className="text-[10px] text-[#7f8ea0]">{lang === 'ar' ? 'مطلوب' : 'Needed'}</div>
                  <div className="text-lg font-bold text-[#c9a24b]">{preview.neededVotes}</div>
                </div>
                <div>
                  <div className="text-[10px] text-[#7f8ea0]">{lang === 'ar' ? 'معارض / ممتنع' : 'Against / Abstain'}</div>
                  <div className="text-lg font-bold text-[#cf4a4a]">{preview.votesAgainst.length} / {preview.votesAbstain.length}</div>
                </div>
              </div>

              {!preview.wouldPass && (
                <div className="rounded-xl border border-[#cf4a4a]/45 bg-[#cf4a4a]/12 p-3 text-xs text-[#f5b0b0] leading-relaxed">
                  {lang === 'ar'
                    ? 'تحذير: لعدم توفر الأصوات الكافية، ستتحرك الأمم المتحدة فوراً بإصدار إدانة وعقوبات المستوى 1، يليها حظر تسليح (الشهر 3) وتدخل حفظ سلام دولي (الشهر 6) إن استمرت الحرب.'
                    : 'Warning: Without sufficient votes, the UN will immediately condemn and impose Level 1 sanctions, escalating to an arms embargo (mo 3) and peacekeeping intervention (mo 6).'}
                </div>
              )}

              <div className="flex flex-col sm:flex-row gap-2.5">
                <button
                  onClick={() => setPendingWarTargetId(null)}
                  className="flex-1 rounded-xl border border-white/15 py-2.5 text-xs font-semibold text-[#e6ebf0] hover:bg-white/6 min-h-[44px]"
                >
                  {lang === 'ar' ? 'تراجع وحل دبلوماسي' : 'Cancel'}
                </button>
                <button
                  onClick={() => {
                    const tid = pendingWarTargetId;
                    setPendingWarTargetId(null);
                    const voteRes = requestUnAttackVote(gameState, tid);
                    playSound('war_alert');
                    setTimeout(() => playSound('artillery'), 450);
                    updateGameState(() => startConflict(voteRes.state, tid, 'active_war'));
                    setSection('military');
                    showToast(
                      voteRes.ok
                        ? (lang === 'ar' ? 'صدر تفويض الأمم المتحدة وبدأت العمليات.' : 'UN mandate passed; war started.')
                        : (lang === 'ar' ? 'الأصوات غير كافية — تحركت الأمم المتحدة وفرضت عقوبات!' : 'Votes fell short — UN intervened with sanctions!')
                    );
                  }}
                  className={`flex-1 rounded-xl py-2.5 text-xs font-bold min-h-[44px] active:scale-[0.98] transition ${
                    preview.wouldPass
                      ? 'bg-[#2ca372] text-white hover:bg-[#35b882]'
                      : 'bg-[#cf4a4a] text-white hover:bg-[#de5c5c]'
                  }`}
                >
                  {preview.wouldPass
                    ? (lang === 'ar' ? 'اعتماد التفويض وشن الهجوم' : 'Launch UN-Backed Action')
                    : (lang === 'ar' ? 'شن الهجوم رغم رفض الأمم المتحدة' : 'Attack Anyway (UN Action)')}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      <OfflineIndicator lang={lang} />

      {toast && (
        <div className="fixed top-[62px] start-1/2 -translate-x-1/2 z-50 max-w-[calc(100vw-2rem)] text-center rounded-lg border border-[#c9a24b]/45 bg-[#192431] px-4 py-2 text-xs font-medium text-[#f5f7fa] shadow-xl">
          {toast}
        </div>
      )}
    </div>
  );
}
