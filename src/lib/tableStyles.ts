import { PrintTableId, SheetKey, TableStyleConfig, WcPrintConfig } from '../types/waliconnect';

export interface PrintTableMeta {
  id: PrintTableId;
  sheet: SheetKey;
  label: string;
  shortLabel: string;
  colLabels: string[];
  defaults: Required<TableStyleConfig>;
}

export const PRINT_TABLE_META: PrintTableMeta[] = [
  {
    id: 'sop_ruang_lingkup',
    sheet: 'sop',
    label: 'SOP — IV. Ruang Lingkup Tugas',
    shortLabel: 'SOP Ruang Lingkup',
    colLabels: ['Kategori', 'Penjelasan Singkat'],
    defaults: {
      widthPct: 100,
      fontSizePt: 8.8,
      cellPadPx: 5,
      minRowHeightPx: 0,
      colWidths: [28, 72],
    },
  },
  {
    id: 'sop_prosedur',
    sheet: 'sop',
    label: 'SOP — V.2 Prosedur Pelaksanaan',
    shortLabel: 'SOP Prosedur',
    colLabels: ['No', 'Kegiatan', 'Penjelasan', 'Waktu Pelaksanaan'],
    defaults: {
      widthPct: 100,
      fontSizePt: 8.8,
      cellPadPx: 5,
      minRowHeightPx: 0,
      colWidths: [6, 28, 46, 20],
    },
  },
  {
    id: 'lampiran_a_identitas',
    sheet: 'lampiran_a',
    label: 'Lampiran A — Identitas Murid',
    shortLabel: 'Lamp. A Identitas',
    colLabels: ['Label Identitas', ':', 'Isian Data Murid', 'Foto 4×6'],
    defaults: {
      widthPct: 100,
      fontSizePt: 9,
      cellPadPx: 4,
      minRowHeightPx: 0,
      colWidths: [25, 3, 52, 20],
    },
  },
  {
    id: 'lampiran_a_langkah',
    sheet: 'lampiran_a',
    label: 'Lampiran A — Rencana & Catatan',
    shortLabel: 'Lamp. A Rencana',
    colLabels: ['Kolom Isian Rencana & Catatan'],
    defaults: {
      widthPct: 100,
      fontSizePt: 9,
      cellPadPx: 6,
      minRowHeightPx: 0,
      colWidths: [100],
    },
  },
  {
    id: 'lampiran_b_rekap',
    sheet: 'lampiran_b',
    label: 'Lampiran B — Rekap Semua Periode',
    shortLabel: 'Lamp. B Rekap',
    colLabels: ['No', 'Aspek', '3 Bulan', '6 Bulan', '9 Bulan', '1 Tahun'],
    defaults: {
      widthPct: 100,
      fontSizePt: 8.2,
      cellPadPx: 6,
      minRowHeightPx: 0,
      colWidths: [5, 17, 19.5, 19.5, 19.5, 19.5],
    },
  },
  {
    id: 'lampiran_b_single',
    sheet: 'lampiran_b',
    label: 'Lampiran B — Per Periode (5 Aspek)',
    shortLabel: 'Lamp. B Per Periode',
    colLabels: ['No', 'Aspek Perkembangan', 'Catatan Capaian'],
    defaults: {
      widthPct: 100,
      fontSizePt: 9.5,
      cellPadPx: 10,
      minRowHeightPx: 0,
      colWidths: [6, 26, 68],
    },
  },
  {
    id: 'lampiran_c_rekap',
    sheet: 'lampiran_c',
    label: 'Lampiran C — Rekap Pertemuan',
    shortLabel: 'Lamp. C Rekap',
    colLabels: ['No', 'Tanggal / Sesi', 'Murid & Bidang', 'Topik & Uraian', 'Tindak Lanjut', 'Foto'],
    defaults: {
      widthPct: 100,
      fontSizePt: 9,
      cellPadPx: 6,
      minRowHeightPx: 0,
      colWidths: [5, 14, 18, 29, 22, 12],
    },
  },
  {
    id: 'lampiran_d_hadir',
    sheet: 'lampiran_d',
    label: 'Lampiran D — Daftar Hadir',
    shortLabel: 'Lamp. D Hadir',
    colLabels: ['No', 'Nama Murid', 'Kelas', 'S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7', 'S8', 'S9', '%'],
    defaults: {
      widthPct: 100,
      fontSizePt: 9,
      cellPadPx: 6,
      minRowHeightPx: 0,
      colWidths: [5, 25, 12, 5.4, 5.4, 5.4, 5.4, 5.4, 5.4, 5.4, 5.4, 5.4, 9.4],
    },
  },
  {
    id: 'lampiran_e_bk',
    sheet: 'lampiran_e',
    label: 'Lampiran E — Formulir Detail BK',
    shortLabel: 'Lamp. E Form BK',
    colLabels: ['Bagian Formulir', 'Isian Detail Peserta Didik'],
    defaults: {
      widthPct: 100,
      fontSizePt: 8.5,
      cellPadPx: 5,
      minRowHeightPx: 0,
      colWidths: [28, 72],
    },
  },
];

