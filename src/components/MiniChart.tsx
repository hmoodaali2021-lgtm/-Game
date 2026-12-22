import React from 'react';

interface SeriesChartProps {
  data: { label: string; value: number }[];
  color?: string;
  height?: number;
  suffix?: string;
  prefix?: string;
}

export const MiniLineChart: React.FC<SeriesChartProps> = ({
  data,
  color = '#c9a24b',
  height = 140,
  suffix = '',
  prefix = '',
}) => {
  if (!data || data.length === 0) return null;

  const width = 460;
  const padX = 12;
  const padY = 18;
  const values = data.map((d) => d.value);
  const minVal = Math.min(...values);
  const maxVal = Math.max(...values);
  const span = Math.max(0.01, maxVal - minVal);

  const pts = data.map((d, i) => {
    const x = padX + (data.length === 1 ? (width - padX * 2) / 2 : (i / (data.length - 1)) * (width - padX * 2));
    const y = padY + (1 - (d.value - minVal) / span) * (height - padY * 2 - 14);
    return { x, y, ...d };
  });

  const linePath = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  const areaPath = `${linePath} L ${pts[pts.length - 1].x.toFixed(1)} ${(height - 20).toFixed(1)} L ${pts[0].x.toFixed(1)} ${(height - 20).toFixed(1)} Z`;

  return (
    <div dir="ltr" className="w-full">
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full overflow-visible" style={{ height }}>
        <defs>
          <linearGradient id={`grad-${color.replace('#', '')}`} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.28" />
            <stop offset="100%" stopColor={color} stopOpacity="0.02" />
          </linearGradient>
        </defs>
        <line x1={padX} y1={padY} x2={width - padX} y2={padY} stroke="rgba(255,255,255,0.06)" />
        <line x1={padX} y1={(height - 20 + padY) / 2} x2={width - padX} y2={(height - 20 + padY) / 2} stroke="rgba(255,255,255,0.06)" />
        <line x1={padX} y1={height - 20} x2={width - padX} y2={height - 20} stroke="rgba(255,255,255,0.1)" />

        <path d={areaPath} fill={`url(#grad-${color.replace('#', '')})`} />
        <path d={linePath} fill="none" stroke={color} strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" />

        {pts.length > 0 && (
          <circle cx={pts[pts.length - 1].x} cy={pts[pts.length - 1].y} r="4" fill={color} stroke="#0c1219" strokeWidth="2" />
        )}

        <text x={padX} y={padY - 5} fill="#98a6b5" fontSize="10" fontFamily="IBM Plex Mono, monospace">
          {prefix}{maxVal.toFixed(maxVal >= 100 ? 0 : 1)}{suffix}
        </text>
        <text x={padX} y={height - 24} fill="#6f7f91" fontSize="10" fontFamily="IBM Plex Mono, monospace">
          {prefix}{minVal.toFixed(minVal >= 100 ? 0 : 1)}{suffix}
        </text>
        {data.length > 1 && (
          <>
            <text x={padX} y={height - 4} fill="#6f7f91" fontSize="9.5" fontFamily="IBM Plex Mono, monospace">
              {data[0].label}
            </text>
            <text x={width - padX} y={height - 4} fill="#98a6b5" fontSize="9.5" textAnchor="end" fontFamily="IBM Plex Mono, monospace">
              {data[data.length - 1].label}
            </text>
          </>
        )}
      </svg>
    </div>
  );
};

interface BarMeterProps {
  value: number;
  max?: number;
  color?: string;
}

export const BarMeter: React.FC<BarMeterProps> = ({ value, max = 100, color = '#c9a24b' }) => {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-sm bg-white/8">
      <div
        className="h-full rounded-sm transition-transform duration-200 origin-start"
        style={{ width: `${pct}%`, backgroundColor: color }}
      />
    </div>
  );
};
