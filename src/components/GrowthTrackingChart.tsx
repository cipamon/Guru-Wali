import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  BarChart,
  Bar,
  RadarChart,
  Radar,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
} from 'recharts';
import type { TooltipContentProps } from 'recharts';
import {
  TrendingUp,
  BarChart3,
  Radar as RadarIcon,
  Wand2,
  ArrowUpRight,
  ArrowDownRight,
  Minus,
} from 'lucide-react';
import {
  ASPECT_META,
  buildStudentGrowthSeries,
  type GrowthDataPoint,
} from '../lib/aspectPeriods';
import { calcAttendancePct } from '../lib/imageUtils';
import type {
  AspectFieldKey,
  AspectScoreMap,
  EvaluasiPeriode,
  PerkembanganSnapshot,
  WcStudent,
} from '../types/waliconnect';

type ChartMode = 'line' | 'bar' | 'radar';
type SeriesKey = 'rata_rata' | AspectFieldKey;

interface GrowthTrackingChartProps {
  student: WcStudent;
  activePeriode: EvaluasiPeriode;
  periodDrafts?: Partial<Record<EvaluasiPeriode, PerkembanganSnapshot>>;
  canEdit: boolean;
  onSelectPeriode: (periode: EvaluasiPeriode) => void;
  onApplyEstimatedScores?: (
    periode: EvaluasiPeriode,
    scores: Required<AspectScoreMap>
  ) => void;
  onFocusEditor?: () => void;
}

const AVG_COLOR = '#0f172a';

const ChartTooltipContent: React.FC<
  Partial<TooltipContentProps<number, string>> & { mode: ChartMode }