export const PRINT_TABLE_IDS: PrintTableId[] = PRINT_TABLE_META.map((m) => m.id);

export function getPrintTableMeta(id: PrintTableId): PrintTableMeta {
  return PRINT_TABLE_META.find((m) => m.id === id) ?? PRINT_TABLE_META[0];
}

export function normalizeColWidthsSum(widths: number[], minPct = 2.5): number[] {
  if (widths.length === 0) return [];
  if (widths.length === 1) return [100];
  const clamped = widths.map((w) => (Number.isFinite(w) && w > 0 ? Math.max(minPct, w) : 10));
  const sum = clamped.reduce((a, b) => a + b, 0) || 100;
  const normalized = clamped.map((w) => Number(((w / sum) * 100).toFixed(2)));
  const diff = Number((100 - normalized.reduce((a, b) => a + b, 0)).toFixed(2));
  if (Math.abs(diff) > 0) {
    const maxIdx = normalized.reduce(
      (best, cur, idx, arr) => (cur > arr[best] ? idx : best),
      0
    );
    normalized[maxIdx] = Number(Math.max(minPct, normalized[maxIdx] + diff).toFixed(2));
  }
  return normalized;
}

export function adaptColWidthsToCount(
  tableId: PrintTableId,
  rawWidths: number[],
  expectedCols: number
): number[] {
  const count = Math.max(1, expectedCols);
  if (count === 1) return [100];
  const base = rawWidths.length > 0 ? rawWidths : getPrintTableMeta(tableId).defaults.colWidths;
  if (base.length === count) return normalizeColWidthsSum(base);

  if (tableId === 'lampiran_b_rekap' && count >= 3 && base.length >= 3) {
    const noW = base[0] ?? 5;
    const aspectW = base[1] ?? 17;
    const periodCount = count - 2;
    const periodSlice = base.slice(2);
    const avgPeriod =
      periodSlice.length > 0
        ? periodSlice.reduce((a, b) => a + b, 0) / periodSlice.length
        : 19.5;
    const cols = [noW, aspectW];
    for (let i = 0; i < periodCount; i++) {
      cols.push(periodSlice[i] ?? avgPeriod);
    }
    return normalizeColWidthsSum(cols);
  }

  if (tableId === 'lampiran_d_hadir' && count >= 5 && base.length >= 5) {
    const noW = base[0] ?? 5;
    const nameW = base[1] ?? 25;
    const classW = base[2] ?? 12;
    const pctW = base[base.length - 1] ?? 9.4;
    const sessCount = count - 4;
    const sessSlice = base.slice(3, base.length - 1);
    const avgSess =
      sessSlice.length > 0
        ? sessSlice.reduce((a, b) => a + b, 0) / sessSlice.length
        : 5.4;
    const cols = [noW, nameW, classW];
    for (let i = 0; i < sessCount; i++) {
      cols.push(sessSlice[i] ?? avgSess);
    }
    cols.push(pctW);
    return normalizeColWidthsSum(cols);
  }

  const avg = 100 / count;
  const cols = Array.from({ length: count }, (_, i) => base[i] ?? avg);
  return normalizeColWidthsSum(cols);
}

