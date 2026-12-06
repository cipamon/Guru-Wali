import type {
  AspectFieldKey,
  AspectScoreMap,
  EvaluasiPeriode,
  PerkembanganAspek,
  PerkembanganSnapshot,
  WcStudent,
} from '../types/waliconnect';

export const EVALUASI_PERIODES: {
  value: EvaluasiPeriode;
  label: string;
  shortLabel: string;
  hint: string;
}[] = [
  { value: '3 Bulan', label: '3 Bulan', shortLabel: '3 Bln', hint: 'Triwulan I' },
  { value: '6 Bulan', label: '6 Bulan', shortLabel: '6 Bln', hint: 'Semester I' },
  { value: '9 Bulan', label: '9 Bulan', shortLabel: '9 Bln', hint: 'Triwulan III' },
  { value: '1 Tahun', label: '1 Tahun', shortLabel: '1 Thn', hint: 'Akhir Tahun' },
];

export const ASPECT_META: {
  key: AspectFieldKey;
  label: string;
  numberedLabel: string;
  shortLabel: string;
  color: string;
}[] = [
  {
    key: 'akademik',
    label: 'Aspek Akademik',
    numberedLabel: '1. Aspek Akademik',
    shortLabel: 'Akademik',
    color: '#2563eb',
  },
  {
    key: 'karakter',
    label: 'Aspek Karakter & Akhlak',
    numberedLabel: '2. Aspek Karakter & Akhlak',
    shortLabel: 'Karakter',
    color: '#0d9488',
  },
  {
    key: 'sosial_emosional',
    label: 'Aspek Sosial-Emosional',
    numberedLabel: '3. Aspek Sosial-Emosional',
    shortLabel: 'Sosial-Emo',
    color: '#7c3aed',
  },
  {
    key: 'kedisiplinan',
    label: 'Aspek Kedisiplinan',
    numberedLabel: '4. Aspek Kedisiplinan',
    shortLabel: 'Disiplin',
    color: '#d97706',
  },
  {
    key: 'potensi_minat',
    label: 'Aspek Potensi & Minat',
    numberedLabel: '5. Aspek Potensi & Minat',
    shortLabel: 'Potensi',
    color: '#059669',
  },
];

export const ASPECT_KEYS: AspectFieldKey[] = ASPECT_META.map((a) => a.key);

export function clampAspectScore(value: unknown): number | undefined {
  if (value === null || value === undefined || value === '') return undefined;
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return undefined;
  return Math.max(0, Math.min(100, Math.round(num)));
}

export function sanitizeAspectScores(
  scores?: Partial<Record<AspectFieldKey, unknown>> | null
): AspectScoreMap | undefined {
  if (!scores || typeof scores !== 'object') return undefined;
  const clean: AspectScoreMap = {};
  let count = 0;
  for (const key of ASPECT_KEYS) {
    const val = clampAspectScore(scores[key]);
    if (val !== undefined) {
      clean[key] = val;
      count += 1;
    }
  }
  return count > 0 ? clean : undefined;
}

export function normalizeEvaluasiPeriode(periode?: string): EvaluasiPeriode {
  switch (periode) {
    case '3 Bulan':
      return '3 Bulan';
    case '6 Bulan':
    case 'Semester':
      return '6 Bulan';
    case '9 Bulan':
      return '9 Bulan';
    case '1 Tahun':
    case 'Tahun':
      return '1 Tahun';
    default:
      return '3 Bulan';
  }
}

export function createEmptySnapshot(): PerkembanganSnapshot {
  return {
    akademik: '',
    karakter: '',
    sosial_emosional: '',
    kedisiplinan: '',
    potensi_minat: '',
  };
}

export function hasSnapshotContent(snap?: Partial<PerkembanganSnapshot>): boolean {
  if (!snap) return false;
  const hasNotes = Boolean(
    snap.akademik?.trim() ||
      snap.karakter?.trim() ||
      snap.sosial_emosional?.trim() ||
      snap.kedisiplinan?.trim() ||
      snap.potensi_minat?.trim()
  );
  if (hasNotes) return true;
  return Boolean(sanitizeAspectScores(snap.scores));
}