> = ({ active, payload, label, mode }) => {
  if (!active || !payload || payload.length === 0) return null;

  if (mode === 'radar') {
    const row = payload[0]?.payload as
      | { aspect: string; activeScore: number; baselineScore: number }
      | undefined;
    return (
      <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 shadow-lg text-xs min-w-[190px]">
        <p className="font-bold text-slate-900 dark:text-white mb-1.5">
          {row?.aspect || label}
        </p>
        <div className="space-y-1">
          {payload.map((entry, idx) => (
            <div key={idx} className="flex items-center justify-between gap-4">
              <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                <span
                  className="w-2 h-2 rounded-xs shrink-0"
                  style={{ backgroundColor: entry.color || '#2563eb' }}
                />
                {entry.name}
              </span>
              <span className="font-mono-tabular font-bold text-slate-900 dark:text-white">
                {entry.value ?? '-'}
              </span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  const point = payload[0]?.payload as GrowthDataPoint | undefined;
  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-3 shadow-lg text-xs min-w-[230px]">
      <div className="flex items-center justify-between gap-3 pb-2 mb-2 border-b border-slate-100 dark:border-slate-800">
        <div>
          <p className="font-bold text-slate-900 dark:text-white">
            {point?.periode || label}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {point?.hint} · {point?.sourceLabel}
          </p>
        </div>
        {point?.rata_rata !== null && point?.rata_rata !== undefined && (
          <span className="font-mono-tabular font-extrabold text-sm text-blue-600 dark:text-blue-400">
            {point.rata_rata}
          </span>
        )}
      </div>
      <div className="space-y-1.5">
        {payload.map((entry, idx) => (
          <div key={idx} className="flex items-center justify-between gap-4">
            <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
              <span
                className="w-2.5 h-1 rounded-xs shrink-0"
                style={{ backgroundColor: entry.color || '#2563eb' }}
              />
              {entry.name}
            </span>
            <span className="font-mono-tabular font-bold text-slate-900 dark:text-white">
              {entry.value !== null && entry.value !== undefined ? `${entry.value}/100` : '—'}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};

export const GrowthTrackingChart: React.FC<GrowthTrackingChartProps> = ({
  student,
  activePeriode,
  periodDrafts,
  canEdit,
  onSelectPeriode,
  onApplyEstimatedScores,
  onFocusEditor,
}) => {
  const [chartMode, setChartMode] = useState<ChartMode>('line');
  const [visibleSeries, setVisibleSeries] = useState<Record<SeriesKey, boolean>>({
    rata_rata: true,
    akademik: true,
    karakter: true,
    sosial_emosional: true,
    kedisiplinan: true,
    potensi_minat: true,
  });

  const series = useMemo(
    () => buildStudentGrowthSeries(student, periodDrafts),
    [student, periodDrafts]
  );

  const populatedPoints = useMemo(
    () => series.filter((pt) => pt.hasContent && pt.rata_rata !== null),
    [series]
  );

  const activePoint =
    series.find((pt) => pt.periode === activePeriode) ?? series[0];
  const baselinePoint = populatedPoints[0] ?? null;
  const latestPoint = populatedPoints[populatedPoints.length - 1] ?? null;
  const focusPoint =
    activePoint && activePoint.hasContent ? activePoint : latestPoint;

  const deltaScore = useMemo(() => {
    if (populatedPoints.length < 2) return null;
    const first = populatedPoints[0].rata_rata;
    const last = populatedPoints[populatedPoints.length - 1].rata_rata;
    if (first === null || last === null) return null;
    return Number((last - first).toFixed(1));
  }, [populatedPoints]);

  const topAspect = useMemo(() => {
    if (!focusPoint || !focusPoint.hasContent) return null;
    let best: { label: string; score: number } | null = null;
    for (const meta of ASPECT_META) {
      const val = focusPoint[meta.key];
      if (typeof val === 'number' && (!best || val > best.score)) {
        best = { label: meta.shortLabel, score: val };
      }
    }
    return best;
  }, [focusPoint]);

  const attendanceArr = Array.isArray(student.kehadiran) ? student.kehadiran : [];
  const presentCount = attendanceArr.filter(Boolean).length;
  const attendancePct = calcAttendancePct(student.kehadiran);

  const radarData = useMemo(() => {
    const activeData =
      activePoint && activePoint.hasContent ? activePoint : latestPoint;
    const compareBase =
      series[0] && series[0].hasContent && series[0].periode !== activeData?.periode
        ? series[0]
        : null;

    return ASPECT_META.map((meta) => ({
      aspect: meta.shortLabel,
      activeScore: activeData?.[meta.key] ?? 0,
      baselineScore: compareBase?.[meta.key] ?? 0,
    }));
  }, [activePoint, latestPoint, series]);

  const showRadarComparison = useMemo(() => {
    const activeData =
      activePoint && activePoint.hasContent ? activePoint : latestPoint;
    return Boolean(
      series[0]?.hasContent && activeData && series[0].periode !== activeData.periode
    );
  }, [activePoint, latestPoint, series]);

  const toggleSeries = (key: SeriesKey) => {
    setVisibleSeries((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      const anyActive = Object.values(next).some(Boolean);
      return anyActive ? next : prev;
    });
  };

  const canApplyEstimate =
    canEdit &&
    Boolean(onApplyEstimatedScores) &&
    Boolean(activePoint?.hasContent) &&
    !activePoint?.hasExplicitScores &&
    activePoint.akademik !== null;

  const handleApplyEstimate = () => {
    if (!onApplyEstimatedScores || !activePoint || activePoint.akademik === null) return;
    onApplyEstimatedScores(activePoint.periode, {
      akademik: activePoint.akademik,
      karakter: activePoint.karakter ?? activePoint.akademik,
      sosial_emosional: activePoint.sosial_emosional ?? activePoint.akademik,
      kedisiplinan: activePoint.kedisiplinan ?? activePoint.akademik,
      potensi_minat: activePoint.potensi_minat ?? activePoint.akademik,
    });
  };

  const handlePointNavigation = (state: unknown) => {
    const s = state as { activePayload?: Array<{ payload?: GrowthDataPoint }> } | null;
    const clickedPeriode = s?.activePayload?.[0]?.payload?.periode;
    if (clickedPeriode) {
      onSelectPeriode(clickedPeriode);
    }
  };

  const hasOfficialAny = populatedPoints.some((p) => p.hasExplicitScores);
  const hasEstimatedAny = populatedPoints.some((p) => !p.hasExplicitScores);

  return (
    <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-5">
      {/* Header Row */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Grafik Perkembangan 5 Aspek Murid
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {student.nama_lengkap} · {student.kelas} · Siklus aktif:{' '}
            <strong className="text-slate-700 dark:text-slate-200">{activePeriode}</strong>
            {populatedPoints.length > 0 && (
              <>
                {' · '}
                <span>
                  {hasOfficialAny && !hasEstimatedAny
                    ? 'Berdasarkan skor resmi tersimpan'
                    : hasOfficialAny && hasEstimatedAny
                      ? 'Kombinasi skor resmi & estimasi catatan'
                      : 'Estimasi awal dari catatan evaluasi & presensi'}
                </span>
              </>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canApplyEstimate && (
            <button
              type="button"
              onClick={handleApplyEstimate}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/50 text-xs font-semibold transition-colors cursor-pointer"
            >
              <Wand2 className="w-3.5 h-3.5" />
              <span>Jadikan Skor Input ({activePeriode})</span>
            </button>
          )}

          <div className="inline-flex items-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-1">
            <button
              type="button"
              onClick={() => setChartMode('line')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                chartMode === 'line'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <TrendingUp className="w-3.5 h-3.5" />
              <span>Tren Garis</span>
            </button>
            <button
              type="button"
              onClick={() => setChartMode('bar')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                chartMode === 'bar'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" />
              <span>Batang Periode</span>
            </button>
            <button
              type="button"
              onClick={() => setChartMode('radar')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                chartMode === 'radar'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <RadarIcon className="w-3.5 h-3.5" />
              <span>Peta Aspek</span>
            </button>
          </div>
        </div>
      </div>

      {/* 4-Column Hairline KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl bg-slate-50/70 dark:bg-slate-800/40">
        <div className="px-4 py-3">
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Rata-rata {focusPoint ? `(${focusPoint.shortLabel})` : ''}
          </p>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-xl font-extrabold font-mono-tabular text-slate-900 dark:text-white">
              {focusPoint?.rata_rata ?? '—'}
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-tabular">
              / 100
            </span>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
            {focusPoint?.hasContent
              ? focusPoint.hasExplicitScores
                ? 'Skor resmi tersimpan'
                : 'Estimasi catatan'
              : 'Belum ada skor'}
          </p>
        </div>

        <div className="px-4 py-3">
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Pertumbuhan Periode
          </p>
          <div className="mt-1 flex items-center gap-1.5">
            {deltaScore === null ? (
              <span className="text-xl font-extrabold font-mono-tabular text-slate-400 dark:text-slate-500">
                —
              </span>
            ) : (
              <>
                <span
                  className={`text-xl font-extrabold font-mono-tabular ${
                    deltaScore > 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : deltaScore < 0
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-slate-700 dark:text-slate-200'
                  }`}
                >
                  {deltaScore > 0 ? `+${deltaScore}` : deltaScore}
                </span>
                {deltaScore > 0 ? (
                  <ArrowUpRight className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                ) : deltaScore < 0 ? (
                  <ArrowDownRight className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                ) : (
                  <Minus className="w-4 h-4 text-slate-400" />
                )}
              </>
            )}
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
            {baselinePoint && latestPoint && baselinePoint.periode !== latestPoint.periode
              ? `${baselinePoint.shortLabel} → ${latestPoint.shortLabel}`
              : 'Perlu min. 2 periode'}
          </p>
        </div>

        <div className="px-4 py-3">
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Aspek Tertinggi
          </p>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-base font-bold text-slate-900 dark:text-white truncate">
              {topAspect ? topAspect.label : '—'}
            </span>
            {topAspect && (
              <span className="text-sm font-extrabold font-mono-tabular text-blue-600 dark:text-blue-400">
                {topAspect.score}
              </span>
            )}
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
            {focusPoint?.hasContent ? `Pada evaluasi ${focusPoint.periode}` : 'Menunggu evaluasi'}
          </p>
        </div>

        <div className="px-4 py-3">
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Presensi Perwalian
          </p>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-xl font-extrabold font-mono-tabular text-blue-600 dark:text-blue-400">
              {attendancePct}%
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-tabular">
              {presentCount}/9 sesi
            </span>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
            {populatedPoints.length}/4 siklus evaluasi terisi
          </p>
        </div>
      </div>

      {/* Interactive Series Selector (for Line & Bar modes) */}
      {chartMode !== 'radar' && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {chartMode === 'line' && (
              <button
                type="button"
                onClick={() => toggleSeries('rata_rata')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                  visibleSeries.rata_rata
                    ? 'border-slate-900 dark:border-slate-200 bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-500 dark:text-slate-400'
                }`}
              >
                <span
                  className="w-2.5 h-0.5 rounded-xs"
                  style={{
                    backgroundColor: visibleSeries.rata_rata ? '#38bdf8' : AVG_COLOR,
                  }}
                />
                <span>Rata-rata</span>
              </button>
            )}

            {ASPECT_META.map((meta) => {
              const active = visibleSeries[meta.key];
              return (
                <button
                  key={meta.key}
                  type="button"
                  onClick={() => toggleSeries(meta.key)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-400 dark:text-slate-500 opacity-70'
                  }`}
                >
                  <span
                    className="w-2 h-2 rounded-xs shrink-0"
                    style={{ backgroundColor: meta.color }}
                  />
                  <span>{meta.shortLabel}</span>
                </button>
              );
            })}
          </div>

          <span className="text-[11px] text-slate-400 dark:text-slate-500">
            Klik titik periode pada grafik untuk membuka detail evaluasinya
          </span>
        </div>
      )}

      {/* Chart Canvas or Empty State */}
      {populatedPoints.length === 0 ? (
        <div className="h-[260px] rounded-xl border border-dashed border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/30 flex flex-col items-center justify-center text-center px-6">
          <TrendingUp className="w-8 h-8 text-slate-300 dark:text-slate-600 mb-2" />
          <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
            Belum Ada Data Perkembangan untuk {student.nama_lengkap}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mt-1">
            Isi catatan atau skor 0–100 pada formulir Evaluasi 5 Aspek di bawah (3 Bulan, 6 Bulan, 9 Bulan, atau 1 Tahun) untuk menampilkan grafik pertumbuhan.
          </p>
          {canEdit && onFocusEditor && (
            <button
              type="button"
              onClick={onFocusEditor}
              className="mt-4 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
            >
              <span>Mulai Isi Evaluasi {activePeriode}</span>
            </button>
          )}
        </div>
      ) : (
        <div className="h-[310px] w-full">
          {chartMode === 'line' && (
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <LineChart
                data={series}
                margin={{ top: 12, right: 16, left: -12, bottom: 4 }}
                onClick={handlePointNavigation}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  vertical={false}
                  stroke="#94a3b8"
                  strokeOpacity={0.22}
                />
                <XAxis
                  dataKey="periode"
                  tick={{ fill: '#64748b', fontSize: 12, fontWeight: 600 }}
                  axisLine={{ stroke: '#cbd5e1', strokeOpacity: 0.5 }}
                  tickLine={false}
                />
                <YAxis
                  domain={[40, 100]}
                  ticks={[40, 55, 70, 75, 85, 100]}
                  tick={{ fill: '#64748b', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <ReferenceLine
                  y={75}
                  stroke="#94a3b8"
                  strokeDasharray="4 4"
                  label={{
                    value: 'Standar 75',
                    position: 'insideTopRight',
                    fill: '#64748b',
                    fontSize: 10,
                  }}
                />
                <Tooltip
                  content={(props) => (
                    <ChartTooltipContent
                      {...(props as TooltipContentProps<number, string>)}
                      mode="line"
                    />
                  )}
                />
                {visibleSeries.rata_rata && (
                  <Line
                    type="monotone"
                    dataKey="rata_rata"
                    name="Rata-rata 5 Aspek"
                    stroke="#0284c7"
                    strokeWidth={3}
                    strokeDasharray="5 3"
                    dot={{ r: 4, fill: '#0284c7', strokeWidth: 2, stroke: '#ffffff' }}
                    activeDot={{ r: 6 }}
                    connectNulls
                  />
                )}
                {ASPECT_META.map(
                  (meta) =>
                    visibleSeries[meta.key] && (
                      <Line
                        key={meta.key}
                        type="monotone"
                        dataKey={meta.key}
                        name={meta.shortLabel}
                        stroke={meta.color}
                        strokeWidth={2.2}
                        dot={{ r: 3.5, fill: meta.color, strokeWidth: 1.5, stroke: '#ffffff' }}
                        activeDot={{ r: 5.5 }}
                        connectNulls
                      />
                    )
                )}
              </LineChart>
            </ResponsiveContainer>
          )}

          {chartMode === 'bar' && (
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <BarChart
                data={series}
                margin={{ top: 12, right: 16, left: -12, bottom: 4 }}
                onClick={handlePointNavigation}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  vertical={false}
                  stroke="#94a3b8"
                  strokeOpacity={0.22}
                />
                <XAxis
                  dataKey="periode"
                  tick={{ fill: '#64748b', fontSize: 12, fontWeight: 600 }}
                  axisLine={{ stroke: '#cbd5e1', strokeOpacity: 0.5 }}
                  tickLine={false}
                />
                <YAxis
                  domain={[0, 100]}
                  tick={{ fill: '#64748b', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <ReferenceLine y={75} stroke="#94a3b8" strokeDasharray="4 4" />
                <Tooltip
                  content={(props) => (
                    <ChartTooltipContent
                      {...(props as TooltipContentProps<number, string>)}
                      mode="bar"
                    />
                  )}
                />
                {ASPECT_META.map(
                  (meta) =>
                    visibleSeries[meta.key] && (
                      <Bar
                        key={meta.key}
                        dataKey={meta.key}
                        name={meta.shortLabel}
                        fill={meta.color}
                        radius={[4, 4, 0, 0]}
                        maxBarSize={24}
                      />
                    )
                )}
              </BarChart>
            </ResponsiveContainer>
          )}

          {chartMode === 'radar' && (
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <RadarChart cx="50%" cy="50%" outerRadius="76%" data={radarData}>
                <PolarGrid stroke="#94a3b8" strokeOpacity={0.3} />
                <PolarAngleAxis
                  dataKey="aspect"
                  tick={{ fill: '#64748b', fontSize: 12, fontWeight: 600 }}
                />
                <PolarRadiusAxis
                  angle={90}
                  domain={[0, 100]}
                  tick={{ fill: '#94a3b8', fontSize: 10 }}
                />
                {showRadarComparison && (
                  <Radar
                    name="Baseline (3 Bulan)"
                    dataKey="baselineScore"
                    stroke="#94a3b8"
                    fill="#94a3b8"
                    fillOpacity={0.18}
                    strokeWidth={1.8}
                    strokeDasharray="4 3"
                  />
                )}
                <Radar
                  name={`Periode ${focusPoint?.periode || activePeriode}`}
                  dataKey="activeScore"
                  stroke="#2563eb"
                  fill="#2563eb"
                  fillOpacity={0.28}
                  strokeWidth={2.5}
                />
                <Tooltip
                  content={(props) => (
                    <ChartTooltipContent
                      {...(props as TooltipContentProps<number, string>)}
                      mode="radar"
                    />
                  )}
                />
              </RadarChart>
            </ResponsiveContainer>
          )}
        </div>
      )}

      {/* Period Quick Switch Strip below chart */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
        {series.map((pt) => {
          const isCurrent = pt.periode === activePeriode;
          return (
            <button
              key={pt.periode}
              type="button"
              onClick={() => onSelectPeriode(pt.periode)}
              className={`text-left px-3 py-2 rounded-xl border transition-colors cursor-pointer ${
                isCurrent
                  ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/40'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/60'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                  {pt.periode}
                </span>
                <span
                  className={`text-xs font-extrabold font-mono-tabular ${
                    pt.rata_rata !== null
                      ? 'text-blue-600 dark:text-blue-400'
                      : 'text-slate-400 dark:text-slate-500'
                  }`}
                >
                  {pt.rata_rata !== null ? pt.rata_rata : '—'}
                </span>
              </div>
              <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                {pt.hasContent
                  ? pt.hasExplicitScores
                    ? 'Skor tersimpan'
                    : 'Estimasi catatan'
                  : 'Belum diisi'}
              </p>
            </button>
          );
        })}
      </div>
    </section>
  );
};
