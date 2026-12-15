import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Printer,
  PanelLeftClose,
  PanelLeftOpen,
  Columns2,
  Rows2,
  Save,
  Upload,
  Download,
  FileSpreadsheet,
  FileText,
  FileType2,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignJustify,
  GripVertical,
  Loader2,
  ZoomIn,
  ZoomOut,
  RectangleVertical,
  RectangleHorizontal,
  Type,
  CheckCheck,
  Copy,
  Calendar,
  UserCheck,
  ChevronDown,
  ChevronUp,
  SlidersHorizontal,
  Sparkles,
  Users,
  Search,
  Check,
  X,
  Info,
  BookOpen,
  Palette,
  RotateCcw,
  Move,
  Crosshair,
  ArrowLeft,
  ArrowRight,
  RotateCw,
  Eye,
  EyeOff,
  PenTool,
  Stamp,
  Table2,
} from 'lucide-react';
import {
  computeEndDateForMonths,
  formatShortIdDate,
  generateDummyReportBundle,
  getDefaultJulyStartDate,
  getTodayIsoDate,
  type DummyDurationMonths,
  type DummySpanMode,
} from '../lib/dummyReport';
import { doc, setDoc } from 'firebase/firestore';
import {
  COLLECTIONS,
  db,
  DEFAULT_APP_CONFIG,
  DEFAULT_COVER_CONFIG,
  DEFAULT_LOGO_URL,
  DEFAULT_PRINT_CONFIG,
  getCoverElementBounds,
  resolveCoverConfig,
  resolveCoverDetails,
  sanitizePrintConfigForFirestore,
  sanitizeStudentForFirestore,
  sanitizeUserForFirestore,
  savePrintConfig,
} from '../lib/firebase';
import { calcAttendancePct, compressImageFile, compressSignatureFile } from '../lib/imageUtils';
import { SmartPhoto } from './SmartPhoto';
import {
  EVALUASI_PERIODES,
  getSnapshotForPeriode,
  normalizeEvaluasiPeriode,
} from '../lib/aspectPeriods';
import {
  buildLampiranAData,
  buildPrintTasks,
  buildSopGuruWaliData,
  downloadPrintTemplateWord,
  exportPrintDocToPdf,
  exportPrintDocToWord,
  exportPrintReportXls,
  extractKotaCetak,
  formatTanggalIndonesia,
  getSignatureForOrientation,
  importPrintTemplateFromFile,
  resolvePrintTempatTanggal,
  resolveSignatureColumns,
  type MultiStudentOrderMode,
  type PrintExportGuruBundle,
  type SopTextRun,
} from '../lib/docExportImport';
import { ResizablePrintTable } from './ResizablePrintTable';
import {
  PRINT_TABLE_META,
  getPrintTableMeta,
  isTableStyleCustomized,
  normalizeColWidthsSum,
  resolveTableStyle,
} from '../lib/tableStyles';
import type {
  CoverConfig,
  CoverElementKey,
  CoverElementTransform,
  CoverFontChoice,
  EvaluasiPeriode,
  FontFamilyChoice,
  KopLine,
  PaperOrientation,
  PrintDocumentType,
  PrintTableId,
  SheetKey,
  SignatureImageTransform,
  SignatureRow,
  SignatureSettings,
  TableStyleConfig,
  WcAppConfig,
  WcLog,
  WcPrintConfig,
  WcStudent,
  WcUser,
} from '../types/waliconnect';

const COVER_ELEMENT_META: {
  key: CoverElementKey;
  label: string;
  hasScale?: boolean;
  hasRotate?: boolean;
}[] = [
  { key: 'logos', label: 'Logo Atas', hasScale: true },
  { key: 'title', label: 'Judul Sampul', hasScale: true },
  { key: 'divider', label: 'Garis Pembatas', hasScale: true },
  { key: 'subtitle', label: 'Subjudul & Tahun', hasScale: true },
  { key: 'badge', label: 'Pill Nama Guru/User', hasScale: true },
  { key: 'student_meta', label: 'Kotak Info Murid', hasScale: true },
  { key: 'footer', label: 'Teks Instansi Bawah', hasScale: true },
  { key: 'ornament_left', label: 'Ornamen Kiri Bawah', hasScale: true, hasRotate: true },
  { key: 'ornament_right', label: 'Ornamen Kanan Bawah', hasScale: true, hasRotate: true },
];

const COVER_FONT_OPTIONS: { value: CoverFontChoice; label: string; stack: string }[] = [
  { value: 'rounded', label: 'Bulat Modern (Fredoka)', stack: "'Fredoka', 'Nunito', 'Plus Jakarta Sans', sans-serif" },
  { value: 'nunito', label: 'Nunito (Lembut & Rapi)', stack: "'Nunito', 'Plus Jakarta Sans', sans-serif" },
  { value: 'jakarta', label: 'Plus Jakarta Sans', stack: "'Plus Jakarta Sans', Arial, sans-serif" },
  { value: 'times', label: 'Times New Roman (Resmi)', stack: "'Times New Roman', 'Noto Serif', Times, serif" },
  { value: 'arial', label: 'Arial', stack: 'Arial, Helvetica, sans-serif' },
  { value: 'georgia', label: 'Georgia', stack: "Georgia, 'Noto Serif', serif" },
  { value: 'calibri', label: 'Calibri', stack: "Calibri, 'Segoe UI', Arial, sans-serif" },
];

const resolveCoverFontStack = (font?: CoverFontChoice): string =>
  COVER_FONT_OPTIONS.find((f) => f.value === (font || 'rounded'))?.stack ?? COVER_FONT_OPTIONS[0].stack;

const COVER_COLOR_PRESETS: {
  id: string;
  label: string;
  accent: string;
  secondary: string;
  pillBg: string;
  pillText: string;
  titleColor: string;
}[] = [
  {
    id: 'ungu_emas',
    label: 'Ungu & Emas',
    accent: '#7c22a8',
    secondary: '#facc15',
    pillBg: '#dfc7f7',
    pillText: '#0f172a',
    titleColor: '#0f172a',
  },
  {
    id: 'biru_emas',
    label: 'Biru & Emas',
    accent: '#1d4ed8',
    secondary: '#f59e0b',
    pillBg: '#dbeafe',
    pillText: '#0f172a',
    titleColor: '#0f172a',
  },
  {
    id: 'zamrud',
    label: 'Hijau Zamrud',
    accent: '#047857',
    secondary: '#facc15',
    pillBg: '#d1fae5',
    pillText: '#064e3b',
    titleColor: '#0f172a',
  },
  {
    id: 'marun',
    label: 'Merah Marun',
    accent: '#9f1239',
    secondary: '#fbbf24',
    pillBg: '#ffe4e6',
    pillText: '#4c0519',
    titleColor: '#0f172a',
  },
  {
    id: 'monokrom',
    label: 'Hitam Elegan',
    accent: '#1e293b',
    secondary: '#94a3b8',
    pillBg: '#e2e8f0',
    pillText: '#0f172a',
    titleColor: '#0f172a',
  },
];

const FONT_OPTIONS: { value: FontFamilyChoice; label: string; stack: string }[] = [
  { value: 'times', label: 'Times New Roman (Resmi)', stack: "'Times New Roman', 'Noto Serif', Times, serif" },
  { value: 'tahoma', label: 'Tahoma', stack: "Tahoma, Verdana, 'Segoe UI', sans-serif" },
  { value: 'verdana', label: 'Verdana', stack: 'Verdana, Geneva, Tahoma, sans-serif' },
  { value: 'arial', label: 'Arial', stack: 'Arial, Helvetica, sans-serif' },
  { value: 'calibri', label: 'Calibri', stack: "Calibri, 'Segoe UI', Arial, sans-serif" },
  { value: 'georgia', label: 'Georgia', stack: "Georgia, 'Noto Serif', serif" },
  { value: 'trebuchet', label: 'Trebuchet MS', stack: "'Trebuchet MS', 'Lucida Sans Unicode', sans-serif" },
  { value: 'sans', label: 'Plus Jakarta Sans', stack: "'Plus Jakarta Sans', Arial, sans-serif" },
];

const normalizeFontChoice = (font?: FontFamilyChoice): FontFamilyChoice =>
  !font || font === 'serif' ? 'times' : font;

const resolveFontStack = (font?: FontFamilyChoice): string => {
  const normalized = normalizeFontChoice(font);
  return FONT_OPTIONS.find((f) => f.value === normalized)?.stack ?? FONT_OPTIONS[0].stack;
};

interface PrintSystemViewProps {
  config: WcPrintConfig;
  appConfig?: WcAppConfig;
  students: WcStudent[];
  logs: WcLog[];
  currentUser?: WcUser | null;
  users?: WcUser[];
  onConfigSaved?: (saved: WcPrintConfig) => void;
}

const doesStudentBelongToGuru = (st: WcStudent, guru: WcUser): boolean => {
  if (st.guru_wali_id) return st.guru_wali_id === guru.id;
  const gName = (st.guru_wali_nama || '').trim().toLowerCase();
  return Boolean(gName) && gName === guru.nama.trim().toLowerCase();
};

const DOC_OPTIONS: { id: PrintDocumentType; label: string }[] = [
  { id: 'paket_lengkap', label: '1. Paket Lengkap (Sampul + SOP + Lampiran A–E)' },
  { id: 'sampul', label: '2. Halaman Sampul Buku Jurnal Guru Wali' },
  { id: 'sop', label: '3. Naskah SOP Guru Wali (Permendikdasmen No. 11/2025)' },
  { id: 'lampiran_a', label: '4. Lampiran A — Identitas Murid Dampingan' },
  { id: 'lampiran_b', label: '5. Lampiran B — Catatan Perkembangan Murid (5 Aspek)' },
  { id: 'lampiran_c', label: '6. Lampiran C — Rekap Pertemuan dengan Murid' },
  { id: 'lampiran_d', label: '7. Lampiran D — Daftar Hadir Pertemuan (1–9)' },
  { id: 'lampiran_e', label: '8. Lampiran E — Dokumentasi Foto & Formulir Detail BK' },
];

const SHEET_META: { key: SheetKey; label: string }[] = [
  { key: 'sampul', label: 'Halaman Sampul' },
  { key: 'sop', label: 'Naskah SOP Guru Wali' },
  { key: 'lampiran_a', label: 'Lampiran A — Identitas Murid' },
  { key: 'lampiran_b', label: 'Lampiran B — 5 Aspek' },
  { key: 'lampiran_c', label: 'Lampiran C — Rekap Pertemuan' },
  { key: 'lampiran_d', label: 'Lampiran D — Daftar Hadir' },
  { key: 'lampiran_e', label: 'Lampiran E — Foto & Form BK' },
];