function cleanSnapshot(
  raw: Partial<PerkembanganSnapshot> | undefined,
  overrideUpdatedAt?: string
): PerkembanganSnapshot {
  const scores = sanitizeAspectScores(raw?.scores);
  const updatedAt = overrideUpdatedAt ?? raw?.updated_at;
  return {
    akademik: raw?.akademik || '',
    karakter: raw?.karakter || '',
    sosial_emosional: raw?.sosial_emosional || '',
    kedisiplinan: raw?.kedisiplinan || '',
    potensi_minat: raw?.potensi_minat || '',
    ...(scores ? { scores } : {}),
    ...(updatedAt ? { updated_at: updatedAt } : {}),
  };
}

export function getSnapshotForPeriode(
  perkembangan: PerkembanganAspek | undefined,
  periode: EvaluasiPeriode
): PerkembanganSnapshot {
  if (!perkembangan) return createEmptySnapshot();

  const fromMap = perkembangan.by_periode?.[periode];
  if (fromMap) {
    return cleanSnapshot(fromMap);
  }

  // Fallback for legacy single-period records (e.g., periode: 'Semester' -> '6 Bulan')
  if (normalizeEvaluasiPeriode(perkembangan.periode) === periode) {
    return cleanSnapshot(perkembangan);
  }

  return createEmptySnapshot();
}

export function buildUpdatedPerkembangan(
  current: PerkembanganAspek | undefined,
  periode: EvaluasiPeriode,
  snapshot: PerkembanganSnapshot
): PerkembanganAspek {
  const now = new Date().toISOString();
  const existingMap: Partial<Record<EvaluasiPeriode, PerkembanganSnapshot>> = {};

  if (current?.by_periode) {
    for (const p of EVALUASI_PERIODES) {
      const prevEntry = current.by_periode[p.value];
      if (prevEntry) {
        existingMap[p.value] = cleanSnapshot(prevEntry);
      }
    }
  }

  // Preserve any legacy top-level period data before overwriting top-level fields
  if (current) {
    const prevNorm = normalizeEvaluasiPeriode(current.periode);
    if (!existingMap[prevNorm] && hasSnapshotContent(current)) {
      existingMap[prevNorm] = cleanSnapshot(current);
    }
  }

  const nextSnap = cleanSnapshot(snapshot, now);
  existingMap[periode] = nextSnap;

  return {
    ...nextSnap,
    periode,
    by_periode: existingMap,
  };
}

function scoreFromText(
  text: string,
  key: AspectFieldKey,
  attendancePct: number,
  periode: EvaluasiPeriode
): number {
  const clean = text.trim();
  const lower = clean.toLowerCase();
  const periodStepOffset =
    periode === '3 Bulan' ? -1 : periode === '6 Bulan' ? 1 : periode === '9 Bulan' ? 2 : 4;

  // Look for explicit realistic grade/percentage mentions (55..100) inside the evaluation narrative
  const matches = [...lower.matchAll(/\b(100|[5-9]\d)\b/g)]
    .map((m) => Number(m[1]))
    .filter((n) => n >= 55 && n <= 100);

  let base =
    key === 'kedisiplinan'
      ? Math.round(74 + attendancePct * 0.2)
      : 78 + periodStepOffset;

  if (matches.length > 0 && (key === 'akademik' || key === 'kedisiplinan')) {
    // Use the most recent/highest cited benchmark in the note
    base = matches[matches.length - 1];
  } else {
    const positiveTerms = [
      'sangat baik',
      'menonjol',
      'unggul',
      'konsisten',
      'integritas',
      'empatik',
      'antusias',
      'aktif',
      'meningkat',
      'tertib',
      'jujur',
      'santun',
      'mandiri',
      'percaya diri',
      'kuat',
      'juara',
      'finalis',
    ];
    const cautionTerms = [
      'perlu',
      'sesekali',
      'terlambat',
      'cemas',
      'kesulitan',
      'kendala',
      'kurang',
      'hambatan',
      'kelelahan',
    ];

    let posHits = 0;
    for (const term of positiveTerms) {
      if (lower.includes(term)) posHits += 1;
    }
    let cautionHits = 0;
    for (const term of cautionTerms) {
      if (lower.includes(term)) cautionHits += 1;
    }

    const lengthBonus = clean.length >= 90 ? 2 : clean.length >= 40 ? 1 : 0;
    base += Math.min(14, posHits * 3) + lengthBonus - Math.min(8, cautionHits * 2);

    if (key === 'kedisiplinan' && attendancePct > 0) {
      base = Math.round(base * 0.65 + attendancePct * 0.35);
    }
  }

  return Math.max(55, Math.min(98, Math.round(base)));
}

