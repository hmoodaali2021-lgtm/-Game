import React, { useMemo, useRef, useState } from 'react';
import { geoNaturalEarth1, geoPath } from 'd3-geo';
import { feature } from 'topojson-client';
import type { Topology, GeometryCollection } from 'topojson-specification';
import worldAtlas from 'world-atlas/countries-110m.json';
import {
  ZoomIn,
  ZoomOut,
  RotateCcw,
  MessageSquare,
  ShieldAlert,
  TrendingUp,
  Layers,
  X,
  Atom,
  HeartPulse,
  PackageCheck,
} from 'lucide-react';
import { SEA_ZONES } from '../data/strategicData';
import { calculateMilitaryPower, getEffectiveBases } from '../engine/simulation';
import {
  ensureInitialCrises,
  getCountryNuclearInfo,
  sendCrisisDefenseAid,
} from '../engine/globalSystems';
import { playSound } from '../services/soundEngine';
import {
  formatMoneyB,
  formatPopM,
  getRelationCategory,
  RELATION_LABELS,
} from '../data/translations';
import type { CountryData, GameState, MapLayer } from '../types/game';

interface WorldMapViewProps {
  state: GameState;
  selectedCountryId: string;
  onSelectCountry: (countryId: string) => void;
  onOpenDiplomacy: (countryId: string) => void;
  onStartCrisis: (countryId: string) => void;
  onDeclareWar: (countryId: string) => void;
  onReleaseCountry?: (countryId: string) => void;
  onUpdateState?: (updater: (prev: GameState) => GameState) => void;
  onNotify?: (msg: string) => void;
}

const WIDTH = 960;
const HEIGHT = 560;

// Pre-compute GeoJSON features once at module load (super fast on Android!)
const topo = worldAtlas as unknown as Topology<{ countries: GeometryCollection }>;
const ALL_FEATURES = feature(topo, topo.objects.countries).features;

const projection = geoNaturalEarth1()
  .center([52, 14])
  .scale(390)
  .translate([WIDTH / 2, HEIGHT / 2]);

const pathGenerator = geoPath().projection(projection);