export const PrintSystemView: React.FC<PrintSystemViewProps> = ({
  config,
  appConfig,
  students,
  logs,
  currentUser,
  users = [],
  onConfigSaved,
}) => {
  const isAdmin = currentUser?.role === 'Admin';
  const guruWaliList = useMemo(() => {
    const referencedIds = new Set(
      students.map((s) => s.guru_wali_id).filter((id): id is string => Boolean(id))
    );
    return users
      .filter((u) => u.role === 'Guru Wali' || (referencedIds.has(u.id) && u.role !== 'Siswa' && u.role !== 'Orang Tua'))
      .sort((a, b) => a.nama.localeCompare(b.nama, 'id'));
  }, [users, students]);

  const [guruScopeMode, setGuruScopeMode] = useState<'selected_gurus' | 'all_school'>(() =>
    currentUser?.role === 'Admin' ? 'selected_gurus' : 'all_school'
  );
  const [selectedGuruIds, setSelectedGuruIds] = useState<string[]>([]);
  const [guruPickerOpen, setGuruPickerOpen] = useState(false);
  const [guruSearchQuery, setGuruSearchQuery] = useState('');

  const [draft, setDraft] = useState<WcPrintConfig>(config || DEFAULT_PRINT_CONFIG);
  const [selectedDoc, setSelectedDoc] = useState<PrintDocumentType>('paket_lengkap');
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>(() =>
    students[0]?.id ? [students[0].id] : []
  );
  const [studentPickerOpen, setStudentPickerOpen] = useState(false);
  const [studentSearchQuery, setStudentSearchQuery] = useState('');
  const [scopeClassSheetsToSelected, setScopeClassSheetsToSelected] = useState(false);
  const [multiStudentOrder, setMultiStudentOrder] =
    useState<MultiStudentOrderMode>('berkas_per_orang');
  const [lampiranBPeriode, setLampiranBPeriode] = useState<EvaluasiPeriode | 'semua'>(() =>
    normalizeEvaluasiPeriode(students[0]?.perkembangan?.periode)
  );
  const [dummyEnabled, setDummyEnabled] = useState<boolean>(false);
  const [dummyStartDate, setDummyStartDate] = useState<string>(() => getDefaultJulyStartDate());
  const [dummyEndDate, setDummyEndDate] = useState<string>(() => getTodayIsoDate());
  const [dummySpanMode, setDummySpanMode] = useState<DummySpanMode>('to_end_date');
  const [dummyIncludeClassmates, setDummyIncludeClassmates] = useState<boolean>(true);
  const [showSettings, setShowSettings] = useState(true);
  const [showExportStrip, setShowExportStrip] = useState(true);
  const [openSections, setOpenSections] = useState<{
    identitas: boolean;
    sampul: boolean;
    font: boolean;
    orientasi: boolean;
    tabel: boolean;
    logo: boolean;
    kop: boolean;
    ttd: boolean;
  }>({
    identitas: true,
    sampul: true,
    font: true,
    orientasi: true,
    tabel: false,
    logo: true,
    kop: true,
    ttd: true,
  });
  const [selectedTableId, setSelectedTableId] = useState<PrintTableId | null>(null);
  const [sidebarTableId, setSidebarTableId] = useState<PrintTableId>('sop_prosedur');
  const [showTableGuides, setShowTableGuides] = useState<boolean>(false);
  const [previewPos, setPreviewPos] = useState<'side' | 'bottom'>('side');
  const [previewZoom, setPreviewZoom] = useState<number>(0.72);
  const [sigEditMode, setSigEditMode] = useState<PaperOrientation>('portrait');
  const [saving, setSaving] = useState(false);
  const [importingPrint, setImportingPrint] = useState(false);
  const [exportingType, setExportingType] = useState<'pdf' | 'word' | null>(null);
  const [savedNotice, setSavedNotice] = useState('');
  const [printError, setPrintError] = useState('');
  const [dragInfo, setDragInfo] = useState<{ side: 'left' | 'right'; index: number } | null>(null);
  const [coverDragMode, setCoverDragMode] = useState<boolean>(true);
  const [selectedCoverEl, setSelectedCoverEl] = useState<CoverElementKey | null>(null);
  const [activeDragKey, setActiveDragKey] = useState<CoverElementKey | null>(null);
  const [activeResizeKey, setActiveResizeKey] = useState<CoverElementKey | null>(null);
  const [coverSnappedX, setCoverSnappedX] = useState<boolean>(false);
  const coverDragRef = useRef<{
    key: CoverElementKey;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
  } | null>(null);
  const coverResizeRef = useRef<{
    key: CoverElementKey;
    handle: 'nw' | 'ne' | 'sw' | 'se' | 'e' | 'w';
    startClientX: number;
    startClientY: number;
    origScale: number;
    origWidthVal: number;
    unscaledW: number;
    unscaledH: number;
  } | null>(null);
  const [selectedSigRole, setSelectedSigRole] = useState<{
    role: 'kepsek' | 'guru' | 'stempel';
    orientation: PaperOrientation;
  } | null>(null);
  const [activeSigDrag, setActiveSigDrag] = useState<{
    role: 'kepsek' | 'guru' | 'stempel';
    orientation: PaperOrientation;
  } | null>(null);
  const [activeSigResize, setActiveSigResize] = useState<{
    role: 'kepsek' | 'guru' | 'stempel';
    orientation: PaperOrientation;
  } | null>(null);
  const [savingGuruSig, setSavingGuruSig] = useState(false);
  const [syncSigTransformsBoth, setSyncSigTransformsBoth] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('wc_sync_sig_both');
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const syncSigBothRef = useRef<boolean>(syncSigTransformsBoth);
  syncSigBothRef.current = syncSigTransformsBoth;
  const prevIncomingConfigJsonRef = useRef<string>('');
  const justFinishedCoverActionRef = useRef<number>(0);
  const justFinishedSigActionRef = useRef<number>(0);
  const sigDragRef = useRef<{
    role: 'kepsek' | 'guru' | 'stempel';
    orientation: PaperOrientation;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
  } | null>(null);
  const sigResizeRef = useRef<{
    role: 'kepsek' | 'guru' | 'stempel';
    orientation: PaperOrientation;
    handle: 'nw' | 'ne' | 'sw' | 'se';
    startClientX: number;
    startClientY: number;
    origScale: number;
    unscaledW: number;
    unscaledH: number;
  } | null>(null);
  const printImportInputRef = useRef<HTMLInputElement | null>(null);
  const studentPickerRef = useRef<HTMLDivElement | null>(null);

  const toggleSettingsPanel = () => {
    const nextShow = !showSettings;
    setShowSettings(nextShow);
    if (!nextShow && previewZoom < 0.9) setPreviewZoom(0.92);
    if (nextShow && previewPos === 'side' && previewZoom > 0.85) setPreviewZoom(0.72);
  };

  const toggleSection = (key: keyof typeof openSections) => {
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const setAllSections = (open: boolean) => {
    setOpenSections({
      identitas: open,
      sampul: open,
      font: open,
      orientasi: open,
      tabel: open,
      logo: open,
      kop: open,
      ttd: open,
    });
  };

  const currentCover = useMemo(() => resolveCoverConfig(draft), [draft]);

  const updateCover = (patch: Partial<CoverConfig>) => {
    setDraft((prev) => ({
      ...prev,
      cover_config: {
        ...resolveCoverConfig(prev),
        ...patch,
      },
    }));
  };

  const getCoverElTransform = (key: CoverElementKey): CoverElementTransform => {
    const raw = currentCover.elements?.[key];
    return {
      x: Number.isFinite(raw?.x) ? Number(raw?.x) : 0,
      y: Number.isFinite(raw?.y) ? Number(raw?.y) : 0,
      scale: Number.isFinite(raw?.scale) ? Number(raw?.scale) : 1,
      rotate: Number.isFinite(raw?.rotate) ? Number(raw?.rotate) : 0,
    };
  };

  const updateCoverElTransform = (
    key: CoverElementKey,
    patch: Partial<CoverElementTransform>
  ) => {
    const bounds = getCoverElementBounds(key);
    setDraft((prev) => {
      const resolved = resolveCoverConfig(prev);
      const prevEl = resolved.elements?.[key] ?? { x: 0, y: 0, scale: 1, rotate: 0 };
      const nextEl: CoverElementTransform = {
        x: Math.max(bounds.minX, Math.min(bounds.maxX, Math.round(patch.x ?? prevEl.x ?? 0))),
        y: Math.max(bounds.minY, Math.min(bounds.maxY, Math.round(patch.y ?? prevEl.y ?? 0))),
        scale: Math.max(
          0.15,
          Math.min(4.0, Number((patch.scale ?? prevEl.scale ?? 1).toFixed(2)))
        ),
        rotate: Math.max(-180, Math.min(180, Math.round(patch.rotate ?? prevEl.rotate ?? 0))),
      };
      return {
        ...prev,
        cover_config: {
          ...resolved,
          elements: {
            ...(resolved.elements || {}),
            [key]: nextEl,
          },
        },
      };
    });
  };

  const resetCoverElTransform = (key: CoverElementKey) => {
    setDraft((prev) => {
      const resolved = resolveCoverConfig(prev);
      const nextMap = { ...(resolved.elements || {}) };
      delete nextMap[key];
      return {
        ...prev,
        cover_config: {
          ...resolved,
          elements: nextMap,
        },
      };
    });
  };

  const resetAllCoverPositions = () => {
    updateCover({ elements: {} });
    setSelectedCoverEl(null);
  };

  const hasCustomCoverPositions = useMemo(() => {
    const els = currentCover.elements || {};
    return Object.values(els).some(
      (t) =>
        t &&
        ((t.x ?? 0) !== 0 ||
          (t.y ?? 0) !== 0 ||
          Math.abs((t.scale ?? 1) - 1) > 0.005 ||
          (t.rotate ?? 0) !== 0)
    );
  }, [currentCover.elements]);

  const updateTableStyle = (tableId: PrintTableId, next: TableStyleConfig) => {
    setDraft((prev) => ({
      ...prev,
      table_styles: {
        ...(prev.table_styles || {}),
        [tableId]: next,
      },
    }));
  };

  const resetTableStyle = (tableId: PrintTableId) => {
    setDraft((prev) => {
      const nextMap = { ...(prev.table_styles || {}) };
      delete nextMap[tableId];
      return {
        ...prev,
        table_styles: nextMap,
      };
    });
  };

  const resetAllTableStyles = () => {
    setDraft((prev) => ({
      ...prev,
      table_styles: {},
    }));
  };

  const openManualTableSidebar = (tableId: PrintTableId) => {
    setSelectedTableId(tableId);
    setSidebarTableId(tableId);
    setShowSettings(true);
    setOpenSections((prev) => ({ ...prev, tabel: true }));
  };

  const handleSelectTable = (tableId: PrintTableId) => {
    setSelectedTableId(tableId);
    setSidebarTableId(tableId);
  };

  const updateManualColWidth = (
    tableId: PrintTableId,
    colIdx: number,
    newVal: number,
    expectedCols: number
  ) => {
    const resolved = resolveTableStyle(draft, tableId, expectedCols);
    const cols = [...resolved.colWidths];
    if (cols.length <= 1 || colIdx < 0 || colIdx >= cols.length) return;
    const clampedTarget = Math.min(90, Math.max(2.5, Number.isFinite(newVal) ? newVal : cols[colIdx]));
    const otherIndices = cols.map((_, idx) => idx).filter((idx) => idx !== colIdx);
    const remainingTarget = 100 - clampedTarget;
    const otherSum = otherIndices.reduce((acc, idx) => acc + cols[idx], 0);
    const updated = [...cols];
    updated[colIdx] = Number(clampedTarget.toFixed(1));
    otherIndices.forEach((idx) => {
      const share = otherSum > 0 ? cols[idx] / otherSum : 1 / otherIndices.length;
      updated[idx] = Number(Math.max(2.5, remainingTarget * share).toFixed(1));
    });
    updateTableStyle(tableId, {
      ...resolved,
      colWidths: normalizeColWidthsSum(updated, 2.5),
    });
  };

  useEffect(() => {
    if (!activeDragKey) return;
    const onPointerMove = (ev: PointerEvent) => {
      const st = coverDragRef.current;
      if (!st) return;
      const bounds = getCoverElementBounds(st.key);
      const zoomFactor = Math.max(0.25, previewZoom);
      const dx = Math.round((ev.clientX - st.startClientX) / zoomFactor);
      const dy = Math.round((ev.clientY - st.startClientY) / zoomFactor);
      let nextX = Math.max(bounds.minX, Math.min(bounds.maxX, st.origX + dx));
      const nextY = Math.max(bounds.minY, Math.min(bounds.maxY, st.origY + dy));
      const isCenterable = st.key !== 'ornament_left' && st.key !== 'ornament_right';
      if (isCenterable && !ev.shiftKey && Math.abs(nextX) <= 3) {
        nextX = 0;
        setCoverSnappedX(true);
      } else {
        setCoverSnappedX(false);
      }
      updateCoverElTransform(st.key, { x: nextX, y: nextY });
    };
    const stopDrag = () => {
      justFinishedCoverActionRef.current = Date.now();
      coverDragRef.current = null;
      setActiveDragKey(null);
      setCoverSnappedX(false);
    };
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', stopDrag);
    window.addEventListener('pointercancel', stopDrag);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', stopDrag);
      window.removeEventListener('pointercancel', stopDrag);
    };
  }, [activeDragKey, previewZoom]);

  useEffect(() => {
    if (!activeResizeKey) return;
    const onPointerMove = (ev: PointerEvent) => {
      const st = coverResizeRef.current;
      if (!st) return;
      const zoomFactor = Math.max(0.25, previewZoom);
      const dx = (ev.clientX - st.startClientX) / zoomFactor;
      const dy = (ev.clientY - st.startClientY) / zoomFactor;
      const dirX = st.handle.includes('e') ? 1 : st.handle.includes('w') ? -1 : 0;
      const dirY = st.handle.includes('s') ? 1 : st.handle.includes('n') ? -1 : 0;

      if (st.handle === 'e' || st.handle === 'w') {
        const deltaW = dx * dirX * 2;
        if (st.key === 'divider') {
          updateCover({
            divider_width: Math.min(540, Math.max(30, Math.round(st.origWidthVal + deltaW))),
          });
        } else if (st.key === 'badge') {
          const pctDelta = (deltaW / 760) * 100;
          updateCover({
            badge_width: Math.min(96, Math.max(25, Math.round(st.origWidthVal + pctDelta))),
          });
        } else if (st.key === 'footer') {
          const pctDelta = (deltaW / 760) * 100;
          updateCover({
            footer_width: Math.min(96, Math.max(30, Math.round(st.origWidthVal + pctDelta))),
          });
        }
        return;
      }

      const delta = (dx * dirX + dy * dirY) / 2;
      const isCornerAnchored = st.key === 'ornament_left' || st.key === 'ornament_right';
      const baseDim = isCornerAnchored
        ? Math.max(70, (st.unscaledW + st.unscaledH) / 2)
        : Math.max(45, (st.unscaledW + st.unscaledH) / 4);
      const nextScale = Math.max(
        0.15,
        Math.min(4.0, Number((st.origScale + delta / baseDim).toFixed(2)))
      );
      updateCoverElTransform(st.key, { scale: nextScale });
    };
    const stopResize = () => {
      justFinishedCoverActionRef.current = Date.now();
      coverResizeRef.current = null;
      setActiveResizeKey(null);
    };
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', stopResize);
    window.addEventListener('pointercancel', stopResize);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', stopResize);
      window.removeEventListener('pointercancel', stopResize);
    };
  }, [activeResizeKey, previewZoom]);

  const getSigImgTransform = (
    role: 'kepsek' | 'guru' | 'stempel',
    orientation: PaperOrientation
  ): SignatureImageTransform => {
    const sigCfg = getSignatureForOrientation(draft, orientation);
    const raw =
      role === 'kepsek'
        ? sigCfg.ttd_kepsek_transform
        : role === 'stempel'
          ? sigCfg.stempel_kepsek_transform
          : sigCfg.ttd_guru_transform;
    const defaultX = role === 'stempel' ? -28 : 0;
    return {
      x: raw?.x ?? defaultX,
      y: raw?.y ?? 0,
      scale: raw?.scale ?? 1,
    };
  };

  const updateSigImgTransform = (
    role: 'kepsek' | 'guru' | 'stempel',
    orientation: PaperOrientation,
    patch: Partial<SignatureImageTransform>
  ) => {
    const key =
      role === 'kepsek'
        ? 'ttd_kepsek_transform'
        : role === 'stempel'
          ? 'stempel_kepsek_transform'
          : 'ttd_guru_transform';
    const defaultX = role === 'stempel' ? -28 : 0;
    setDraft((p) => {
      const curr = getSignatureForOrientation(p, orientation);
      const prevT = (role === 'kepsek'
        ? curr.ttd_kepsek_transform
        : role === 'stempel'
          ? curr.stempel_kepsek_transform
          : curr.ttd_guru_transform) || { x: defaultX, y: 0, scale: 1 };
      const nextT: SignatureImageTransform = {
        x: Math.min(650, Math.max(-650, Math.round(patch.x ?? prevT.x ?? defaultX))),
        y: Math.min(600, Math.max(-600, Math.round(patch.y ?? prevT.y ?? 0))),
        scale: Math.min(
          4.5,
          Math.max(0.2, Number((patch.scale ?? prevT.scale ?? 1).toFixed(2)))
        ),
      };
      if (syncSigBothRef.current) {
        const currLandscape = getSignatureForOrientation(p, 'landscape');
        return {
          ...p,
          [key]: nextT,
          ttd_landscape: {
            ...currLandscape,
            [key]: nextT,
          },
        };
      }
      if (orientation === 'landscape') {
        return {
          ...p,
          ttd_landscape: {
            ...curr,
            [key]: nextT,
          },
        };
      }
      return {
        ...p,
        [key]: nextT,
      };
    });
  };

  const syncAllSigTransformsToBoth = (sourceOrientation: PaperOrientation) => {
    setDraft((p) => {
      const src = getSignatureForOrientation(p, sourceOrientation);
      const currLandscape = getSignatureForOrientation(p, 'landscape');
      const kepsekT = src.ttd_kepsek_transform ?? { x: 0, y: 0, scale: 1 };
      const stempelT = src.stempel_kepsek_transform ?? { x: -28, y: 0, scale: 1 };
      const guruT = src.ttd_guru_transform ?? { x: 0, y: 0, scale: 1 };
      return {
        ...p,
        ttd_kepsek_transform: { ...kepsekT },
        stempel_kepsek_transform: { ...stempelT },
        ttd_guru_transform: { ...guruT },
        ttd_landscape: {
          ...currLandscape,
          ttd_kepsek_transform: { ...kepsekT },
          stempel_kepsek_transform: { ...stempelT },
          ttd_guru_transform: { ...guruT },
        },
      };
    });
    setSavedNotice(
      'Ukuran & posisi TTD Kepala Sekolah, Stempel, dan TTD Guru disamakan untuk Potret & Lanskap. Klik Simpan untuk menerapkan seterusnya.'
    );
  };

  const resetSigImgTransform = (
    role: 'kepsek' | 'guru' | 'stempel',
    orientation: PaperOrientation
  ) => {
    updateSigImgTransform(role, orientation, {
      x: role === 'stempel' ? -28 : 0,
      y: 0,
      scale: 1,
    });
  };

  useEffect(() => {
    if (!activeSigDrag) return;
    const onPointerMove = (ev: PointerEvent) => {
      const st = sigDragRef.current;
      if (!st) return;
      const zoomFactor = Math.max(0.25, previewZoom);
      const dx = (ev.clientX - st.startClientX) / zoomFactor;
      const dy = (ev.clientY - st.startClientY) / zoomFactor;
      updateSigImgTransform(st.role, st.orientation, {
        x: Math.round(st.origX + dx),
        y: Math.round(st.origY + dy),
      });
    };
    const stopDrag = () => {
      justFinishedSigActionRef.current = Date.now();
      sigDragRef.current = null;
      setActiveSigDrag(null);
    };
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', stopDrag);
    window.addEventListener('pointercancel', stopDrag);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', stopDrag);
      window.removeEventListener('pointercancel', stopDrag);
    };
  }, [activeSigDrag, previewZoom]);

  useEffect(() => {
    if (!activeSigResize) return;
    const onPointerMove = (ev: PointerEvent) => {
      const st = sigResizeRef.current;
      if (!st) return;
      const zoomFactor = Math.max(0.25, previewZoom);
      const dx = (ev.clientX - st.startClientX) / zoomFactor;
      const dy = (ev.clientY - st.startClientY) / zoomFactor;
      const dirX = st.handle.includes('e') ? 1 : -1;
      const dirY = st.handle.includes('s') ? 1 : -1;
      const delta = (dx * dirX + dy * dirY) / 2;
      const baseDim = Math.max(46, Math.min(80, (st.unscaledW + st.unscaledH) / 4));
      const nextScale = Math.max(
        0.2,
        Math.min(4.5, Number((st.origScale + delta / baseDim).toFixed(2)))
      );
      updateSigImgTransform(st.role, st.orientation, { scale: nextScale });
    };
    const stopResize = () => {
      justFinishedSigActionRef.current = Date.now();
      sigResizeRef.current = null;
      setActiveSigResize(null);
    };
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', stopResize);
    window.addEventListener('pointercancel', stopResize);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', stopResize);
      window.removeEventListener('pointercancel', stopResize);
    };
  }, [activeSigResize, previewZoom]);

  const copyKopToCoverFooter = () => {
    const kopTexts = (draft.kop_lines || [])
      .slice(0, 5)
      .map((l) => (l.text || '').trim())
      .filter(Boolean);
    updateCover({
      footer_mode: 'manual',
      footer_lines: kopTexts.length > 0 ? kopTexts : [draft.nama_sekolah].filter(Boolean),
    });
  };

  const getOrientation = (sheet: SheetKey): PaperOrientation =>
    draft.orientations?.[sheet] ?? 'portrait';

  const setSheetOrientation = (sheet: SheetKey, orientation: PaperOrientation) => {
    setDraft((prev) => ({
      ...prev,
      orientations: {
        ...(prev.orientations || {}),
        [sheet]: orientation,
      },
    }));
    setSigEditMode(orientation);
  };

  const getPageClass = (sheet: SheetKey, extra = '') =>
    `f4-page ${getOrientation(sheet) === 'landscape' ? 'f4-page-landscape' : ''} border border-slate-300 shadow-sm ${extra}`;

  const getPageStyle = (): React.CSSProperties => ({
    fontFamily: resolveFontStack(draft.doc_font),
  });

  const applyGlobalFont = (font: FontFamilyChoice) => {
    setDraft((prev) => ({
      ...prev,
      doc_font: font,
      kop_lines: prev.kop_lines.map((line) => ({ ...line, fontFamily: font })),
    }));
  };

  useEffect(() => {
    if (!isAdmin || guruWaliList.length === 0) return;
    setSelectedGuruIds((prev) => {
      const valid = prev.filter((id) => guruWaliList.some((g) => g.id === id));
      if (valid.length > 0) return valid;
      const firstWithStudents =
        guruWaliList.find((g) => students.some((s) => doesStudentBelongToGuru(s, g))) ??
        guruWaliList[0];
      return firstWithStudents ? [firstWithStudents.id] : [];
    });
  }, [isAdmin, guruWaliList, students]);

  const selectedGurus = useMemo(() => {
    if (!isAdmin || guruScopeMode === 'all_school' || guruWaliList.length === 0) return [];
    const matched = guruWaliList.filter((g) => selectedGuruIds.includes(g.id));
    if (matched.length > 0) return matched;
    return guruWaliList[0] ? [guruWaliList[0]] : [];
  }, [isAdmin, guruScopeMode, guruWaliList, selectedGuruIds]);

  const isPerGuruMode = isAdmin && guruScopeMode === 'selected_gurus' && selectedGurus.length > 0;
  const primaryReportUser =
    isPerGuruMode && selectedGurus.length === 1 ? selectedGurus[0] : currentUser;

  const scopedRawStudents = useMemo(() => {
    if (!isPerGuruMode) return students;
    return students.filter((st) => selectedGurus.some((g) => doesStudentBelongToGuru(st, g)));
  }, [isPerGuruMode, students, selectedGurus]);

  const scopedRawLogs = useMemo(() => {
    if (!isPerGuruMode) return logs;
    const idSet = new Set(scopedRawStudents.map((s) => s.id));
    return logs.filter((l) => idSet.has(l.student_id));
  }, [isPerGuruMode, logs, scopedRawStudents]);

  const dummyBundle = useMemo(() => {
    if (!dummyEnabled) return null;
    return generateDummyReportBundle(
      scopedRawStudents,
      selectedStudentIds,
      draft,
      {
        startDate: dummyStartDate,
        endDate: dummyEndDate,
        spanMode: dummySpanMode,
        includeSampleClassmates: dummyIncludeClassmates,
      },
      primaryReportUser
    );
  }, [
    dummyEnabled,
    scopedRawStudents,
    selectedStudentIds,
    draft,
    dummyStartDate,
    dummyEndDate,
    dummySpanMode,
    dummyIncludeClassmates,
    primaryReportUser,
  ]);

  const effectiveStudents = dummyEnabled && dummyBundle ? dummyBundle.students : scopedRawStudents;
  const effectiveLogs = dummyEnabled && dummyBundle ? dummyBundle.logs : scopedRawLogs;

  const visiblePeriodesMeta = useMemo(() => {
    if (dummyEnabled && dummyBundle) {
      return EVALUASI_PERIODES.filter((p) => dummyBundle.includedPeriodes.includes(p.value));
    }
    return EVALUASI_PERIODES;
  }, [dummyEnabled, dummyBundle]);

  useEffect(() => {
    if (!dummyEnabled || !dummyBundle) return;
    if (
      lampiranBPeriode !== 'semua' &&
      !dummyBundle.includedPeriodes.includes(lampiranBPeriode)
    ) {
      setLampiranBPeriode('semua');
    }
  }, [dummyEnabled, dummyBundle, lampiranBPeriode]);

  const applyDummyDurationPreset = (months: DummyDurationMonths) => {
    setDummySpanMode(`${months}_months` as DummySpanMode);
    setDummyEndDate(computeEndDateForMonths(dummyStartDate, months));
    setSavedNotice(
      `Laporan dummy disesuaikan untuk kebutuhan ${months} bulan (hanya menampilkan periode s.d. ${months} bulan).`
    );
  };

  const enableDummyReport = () => {
    setDummyEnabled(true);
    setLampiranBPeriode('semua');
    setSavedNotice(
      `Laporan dummy (Lampiran A–E) aktif mulai ${formatShortIdDate(dummyStartDate)}. Pilih kebutuhan 3, 6, 9, atau 12 bulan di panel atas.`
    );
  };

  const disableDummyReport = () => {
    setDummyEnabled(false);
    setSavedNotice('Data laporan dummy telah dihilangkan. Pratinjau kembali menggunakan data asli.');
  };

  const renderSheetControlStrip = (sheet: SheetKey, title: string) => {
    const ori = getOrientation(sheet);
    const isDummySheet =
      dummyEnabled &&
      (sheet === 'lampiran_b' ||
        sheet === 'lampiran_c' ||
        sheet === 'lampiran_d' ||
        sheet === 'lampiran_e');
    return (
      <div className="no-print w-full flex flex-wrap items-center justify-start gap-2 px-1 pb-1.5 text-[11px] text-slate-600 dark:text-slate-300">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold">
            {title} · {ori === 'landscape' ? 'F4 Lanskap (330 × 215 mm)' : 'F4 Potret (215 × 330 mm)'}
          </span>
          {sheet === 'sampul' && (
            <button
              type="button"
              onClick={() => {
                setShowSettings(true);
                setOpenSections((prev) => ({ ...prev, sampul: true }));
              }}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-purple-50 dark:bg-purple-950/50 border border-purple-200 dark:border-purple-800 text-purple-700 dark:text-purple-300 font-semibold hover:bg-purple-100 dark:hover:bg-purple-900/50 cursor-pointer"
              title="Buka panel kustomisasi bebas halaman sampul"
            >
              <Palette className="w-3 h-3" />
              <span>Atur Sampul</span>
            </button>
          )}
          {isDummySheet && (
            <button
              type="button"
              onClick={disableDummyReport}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 font-semibold hover:bg-rose-100 dark:hover:bg-rose-900/50 cursor-pointer"
              title="Klik untuk langsung menghilangkan seluruh data dummy"
            >
              <Trash2 className="w-3 h-3" />
              <span>Hilangkan Dummy</span>
            </button>
          )}
        </div>
        <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-white/90 dark:bg-slate-800 border border-slate-300 dark:border-slate-700">
          <button
            type="button"
            onClick={() => setSheetOrientation(sheet, 'portrait')}
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-semibold cursor-pointer ${
              ori === 'portrait'
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
            }`}
          >
            <RectangleVertical className="w-3 h-3" />
            <span>Potret</span>
          </button>
          <button
            type="button"
            onClick={() => setSheetOrientation(sheet, 'landscape')}
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-semibold cursor-pointer ${
              ori === 'landscape'
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
            }`}
          >
            <RectangleHorizontal className="w-3 h-3" />
            <span>Lanskap</span>
          </button>
        </div>
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          title="Simpan pengaturan format, ukuran & posisi TTD/Stempel saat ini"
          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg font-bold cursor-pointer transition-colors disabled:opacity-60 ${
            hasUnsavedChanges
              ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs'
              : 'bg-white/95 dark:bg-slate-800 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700 hover:bg-emerald-50'
          }`}
        >
          {saving ? (
            <Loader2 className="w-3 h-3 animate-spin" />
          ) : hasUnsavedChanges ? (
            <Save className="w-3 h-3" />
          ) : (
            <Check className="w-3 h-3" />
          )}
          <span>{saving ? 'Menyimpan...' : hasUnsavedChanges ? 'Simpan' : 'Tersimpan'}</span>
        </button>
      </div>
    );
  };

  const normalizedSavedJson = useMemo(
    () => JSON.stringify(sanitizePrintConfigForFirestore(config || DEFAULT_PRINT_CONFIG)),
    [config]
  );

  const normalizedDraftJson = useMemo(
    () => JSON.stringify(sanitizePrintConfigForFirestore(draft)),
    [draft]
  );

  const hasUnsavedChanges = normalizedDraftJson !== normalizedSavedJson;

  const hasSigTransformMismatch = useMemo(() => {
    const pKepsek = draft.ttd_kepsek_transform ?? { x: 0, y: 0, scale: 1 };
    const pStempel = draft.stempel_kepsek_transform ?? { x: -28, y: 0, scale: 1 };
    const pGuru = draft.ttd_guru_transform ?? { x: 0, y: 0, scale: 1 };
    const lSig = getSignatureForOrientation(draft, 'landscape');
    const lKepsek = lSig.ttd_kepsek_transform ?? { x: 0, y: 0, scale: 1 };
    const lStempel = lSig.stempel_kepsek_transform ?? { x: -28, y: 0, scale: 1 };
    const lGuru = lSig.ttd_guru_transform ?? { x: 0, y: 0, scale: 1 };
    const diff = (a: SignatureImageTransform, b: SignatureImageTransform) =>
      Math.round(a.x) !== Math.round(b.x) ||
      Math.round(a.y) !== Math.round(b.y) ||
      Math.abs((a.scale ?? 1) - (b.scale ?? 1)) > 0.005;
    return diff(pKepsek, lKepsek) || diff(pStempel, lStempel) || diff(pGuru, lGuru);
  }, [draft]);

  useEffect(() => {
    const incoming = config || DEFAULT_PRINT_CONFIG;
    const prevIncoming = prevIncomingConfigJsonRef.current;
    if (incoming && normalizedSavedJson === prevIncoming) return;
    prevIncomingConfigJsonRef.current = normalizedSavedJson;
    setDraft((currentDraft) => {
      const currentJson = JSON.stringify(sanitizePrintConfigForFirestore(currentDraft));
      if (!prevIncoming || currentJson === prevIncoming || currentJson === normalizedSavedJson) {
        return incoming;
      }
      return currentDraft;
    });
  }, [config, normalizedSavedJson]);

  useEffect(() => {
    if (effectiveStudents.length === 0) return;
    setSelectedStudentIds((prev) => {
      const validIds = prev.filter((id) => effectiveStudents.some((s) => s.id === id));
      if (validIds.length > 0) {
        return validIds.length === prev.length ? prev : validIds;
      }
      return [effectiveStudents[0].id];
    });
  }, [effectiveStudents]);

  const selectedStudents = useMemo(() => {
    const matched = effectiveStudents.filter((s) => selectedStudentIds.includes(s.id));
    if (matched.length > 0) return matched;
    return effectiveStudents[0] ? [effectiveStudents[0]] : [];
  }, [effectiveStudents, selectedStudentIds]);

  const activeStudent = selectedStudents[0] ?? null;

  const classStudentsForSheets = useMemo(
    () =>
      scopeClassSheetsToSelected && selectedStudents.length > 0
        ? selectedStudents
        : effectiveStudents,
    [scopeClassSheetsToSelected, selectedStudents, effectiveStudents]
  );

  const classLogsForSheets = useMemo(() => {
    if (!scopeClassSheetsToSelected || selectedStudents.length === 0) {
      return effectiveLogs;
    }
    const idSet = new Set(selectedStudents.map((s) => s.id));
    return effectiveLogs.filter((l) => idSet.has(l.student_id));
  }, [scopeClassSheetsToSelected, selectedStudents, effectiveLogs]);

  const filteredPickerStudents = useMemo(() => {
    const q = studentSearchQuery.trim().toLowerCase();
    if (!q) return effectiveStudents;
    return effectiveStudents.filter(
      (s) =>
        s.nama_lengkap.toLowerCase().includes(q) ||
        s.kelas.toLowerCase().includes(q) ||
        (s.nis || '').toLowerCase().includes(q)
    );
  }, [effectiveStudents, studentSearchQuery]);

  const toggleStudentSelection = (studentId: string) => {
    setSelectedStudentIds((prev) => {
      if (prev.includes(studentId)) {
        if (prev.length <= 1) return prev;
        return prev.filter((id) => id !== studentId);
      }
      return [...prev, studentId];
    });
  };

  const selectAllFilteredStudents = () => {
    const idsToAdd = filteredPickerStudents.map((s) => s.id);
    if (idsToAdd.length === 0) return;
    setSelectedStudentIds((prev) => {
      const merged = new Set([...prev, ...idsToAdd]);
      return Array.from(merged);
    });
  };

  const resetToSingleStudent = (targetId?: string) => {
    const fallbackId = targetId || selectedStudents[0]?.id || effectiveStudents[0]?.id;
    if (fallbackId) setSelectedStudentIds([fallbackId]);
  };

  const selectedDocLabel =
    DOC_OPTIONS.find((opt) => opt.id === selectedDoc)?.label ?? DOC_OPTIONS[0].label;

  const toggleGuruSelection = (guru: WcUser) => {
    setGuruScopeMode('selected_gurus');
    const isCurrentlySelected = selectedGuruIds.includes(guru.id);
    if (isCurrentlySelected) {
      if (selectedGuruIds.length <= 1) return;
      const nextGuruIds = selectedGuruIds.filter((id) => id !== guru.id);
      setSelectedGuruIds(nextGuruIds);
      const remainingGurus = guruWaliList.filter((g) => nextGuruIds.includes(g.id));
      const remainingStudentIds = new Set(
        students
          .filter((st) => remainingGurus.some((g) => doesStudentBelongToGuru(st, g)))
          .map((s) => s.id)
      );
      setSelectedStudentIds((prev) => {
        const filtered = prev.filter((id) => remainingStudentIds.has(id));
        if (filtered.length > 0) return filtered;
        const firstId = Array.from(remainingStudentIds)[0];
        return firstId ? [firstId] : [];
      });
    } else {
      const nextGuruIds = [...selectedGuruIds, guru.id];
      setSelectedGuruIds(nextGuruIds);
      const addedStudentIds = students
        .filter((st) => doesStudentBelongToGuru(st, guru))
        .map((s) => s.id);
      if (addedStudentIds.length > 0) {
        setSelectedStudentIds((prev) => Array.from(new Set([...prev, ...addedStudentIds])));
      }
    }
  };

  const selectSingleGuruOnly = (guru: WcUser) => {
    setGuruScopeMode('selected_gurus');
    setSelectedGuruIds([guru.id]);
    const guruStudents = students.filter((st) => doesStudentBelongToGuru(st, guru));
    setSelectedStudentIds(guruStudents.map((s) => s.id));
  };

  const selectAllGurus = () => {
    if (guruWaliList.length === 0) return;
    setGuruScopeMode('selected_gurus');
    setSelectedGuruIds(guruWaliList.map((g) => g.id));
    const allGuruStudentIds = students
      .filter((st) => guruWaliList.some((g) => doesStudentBelongToGuru(st, g)))
      .map((s) => s.id);
    setSelectedStudentIds(allGuruStudentIds);
  };

  const filteredPickerGurus = useMemo(() => {
    const q = guruSearchQuery.trim().toLowerCase();
    if (!q) return guruWaliList;
    return guruWaliList.filter(
      (g) =>
        g.nama.toLowerCase().includes(q) ||
        (g.nip || '').toLowerCase().includes(q) ||
        (g.jabatan || '').toLowerCase().includes(q)
    );
  }, [guruWaliList, guruSearchQuery]);

  const guruButtonLabel = useMemo(() => {
    if (!isPerGuruMode) {
      return `Semua Sekolah (Admin · ${students.length} murid)`;
    }
    if (selectedGurus.length === 1) {
      const g = selectedGurus[0];
      const count = students.filter((st) => doesStudentBelongToGuru(st, g)).length;
      return `Guru: ${g.nama} (${count} murid)`;
    }
    if (guruWaliList.length > 1 && selectedGurus.length === guruWaliList.length) {
      return `Semua Guru Wali (${selectedGurus.length} guru)`;
    }
    return `${selectedGurus.length} Guru Wali Dipilih (${selectedGurus[0]?.nama.split(' ')[0] || ''}, +${selectedGurus.length - 1})`;
  }, [isPerGuruMode, selectedGurus, guruWaliList.length, students]);

  interface LocalGuruRenderCtx {
    reportUser: WcUser | null | undefined;
    students: WcStudent[];
    selectedStudents: WcStudent[];
    logs: WcLog[];
    dummyBundle: ReturnType<typeof generateDummyReportBundle> | null;
  }

  const guruRenderBundles: LocalGuruRenderCtx[] = useMemo(() => {
    if (!isPerGuruMode || selectedGurus.length <= 1) {
      return [
        {
          reportUser: primaryReportUser,
          students: classStudentsForSheets,
          selectedStudents,
          logs: classLogsForSheets,
          dummyBundle,
        },
      ];
    }

    return selectedGurus.map((guru) => {
      const gRawStudents = students.filter((st) => doesStudentBelongToGuru(st, guru));
      const gRawIds = new Set(gRawStudents.map((s) => s.id));
      const gRawLogs = logs.filter((l) => gRawIds.has(l.student_id));
      const gSelectedIds = gRawStudents
        .filter((s) => selectedStudentIds.includes(s.id))
        .map((s) => s.id);
      const gTargetIds = gSelectedIds.length > 0 ? gSelectedIds : gRawStudents.map((s) => s.id);

      const gDummy = dummyEnabled
        ? generateDummyReportBundle(
            gRawStudents,
            gTargetIds,
            draft,
            {
              startDate: dummyStartDate,
              endDate: dummyEndDate,
              spanMode: dummySpanMode,
              includeSampleClassmates: dummyIncludeClassmates,
            },
            guru
          )
        : null;

      const gEffStudents = dummyEnabled && gDummy ? gDummy.students : gRawStudents;
      const gEffLogs = dummyEnabled && gDummy ? gDummy.logs : gRawLogs;
      const gSelectedStudents =
        dummyEnabled && gDummy
          ? gEffStudents
          : gEffStudents.filter((s) => gTargetIds.includes(s.id));
      const gSheetStudents =
        scopeClassSheetsToSelected && gSelectedStudents.length > 0
          ? gSelectedStudents
          : gEffStudents;
      const gSheetStudentIds = new Set(gSheetStudents.map((s) => s.id));
      const gSheetLogs =
        scopeClassSheetsToSelected && gSelectedStudents.length > 0
          ? gEffLogs.filter((l) => gSheetStudentIds.has(l.student_id))
          : gEffLogs;

      return {
        reportUser: guru,
        students: gSheetStudents,
        selectedStudents: gSelectedStudents.length > 0 ? gSelectedStudents : gSheetStudents,
        logs: gSheetLogs,
        dummyBundle: gDummy,
      };
    });
  }, [
    isPerGuruMode,
    selectedGurus,
    primaryReportUser,
    classStudentsForSheets,
    selectedStudents,
    classLogsForSheets,
    dummyBundle,
    students,
    logs,
    selectedStudentIds,
    dummyEnabled,
    draft,
    dummyStartDate,
    dummyEndDate,
    dummySpanMode,
    dummyIncludeClassmates,
    scopeClassSheetsToSelected,
  ]);

  const exportGuruBundles: PrintExportGuruBundle[] = useMemo(
    () =>
      guruRenderBundles.map((b) => ({
        currentUser: b.reportUser,
        students: b.students,
        selectedStudents: b.selectedStudents,
        activeStudent: b.selectedStudents[0] ?? b.students[0] ?? null,
        logs: b.logs,
        dummyMeta:
          dummyEnabled && b.dummyBundle
            ? {
                startDate: dummyStartDate,
                effectiveEndDate: b.dummyBundle.effectiveEndDate,
                activeMonths: b.dummyBundle.activeMonths,
                periodRanges: b.dummyBundle.periodRanges,
                sessionDates: b.dummyBundle.sessionDates,
              }
            : null,
      })),
    [guruRenderBundles, dummyEnabled, dummyStartDate]
  );

  const studentButtonLabel = useMemo(() => {
    if (effectiveStudents.length === 0) return 'Belum ada murid';
    if (selectedStudents.length === 0) return 'Pilih Murid';
    if (selectedStudents.length === 1) {
      return `Murid: ${selectedStudents[0].nama_lengkap} (${selectedStudents[0].kelas})`;
    }
    if (
      effectiveStudents.length > 1 &&
      selectedStudents.length === effectiveStudents.length
    ) {
      return `Semua Murid Dipilih (${selectedStudents.length} murid)`;
    }
    const firstShort =
      selectedStudents[0].nama_panggilan ||
      selectedStudents[0].nama_lengkap.split(' ')[0];
    return `${selectedStudents.length} Murid Dipilih (${firstShort}, +${
      selectedStudents.length - 1
    })`;
  }, [selectedStudents, effectiveStudents.length]);

  const handleSave = async () => {
    setSaving(true);
    setSavedNotice('');
    setPrintError('');
    try {
      const sanitized = sanitizePrintConfigForFirestore(draft);
      await savePrintConfig(sanitized);
      prevIncomingConfigJsonRef.current = JSON.stringify(sanitized);
      setDraft(sanitized);
      onConfigSaved?.(sanitized);
      setSavedNotice(
        'Pengaturan Kop Surat, ukuran & posisi TTD/Stempel berhasil disimpan dan otomatis digunakan untuk cetakan selanjutnya.'
      );
    } catch (err) {
      setPrintError(
        err instanceof Error ? err.message : 'Gagal menyimpan pengaturan format cetak ke Firestore.'
      );
    } finally {
      setSaving(false);
    }
  };

  const hasCustomAppLogo = Boolean(
    appConfig?.app_logo && appConfig.app_logo.trim() && appConfig.app_logo !== DEFAULT_LOGO_URL
  );
  const hasCustomAppSchool = Boolean(
    appConfig?.school_name &&
      appConfig.school_name.trim() &&
      appConfig.school_name.trim().toUpperCase() !== DEFAULT_PRINT_CONFIG.nama_sekolah.toUpperCase()
  );
  const isDraftUsingDefaultBranding =
    draft.nama_sekolah.trim().toUpperCase() === DEFAULT_PRINT_CONFIG.nama_sekolah.toUpperCase() ||
    draft.logo_kiri === DEFAULT_LOGO_URL;
  const hasAppBrandingMismatch =
    isDraftUsingDefaultBranding && (hasCustomAppLogo || hasCustomAppSchool);

  const applyAppBrandingToPrint = async (saveNow = true) => {
    const customLogo = hasCustomAppLogo ? appConfig!.app_logo.trim() : '';
    const customSchool = appConfig?.school_name?.trim() || '';
    const customAddress = appConfig?.school_address?.trim() || '';
    const nextKopLines = draft.kop_lines.map((line, idx) => {
      const upper = (line.text || '').toUpperCase();
      if (idx === 2 && customSchool && upper.includes('JAYAKARTA')) {
        return { ...line, text: customSchool.toUpperCase() };
      }
      if (idx === 3 && customAddress && upper.includes('MENTENG')) {
        return { ...line, text: customAddress };
      }
      return line;
    });
    const replaceSchoolInRows = (rows: SignatureRow[]) =>
      rows.map((r) =>
        customSchool && /Jayakarta/i.test(r.text)
          ? { ...r, text: r.text.replace(/SMA NEGERI 1 JAYAKARTA/gi, customSchool) }
          : r
      );
    const nextConfig = sanitizePrintConfigForFirestore({
      ...draft,
      ...(customLogo ? { logo_kiri: customLogo, logo_kanan: customLogo } : {}),
      ...(customSchool ? { nama_sekolah: customSchool } : {}),
      kop_lines: nextKopLines,
      ttd_left_rows: replaceSchoolInRows(draft.ttd_left_rows),
      ttd_landscape: draft.ttd_landscape
        ? {
            ...draft.ttd_landscape,
            ttd_left_rows: replaceSchoolInRows(draft.ttd_landscape.ttd_left_rows),
          }
        : undefined,
    });
    setDraft(nextConfig);
    if (!saveNow) {
      setSavedNotice('Logo & nama sekolah dari Pengaturan Aplikasi diterapkan ke pratinjau.');
      return;
    }
    setSaving(true);
    setPrintError('');
    try {
      await savePrintConfig(nextConfig);
      prevIncomingConfigJsonRef.current = JSON.stringify(nextConfig);
      onConfigSaved?.(nextConfig);
      setSavedNotice(
        'Logo & identitas sekolah dari Pengaturan Aplikasi berhasil dipulihkan dan disimpan.'
      );
    } catch (err) {
      setPrintError(
        err instanceof Error ? err.message : 'Gagal menyimpan pemulihan logo & identitas.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleLogoUpload = async (side: 'logo_kiri' | 'logo_kanan', file: File | undefined) => {
    if (!file) return;
    const compressed = await compressImageFile(file, 320, 0.8);
    setDraft((p) => ({ ...p, [side]: compressed }));
  };

  const updateKopLine = (index: number, patch: Partial<KopLine>) => {
    setDraft((p) => {
      const next = [...p.kop_lines];
      next[index] = { ...next[index], ...patch };
      return { ...p, kop_lines: next };
    });
  };

  const editingSig: SignatureSettings = getSignatureForOrientation(draft, sigEditMode);

  const updateEditingSig = (
    updater:
      | Partial<SignatureSettings>
      | ((curr: SignatureSettings) => Partial<SignatureSettings>)
  ) => {
    setDraft((p) => {
      const curr = getSignatureForOrientation(p, sigEditMode);
      const patch = typeof updater === 'function' ? updater(curr) : updater;
      if (sigEditMode === 'landscape') {
        return {
          ...p,
          ttd_landscape: {
            ...curr,
            ...patch,
          },
        };
      }
      return {
        ...p,
        ...patch,
      };
    });
  };

  const copyPortraitSigToLandscape = () => {
    setDraft((p) => {
      const portraitSig = getSignatureForOrientation(p, 'portrait');
      return {
        ...p,
        ttd_landscape: {
          ...portraitSig,
          ttd_left_rows: portraitSig.ttd_left_rows.map((r) => ({ ...r })),
          ttd_right_rows: portraitSig.ttd_right_rows.map((r) => ({ ...r })),
        },
      };
    });
    setSavedNotice('Pengaturan Tanda Tangan Potret berhasil disalin ke Mode Lanskap.');
  };

  const copyLandscapeSigToPortrait = () => {
    setDraft((p) => {
      const landscapeSig = getSignatureForOrientation(p, 'landscape');
      return {
        ...p,
        ttd_layout: landscapeSig.ttd_layout,
        ttd_offset_x: landscapeSig.ttd_offset_x,
        ttd_left_offset_x: landscapeSig.ttd_left_offset_x,
        ttd_right_offset_x: landscapeSig.ttd_right_offset_x,
        ttd_spacer: landscapeSig.ttd_spacer,
        ttd_align: landscapeSig.ttd_align,
        ttd_left_rows: landscapeSig.ttd_left_rows.map((r) => ({ ...r })),
        ttd_right_rows: landscapeSig.ttd_right_rows.map((r) => ({ ...r })),
        ttd_kepsek_transform: landscapeSig.ttd_kepsek_transform
          ? { ...landscapeSig.ttd_kepsek_transform }
          : p.ttd_kepsek_transform,
        ttd_guru_transform: landscapeSig.ttd_guru_transform
          ? { ...landscapeSig.ttd_guru_transform }
          : p.ttd_guru_transform,
        stempel_kepsek_transform: landscapeSig.stempel_kepsek_transform
          ? { ...landscapeSig.stempel_kepsek_transform }
          : p.stempel_kepsek_transform,
      };
    });
    setSavedNotice('Pengaturan Tanda Tangan Lanskap berhasil disalin ke Mode Potret.');
  };

  const updateSigRow = (
    side: 'ttd_left_rows' | 'ttd_right_rows',
    index: number,
    patch: Partial<SignatureRow>
  ) => {
    updateEditingSig((curr) => {
      const next = [...curr[side]];
      next[index] = { ...next[index], ...patch };
      return { [side]: next };
    });
  };

  const stabilizeSpacer = (rows: SignatureRow[]) => {
    if (rows.some((r) => r.spacerBefore !== undefined)) return rows;
    const fallbackIdx = Math.max(1, rows.length - 2);
    return rows.map((r, i) => ({ ...r, spacerBefore: i === fallbackIdx }));
  };

  const addSigRow = (side: 'ttd_left_rows' | 'ttd_right_rows') => {
    updateEditingSig((curr) => {
      const stabilized = stabilizeSpacer(curr[side]);
      return {
        [side]: [
          ...stabilized,
          {
            id: `row-${Date.now()}`,
            text: 'Baris Tanda Tangan Baru',
            bold: false,
            underline: false,
            spacerBefore: false,
          },
        ],
      };
    });
  };

  const removeSigRow = (side: 'ttd_left_rows' | 'ttd_right_rows', index: number) => {
    updateEditingSig((curr) => {
      const stabilized = stabilizeSpacer(curr[side]);
      return {
        [side]: stabilized.filter((_, i) => i !== index),
      };
    });
  };

  const moveSigRow = (
    side: 'ttd_left_rows' | 'ttd_right_rows',
    from: number,
    to: number
  ) => {
    updateEditingSig((curr) => {
      const arr = [...stabilizeSpacer(curr[side])];
      if (to < 0 || to >= arr.length) return {};
      const [item] = arr.splice(from, 1);
      arr.splice(to, 0, item);
      return { [side]: arr };
    });
  };

  const handleImportPrintFile = async (file: File | undefined) => {
    if (!file) return;
    setImportingPrint(true);
    setPrintError('');
    setSavedNotice('');
    try {
      const { configPatch, importedStudents } = await importPrintTemplateFromFile(file, draft);
      setDraft((prev) => ({
        ...prev,
        ...configPatch,
      }));
      if (importedStudents.length > 0) {
        await Promise.all(
          importedStudents.map((st) =>
            setDoc(doc(db, COLLECTIONS.students, st.id), sanitizeStudentForFirestore(st))
          )
        );
      }
      setSavedNotice(
        `Berhasil mengimpor "${file.name}"${
          importedStudents.length > 0
            ? ` (${importedStudents.length} murid disimpan ke database)`
            : ''
        }. Klik Simpan Format untuk menyimpan perubahan Kop ke Firestore.`
      );
    } catch (err) {
      setPrintError(err instanceof Error ? err.message : 'Gagal mengimpor file template.');
    } finally {
      setImportingPrint(false);
      if (printImportInputRef.current) printImportInputRef.current.value = '';
    }
  };

  const clampLogoSize = (val?: number) => {
    const num = Number(val);
    if (!Number.isFinite(num) || num <= 0) return 64;
    return Math.min(200, Math.max(24, Math.round(num)));
  };

  const renderKopSurat = () => {
    const leftSize = clampLogoSize(draft.logo_kiri_size);
    const rightSize = clampLogoSize(draft.logo_kanan_size);
    return (
      <div className="border-b-[3px] border-double border-slate-900 pb-2.5 mb-4 flex items-center justify-between gap-3">
        <div
          className="shrink-0 flex items-center justify-center"
          style={{ width: `${leftSize}px`, height: `${leftSize}px` }}
        >
          {draft.logo_kiri && (
            <SmartPhoto
              src={draft.logo_kiri}
              alt="Logo Kiri"
              className="w-full h-full object-contain"
            />
          )}
        </div>
        <div className="flex-1 text-center leading-snug">
          {draft.kop_lines.map((line) => (
            <div
              key={line.id}
              style={{
                fontFamily: resolveFontStack(line.fontFamily),
                fontSize: `${line.fontSize}pt`,
                fontWeight: line.bold ? 700 : 400,
                fontStyle: line.italic ? 'italic' : 'normal',
                textDecoration: line.underline ? 'underline' : 'none',
              }}
            >
              {line.text}
            </div>
          ))}
        </div>
        <div
          className="shrink-0 flex items-center justify-center"
          style={{ width: `${rightSize}px`, height: `${rightSize}px` }}
        >
          {draft.logo_kanan && (
            <SmartPhoto
              src={draft.logo_kanan}
              alt="Logo Kanan"
              className="w-full h-full object-contain"
            />
          )}
        </div>
      </div>
    );
  };

  // Independent per-column signature block using orientation-specific settings
  const renderColumnRows = (
    rows: SignatureRow[],
    spacerPx: number,
    colOffsetX = 0,
    sigImageOpts?: {
      role: 'kepsek' | 'guru';
      orientation: PaperOrientation;
      align: SignatureSettings['ttd_align'];
      url: string;
      visible: boolean;
      stempelUrl?: string;
      stempelVisible?: boolean;
    }
  ) => {
    const hasExplicitSpacer = rows.some((r) => r.spacerBefore !== undefined);
    const fallbackIdx = Math.max(1, rows.length - 2);
    const alignMode = sigImageOpts?.align ?? 'left';

    const renderDraggableImgBox = (
      imgRole: 'kepsek' | 'guru' | 'stempel',
      url: string,
      visible: boolean,
      orientation: PaperOrientation
    ) => {
      if (!visible || !url) return null;
      const sigT = getSigImgTransform(imgRole, orientation);
      const isSigSelected = Boolean(
        selectedSigRole &&
          selectedSigRole.role === imgRole &&
          selectedSigRole.orientation === orientation
      );
      const isSigDragging = Boolean(
        activeSigDrag &&
          activeSigDrag.role === imgRole &&
          activeSigDrag.orientation === orientation
      );
      const isSigResizing = Boolean(
        activeSigResize &&
          activeSigResize.role === imgRole &&
          activeSigResize.orientation === orientation
      );
      const invScale = 1 / Math.max(0.2, sigT.scale);
      const baseBoxW = imgRole === 'stempel' ? 92 : 140;
      const baseBoxH =
        imgRole === 'stempel' ? 92 : Math.max(46, Math.min(76, spacerPx + 10));

      const roleLabel =
        imgRole === 'stempel' ? 'Stempel' : imgRole === 'kepsek' ? 'TTD Kepsek' : 'TTD Guru';
      const accentRing =
        imgRole === 'stempel'
          ? isSigDragging || isSigResizing
            ? 'ring-2 ring-purple-600 ring-offset-1 ring-offset-white/80 shadow-md'
            : isSigSelected
              ? 'ring-2 ring-purple-600 ring-offset-1 ring-offset-white/80'
              : 'ring-1 ring-transparent hover:ring-purple-400 hover:ring-dashed'
          : isSigDragging || isSigResizing
            ? 'ring-2 ring-blue-600 ring-offset-1 ring-offset-white/80 shadow-md'
            : isSigSelected
              ? 'ring-2 ring-blue-600 ring-offset-1 ring-offset-white/80'
              : 'ring-1 ring-transparent hover:ring-blue-400 hover:ring-dashed';
      const baseZ = isSigDragging || isSigResizing ? 45 : isSigSelected ? 35 : imgRole === 'stempel' ? 15 : 20;

      const horizontalAnchorStyle: React.CSSProperties =
        alignMode === 'center'
          ? { left: '50%', marginLeft: `${-Math.round(baseBoxW / 2)}px` }
          : alignMode === 'right'
            ? { right: '0px' }
            : { left: '0px' };

      const corners: {
        id: 'nw' | 'ne' | 'sw' | 'se';
        pos: string;
        cursor: string;
      }[] = [
        { id: 'nw', pos: '-top-1.5 -left-1.5', cursor: 'cursor-nwse-resize' },
        { id: 'ne', pos: '-top-1.5 -right-1.5', cursor: 'cursor-nesw-resize' },
        { id: 'sw', pos: '-bottom-1.5 -left-1.5', cursor: 'cursor-nesw-resize' },
        { id: 'se', pos: '-bottom-1.5 -right-1.5', cursor: 'cursor-nwse-resize' },
      ];

      return (
        <div
          key={`sig-img-${imgRole}`}
          onClick={(e) => {
            e.stopPropagation();
            setSelectedSigRole({ role: imgRole, orientation });
            setSigEditMode(orientation);
          }}
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            e.preventDefault();
            e.stopPropagation();
            setSelectedSigRole({ role: imgRole, orientation });
            setSigEditMode(orientation);
            sigDragRef.current = {
              role: imgRole,
              orientation,
              startClientX: e.clientX,
              startClientY: e.clientY,
              origX: sigT.x,
              origY: sigT.y,
            };
            setActiveSigDrag({ role: imgRole, orientation });
          }}
          title={`Seret untuk memindahkan ${roleLabel}, tarik 4 sudut untuk perbesar / perkecil bebas`}
          className={`cover-el-draggable group/sig absolute flex items-center justify-center select-none cursor-move rounded transition-[box-shadow] ${accentRing}`}
          style={{
            ...horizontalAnchorStyle,
            top: '50%',
            marginTop: `${-Math.round(baseBoxH / 2)}px`,
            width: `${baseBoxW}px`,
            height: `${baseBoxH}px`,
            zIndex: baseZ,
            transform: `translate(${sigT.x}px, ${sigT.y}px) scale(${sigT.scale})`,
            transformOrigin: 'center center',
            touchAction: 'none',
          }}
        >
          <SmartPhoto
            src={url}
            alt={roleLabel}
            className="w-full h-full object-contain pointer-events-none select-none mix-blend-multiply"
          />
          <span
            className={`no-print pointer-events-none absolute -top-5 left-1/2 px-1.5 py-0.5 rounded text-white text-[9px] font-bold font-mono-tabular whitespace-nowrap shadow-xs z-50 transition-opacity ${
              imgRole === 'stempel' ? 'bg-purple-700' : 'bg-blue-600'
            } ${isSigSelected ? 'opacity-100' : 'opacity-0 group-hover/sig:opacity-100'}`}
            style={{ transform: `translateX(-50%) scale(${invScale})` }}
          >
            {roleLabel} · {Math.round(sigT.scale * 100)}%
          </span>
          {corners.map((c) => (
            <span
              key={c.id}
              onPointerDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setSelectedSigRole({ role: imgRole, orientation });
                setSigEditMode(orientation);
                sigResizeRef.current = {
                  role: imgRole,
                  orientation,
                  handle: c.id,
                  startClientX: e.clientX,
                  startClientY: e.clientY,
                  origScale: sigT.scale,
                  unscaledW: baseBoxW,
                  unscaledH: baseBoxH,
                };
                setActiveSigResize({ role: imgRole, orientation });
              }}
              onClick={(e) => e.stopPropagation()}
              title="Tarik sudut untuk perbesar / perkecil secara bebas"
              style={{ transform: `scale(${invScale})` }}
              className={`no-print absolute ${c.pos} w-3.5 h-3.5 rounded-[3px] bg-white border-2 shadow-sm z-50 transition-opacity ${
                imgRole === 'stempel'
                  ? 'border-purple-600 hover:bg-purple-100'
                  : 'border-blue-600 hover:bg-blue-100'
              } ${isSigSelected ? 'opacity-100' : 'opacity-45 group-hover/sig:opacity-100'} ${c.cursor}`}
            />
          ))}
        </div>
      );
    };

    const renderSpacerGraphics = () => {
      if (!sigImageOpts) return null;
      return (
        <>
          {sigImageOpts.role === 'kepsek' &&
            sigImageOpts.stempelVisible &&
            sigImageOpts.stempelUrl &&
            renderDraggableImgBox(
              'stempel',
              sigImageOpts.stempelUrl,
              true,
              sigImageOpts.orientation
            )}
          {sigImageOpts.visible &&
            sigImageOpts.url &&
            renderDraggableImgBox(
              sigImageOpts.role,
              sigImageOpts.url,
              true,
              sigImageOpts.orientation
            )}
        </>
      );
    };

    const hasSpacerAppliedInRows = rows.some((r, ri) =>
      r.spacerBefore !== undefined ? r.spacerBefore : !hasExplicitSpacer && ri === fallbackIdx
    );

    const hasAnyGraphic = Boolean(
      sigImageOpts &&
        ((sigImageOpts.visible && sigImageOpts.url) ||
          (sigImageOpts.role === 'kepsek' &&
            sigImageOpts.stempelVisible &&
            sigImageOpts.stempelUrl))
    );

    return (
      <div
        className="min-w-0 relative"
        style={{
          transform: colOffsetX ? `translateX(${colOffsetX}px)` : undefined,
        }}
      >
        {rows.map((r, ri) => {
          const applySpacer =
            r.spacerBefore !== undefined ? r.spacerBefore : !hasExplicitSpacer && ri === fallbackIdx;
          return (
            <React.Fragment key={r.id}>
              {applySpacer && (
                <div
                  className="relative overflow-visible"
                  style={{
                    height: `${spacerPx}px`,
                  }}
                >
                  {renderSpacerGraphics()}
                </div>
              )}
              <div
                style={{
                  marginTop: applySpacer ? '0px' : ri === 0 ? '0px' : '2px',
                  fontWeight: r.bold ? 700 : 400,
                  textDecoration: r.underline ? 'underline' : 'none',
                }}
              >
                {r.text || '\u00A0'}
              </div>
            </React.Fragment>
          );
        })}
        {!hasSpacerAppliedInRows && hasAnyGraphic && (
          <div
            className="relative overflow-visible"
            style={{
              height: `${spacerPx}px`,
            }}
          >
            {renderSpacerGraphics()}
          </div>
        )}
      </div>
    );
  };

  const renderSignatureBlock = (
    orientation: PaperOrientation = 'portrait',
    reportUser: WcUser | null | undefined = primaryReportUser
  ) => {
    const { sig, leftRows, rightRows } = resolveSignatureColumns(
      draft,
      orientation,
      reportUser
    );
    const showImagesMaster = draft.ttd_show_images !== false;
    const kepsekUrl = (draft.ttd_kepsek_url || '').trim();
    const guruUrl = (reportUser?.ttd_url || draft.ttd_guru_url || '').trim();
    const stempelUrl = (draft.stempel_kepsek_url || '').trim();
    const showKepsekImg = showImagesMaster && draft.ttd_show_kepsek !== false && Boolean(kepsekUrl);
    const showGuruImg = showImagesMaster && draft.ttd_show_guru !== false && Boolean(guruUrl);
    const showStempelImg =
      showImagesMaster && draft.ttd_show_stempel !== false && Boolean(stempelUrl);

    const leftRole: 'kepsek' | 'guru' = sig.ttd_layout === 'guru_kepsek' ? 'guru' : 'kepsek';
    const rightRole: 'kepsek' | 'guru' = sig.ttd_layout === 'guru_kepsek' ? 'kepsek' : 'guru';

    const leftImgOpts = {
      role: leftRole,
      orientation,
      align: sig.ttd_align,
      url: leftRole === 'kepsek' ? kepsekUrl : guruUrl,
      visible: leftRole === 'kepsek' ? showKepsekImg : showGuruImg,
      ...(leftRole === 'kepsek'
        ? { stempelUrl, stempelVisible: showStempelImg }
        : {}),
    };
    const rightImgOpts = {
      role: rightRole,
      orientation,
      align: sig.ttd_align,
      url: rightRole === 'kepsek' ? kepsekUrl : guruUrl,
      visible: rightRole === 'kepsek' ? showKepsekImg : showGuruImg,
      ...(rightRole === 'kepsek'
        ? { stempelUrl, stempelVisible: showStempelImg }
        : {}),
    };

    const availableGraphicItems: Array<{
      role: 'kepsek' | 'stempel' | 'guru';
      label: string;
    }> = [];
    if (showKepsekImg) availableGraphicItems.push({ role: 'kepsek', label: 'TTD Kepsek' });
    if (showStempelImg) availableGraphicItems.push({ role: 'stempel', label: 'Stempel' });
    if (showGuruImg) availableGraphicItems.push({ role: 'guru', label: 'TTD Guru' });

    const activeBarRole =
      selectedSigRole &&
      selectedSigRole.orientation === orientation &&
      availableGraphicItems.some((item) => item.role === selectedSigRole.role)
        ? selectedSigRole.role
        : null;
    const activeBarTransform = activeBarRole
      ? getSigImgTransform(activeBarRole, orientation)
      : null;

    const sigQuickBar = availableGraphicItems.length > 0 && (
      <div
        onClick={(e) => e.stopPropagation()}
        className="no-print mb-2 px-2.5 py-1.5 rounded-xl bg-slate-50/95 border border-slate-200 flex flex-wrap items-center justify-start gap-2 text-[10.5px] font-sans"
      >
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 font-bold text-slate-600">
            <Move className="w-3 h-3 text-blue-600" />
            <span>Atur Bebas:</span>
          </span>
          {availableGraphicItems.map((item) => {
            const isActive = activeBarRole === item.role;
            return (
              <button
                key={item.role}
                type="button"
                onClick={() => {
                  setSelectedSigRole(isActive ? null : { role: item.role, orientation });
                  setSigEditMode(orientation);
                }}
                className={`px-2 py-0.5 rounded-md font-bold cursor-pointer transition-colors ${
                  isActive
                    ? item.role === 'stempel'
                      ? 'bg-purple-600 text-white'
                      : 'bg-blue-600 text-white'
                    : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
                }`}
              >
                {item.label}
              </button>
            );
          })}

          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            title="Simpan ukuran & posisi TTD/Stempel saat ini untuk cetakan selanjutnya"
            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg font-bold cursor-pointer transition-colors disabled:opacity-60 ${
              hasUnsavedChanges
                ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs'
                : 'bg-white text-emerald-700 border border-emerald-200 hover:bg-emerald-50'
            }`}
          >
            {saving ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : hasUnsavedChanges ? (
              <Save className="w-3 h-3" />
            ) : (
              <Check className="w-3 h-3" />
            )}
            <span>
              {saving ? 'Menyimpan...' : hasUnsavedChanges ? 'Simpan Posisi & Ukuran' : 'Tersimpan'}
            </span>
          </button>

          {!activeBarRole && (
            <span className="text-[10px] text-slate-500">
              Seret gambar untuk geser bebas, tarik 4 sudut untuk perbesar/perkecil.
            </span>
          )}
        </div>

        {activeBarRole && activeBarTransform && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="px-1.5 py-0.5 rounded bg-slate-200/80 text-slate-800 font-mono-tabular font-semibold">
              X:{activeBarTransform.x} Y:{activeBarTransform.y}
            </span>
            <div className="inline-flex items-center gap-0.5 bg-white rounded-lg p-0.5 border border-slate-200">
              <button
                type="button"
                onClick={() =>
                  updateSigImgTransform(activeBarRole, orientation, {
                    x: activeBarTransform.x - 5,
                  })
                }
                title="Geser kiri 5px"
                className="p-0.5 rounded hover:bg-slate-100 cursor-pointer"
              >
                <ArrowLeft className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() =>
                  updateSigImgTransform(activeBarRole, orientation, {
                    y: activeBarTransform.y - 5,
                  })
                }
                title="Geser atas 5px"
                className="p-0.5 rounded hover:bg-slate-100 cursor-pointer"
              >
                <ArrowUp className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() =>
                  updateSigImgTransform(activeBarRole, orientation, {
                    y: activeBarTransform.y + 5,
                  })
                }
                title="Geser bawah 5px"
                className="p-0.5 rounded hover:bg-slate-100 cursor-pointer"
              >
                <ArrowDown className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() =>
                  updateSigImgTransform(activeBarRole, orientation, {
                    x: activeBarTransform.x + 5,
                  })
                }
                title="Geser kanan 5px"
                className="p-0.5 rounded hover:bg-slate-100 cursor-pointer"
              >
                <ArrowRight className="w-3 h-3" />
              </button>
            </div>

            <div className="inline-flex items-center gap-0.5 bg-white rounded-lg px-1 py-0.5 border border-slate-200">
              <button
                type="button"
                onClick={() =>
                  updateSigImgTransform(activeBarRole, orientation, {
                    scale: Math.max(0.2, activeBarTransform.scale - 0.1),
                  })
                }
                title="Perkecil 10%"
                className="px-1.5 rounded hover:bg-slate-100 font-bold cursor-pointer"
              >
                −
              </button>
              <input
                type="number"
                min={20}
                max={450}
                value={Math.round(activeBarTransform.scale * 100)}
                onChange={(e) => {
                  const pct = Number(e.target.value);
                  if (Number.isFinite(pct) && pct > 0) {
                    updateSigImgTransform(activeBarRole, orientation, {
                      scale: pct / 100,
                    });
                  }
                }}
                className="w-10 bg-transparent text-center font-mono-tabular text-[10px] font-bold focus:outline-none"
              />
              <span className="text-[10px] text-slate-500">%</span>
              <button
                type="button"
                onClick={() =>
                  updateSigImgTransform(activeBarRole, orientation, {
                    scale: Math.min(4.5, activeBarTransform.scale + 0.1),
                  })
                }
                title="Perbesar 10%"
                className="px-1.5 rounded hover:bg-slate-100 font-bold cursor-pointer"
              >
                +
              </button>
            </div>

            <button
              type="button"
              onClick={() => resetSigImgTransform(activeBarRole, orientation)}
              className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200 font-semibold cursor-pointer hover:bg-amber-100"
            >
              Reset
            </button>
          </div>
        )}
      </div>
    );

    if (sig.ttd_layout === 'stacked') {
      return (
        <div
          className="mt-8 text-[10.5pt] space-y-6"
          style={{
            transform: `translateX(${sig.ttd_offset_x}px)`,
            textAlign: sig.ttd_align,
          }}
        >
          {sigQuickBar}
          {renderColumnRows(leftRows, sig.ttd_spacer, sig.ttd_left_offset_x ?? 0, leftImgOpts)}
          {renderColumnRows(rightRows, sig.ttd_spacer, sig.ttd_right_offset_x ?? 0, rightImgOpts)}
        </div>
      );
    }

    return (
      <div
        className="mt-8 text-[10.5pt]"
        style={{
          transform: `translateX(${sig.ttd_offset_x}px)`,
          textAlign: sig.ttd_align,
        }}
      >
        {sigQuickBar}
        <div className="grid grid-cols-2 gap-8 items-start">
          {renderColumnRows(leftRows, sig.ttd_spacer, sig.ttd_left_offset_x ?? 0, leftImgOpts)}
          {renderColumnRows(rightRows, sig.ttd_spacer, sig.ttd_right_offset_x ?? 0, rightImgOpts)}
        </div>
      </div>
    );
  };

  const renderSampulPage = (
    scopedStudent?: WcStudent | null,
    keySuffix = '',
    bundleCtx?: LocalGuruRenderCtx
  ) => {
    const activeReportUser = bundleCtx ? bundleCtx.reportUser : primaryReportUser;
    const activeSheetStudents = bundleCtx ? bundleCtx.students : classStudentsForSheets;
    const { cover, yearText, badgeText, footerLines } = resolveCoverDetails(
      draft,
      activeReportUser
    );
    const isLandscape = getOrientation('sampul') === 'landscape';
    const coverFontStack = resolveCoverFontStack(cover.font_family);

    const makeCoverElProps = (
      key: CoverElementKey,
      origin = 'center center',
      extraStyle?: React.CSSProperties
    ) => {
      const t = getCoverElTransform(key);
      const isSelected = coverDragMode && selectedCoverEl === key;
      const isDragging = coverDragMode && activeDragKey === key;
      const transformStr = `translate(${t.x}px, ${t.y}px) scale(${t.scale ?? 1}) rotate(${t.rotate ?? 0}deg)`;
      const style: React.CSSProperties = {
        ...extraStyle,
        transform: transformStr,
        transformOrigin: origin,
        touchAction: coverDragMode ? 'none' : undefined,
      };
      const isAbsoluteEl = key === 'ornament_left' || key === 'ornament_right';
      const interactiveClass = coverDragMode
        ? `cover-el-draggable ${isAbsoluteEl ? 'absolute' : 'relative'} select-none cursor-move rounded-lg transition-[box-shadow] ${
            isDragging
              ? 'ring-2 ring-purple-600 ring-offset-2 ring-offset-white/80 shadow-lg z-40'
              : isSelected
                ? 'ring-2 ring-purple-600 ring-offset-2 ring-offset-white/70 z-30'
                : 'z-10 hover:ring-2 hover:ring-purple-400/80 hover:ring-dashed'
          }`
        : isAbsoluteEl
          ? 'z-10 pointer-events-none select-none'
          : '';
      return {
        style,
        className: interactiveClass,
        onClick: (e: React.MouseEvent) => {
          if (!coverDragMode) return;
          e.stopPropagation();
          setSelectedCoverEl(key);
        },
        onPointerDown: (e: React.PointerEvent) => {
          if (!coverDragMode || e.button !== 0) return;
          e.preventDefault();
          e.stopPropagation();
          setSelectedCoverEl(key);
          coverDragRef.current = {
            key,
            startClientX: e.clientX,
            startClientY: e.clientY,
            origX: t.x,
            origY: t.y,
          };
          setActiveDragKey(key);
        },
        title: coverDragMode
          ? `Seret untuk memindahkan ${
              COVER_ELEMENT_META.find((m) => m.key === key)?.label ?? key
            }`
          : undefined,
      };
    };

    const renderResizeHandles = (key: CoverElementKey) => {
      if (!coverDragMode || selectedCoverEl !== key) return null;
      const t = getCoverElTransform(key);
      const curScale = Math.max(0.15, t.scale ?? 1);
      const invScale = 1 / curScale;
      const startResize = (
        handle: 'nw' | 'ne' | 'sw' | 'se' | 'e' | 'w',
        e: React.PointerEvent
      ) => {
        e.preventDefault();
        e.stopPropagation();
        const rect = e.currentTarget.parentElement?.getBoundingClientRect();
        const z = Math.max(0.25, previewZoom);
        const unscaledW = rect ? rect.width / (z * curScale) : 160;
        const unscaledH = rect ? rect.height / (z * curScale) : 80;
        const origWidthVal =
          key === 'divider'
            ? cover.divider_width
            : key === 'badge'
              ? cover.badge_width ?? 76
              : cover.footer_width ?? 86;
        coverResizeRef.current = {
          key,
          handle,
          startClientX: e.clientX,
          startClientY: e.clientY,
          origScale: curScale,
          origWidthVal,
          unscaledW,
          unscaledH,
        };
        setActiveResizeKey(key);
      };

      const cornerStyle = (extra: React.CSSProperties): React.CSSProperties => ({
        ...extra,
        transform: `scale(${invScale})`,
      });

      const corners: {
        id: 'nw' | 'ne' | 'sw' | 'se';
        pos: string;
        cursor: string;
      }[] = [
        { id: 'nw', pos: '-top-1.5 -left-1.5', cursor: 'cursor-nwse-resize' },
        { id: 'ne', pos: '-top-1.5 -right-1.5', cursor: 'cursor-nesw-resize' },
        { id: 'sw', pos: '-bottom-1.5 -left-1.5', cursor: 'cursor-nesw-resize' },
        { id: 'se', pos: '-bottom-1.5 -right-1.5', cursor: 'cursor-nwse-resize' },
      ];

      const supportsWidthHandle =
        key === 'divider' || key === 'badge' || key === 'footer';

      return (
        <>
          <span
            className="no-print pointer-events-none absolute -top-6 left-1/2 -translate-x-1/2 px-1.5 py-0.5 rounded bg-purple-700 text-white text-[9.5px] font-bold font-mono-tabular whitespace-nowrap shadow-xs z-50"
            style={{ transform: `translateX(-50%) scale(${invScale})` }}
          >
            {Math.round(curScale * 100)}%
          </span>
          {corners.map((c) => (
            <span
              key={c.id}
              onPointerDown={(e) => startResize(c.id, e)}
              onClick={(e) => e.stopPropagation()}
              title="Tarik sudut untuk perbesar / perkecil"
              style={cornerStyle({})}
              className={`no-print absolute ${c.pos} w-3 h-3 rounded-[3px] bg-white border-2 border-purple-600 shadow-sm hover:bg-purple-100 z-50 ${c.cursor}`}
            />
          ))}
          {supportsWidthHandle && (
            <>
              <span
                onPointerDown={(e) => startResize('w', e)}
                onClick={(e) => e.stopPropagation()}
                title="Tarik samping kiri untuk ubah lebar"
                style={{ transform: `translateY(-50%) scale(${invScale})` }}
                className="no-print absolute top-1/2 -left-1.5 w-2 h-5 rounded-full bg-white border-2 border-purple-600 shadow-sm hover:bg-purple-100 cursor-ew-resize z-50"
              />
              <span
                onPointerDown={(e) => startResize('e', e)}
                onClick={(e) => e.stopPropagation()}
                title="Tarik samping kanan untuk ubah lebar"
                style={{ transform: `translateY(-50%) scale(${invScale})` }}
                className="no-print absolute top-1/2 -right-1.5 w-2 h-5 rounded-full bg-white border-2 border-purple-600 shadow-sm hover:bg-purple-100 cursor-ew-resize z-50"
              />
            </>
          )}
        </>
      );
    };

    const renderCoverQuickBar = () => {
      const selMeta = selectedCoverEl
        ? COVER_ELEMENT_META.find((m) => m.key === selectedCoverEl)
        : null;
      const selTransform = selectedCoverEl ? getCoverElTransform(selectedCoverEl) : null;
      return (
        <div
          className="no-print w-full max-w-[810px] mb-2 px-2.5 py-2 rounded-xl bg-white/95 dark:bg-slate-900/95 border border-purple-200 dark:border-purple-800/80 shadow-xs flex flex-wrap items-center justify-start gap-2 text-[11px]"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                const next = !coverDragMode;
                setCoverDragMode(next);
                if (!next) setSelectedCoverEl(null);
              }}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-bold transition-colors cursor-pointer ${
                coverDragMode
                  ? 'bg-purple-600 text-white shadow-xs'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700'
              }`}
            >
              <Move className="w-3.5 h-3.5" />
              <span>Mode Geser Bebas: {coverDragMode ? 'AKTIF' : 'NONAKTIF'}</span>
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-bold cursor-pointer transition-colors disabled:opacity-60 ${
                hasUnsavedChanges
                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs'
                  : 'bg-white dark:bg-slate-800 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-700 hover:bg-emerald-50'
              }`}
            >
              {saving ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : hasUnsavedChanges ? (
                <Save className="w-3 h-3" />
              ) : (
                <Check className="w-3 h-3" />
              )}
              <span>{saving ? 'Menyimpan...' : hasUnsavedChanges ? 'Simpan Sampul' : 'Tersimpan'}</span>
            </button>
            {coverDragMode && !selMeta && (
              <span className="text-[10.5px] text-slate-500 dark:text-slate-400">
                Seret elemen untuk memindahkan, lalu tarik kotak sudutnya untuk memperbesar / memperkecil secara bebas.
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {coverDragMode && selMeta && selTransform && selectedCoverEl && (
              <>
                <span className="px-2 py-0.5 rounded-md bg-purple-100 dark:bg-purple-950/60 text-purple-800 dark:text-purple-200 font-bold">
                  {selMeta.label} ({selTransform.x}, {selTransform.y})
                </span>
                <div className="inline-flex items-center gap-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg p-0.5 border border-slate-200 dark:border-slate-700">
                  <button
                    type="button"
                    onClick={() =>
                      updateCoverElTransform(selectedCoverEl, { x: selTransform.x - 5 })
                    }
                    title="Geser kiri 5px"
                    className="p-1 rounded hover:bg-white dark:hover:bg-slate-700 cursor-pointer"
                  >
                    <ArrowLeft className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateCoverElTransform(selectedCoverEl, { y: selTransform.y - 5 })
                    }
                    title="Geser atas 5px"
                    className="p-1 rounded hover:bg-white dark:hover:bg-slate-700 cursor-pointer"
                  >
                    <ArrowUp className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateCoverElTransform(selectedCoverEl, { y: selTransform.y + 5 })
                    }
                    title="Geser bawah 5px"
                    className="p-1 rounded hover:bg-white dark:hover:bg-slate-700 cursor-pointer"
                  >
                    <ArrowDown className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateCoverElTransform(selectedCoverEl, { x: selTransform.x + 5 })
                    }
                    title="Geser kanan 5px"
                    className="p-1 rounded hover:bg-white dark:hover:bg-slate-700 cursor-pointer"
                  >
                    <ArrowRight className="w-3 h-3" />
                  </button>
                </div>

                {selectedCoverEl !== 'ornament_left' &&
                  selectedCoverEl !== 'ornament_right' && (
                    <button
                      type="button"
                      onClick={() => updateCoverElTransform(selectedCoverEl, { x: 0 })}
                      title="Pusatkan horizontal (X = 0)"
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 font-semibold cursor-pointer"
                    >
                      <Crosshair className="w-3 h-3 text-purple-600" />
                      <span>Tengah</span>
                    </button>
                  )}

                <div className="inline-flex items-center gap-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg px-1 py-0.5 border border-slate-200 dark:border-slate-700">
                  <button
                    type="button"
                    onClick={() =>
                      updateCoverElTransform(selectedCoverEl, {
                        scale: Math.max(0.15, (selTransform.scale ?? 1) - 0.05),
                      })
                    }
                    title="Perkecil elemen"
                    className="px-1.5 py-0.5 rounded hover:bg-white dark:hover:bg-slate-700 font-bold cursor-pointer"
                  >
                    −
                  </button>
                  <input
                    type="number"
                    min={15}
                    max={400}
                    value={Math.round((selTransform.scale ?? 1) * 100)}
                    onChange={(e) => {
                      const pct = Number(e.target.value);
                      if (Number.isFinite(pct) && pct > 0) {
                        updateCoverElTransform(selectedCoverEl, { scale: pct / 100 });
                      }
                    }}
                    title="Persentase ukuran elemen (%)"
                    className="w-11 bg-transparent text-center font-mono-tabular text-[10.5px] focus:outline-none"
                  />
                  <span className="text-[10px] text-slate-500 pr-0.5">%</span>
                  <button
                    type="button"
                    onClick={() =>
                      updateCoverElTransform(selectedCoverEl, {
                        scale: Math.min(4.0, (selTransform.scale ?? 1) + 0.05),
                      })
                    }
                    title="Perbesar elemen"
                    className="px-1.5 py-0.5 rounded hover:bg-white dark:hover:bg-slate-700 font-bold cursor-pointer"
                  >
                    +
                  </button>
                </div>

                {selMeta.hasRotate && (
                  <div className="inline-flex items-center gap-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg px-1 py-0.5 border border-slate-200 dark:border-slate-700">
                    <RotateCw className="w-3 h-3 text-slate-500 ml-0.5" />
                    <button
                      type="button"
                      onClick={() =>
                        updateCoverElTransform(selectedCoverEl, {
                          rotate: (selTransform.rotate ?? 0) - 10,
                        })
                      }
                      className="px-1 py-0.5 rounded hover:bg-white dark:hover:bg-slate-700 font-bold cursor-pointer"
                    >
                      -10°
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateCoverElTransform(selectedCoverEl, {
                          rotate: (selTransform.rotate ?? 0) + 10,
                        })
                      }
                      className="px-1 py-0.5 rounded hover:bg-white dark:hover:bg-slate-700 font-bold cursor-pointer"
                    >
                      +10°
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => resetCoverElTransform(selectedCoverEl)}
                  className="px-2 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800 font-semibold cursor-pointer"
                >
                  Reset Elemen
                </button>
              </>
            )}

            {hasCustomCoverPositions && (
              <button
                type="button"
                onClick={resetAllCoverPositions}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 font-semibold cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset Semua Posisi</span>
              </button>
            )}
          </div>
        </div>
      );
    };

    const renderCoverLogos = () => {
      if (!cover.show_logos) return null;
      const showLeft =
        cover.logo_layout !== 'right_only' && Boolean(draft.logo_kiri?.trim());
      const showRight =
        cover.logo_layout !== 'left_only' && Boolean(draft.logo_kanan?.trim());
      if (!showLeft && !showRight) return null;
      const logoSize = Math.min(isLandscape ? 88 : 180, Math.max(36, cover.logo_size));
      return (
        <div
          className="flex items-center justify-center"
          style={{ gap: `${cover.logo_gap}px` }}
        >
          {showLeft && (
            <div
              className="flex items-center justify-center shrink-0"
              style={{ width: `${logoSize}px`, height: `${logoSize}px` }}
            >
              <SmartPhoto
                src={draft.logo_kiri}
                alt="Logo Kiri"
                className="w-full h-full object-contain pointer-events-none"
              />
            </div>
          )}
          {showRight && (
            <div
              className="flex items-center justify-center shrink-0"
              style={{ width: `${logoSize}px`, height: `${logoSize}px` }}
            >
              <SmartPhoto
                src={draft.logo_kanan}
                alt="Logo Kanan"
                className="w-full h-full object-contain pointer-events-none"
              />
            </div>
          )}
        </div>
      );
    };

    if (cover.style === 'classic_formal') {
      const logosDrag = makeCoverElProps('logos');
      const titleDrag = makeCoverElProps('title');
      const subDrag = makeCoverElProps('subtitle');
      const metaDrag = makeCoverElProps('student_meta');
      const footerDrag = makeCoverElProps('footer');
      return (
        <div key={`sampul${keySuffix}`} className="flex flex-col items-center">
          {renderSheetControlStrip(
            'sampul',
            scopedStudent ? `Halaman Sampul — ${scopedStudent.nama_lengkap}` : 'Halaman Sampul'
          )}
          {renderCoverQuickBar()}
          <div
            className={getPageClass('sampul', 'f4-cover-page relative overflow-hidden flex flex-col justify-between')}
            style={{ ...getPageStyle(), fontFamily: coverFontStack }}
            onClick={() => {
              if (Date.now() - justFinishedCoverActionRef.current < 300) return;
              if (coverDragMode) setSelectedCoverEl(null);
            }}
          >
            {activeDragKey && coverSnappedX && (
              <div
                className="no-print pointer-events-none absolute inset-y-0 left-1/2 -translate-x-1/2 border-l-2 border-dashed border-purple-500/80 z-40"
                aria-hidden="true"
              />
            )}
            <div style={{ paddingTop: `${isLandscape ? 12 : cover.top_padding_mm}mm` }}>
              <div className="text-center space-y-3 flex flex-col items-center">
                {cover.subtitle_line1 && (
                  <p
                    className={`font-bold tracking-widest uppercase text-slate-700 px-2 py-0.5 ${subDrag.className}`}
                    style={{
                      ...subDrag.style,
                      fontSize: `${Math.max(10, Math.round(cover.subtitle_size * 0.72))}pt`,
                    }}
                    onClick={subDrag.onClick}
                    onPointerDown={subDrag.onPointerDown}
                    title={subDrag.title}
                  >
                    {cover.subtitle_line1}
                    {renderResizeHandles('subtitle')}
                  </p>
                )}
                <h1
                  className={`font-bold tracking-tight leading-tight px-3 py-1 ${titleDrag.className}`}
                  style={{
                    ...titleDrag.style,
                    color: cover.title_color,
                    fontSize: `${Math.round((cover.title_top_size + cover.title_main_size) * 0.34)}pt`,
                  }}
                  onClick={titleDrag.onClick}
                  onPointerDown={titleDrag.onPointerDown}
                  title={titleDrag.title}
                >
                  {[cover.title_top, cover.title_main].filter(Boolean).join(' ')}
                  {renderResizeHandles('title')}
                </h1>
                {yearText && (
                  <p
                    className="font-semibold text-slate-700"
                    style={{ fontSize: `${Math.max(10, Math.round(cover.year_size * 0.75))}pt` }}
                  >
                    {yearText}
                  </p>
                )}
              </div>

              <div
                className={`my-10 inline-flex justify-center w-full ${logosDrag.className}`}
                style={logosDrag.style}
                onClick={logosDrag.onClick}
                onPointerDown={logosDrag.onPointerDown}
                title={logosDrag.title}
              >
                {renderCoverLogos()}
                {renderResizeHandles('logos')}
              </div>

              <div
                className={`max-w-md mx-auto border border-slate-800 p-5 text-[11pt] space-y-2 ${metaDrag.className}`}
                style={metaDrag.style}
                onClick={metaDrag.onClick}
                onPointerDown={metaDrag.onPointerDown}
                title={metaDrag.title}
              >
                {renderResizeHandles('student_meta')}
                <div className="flex">
                  <span className="w-40 font-semibold">Satuan Pendidikan</span>
                  <span>: {draft.nama_sekolah}</span>
                </div>
                {badgeText && (
                  <div className="flex">
                    <span className="w-40 font-semibold">Nama Guru Wali</span>
                    <span>: {badgeText}</span>
                  </div>
                )}
                <div className="flex">
                  <span className="w-40 font-semibold">NIP / NUPTK</span>
                  <span>: {activeReportUser?.nip || draft.nip_guru_wali || '-'}</span>
                </div>
                <div className="flex">
                  <span className="w-40 font-semibold">
                    {scopedStudent ? 'Murid Dampingan' : 'Jumlah Dampingan'}
                  </span>
                  <span>
                    :{' '}
                    {scopedStudent
                      ? `${scopedStudent.nama_lengkap} (${scopedStudent.kelas})`
                      : `${activeSheetStudents.length} Murid Aktif`}
                  </span>
                </div>
                <div className="flex">
                  <span className="w-40 font-semibold">Tahun Ajaran</span>
                  <span>: {draft.tahun_ajaran}</span>
                </div>
              </div>
            </div>

            <div
              className={`text-center pt-6 border-t border-slate-300 space-y-0.5 ${footerDrag.className}`}
              style={footerDrag.style}
              onClick={footerDrag.onClick}
              onPointerDown={footerDrag.onPointerDown}
              title={footerDrag.title}
            >
              {renderResizeHandles('footer')}
              {footerLines.map((line, i) => (
                <p
                  key={i}
                  className={i < 3 ? 'font-bold' : ''}
                  style={{ fontSize: `${Math.max(8, cover.footer_size - (i >= 3 ? 1 : 0))}pt` }}
                >
                  {line}
                </p>
              ))}
            </div>
          </div>
        </div>
      );
    }

    const scale = isLandscape ? 0.76 : 1;
    const topPad = isLandscape ? Math.min(12, cover.top_padding_mm) : cover.top_padding_mm;
    const ornLeftDrag = makeCoverElProps('ornament_left', 'bottom left', {
      width: isLandscape ? '48mm' : '64mm',
      height: isLandscape ? '48mm' : '64mm',
    });
    const ornRightDrag = makeCoverElProps('ornament_right', 'bottom right', {
      width: isLandscape ? '64mm' : '86mm',
      height: isLandscape ? '28mm' : '38mm',
    });
    const logosDrag = makeCoverElProps('logos');
    const titleDrag = makeCoverElProps('title');
    const dividerDrag = makeCoverElProps('divider');
    const subtitleDrag = makeCoverElProps('subtitle');
    const badgeDrag = makeCoverElProps('badge', 'center center', {
      minWidth: `${Math.min(
        96,
        Math.max(25, Math.round((cover.badge_width ?? 76) * (isLandscape ? 0.85 : 1)))
      )}%`,
      maxWidth: '96%',
      backgroundColor: cover.badge_bg_color,
      color: cover.badge_text_color,
    });
    const studentMetaDrag = makeCoverElProps('student_meta');
    const footerDrag = makeCoverElProps('footer', 'center center', {
      maxWidth: `${Math.min(
        96,
        Math.max(30, Math.round((cover.footer_width ?? 86) * (isLandscape ? 0.92 : 1)))
      )}%`,
      paddingBottom: isLandscape ? '3mm' : '5mm',
    });

    return (
      <div key={`sampul${keySuffix}`} className="flex flex-col items-center">
        {renderSheetControlStrip(
          'sampul',
          scopedStudent ? `Halaman Sampul — ${scopedStudent.nama_lengkap}` : 'Halaman Sampul'
        )}
        {renderCoverQuickBar()}
        <div
          className={getPageClass(
            'sampul',
            'f4-cover-page relative overflow-hidden flex flex-col justify-between'
          )}
          style={{
            ...getPageStyle(),
            fontFamily: coverFontStack,
          }}
          onClick={() => {
            if (Date.now() - justFinishedCoverActionRef.current < 300) return;
            if (coverDragMode) setSelectedCoverEl(null);
          }}
        >
          {/* Vertical center alignment snap guide */}
          {activeDragKey && coverSnappedX && (
            <div
              className="no-print pointer-events-none absolute inset-y-0 left-1/2 -translate-x-1/2 border-l-2 border-dashed border-purple-500/80 z-40"
              aria-hidden="true"
            />
          )}

          {/* Decorative Corner Graphics (Modern Ornamental Style) */}
          {cover.show_decorations && (
            <>
              {/* Bottom-Left Purple + Gold Curved Ornament */}
              <div
                className={`absolute bottom-0 left-0 ${ornLeftDrag.className}`}
                style={ornLeftDrag.style}
                onClick={ornLeftDrag.onClick}
                onPointerDown={ornLeftDrag.onPointerDown}
                title={ornLeftDrag.title}
              >
                <svg
                  viewBox="0 0 260 260"
                  className="w-full h-full pointer-events-none select-none"
                  aria-hidden="true"
                >
                  {/* Outer purple curved dome */}
                  <path
                    d="M 0 38 C 122 40 198 130 198 260 L 0 260 Z"
                    fill={cover.accent_color}
                  />
                  {/* Golden curved band */}
                  <path
                    d="M 0 70 C 102 72 174 146 174 260"
                    fill="none"
                    stroke={cover.secondary_color}
                    strokeWidth="10"
                  />
                  {/* Outer dashed golden ring */}
                  <path
                    d="M 0 42 C 138 46 218 134 218 260"
                    fill="none"
                    stroke={cover.secondary_color}
                    strokeWidth="3.2"
                    strokeDasharray="10 10"
                    strokeLinecap="round"
                  />
                  {/* Small accent circle dot */}
                  <circle cx="198" cy="182" r="14" fill={cover.accent_color} />
                </svg>
                {renderResizeHandles('ornament_left')}
              </div>

              {/* Bottom-Right Diagonal Geometric Ribbon Stripes */}
              <div
                className={`absolute bottom-0 right-0 ${ornRightDrag.className}`}
                style={ornRightDrag.style}
                onClick={ornRightDrag.onClick}
                onPointerDown={ornRightDrag.onPointerDown}
                title={ornRightDrag.title}
              >
                <svg
                  viewBox="0 0 340 150"
                  className="w-full h-full pointer-events-none select-none"
                  aria-hidden="true"
                >
                  <polyline
                    points="45,150 150,56 226,56 290,0"
                    fill="none"
                    stroke={cover.accent_color}
                    strokeWidth="4"
                    strokeLinejoin="miter"
                  />
                  <polyline
                    points="120,150 185,92 252,92 340,14"
                    fill="none"
                    stroke={cover.accent_color}
                    strokeWidth="2.8"
                    strokeLinejoin="miter"
                  />
                  <polygon
                    points="296,0 318,0 266,46 244,46"
                    fill={cover.accent_color}
                  />
                  <polygon
                    points="272,150 340,88 340,104 289,150"
                    fill={cover.accent_color}
                    opacity="0.88"
                  />
                </svg>
                {renderResizeHandles('ornament_right')}
              </div>
            </>
          )}

          {/* Top & Center Content */}
          <div
            className="relative flex flex-col items-center text-center"
            style={{ paddingTop: `${topPad}mm` }}
          >
            {/* Top Centered Dual Logos */}
            {cover.show_logos && (
              <div
                className={`${isLandscape ? 'mb-3' : 'mb-7'} px-2 py-1 ${logosDrag.className}`}
                style={logosDrag.style}
                onClick={logosDrag.onClick}
                onPointerDown={logosDrag.onPointerDown}
                title={logosDrag.title}
              >
                {renderCoverLogos()}
                {renderResizeHandles('logos')}
              </div>
            )}

            {/* Bold 2-Line Display Title */}
            <div
              className={`space-y-0.5 px-3 py-1 ${titleDrag.className}`}
              style={titleDrag.style}
              onClick={titleDrag.onClick}
              onPointerDown={titleDrag.onPointerDown}
              title={titleDrag.title}
            >
              {cover.title_top && (
                <h2
                  className="font-bold uppercase tracking-wide leading-[1.06]"
                  style={{
                    color: cover.title_color,
                    fontSize: `${Math.round(cover.title_top_size * scale)}pt`,
                  }}
                >
                  {cover.title_top}
                </h2>
              )}
              {cover.title_main && (
                <h1
                  className="font-bold uppercase tracking-wide leading-[1.05]"
                  style={{
                    color: cover.title_color,
                    fontSize: `${Math.round(cover.title_main_size * scale)}pt`,
                  }}
                >
                  {cover.title_main}
                </h1>
              )}
              {renderResizeHandles('title')}
            </div>

            {/* Horizontal Rounded Accent Divider */}
            {cover.show_divider && (
              <div
                className={`py-2 px-3 ${dividerDrag.className}`}
                style={{
                  ...dividerDrag.style,
                  marginTop: isLandscape ? '4px' : '8px',
                  marginBottom: isLandscape ? '6px' : '14px',
                }}
                onClick={dividerDrag.onClick}
                onPointerDown={dividerDrag.onPointerDown}
                title={dividerDrag.title}
              >
                <div
                  className="rounded-full"
                  style={{
                    width: `${Math.round(cover.divider_width * scale)}px`,
                    height: `${Math.min(14, Math.max(2, cover.divider_height ?? 5))}px`,
                    backgroundColor: cover.accent_color,
                  }}
                />
                {renderResizeHandles('divider')}
              </div>
            )}

            {/* Subtitle + Year */}
            <div
              className={`${isLandscape ? 'space-y-0.5' : 'space-y-1'} px-3 py-1 ${subtitleDrag.className}`}
              style={subtitleDrag.style}
              onClick={subtitleDrag.onClick}
              onPointerDown={subtitleDrag.onPointerDown}
              title={subtitleDrag.title}
            >
              {cover.subtitle_line1 && (
                <p
                  className="font-semibold tracking-wide"
                  style={{
                    color: cover.title_color,
                    fontSize: `${Math.round(cover.subtitle_size * scale)}pt`,
                    marginTop: cover.show_divider ? '0px' : '16px',
                  }}
                >
                  {cover.subtitle_line1}
                </p>
              )}
              {yearText && (
                <p
                  className="font-semibold"
                  style={{
                    color: cover.title_color,
                    fontSize: `${Math.round(cover.year_size * scale)}pt`,
                  }}
                >
                  {yearText}
                </p>
              )}
              {renderResizeHandles('subtitle')}
            </div>

            {/* Middle Rounded Pill Badge (Author / Guru Wali Name) */}
            {badgeText && (
              <div
                className={`inline-flex flex-col items-center justify-center rounded-full px-10 ${
                  isLandscape ? 'my-5 py-2' : 'my-14 py-3'
                } ${badgeDrag.className}`}
                style={badgeDrag.style}
                onClick={badgeDrag.onClick}
                onPointerDown={badgeDrag.onPointerDown}
                title={badgeDrag.title}
              >
                <span
                  className="font-bold leading-snug text-center"
                  style={{ fontSize: `${Math.round(cover.badge_size * scale)}pt` }}
                >
                  {badgeText}
                </span>
                {cover.badge_subtext?.trim() && (
                  <span
                    className="font-semibold opacity-85 text-center"
                    style={{ fontSize: `${Math.max(8.5, Math.round(cover.badge_size * 0.58 * scale))}pt` }}
                  >
                    {cover.badge_subtext}
                  </span>
                )}
                {renderResizeHandles('badge')}
              </div>
            )}

            {/* Optional Student / Group Metadata Strip */}
            {cover.show_student_meta && (
              <div
                className={`mt-1 px-5 py-2 rounded-xl border border-slate-200 bg-slate-50/85 text-[10pt] text-slate-700 font-medium ${studentMetaDrag.className}`}
                style={studentMetaDrag.style}
                onClick={studentMetaDrag.onClick}
                onPointerDown={studentMetaDrag.onPointerDown}
                title={studentMetaDrag.title}
              >
                {scopedStudent
                  ? `Murid Dampingan: ${scopedStudent.nama_lengkap} (${scopedStudent.kelas})`
                  : `Jumlah Murid Dampingan: ${activeSheetStudents.length} Murid Aktif`}
                {renderResizeHandles('student_meta')}
              </div>
            )}
          </div>

          {/* Bottom Institution & Contact Block */}
          <div
            className={`relative text-center mx-auto px-3 py-1 ${footerDrag.className || 'z-10'}`}
            style={footerDrag.style}
            onClick={footerDrag.onClick}
            onPointerDown={footerDrag.onPointerDown}
            title={footerDrag.title}
          >
            {renderResizeHandles('footer')}
            {footerLines.map((line, idx) => {
              const isHeaderLine = idx < 3;
              const isSchoolLine = idx === 2;
              const fontSizePt = isSchoolLine
                ? Math.round((cover.footer_size + 1.5) * scale)
                : isHeaderLine
                  ? Math.round(cover.footer_size * scale)
                  : Math.max(7.5, Math.round((cover.footer_size - 2.3) * scale));
              return (
                <p
                  key={idx}
                  className={isHeaderLine ? 'font-bold leading-snug tracking-tight' : 'font-normal leading-snug'}
                  style={{
                    color: cover.title_color,
                    fontSize: `${fontSizePt}pt`,
                    marginTop: idx === 3 ? '3px' : '0px',
                  }}
                >
                  {line}
                </p>
              );
            })}
          </div>
        </div>
      </div>
    );
  };

  const renderSopRuns = (runs: SopTextRun[]) =>
    runs.map((r, i) =>
      r.bold ? (
        <strong key={i} className="font-bold">
          {r.text}
        </strong>
      ) : (
        <span key={i}>{r.text}</span>
      )
    );

  const renderSopPage = (
    scopedStudent?: WcStudent | null,
    keySuffix = '',
    bundleCtx?: LocalGuruRenderCtx
  ) => {
    const activeReportUser = bundleCtx ? bundleCtx.reportUser : primaryReportUser;
    const sop = buildSopGuruWaliData(draft.nama_sekolah, draft.tahun_ajaran);
    const isLandscapeSop = getOrientation('sop') === 'landscape';

    return (
      <div key={`sop${keySuffix}`} className="flex flex-col items-center gap-6">
        {renderSheetControlStrip(
          'sop',
          scopedStudent ? `Naskah SOP — ${scopedStudent.nama_lengkap}` : 'Naskah SOP Guru Wali'
        )}

        {/* Halaman 1 SOP Guru Wali */}
        <div
          className={getPageClass(
            'sop',
            isLandscapeSop ? 'text-[8.8pt] leading-[1.32]' : 'text-[9.2pt] leading-[1.36]'
          )}
          style={getPageStyle()}
        >
          {renderKopSurat()}

          <div className="text-center mb-3">
            <h2 className="text-[11.5pt] font-bold uppercase leading-snug">
              {sop.titleLines[0]}
            </h2>
            <p className="text-[11.5pt] font-bold uppercase leading-snug">{sop.titleLines[1]}</p>
          </div>

          <table className="mb-2.5 text-[9.2pt] leading-snug border-collapse">
            <tbody>
              {sop.metaRows.map(([label, val]) => (
                <tr key={label}>
                  <td className="font-bold pr-4 py-[1px] w-[42mm] align-top">{label}</td>
                  <td className="pr-1.5 py-[1px] align-top">:</td>
                  <td className="py-[1px] align-top">{val}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="space-y-2">
            {/* I. Dasar Hukum */}
            <div>
              <h3 className="font-bold text-[9.5pt]">I. Dasar Hukum</h3>
              <div className="pl-5">
                <p>{sop.dasarHukumIntro}</p>
                <ol className="list-decimal pl-5 mt-0.5 space-y-0.5">
                  {sop.dasarHukumItems.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ol>
              </div>
            </div>

            {/* II. Pengertian */}
            <div>
              <h3 className="font-bold text-[9.5pt]">II. Pengertian</h3>
              <p className="pl-5">{sop.pengertianText}</p>
            </div>

            {/* III. Tujuan */}
            <div>
              <h3 className="font-bold text-[9.5pt]">III. Tujuan</h3>
              <div className="pl-5">
                <p>{sop.tujuanIntro}</p>
                <ul className="list-disc pl-5 mt-0.5 space-y-0.5">
                  {sop.tujuanItems.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
            </div>

            {/* IV. Ruang Lingkup Tugas */}
            <div>
              <h3 className="font-bold text-[9.5pt]">IV. Ruang Lingkup Tugas</h3>
              <div className="pl-5">
                <p className="mb-1">{sop.ruangLingkupIntro}</p>
                <ResizablePrintTable
                  tableId="sop_ruang_lingkup"
                  config={draft}
                  zoom={previewZoom}
                  expectedCols={2}
                  isSelected={selectedTableId === 'sop_ruang_lingkup'}
                  showAllGuides={showTableGuides}
                  onSelect={handleSelectTable}
                  onChangeStyle={updateTableStyle}
                  onResetStyle={resetTableStyle}
                  onOpenManualSidebar={openManualTableSidebar}
                  wrapperClassName="mb-1.5"
                  tableClassName="border border-slate-900 leading-snug"
                >
                  <thead>
                    <tr className="bg-slate-200">
                      <th className="border border-slate-900 text-left font-bold">
                        Kategori
                      </th>
                      <th className="border border-slate-900 text-left font-bold">
                        Penjelasan Singkat
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {sop.ruangLingkupTable.map(([kat, pen]) => (
                      <tr key={kat}>
                        <td className="border border-slate-900 font-bold align-top">
                          {kat}
                        </td>
                        <td className="border border-slate-900 align-top">{pen}</td>
                      </tr>
                    ))}
                  </tbody>
                </ResizablePrintTable>

                <p className="font-bold text-[9.2pt] mb-0.5">Rincian Tupoksi Guru Wali:</p>

                <div className="space-y-1">
                  <div>
                    <p className="font-bold">1. Tugas Pokok Guru Wali</p>
                    <ul className="list-disc pl-6 space-y-0.5">
                      {sop.tugasPokokItems.map((runs, idx) => (
                        <li key={idx}>{renderSopRuns(runs)}</li>
                      ))}
                    </ul>
                  </div>

                  <div>
                    <p className="font-bold">2. Fungsi Guru Wali</p>
                    <ul className="list-disc pl-6 space-y-0.5">
                      {sop.fungsiItems.map((runs, idx) => (
                        <li key={idx}>{renderSopRuns(runs)}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Halaman 2 SOP Guru Wali */}
        <div
          className={getPageClass(
            'sop',
            isLandscapeSop ? 'text-[8.8pt] leading-[1.32]' : 'text-[9.2pt] leading-[1.36]'
          )}
          style={getPageStyle()}
        >
          <div className="space-y-2.5">
            <div className="pl-5 space-y-1.5">
              <div>
                <p className="font-bold">3. Kolaborasi</p>
                <div className="pl-4">
                  <p>{sop.kolaborasiIntro}</p>
                  <ul className="list-disc pl-5 mt-0.5 space-y-0.5">
                    {sop.kolaborasiItems.map((runs, idx) => (
                      <li key={idx}>{renderSopRuns(runs)}</li>
                    ))}
                  </ul>
                </div>
              </div>

              <div>
                <p className="font-bold">4. Beban Kerja &amp; Ekuivalensi</p>
                <ul className="list-disc pl-6 mt-0.5 space-y-0.5">
                  {sop.bebanKerjaItems.map((runs, idx) => (
                    <li key={idx}>{renderSopRuns(runs)}</li>
                  ))}
                </ul>
              </div>
            </div>

            {/* V. Prosedur Pelaksanaan */}
            <div>
              <h3 className="font-bold text-[9.5pt]">V. Prosedur Pelaksanaan</h3>
              <div className="pl-5 space-y-1.5">
                <div>
                  <p className="font-bold">1. Penunjukan Guru Wali</p>
                  <ul className="list-disc pl-6 mt-0.5 space-y-0.5">
                    {sop.penunjukanItems.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>

                <div>
                  <p className="font-bold mb-1">2. Pelaksanaan Tugas</p>
                  <ResizablePrintTable
                    tableId="sop_prosedur"
                    config={draft}
                    zoom={previewZoom}
                    expectedCols={4}
                    isSelected={selectedTableId === 'sop_prosedur'}
                    showAllGuides={showTableGuides}
                    onSelect={handleSelectTable}
                    onChangeStyle={updateTableStyle}
                    onResetStyle={resetTableStyle}
                    onOpenManualSidebar={openManualTableSidebar}
                    tableClassName="border border-slate-900 leading-snug"
                  >
                    <thead>
                      <tr className="bg-slate-200">
                        <th className="border border-slate-900 text-center font-bold">
                          No
                        </th>
                        <th className="border border-slate-900 text-left font-bold">
                          Kegiatan
                        </th>
                        <th className="border border-slate-900 text-left font-bold">
                          Penjelasan
                        </th>
                        <th className="border border-slate-900 text-center font-bold">
                          Waktu Pelaksanaan
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {sop.prosedurTable.map(([no, keg, pen, waktu]) => (
                        <tr key={no}>
                          <td className="border border-slate-900 text-center align-middle">
                            {no}
                          </td>
                          <td className="border border-slate-900 align-top">{keg}</td>
                          <td className="border border-slate-900 align-top">{pen}</td>
                          <td className="border border-slate-900 align-middle">{waktu}</td>
                        </tr>
                      ))}
                    </tbody>
                  </ResizablePrintTable>
                </div>
              </div>
            </div>

            {/* VI. Evaluasi dan Pelaporan */}
            <div>
              <h3 className="font-bold text-[9.5pt]">VI. Evaluasi dan Pelaporan</h3>
              <ul className="list-disc pl-8 mt-0.5 space-y-0.5">
                <li>
                  {sop.evaluasiIntro}
                  <ul className="pl-4 mt-0.5 space-y-0.5 list-none">
                    {sop.evaluasiSubItems.map((sub) => (
                      <li key={sub}>➢ {sub}</li>
                    ))}
                  </ul>
                </li>
                <li>{sop.evaluasiOutro}</li>
              </ul>
            </div>

            {/* VII. Penutup */}
            <div>
              <h3 className="font-bold text-[9.5pt]">VII. Penutup</h3>
              <div className="pl-5 space-y-1">
                <p>{sop.penutupPara1}</p>
                <p>{sop.penutupPara2}</p>
                <ul className="list-disc pl-5 space-y-0.5">
                  {sop.penutupBullets.map((runs, idx) => (
                    <li key={idx}>{renderSopRuns(runs)}</li>
                  ))}
                </ul>
                <p>{renderSopRuns(sop.penutupClosing)}</p>
              </div>
            </div>
          </div>

          {renderSignatureBlock(getOrientation('sop'), activeReportUser)}
        </div>
      </div>
    );
  };

  const renderLampiranA = (
    st: WcStudent,
    keySuffix = '',
    bundleCtx?: LocalGuruRenderCtx
  ) => {
    const activeReportUser = bundleCtx ? bundleCtx.reportUser : primaryReportUser;
    const activeSelectedCount = bundleCtx
      ? bundleCtx.selectedStudents.length
      : selectedStudents.length;
    const dataA = buildLampiranAData(st, draft.nama_sekolah);
    const choices: ('Kuliah' | 'Bekerja' | 'Gap-year')[] = ['Kuliah', 'Bekerja', 'Gap-year'];

    return (
      <div key={`a-${st.id}${keySuffix}`} className="flex flex-col items-center">
        {renderSheetControlStrip(
          'lampiran_a',
          activeSelectedCount > 1
            ? `Lampiran A — ${st.nama_lengkap}`
            : 'Lampiran A — Identitas Murid'
        )}
        <div
          className={getPageClass('lampiran_a', 'text-[9pt] leading-snug')}
          style={getPageStyle()}
        >
          {renderKopSurat()}

          <div className="mb-2">
            <p className="text-[8.5pt] italic font-medium">LAMPIRAN A</p>
            <h2 className="text-[11.5pt] font-bold uppercase text-center mt-0.5">
              IDENTITAS MURID DAMPINGAN
            </h2>
          </div>

          <ResizablePrintTable
            tableId="lampiran_a_identitas"
            config={draft}
            zoom={previewZoom}
            expectedCols={4}
            isSelected={selectedTableId === 'lampiran_a_identitas'}
            showAllGuides={showTableGuides}
            onSelect={handleSelectTable}
            onChangeStyle={updateTableStyle}
            onResetStyle={resetTableStyle}
            onOpenManualSidebar={openManualTableSidebar}
            tableClassName="border border-slate-900 leading-snug"
          >
            <tbody>
              {dataA.identityRows.map(([label, val], idx) => (
                <tr key={label}>
                  <td className="border border-slate-900 align-top">
                    {label}
                  </td>
                  <td className="border border-slate-900 text-center align-top">
                    :
                  </td>
                  {idx < 8 ? (
                    <td className="border border-slate-900 align-top">{val}</td>
                  ) : (
                    <td colSpan={2} className="border border-slate-900 align-top">
                      {val}
                    </td>
                  )}
                  {idx === 0 && (
                    <td
                      rowSpan={8}
                      className="border border-slate-900 align-middle text-center p-1"
                    >
                      <SmartPhoto
                        src={st.foto_url}
                        alt={`Foto ${st.nama_lengkap}`}
                        className="max-w-full w-[30mm] h-[40mm] mx-auto object-cover"
                        fallback={
                          <span className="text-[9pt] font-bold text-slate-900">
                            Foto 4 × 6
                          </span>
                        }
                      />
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </ResizablePrintTable>

          <div className="mt-2.5">
            <p className="text-[9pt] mb-1">{dataA.deskripsiPrompt}</p>
            <div className="border border-slate-900 px-2.5 py-1.5 min-h-[15mm] text-[9pt] whitespace-pre-line">
              {dataA.deskripsiDiri || '\u00A0'}
            </div>
          </div>

          <div className="mt-2">
            <p className="text-[9pt] mb-1">{dataA.langkahPrompt}</p>
            <ResizablePrintTable
              tableId="lampiran_a_langkah"
              config={draft}
              zoom={previewZoom}
              expectedCols={1}
              isSelected={selectedTableId === 'lampiran_a_langkah'}
              showAllGuides={showTableGuides}
              onSelect={handleSelectTable}
              onChangeStyle={updateTableStyle}
              onResetStyle={resetTableStyle}
              onOpenManualSidebar={openManualTableSidebar}
              tableClassName="border border-slate-900 leading-snug"
            >
              <tbody>
                <tr>
                  <td className="border border-slate-900 align-top whitespace-pre-line">
                    <div className="min-h-[14mm]">{dataA.langkahPencapaian || '\u00A0'}</div>
                  </td>
                </tr>
                <tr>
                  <td className="border border-slate-900 align-middle">
                    <span>
                      {choices.map((c, idx) => {
                        const selected = dataA.rencanaLulus === c;
                        return (
                          <span key={c}>
                            {idx > 0 && '/'}
                            <span
                              className={
                                selected
                                  ? 'inline-block border border-slate-900 rounded-full px-1.5 py-[0.5px] font-bold'
                                  : ''
                              }
                            >
                              {c}
                            </span>
                          </span>
                        );
                      })}{' '}
                      (lingkari yang sesuai)
                    </span>
                  </td>
                </tr>
                <tr>
                  <td className="border border-slate-900 align-middle">
                    Jika kuliah, program studi yang akan dipilih:{' '}
                    {dataA.prodiPilihan && (
                      <span className="font-semibold">{dataA.prodiPilihan}</span>
                    )}
                  </td>
                </tr>
                <tr>
                  <td className="border border-slate-900 align-top">
                    <div>Catatan Khusus Siswa:</div>
                    <div className="mt-0.5 whitespace-pre-line min-h-[12mm]">
                      {dataA.catatanKhusus || '\u00A0'}
                    </div>
                  </td>
                </tr>
              </tbody>
            </ResizablePrintTable>
          </div>

          {renderSignatureBlock(getOrientation('lampiran_a'), activeReportUser)}
        </div>
      </div>
    );
  };

  const renderLampiranB = (
    st: WcStudent,
    keySuffix = '',
    bundleCtx?: LocalGuruRenderCtx
  ) => {
    const activeReportUser = bundleCtx ? bundleCtx.reportUser : primaryReportUser;
    const activeDummyBundle = bundleCtx ? bundleCtx.dummyBundle : dummyBundle;
    const activeSelectedCount = bundleCtx
      ? bundleCtx.selectedStudents.length
      : selectedStudents.length;
    const activePeriodes = activeDummyBundle
      ? EVALUASI_PERIODES.filter((p) => activeDummyBundle.includedPeriodes.includes(p.value))
      : EVALUASI_PERIODES;
    const isAllPeriods = lampiranBPeriode === 'semua';
    const effectiveSinglePeriode: EvaluasiPeriode =
      !isAllPeriods && activePeriodes.some((p) => p.value === lampiranBPeriode)
        ? lampiranBPeriode
        : (activePeriodes[activePeriodes.length - 1]?.value ?? '6 Bulan');
    const singleSnap = !isAllPeriods
      ? getSnapshotForPeriode(st.perkembangan, effectiveSinglePeriode)
      : null;

    const aspectRows: {
      no: string;
      label: string;
      key: 'akademik' | 'karakter' | 'sosial_emosional' | 'kedisiplinan' | 'potensi_minat';
    }[] = [
      { no: '1', label: 'Akademik', key: 'akademik' },
      { no: '2', label: 'Karakter & Akhlak', key: 'karakter' },
      { no: '3', label: 'Sosial-Emosional', key: 'sosial_emosional' },
      { no: '4', label: 'Kedisiplinan', key: 'kedisiplinan' },
      { no: '5', label: 'Potensi & Minat', key: 'potensi_minat' },
    ];

    const rekapSummaryLabel = activePeriodes
      .map((p) => (p.value === '1 Tahun' ? '1 Tahun (12 Bulan)' : p.label))
      .join(', ');

    return (
      <div key={`b-${st.id}${keySuffix}`} className="flex flex-col items-center">
        {renderSheetControlStrip(
          'lampiran_b',
          activeSelectedCount > 1
            ? `Lampiran B — ${st.nama_lengkap}`
            : 'Lampiran B — 5 Aspek Perkembangan'
        )}
        <div className={getPageClass('lampiran_b', 'text-[9.8pt]')} style={getPageStyle()}>
          {renderKopSurat()}
          <div className="text-center mb-3">
            <h2 className="text-[12pt] font-bold uppercase">
              LAMPIRAN B — CATATAN PERKEMBANGAN MURID (5 ASPEK)
            </h2>
            <p className="text-[9.5pt]">
              Nama: <strong>{st.nama_lengkap}</strong> · Kelas: <strong>{st.kelas}</strong> · Periode:{' '}
              <strong>
                {isAllPeriods ? rekapSummaryLabel : effectiveSinglePeriode}
              </strong>
              {dummyEnabled && (
                <> · Mulai: <strong>{formatShortIdDate(dummyStartDate)}</strong></>
              )}
            </p>
            {!isAllPeriods && (
              <div className="mt-1.5 flex items-center justify-center gap-2 text-[8.5pt]">
                {activePeriodes.map((p) => (
                  <span
                    key={p.value}
                    className={`px-2 py-0.5 ${
                      effectiveSinglePeriode === p.value
                        ? 'border border-slate-900 font-bold'
                        : 'text-slate-500'
                    }`}
                  >
                    {effectiveSinglePeriode === p.value ? `✓ ${p.label}` : p.label}
                  </span>
                ))}
              </div>
            )}
          </div>

          {isAllPeriods ? (
            <ResizablePrintTable
              tableId="lampiran_b_rekap"
              config={draft}
              zoom={previewZoom}
              expectedCols={2 + activePeriodes.length}
              isSelected={selectedTableId === 'lampiran_b_rekap'}
              showAllGuides={showTableGuides}
              onSelect={handleSelectTable}
              onChangeStyle={updateTableStyle}
              onResetStyle={resetTableStyle}
              onOpenManualSidebar={openManualTableSidebar}
              tableClassName="border border-slate-800"
            >
              <thead>
                <tr className="bg-slate-100">
                  <th className="border border-slate-800 text-center">No</th>
                  <th className="border border-slate-800 text-left">Aspek</th>
                  {activePeriodes.map((p) => (
                    <th key={p.value} className="border border-slate-800 text-left">
                      <div>{p.value === '1 Tahun' ? '1 Tahun (12 Bln)' : p.label}</div>
                      {activeDummyBundle?.periodRanges[p.value] && (
                        <div className="text-[7.2pt] font-normal text-slate-600">
                          {activeDummyBundle.periodRanges[p.value]}
                        </div>
                      )}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {aspectRows.map((row) => (
                  <tr key={row.no}>
                    <td className="border border-slate-800 text-center align-top">
                      {row.no}
                    </td>
                    <td className="border border-slate-800 font-bold align-top">
                      {row.label}
                    </td>
                    {activePeriodes.map((p) => {
                      const snap = getSnapshotForPeriode(st.perkembangan, p.value);
                      return (
                        <td
                          key={p.value}
                          className="border border-slate-800 align-top leading-snug"
                        >
                          {snap[row.key] || '-'}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </ResizablePrintTable>
          ) : (
            <ResizablePrintTable
              tableId="lampiran_b_single"
              config={draft}
              zoom={previewZoom}
              expectedCols={3}
              isSelected={selectedTableId === 'lampiran_b_single'}
              showAllGuides={showTableGuides}
              onSelect={handleSelectTable}
              onChangeStyle={updateTableStyle}
              onResetStyle={resetTableStyle}
              onOpenManualSidebar={openManualTableSidebar}
              tableClassName="border border-slate-800"
            >
              <thead>
                <tr className="bg-slate-100">
                  <th className="border border-slate-800 text-center">No</th>
                  <th className="border border-slate-800 text-left">
                    Aspek Perkembangan
                  </th>
                  <th className="border border-slate-800 text-left">
                    Catatan Capaian &amp; Pembinaan Guru Wali ({effectiveSinglePeriode})
                  </th>
                </tr>
              </thead>
              <tbody>
                {aspectRows.map((row) => (
                  <tr key={row.no}>
                    <td className="border border-slate-800 text-center align-top">
                      {row.no}
                    </td>
                    <td className="border border-slate-800 font-bold align-top">
                      {row.label}
                    </td>
                    <td className="border border-slate-800 align-top leading-relaxed">
                      {singleSnap?.[row.key] || '-'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </ResizablePrintTable>
          )}

          {renderSignatureBlock(getOrientation('lampiran_b'), activeReportUser)}
        </div>
      </div>
    );
  };

  const renderLampiranC = (
    scopedStudent?: WcStudent | null,
    keySuffix = '',
    bundleCtx?: LocalGuruRenderCtx
  ) => {
    const activeReportUser = bundleCtx ? bundleCtx.reportUser : primaryReportUser;
    const activeDummyBundle = bundleCtx ? bundleCtx.dummyBundle : dummyBundle;
    const activeSheetStudents = bundleCtx ? bundleCtx.students : classStudentsForSheets;
    const activeSheetLogs = bundleCtx ? bundleCtx.logs : classLogsForSheets;
    const logsToShow = scopedStudent
      ? activeSheetLogs.filter((l) => l.student_id === scopedStudent.id)
      : activeSheetLogs;
    return (
    <div key={`c${keySuffix}`} className="flex flex-col items-center">
      {renderSheetControlStrip(
        'lampiran_c',
        scopedStudent
          ? `Lampiran C — ${scopedStudent.nama_lengkap}`
          : 'Lampiran C — Rekap Pertemuan'
      )}
      <div className={getPageClass('lampiran_c', 'text-[9.5pt]')} style={getPageStyle()}>
      {renderKopSurat()}
      <div className="text-center mb-4">
        <h2 className="text-[12pt] font-bold uppercase">
          LAMPIRAN C — REKAP PERTEMUAN &amp; JURNAL PERWALIAN
        </h2>
        <p className="text-[9.5pt]">
          Tahun Ajaran {draft.tahun_ajaran}
          {scopedStudent ? ` · Murid: ${scopedStudent.nama_lengkap} (${scopedStudent.kelas})` : ''}
          {dummyEnabled && activeDummyBundle
            ? ` · Kebutuhan ${activeDummyBundle.activeMonths} Bulan (${formatShortIdDate(
                dummyStartDate
              )} s.d. ${formatShortIdDate(activeDummyBundle.effectiveEndDate)})`
            : ''}
        </p>
      </div>

      <ResizablePrintTable
        tableId="lampiran_c_rekap"
        config={draft}
        zoom={previewZoom}
        expectedCols={6}
        isSelected={selectedTableId === 'lampiran_c_rekap'}
        showAllGuides={showTableGuides}
        onSelect={handleSelectTable}
        onChangeStyle={updateTableStyle}
        onResetStyle={resetTableStyle}
        onOpenManualSidebar={openManualTableSidebar}
        tableClassName="border border-slate-800"
      >
        <thead>
          <tr className="bg-slate-100">
            <th className="border border-slate-800 text-center">No</th>
            <th className="border border-slate-800 text-left">Tanggal / Sesi</th>
            <th className="border border-slate-800 text-left">Murid &amp; Bidang</th>
            <th className="border border-slate-800 text-left">Topik &amp; Uraian</th>
            <th className="border border-slate-800 text-left">Tindak Lanjut</th>
            <th className="border border-slate-800 text-center">Foto</th>
          </tr>
        </thead>
        <tbody>
          {logsToShow.map((l, idx) => {
            const isDocPhoto =
              Boolean(l.foto_url) &&
              !/pas_foto_siswa/i.test(l.foto_url || '') &&
              !activeSheetStudents.some((s) => (s.foto_url || '').trim() === (l.foto_url || '').trim());
            return (
            <tr key={l.id}>
              <td className="border border-slate-800 text-center align-top">{idx + 1}</td>
              <td className="border border-slate-800 align-top">
                {l.tanggal}
                <br />
                Sesi {l.sesi_ke}
              </td>
              <td className="border border-slate-800 align-top">
                <strong>{l.student_name}</strong>
                <br />
                {l.kategori}
              </td>
              <td className="border border-slate-800 align-top">
                <strong>{l.topik}</strong>
                <p className="mt-0.5">{l.uraian}</p>
              </td>
              <td className="border border-slate-800 align-top whitespace-pre-line">
                {l.tindak_lanjut || '-'}
              </td>
              <td className="border border-slate-800 text-center align-top">
                {isDocPhoto ? (
                  <SmartPhoto
                    src={l.foto_url}
                    alt="Doc"
                    className="max-w-full w-16 h-12 object-cover mx-auto border border-slate-400"
                    fallback={<span>-</span>}
                  />
                ) : (
                  '-'
                )}
              </td>
            </tr>
            );
          })}
          {logsToShow.length === 0 && (
            <tr>
              <td colSpan={6} className="border border-slate-800 px-3 py-4 text-center text-slate-500">
                Belum ada catatan pertemuan perwalian untuk murid ini.
              </td>
            </tr>
          )}
        </tbody>
      </ResizablePrintTable>

      {renderSignatureBlock(getOrientation('lampiran_c'), activeReportUser)}
    </div>
    </div>
    );
  };

  const renderLampiranD = (
    scopedStudent?: WcStudent | null,
    keySuffix = '',
    bundleCtx?: LocalGuruRenderCtx
  ) => {
    const activeReportUser = bundleCtx ? bundleCtx.reportUser : primaryReportUser;
    const activeSheetStudents = bundleCtx ? bundleCtx.students : classStudentsForSheets;
    const activeDummyBundle = bundleCtx ? bundleCtx.dummyBundle : dummyBundle;
    const attStudents = scopedStudent ? [scopedStudent] : activeSheetStudents;
    const activeSessionCount = activeDummyBundle ? activeDummyBundle.sessionDates.length : 9;
    return (
    <div key={`d${keySuffix}`} className="flex flex-col items-center">
      {renderSheetControlStrip(
        'lampiran_d',
        scopedStudent
          ? `Lampiran D — ${scopedStudent.nama_lengkap}`
          : 'Lampiran D — Daftar Hadir'
      )}
      <div className={getPageClass('lampiran_d', 'text-[9.5pt]')} style={getPageStyle()}>
      {renderKopSurat()}
      <div className="text-center mb-4">
        <h2 className="text-[12pt] font-bold uppercase">
          LAMPIRAN D — DAFTAR HADIR PERTEMUAN PERWALIAN (SESI 1–{activeSessionCount})
        </h2>
        <p className="text-[9.5pt]">
          Tahun Ajaran {draft.tahun_ajaran}
          {scopedStudent ? ` · Murid: ${scopedStudent.nama_lengkap} (${scopedStudent.kelas})` : ''}
          {dummyEnabled && activeDummyBundle
            ? ` · Kebutuhan ${activeDummyBundle.activeMonths} Bulan (${formatShortIdDate(
                dummyStartDate
              )} s.d. ${formatShortIdDate(activeDummyBundle.effectiveEndDate)})`
            : ''}
        </p>
      </div>

      <ResizablePrintTable
        tableId="lampiran_d_hadir"
        config={draft}
        zoom={previewZoom}
        expectedCols={4 + activeSessionCount}
        isSelected={selectedTableId === 'lampiran_d_hadir'}
        showAllGuides={showTableGuides}
        onSelect={handleSelectTable}
        onChangeStyle={updateTableStyle}
        onResetStyle={resetTableStyle}
        onOpenManualSidebar={openManualTableSidebar}
        tableClassName="border border-slate-800"
      >
        <thead>
          <tr className="bg-slate-100">
            <th className="border border-slate-800 text-center">No</th>
            <th className="border border-slate-800 text-left">Nama Murid</th>
            <th className="border border-slate-800 text-left">Kelas</th>
            {Array.from({ length: activeSessionCount }, (_, i) => (
              <th key={i} className="border border-slate-800 text-center">
                {i + 1}
              </th>
            ))}
            <th className="border border-slate-800 text-center">%</th>
          </tr>
        </thead>
        <tbody>
          {attStudents.map((st, idx) => {
            const sliced = Array.from({ length: activeSessionCount }, (_, i) =>
              Boolean(st.kehadiran?.[i])
            );
            return (
              <tr key={st.id}>
                <td className="border border-slate-800 text-center">{idx + 1}</td>
                <td className="border border-slate-800 font-semibold">{st.nama_lengkap}</td>
                <td className="border border-slate-800">{st.kelas}</td>
                {sliced.map((hadir, i) => (
                  <td key={i} className="border border-slate-800 text-center font-bold">
                    {hadir ? '✓' : '—'}
                  </td>
                ))}
                <td className="border border-slate-800 text-center font-bold">
                  {calcAttendancePct(sliced)}%
                </td>
              </tr>
            );
          })}
        </tbody>
      </ResizablePrintTable>

      {activeDummyBundle && (
        <div className="mt-3 p-2 border border-slate-400 bg-slate-50 text-[8pt] leading-snug">
          <span className="font-bold">
            Jadwal Sesi Pertemuan (Sesi 1–{activeSessionCount}):{' '}
          </span>
          {activeDummyBundle.sessionDates
            .map((d, i) => `(${i + 1}) ${formatShortIdDate(d)}`)
            .join(' · ')}
        </div>
      )}

      {renderSignatureBlock(getOrientation('lampiran_d'), activeReportUser)}
    </div>
    </div>
    );
  };

  const renderLampiranE = (
    st: WcStudent,
    keySuffix = '',
    bundleCtx?: LocalGuruRenderCtx
  ) => {
    const activeReportUser = bundleCtx ? bundleCtx.reportUser : primaryReportUser;
    const activeLogs = bundleCtx ? bundleCtx.logs : effectiveLogs;
    const activeSelectedCount = bundleCtx
      ? bundleCtx.selectedStudents.length
      : selectedStudents.length;
    const isActivityPhoto = (url?: string) =>
      Boolean(url) &&
      url !== st.foto_url &&
      !/pas_foto_siswa/i.test(url || '');
    const studentOwnPhotos = activeLogs.filter(
      (l) => isActivityPhoto(l.foto_url) && l.student_id === st.id
    );
    const docPhotos =
      studentOwnPhotos.length > 0
        ? studentOwnPhotos
        : activeLogs.filter((l) => isActivityPhoto(l.foto_url));
    return (
      <div key={`e-${st.id}${keySuffix}`} className="flex flex-col items-center">
        {renderSheetControlStrip(
          'lampiran_e',
          activeSelectedCount > 1
            ? `Lampiran E — ${st.nama_lengkap}`
            : 'Lampiran E — Dokumentasi & Form BK'
        )}
        <div className={getPageClass('lampiran_e', 'text-[9.2pt]')} style={getPageStyle()}>
        {renderKopSurat()}
        <div className="text-center mb-3">
          <h2 className="text-[11.5pt] font-bold uppercase">
            LAMPIRAN E — DOKUMENTASI FOTO &amp; FORMULIR DATA DETAIL PESERTA DIDIK (BK)
          </h2>
          <p className="text-[9pt] italic">Rahasia Profesional Layanan Bimbingan &amp; Konseling</p>
        </div>

        {/* Documentation Photos */}
        <div className="mb-3">
          <p className="font-bold text-[9.5pt] mb-1.5">A. Dokumentasi Foto Kegiatan Pendampingan</p>
          <div className="grid grid-cols-3 gap-2">
            {docPhotos.slice(0, 3).map((l) => (
              <div key={l.id} className="border border-slate-700 p-1 text-center">
                <SmartPhoto
                  src={l.foto_url}
                  alt={l.topik}
                  className="w-full h-24 object-cover mb-1"
                />
                <p className="text-[8pt] truncate font-semibold">{l.topik}</p>
                <p className="text-[7.5pt] text-slate-600">{l.tanggal}</p>
              </div>
            ))}
            {docPhotos.length === 0 && (
              <p className="text-[8.5pt] text-slate-500 col-span-3">
                Belum ada foto dokumentasi pada jurnal pertemuan.
              </p>
            )}
          </div>
        </div>

        {/* Formulir Data Detail BK Bagian A-F Ringkasan Resmi */}
        <p className="font-bold text-[9.5pt] mb-1">
          B. Formulir Data Detail Peserta Didik (Bagian A–F) — {st.nama_lengkap} ({st.kelas})
        </p>
        <ResizablePrintTable
          tableId="lampiran_e_bk"
          config={draft}
          zoom={previewZoom}
          expectedCols={2}
          isSelected={selectedTableId === 'lampiran_e_bk'}
          showAllGuides={showTableGuides}
          onSelect={handleSelectTable}
          onChangeStyle={updateTableStyle}
          onResetStyle={resetTableStyle}
          onOpenManualSidebar={openManualTableSidebar}
          tableClassName="border border-slate-800"
        >
          <tbody>
            <tr>
              <td className="border border-slate-800 font-bold bg-slate-50">
                Bagian A (Identitas &amp; Keluarga)
              </td>
              <td className="border border-slate-800">
                Anak ke-{st.bk_detail?.a7_anak_ke || '-'} dari {st.bk_detail?.a8_jumlah_saudara || '-'} bersaudara · Tinggal bersama: {st.bk_detail?.a10_tinggal_bersama || '-'} · Jarak: {st.bk_detail?.a11_jarak_rumah || '-'} ({st.bk_detail?.a12_transportasi || '-'}) · Kontak Darurat: {st.bk_detail?.a18_wali_kontak_darurat || '-'}
              </td>
            </tr>
            <tr>
              <td className="border border-slate-800 font-bold bg-slate-50">
                Bagian B (Kesehatan Fisik &amp; Psikis)
              </td>
              <td className="border border-slate-800">
                TB/BB: {st.bk_detail?.b_tinggi_berat || '-'} · Gol. Darah: {st.bk_detail?.b_golongan_darah || '-'} · Riwayat: {st.bk_detail?.b_riwayat_penyakit || '-'} · Psikis: {st.bk_detail?.b_kondisi_psikis || '-'}
              </td>
            </tr>
            <tr>
              <td className="border border-slate-800 font-bold bg-slate-50">
                Bagian C (Akademik &amp; Belajar)
              </td>
              <td className="border border-slate-800">
                Mapel Disukai: {st.bk_detail?.c_mapel_disukai || '-'} · Sulit: {st.bk_detail?.c_mapel_sulit || '-'} · Hambatan: {st.bk_detail?.c_hambatan_akademik || '-'} · Prestasi: {st.bk_detail?.c_prestasi_akademik || '-'}
              </td>
            </tr>
            <tr>
              <td className="border border-slate-800 font-bold bg-slate-50">
                Bagian D (Pribadi &amp; Sosial)
              </td>
              <td className="border border-slate-800">
                Kelebihan: {st.bk_detail?.d_sifat_kelebihan || '-'} · Organisasi: {st.bk_detail?.d_organisasi_ekskul || '-'} · Hubungan Sosial: {st.bk_detail?.d_hubungan_teman_sebaya || '-'}
              </td>
            </tr>
            <tr>
              <td className="border border-slate-800 font-bold bg-slate-50">
                Bagian E (Karir &amp; Masa Depan)
              </td>
              <td className="border border-slate-800">
                Cita-cita: {st.bk_detail?.e_cita_cita || '-'} · Rencana Lulus: {st.bk_detail?.e_rencana_setelah_lulus || '-'} · Pilihan Studi/Kerja: {st.bk_detail?.e_pilihan_studi_kerja || '-'}
              </td>
            </tr>
            <tr>
              <td className="border border-slate-800 font-bold bg-slate-50">
                Bagian F (Harapan Layanan BK)
              </td>
              <td className="border border-slate-800">
                Harapan: {st.bk_detail?.f_harapan_layanan_bk || '-'} · Topik Konseling: {st.bk_detail?.f_topik_konseling_diinginkan || '-'} · Kesediaan Ortu: {st.bk_detail?.f_kesediaan_orang_tua || '-'}
              </td>
            </tr>
          </tbody>
        </ResizablePrintTable>

        {renderSignatureBlock(getOrientation('lampiran_e'), activeReportUser)}
      </div>
      </div>
    );
  };

  const renderPages = () => {
    return guruRenderBundles.flatMap((bundleCtx, gIdx) => {
      const targetStudents = bundleCtx.selectedStudents;
      const fallbackStudent = targetStudents[0] ?? bundleCtx.students[0] ?? null;
      const tasks = buildPrintTasks(
        selectedDoc,
        targetStudents,
        fallbackStudent,
        multiStudentOrder
      );
      let lastShownStudentId: string | null = null;
      const guruLabel = bundleCtx.reportUser?.nama || draft.nama_guru_wali || 'Guru Wali';

      const taskNodes = tasks.map((task, idx) => {
        const st = task.student;
        const scopedSt = task.scopedStudentOnly ? st : null;
        const suffix = st ? `-g${gIdx}-${st.id}-${idx}` : `-g${gIdx}-${idx}`;
        const isPerPersonSheet =
          task.scopedStudentOnly ||
          task.sheet === 'lampiran_a' ||
          task.sheet === 'lampiran_b' ||
          task.sheet === 'lampiran_e';

        const showStudentHeader =
          targetStudents.length > 1 &&
          isPerPersonSheet &&
          st &&
          st.id !== lastShownStudentId;

        if (isPerPersonSheet && st) {
          lastShownStudentId = st.id;
        } else if (!isPerPersonSheet) {
          lastShownStudentId = null;
        }

        let sheetNode: React.ReactNode = null;
        switch (task.sheet) {
          case 'sampul':
            sheetNode = renderSampulPage(scopedSt, suffix, bundleCtx);
            break;
          case 'sop':
            sheetNode = renderSopPage(scopedSt, suffix, bundleCtx);
            break;
          case 'lampiran_a':
            sheetNode = st ? renderLampiranA(st, suffix, bundleCtx) : null;
            break;
          case 'lampiran_b':
            sheetNode = st ? renderLampiranB(st, suffix, bundleCtx) : null;
            break;
          case 'lampiran_c':
            sheetNode = renderLampiranC(scopedSt, suffix, bundleCtx);
            break;
          case 'lampiran_d':
            sheetNode = renderLampiranD(scopedSt, suffix, bundleCtx);
            break;
          case 'lampiran_e':
            sheetNode = st ? renderLampiranE(st, suffix, bundleCtx) : null;
            break;
        }

        if (!sheetNode) return null;

        return (
          <React.Fragment key={`task-g${gIdx}-${task.sheet}${suffix}`}>
            {showStudentHeader && st && (
              <div className="no-print w-full flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-blue-600 text-white text-xs font-bold shadow-xs">
                <span>
                  Berkas Murid {(task.studentIndex ?? 0) + 1} / {targetStudents.length}:{' '}
                  {st.nama_lengkap} ({st.kelas})
                </span>
                <span className="text-[10px] font-semibold opacity-90">
                  {multiStudentOrder === 'paket_per_orang'
                    ? 'Urutan: 1 Paket Lengkap per Orang'
                    : 'Urutan: Per Berkas (Lamp. A → B → E) per Orang'}
                </span>
              </div>
            )}
            {sheetNode}
          </React.Fragment>
        );
      });

      if (guruRenderBundles.length <= 1) return taskNodes;

      return [
        <div
          key={`guru-banner-${gIdx}-${bundleCtx.reportUser?.id || gIdx}`}
          className="no-print w-full flex flex-wrap items-center justify-between gap-2 px-4 py-2 rounded-xl bg-indigo-700 text-white text-xs font-bold shadow-sm"
        >
          <span className="inline-flex items-center gap-2">
            <UserCheck className="w-4 h-4 shrink-0" />
            <span>
              Guru Wali {gIdx + 1} / {guruRenderBundles.length}: {guruLabel}
            </span>
          </span>
          <span className="text-[11px] font-medium opacity-90">
            NIP: {bundleCtx.reportUser?.nip || '-'} · {bundleCtx.students.length} Murid Dampingan
          </span>
        </div>,
        ...taskNodes,
      ];
    });
  };

  const renderSignatureEditor = (
    title: string,
    sideKey: 'ttd_left_rows' | 'ttd_right_rows',
    sideTag: 'left' | 'right'
  ) => (
    <div className="space-y-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
      <div className="flex items-center justify-between">
        <span className="text-xs font-bold text-slate-800 dark:text-slate-100">{title}</span>
        <button
          type="button"
          onClick={() => addSigRow(sideKey)}
          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-blue-600 text-white text-[11px] font-semibold cursor-pointer"
        >
          <Plus className="w-3 h-3" />
          <span>Baris</span>
        </button>
      </div>
      <div className="space-y-1.5">
        {editingSig[sideKey].map((row, idx) => (
          <div
            key={row.id}
            draggable
            onDragStart={() => setDragInfo({ side: sideTag, index: idx })}
            onDragOver={(e) => e.preventDefault()}
            onDrop={() => {
              if (dragInfo && dragInfo.side === sideTag && dragInfo.index !== idx) {
                moveSigRow(sideKey, dragInfo.index, idx);
              }
              setDragInfo(null);
            }}
            className="flex items-center gap-1 bg-white dark:bg-slate-900 p-1.5 rounded-lg border border-slate-200 dark:border-slate-700"
          >
            <GripVertical className="w-3.5 h-3.5 text-slate-400 cursor-grab shrink-0" />
            <input
              type="text"
              value={row.text}
              onChange={(e) => updateSigRow(sideKey, idx, { text: e.target.value })}
              className="flex-1 min-w-0 px-2 py-1 text-[11px] bg-transparent text-slate-900 dark:text-white focus:outline-none"
            />
            <button
              type="button"
              onClick={() => updateSigRow(sideKey, idx, { bold: !row.bold })}
              className={`px-1.5 py-0.5 rounded text-[11px] font-bold cursor-pointer ${
                row.bold ? 'bg-blue-600 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
              }`}
              title="Bold"
            >
              B
            </button>
            <button
              type="button"
              onClick={() => updateSigRow(sideKey, idx, { underline: !row.underline })}
              className={`px-1.5 py-0.5 rounded text-[11px] underline cursor-pointer ${
                row.underline ? 'bg-blue-600 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
              }`}
              title="Underline"
            >
              U
            </button>
            {(() => {
              const colRows = editingSig[sideKey];
              const hasExplicit = colRows.some((r) => r.spacerBefore !== undefined);
              const fallbackIdx = Math.max(1, colRows.length - 2);
              const isSpaced =
                row.spacerBefore !== undefined ? row.spacerBefore : !hasExplicit && idx === fallbackIdx;
              return (
                <button
                  type="button"
                  onClick={() => {
                    updateEditingSig((curr) => {
                      const rows = curr[sideKey];
                      const nextRows = rows.map((r, i) => {
                        const currVal =
                          r.spacerBefore !== undefined
                            ? r.spacerBefore
                            : !hasExplicit && i === fallbackIdx;
                        return i === idx
                          ? { ...r, spacerBefore: !currVal }
                          : { ...r, spacerBefore: currVal };
                      });
                      return { [sideKey]: nextRows };
                    });
                  }}
                  className={`px-1.5 py-0.5 rounded text-[10px] font-semibold cursor-pointer ${
                    isSpaced
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                  }`}
                  title="Beri jarak spasi tanda tangan sebelum baris ini"
                >
                  Spasi
                </button>
              );
            })()}
            <button
              type="button"
              onClick={() => moveSigRow(sideKey, idx, idx - 1)}
              className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              title="Naik"
            >
              <ArrowUp className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => moveSigRow(sideKey, idx, idx + 1)}
              className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              title="Turun"
            >
              <ArrowDown className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => removeSigRow(sideKey, idx)}
              className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
              title="Hapus"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );

  return (
    <div className="space-y-4">
      {/* Control Header */}
      <div className="no-print bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3">
        {/* Info Banner Above Selectors */}
        <div className="flex flex-wrap items-start justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200/80 dark:border-blue-900/60">
          <div className="flex items-start gap-2.5 min-w-0">
            <span className="mt-0.5 inline-flex items-center justify-center w-7 h-7 rounded-lg bg-blue-600 text-white shrink-0">
              <Info className="w-4 h-4" />
            </span>
            <div className="min-w-0 space-y-0.5">
              <p className="text-xs font-bold text-slate-900 dark:text-white">
                Pengaturan Pilihan Laporan &amp; Multi-Select Murid (Kertas F4 · 215 × 330 mm)
              </p>
              <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                Pilih jenis dokumen, centang satu atau beberapa murid sekaligus untuk mencetak Lampiran A, B, dan E secara berurutan, lalu atur periode evaluasi sebelum mencetak atau mengekspor.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-700 dark:text-slate-200 shrink-0">
            <span>
              Dokumen: <strong className="text-blue-700 dark:text-blue-300">{selectedDocLabel}</strong>
            </span>
            {isAdmin && guruWaliList.length > 0 && (
              <span>
                Guru Wali:{' '}
                <strong className="text-indigo-700 dark:text-indigo-300">
                  {isPerGuruMode
                    ? selectedGurus.length === 1
                      ? selectedGurus[0].nama
                      : `${selectedGurus.length} dari ${guruWaliList.length} guru`
                    : 'Semua Sekolah (Admin)'}
                </strong>
              </span>
            )}
            <span>
              Murid Terpilih:{' '}
              <strong>
                {selectedStudents.length} dari {effectiveStudents.length} murid
              </strong>
            </span>
            <span>
              Tanggal Cetak: <strong>{resolvePrintTempatTanggal(draft)}</strong>
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <span className="block text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1">
                Jenis Dokumen Laporan
              </span>
              <select
                value={selectedDoc}
                onChange={(e) => setSelectedDoc(e.target.value as PrintDocumentType)}
                className="px-3 py-2 rounded-xl text-xs font-semibold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
              >
                {DOC_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Admin Multi-Select Guru Wali Picker */}
            {isAdmin && guruWaliList.length > 0 && (
              <div className="relative">
                <span className="block text-[10px] font-bold uppercase tracking-wide text-indigo-600 dark:text-indigo-400 mb-1">
                  Pilih Guru Wali Dicetak ({isPerGuruMode ? `${selectedGurus.length}/${guruWaliList.length}` : 'Semua'})
                </span>
                <button
                  type="button"
                  onClick={() => setGuruPickerOpen((o) => !o)}
                  className={`inline-flex items-center justify-between gap-2 min-w-[230px] max-w-[320px] px-3 py-2 rounded-xl text-xs font-semibold border cursor-pointer transition-colors ${
                    guruPickerOpen
                      ? 'bg-indigo-50 dark:bg-indigo-950/50 border-indigo-400 dark:border-indigo-700 text-indigo-800 dark:text-indigo-200'
                      : 'bg-indigo-50/60 dark:bg-indigo-950/30 border-indigo-200 dark:border-indigo-800 text-indigo-900 dark:text-indigo-100 hover:bg-indigo-100/70 dark:hover:bg-indigo-900/40'
                  }`}
                >
                  <span className="inline-flex items-center gap-1.5 min-w-0">
                    <UserCheck className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                    <span className="truncate">{guruButtonLabel}</span>
                  </span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 text-indigo-500 shrink-0 transition-transform ${
                      guruPickerOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {guruPickerOpen && (
                  <div className="absolute left-0 mt-1.5 w-80 sm:w-[400px] rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl z-40 p-3 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900 dark:text-white">
                        Pilih Guru Wali yang Akan Dicetak
                      </span>
                      <button
                        type="button"
                        onClick={() => setGuruPickerOpen(false)}
                        className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                        aria-label="Tutup daftar guru wali"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={guruSearchQuery}
                        onChange={(e) => setGuruSearchQuery(e.target.value)}
                        placeholder="Cari nama atau NIP Guru Wali..."
                        className="w-full pl-8 pr-3 py-1.5 rounded-xl text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 focus:outline-none focus:border-indigo-500"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={selectAllGurus}
                        className="px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 cursor-pointer"
                      >
                        Pilih Semua Guru ({guruWaliList.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const first = selectedGurus[0] ?? guruWaliList[0];
                          if (first) selectSingleGuruOnly(first);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                      >
                        1 Guru Saja
                      </button>
                      <button
                        type="button"
                        onClick={() => setGuruScopeMode('all_school')}
                        className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                          guruScopeMode === 'all_school'
                            ? 'bg-slate-900 text-white border-slate-900 dark:bg-slate-100 dark:text-slate-900'
                            : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        Gabungan Sekolah (Admin)
                      </button>
                    </div>

                    <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl">
                      {filteredPickerGurus.map((g) => {
                        const isChecked =
                          guruScopeMode === 'selected_gurus' && selectedGuruIds.includes(g.id);
                        const gCount = students.filter((st) => doesStudentBelongToGuru(st, g)).length;
                        return (
                          <div
                            key={g.id}
                            className={`flex items-center justify-between gap-2 px-3 py-2 transition-colors ${
                              isChecked
                                ? 'bg-indigo-50/80 dark:bg-indigo-950/35'
                                : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => toggleGuruSelection(g)}
                              className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                            >
                              <span
                                className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 ${
                                  isChecked
                                    ? 'bg-indigo-600 border-indigo-600 text-white'
                                    : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-600'
                                }`}
                              >
                                {isChecked && <Check className="w-3 h-3" />}
                              </span>
                              <div className="min-w-0">
                                <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                                  {g.nama}
                                </p>
                                <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                                  NIP {g.nip || '-'} · {gCount} Murid Dampingan
                                </p>
                              </div>
                            </button>
                            <button
                              type="button"
                              onClick={() => selectSingleGuruOnly(g)}
                              className="px-2 py-1 rounded-md bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[10px] font-semibold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 cursor-pointer shrink-0"
                              title={`Cetak khusus laporan ${g.nama}`}
                            >
                              Pilih Ini
                            </button>
                          </div>
                        );
                      })}
                      {filteredPickerGurus.length === 0 && (
                        <p className="px-3 py-4 text-center text-xs text-slate-500">
                          Tidak ada Guru Wali yang cocok dengan pencarian.
                        </p>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1">
                      <span className="text-[10px] text-slate-500 dark:text-slate-400">
                        {guruScopeMode === 'selected_gurus'
                          ? `${selectedGurus.length} guru dipilih — sampul, SOP & TTD otomatis memakai nama tiap guru`
                          : 'Mode gabungan: semua murid ditampilkan dalam 1 berkas Admin'}
                      </span>
                      <button
                        type="button"
                        onClick={() => setGuruPickerOpen(false)}
                        className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-700 hover:bg-slate-800 text-white text-[11px] font-semibold cursor-pointer shrink-0"
                      >
                        Tutup
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Multi-Select Student Picker */}
            <div className="relative" ref={studentPickerRef}>
              <span className="block text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1">
                Pilih Murid (Multi-Select · {selectedStudents.length}/{effectiveStudents.length})
              </span>
              <button
                type="button"
                onClick={() => setStudentPickerOpen((o) => !o)}
                className={`inline-flex items-center justify-between gap-2 min-w-[240px] max-w-[340px] px-3 py-2 rounded-xl text-xs font-semibold border cursor-pointer transition-colors ${
                  studentPickerOpen
                    ? 'bg-blue-50 dark:bg-blue-950/40 border-blue-400 dark:border-blue-700 text-blue-800 dark:text-blue-200'
                    : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700/70'
                }`}
              >
                <span className="inline-flex items-center gap-1.5 min-w-0">
                  <Users className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                  <span className="truncate">{studentButtonLabel}</span>
                </span>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-slate-500 shrink-0 transition-transform ${
                    studentPickerOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {studentPickerOpen && (
                <div className="absolute left-0 mt-1.5 w-80 sm:w-96 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl z-40 p-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900 dark:text-white">
                      Pilih Satu atau Lebih Murid
                    </span>
                    <button
                      type="button"
                      onClick={() => setStudentPickerOpen(false)}
                      className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                      aria-label="Tutup daftar murid"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={studentSearchQuery}
                      onChange={(e) => setStudentSearchQuery(e.target.value)}
                      placeholder="Cari nama, kelas, atau NIS..."
                      className="w-full pl-8 pr-3 py-1.5 rounded-xl text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 focus:outline-none focus:border-blue-500"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <button
                      type="button"
                      onClick={selectAllFilteredStudents}
                      className="px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 text-[11px] font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/50 cursor-pointer"
                    >
                      Pilih Semua ({filteredPickerStudents.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => resetToSingleStudent()}
                      className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                    >
                      Sisakan 1 Murid
                    </button>
                  </div>

                  <label className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-[11px] font-medium text-slate-700 dark:text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={scopeClassSheetsToSelected}
                      onChange={(e) => setScopeClassSheetsToSelected(e.target.checked)}
                      className="rounded border-slate-300 accent-blue-600"
                    />
                    <span>Filter SOP, Lamp. C &amp; Lamp. D hanya murid terpilih</span>
                  </label>

                  <div className="max-h-60 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl">
                    {filteredPickerStudents.slice(0, 80).map((st) => {
                      const isChecked = selectedStudentIds.includes(st.id);
                      const isOnlySelected = isChecked && selectedStudentIds.length === 1;
                      return (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() => toggleStudentSelection(st.id)}
                          className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-left transition-colors cursor-pointer ${
                            isChecked
                              ? 'bg-blue-50/80 dark:bg-blue-950/35'
                              : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 ${
                                isChecked
                                  ? 'bg-blue-600 border-blue-600 text-white'
                                  : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-600'
                              }`}
                            >
                              {isChecked && <Check className="w-3 h-3" />}
                            </span>
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                                {st.nama_lengkap}
                              </p>
                              <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                                Kelas {st.kelas} · NIS {st.nis || '-'}
                              </p>
                            </div>
                          </div>
                          {isOnlySelected && (
                            <span className="text-[10px] font-semibold text-slate-400 shrink-0">
                              Min. 1
                            </span>
                          )}
                        </button>
                      );
                    })}
                    {filteredPickerStudents.length > 80 && (
                      <p className="px-3 py-2 text-center text-[10px] text-slate-500 bg-slate-50 dark:bg-slate-800/40">
                        Menampilkan 80 dari {filteredPickerStudents.length} murid. Ketik di pencarian untuk menyaring lebih spesifik.
                      </p>
                    )}
                    {filteredPickerStudents.length === 0 && (
                      <p className="px-3 py-4 text-center text-xs text-slate-500">
                        Tidak ada murid yang cocok dengan pencarian.
                      </p>
                    )}
                  </div>
                  <div className="flex justify-end pt-1">
                    <button
                      type="button"
                      onClick={() => setStudentPickerOpen(false)}
                      className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-700 hover:bg-slate-800 text-white text-[11px] font-semibold cursor-pointer"
                    >
                      Tutup
                    </button>
                  </div>
                </div>
              )}
            </div>

            {(selectedDoc === 'lampiran_b' || selectedDoc === 'paket_lengkap') && (
              <div>
                <span className="block text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1">
                  Periode Evaluasi (Lampiran B)
                </span>
                <select
                  value={lampiranBPeriode}
                  onChange={(e) =>
                    setLampiranBPeriode(e.target.value as EvaluasiPeriode | 'semua')
                  }
                  className="px-3 py-2 rounded-xl text-xs font-semibold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                >
                  {visiblePeriodesMeta.map((p) => (
                    <option key={p.value} value={p.value}>
                      Lampiran B: {p.label}
                    </option>
                  ))}
                  <option value="semua">
                    Lampiran B: Rekap Aktif ({visiblePeriodesMeta.map((p) => p.shortLabel).join(', ')})
                  </option>
                </select>
              </div>
            )}

            {selectedDoc !== 'paket_lengkap' && (
              <div>
                <span className="block text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1">
                  Orientasi Kertas
                </span>
                <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                  <button
                    type="button"
                    onClick={() => setSheetOrientation(selectedDoc, 'portrait')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                      getOrientation(selectedDoc) === 'portrait'
                        ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-xs'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <RectangleVertical className="w-3.5 h-3.5" />
                    <span>Potret</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSheetOrientation(selectedDoc, 'landscape')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                      getOrientation(selectedDoc) === 'landscape'
                        ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-xs'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <RectangleHorizontal className="w-3.5 h-3.5" />
                    <span>Lanskap</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {dummyEnabled ? (
              <button
                type="button"
                onClick={disableDummyReport}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-rose-300 dark:border-rose-700 bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 text-xs font-semibold hover:bg-rose-100 dark:hover:bg-rose-900/50 cursor-pointer whitespace-nowrap"
                title="Klik untuk langsung menghilangkan data laporan dummy"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Hilangkan Data Dummy</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={enableDummyReport}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-200 text-xs font-semibold hover:bg-amber-100 dark:hover:bg-amber-900/50 cursor-pointer whitespace-nowrap"
                title="Buat laporan dummy Lampiran B–E dari awal Juli hingga sekarang (3, 6, 9, 12 bulan)"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Laporan Dummy (Jul–Skrg)</span>
              </button>
            )}

            <button
              type="button"
              onClick={toggleSettingsPanel}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer whitespace-nowrap ${
                showSettings
                  ? 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                  : 'border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/50'
              }`}
            >
              {showSettings ? (
                <PanelLeftClose className="w-4 h-4" />
              ) : (
                <PanelLeftOpen className="w-4 h-4" />
              )}
              <span>{showSettings ? 'Ciutkan Pengaturan' : 'Tampilkan Pengaturan'}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowExportStrip((v) => !v)}
              className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
              title={showExportStrip ? 'Ciutkan baris template & ekspor' : 'Tampilkan baris template & ekspor'}
            >
              {showExportStrip ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
              <span>Ekspor</span>
            </button>

            <button
              type="button"
              onClick={() => {
                const nextPos = previewPos === 'side' ? 'bottom' : 'side';
                setPreviewPos(nextPos);
                setPreviewZoom(nextPos === 'bottom' ? 0.92 : 0.72);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
            >
              {previewPos === 'side' ? (
                <Rows2 className="w-4 h-4" />
              ) : (
                <Columns2 className="w-4 h-4" />
              )}
              <span>Posisi Pratinjau: {previewPos === 'side' ? 'Di Samping' : 'Di Bawah'}</span>
            </button>

            <div className="inline-flex items-center gap-1 px-2 py-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setPreviewZoom((z) => Math.max(0.45, Number((z - 0.1).toFixed(2))))}
                aria-label="Perkecil pratinjau"
                className="p-1 rounded-lg hover:bg-white dark:hover:bg-slate-700 cursor-pointer"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <span className="text-[11px] font-mono-tabular font-semibold px-1.5 min-w-[42px] text-center">
                {Math.round(previewZoom * 100)}%
              </span>
              <button
                type="button"
                onClick={() => setPreviewZoom((z) => Math.min(1.2, Number((z + 0.1).toFixed(2))))}
                aria-label="Perbesar pratinjau"
                className="p-1 rounded-lg hover:bg-white dark:hover:bg-slate-700 cursor-pointer"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowTableGuides((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer whitespace-nowrap ${
                showTableGuides
                  ? 'border-blue-300 dark:border-blue-700 bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300'
                  : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700'
              }`}
              title="Tampilkan garis tepi & batas kolom pada semua tabel agar mudah ditarik geser"
            >
              <Table2 className="w-3.5 h-3.5" />
              <span>{showTableGuides ? 'Panduan Tabel: Aktif' : 'Atur Tabel'}</span>
            </button>

            <button
              type="button"
              onClick={() =>
                setDraft((p) => ({
                  ...p,
                  ttd_show_images: !(p.ttd_show_images !== false),
                }))
              }
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer whitespace-nowrap ${
                draft.ttd_show_images !== false
                  ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50'
                  : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
              }`}
              title="Pilih apakah gambar TTD & Stempel muncul saat mencetak atau disembunyikan"
            >
              {draft.ttd_show_images !== false ? (
                <Eye className="w-3.5 h-3.5" />
              ) : (
                <EyeOff className="w-3.5 h-3.5" />
              )}
              <span>
                {draft.ttd_show_images !== false
                  ? 'Gambar TTD & Stempel: Muncul'
                  : 'Tanpa TTD & Stempel'}
              </span>
            </button>

            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-white text-xs font-semibold cursor-pointer disabled:opacity-60 whitespace-nowrap transition-colors ${
                hasUnsavedChanges
                  ? 'bg-emerald-600 hover:bg-emerald-700 shadow-xs'
                  : 'bg-slate-900 dark:bg-slate-700 hover:bg-slate-800'
              }`}
            >
              {saving ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              <span>{hasUnsavedChanges ? 'Simpan Perubahan' : 'Simpan Format'}</span>
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              <Printer className="w-4 h-4" />
              <span>Cetak F4 (215×330mm)</span>
            </button>
          </div>
        </div>

        {/* Active Multi-Select Summary Strip */}
        {selectedStudents.length > 1 && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-[11px]">
            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
              <span className="font-bold text-slate-700 dark:text-slate-200 shrink-0">
                Murid Dicetak ({selectedStudents.length}):
              </span>
              {selectedStudents.slice(0, 6).map((st) => (
                <span
                  key={st.id}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-medium"
                >
                  <span>
                    {st.nama_lengkap} ({st.kelas})
                  </span>
                  <button
                    type="button"
                    onClick={() => toggleStudentSelection(st.id)}
                    className="text-slate-400 hover:text-rose-600 cursor-pointer"
                    title={`Hapus ${st.nama_lengkap} dari pilihan`}
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
              {selectedStudents.length > 6 && (
                <span className="font-semibold text-slate-500 dark:text-slate-400">
                  +{selectedStudents.length - 6} murid lainnya
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                <button
                  type="button"
                  onClick={() => setMultiStudentOrder('berkas_per_orang')}
                  className={`px-2 py-0.5 rounded-md text-[10.5px] font-semibold cursor-pointer ${
                    multiStudentOrder === 'berkas_per_orang'
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                  title="Selesaikan Lampiran A, B, E untuk 1 orang dulu baru ganti ke orang berikutnya"
                >
                  Per Berkas (A–B–E / Orang)
                </button>
                <button
                  type="button"
                  onClick={() => setMultiStudentOrder('paket_per_orang')}
                  className={`px-2 py-0.5 rounded-md text-[10.5px] font-semibold cursor-pointer ${
                    multiStudentOrder === 'paket_per_orang'
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                  title="Cetak 1 paket lengkap (Sampul s.d. Lampiran E) untuk 1 orang dulu baru ganti ke orang berikutnya"
                >
                  Paket Lengkap / Orang
                </button>
              </div>

              <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={scopeClassSheetsToSelected}
                  onChange={(e) => setScopeClassSheetsToSelected(e.target.checked)}
                  className="rounded border-slate-300 accent-blue-600"
                />
                <span>Filter Lamp. C &amp; D</span>
              </label>
              <button
                type="button"
                onClick={() => resetToSingleStudent()}
                className="px-2 py-0.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                Reset 1 Murid
              </button>
            </div>
          </div>
        )}

        {/* Dummy Report Date & Quick Removal Bar */}
        {dummyEnabled && (
          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-amber-200/80 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 -mx-1 px-3 py-2.5 rounded-xl">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-900 dark:text-amber-200">
                <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                <span>
                  Dummy Aktif: {dummyBundle?.activeMonths ?? 6} Bulan (Sesi 1–
                  {dummyBundle?.sessionDates.length ?? 6})
                </span>
              </span>

              <div className="inline-flex flex-wrap items-center gap-1 p-0.5 rounded-lg bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800">
                {([3, 6, 9, 12] as DummyDurationMonths[]).map((m) => {
                  const isActive =
                    dummySpanMode === `${m}_months` ||
                    (m === 12 && dummySpanMode === 'full_12_months') ||
                    (dummySpanMode === 'to_end_date' && dummyBundle?.activeMonths === m);
                  return (
                    <button
                      key={m}
                      type="button"
                      onClick={() => applyDummyDurationPreset(m)}
                      className={`px-2 py-0.5 rounded-md text-[11px] font-semibold cursor-pointer ${
                        isActive
                          ? 'bg-amber-600 text-white'
                          : 'text-slate-600 dark:text-slate-300 hover:bg-amber-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      {m} Bln
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => setDummySpanMode('to_end_date')}
                  className={`px-2 py-0.5 rounded-md text-[11px] font-semibold cursor-pointer ${
                    dummySpanMode === 'to_end_date'
                      ? 'bg-slate-800 text-white dark:bg-slate-700'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  Sesuai Tgl
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <label className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                  Mulai:
                </label>
                <input
                  type="date"
                  value={dummyStartDate}
                  onChange={(e) => {
                    if (e.target.value) setDummyStartDate(e.target.value);
                  }}
                  className="px-2 py-1 rounded-lg text-[11px] font-semibold bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700"
                />
                <button
                  type="button"
                  onClick={() => {
                    setDummyStartDate(getDefaultJulyStartDate());
                    setDummyEndDate(getTodayIsoDate());
                    setDummySpanMode('to_end_date');
                  }}
                  className="px-2 py-1 rounded-lg text-[11px] font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  title="Set mulai Awal Juli tahun ajaran berjalan hingga hari ini"
                >
                  Awal Juli–Skrg
                </button>
              </div>

              {dummySpanMode === 'to_end_date' && (
                <div className="flex items-center gap-1.5">
                  <label className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                    Hingga:
                  </label>
                  <input
                    type="date"
                    value={dummyEndDate}
                    onChange={(e) => {
                      if (e.target.value) setDummyEndDate(e.target.value);
                    }}
                    className="px-2 py-1 rounded-lg text-[11px] font-semibold bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700"
                  />
                </div>
              )}

              <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={dummyIncludeClassmates}
                  onChange={(e) => setDummyIncludeClassmates(e.target.checked)}
                  className="rounded border-slate-300 accent-amber-600"
                />
                <span>Daftar Kelas (Min. 3 Murid)</span>
              </label>
            </div>

            <button
              type="button"
              onClick={disableDummyReport}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold cursor-pointer shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Hilangkan Data Dummy</span>
            </button>
          </div>
        )}

        {/* Export / Import / Template Strip */}
        {showExportStrip && (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                exportPrintReportXls(
                  {
                    config: draft,
                    selectedDoc,
                    students: classStudentsForSheets,
                    activeStudent,
                    selectedStudents,
                    logs: classLogsForSheets,
                    lampiranBPeriode,
                    visiblePeriodes:
                      dummyEnabled && dummyBundle ? dummyBundle.includedPeriodes : undefined,
                    activeSessionCount:
                      dummyEnabled && dummyBundle ? dummyBundle.sessionDates.length : undefined,
                    currentUser: primaryReportUser,
                    guruBundles: exportGuruBundles,
                  },
                  true
                )
              }
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-emerald-600" />
              <span>Template XLS</span>
            </button>
            <button
              type="button"
              onClick={() => downloadPrintTemplateWord(draft)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-blue-600" />
              <span>Template Word</span>
            </button>

            <label className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-700 text-white text-[11px] font-semibold cursor-pointer hover:bg-slate-800">
              {importingPrint ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Upload className="w-3.5 h-3.5" />
              )}
              <span>Import XLS / Word</span>
              <input
                ref={printImportInputRef}
                type="file"
                accept=".xlsx,.xls,.csv,.docx"
                className="hidden"
                onChange={(e) => handleImportPrintFile(e.target.files?.[0])}
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                exportPrintReportXls(
                  {
                    config: draft,
                    selectedDoc,
                    students: classStudentsForSheets,
                    activeStudent,
                    selectedStudents,
                    logs: classLogsForSheets,
                    lampiranBPeriode,
                    visiblePeriodes:
                      dummyEnabled && dummyBundle ? dummyBundle.includedPeriodes : undefined,
                    activeSessionCount:
                      dummyEnabled && dummyBundle ? dummyBundle.sessionDates.length : undefined,
                    dummyMeta:
                      dummyEnabled && dummyBundle
                        ? {
                            startDate: dummyStartDate,
                            effectiveEndDate: dummyBundle.effectiveEndDate,
                            activeMonths: dummyBundle.activeMonths,
                            periodRanges: dummyBundle.periodRanges,
                            sessionDates: dummyBundle.sessionDates,
                          }
                        : null,
                    currentUser: primaryReportUser,
                    guruBundles: exportGuruBundles,
                  },
                  false
                )
              }
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Ekspor XLS</span>
            </button>
            <button
              type="button"
              disabled={exportingType !== null}
              onClick={async () => {
                setExportingType('pdf');
                setPrintError('');
                try {
                  await exportPrintDocToPdf({
                    config: draft,
                    selectedDoc,
                    students: classStudentsForSheets,
                    activeStudent,
                    selectedStudents,
                    multiStudentOrder,
                    logs: classLogsForSheets,
                    lampiranBPeriode,
                    visiblePeriodes:
                      dummyEnabled && dummyBundle ? dummyBundle.includedPeriodes : undefined,
                    activeSessionCount:
                      dummyEnabled && dummyBundle ? dummyBundle.sessionDates.length : undefined,
                    dummyMeta:
                      dummyEnabled && dummyBundle
                        ? {
                            startDate: dummyStartDate,
                            effectiveEndDate: dummyBundle.effectiveEndDate,
                            activeMonths: dummyBundle.activeMonths,
                            periodRanges: dummyBundle.periodRanges,
                            sessionDates: dummyBundle.sessionDates,
                          }
                        : null,
                    currentUser: primaryReportUser,
                    guruBundles: exportGuruBundles,
                  });
                } catch (err) {
                  setPrintError(
                    err instanceof Error ? err.message : 'Gagal mengekspor dokumen PDF.'
                  );
                } finally {
                  setExportingType(null);
                }
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 text-[11px] font-semibold cursor-pointer disabled:opacity-60"
            >
              {exportingType === 'pdf' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FileText className="w-3.5 h-3.5" />
              )}
              <span>{exportingType === 'pdf' ? 'Memproses PDF...' : 'Ekspor PDF'}</span>
            </button>
            <button
              type="button"
              disabled={exportingType !== null}
              onClick={async () => {
                setExportingType('word');
                setPrintError('');
                try {
                  await exportPrintDocToWord({
                    config: draft,
                    selectedDoc,
                    students: classStudentsForSheets,
                    activeStudent,
                    selectedStudents,
                    multiStudentOrder,
                    logs: classLogsForSheets,
                    lampiranBPeriode,
                    visiblePeriodes:
                      dummyEnabled && dummyBundle ? dummyBundle.includedPeriodes : undefined,
                    activeSessionCount:
                      dummyEnabled && dummyBundle ? dummyBundle.sessionDates.length : undefined,
                    dummyMeta:
                      dummyEnabled && dummyBundle
                        ? {
                            startDate: dummyStartDate,
                            effectiveEndDate: dummyBundle.effectiveEndDate,
                            activeMonths: dummyBundle.activeMonths,
                            periodRanges: dummyBundle.periodRanges,
                            sessionDates: dummyBundle.sessionDates,
                          }
                        : null,
                    currentUser: primaryReportUser,
                    guruBundles: exportGuruBundles,
                  });
                } catch (err) {
                  setPrintError(
                    err instanceof Error ? err.message : 'Gagal mengekspor dokumen Word.'
                  );
                } finally {
                  setExportingType(null);
                }
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 text-[11px] font-semibold cursor-pointer disabled:opacity-60"
            >
              {exportingType === 'word' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FileType2 className="w-3.5 h-3.5" />
              )}
              <span>{exportingType === 'word' ? 'Memproses Word...' : 'Ekspor Word'}</span>
            </button>
          </div>
        </div>
        )}
      </div>

      {savedNotice && (
        <div className="no-print px-4 py-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-700 dark:text-emerald-300 font-medium">
          {savedNotice}
        </div>
      )}
      {printError && (
        <div className="no-print px-4 py-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 font-medium">
          {printError}
        </div>
      )}

      {/* Split / Stacked Workspace */}
      <div
        className={`print-workspace-grid grid gap-6 ${
          showSettings && previewPos === 'side'
            ? 'grid-cols-1 xl:grid-cols-12 items-start'
            : 'grid-cols-1'
        }`}
      >
        {!showSettings ? (
          <div className="no-print flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="inline-flex items-center justify-center w-8 h-8 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 shrink-0">
                <SlidersHorizontal className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                  Pengaturan Laporan &amp; Kop Surat (Diciutkan)
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {draft.nama_sekolah || '-'} · {resolvePrintTempatTanggal(draft)} ·{' '}
                  {FONT_OPTIONS.find((f) => f.value === normalizeFontChoice(draft.doc_font))?.label ??
                    'Times New Roman'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={toggleSettingsPanel}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer shrink-0"
            >
              <PanelLeftOpen className="w-3.5 h-3.5" />
              <span>Buka Pengaturan</span>
            </button>
          </div>
        ) : (
          <div
            className={`no-print bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3 ${
              previewPos === 'side'
                ? 'xl:col-span-5 xl:max-h-[calc(100vh-170px)] xl:overflow-y-auto'
                : ''
            }`}
          >
            {/* Panel Header & Quick Collapse Controls */}
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-blue-600" />
                <span className="text-xs font-bold text-slate-900 dark:text-white">
                  Pengaturan Laporan &amp; Kop F4
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setAllSections(false)}
                  className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
                >
                  Ciutkan Semua
                </button>
                <button
                  type="button"
                  onClick={() => setAllSections(true)}
                  className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
                >
                  Buka Semua
                </button>
                <button
                  type="button"
                  onClick={toggleSettingsPanel}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-900 dark:bg-slate-700 text-white text-[11px] font-semibold hover:bg-slate-800 cursor-pointer"
                  title="Ciutkan seluruh panel pengaturan"
                >
                  <PanelLeftClose className="w-3 h-3" />
                  <span>Ciutkan Panel</span>
                </button>
              </div>
            </div>

            {/* Quick Branding Recovery Banner when print_config fell back to default */}
            {hasAppBrandingMismatch && (
              <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 space-y-2">
                <p className="text-[11px] font-semibold text-amber-900 dark:text-amber-200 leading-relaxed">
                  Pengaturan cetak saat ini memakai bawaan contoh ({draft.nama_sekolah}), sedangkan
                  identitas sekolah tersimpan adalah{' '}
                  <strong>{appConfig?.school_name || DEFAULT_APP_CONFIG.school_name}</strong>.
                </p>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => applyAppBrandingToPrint(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold cursor-pointer disabled:opacity-60"
                >
                  {saving ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" />
                  )}
                  <span>Pulihkan Logo &amp; Nama Sekolah</span>
                </button>
              </div>
            )}

            {/* 1. Identitas Dokumen */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
              <button
                type="button"
                onClick={() => toggleSection('identitas')}
                className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 bg-slate-50/70 dark:bg-slate-800/40 hover:bg-slate-100/80 dark:hover:bg-slate-800/70 text-left cursor-pointer"
              >
                <div className="min-w-0">
                  <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                    Identitas Dokumen &amp; Tahun Ajaran
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {draft.nama_sekolah || '-'} · TA {draft.tahun_ajaran || '-'} ·{' '}
                    {resolvePrintTempatTanggal(draft)}
                  </p>
                </div>
                {openSections.identitas ? (
                  <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
                )}
              </button>
              {openSections.identitas && (
                <div className="p-3.5 space-y-3 border-t border-slate-200 dark:border-slate-800">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold mb-1">Nama Sekolah</label>
                      <input
                        type="text"
                        value={draft.nama_sekolah}
                        onChange={(e) => setDraft({ ...draft, nama_sekolah: e.target.value })}
                        className="w-full px-3 py-1.5 rounded-lg text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold mb-1">Tahun Ajaran</label>
                      <input
                        type="text"
                        value={draft.tahun_ajaran}
                        onChange={(e) => setDraft({ ...draft, tahun_ajaran: e.target.value })}
                        className="w-full px-3 py-1.5 rounded-lg text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold mb-1">Nama Guru Wali</label>
                      <input
                        type="text"
                        value={draft.nama_guru_wali}
                        onChange={(e) => setDraft({ ...draft, nama_guru_wali: e.target.value })}
                        className="w-full px-3 py-1.5 rounded-lg text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold mb-1">NIP Guru Wali</label>
                      <input
                        type="text"
                        value={draft.nip_guru_wali}
                        onChange={(e) => setDraft({ ...draft, nip_guru_wali: e.target.value })}
                        className="w-full px-3 py-1.5 rounded-lg text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                      />
                    </div>
                  </div>

                  {/* Tanggal Cetak Otomatis / Manual */}
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-800 dark:text-slate-100">
                        <Calendar className="w-3.5 h-3.5 text-blue-600" />
                        <span>Tanggal Cetak Dokumen</span>
                      </span>
                      <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                        <button
                          type="button"
                          onClick={() => setDraft({ ...draft, tanggal_cetak_mode: 'auto' })}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                            (draft.tanggal_cetak_mode ?? 'auto') === 'auto'
                              ? 'bg-blue-600 text-white'
                              : 'text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          Otomatis Hari Ini
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setDraft({
                              ...draft,
                              tanggal_cetak_mode: 'manual',
                              tempat_tanggal:
                                draft.tempat_tanggal || resolvePrintTempatTanggal(draft),
                            })
                          }
                          className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                            draft.tanggal_cetak_mode === 'manual'
                              ? 'bg-blue-600 text-white'
                              : 'text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          Atur Manual
                        </button>
                      </div>
                    </div>

                    {(draft.tanggal_cetak_mode ?? 'auto') === 'auto' ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-end">
                        <div>
                          <label className="block text-[11px] font-semibold mb-1">
                            Kota / Tempat Cetak
                          </label>
                          <input
                            type="text"
                            value={
                              draft.kota_cetak !== undefined
                                ? draft.kota_cetak
                                : extractKotaCetak(draft.tempat_tanggal)
                            }
                            onChange={(e) =>
                              setDraft({ ...draft, kota_cetak: e.target.value })
                            }
                            placeholder="Contoh: Jakarta"
                            className="w-full px-3 py-1.5 rounded-lg text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                          />
                        </div>
                        <div className="px-3 py-1.5 rounded-lg bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-[11px] font-semibold text-blue-800 dark:text-blue-200">
                          Tampil saat cetak: {resolvePrintTempatTanggal(draft)}
                        </div>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end">
                        <div className="sm:col-span-2">
                          <label className="block text-[11px] font-semibold mb-1">
                            Tempat &amp; Tanggal Cetak Manual
                          </label>
                          <input
                            type="text"
                            value={draft.tempat_tanggal}
                            onChange={(e) =>
                              setDraft({ ...draft, tempat_tanggal: e.target.value })
                            }
                            placeholder="Contoh: Jakarta, 24 November 2026"
                            className="w-full px-3 py-1.5 rounded-lg text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold mb-1">
                            Pilih Tanggal
                          </label>
                          <input
                            type="date"
                            onChange={(e) => {
                              if (!e.target.value) return;
                              const picked = new Date(`${e.target.value}T00:00:00`);
                              if (Number.isNaN(picked.getTime())) return;
                              const kota =
                                draft.kota_cetak?.trim() ||
                                extractKotaCetak(draft.tempat_tanggal);
                              const formatted = formatTanggalIndonesia(picked);
                              setDraft({
                                ...draft,
                                tempat_tanggal: kota ? `${kota}, ${formatted}` : formatted,
                              });
                            }}
                            className="w-full px-2.5 py-1.5 rounded-lg text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* 1B. Pengaturan Sampul / Cover Laporan (Bebas Atur) */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
              <button
                type="button"
                onClick={() => toggleSection('sampul')}
                className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 bg-slate-50/70 dark:bg-slate-800/40 hover:bg-slate-100/80 dark:hover:bg-slate-800/70 text-left cursor-pointer"
              >
                <div className="min-w-0">
                  <h3 className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <BookOpen className="w-3.5 h-3.5 text-purple-600 shrink-0" />
                    <span>Desain &amp; Isi Sampul Laporan (Bebas Atur)</span>
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {currentCover.style === 'modern_ornament' ? 'Modern Dekoratif' : 'Klasik Resmi'} ·{' '}
                    {currentCover.title_top} {currentCover.title_main}
                  </p>
                </div>
                {openSections.sampul ? (
                  <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
                )}
              </button>
              {openSections.sampul && (
                <div className="p-3.5 space-y-3.5 border-t border-slate-200 dark:border-slate-800">
                  {/* Gaya Sampul & Reset */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                      <button
                        type="button"
                        onClick={() => updateCover({ style: 'modern_ornament' })}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                          currentCover.style === 'modern_ornament'
                            ? 'bg-purple-600 text-white'
                            : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        Modern Dekoratif
                      </button>
                      <button
                        type="button"
                        onClick={() => updateCover({ style: 'classic_formal' })}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                          currentCover.style === 'classic_formal'
                            ? 'bg-blue-600 text-white'
                            : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        Klasik Resmi
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => updateCover({ ...DEFAULT_COVER_CONFIG })}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
                      title="Kembalikan pengaturan sampul ke bawaan"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Reset Sampul</span>
                    </button>
                  </div>

                  {/* Preset Warna & Palet Bebas */}
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-slate-800 dark:text-slate-100">
                        Tema &amp; Warna Sampul
                      </span>
                      <div className="flex flex-wrap items-center gap-1">
                        {COVER_COLOR_PRESETS.map((preset) => (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() =>
                              updateCover({
                                accent_color: preset.accent,
                                secondary_color: preset.secondary,
                                badge_bg_color: preset.pillBg,
                                badge_text_color: preset.pillText,
                                title_color: preset.titleColor,
                              })
                            }
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[10px] font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            title={`Terapkan tema ${preset.label}`}
                          >
                            <span
                              className="w-2.5 h-2.5 rounded-full border border-black/10"
                              style={{ backgroundColor: preset.accent }}
                            />
                            <span>{preset.label}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {[
                        { key: 'accent_color', label: 'Aksen Utama' },
                        { key: 'secondary_color', label: 'Aksen Emas/2' },
                        { key: 'badge_bg_color', label: 'Latar Nama' },
                        { key: 'badge_text_color', label: 'Teks Nama' },
                        { key: 'title_color', label: 'Teks Judul' },
                      ].map((item) => {
                        const fieldKey = item.key as
                          | 'accent_color'
                          | 'secondary_color'
                          | 'badge_bg_color'
                          | 'badge_text_color'
                          | 'title_color';
                        return (
                          <label
                            key={item.key}
                            className="flex items-center justify-between gap-1.5 px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[10.5px] font-semibold cursor-pointer"
                          >
                            <span className="truncate">{item.label}</span>
                            <input
                              type="color"
                              value={currentCover[fieldKey]}
                              onChange={(e) => updateCover({ [fieldKey]: e.target.value })}
                              className="w-6 h-5 rounded border-0 bg-transparent cursor-pointer p-0 shrink-0"
                            />
                          </label>
                        );
                      })}
                    </div>
                  </div>

                  {/* Font, Logo & Ornamen */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-semibold mb-1">Font Sampul</label>
                      <select
                        value={currentCover.font_family}
                        onChange={(e) =>
                          updateCover({ font_family: e.target.value as CoverFontChoice })
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                      >
                        {COVER_FONT_OPTIONS.map((f) => (
                          <option key={f.value} value={f.value}>
                            {f.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold mb-1">Susunan Logo Atas</label>
                      <select
                        value={currentCover.show_logos ? currentCover.logo_layout : 'hidden'}
                        onChange={(e) => {
                          const v = e.target.value;
                          if (v === 'hidden') {
                            updateCover({ show_logos: false });
                          } else {
                            updateCover({
                              show_logos: true,
                              logo_layout: v as 'dual_center' | 'left_only' | 'right_only',
                            });
                          }
                        }}
                        className="w-full px-2.5 py-1.5 rounded-lg text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                      >
                        <option value="dual_center">2 Logo Sejajar (Kiri &amp; Kanan)</option>
                        <option value="left_only">Logo Kiri Saja</option>
                        <option value="right_only">Logo Kanan Saja</option>
                        <option value="hidden">Sembunyikan Logo</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    <div>
                      <div className="flex justify-between text-[10.5px] font-semibold mb-0.5">
                        <span>Ukuran Logo</span>
                        <span className="font-mono-tabular">{currentCover.logo_size}px</span>
                      </div>
                      <input
                        type="range"
                        min={36}
                        max={160}
                        step={2}
                        value={currentCover.logo_size}
                        onChange={(e) => updateCover({ logo_size: Number(e.target.value) })}
                        className="w-full accent-purple-600 cursor-pointer"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between text-[10.5px] font-semibold mb-0.5">
                        <span>Jarak 2 Logo</span>
                        <span className="font-mono-tabular">{currentCover.logo_gap}px</span>
                      </div>
                      <input
                        type="range"
                        min={4}
                        max={72}
                        step={2}
                        value={currentCover.logo_gap}
                        onChange={(e) => updateCover({ logo_gap: Number(e.target.value) })}
                        className="w-full accent-purple-600 cursor-pointer"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between text-[10.5px] font-semibold mb-0.5">
                        <span>Margin Atas</span>
                        <span className="font-mono-tabular">{currentCover.top_padding_mm}mm</span>
                      </div>
                      <input
                        type="range"
                        min={6}
                        max={45}
                        step={1}
                        value={currentCover.top_padding_mm}
                        onChange={(e) => updateCover({ top_padding_mm: Number(e.target.value) })}
                        className="w-full accent-purple-600 cursor-pointer"
                      />
                    </div>
                  </div>

                  {/* Judul Utama & Subjudul */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-semibold mb-1">
                        Judul Baris 1 (Atas)
                      </label>
                      <input
                        type="text"
                        value={currentCover.title_top}
                        onChange={(e) => updateCover({ title_top: e.target.value })}
                        placeholder="BUKU JURNAL"
                        className="w-full px-2.5 py-1.5 rounded-lg text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold mb-1">Ukuran (pt)</label>
                      <input
                        type="number"
                        min={12}
                        max={60}
                        value={currentCover.title_top_size}
                        onChange={(e) =>
                          updateCover({ title_top_size: Number(e.target.value) || 36 })
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg text-xs font-mono-tabular bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-semibold mb-1">
                        Judul Baris 2 (Utama)
                      </label>
                      <input
                        type="text"
                        value={currentCover.title_main}
                        onChange={(e) => updateCover({ title_main: e.target.value })}
                        placeholder="GURU WALI"
                        className="w-full px-2.5 py-1.5 rounded-lg text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold mb-1">Ukuran (pt)</label>
                      <input
                        type="number"
                        min={16}
                        max={72}
                        value={currentCover.title_main_size}
                        onChange={(e) =>
                          updateCover({ title_main_size: Number(e.target.value) || 48 })
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg text-xs font-mono-tabular bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-semibold mb-1">Subjudul</label>
                      <input
                        type="text"
                        value={currentCover.subtitle_line1}
                        onChange={(e) => updateCover({ subtitle_line1: e.target.value })}
                        placeholder="REFLEKSI DAN PENDAMPINGAN"
                        className="w-full px-2.5 py-1.5 rounded-lg text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold mb-1">Ukuran (pt)</label>
                      <input
                        type="number"
                        min={9}
                        max={32}
                        value={currentCover.subtitle_size}
                        onChange={(e) =>
                          updateCover({ subtitle_size: Number(e.target.value) || 16 })
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg text-xs font-mono-tabular bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                      />
                    </div>
                  </div>

                  {/* Baris Tahun Ajaran Sampul */}
                  <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-bold">Tahun Ajaran di Sampul</span>
                      <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                        <button
                          type="button"
                          onClick={() => updateCover({ year_mode: 'auto' })}
                          className={`px-2 py-0.5 rounded text-[10.5px] font-semibold cursor-pointer ${
                            currentCover.year_mode === 'auto'
                              ? 'bg-purple-600 text-white'
                              : 'text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          Ikuti Tahun Ajaran
                        </button>
                        <button
                          type="button"
                          onClick={() => updateCover({ year_mode: 'manual' })}
                          className={`px-2 py-0.5 rounded text-[10.5px] font-semibold cursor-pointer ${
                            currentCover.year_mode === 'manual'
                              ? 'bg-purple-600 text-white'
                              : 'text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          Tulis Manual
                        </button>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <div className="sm:col-span-2">
                        {currentCover.year_mode === 'manual' ? (
                          <input
                            type="text"
                            value={currentCover.year_text}
                            onChange={(e) => updateCover({ year_text: e.target.value })}
                            placeholder="Tahun Ajaran 2026–2027"
                            className="w-full px-2.5 py-1.5 rounded-lg text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                          />
                        ) : (
                          <div className="px-2.5 py-1.5 rounded-lg text-xs bg-purple-50 dark:bg-purple-950/40 border border-purple-200 dark:border-purple-800 text-purple-800 dark:text-purple-200 font-semibold">
                            Tahun Ajaran {(draft.tahun_ajaran || '').replace(/\s*\/\s*/g, '–')}
                          </div>
                        )}
                      </div>
                      <input
                        type="number"
                        min={9}
                        max={32}
                        value={currentCover.year_size}
                        onChange={(e) => updateCover({ year_size: Number(e.target.value) || 17 })}
                        title="Ukuran huruf tahun ajaran (pt)"
                        className="w-full px-2.5 py-1.5 rounded-lg text-xs font-mono-tabular bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                      />
                    </div>
                  </div>

                  {/* Pill Nama Guru Wali / Penyusun */}
                  <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-bold">Label Nama (Pill Tengah)</span>
                      <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                        {[
                          { id: 'auto_user', label: 'Otomatis Akun' },
                          { id: 'manual', label: 'Manual' },
                          { id: 'hidden', label: 'Sembunyi' },
                        ].map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() =>
                              updateCover({
                                badge_mode: m.id as 'auto_user' | 'manual' | 'hidden',
                              })
                            }
                            className={`px-2 py-0.5 rounded text-[10.5px] font-semibold cursor-pointer ${
                              currentCover.badge_mode === m.id
                                ? 'bg-purple-600 text-white'
                                : 'text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {m.label}
                          </button>
                        ))}
                      </div>
                    </div>
                    {currentCover.badge_mode !== 'hidden' && (
                      <div className="space-y-2">
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <div className="sm:col-span-2 space-y-1.5">
                            {currentCover.badge_mode === 'manual' ? (
                              <input
                                type="text"
                                value={currentCover.badge_text}
                                onChange={(e) => updateCover({ badge_text: e.target.value })}
                                placeholder="Nama Guru Wali / Penyusun..."
                                className="w-full px-2.5 py-1.5 rounded-lg text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                              />
                            ) : (
                              <div className="px-2.5 py-1.5 rounded-lg text-xs bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 font-semibold truncate">
                                {isPerGuruMode && selectedGurus.length > 1
                                  ? `Mengikuti ${selectedGurus.length} Guru Wali terpilih`
                                  : primaryReportUser?.nama || draft.nama_guru_wali || '-'}
                              </div>
                            )}
                            <input
                              type="text"
                              value={currentCover.badge_subtext}
                              onChange={(e) => updateCover({ badge_subtext: e.target.value })}
                              placeholder="Baris tambahan opsional di dalam pill (mis. NIP / Kelas)..."
                              className="w-full px-2.5 py-1 rounded-lg text-[11px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                              Ukuran (pt)
                            </label>
                            <input
                              type="number"
                              min={10}
                              max={32}
                              value={currentCover.badge_size}
                              onChange={(e) =>
                                updateCover({ badge_size: Number(e.target.value) || 17 })
                              }
                              className="w-full px-2.5 py-1.5 rounded-lg text-xs font-mono-tabular bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                            />
                          </div>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10.5px] font-semibold text-slate-600 dark:text-slate-300">
                            Lebar Pill Nama
                          </span>
                          <div className="flex items-center gap-2">
                            <input
                              type="range"
                              min={25}
                              max={96}
                              step={1}
                              value={currentCover.badge_width ?? 76}
                              onChange={(e) =>
                                updateCover({ badge_width: Number(e.target.value) })
                              }
                              className="w-28 accent-purple-600 cursor-pointer"
                            />
                            <span className="text-[11px] font-mono-tabular w-9 text-right">
                              {currentCover.badge_width ?? 76}%
                            </span>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Toggles: Garis Pembatas, Ornamen Sudut, Info Murid */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <label className="flex items-center gap-2 px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 text-[11px] font-semibold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={currentCover.show_divider}
                        onChange={(e) => updateCover({ show_divider: e.target.checked })}
                        className="rounded accent-purple-600"
                      />
                      <span>Garis Pembatas</span>
                    </label>
                    <label className="flex items-center gap-2 px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 text-[11px] font-semibold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={currentCover.show_decorations}
                        onChange={(e) => updateCover({ show_decorations: e.target.checked })}
                        className="rounded accent-purple-600"
                      />
                      <span>Ornamen Sudut</span>
                    </label>
                    <label className="flex items-center gap-2 px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 text-[11px] font-semibold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={currentCover.show_student_meta}
                        onChange={(e) => updateCover({ show_student_meta: e.target.checked })}
                        className="rounded accent-purple-600"
                      />
                      <span>Info Murid</span>
                    </label>
                  </div>

                  {currentCover.show_divider && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <div className="flex justify-between text-[10.5px] font-semibold mb-0.5">
                          <span>Lebar Garis Pembatas</span>
                          <span className="font-mono-tabular">{currentCover.divider_width}px</span>
                        </div>
                        <input
                          type="range"
                          min={30}
                          max={540}
                          step={5}
                          value={currentCover.divider_width}
                          onChange={(e) => updateCover({ divider_width: Number(e.target.value) })}
                          className="w-full accent-purple-600 cursor-pointer"
                        />
                      </div>
                      <div>
                        <div className="flex justify-between text-[10.5px] font-semibold mb-0.5">
                          <span>Tebal Garis Pembatas</span>
                          <span className="font-mono-tabular">
                            {currentCover.divider_height ?? 5}px
                          </span>
                        </div>
                        <input
                          type="range"
                          min={2}
                          max={14}
                          step={1}
                          value={currentCover.divider_height ?? 5}
                          onChange={(e) => updateCover({ divider_height: Number(e.target.value) })}
                          className="w-full accent-purple-600 cursor-pointer"
                        />
                      </div>
                    </div>
                  )}

                  {/* Footer Lembaga & Alamat Bawah */}
                  <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-bold">Teks Instansi &amp; Alamat Bawah</span>
                      <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                        <button
                          type="button"
                          onClick={() => updateCover({ footer_mode: 'from_kop' })}
                          className={`px-2 py-0.5 rounded text-[10.5px] font-semibold cursor-pointer ${
                            currentCover.footer_mode === 'from_kop'
                              ? 'bg-purple-600 text-white'
                              : 'text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          Ikuti Kop Surat
                        </button>
                        <button
                          type="button"
                          onClick={() => updateCover({ footer_mode: 'manual' })}
                          className={`px-2 py-0.5 rounded text-[10.5px] font-semibold cursor-pointer ${
                            currentCover.footer_mode === 'manual'
                              ? 'bg-purple-600 text-white'
                              : 'text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          Atur Bebas
                        </button>
                      </div>
                    </div>

                    {currentCover.footer_mode === 'from_kop' ? (
                      <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] text-slate-600 dark:text-slate-300">
                        <span>Mengambil otomatis 5 baris teratas dari Kop Surat.</span>
                        <button
                          type="button"
                          onClick={copyKopToCoverFooter}
                          className="px-2 py-0.5 rounded bg-purple-50 dark:bg-purple-950/50 border border-purple-200 dark:border-purple-800 text-purple-700 dark:text-purple-300 font-semibold cursor-pointer"
                        >
                          Salin &amp; Edit Bebas
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        <textarea
                          rows={5}
                          value={(currentCover.footer_lines || []).join('\n')}
                          onChange={(e) =>
                            updateCover({
                              footer_lines: e.target.value.split('\n').slice(0, 10),
                            })
                          }
                          placeholder={'PEMERINTAH PROVINSI...\nDINAS PENDIDIKAN\nNAMA SEKOLAH\nAlamat...\nKontak...'}
                          className="w-full px-2.5 py-1.5 rounded-lg text-[11px] leading-relaxed bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                        />
                        <p className="text-[10px] text-slate-500">
                          Satu baris per enter. Baris 1–3 tampil tebal (instansi &amp; sekolah), baris berikutnya alamat/kontak.
                        </p>
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10.5px] font-semibold text-slate-600 dark:text-slate-300">
                          Ukuran Teks Bawah
                        </span>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="range"
                            min={8}
                            max={16}
                            step={1}
                            value={currentCover.footer_size}
                            onChange={(e) => updateCover({ footer_size: Number(e.target.value) })}
                            className="w-20 accent-purple-600 cursor-pointer"
                          />
                          <span className="text-[11px] font-mono-tabular w-8 text-right">
                            {currentCover.footer_size}pt
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10.5px] font-semibold text-slate-600 dark:text-slate-300">
                          Lebar Blok Bawah
                        </span>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="range"
                            min={30}
                            max={96}
                            step={1}
                            value={currentCover.footer_width ?? 86}
                            onChange={(e) => updateCover({ footer_width: Number(e.target.value) })}
                            className="w-20 accent-purple-600 cursor-pointer"
                          />
                          <span className="text-[11px] font-mono-tabular w-8 text-right">
                            {currentCover.footer_width ?? 86}%
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Panel Kontrol Posisi, Skala & Rotasi Bebas Semua Elemen */}
                  <div className="p-2.5 rounded-xl bg-purple-50/70 dark:bg-purple-950/20 border border-purple-200 dark:border-purple-800/70 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="text-[11px] font-bold text-purple-900 dark:text-purple-200 flex items-center gap-1.5">
                          <Move className="w-3.5 h-3.5 text-purple-600" />
                          <span>Posisi &amp; Ukuran Bebas Elemen (Geser X / Y)</span>
                        </span>
                        <p className="text-[10px] text-purple-700/80 dark:text-purple-300/80">
                          Pilih elemen di bawah atau langsung seret pada pratinjau kertas sampul.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setCoverDragMode((v) => !v)}
                        className={`px-2 py-1 rounded-lg text-[10.5px] font-bold cursor-pointer ${
                          coverDragMode
                            ? 'bg-purple-600 text-white'
                            : 'bg-white dark:bg-slate-900 border border-purple-200 dark:border-purple-700 text-purple-700 dark:text-purple-300'
                        }`}
                      >
                        Drag Kanvas: {coverDragMode ? 'ON' : 'OFF'}
                      </button>
                    </div>

                    <div className="flex flex-wrap gap-1">
                      {COVER_ELEMENT_META.map((item) => {
                        const activeKey = selectedCoverEl ?? 'logos';
                        const isSel = activeKey === item.key;
                        const t = getCoverElTransform(item.key);
                        const isMoved =
                          t.x !== 0 ||
                          t.y !== 0 ||
                          Math.abs((t.scale ?? 1) - 1) > 0.005 ||
                          (t.rotate ?? 0) !== 0;
                        return (
                          <button
                            key={item.key}
                            type="button"
                            onClick={() => setSelectedCoverEl(item.key)}
                            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10.5px] font-semibold border cursor-pointer transition-colors ${
                              isSel
                                ? 'bg-purple-600 text-white border-purple-600'
                                : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-purple-400'
                            }`}
                          >
                            <span>{item.label}</span>
                            {isMoved && (
                              <span
                                className={`w-1.5 h-1.5 rounded-full ${
                                  isSel ? 'bg-amber-300' : 'bg-purple-500'
                                }`}
                              />
                            )}
                          </button>
                        );
                      })}
                    </div>

                    {(() => {
                      const activeKey: CoverElementKey = selectedCoverEl ?? 'logos';
                      const activeMeta =
                        COVER_ELEMENT_META.find((m) => m.key === activeKey) ??
                        COVER_ELEMENT_META[0];
                      const activeT = getCoverElTransform(activeKey);
                      const bounds = getCoverElementBounds(activeKey);
                      return (
                        <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-purple-200/80 dark:border-purple-800/60 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-[11px] font-bold text-slate-800 dark:text-slate-100">
                              Mengatur: {activeMeta.label}
                            </span>
                            <div className="flex items-center gap-1.5">
                              {activeKey !== 'ornament_left' &&
                                activeKey !== 'ornament_right' && (
                                  <button
                                    type="button"
                                    onClick={() => updateCoverElTransform(activeKey, { x: 0 })}
                                    className="px-2 py-0.5 rounded bg-purple-50 dark:bg-purple-950/50 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800 text-[10px] font-semibold cursor-pointer"
                                  >
                                    Pusatkan X
                                  </button>
                                )}
                              <button
                                type="button"
                                onClick={() => resetCoverElTransform(activeKey)}
                                className="px-2 py-0.5 rounded bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800 text-[10px] font-semibold cursor-pointer"
                              >
                                Reset Elemen
                              </button>
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            <div>
                              <div className="flex items-center justify-between text-[10.5px] font-semibold mb-0.5">
                                <span>Geser Horizontal (X)</span>
                                <input
                                  type="number"
                                  min={bounds.minX}
                                  max={bounds.maxX}
                                  value={activeT.x}
                                  onChange={(e) =>
                                    updateCoverElTransform(activeKey, {
                                      x: Number(e.target.value) || 0,
                                    })
                                  }
                                  className="w-16 px-1.5 py-0.5 rounded text-right font-mono-tabular text-[10.5px] bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                                />
                              </div>
                              <input
                                type="range"
                                min={bounds.minX}
                                max={bounds.maxX}
                                step={2}
                                value={Math.max(bounds.minX, Math.min(bounds.maxX, activeT.x))}
                                onChange={(e) =>
                                  updateCoverElTransform(activeKey, { x: Number(e.target.value) })
                                }
                                className="w-full accent-purple-600 cursor-pointer"
                              />
                            </div>

                            <div>
                              <div className="flex items-center justify-between text-[10.5px] font-semibold mb-0.5">
                                <span>Geser Vertikal (Y)</span>
                                <input
                                  type="number"
                                  min={bounds.minY}
                                  max={bounds.maxY}
                                  value={activeT.y}
                                  onChange={(e) =>
                                    updateCoverElTransform(activeKey, {
                                      y: Number(e.target.value) || 0,
                                    })
                                  }
                                  className="w-16 px-1.5 py-0.5 rounded text-right font-mono-tabular text-[10.5px] bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                                />
                              </div>
                              <input
                                type="range"
                                min={bounds.minY}
                                max={bounds.maxY}
                                step={2}
                                value={Math.max(bounds.minY, Math.min(bounds.maxY, activeT.y))}
                                onChange={(e) =>
                                  updateCoverElTransform(activeKey, { y: Number(e.target.value) })
                                }
                                className="w-full accent-purple-600 cursor-pointer"
                              />
                            </div>

                            <div>
                              <div className="flex items-center justify-between text-[10.5px] font-semibold mb-0.5">
                                <span>Skala Ukuran (%)</span>
                                <input
                                  type="number"
                                  min={15}
                                  max={400}
                                  value={Math.round((activeT.scale ?? 1) * 100)}
                                  onChange={(e) => {
                                    const pct = Number(e.target.value);
                                    if (Number.isFinite(pct) && pct > 0) {
                                      updateCoverElTransform(activeKey, { scale: pct / 100 });
                                    }
                                  }}
                                  className="w-16 px-1.5 py-0.5 rounded text-right font-mono-tabular text-[10.5px] bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                                />
                              </div>
                              <input
                                type="range"
                                min={15}
                                max={400}
                                step={1}
                                value={Math.round((activeT.scale ?? 1) * 100)}
                                onChange={(e) =>
                                  updateCoverElTransform(activeKey, {
                                    scale: Number(e.target.value) / 100,
                                  })
                                }
                                className="w-full accent-purple-600 cursor-pointer"
                              />
                            </div>

                            <div>
                              <div className="flex items-center justify-between text-[10.5px] font-semibold mb-0.5">
                                <span>Rotasi Sudut</span>
                                <span className="font-mono-tabular">{activeT.rotate ?? 0}°</span>
                              </div>
                              <input
                                type="range"
                                min={-180}
                                max={180}
                                step={5}
                                value={activeT.rotate ?? 0}
                                onChange={(e) =>
                                  updateCoverElTransform(activeKey, {
                                    rotate: Number(e.target.value),
                                  })
                                }
                                className="w-full accent-purple-600 cursor-pointer"
                              />
                            </div>
                          </div>

                          {hasCustomCoverPositions && (
                            <div className="pt-1 flex justify-end">
                              <button
                                type="button"
                                onClick={resetAllCoverPositions}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 text-[10.5px] font-semibold cursor-pointer"
                              >
                                <RotateCcw className="w-3 h-3" />
                                <span>Reset Semua Posisi Sampul</span>
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                </div>
              )}
            </div>

            {/* 2. Pengaturan Font Global */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
              <button
                type="button"
                onClick={() => toggleSection('font')}
                className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 bg-slate-50/70 dark:bg-slate-800/40 hover:bg-slate-100/80 dark:hover:bg-slate-800/70 text-left cursor-pointer"
              >
                <div className="min-w-0">
                  <h3 className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Type className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                    <span>Jenis Font Global (Sekali Atur untuk Semua)</span>
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    Font aktif:{' '}
                    {FONT_OPTIONS.find((f) => f.value === normalizeFontChoice(draft.doc_font))
                      ?.label ?? 'Times New Roman (Resmi)'}
                  </p>
                </div>
                {openSections.font ? (
                  <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
                )}
              </button>
              {openSections.font && (
                <div className="p-3.5 space-y-2.5 border-t border-slate-200 dark:border-slate-800">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Pilih satu jenis font untuk langsung mengubah seluruh isi dokumen cetak &amp; semua baris Kop Surat
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={normalizeFontChoice(draft.doc_font)}
                      onChange={(e) => applyGlobalFont(e.target.value as FontFamilyChoice)}
                      className="flex-1 min-w-[200px] px-3 py-2 rounded-xl text-xs font-semibold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                    >
                      {FONT_OPTIONS.map((f) => (
                        <option key={f.value} value={f.value} style={{ fontFamily: f.stack }}>
                          {f.label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => applyGlobalFont(normalizeFontChoice(draft.doc_font))}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 text-xs font-semibold hover:bg-blue-100 dark:hover:bg-blue-900/50 cursor-pointer"
                    >
                      <CheckCheck className="w-3.5 h-3.5" />
                      <span>Samakan Semua</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* 3. Orientasi Kertas Per Lembar F4 */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
              <button
                type="button"
                onClick={() => toggleSection('orientasi')}
                className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 bg-slate-50/70 dark:bg-slate-800/40 hover:bg-slate-100/80 dark:hover:bg-slate-800/70 text-left cursor-pointer"
              >
                <div className="min-w-0">
                  <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                    Orientasi Kertas Per Lembar (F4)
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {SHEET_META.filter((m) => getOrientation(m.key) === 'portrait').length} Potret ·{' '}
                    {SHEET_META.filter((m) => getOrientation(m.key) === 'landscape').length} Lanskap
                  </p>
                </div>
                {openSections.orientasi ? (
                  <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
                )}
              </button>
              {openSections.orientasi && (
                <div className="p-3.5 space-y-2.5 border-t border-slate-200 dark:border-slate-800">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Atur Potret (215×330mm) atau Lanskap (330×215mm) sesuai kebutuhan tiap lembar
                  </p>
                  <div className="space-y-1.5">
                    {SHEET_META.map((item) => {
                      const ori = getOrientation(item.key);
                      return (
                        <div
                          key={item.key}
                          className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700"
                        >
                          <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">
                            {item.label}
                          </span>
                          <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shrink-0">
                            <button
                              type="button"
                              onClick={() => setSheetOrientation(item.key, 'portrait')}
                              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                                ori === 'portrait'
                                  ? 'bg-blue-600 text-white'
                                  : 'text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              <RectangleVertical className="w-3 h-3" />
                              <span>Potret</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setSheetOrientation(item.key, 'landscape')}
                              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                                ori === 'landscape'
                                  ? 'bg-blue-600 text-white'
                                  : 'text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              <RectangleHorizontal className="w-3 h-3" />
                              <span>Lanskap</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* 3B. Ukuran Tabel & Lebar Kolom (Tarik Geser / Input Manual) */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
              <button
                type="button"
                onClick={() => toggleSection('tabel')}
                className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 bg-slate-50/70 dark:bg-slate-800/40 hover:bg-slate-100/80 dark:hover:bg-slate-800/70 text-left cursor-pointer"
              >
                <div className="min-w-0">
                  <h3 className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Table2 className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                    <span>Ukuran Tabel &amp; Lebar Kolom (Tarik / Manual)</span>
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {PRINT_TABLE_META.filter((m) => isTableStyleCustomized(draft, m.id)).length} tabel diubah · Klik tabel di pratinjau untuk tarik geser
                  </p>
                </div>
                {openSections.tabel ? (
                  <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
                )}
              </button>
              {openSections.tabel && (() => {
                const activeMeta = getPrintTableMeta(sidebarTableId);
                const activeSessCount = dummyEnabled && dummyBundle ? dummyBundle.sessionDates.length : 9;
                const activePeriodList =
                  dummyEnabled && dummyBundle
                    ? EVALUASI_PERIODES.filter((p) => dummyBundle.includedPeriodes.includes(p.value))
                    : EVALUASI_PERIODES;
                const dynamicColCount =
                  sidebarTableId === 'lampiran_d_hadir'
                    ? 4 + activeSessCount
                    : sidebarTableId === 'lampiran_b_rekap'
                      ? 2 + activePeriodList.length
                      : activeMeta.colLabels.length;
                const dynamicColLabels: string[] =
                  sidebarTableId === 'lampiran_d_hadir'
                    ? [
                        'No',
                        'Nama Murid',
                        'Kelas',
                        ...Array.from({ length: activeSessCount }, (_, i) => `Sesi ${i + 1}`),
                        '%',
                      ]
                    : sidebarTableId === 'lampiran_b_rekap'
                      ? ['No', 'Aspek', ...activePeriodList.map((p) => p.shortLabel)]
                      : activeMeta.colLabels;
                const curTbl = resolveTableStyle(draft, sidebarTableId, dynamicColCount);
                const isCurCustom = isTableStyleCustomized(draft, sidebarTableId);
                const anyCustom = PRINT_TABLE_META.some((m) => isTableStyleCustomized(draft, m.id));

                return (
                  <div className="p-3.5 space-y-3 border-t border-slate-200 dark:border-slate-800">
                    <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-2 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200/80 dark:border-blue-900/60 text-[11px] text-blue-900 dark:text-blue-200">
                      <span>
                        Arahkan kursor atau klik tabel di pratinjau F4 untuk menarik batas kolom, tepi kanan, atau tepi bawah secara langsung.
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowTableGuides((v) => !v)}
                        className={`px-2 py-1 rounded-lg text-[10.5px] font-bold cursor-pointer shrink-0 ${
                          showTableGuides
                            ? 'bg-blue-600 text-white'
                            : 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-300 border border-blue-300 dark:border-blue-700'
                        }`}
                      >
                        {showTableGuides ? 'Sembunyikan Garis' : 'Tampilkan Semua Garis'}
                      </button>
                    </div>

                    <div className="space-y-1.5">
                      <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-200">
                        Pilih Tabel yang Diatur Manual
                      </label>
                      <select
                        value={sidebarTableId}
                        onChange={(e) => {
                          const nextId = e.target.value as PrintTableId;
                          setSidebarTableId(nextId);
                          setSelectedTableId(nextId);
                        }}
                        className="w-full px-3 py-2 rounded-xl text-xs font-semibold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                      >
                        {PRINT_TABLE_META.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.label}
                            {isTableStyleCustomized(draft, m.id) ? ' (Diubah)' : ''}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {/* Lebar Tabel % */}
                      <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-bold">Lebar Tabel (%)</span>
                          <input
                            type="number"
                            min={45}
                            max={100}
                            step={1}
                            value={curTbl.widthPct}
                            onChange={(e) =>
                              updateTableStyle(sidebarTableId, {
                                ...curTbl,
                                widthPct: Math.min(100, Math.max(45, Math.round(Number(e.target.value) || 100))),
                              })
                            }
                            className="w-14 px-1.5 py-0.5 rounded-md text-center text-[11px] font-mono-tabular bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                          />
                        </div>
                        <input
                          type="range"
                          min={45}
                          max={100}
                          step={1}
                          value={curTbl.widthPct}
                          onChange={(e) =>
                            updateTableStyle(sidebarTableId, {
                              ...curTbl,
                              widthPct: Number(e.target.value),
                            })
                          }
                          className="w-full accent-blue-600 cursor-pointer"
                        />
                      </div>

                      {/* Ukuran Huruf pt */}
                      <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-bold">Ukuran Huruf (pt)</span>
                          <input
                            type="number"
                            min={6}
                            max={14}
                            step={0.2}
                            value={curTbl.fontSizePt}
                            onChange={(e) =>
                              updateTableStyle(sidebarTableId, {
                                ...curTbl,
                                fontSizePt: Number(
                                  Math.min(14, Math.max(6, Number(e.target.value) || activeMeta.defaults.fontSizePt)).toFixed(1)
                                ),
                              })
                            }
                            className="w-14 px-1.5 py-0.5 rounded-md text-center text-[11px] font-mono-tabular bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                          />
                        </div>
                        <input
                          type="range"
                          min={6}
                          max={14}
                          step={0.2}
                          value={curTbl.fontSizePt}
                          onChange={(e) =>
                            updateTableStyle(sidebarTableId, {
                              ...curTbl,
                              fontSizePt: Number(e.target.value),
                            })
                          }
                          className="w-full accent-blue-600 cursor-pointer"
                        />
                      </div>

                      {/* Padding Sel px */}
                      <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-bold">Spasi / Padding Sel (px)</span>
                          <input
                            type="number"
                            min={1}
                            max={18}
                            step={1}
                            value={curTbl.cellPadPx}
                            onChange={(e) =>
                              updateTableStyle(sidebarTableId, {
                                ...curTbl,
                                cellPadPx: Math.min(18, Math.max(1, Math.round(Number(e.target.value) || 4))),
                              })
                            }
                            className="w-14 px-1.5 py-0.5 rounded-md text-center text-[11px] font-mono-tabular bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                          />
                        </div>
                        <input
                          type="range"
                          min={1}
                          max={18}
                          step={1}
                          value={curTbl.cellPadPx}
                          onChange={(e) =>
                            updateTableStyle(sidebarTableId, {
                              ...curTbl,
                              cellPadPx: Number(e.target.value),
                            })
                          }
                          className="w-full accent-blue-600 cursor-pointer"
                        />
                      </div>

                      {/* Tinggi Minimal Baris px */}
                      <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-bold">
                            Tinggi Min. Baris {curTbl.minRowHeightPx === 0 ? '(Auto)' : '(px)'}
                          </span>
                          <input
                            type="number"
                            min={0}
                            max={120}
                            step={2}
                            value={curTbl.minRowHeightPx}
                            onChange={(e) =>
                              updateTableStyle(sidebarTableId, {
                                ...curTbl,
                                minRowHeightPx: Math.min(120, Math.max(0, Math.round(Number(e.target.value) || 0))),
                              })
                            }
                            className="w-14 px-1.5 py-0.5 rounded-md text-center text-[11px] font-mono-tabular bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                          />
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={120}
                          step={2}
                          value={curTbl.minRowHeightPx}
                          onChange={(e) =>
                            updateTableStyle(sidebarTableId, {
                              ...curTbl,
                              minRowHeightPx: Number(e.target.value),
                            })
                          }
                          className="w-full accent-blue-600 cursor-pointer"
                        />
                      </div>
                    </div>

                    {/* Lebar Kolom Manual (%) */}
                    {curTbl.colWidths.length > 1 && (
                      <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-bold">
                            Lebar Tiap Kolom (%) — Total 100%
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              updateTableStyle(sidebarTableId, {
                                ...curTbl,
                                colWidths: normalizeColWidthsSum(
                                  curTbl.colWidths.map(() => 100 / curTbl.colWidths.length)
                                ),
                              })
                            }
                            className="px-2 py-0.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[10.5px] font-semibold hover:bg-slate-100 cursor-pointer"
                          >
                            Ratakan Kolom
                          </button>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-56 overflow-y-auto pr-0.5">
                          {curTbl.colWidths.map((wPct, idx) => (
                            <div
                              key={idx}
                              className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                            >
                              <span className="text-[10.5px] font-semibold text-slate-700 dark:text-slate-200 truncate">
                                {idx + 1}. {dynamicColLabels[idx] || `Kolom ${idx + 1}`}
                              </span>
                              <div className="inline-flex items-center gap-1 shrink-0">
                                <input
                                  type="number"
                                  min={2.5}
                                  max={90}
                                  step={0.5}
                                  value={Number(wPct.toFixed(1))}
                                  onChange={(e) =>
                                    updateManualColWidth(
                                      sidebarTableId,
                                      idx,
                                      Number(e.target.value),
                                      curTbl.colWidths.length
                                    )
                                  }
                                  className="w-14 px-1 py-0.5 rounded text-center text-[11px] font-mono-tabular bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                                />
                                <span className="text-[10px] text-slate-400">%</span>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <div className="flex items-center gap-1.5">
                        {isCurCustom && (
                          <button
                            type="button"
                            onClick={() => resetTableStyle(sidebarTableId)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 text-[11px] font-semibold cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Reset Tabel Ini</span>
                          </button>
                        )}
                        {anyCustom && (
                          <button
                            type="button"
                            onClick={resetAllTableStyles}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-[11px] font-semibold hover:bg-slate-100 cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Reset Semua</span>
                          </button>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={handleSave}
                        disabled={saving}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer disabled:opacity-60 ${
                          hasUnsavedChanges
                            ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                            : 'bg-slate-100 dark:bg-slate-800 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700'
                        }`}
                      >
                        <Save className="w-3 h-3" />
                        <span>{hasUnsavedChanges ? 'Simpan Ukuran Tabel' : 'Tersimpan'}</span>
                      </button>
                    </div>
                  </div>
                );
              })()}
            </div>

            {/* 4. Logo Ganda */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
              <button
                type="button"
                onClick={() => toggleSection('logo')}
                className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 bg-slate-50/70 dark:bg-slate-800/40 hover:bg-slate-100/80 dark:hover:bg-slate-800/70 text-left cursor-pointer"
              >
                <div className="min-w-0">
                  <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                    Logo Kiri &amp; Logo Kanan Kop Surat
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    Kiri {clampLogoSize(draft.logo_kiri_size)} px · Kanan{' '}
                    {clampLogoSize(draft.logo_kanan_size)} px
                  </p>
                </div>
                {openSections.logo ? (
                  <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
                )}
              </button>
              {openSections.logo && (
                <div className="p-3.5 space-y-3 border-t border-slate-200 dark:border-slate-800">
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    {hasCustomAppLogo && (
                      <button
                        type="button"
                        onClick={() =>
                          setDraft((p) => ({
                            ...p,
                            logo_kiri: appConfig!.app_logo,
                            logo_kanan: appConfig!.app_logo,
                          }))
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 text-[11px] font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/50 cursor-pointer"
                        title="Gunakan logo sekolah yang tersimpan di Pengaturan Aplikasi"
                      >
                        <Sparkles className="w-3 h-3" />
                        <span>Ambil Logo Sekolah</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        const base = clampLogoSize(draft.logo_kiri_size);
                        setDraft((p) => ({
                          ...p,
                          logo_kiri_size: base,
                          logo_kanan_size: base,
                        }));
                      }}
                      className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
                      title="Samakan ukuran Logo Kanan mengikuti Logo Kiri"
                    >
                      Samakan Ukuran ({clampLogoSize(draft.logo_kiri_size)} px)
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {(['logo_kiri', 'logo_kanan'] as const).map((side) => {
                      const sizeKey = side === 'logo_kiri' ? 'logo_kiri_size' : 'logo_kanan_size';
                      const currentSize = clampLogoSize(draft[sizeKey]);
                      const updateSize = (nextVal: number) =>
                        setDraft((p) => ({
                          ...p,
                          [sizeKey]: Math.min(200, Math.max(24, Math.round(nextVal || 64))),
                        }));
                      return (
                        <div
                          key={side}
                          className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-2.5"
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] font-bold">
                              {side === 'logo_kiri' ? 'Logo Kiri' : 'Logo Kanan'}
                            </span>
                            <label className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] font-semibold cursor-pointer">
                              <Upload className="w-3 h-3" />
                              <span>Upload</span>
                              <input
                                type="file"
                                accept="image/*"
                                className="hidden"
                                onChange={(e) => handleLogoUpload(side, e.target.files?.[0])}
                              />
                            </label>
                          </div>
                          <input
                            type="text"
                            value={draft[side]}
                            onChange={(e) => setDraft({ ...draft, [side]: e.target.value })}
                            placeholder="Link URL logo..."
                            className="w-full px-2.5 py-1.5 rounded-lg text-[11px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                          />
                          <div className="pt-1 border-t border-slate-200/70 dark:border-slate-700/70 space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                                Ukuran Logo
                              </span>
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => updateSize(currentSize - 4)}
                                  className="w-6 h-6 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                                  title="Perkecil logo"
                                >
                                  -
                                </button>
                                <input
                                  type="number"
                                  min={24}
                                  max={200}
                                  step={2}
                                  value={currentSize}
                                  onChange={(e) => updateSize(Number(e.target.value))}
                                  className="w-14 px-1.5 py-0.5 rounded-md text-center text-[11px] font-mono-tabular bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                                />
                                <span className="text-[10px] text-slate-500">px</span>
                                <button
                                  type="button"
                                  onClick={() => updateSize(currentSize + 4)}
                                  className="w-6 h-6 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                                  title="Perbesar logo"
                                >
                                  +
                                </button>
                              </div>
                            </div>
                            <input
                              type="range"
                              min={24}
                              max={200}
                              step={2}
                              value={currentSize}
                              onChange={(e) => updateSize(Number(e.target.value))}
                              className="w-full accent-blue-600 cursor-pointer"
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* 5. 6-Line Kop Surat */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
              <button
                type="button"
                onClick={() => toggleSection('kop')}
                className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 bg-slate-50/70 dark:bg-slate-800/40 hover:bg-slate-100/80 dark:hover:bg-slate-800/70 text-left cursor-pointer"
              >
                <div className="min-w-0">
                  <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                    Pengaturan 6 Baris Kop Surat
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {draft.kop_lines.length} baris · {draft.kop_lines[0]?.text || 'Kop Surat'}
                  </p>
                </div>
                {openSections.kop ? (
                  <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
                )}
              </button>
              {openSections.kop && (
                <div className="p-3.5 space-y-2.5 border-t border-slate-200 dark:border-slate-800">
                  {draft.kop_lines.map((line, idx) => (
                    <div
                      key={line.id}
                      className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-2"
                    >
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-mono-tabular font-bold text-slate-400 w-4">
                          {idx + 1}
                        </span>
                        <input
                          type="text"
                          value={line.text}
                          onChange={(e) => updateKopLine(idx, { text: e.target.value })}
                          className="flex-1 px-2.5 py-1 rounded-lg text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                        />
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 pl-6">
                        <select
                          value={normalizeFontChoice(line.fontFamily)}
                          onChange={(e) =>
                            updateKopLine(idx, { fontFamily: e.target.value as FontFamilyChoice })
                          }
                          className="px-2 py-1 rounded text-[11px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                        >
                          {FONT_OPTIONS.map((f) => (
                            <option key={f.value} value={f.value}>
                              {f.label}
                            </option>
                          ))}
                        </select>
                        <input
                          type="number"
                          min={6}
                          max={28}
                          step={0.5}
                          value={line.fontSize}
                          onChange={(e) =>
                            updateKopLine(idx, { fontSize: Number(e.target.value) || 10 })
                          }
                          className="w-16 px-2 py-1 rounded text-[11px] font-mono-tabular bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                        />
                        <span className="text-[10px] text-slate-400">pt</span>
                        <button
                          type="button"
                          onClick={() => updateKopLine(idx, { bold: !line.bold })}
                          className={`px-2 py-0.5 rounded text-[11px] font-bold cursor-pointer ${
                            line.bold ? 'bg-blue-600 text-white' : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          B
                        </button>
                        <button
                          type="button"
                          onClick={() => updateKopLine(idx, { italic: !line.italic })}
                          className={`px-2 py-0.5 rounded text-[11px] italic cursor-pointer ${
                            line.italic ? 'bg-blue-600 text-white' : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          I
                        </button>
                        <button
                          type="button"
                          onClick={() => updateKopLine(idx, { underline: !line.underline })}
                          className={`px-2 py-0.5 rounded text-[11px] underline cursor-pointer ${
                            line.underline ? 'bg-blue-600 text-white' : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          U
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* 6. Dynamic Signature Settings */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
              <button
                type="button"
                onClick={() => toggleSection('ttd')}
                className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 bg-slate-50/70 dark:bg-slate-800/40 hover:bg-slate-100/80 dark:hover:bg-slate-800/70 text-left cursor-pointer"
              >
                <div className="min-w-0">
                  <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                    Pengaturan Tanda Tangan &amp; Pengesahan Dinamis
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    Mode {sigEditMode === 'landscape' ? 'Lanskap' : 'Potret'} ·{' '}
                    {(draft.ttd_kanan_mode ?? 'auto_user') === 'auto_user'
                      ? 'TTD Kanan Mengikuti Akun'
                      : 'TTD Kanan Manual'}
                  </p>
                </div>
                {openSections.ttd ? (
                  <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
                )}
              </button>
              {openSections.ttd && (
                <div className="p-3.5 space-y-3 border-t border-slate-200 dark:border-slate-800">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Pengaturan Potret dan Lanskap dapat diatur terpisah atau disamakan agar posisi TTD selalu presisi
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {sigEditMode === 'landscape' ? (
                        <button
                          type="button"
                          onClick={copyPortraitSigToLandscape}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                        >
                          <Copy className="w-3 h-3" />
                          <span>Salin dari Potret</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={copyLandscapeSigToPortrait}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                        >
                          <Copy className="w-3 h-3" />
                          <span>Salin dari Lanskap</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={handleSave}
                        disabled={saving}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer disabled:opacity-60 ${
                          hasUnsavedChanges
                            ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                            : 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700'
                        }`}
                      >
                        {saving ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : hasUnsavedChanges ? (
                          <Save className="w-3 h-3" />
                        ) : (
                          <Check className="w-3 h-3" />
                        )}
                        <span>{saving ? 'Menyimpan...' : hasUnsavedChanges ? 'Simpan' : 'Tersimpan'}</span>
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                    <button
                      type="button"
                      onClick={() => setSigEditMode('portrait')}
                      className={`inline-flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                        sigEditMode === 'portrait'
                          ? 'bg-blue-600 text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-900'
                      }`}
                    >
                      <RectangleVertical className="w-3.5 h-3.5" />
                      <span>Mode Potret</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setSigEditMode('landscape')}
                      className={`inline-flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                        sigEditMode === 'landscape'
                          ? 'bg-blue-600 text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-900'
                      }`}
                    >
                      <RectangleHorizontal className="w-3.5 h-3.5" />
                      <span>Mode Lanskap</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold mb-1">Susunan Kolom</label>
                      <select
                        value={editingSig.ttd_layout}
                        onChange={(e) =>
                          updateEditingSig({
                            ttd_layout: e.target.value as 'kepsek_guru' | 'guru_kepsek' | 'stacked',
                          })
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                      >
                        <option value="kepsek_guru">Kepsek Kiri — Guru Kanan</option>
                        <option value="guru_kepsek">Guru Kiri — Kepsek Kanan</option>
                        <option value="stacked">Bertumpuk (Atas — Bawah)</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold mb-1">Perataan Teks</label>
                      <div className="flex gap-1">
                        {[
                          { id: 'left', icon: <AlignLeft className="w-3.5 h-3.5" /> },
                          { id: 'center', icon: <AlignCenter className="w-3.5 h-3.5" /> },
                          { id: 'right', icon: <AlignRight className="w-3.5 h-3.5" /> },
                          { id: 'justify', icon: <AlignJustify className="w-3.5 h-3.5" /> },
                        ].map((al) => (
                          <button
                            key={al.id}
                            type="button"
                            onClick={() =>
                              updateEditingSig({
                                ttd_align: al.id as 'left' | 'center' | 'right' | 'justify',
                              })
                            }
                            className={`flex-1 py-1.5 rounded-lg flex items-center justify-center cursor-pointer border ${
                              editingSig.ttd_align === al.id
                                ? 'bg-blue-600 text-white border-blue-600'
                                : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700'
                            }`}
                          >
                            {al.icon}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <div className="flex justify-between items-center text-[11px] font-semibold mb-1">
                          <span>Geser Horizontal (Semua)</span>
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono-tabular">{editingSig.ttd_offset_x}px</span>
                            {editingSig.ttd_offset_x !== 0 && (
                              <button
                                type="button"
                                onClick={() => updateEditingSig({ ttd_offset_x: 0 })}
                                className="text-[10px] text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                              >
                                Reset
                              </button>
                            )}
                          </div>
                        </div>
                        <input
                          type="range"
                          min={-300}
                          max={300}
                          value={editingSig.ttd_offset_x}
                          onChange={(e) =>
                            updateEditingSig({ ttd_offset_x: Number(e.target.value) })
                          }
                          className="w-full"
                        />
                      </div>
                      <div>
                        <div className="flex justify-between text-[11px] font-semibold mb-1">
                          <span>Spasi Area TTD</span>
                          <span className="font-mono-tabular">{editingSig.ttd_spacer}px</span>
                        </div>
                        <input
                          type="range"
                          min={16}
                          max={110}
                          value={editingSig.ttd_spacer}
                          onChange={(e) =>
                            updateEditingSig({ ttd_spacer: Number(e.target.value) })
                          }
                          className="w-full"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <div className="flex justify-between items-center text-[11px] font-semibold mb-1">
                          <span>Geser Kolom Kiri</span>
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono-tabular">{editingSig.ttd_left_offset_x ?? 0}px</span>
                            {(editingSig.ttd_left_offset_x ?? 0) !== 0 && (
                              <button
                                type="button"
                                onClick={() => updateEditingSig({ ttd_left_offset_x: 0 })}
                                className="text-[10px] text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                              >
                                Reset
                              </button>
                            )}
                          </div>
                        </div>
                        <input
                          type="range"
                          min={-250}
                          max={250}
                          value={editingSig.ttd_left_offset_x ?? 0}
                          onChange={(e) =>
                            updateEditingSig({ ttd_left_offset_x: Number(e.target.value) })
                          }
                          className="w-full"
                        />
                      </div>
                      <div>
                        <div className="flex justify-between items-center text-[11px] font-semibold mb-1">
                          <span>Geser Kolom Kanan</span>
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono-tabular">{editingSig.ttd_right_offset_x ?? 0}px</span>
                            {(editingSig.ttd_right_offset_x ?? 0) !== 0 && (
                              <button
                                type="button"
                                onClick={() => updateEditingSig({ ttd_right_offset_x: 0 })}
                                className="text-[10px] text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                              >
                                Reset
                              </button>
                            )}
                          </div>
                        </div>
                        <input
                          type="range"
                          min={-250}
                          max={250}
                          value={editingSig.ttd_right_offset_x ?? 0}
                          onChange={(e) =>
                            updateEditingSig({ ttd_right_offset_x: Number(e.target.value) })
                          }
                          className="w-full"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Sumber Tanda Tangan Sebelah Kanan */}
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-800 dark:text-slate-100">
                        <UserCheck className="w-3.5 h-3.5 text-emerald-600" />
                        <span>Tanda Tangan Sebelah Kanan</span>
                      </span>
                      <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                        <button
                          type="button"
                          onClick={() => setDraft({ ...draft, ttd_kanan_mode: 'auto_user' })}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                            (draft.ttd_kanan_mode ?? 'auto_user') === 'auto_user'
                              ? 'bg-emerald-600 text-white'
                              : 'text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          Sesuai Pengguna Akun
                        </button>
                        <button
                          type="button"
                          onClick={() => setDraft({ ...draft, ttd_kanan_mode: 'manual' })}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                            draft.ttd_kanan_mode === 'manual'
                              ? 'bg-blue-600 text-white'
                              : 'text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          Atur Manual
                        </button>
                      </div>
                    </div>
                    {(draft.ttd_kanan_mode ?? 'auto_user') === 'auto_user' ? (
                      <div className="px-3 py-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-[11px] text-emerald-800 dark:text-emerald-200 space-y-0.5">
                        <p className="font-semibold">
                          Nama &amp; NIP/NIS otomatis mengikuti akun login, sedangkan susunan baris, jabatan &amp; format tetap mengikuti aturan manual di bawah:
                        </p>
                        <p>
                          {isPerGuruMode && selectedGurus.length > 1
                            ? `Otomatis menyesuaikan nama & NIP masing-masing dari ${selectedGurus.length} Guru Wali terpilih.`
                            : primaryReportUser
                              ? `${primaryReportUser.nama} · ${
                                  primaryReportUser.role === 'Siswa'
                                    ? 'NIS'
                                    : primaryReportUser.role === 'Orang Tua'
                                      ? 'ID'
                                      : 'NIP'
                                }: ${primaryReportUser.nip || '-'}`
                              : `${draft.nama_guru_wali} · NIP: ${draft.nip_guru_wali || '-'}`}
                        </p>
                      </div>
                    ) : (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Mode manual penuh: seluruh baris kolom tanda tangan kanan (termasuk nama &amp; NIP) mengikuti teks manual di bawah.
                      </p>
                    )}
                  </div>

                  {/* Pengaturan Gambar Tanda Tangan & Stempel */}
                  <div className="p-3 rounded-xl bg-blue-50/50 dark:bg-blue-950/20 border border-blue-200/80 dark:border-blue-900/60 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-900 dark:text-white">
                          <PenTool className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                          <span>Gambar TTD &amp; Stempel (Kepala Sekolah &amp; Guru)</span>
                        </span>
                        <p className="text-[10.5px] text-slate-500 dark:text-slate-400 mt-0.5">
                          Klik &amp; seret langsung TTD atau Stempel di pratinjau F4 (SOP / Lampiran) untuk menggeser bebas, atau tarik 4 sudutnya untuk memperbesar / memperkecil.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setDraft((p) => ({
                            ...p,
                            ttd_show_images: !(p.ttd_show_images !== false),
                          }))
                        }
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer shrink-0 ${
                          draft.ttd_show_images !== false
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        {draft.ttd_show_images !== false ? (
                          <Eye className="w-3.5 h-3.5" />
                        ) : (
                          <EyeOff className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {draft.ttd_show_images !== false
                            ? 'Cetak Dengan TTD & Stempel'
                            : 'Cetak Tanpa TTD & Stempel'}
                        </span>
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-white/90 dark:bg-slate-900/90 border border-blue-200/70 dark:border-blue-800/60">
                      <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={syncSigTransformsBoth}
                          onChange={(e) => {
                            const next = e.target.checked;
                            setSyncSigTransformsBoth(next);
                            try {
                              localStorage.setItem('wc_sync_sig_both', String(next));
                            } catch {
                              // Ignore storage errors
                            }
                          }}
                          className="rounded accent-blue-600"
                        />
                        <span>Gunakan ukuran &amp; posisi sama untuk Potret &amp; Lanskap</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => syncAllSigTransformsToBoth(sigEditMode)}
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10.5px] font-semibold cursor-pointer ${
                          syncSigTransformsBoth && hasSigTransformMismatch
                            ? 'bg-amber-500 hover:bg-amber-600 text-white shadow-xs'
                            : 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 hover:bg-blue-100'
                        }`}
                        title="Salin posisi dan ukuran TTD & Stempel saat ini agar sama di halaman Potret dan Lanskap"
                      >
                        <Copy className="w-3 h-3" />
                        <span>
                          {syncSigTransformsBoth && hasSigTransformMismatch
                            ? 'Samakan Sekarang (Potret ≠ Lanskap)'
                            : 'Samakan Potret & Lanskap'}
                        </span>
                      </button>
                    </div>

                    <div className="grid grid-cols-1 gap-3">
                      {/* Card 1: TTD Kepala Sekolah */}
                      {(() => {
                        const tKepsek = getSigImgTransform('kepsek', sigEditMode);
                        return (
                          <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <span className="text-[11px] font-bold text-slate-800 dark:text-slate-100">
                                  TTD Kepala Sekolah
                                </span>
                                <label className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-slate-600 dark:text-slate-300 cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={draft.ttd_show_kepsek !== false}
                                    onChange={(e) =>
                                      setDraft((p) => ({ ...p, ttd_show_kepsek: e.target.checked }))
                                    }
                                    className="rounded accent-blue-600"
                                  />
                                  <span>Munculkan</span>
                                </label>
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5">
                                {draft.ttd_kepsek_url && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setSelectedSigRole({
                                        role: 'kepsek',
                                        orientation: sigEditMode,
                                      })
                                    }
                                    className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-[10.5px] font-semibold cursor-pointer hover:bg-slate-200"
                                  >
                                    Pilih di Kertas
                                  </button>
                                )}
                                <label className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 text-[11px] font-semibold cursor-pointer hover:bg-blue-100">
                                  <Upload className="w-3 h-3" />
                                  <span>Upload PNG/JPG</span>
                                  <input
                                    type="file"
                                    accept="image/*"
                                    className="hidden"
                                    onChange={async (e) => {
                                      const f = e.target.files?.[0];
                                      if (!f) return;
                                      setPrintError('');
                                      try {
                                        const compressed = await compressSignatureFile(f);
                                        setDraft((p) => ({
                                          ...p,
                                          ttd_kepsek_url: compressed,
                                          ttd_show_images: true,
                                          ttd_show_kepsek: true,
                                        }));
                                        setSelectedSigRole({
                                          role: 'kepsek',
                                          orientation: sigEditMode,
                                        });
                                        setSavedNotice(
                                          'Gambar TTD Kepala Sekolah ditambahkan. Klik "Simpan Format" untuk menyimpan ke database.'
                                        );
                                      } catch (err) {
                                        setPrintError(
                                          err instanceof Error
                                            ? err.message
                                            : 'Gagal memproses gambar TTD.'
                                        );
                                      }
                                      e.target.value = '';
                                    }}
                                  />
                                </label>
                                {draft.ttd_kepsek_url && (
                                  <button
                                    type="button"
                                    onClick={() => setDraft((p) => ({ ...p, ttd_kepsek_url: '' }))}
                                    className="px-2 py-1 rounded-lg bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-300 border border-rose-200 dark:border-rose-800 text-[11px] font-semibold cursor-pointer"
                                  >
                                    Hapus
                                  </button>
                                )}
                              </div>
                            </div>

                            {draft.ttd_kepsek_url && (
                              <div className="h-12 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-center p-1">
                                <img
                                  src={draft.ttd_kepsek_url}
                                  alt="Preview TTD Kepala Sekolah"
                                  className="max-h-full max-w-full object-contain mix-blend-multiply"
                                />
                              </div>
                            )}

                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                              <div>
                                <div className="flex items-center justify-between text-[10px] font-semibold mb-0.5">
                                  <span>Geser X</span>
                                  <span className="font-mono-tabular">{tKepsek.x}px</span>
                                </div>
                                <input
                                  type="range"
                                  min={-650}
                                  max={650}
                                  value={tKepsek.x}
                                  onChange={(e) =>
                                    updateSigImgTransform('kepsek', sigEditMode, {
                                      x: Number(e.target.value),
                                    })
                                  }
                                  className="w-full accent-blue-600 cursor-pointer"
                                />
                              </div>
                              <div>
                                <div className="flex items-center justify-between text-[10px] font-semibold mb-0.5">
                                  <span>Geser Y</span>
                                  <span className="font-mono-tabular">{tKepsek.y}px</span>
                                </div>
                                <input
                                  type="range"
                                  min={-600}
                                  max={600}
                                  value={tKepsek.y}
                                  onChange={(e) =>
                                    updateSigImgTransform('kepsek', sigEditMode, {
                                      y: Number(e.target.value),
                                    })
                                  }
                                  className="w-full accent-blue-600 cursor-pointer"
                                />
                              </div>
                              <div>
                                <div className="flex items-center justify-between text-[10px] font-semibold mb-0.5">
                                  <span>Ukuran ({Math.round(tKepsek.scale * 100)}%)</span>
                                  <button
                                    type="button"
                                    onClick={() => resetSigImgTransform('kepsek', sigEditMode)}
                                    className="text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                                  >
                                    Reset
                                  </button>
                                </div>
                                <input
                                  type="range"
                                  min={20}
                                  max={450}
                                  value={Math.round(tKepsek.scale * 100)}
                                  onChange={(e) =>
                                    updateSigImgTransform('kepsek', sigEditMode, {
                                      scale: Number(e.target.value) / 100,
                                    })
                                  }
                                  className="w-full accent-blue-600 cursor-pointer"
                                />
                              </div>
                            </div>
                          </div>
                        );
                      })()}

                      {/* Card 2: Stempel Kepala Sekolah */}
                      {(() => {
                        const tStempel = getSigImgTransform('stempel', sigEditMode);
                        return (
                          <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-purple-200 dark:border-purple-800/80 space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-800 dark:text-slate-100">
                                  <Stamp className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />
                                  <span>Stempel Kepala Sekolah</span>
                                </span>
                                <label className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-slate-600 dark:text-slate-300 cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={draft.ttd_show_stempel !== false}
                                    onChange={(e) =>
                                      setDraft((p) => ({
                                        ...p,
                                        ttd_show_stempel: e.target.checked,
                                      }))
                                    }
                                    className="rounded accent-purple-600"
                                  />
                                  <span>Munculkan</span>
                                </label>
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5">
                                {draft.stempel_kepsek_url && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setSelectedSigRole({
                                        role: 'stempel',
                                        orientation: sigEditMode,
                                      })
                                    }
                                    className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-[10.5px] font-semibold cursor-pointer hover:bg-slate-200"
                                  >
                                    Pilih di Kertas
                                  </button>
                                )}
                                <label className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800 text-[11px] font-semibold cursor-pointer hover:bg-purple-100">
                                  <Upload className="w-3 h-3" />
                                  <span>Upload Stempel</span>
                                  <input
                                    type="file"
                                    accept="image/*"
                                    className="hidden"
                                    onChange={async (e) => {
                                      const f = e.target.files?.[0];
                                      if (!f) return;
                                      setPrintError('');
                                      try {
                                        const compressed = await compressSignatureFile(f);
                                        setDraft((p) => ({
                                          ...p,
                                          stempel_kepsek_url: compressed,
                                          ttd_show_images: true,
                                          ttd_show_stempel: true,
                                        }));
                                        setSelectedSigRole({
                                          role: 'stempel',
                                          orientation: sigEditMode,
                                        });
                                        setSavedNotice(
                                          'Gambar Stempel Kepala Sekolah ditambahkan. Klik "Simpan Format" untuk menyimpan ke database.'
                                        );
                                      } catch (err) {
                                        setPrintError(
                                          err instanceof Error
                                            ? err.message
                                            : 'Gagal memproses gambar stempel.'
                                        );
                                      }
                                      e.target.value = '';
                                    }}
                                  />
                                </label>
                                {draft.stempel_kepsek_url && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setDraft((p) => ({ ...p, stempel_kepsek_url: '' }))
                                    }
                                    className="px-2 py-1 rounded-lg bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-300 border border-rose-200 dark:border-rose-800 text-[11px] font-semibold cursor-pointer"
                                  >
                                    Hapus
                                  </button>
                                )}
                              </div>
                            </div>

                            {draft.stempel_kepsek_url && (
                              <div className="h-14 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-center p-1">
                                <img
                                  src={draft.stempel_kepsek_url}
                                  alt="Preview Stempel Kepala Sekolah"
                                  className="max-h-full max-w-full object-contain mix-blend-multiply"
                                />
                              </div>
                            )}

                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                              <div>
                                <div className="flex items-center justify-between text-[10px] font-semibold mb-0.5">
                                  <span>Geser X</span>
                                  <span className="font-mono-tabular">{tStempel.x}px</span>
                                </div>
                                <input
                                  type="range"
                                  min={-650}
                                  max={650}
                                  value={tStempel.x}
                                  onChange={(e) =>
                                    updateSigImgTransform('stempel', sigEditMode, {
                                      x: Number(e.target.value),
                                    })
                                  }
                                  className="w-full accent-purple-600 cursor-pointer"
                                />
                              </div>
                              <div>
                                <div className="flex items-center justify-between text-[10px] font-semibold mb-0.5">
                                  <span>Geser Y</span>
                                  <span className="font-mono-tabular">{tStempel.y}px</span>
                                </div>
                                <input
                                  type="range"
                                  min={-600}
                                  max={600}
                                  value={tStempel.y}
                                  onChange={(e) =>
                                    updateSigImgTransform('stempel', sigEditMode, {
                                      y: Number(e.target.value),
                                    })
                                  }
                                  className="w-full accent-purple-600 cursor-pointer"
                                />
                              </div>
                              <div>
                                <div className="flex items-center justify-between text-[10px] font-semibold mb-0.5">
                                  <span>Ukuran ({Math.round(tStempel.scale * 100)}%)</span>
                                  <button
                                    type="button"
                                    onClick={() => resetSigImgTransform('stempel', sigEditMode)}
                                    className="text-purple-600 dark:text-purple-400 hover:underline cursor-pointer"
                                  >
                                    Reset
                                  </button>
                                </div>
                                <input
                                  type="range"
                                  min={20}
                                  max={450}
                                  value={Math.round(tStempel.scale * 100)}
                                  onChange={(e) =>
                                    updateSigImgTransform('stempel', sigEditMode, {
                                      scale: Number(e.target.value) / 100,
                                    })
                                  }
                                  className="w-full accent-purple-600 cursor-pointer"
                                />
                              </div>
                            </div>
                          </div>
                        );
                      })()}

                      {/* Card 3: TTD Guru Wali */}
                      {(() => {
                        const tGuru = getSigImgTransform('guru', sigEditMode);
                        const targetGuruAccount =
                          isPerGuruMode && selectedGurus.length > 0
                            ? selectedGurus[0]
                            : currentUser?.role === 'Guru Wali'
                              ? currentUser
                              : null;
                        return (
                          <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <span className="text-[11px] font-bold text-slate-800 dark:text-slate-100">
                                  TTD Guru Wali
                                </span>
                                <label className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-slate-600 dark:text-slate-300 cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={draft.ttd_show_guru !== false}
                                    onChange={(e) =>
                                      setDraft((p) => ({ ...p, ttd_show_guru: e.target.checked }))
                                    }
                                    className="rounded accent-blue-600"
                                  />
                                  <span>Munculkan</span>
                                </label>
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5">
                                {(targetGuruAccount?.ttd_url || draft.ttd_guru_url) && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setSelectedSigRole({
                                        role: 'guru',
                                        orientation: sigEditMode,
                                      })
                                    }
                                    className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-[10.5px] font-semibold cursor-pointer hover:bg-slate-200"
                                  >
                                    Pilih di Kertas
                                  </button>
                                )}
                                {targetGuruAccount && (
                                  <label
                                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 text-[11px] font-semibold cursor-pointer hover:bg-indigo-100 ${
                                      savingGuruSig ? 'opacity-60 pointer-events-none' : ''
                                    }`}
                                    title={`Unggah TTD khusus milik akun ${targetGuruAccount.nama}`}
                                  >
                                    {savingGuruSig ? (
                                      <Loader2 className="w-3 h-3 animate-spin" />
                                    ) : (
                                      <Upload className="w-3 h-3" />
                                    )}
                                    <span>
                                      TTD {targetGuruAccount.nama.split(' ')[0]}
                                    </span>
                                    <input
                                      type="file"
                                      accept="image/*"
                                      className="hidden"
                                      onChange={async (e) => {
                                        const f = e.target.files?.[0];
                                        if (!f) return;
                                        setSavingGuruSig(true);
                                        setPrintError('');
                                        try {
                                          const compressed = await compressSignatureFile(f);
                                          await setDoc(
                                            doc(db, COLLECTIONS.users, targetGuruAccount.id),
                                            sanitizeUserForFirestore({
                                              ...targetGuruAccount,
                                              ttd_url: compressed,
                                            })
                                          );
                                          setDraft((p) => ({
                                            ...p,
                                            ttd_show_images: true,
                                            ttd_show_guru: true,
                                          }));
                                          setSelectedSigRole({
                                            role: 'guru',
                                            orientation: sigEditMode,
                                          });
                                          setSavedNotice(
                                            `Gambar TTD milik "${targetGuruAccount.nama}" berhasil disimpan ke akun.`
                                          );
                                        } catch (err) {
                                          setPrintError(
                                            err instanceof Error
                                              ? err.message
                                              : 'Gagal menyimpan gambar TTD guru.'
                                          );
                                        } finally {
                                          setSavingGuruSig(false);
                                        }
                                        e.target.value = '';
                                      }}
                                    />
                                  </label>
                                )}
                                {targetGuruAccount?.ttd_url && (
                                  <button
                                    type="button"
                                    disabled={savingGuruSig}
                                    onClick={async () => {
                                      setSavingGuruSig(true);
                                      setPrintError('');
                                      try {
                                        await setDoc(
                                          doc(db, COLLECTIONS.users, targetGuruAccount.id),
                                          sanitizeUserForFirestore({
                                            ...targetGuruAccount,
                                            ttd_url: '',
                                          })
                                        );
                                        setSavedNotice(
                                          `Gambar TTD khusus "${targetGuruAccount.nama}" dihapus.`
                                        );
                                      } catch (err) {
                                        setPrintError(
                                          err instanceof Error
                                            ? err.message
                                            : 'Gagal menghapus TTD guru.'
                                        );
                                      } finally {
                                        setSavingGuruSig(false);
                                      }
                                    }}
                                    className="px-2 py-1 rounded-lg bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-300 border border-rose-200 dark:border-rose-800 text-[11px] font-semibold cursor-pointer"
                                  >
                                    Hapus TTD {targetGuruAccount.nama.split(' ')[0]}
                                  </button>
                                )}
                                <label
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-[11px] font-semibold cursor-pointer hover:bg-slate-200"
                                  title="Gambar TTD cadangan/umum jika akun guru belum memiliki TTD pribadi"
                                >
                                  <Upload className="w-3 h-3" />
                                  <span>{targetGuruAccount ? 'TTD Default' : 'Upload PNG/JPG'}</span>
                                  <input
                                    type="file"
                                    accept="image/*"
                                    className="hidden"
                                    onChange={async (e) => {
                                      const f = e.target.files?.[0];
                                      if (!f) return;
                                      setPrintError('');
                                      try {
                                        const compressed = await compressSignatureFile(f);
                                        setDraft((p) => ({
                                          ...p,
                                          ttd_guru_url: compressed,
                                          ttd_show_images: true,
                                          ttd_show_guru: true,
                                        }));
                                        setSelectedSigRole({
                                          role: 'guru',
                                          orientation: sigEditMode,
                                        });
                                        setSavedNotice(
                                          'Gambar TTD Guru (Default) ditambahkan. Klik "Simpan Format" untuk menyimpan ke database.'
                                        );
                                      } catch (err) {
                                        setPrintError(
                                          err instanceof Error
                                            ? err.message
                                            : 'Gagal memproses gambar TTD guru.'
                                        );
                                      }
                                      e.target.value = '';
                                    }}
                                  />
                                </label>
                                {draft.ttd_guru_url && (
                                  <button
                                    type="button"
                                    onClick={() => setDraft((p) => ({ ...p, ttd_guru_url: '' }))}
                                    className="px-2 py-1 rounded-lg bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-300 border border-rose-200 dark:border-rose-800 text-[11px] font-semibold cursor-pointer"
                                  >
                                    Hapus Default
                                  </button>
                                )}
                              </div>
                            </div>

                            {(targetGuruAccount?.ttd_url || draft.ttd_guru_url) && (
                              <div className="h-12 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-center p-1 gap-2">
                                <img
                                  src={targetGuruAccount?.ttd_url || draft.ttd_guru_url}
                                  alt="Preview TTD Guru"
                                  className="max-h-full max-w-full object-contain mix-blend-multiply"
                                />
                                {targetGuruAccount?.ttd_url && (
                                  <span className="text-[10px] font-semibold text-indigo-700 bg-indigo-50 px-1.5 py-0.5 rounded">
                                    TTD Akun {targetGuruAccount.nama.split(' ')[0]}
                                  </span>
                                )}
                              </div>
                            )}

                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                              <div>
                                <div className="flex items-center justify-between text-[10px] font-semibold mb-0.5">
                                  <span>Geser X</span>
                                  <span className="font-mono-tabular">{tGuru.x}px</span>
                                </div>
                                <input
                                  type="range"
                                  min={-650}
                                  max={650}
                                  value={tGuru.x}
                                  onChange={(e) =>
                                    updateSigImgTransform('guru', sigEditMode, {
                                      x: Number(e.target.value),
                                    })
                                  }
                                  className="w-full accent-blue-600 cursor-pointer"
                                />
                              </div>
                              <div>
                                <div className="flex items-center justify-between text-[10px] font-semibold mb-0.5">
                                  <span>Geser Y</span>
                                  <span className="font-mono-tabular">{tGuru.y}px</span>
                                </div>
                                <input
                                  type="range"
                                  min={-600}
                                  max={600}
                                  value={tGuru.y}
                                  onChange={(e) =>
                                    updateSigImgTransform('guru', sigEditMode, {
                                      y: Number(e.target.value),
                                    })
                                  }
                                  className="w-full accent-blue-600 cursor-pointer"
                                />
                              </div>
                              <div>
                                <div className="flex items-center justify-between text-[10px] font-semibold mb-0.5">
                                  <span>Ukuran ({Math.round(tGuru.scale * 100)}%)</span>
                                  <button
                                    type="button"
                                    onClick={() => resetSigImgTransform('guru', sigEditMode)}
                                    className="text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                                  >
                                    Reset
                                  </button>
                                </div>
                                <input
                                  type="range"
                                  min={20}
                                  max={450}
                                  value={Math.round(tGuru.scale * 100)}
                                  onChange={(e) =>
                                    updateSigImgTransform('guru', sigEditMode, {
                                      scale: Number(e.target.value) / 100,
                                    })
                                  }
                                  className="w-full accent-blue-600 cursor-pointer"
                                />
                              </div>
                            </div>
                          </div>
                        );
                      })()}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-blue-200/70 dark:border-blue-800/60">
                      <span
                        className={`text-[10.5px] font-semibold ${
                          hasUnsavedChanges
                            ? 'text-amber-700 dark:text-amber-300'
                            : 'text-emerald-700 dark:text-emerald-300'
                        }`}
                      >
                        {hasUnsavedChanges
                          ? 'Perubahan posisi/ukuran belum disimpan. Klik simpan agar tetap sama untuk cetakan selanjutnya.'
                          : 'Tersimpan — posisi & ukuran TTD/Stempel otomatis dipakai untuk cetakan berikutnya.'}
                      </span>
                      <button
                        type="button"
                        onClick={handleSave}
                        disabled={saving}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer disabled:opacity-60 transition-colors shrink-0 ${
                          hasUnsavedChanges
                            ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs'
                            : 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700 hover:bg-emerald-50'
                        }`}
                      >
                        {saving ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : hasUnsavedChanges ? (
                          <Save className="w-3.5 h-3.5" />
                        ) : (
                          <Check className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {saving
                            ? 'Menyimpan...'
                            : hasUnsavedChanges
                              ? 'Simpan Ukuran & Posisi TTD/Stempel'
                              : 'Pengaturan TTD Tersimpan'}
                        </span>
                      </button>
                    </div>
                  </div>

                  {renderSignatureEditor(
                    `Kolom Tanda Tangan Kiri — ${sigEditMode === 'landscape' ? 'Lanskap' : 'Potret'}`,
                    'ttd_left_rows',
                    'left'
                  )}
                  {renderSignatureEditor(
                    `Kolom Tanda Tangan Kanan — ${sigEditMode === 'landscape' ? 'Lanskap' : 'Potret'}`,
                    'ttd_right_rows',
                    'right'
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Live F4 Scrollable Preview Viewport */}
        <div
          className={`print-only-root max-h-[calc(100vh-170px)] overflow-y-auto overflow-x-auto rounded-2xl bg-slate-200/75 dark:bg-slate-900/75 border border-slate-200 dark:border-slate-800 p-4 sm:p-6 ${
            showSettings && previewPos === 'side' ? 'xl:col-span-7' : ''
          }`}
        >
          <div
            className="print-zoom-wrapper flex flex-col items-center gap-6 mx-auto w-fit"
            style={{ zoom: previewZoom }}
            onClick={() => {
              if (Date.now() - justFinishedSigActionRef.current < 300) return;
              if (selectedSigRole) setSelectedSigRole(null);
              if (selectedTableId) setSelectedTableId(null);
            }}
          >
            {renderPages()}
          </div>
        </div>
      </div>
    </div>
  );
};