export function extractAndEstimateAspectScores(
  snap: PerkembanganSnapshot,
  attendancePct: number,
  periode: EvaluasiPeriode
): {
  scores: Record<AspectFieldKey, number> | null;
  hasExplicitScores: boolean;
  explicitCount: number;
  hasAnyNote: boolean;
  sourceLabel: string;
} {
  const sanitized = sanitizeAspectScores(snap.scores) || {};
  const explicitKeys = ASPECT_KEYS.filter((k) => sanitized[k] !== undefined);
  const explicitCount = explicitKeys.length;
  const hasAnyNote = Boolean(
    snap.akademik?.trim() ||
      snap.karakter?.trim() ||
      snap.sosial_emosional?.trim() ||
      snap.kedisiplinan?.trim() ||
      snap.potensi_minat?.trim()
  );

  if (explicitCount === 0 && !hasAnyNote) {
    return {
      scores: null,
      hasExplicitScores: false,
      explicitCount: 0,
      hasAnyNote: false,
      sourceLabel: 'Belum ada evaluasi',
    };
  }

  const resolved = {} as Record<AspectFieldKey, number>;
  for (const key of ASPECT_KEYS) {
    if (sanitized[key] !== undefined) {
      resolved[key] = sanitized[key]!;
    } else if (snap[key]?.trim()) {
      resolved[key] = scoreFromText(snap[key], key, attendancePct, periode);
    } else {
      // If another aspect has notes in this snapshot, anchor missing field near attendance/baseline
      const anchor =
        explicitCount > 0
          ? Math.round(
              explicitKeys.reduce((acc, k) => acc + (sanitized[k] ?? 78), 0) / explicitCount
            )
          : Math.round(72 + attendancePct * 0.12);
      resolved[key] = Math.max(55, Math.min(96, anchor));
    }
  }

  const hasExplicitScores = explicitCount === ASPECT_KEYS.length;
  const sourceLabel =
    explicitCount === ASPECT_KEYS.length
      ? 'Skor resmi tersimpan'
      : explicitCount > 0
        ? 'Sebagian skor resmi & estimasi catatan'
        : 'Estimasi dari catatan & presensi';

  return {
    scores: resolved,
    hasExplicitScores,
    explicitCount,
    hasAnyNote,
    sourceLabel,
  };
}

export interface GrowthDataPoint {
  periode: EvaluasiPeriode;
  shortLabel: string;
  hint: string;
  akademik: number | null;
  karakter: number | null;
  sosial_emosional: number | null;
  kedisiplinan: number | null;
  potensi_minat: number | null;
  rata_rata: number | null;
  hasContent: boolean;
  hasExplicitScores: boolean;
  explicitCount: number;
  sourceLabel: string;
  updated_at?: string;
}

export function buildStudentGrowthSeries(
  student: WcStudent,
  draftOverrides?: Partial<Record<EvaluasiPeriode, PerkembanganSnapshot>>
): GrowthDataPoint[] {
  const attendanceArr = Array.isArray(student.kehadiran) ? student.kehadiran : [];
  const totalSlots = Math.max(9, attendanceArr.length);
  const attendedCount = attendanceArr.filter(Boolean).length;
  const attendancePct = totalSlots > 0 ? Math.round((attendedCount / totalSlots) * 100) : 0;

  return EVALUASI_PERIODES.map((p) => {
    const snap =
      draftOverrides?.[p.value] ?? getSnapshotForPeriode(student.perkembangan, p.value);
    const { scores, hasExplicitScores, explicitCount, hasAnyNote, sourceLabel } =
      extractAndEstimateAspectScores(snap, attendancePct, p.value);

    const avg = scores
      ? Number(
          (
            (scores.akademik +
              scores.karakter +
              scores.sosial_emosional +
              scores.kedisiplinan +
              scores.potensi_minat) /
            5
          ).toFixed(1)
        )
      : null;

    return {
      periode: p.value,
      shortLabel: p.shortLabel,
      hint: p.hint,
      akademik: scores ? scores.akademik : null,
      karakter: scores ? scores.karakter : null,
      sosial_emosional: scores ? scores.sosial_emosional : null,
      kedisiplinan: scores ? scores.kedisiplinan : null,
      potensi_minat: scores ? scores.potensi_minat : null,
      rata_rata: avg,
      hasContent: hasAnyNote || explicitCount > 0,
      hasExplicitScores,
      explicitCount,
      sourceLabel,
      updated_at: snap.updated_at,
    };
  });
}