export function resolveTableStyle(
  config: Partial<WcPrintConfig> | undefined | null,
  tableId: PrintTableId,
  expectedCols?: number
): Required<TableStyleConfig> {
  const meta = getPrintTableMeta(tableId);
  const raw = config?.table_styles?.[tableId];
  const widthPct = Math.min(
    100,
    Math.max(45, Math.round(Number.isFinite(raw?.widthPct) ? Number(raw?.widthPct) : meta.defaults.widthPct))
  );
  const fontSizePt = Number(
    Math.min(
      14,
      Math.max(6, Number.isFinite(raw?.fontSizePt) ? Number(raw?.fontSizePt) : meta.defaults.fontSizePt)
    ).toFixed(1)
  );
  const cellPadPx = Math.min(
    18,
    Math.max(1, Math.round(Number.isFinite(raw?.cellPadPx) ? Number(raw?.cellPadPx) : meta.defaults.cellPadPx))
  );
  const minRowHeightPx = Math.min(
    120,
    Math.max(0, Math.round(Number.isFinite(raw?.minRowHeightPx) ? Number(raw?.minRowHeightPx) : meta.defaults.minRowHeightPx))
  );
  const targetCols = expectedCols ?? meta.defaults.colWidths.length;
  const rawCols =
    Array.isArray(raw?.colWidths) && raw.colWidths.length > 0
      ? raw.colWidths
      : meta.defaults.colWidths;
  const colWidths = adaptColWidthsToCount(tableId, rawCols, targetCols);

  return {
    widthPct,
    fontSizePt,
    cellPadPx,
    minRowHeightPx,
    colWidths,
  };
}

export function isTableStyleCustomized(
  config: Partial<WcPrintConfig> | undefined | null,
  tableId: PrintTableId
): boolean {
  const raw = config?.table_styles?.[tableId];
  if (!raw) return false;
  const meta = getPrintTableMeta(tableId);
  const cur = resolveTableStyle(config, tableId, raw.colWidths?.length ?? meta.defaults.colWidths.length);
  const defCols = adaptColWidthsToCount(tableId, meta.defaults.colWidths, cur.colWidths.length);
  if (cur.widthPct !== meta.defaults.widthPct) return true;
  if (Math.abs(cur.fontSizePt - meta.defaults.fontSizePt) > 0.05) return true;
  if (cur.cellPadPx !== meta.defaults.cellPadPx) return true;
  if (cur.minRowHeightPx !== meta.defaults.minRowHeightPx) return true;
  return cur.colWidths.some((w, idx) => Math.abs(w - (defCols[idx] ?? w)) > 0.4);
}

export function sanitizeTableStyles(
  rawStyles: unknown
): Partial<Record<PrintTableId, TableStyleConfig>> | undefined {
  if (!rawStyles || typeof rawStyles !== 'object') return undefined;
  const obj = rawStyles as Record<string, unknown>;
  const clean: Partial<Record<PrintTableId, TableStyleConfig>> = {};
  let hasAny = false;

  for (const id of PRINT_TABLE_IDS) {
    const entry = obj[id];
    if (!entry || typeof entry !== 'object') continue;
    const raw = entry as Record<string, unknown>;
    const meta = getPrintTableMeta(id);

    const widthPct = Math.min(
      100,
      Math.max(45, Math.round(typeof raw.widthPct === 'number' && Number.isFinite(raw.widthPct) ? raw.widthPct : meta.defaults.widthPct))
    );
    const fontSizePt = Number(
      Math.min(
        14,
        Math.max(6, typeof raw.fontSizePt === 'number' && Number.isFinite(raw.fontSizePt) ? raw.fontSizePt : meta.defaults.fontSizePt)
      ).toFixed(1)
    );
    const cellPadPx = Math.min(
      18,
      Math.max(1, Math.round(typeof raw.cellPadPx === 'number' && Number.isFinite(raw.cellPadPx) ? raw.cellPadPx : meta.defaults.cellPadPx))
    );
    const minRowHeightPx = Math.min(
      120,
      Math.max(0, Math.round(typeof raw.minRowHeightPx === 'number' && Number.isFinite(raw.minRowHeightPx) ? raw.minRowHeightPx : meta.defaults.minRowHeightPx))
    );
    const rawCols = Array.isArray(raw.colWidths)
      ? raw.colWidths
          .slice(0, 20)
          .map((n) => (typeof n === 'number' && Number.isFinite(n) ? Math.min(95, Math.max(2, n)) : 10))
      : meta.defaults.colWidths;
    const colWidths = normalizeColWidthsSum(rawCols.length > 0 ? rawCols : meta.defaults.colWidths);

    clean[id] = {
      widthPct,
      fontSizePt,
      cellPadPx,
      minRowHeightPx,
      colWidths,
    };
    hasAny = true;
  }

  return hasAny ? clean : undefined;
}