export const WorldMapView: React.FC<WorldMapViewProps> = ({
  state,
  selectedCountryId,
  onSelectCountry,
  onOpenDiplomacy,
  onStartCrisis,
  onDeclareWar,
  onReleaseCountry,
  onUpdateState,
  onNotify,
}) => {
  const lang = state.language;
  const [layer, setLayer] = useState<MapLayer>('political');
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const dragOrigin = useRef({ x: 0, y: 0, px: 0, py: 0 });
  const [drawerOpen, setDrawerOpen] = useState(true);

  const isoToCountry = useMemo(() => {
    const map: Record<string, CountryData> = {};
    for (const c of Object.values(state.countries)) {
      map[c.isoNumeric] = c;
    }
    return map;
  }, [state.countries]);

  const player = state.countries[state.playerCountryId];
  const selected = state.countries[selectedCountryId] ?? player;
  const relationToSelected = state.relations[player.id]?.[selected.id] ?? 0;
  const relCat = getRelationCategory(relationToSelected);

  const activeWarWithSelected = state.conflicts.find(
    (c) =>
      c.status === 'active_war' &&
      ((c.attackerId === player.id && c.defenderId === selected.id) ||
        (c.attackerId === selected.id && c.defenderId === player.id))
  );

  const activeCrisisOnSelected = useMemo(
    () => ensureInitialCrises(state).find((cr) => cr.countryId === selected.id && cr.status === 'active'),
    [state, selected.id]
  );
  const selectedNuclear = getCountryNuclearInfo(selected);

  const getFill = (c: CountryData | undefined): string => {
    if (!c) return '#16202c'; // Europe/Americas/Oceania muted silhouette ready for future expansion
    if (c.id === player.id && layer === 'diplomacy') return '#c9a24b';

    switch (layer) {
      case 'political':
        if (c.overlordId) {
          if (c.controlMode === 'full_annexation') return c.overlordId === player.id ? '#a68232' : '#8a3e3e';
          if (c.controlMode === 'regime_change') return c.overlordId === player.id ? '#2e7d62' : '#4a6278';
          if (c.controlMode === 'resource_seizure') return c.overlordId === player.id ? '#8f6b32' : '#6e5232';
        }
        return c.color;
      case 'economy': {
        if (c.economy.gdpB > 2000) return '#2ca372';
        if (c.economy.gdpB > 400) return '#3a8474';
        if (c.economy.gdpB > 120) return '#4a6b82';
        return '#2b3e52';
      }
      case 'military': {
        const pwr = calculateMilitaryPower(c);
        if (pwr > 25000) return '#b54545';
        if (pwr > 10000) return '#c96f3a';
        if (pwr > 4000) return '#b59245';
        return '#3b4e63';
      }
      case 'resources': {
        const oilGas = (c.resources.oil?.production ?? 0) + (c.resources.gas?.production ?? 0);
        const minerals = (c.resources.gold?.production ?? 0) + (c.resources.lithium?.production ?? 0) + (c.resources.uranium?.production ?? 0);
        if (oilGas > 22) return '#c9a24b';
        if (minerals > 14) return '#58a6c9';
        if ((c.resources.agriculture?.production ?? 0) > 10) return '#3e8057';
        return '#2d3b4d';
      }
      case 'diplomacy': {
        const r = state.relations[player.id]?.[c.id] ?? 0;
        return RELATION_LABELS[getRelationCategory(r)].color;
      }
      case 'trade': {
        const isPartner = player.tradePartners.some((t) => t.countryId === c.id);
        return c.id === player.id ? '#c9a24b' : isPartner ? '#2ca372' : '#243242';
      }
      default:
        return c.color;
    }
  };

  // Pointer drag handlers for pan
  const onPointerDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('button')) return;
    setDragging(true);
    dragOrigin.current = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (!dragging) return;
    setPan({
      x: dragOrigin.current.px + (e.clientX - dragOrigin.current.x),
      y: dragOrigin.current.py + (e.clientY - dragOrigin.current.y),
    });
  };
  const onPointerUp = () => setDragging(false);

  const onWheel = (e: React.WheelEvent) => {
    const delta = e.deltaY < 0 ? 0.2 : -0.2;
    setZoom((z) => Math.max(0.85, Math.min(4.2, Number((z + delta).toFixed(2)))));
  };

  const tradeArcs = useMemo(() => {
    if (layer !== 'trade' && layer !== 'political') return [];
    const srcCoords = projection(player.capitalCoords);
    if (!srcCoords) return [];
    return player.tradePartners
      .map((tp) => {
        const dest = state.countries[tp.countryId];
        if (!dest) return null;
        const dstCoords = projection(dest.capitalCoords);
        if (!dstCoords) return null;
        const mx = (srcCoords[0] + dstCoords[0]) / 2;
        const my = (srcCoords[1] + dstCoords[1]) / 2 - Math.abs(srcCoords[0] - dstCoords[0]) * 0.14;
        return {
          id: `${player.id}_${dest.id}`,
          d: `M ${srcCoords[0]} ${srcCoords[1]} Q ${mx} ${my} ${dstCoords[0]} ${dstCoords[1]}`,
          volume: tp.volumeB,
        };
      })
      .filter(Boolean) as { id: string; d: string; volume: number }[];
  }, [layer, player, state.countries]);

  const layers: { key: MapLayer; ar: string; en: string }[] = [
    { key: 'political', ar: 'سياسية', en: 'Political' },
    { key: 'economy', ar: 'اقتصادية', en: 'Economy' },
    { key: 'military', ar: 'عسكرية', en: 'Military' },
    { key: 'resources', ar: 'موارد', en: 'Resources' },
    { key: 'diplomacy', ar: 'دبلوماسية', en: 'Diplomacy' },
    { key: 'trade', ar: 'تجارة', en: 'Trade' },
  ];

  const legendItems = (): { label: string; color: string }[] => {
    if (layer === 'economy') {
      return [
        { label: lang === 'ar' ? '> $2 تريليون' : '> $2T', color: '#2ca372' },
        { label: '$400B–$2T', color: '#3a8474' },
        { label: '$120B–$400B', color: '#4a6b82' },
        { label: '< $120B', color: '#2b3e52' },
      ];
    }
    if (layer === 'military') {
      return [
        { label: lang === 'ar' ? 'قوة كبرى' : 'Major Power', color: '#b54545' },
        { label: lang === 'ar' ? 'متقدمة' : 'Regional Power', color: '#c96f3a' },
        { label: lang === 'ar' ? 'متوسطة' : 'Moderate', color: '#b59245' },
        { label: lang === 'ar' ? 'أسطول بحري' : 'Deployed Fleet', color: '#58a6c9' },
        { label: lang === 'ar' ? 'قاعدة عسكرية' : 'Military Base', color: '#e2c170' },
        { label: lang === 'ar' ? 'موقع أسلحة منشورة' : 'Stationed Weapons', color: '#2ca372' },
      ];
    }
    if (layer === 'resources') {
      return [
        { label: lang === 'ar' ? 'نفط وغاز' : 'Oil & Gas', color: '#c9a24b' },
        { label: lang === 'ar' ? 'معادن استراتيجية' : 'Strategic Minerals', color: '#58a6c9' },
        { label: lang === 'ar' ? 'زراعة ومياه' : 'Agriculture', color: '#3e8057' },
      ];
    }
    if (layer === 'diplomacy') {
      return [
        { label: RELATION_LABELS.ally[lang], color: RELATION_LABELS.ally.color },
        { label: RELATION_LABELS.cooperative[lang], color: RELATION_LABELS.cooperative.color },
        { label: RELATION_LABELS.neutral[lang], color: RELATION_LABELS.neutral.color },
        { label: RELATION_LABELS.tense[lang], color: RELATION_LABELS.tense.color },
        { label: RELATION_LABELS.hostile[lang], color: RELATION_LABELS.hostile.color },
      ];
    }
    if (layer === 'trade') {
      return [
        { label: lang === 'ar' ? 'دولتك' : 'Your Nation', color: '#c9a24b' },
        { label: lang === 'ar' ? 'شريك تجاري رئيسي' : 'Trade Partner', color: '#2ca372' },
      ];
    }
    return [];
  };

  return (
    <div className="flex flex-col lg:flex-row gap-3 sm:gap-4 h-full lg:min-h-[70dvh]">
      {/* Map canvas container */}
      <div className="landscape-map flex-1 flex flex-col rounded-xl border border-white/10 bg-[#0b131d] overflow-hidden relative h-[52dvh] min-h-[300px] sm:h-auto sm:min-h-[420px]">
        {/* Map toolbar */}
        <div className="flex items-center justify-between gap-1.5 px-2 sm:px-3 py-2 border-b border-white/8 bg-[#111924]/95 z-10">
          <div className="no-scrollbar flex items-center gap-1 overflow-x-auto min-w-0 flex-1">
            <Layers className="w-4 h-4 text-[#c9a24b] shrink-0 me-1" />
            {layers.map((l) => (
              <button
                key={l.key}
                onClick={() => setLayer(l.key)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition min-h-[34px] ${
                  layer === l.key
                    ? 'bg-[#c9a24b] text-[#0c1219] font-semibold'
                    : 'text-[#98a6b5] hover:bg-white/6 hover:text-white'
                }`}
              >
                {lang === 'ar' ? l.ar : l.en}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              onClick={() => setZoom((z) => Math.min(4.2, Number((z + 0.35).toFixed(2))))}
              aria-label={lang === 'ar' ? 'تكبير' : 'Zoom in'}
              className="p-2 rounded-md text-[#b4c0cd] hover:bg-white/8 min-h-[36px] min-w-[36px] flex items-center justify-center"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
            <button
              onClick={() => setZoom((z) => Math.max(0.85, Number((z - 0.35).toFixed(2))))}
              aria-label={lang === 'ar' ? 'تصغير' : 'Zoom out'}
              className="p-2 rounded-md text-[#b4c0cd] hover:bg-white/8 min-h-[36px] min-w-[36px] flex items-center justify-center"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <button
              onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }); }}
              aria-label={lang === 'ar' ? 'إعادة الضبط' : 'Reset map'}
              className="p-2 rounded-md text-[#b4c0cd] hover:bg-white/8 min-h-[36px] min-w-[36px] flex items-center justify-center"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* SVG interactive map */}
        <div
          className="flex-1 relative overflow-hidden touch-none select-none cursor-grab active:cursor-grabbing"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerLeave={onPointerUp}
          onWheel={onWheel}
        >
          <svg
            viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
            className="w-full h-full"
            style={{
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
              transformOrigin: 'center center',
            }}
          >
            {/* Ocean grid backdrop */}
            <rect width={WIDTH} height={HEIGHT} fill="#0b131d" />
            {[120, 240, 360, 480].map((y) => (
              <line key={`h${y}`} x1={0} y1={y} x2={WIDTH} y2={y} stroke="rgba(255,255,255,0.03)" strokeDasharray="4 6" />
            ))}
            {[160, 320, 480, 640, 800].map((x) => (
              <line key={`v${x}`} x1={x} y1={0} x2={x} y2={HEIGHT} stroke="rgba(255,255,255,0.03)" strokeDasharray="4 6" />
            ))}

            {/* Country borders */}
            <g>
              {ALL_FEATURES.map((feat, idx) => {
                const iso = String(feat.id ?? '').padStart(3, '0');
                const country = isoToCountry[iso];
                const d = pathGenerator(feat);
                if (!d) return null;
                const isSelected = country && country.id === selected.id;
                const isPlayer = country && country.id === player.id;
                return (
                  <path
                    key={iso !== '000' ? `${iso}_${idx}` : `f_${idx}`}
                    d={d}
                    className={country ? 'map-country cursor-pointer' : ''}
                    fill={getFill(country)}
                    stroke={isSelected ? '#e2c170' : isPlayer ? '#f0f3f7' : country ? 'rgba(12,18,25,0.78)' : 'rgba(255,255,255,0.05)'}
                    strokeWidth={isSelected ? 1.8 : isPlayer ? 1.3 : 0.6}
                    onClick={(ev) => {
                      ev.stopPropagation();
                      if (country) {
                        onSelectCountry(country.id);
                        setDrawerOpen(true);
                      }
                    }}
                  >
                    {country && (
                      <title>
                        {`${country.flag} ${lang === 'ar' ? country.nameAr : country.nameEn}`}
                      </title>
                    )}
                  </path>
                );
              })}
            </g>

            {/* Trade route arcs */}
            {tradeArcs.length > 0 && (
              <g pointerEvents="none">
                {tradeArcs.map((arc) => (
                  <path
                    key={arc.id}
                    d={arc.d}
                    fill="none"
                    stroke={layer === 'trade' ? '#c9a24b' : 'rgba(201,162,75,0.38)'}
                    strokeWidth={layer === 'trade' ? Math.max(1.2, Math.min(3.5, arc.volume / 35)) : 1}
                    strokeDasharray="4 4"
                  />
                ))}
              </g>
            )}

            {/* Capital markers & major labels */}
            <g pointerEvents="none">
              {Object.values(state.countries).map((c) => {
                const pt = projection(c.capitalCoords);
                if (!pt) return null;
                const isSel = c.id === selected.id;
                const isPl = c.id === player.id;
                return (
                  <g key={`cap_${c.id}`} transform={`translate(${pt[0]}, ${pt[1]})`}>
                    <circle
                      r={isPl ? 4.2 : isSel ? 3.8 : c.isMajor ? 2.6 : 1.7}
                      fill={isPl ? '#e2c170' : isSel ? '#ffffff' : 'rgba(230,235,240,0.75)'}
                      stroke="#0c1219"
                      strokeWidth={0.9}
                    />
                    {(c.isMajor || isSel || isPl || zoom >= 1.8) && (
                      <text
                        y={-6}
                        textAnchor="middle"
                        fontSize={isPl || isSel ? 9 : 7.2}
                        fontWeight={isPl || isSel ? 700 : 400}
                        fill={isPl ? '#f5dc93' : '#e6ebf0'}
                        stroke="#0b131d"
                        strokeWidth={2.2}
                        paintOrder="stroke"
                      >
                        {lang === 'ar' ? c.nameAr : c.nameEn}
                      </text>
                    )}
                  </g>
                );
              })}
            </g>

            {/* Deployed Military Bases & Naval Fleets at Sea */}
            {(layer === 'military' || layer === 'political') && (
              <g pointerEvents="none">
                {(player.military.bases ? getEffectiveBases(player) : []).map((base) => {
                  const pt = projection(base.coords);
                  if (!pt) return null;
                  return (
                    <g key={`base_${base.id}`} transform={`translate(${pt[0]}, ${pt[1]})`}>
                      <rect
                        x={-3.6}
                        y={-3.6}
                        width={7.2}
                        height={7.2}
                        fill="#e2c170"
                        stroke="#0c1219"
                        strokeWidth={1}
                      />
                      {layer === 'military' && (
                        <text
                          y={11}
                          textAnchor="middle"
                          fontSize={6.5}
                          fill="#f5dc93"
                          stroke="#0b131d"
                          strokeWidth={1.8}
                          paintOrder="stroke"
                        >
                          {lang === 'ar' ? base.nameAr : base.nameEn}
                        </text>
                      )}
                    </g>
                  );
                })}
                {(player.military.fleets ?? []).map((fleet, idx) => {
                  const zone = SEA_ZONES.find((z) => z.id === fleet.seaZoneId);
                  if (!zone) return null;
                  const pt = projection(zone.coords);
                  if (!pt) return null;
                  const ox = (idx % 3 - 1) * 9;
                  const oy = Math.floor(idx / 3) * 8;
                  return (
                    <g key={`flt_${fleet.id}`} transform={`translate(${pt[0] + ox}, ${pt[1] + oy})`}>
                      <polygon
                        points="0,-5.5 5.5,0 0,5.5 -5.5,0"
                        fill="#58a6c9"
                        stroke="#0c1219"
                        strokeWidth={1}
                      />
                      <text
                        y={-8}
                        textAnchor="middle"
                        fontSize={6.5}
                        fontWeight={700}
                        fill="#8ed4f2"
                        stroke="#0b131d"
                        strokeWidth={1.8}
                        paintOrder="stroke"
                      >
                        {`${fleet.shipsCount}⚓ ${lang === 'ar' ? zone.nameAr : zone.nameEn}`}
                      </text>
                    </g>
                  );
                })}
                {(player.military.weaponDeployments ?? []).map((wd) => {
                  const pt = projection(wd.coords);
                  if (!pt) return null;
                  const fill = wd.branch === 'air' ? '#58a6c9' : wd.branch === 'naval' ? '#4a9ec9' : '#2ca372';
                  return (
                    <g key={`wdp_${wd.id}`} transform={`translate(${pt[0]}, ${pt[1]})`}>
                      <polygon
                        points="0,-5 4.8,3.6 -4.8,3.6"
                        fill={fill}
                        stroke="#0c1219"
                        strokeWidth={0.9}
                      />
                      {layer === 'military' && (
                        <text
                          y={11}
                          textAnchor="middle"
                          fontSize={6.1}
                          fill="#b5f2d6"
                          stroke="#0b131d"
                          strokeWidth={1.7}
                          paintOrder="stroke"
                        >
                          {`${wd.quantity}× ${lang === 'ar' ? wd.regionNameAr : wd.regionNameEn}`}
                        </text>
                      )}
                    </g>
                  );
                })}
              </g>
            )}
          </svg>

          {/* Compact legend */}
          {legendItems().length > 0 && (
            <div className="absolute bottom-2 start-2 max-w-[calc(100%-1rem)] flex flex-wrap items-center gap-x-2.5 gap-y-1 rounded-lg border border-white/10 bg-[#0c1219]/90 px-2.5 py-1.5 text-[10px] sm:text-[11px] text-[#b4c0cd]">
              {legendItems().map((it) => (
                <span key={it.label} className="inline-flex items-center gap-1">
                  <span className="inline-block w-2 h-2 rounded-xs shrink-0" style={{ backgroundColor: it.color }} />
                  <span>{it.label}</span>
                </span>
              ))}
            </div>
          )}

          {!drawerOpen && (
            <button
              onClick={() => setDrawerOpen(true)}
              className="absolute top-3 end-3 rounded-lg border border-[#c9a24b]/40 bg-[#131c26]/95 px-3 py-2 text-xs font-semibold text-[#e6ebf0]"
            >
              {selected.flag} {lang === 'ar' ? selected.nameAr : selected.nameEn}
            </button>
          )}
        </div>
      </div>

      {/* Selected Country Inspection Panel */}
      {drawerOpen && (
        <aside className="lg:w-[320px] xl:w-[340px] shrink-0 rounded-xl border border-white/10 bg-[#131c26] p-3.5 sm:p-5 flex flex-col gap-3 sm:gap-4 max-h-[60dvh] lg:max-h-[75dvh] overflow-y-auto">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-3 min-w-0">
              <span className="text-3xl shrink-0">{selected.flag}</span>
              <div className="min-w-0">
                <h2 className="text-lg font-bold text-[#f5f7fa] truncate">
                  {lang === 'ar' ? selected.nameAr : selected.nameEn}
                </h2>
                <p className="text-xs text-[#98a6b5] truncate">
                  {lang === 'ar' ? `${selected.capitalAr} · ${selected.government.systemAr}` : `${selected.capitalEn} · ${selected.government.systemEn}`}
                </p>
              </div>
            </div>
            <button
              onClick={() => setDrawerOpen(false)}
              aria-label={lang === 'ar' ? 'إغلاق اللوحة' : 'Close panel'}
              className="p-1.5 text-[#7f8ea0] hover:text-white lg:hidden"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {selected.id !== player.id && (
            <div className="flex items-center justify-between border-y border-white/8 py-2.5 text-xs">
              <span className="text-[#8e9dac]">{lang === 'ar' ? 'العلاقة الدبلوماسية' : 'Relations'}</span>
              <span className="font-semibold num" style={{ color: RELATION_LABELS[relCat].color }}>
                {RELATION_LABELS[relCat][lang]} ({relationToSelected > 0 ? '+' : ''}{relationToSelected})
              </span>
            </div>
          )}

          {selected.unSanctions?.active && (
            <div className="rounded-lg border border-[#cf4a4a]/45 bg-[#cf4a4a]/12 p-3 text-xs text-[#f2a0a0] space-y-0.5">
              <div className="font-bold">
                {lang === 'ar'
                  ? `عقوبات الأمم المتحدة نشطة (المستوى ${selected.unSanctions.level})`
                  : `UN Sanctions Active (Level ${selected.unSanctions.level})`}
              </div>
              <div className="text-[11px] opacity-90">
                {lang === 'ar' ? selected.unSanctions.reasonAr : selected.unSanctions.reasonEn}
              </div>
            </div>
          )}

          {selected.overlordId && selected.controlMode && (() => {
            const ov = state.countries[selected.overlordId];
            const modeLabel =
              selected.controlMode === 'full_annexation'
                ? (lang === 'ar' ? 'ضم وسيطرة كاملة' : 'Full Annexation')
                : selected.controlMode === 'regime_change'
                ? (lang === 'ar' ? 'حكومة موالية تابعة' : 'Aligned Regime')
                : (lang === 'ar' ? 'سيطرة على الموارد الطبيعية' : 'Resource Control');
            return (
              <div className="rounded-lg border border-[#c9a24b]/45 bg-[#c9a24b]/10 p-3 text-xs space-y-2">
                <div className="text-[#f2d080] font-semibold">
                  {lang === 'ar'
                    ? `${modeLabel} تحت سيطرة ${ov?.flag ?? ''} ${ov?.nameAr ?? ''}`
                    : `${modeLabel} under ${ov?.flag ?? ''} ${ov?.nameEn ?? ''}`}
                </div>
                {selected.overlordId === player.id && onReleaseCountry && (
                  <button
                    onClick={() => onReleaseCountry(selected.id)}
                    className="w-full rounded-md border border-[#2ca372]/50 bg-[#2ca372]/15 py-2 text-[11px] font-semibold text-[#7fe6bc] hover:bg-[#2ca372]/25 min-h-[38px]"
                  >
                    {lang === 'ar' ? 'إنهاء السيطرة واستعادة السيادة' : 'End Control & Restore Sovereignty'}
                  </button>
                )}
              </div>
            );
          })()}

          {activeWarWithSelected && (
            <div className="rounded-lg border border-[#cf4a4a]/40 bg-[#cf4a4a]/10 p-3 text-xs text-[#f09b9b]">
              {lang === 'ar'
                ? `حرب نشطة · السيطرة الميدانية: ${activeWarWithSelected.frontControlPct}%`
                : `Active War · Front control: ${activeWarWithSelected.frontControlPct}%`}
            </div>
          )}

          {selectedNuclear.status !== 'none' && (
            <div className={`rounded-lg border px-3 py-2 text-xs flex items-center justify-between gap-2 ${
              selectedNuclear.status === 'military'
                ? 'border-[#cf4a4a]/45 bg-[#cf4a4a]/12 text-[#f5b0b0]'
                : 'border-[#58a6c9]/45 bg-[#58a6c9]/12 text-[#9ed8f2]'
            }`}>
              <span className="inline-flex items-center gap-1.5 font-semibold">
                <Atom className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {selectedNuclear.status === 'military'
                    ? (lang === 'ar' ? 'برنامج نووي عسكري' : 'Military Nuclear Program')
                    : (lang === 'ar' ? 'برنامج نووي سلمي' : 'Peaceful Nuclear Program')}
                </span>
              </span>
              <span className="num font-bold">{selectedNuclear.enrichmentPct}%</span>
            </div>
          )}

          {activeCrisisOnSelected && (
            <div className="rounded-lg border border-[#d6942a]/55 bg-[#d6942a]/12 p-3 text-xs space-y-2">
              <div className="flex items-start justify-between gap-2">
                <span className="font-bold text-[#f2c472]">
                  {lang === 'ar' ? activeCrisisOnSelected.titleAr : activeCrisisOnSelected.titleEn}
                </span>
                <span className="num font-bold text-[#f09b9b] shrink-0">
                  {activeCrisisOnSelected.severity}%
                </span>
              </div>
              {onUpdateState && (
                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    onClick={() => {
                      const res = sendCrisisDefenseAid(state, activeCrisisOnSelected.id, 'weapons');
                      playSound(res.ok ? 'arms_order' : 'error');
                      if (res.ok) onUpdateState(() => res.state);
                      onNotify?.(lang === 'ar' ? res.msgAr : res.msgEn);
                    }}
                    className="rounded-md bg-[#cf4a4a]/25 border border-[#cf4a4a]/45 px-1.5 py-1.5 text-[10px] font-bold text-[#ffd1d1] hover:bg-[#cf4a4a]/35 min-h-[34px]"
                  >
                    {lang === 'ar' ? 'أسلحة $1.2B' : 'Arms $1.2B'}
                  </button>
                  <button
                    onClick={() => {
                      const res = sendCrisisDefenseAid(state, activeCrisisOnSelected.id, 'supplies');
                      playSound(res.ok ? 'confirm' : 'error');
                      if (res.ok) onUpdateState(() => res.state);
                      onNotify?.(lang === 'ar' ? res.msgAr : res.msgEn);
                    }}
                    className="inline-flex items-center justify-center gap-0.5 rounded-md bg-[#c9a24b]/20 border border-[#c9a24b]/45 px-1.5 py-1.5 text-[10px] font-bold text-[#f5dc93] hover:bg-[#c9a24b]/30 min-h-[34px]"
                  >
                    <PackageCheck className="w-3 h-3 shrink-0" />
                    <span>{lang === 'ar' ? 'إمداد' : 'Supply'}</span>
                  </button>
                  <button
                    onClick={() => {
                      const res = sendCrisisDefenseAid(state, activeCrisisOnSelected.id, 'medical');
                      playSound(res.ok ? 'peace' : 'error');
                      if (res.ok) onUpdateState(() => res.state);
                      onNotify?.(lang === 'ar' ? res.msgAr : res.msgEn);
                    }}
                    className="inline-flex items-center justify-center gap-0.5 rounded-md bg-[#2ca372]/20 border border-[#2ca372]/45 px-1.5 py-1.5 text-[10px] font-bold text-[#8ef0c7] hover:bg-[#2ca372]/30 min-h-[34px]"
                  >
                    <HeartPulse className="w-3 h-3 shrink-0" />
                    <span>{lang === 'ar' ? 'إسعاف' : 'Medic'}</span>
                  </button>
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-xs">
            <div>
              <div className="text-[#7f8ea0]">{lang === 'ar' ? 'الناتج المحلي' : 'GDP'}</div>
              <div className="text-sm font-semibold text-[#f0f3f7] num mt-0.5">{formatMoneyB(selected.economy.gdpB, lang)}</div>
            </div>
            <div>
              <div className="text-[#7f8ea0]">{lang === 'ar' ? 'نصيب الفرد' : 'GDP / Capita'}</div>
              <div className="text-sm font-semibold text-[#f0f3f7] num mt-0.5">${selected.economy.gdpPerCapita.toLocaleString()}</div>
            </div>
            <div>
              <div className="text-[#7f8ea0]">{lang === 'ar' ? 'السكان' : 'Population'}</div>
              <div className="text-sm font-semibold text-[#f0f3f7] num mt-0.5">{formatPopM(selected.population.totalM, lang)}</div>
            </div>
            <div>
              <div className="text-[#7f8ea0]">{lang === 'ar' ? 'الاستقرار' : 'Stability'}</div>
              <div className="text-sm font-semibold text-[#f0f3f7] num mt-0.5">{Math.round(selected.government.stability)}%</div>
            </div>
            <div>
              <div className="text-[#7f8ea0]">{lang === 'ar' ? 'التضخم' : 'Inflation'}</div>
              <div className="text-sm font-semibold text-[#f0f3f7] num mt-0.5">{selected.economy.inflationPct}%</div>
            </div>
            <div>
              <div className="text-[#7f8ea0]">{lang === 'ar' ? 'البطالة' : 'Unemployment'}</div>
              <div className={`text-sm font-semibold num mt-0.5 ${selected.economy.unemploymentPct >= 15 ? 'text-[#f09b9b]' : selected.economy.unemploymentPct <= 5 ? 'text-[#6fe0b0]' : 'text-[#f0f3f7]'}`}>
                {selected.economy.unemploymentPct}%
              </div>
            </div>
            <div>
              <div className="text-[#7f8ea0]">{lang === 'ar' ? 'القوة العسكرية' : 'Military Power'}</div>
              <div className="text-sm font-semibold text-[#f0f3f7] num mt-0.5">{calculateMilitaryPower(selected).toLocaleString()}</div>
            </div>
            <div>
              <div className="text-[#7f8ea0]">{lang === 'ar' ? 'البنية التحتية' : 'Infrastructure'}</div>
              <div className="text-sm font-semibold text-[#f0f3f7] num mt-0.5">{Math.round(selected.economy.infrastructureIndex)}%</div>
            </div>
          </div>

          {/* Actions for foreign country */}
          {selected.id !== player.id && (
            <div className="flex flex-col gap-2 pt-1">
              <button
                onClick={() => onOpenDiplomacy(selected.id)}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#c9a24b] py-2.5 text-sm font-bold text-[#0c1219] hover:bg-[#e2c170] transition min-h-[44px]"
              >
                <MessageSquare className="w-4 h-4" />
                <span>{lang === 'ar' ? 'التواصل الدبلوماسي والتفاوض' : 'Open Diplomatic Channel'}</span>
              </button>
              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={() => onStartCrisis(selected.id)}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-white/12 py-2 text-xs font-medium text-[#d6942a] hover:bg-white/5 min-h-[40px]"
                >
                  <TrendingUp className="w-3.5 h-3.5" />
                  <span>{lang === 'ar' ? 'تصعيد أزمة' : 'Raise Crisis'}</span>
                </button>
                <button
                  onClick={() => onDeclareWar(selected.id)}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#cf4a4a]/35 py-2 text-xs font-medium text-[#e87a7a] hover:bg-[#cf4a4a]/10 min-h-[40px]"
                >
                  <ShieldAlert className="w-3.5 h-3.5" />
                  <span>{lang === 'ar' ? 'إعلان حرب' : 'Declare War'}</span>
                </button>
              </div>
            </div>
          )}

          {/* Administrative divisions */}
          <div className="border-t border-white/8 pt-3">
            <h3 className="text-xs font-semibold text-[#c9a24b] mb-2">
              {lang === 'ar' ? 'التقسيمات الإدارية الرئيسية' : 'Major Administrative Regions'}
            </h3>
            <div className="divide-y divide-white/6 text-xs">
              {selected.divisions.map((div) => (
                <div key={div.nameEn} className="flex items-center justify-between py-2">
                  <span className="text-[#e6ebf0]">{lang === 'ar' ? div.nameAr : div.nameEn}</span>
                  <span className="text-[#8e9dac] num">{div.populationM}M · {div.infrastructurePct}%</span>
                </div>
              ))}
            </div>
          </div>

          <p className="text-[10.5px] text-[#6f7f91] leading-relaxed border-t border-white/6 pt-2">
            {lang === 'ar' ? selected.sourceNoteAr : selected.sourceNoteEn}
          </p>
        </aside>
      )}
    </div>
  );
};
