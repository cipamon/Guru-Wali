import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Sparkles,
  Save,
  Loader2,
  Check,
  CalendarRange,
  CheckSquare,
  Square,
  Wand2,
  Search,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { doc, setDoc, writeBatch } from 'firebase/firestore';
import {
  COLLECTIONS,
  db,
  handleFirestoreError,
  OperationType,
  sanitizeStudentForFirestore,
} from '../lib/firebase';
import { calcAttendancePct } from '../lib/imageUtils';
import {
  ASPECT_META,
  buildUpdatedPerkembangan,
  clampAspectScore,
  createEmptySnapshot,
  EVALUASI_PERIODES,
  extractAndEstimateAspectScores,
  getSnapshotForPeriode,
  hasSnapshotContent,
  normalizeEvaluasiPeriode,
  sanitizeAspectScores,
} from '../lib/aspectPeriods';
import {
  downloadRecordsXlsTemplate,
  exportRecordsToPdf,
  exportRecordsToWord,
  exportRecordsToXls,
  importRecordsFromFile,
  triggerTablePrint,
} from '../lib/docExportImport';
import { GrowthTrackingChart } from './GrowthTrackingChart';
import { StudentInfoModal } from './StudentInfoModal';
import { DataActionsBar } from './DataActionsBar';
import type {
  AspectFieldKey,
  AspectScoreMap,
  EvaluasiPeriode,
  PerkembanganSnapshot,
  UserRole,
  WcLog,
  WcStudent,
} from '../types/waliconnect';

interface AttendanceAspectsViewProps {
  students: WcStudent[];
  logs: WcLog[];
  role: UserRole;
  linkedStudentId?: string;
  currentUserNip?: string;
}

const ASPECT_FIELDS: { key: AspectFieldKey; label: string; color: string }[] = ASPECT_META.map(
  (m) => ({
    key: m.key,
    label: m.numberedLabel,
    color: m.color,
  })
);

const MATRIX_HEADERS = [
  'NIS',
  'Nama Murid',
  'Kelas',
  'P1',
  'P2',
  'P3',
  'P4',
  'P5',
  'P6',
  'P7',
  'P8',
  'P9',
  '%',
  'Periode',
  'Akademik',
  'Karakter',
  'Sosial-Emosional',
  'Kedisiplinan',
  'Potensi & Minat',
];

function pickCell(row: Record<string, unknown>, ...keys: string[]): string {
  const entries = Object.entries(row);
  for (const key of keys) {
    const found = entries.find(
      ([k]) => k.trim().toLowerCase() === key.trim().toLowerCase()
    );
    if (found !== undefined && String(found[1] ?? '').trim()) {
      return String(found[1]).trim();
    }
  }
  return '';
}

function parseAttMark(val: string): boolean {
  const v = val.trim().toLowerCase();
  return ['v', '✓', '1', 'true', 'ya', 'hadir', 'y', 'x'].includes(v);
}

export const AttendanceAspectsView: React.FC<AttendanceAspectsViewProps> = ({
  students,
  logs,
  role,
  linkedStudentId,
  currentUserNip,
}) => {
  const canEdit = role === 'Guru Wali' || role === 'Admin';
  const [infoStudent, setInfoStudent] = useState<WcStudent | null>(null);
  const visibleStudents = canEdit
    ? students
    : students.filter((s) => {
        if (linkedStudentId) return s.id === linkedStudentId;
        if (role === 'Siswa' && currentUserNip?.trim()) {
          return s.nis.trim().toLowerCase() === currentUserNip.trim().toLowerCase();
        }
        return false;
      });

  const [selectedId, setSelectedId] = useState<string>(visibleStudents[0]?.id || '');
  const selectedStudent =
    visibleStudents.find((s) => s.id === selectedId) ?? visibleStudents[0] ?? null;

  const [activePeriode, setActivePeriode] = useState<EvaluasiPeriode>('3 Bulan');
  const [periodDrafts, setPeriodDrafts] = useState<
    Partial<Record<EvaluasiPeriode, PerkembanganSnapshot>>
  >({});
  const [saving, setSaving] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const [checkedIds, setCheckedIds] = useState<string[]>([]);
  const [matrixNotice, setMatrixNotice] = useState('');
  const [matrixError, setMatrixError] = useState('');
  const [matrixSearch, setMatrixSearch] = useState('');
  const [matrixClassFilter, setMatrixClassFilter] = useState('Semua');
  const [matrixPage, setMatrixPage] = useState(1);
  const [studentSelectFilter, setStudentSelectFilter] = useState('');
  const editorRef = useRef<HTMLDivElement | null>(null);

  const MATRIX_PAGE_SIZE = 25;

  const uniqueMatrixClasses = useMemo(
    () =>
      Array.from(new Set(visibleStudents.map((s) => s.kelas).filter(Boolean))).sort((a, b) =>
        a.localeCompare(b, 'id')
      ),
    [visibleStudents]
  );

  const filteredMatrixStudents = useMemo(() => {
    const q = matrixSearch.trim().toLowerCase();
    return visibleStudents.filter((s) => {
      if (matrixClassFilter !== 'Semua' && s.kelas !== matrixClassFilter) return false;
      if (!q) return true;
      return (
        s.nama_lengkap.toLowerCase().includes(q) ||
        s.nis.toLowerCase().includes(q) ||
        s.nisn.toLowerCase().includes(q) ||
        s.kelas.toLowerCase().includes(q)
      );
    });
  }, [visibleStudents, matrixSearch, matrixClassFilter]);

  const totalMatrixPages = Math.max(1, Math.ceil(filteredMatrixStudents.length / MATRIX_PAGE_SIZE));
  const safeMatrixPage = Math.min(matrixPage, totalMatrixPages);
  const pagedMatrixStudents = useMemo(
    () =>
      filteredMatrixStudents.slice(
        (safeMatrixPage - 1) * MATRIX_PAGE_SIZE,
        safeMatrixPage * MATRIX_PAGE_SIZE
      ),
    [filteredMatrixStudents, safeMatrixPage]
  );

  useEffect(() => {
    setMatrixPage(1);
  }, [matrixSearch, matrixClassFilter]);

  const filteredAspectSelectStudents = useMemo(() => {
    const q = studentSelectFilter.trim().toLowerCase();
    const matched = q
      ? visibleStudents.filter(
          (s) =>
            s.nama_lengkap.toLowerCase().includes(q) ||
            s.kelas.toLowerCase().includes(q) ||
            s.nis.toLowerCase().includes(q)
        )
      : visibleStudents;
    const sliced = matched.slice(0, 60);
    if (selectedStudent && !sliced.some((s) => s.id === selectedStudent.id)) {
      return [selectedStudent, ...sliced];
    }
    return sliced;
  }, [visibleStudents, studentSelectFilter, selectedStudent]);

  const visibleIdSet = useMemo(() => new Set(visibleStudents.map((s) => s.id)), [visibleStudents]);
  const activeChecked = useMemo(
    () => checkedIds.filter((id) => visibleIdSet.has(id)),
    [checkedIds, visibleIdSet]
  );
  const allSelected =
    filteredMatrixStudents.length > 0 &&
    filteredMatrixStudents.every((s) => activeChecked.includes(s.id));
  const targetStudents =
    activeChecked.length > 0
      ? visibleStudents.filter((s) => activeChecked.includes(s.id))
      : filteredMatrixStudents;

  const toggleSelect = (id: string) => {
    setCheckedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleSelectAll = () => {
    const scopeIds = filteredMatrixStudents.map((s) => s.id);
    if (allSelected) {
      const scopeSet = new Set(scopeIds);
      setCheckedIds((prev) => prev.filter((id) => !scopeSet.has(id)));
    } else {
      setCheckedIds((prev) => Array.from(new Set([...prev, ...scopeIds])));
    }
  };

  useEffect(() => {
    if (selectedStudent) {
      const nextPeriod = normalizeEvaluasiPeriode(selectedStudent.perkembangan?.periode);
      setActivePeriode(nextPeriod);
      setPeriodDrafts({
        '3 Bulan': getSnapshotForPeriode(selectedStudent.perkembangan, '3 Bulan'),
        '6 Bulan': getSnapshotForPeriode(selectedStudent.perkembangan, '6 Bulan'),
        '9 Bulan': getSnapshotForPeriode(selectedStudent.perkembangan, '9 Bulan'),
        '1 Tahun': getSnapshotForPeriode(selectedStudent.perkembangan, '1 Tahun'),
      });
    } else {
      setPeriodDrafts({});
    }
  }, [selectedStudent?.id, selectedStudent?.updated_at]);

  const currentDraft: PerkembanganSnapshot =
    periodDrafts[activePeriode] ??
    getSnapshotForPeriode(selectedStudent?.perkembangan, activePeriode) ??
    createEmptySnapshot();

  const updateCurrentField = (key: AspectFieldKey, value: string) => {
    setPeriodDrafts((prev) => ({
      ...prev,
      [activePeriode]: {
        ...(prev[activePeriode] ??
          getSnapshotForPeriode(selectedStudent?.perkembangan, activePeriode)),
        [key]: value,
      },
    }));
  };

  const updateCurrentScore = (key: AspectFieldKey, rawValue: string) => {
    const parsed = clampAspectScore(rawValue);
    setPeriodDrafts((prev) => {
      const base =
        prev[activePeriode] ??
        getSnapshotForPeriode(selectedStudent?.perkembangan, activePeriode);
      const nextScores: AspectScoreMap = { ...(base.scores || {}) };
      if (parsed === undefined) {
        delete nextScores[key];
      } else {
        nextScores[key] = parsed;
      }
      const cleaned = sanitizeAspectScores(nextScores);
      const nextSnap: PerkembanganSnapshot = {
        akademik: base.akademik,
        karakter: base.karakter,
        sosial_emosional: base.sosial_emosional,
        kedisiplinan: base.kedisiplinan,
        potensi_minat: base.potensi_minat,
        ...(cleaned ? { scores: cleaned } : {}),
        ...(base.updated_at ? { updated_at: base.updated_at } : {}),
      };
      return {
        ...prev,
        [activePeriode]: nextSnap,
      };
    });
  };

  const handleApplyEstimatedScores = (
    periode: EvaluasiPeriode,
    scores: Required<AspectScoreMap>
  ) => {
    setActivePeriode(periode);
    setPeriodDrafts((prev) => {
      const base =
        prev[periode] ??
        getSnapshotForPeriode(selectedStudent?.perkembangan, periode);
      return {
        ...prev,
        [periode]: {
          ...base,
          scores,
        },
      };
    });
    setStatusMsg(
      `Skor awal periode ${periode} diisi dari catatan & presensi. Sesuaikan angka 0–100 lalu klik Simpan.`
    );
    setErrorMsg('');
  };

  const handleFillScoresForActivePeriod = () => {
    if (!selectedStudent) return;
    const est = extractAndEstimateAspectScores(
      currentDraft,
      calcAttendancePct(selectedStudent.kehadiran),
      activePeriode
    );
    if (!est.scores) {
      setErrorMsg(
        `Isi minimal satu catatan aspek pada periode ${activePeriode} terlebih dahulu sebelum menghitung skor awal.`
      );
      return;
    }
    handleApplyEstimatedScores(activePeriode, est.scores);
  };

  const handleToggleSession = async (student: WcStudent, sessionIndex: number) => {
    if (!canEdit) return;
    const current = Array.isArray(student.kehadiran)
      ? [...student.kehadiran]
      : Array(9).fill(false);
    while (current.length < 9) current.push(false);
    current[sessionIndex] = !current[sessionIndex];

    try {
      const payload = sanitizeStudentForFirestore({
        ...student,
        kehadiran: current,
        updated_at: new Date().toISOString(),
      });
      await setDoc(doc(db, COLLECTIONS.students, student.id), payload);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `${COLLECTIONS.students}/${student.id}`);
    }
  };

  const handleBulkResetAttendance = async () => {
    setMatrixError('');
    setMatrixNotice('');
    try {
      const now = new Date().toISOString();
      const targets = visibleStudents.filter((s) => activeChecked.includes(s.id));
      for (let i = 0; i < targets.length; i += 350) {
        const batch = writeBatch(db);
        targets.slice(i, i + 350).forEach((st) => {
          batch.set(
            doc(db, COLLECTIONS.students, st.id),
            sanitizeStudentForFirestore({
              ...st,
              kehadiran: Array(9).fill(false),
              updated_at: now,
            })
          );
        });
        await batch.commit();
      }
      setMatrixNotice(`Presensi P1–P9 untuk ${activeChecked.length} murid berhasil direset.`);
      setCheckedIds((prev) => prev.filter((id) => !activeChecked.includes(id)));
    } catch (err) {
      setMatrixError(err instanceof Error ? err.message : 'Gagal mereset presensi murid.');
    }
  };

  const handleDownloadTemplateXls = () => {
    const sample = visibleStudents[0];
    downloadRecordsXlsTemplate(
      [
        {
          NIS: sample?.nis || '2025001',
          'Nama Murid': sample?.nama_lengkap || 'Ahmad Rizky Pratama',
          Kelas: sample?.kelas || 'XI IPA 1',
          P1: 'v',
          P2: 'v',
          P3: 'v',
          P4: '-',
          P5: '-',
          P6: '-',
          P7: '-',
          P8: '-',
          P9: '-',
          Periode: activePeriode,
          Akademik: 'Menunjukkan peningkatan konsisten pada mata pelajaran inti.',
          Karakter: 'Sopan, disiplin, dan aktif membantu teman.',
          'Sosial-Emosional': 'Mampu beradaptasi dan mengelola emosi dengan baik.',
          Kedisiplinan: 'Tertib mengikuti seluruh sesi perwalian.',
          'Potensi & Minat': 'Antusias pada bidang riset dan teknologi.',
        },
      ],
      [
        'Petunjuk Import Presensi & 5 Aspek Perkembangan WaliConnect Pro',
        '1. Cocokkan baris murid berdasarkan kolom NIS atau Nama Murid yang sudah terdaftar.',
        '2. Kolom P1–P9 diisi v / Hadir / 1 jika hadir, atau - jika tidak hadir.',
        '3. Periode diisi: 3 Bulan, 6 Bulan, 9 Bulan, atau 1 Tahun.',
      ],
      'Presensi_5Aspek',
      'Template_Presensi_5Aspek.xlsx'
    );
  };

  const handleDownloadTemplateWord = async () => {
    const sample = visibleStudents[0];
    await exportRecordsToWord(
      'TEMPLATE IMPORT PRESENSI P1–P9 & 5 ASPEK',
      'Sesuaikan NIS / Nama Murid dengan data murid terdaftar, isi kolom P1–P9 dan 5 aspek, lalu simpan .docx.',
      MATRIX_HEADERS.filter((h) => h !== '%'),
      [
        [
          sample?.nis || '2025001',
          sample?.nama_lengkap || 'Ahmad Rizky Pratama',
          sample?.kelas || 'XI IPA 1',
          'v',
          'v',
          'v',
          '-',
          '-',
          '-',
          '-',
          '-',
          '-',
          activePeriode,
          'Peningkatan konsisten.',
          'Disiplin & bertanggung jawab.',
          'Adaptif.',
          'Tertib.',
          'Minat riset.',
        ],
      ],
      'Template_Presensi_5Aspek.docx',
      true
    );
  };

  const handleImportFile = async (file: File) => {
    setMatrixError('');
    setMatrixNotice('');
    try {
      const rows = await importRecordsFromFile(file);
      const byNis = new Map<string, WcStudent>();
      const byNama = new Map<string, WcStudent>();
      visibleStudents.forEach((s) => {
        if (s.nis.trim()) byNis.set(s.nis.trim().toLowerCase(), s);
        if (s.nama_lengkap.trim()) byNama.set(s.nama_lengkap.trim().toLowerCase(), s);
      });

      const updates: WcStudent[] = [];
      const now = new Date().toISOString();

      for (const row of rows) {
        const nis = pickCell(row, 'NIS');
        const nama = pickCell(row, 'Nama Murid', 'Nama');
        const matched =
          (nis ? byNis.get(nis.toLowerCase()) : undefined) ||
          (nama ? byNama.get(nama.toLowerCase()) : undefined);
        if (!matched) continue;

        const nextKehadiran = Array.from({ length: 9 }, (_, i) => {
          const raw = pickCell(row, `P${i + 1}`);
          return raw ? parseAttMark(raw) : Boolean(matched.kehadiran?.[i]);
        });

        const periode = normalizeEvaluasiPeriode(pickCell(row, 'Periode') || activePeriode);
        const existingSnap = getSnapshotForPeriode(matched.perkembangan, periode);
        const akademik = pickCell(row, 'Akademik') || existingSnap.akademik;
        const karakter = pickCell(row, 'Karakter') || existingSnap.karakter;
        const sosial =
          pickCell(row, 'Sosial-Emosional', 'Sosial Emosional') ||
          existingSnap.sosial_emosional;
        const disiplin = pickCell(row, 'Kedisiplinan') || existingSnap.kedisiplinan;
        const potensi =
          pickCell(row, 'Potensi & Minat', 'Potensi') || existingSnap.potensi_minat;

        const nextPerkembangan = buildUpdatedPerkembangan(matched.perkembangan, periode, {
          akademik,
          karakter,
          sosial_emosional: sosial,
          kedisiplinan: disiplin,
          potensi_minat: potensi,
        });

        updates.push(
          sanitizeStudentForFirestore({
            ...matched,
            kehadiran: nextKehadiran,
            perkembangan: nextPerkembangan,
            updated_at: now,
          })
        );
      }

      if (updates.length === 0) {
        throw new Error(
          'Tidak ada murid yang cocok berdasarkan NIS atau Nama Murid pada file yang diunggah.'
        );
      }

      for (let i = 0; i < updates.length; i += 350) {
        const batch = writeBatch(db);
        updates.slice(i, i + 350).forEach((item) => {
          batch.set(doc(db, COLLECTIONS.students, item.id), item);
        });
        await batch.commit();
      }

      setMatrixNotice(
        `Berhasil memperbarui presensi & evaluasi 5 aspek untuk ${updates.length} murid.`
      );
    } catch (err) {
      setMatrixError(err instanceof Error ? err.message : 'Gagal mengimpor file presensi.');
    }
  };

  const toMatrixRows = (items: WcStudent[]) =>
    items.map((st) => {
      const snap = getSnapshotForPeriode(st.perkembangan, activePeriode);
      return [
        st.nis,
        st.nama_lengkap,
        st.kelas,
        ...Array.from({ length: 9 }, (_, i) => (st.kehadiran?.[i] ? 'v' : '-')),
        `${calcAttendancePct(st.kehadiran)}%`,
        activePeriode,
        snap.akademik || '-',
        snap.karakter || '-',
        snap.sosial_emosional || '-',
        snap.kedisiplinan || '-',
        snap.potensi_minat || '-',
      ];
    });

  const handleAiFillAspects = async () => {
    if (!selectedStudent) return;
    setErrorMsg('');
    setStatusMsg('');
    setAiBusy(true);

    try {
      const recentLogs = logs
        .filter((l) => l.student_id === selectedStudent.id)
        .slice(0, 5)
        .map((l) => `${l.kategori} (${l.tanggal}): ${l.topik} - ${l.uraian}`);

      const res = await fetch('/api/ai/lima-aspek', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          studentName: selectedStudent.nama_lengkap,
          kelas: selectedStudent.kelas,
          periode: activePeriode,
          rencanaLulus: selectedStudent.rencana_lulus,
          attendancePct: calcAttendancePct(selectedStudent.kehadiran),
          recentLogs,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gagal menghubungi AI.');

      const a = data.aspects || {};
      setPeriodDrafts((prev) => {
        const base =
          prev[activePeriode] ??
          getSnapshotForPeriode(selectedStudent.perkembangan, activePeriode);
        return {
          ...prev,
          [activePeriode]: {
            ...base,
            akademik: a.akademik || base.akademik,
            karakter: a.karakter || base.karakter,
            sosial_emosional: a.sosial_emosional || base.sosial_emosional,
            kedisiplinan: a.kedisiplinan || base.kedisiplinan,
            potensi_minat: a.potensi_minat || base.potensi_minat,
          },
        };
      });
      setStatusMsg(
        `Draft 5 aspek periode ${activePeriode} berhasil disusun AI (Structured JSON). Tinjau lalu klik Simpan.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyusun 5 aspek AI.');
    } finally {
      setAiBusy(false);
    }
  };

  const handleSaveAspects = async () => {
    if (!selectedStudent) return;
    setSaving(true);
    setStatusMsg('');
    setErrorMsg('');
    try {
      const nextPerkembangan = buildUpdatedPerkembangan(
        selectedStudent.perkembangan,
        activePeriode,
        currentDraft
      );
      await setDoc(
        doc(db, COLLECTIONS.students, selectedStudent.id),
        sanitizeStudentForFirestore({
          ...selectedStudent,
          perkembangan: nextPerkembangan,
          updated_at: new Date().toISOString(),
        })
      );
      setStatusMsg(
        `Evaluasi 5 Aspek Perkembangan (Lampiran B) periode ${activePeriode} berhasil disimpan.`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `${COLLECTIONS.students}/${selectedStudent.id}`);
    } finally {
      setSaving(false);
    }
  };

  const activePeriodMeta = EVALUASI_PERIODES.find((p) => p.value === activePeriode);

  return (
    <div className="space-y-6">
      {/* Lampiran D: Presensi Pertemuan 1-9 Matrix */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Matriks Presensi Pertemuan 1–9 (Lampiran D) &amp; Rekap 5 Aspek
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {canEdit
              ? 'Centang sesi ke-1 hingga ke-9 untuk menghitung persentase kehadiran perwalian secara otomatis.'
              : 'Rekap kehadiran bimbingan perwalian sesi 1 sampai dengan sesi 9.'}
          </p>
        </div>

        <DataActionsBar
          totalCount={filteredMatrixStudents.length}
          selectedCount={activeChecked.length}
          allSelected={allSelected}
          onToggleSelectAll={toggleSelectAll}
          canManage={canEdit}
          onEditSelected={() => {
            if (activeChecked[0]) {
              setSelectedId(activeChecked[0]);
              setMatrixNotice('Murid dimuat ke form Evaluasi 5 Aspek Perkembangan di bawah.');
            }
          }}
          onBulkDelete={handleBulkResetAttendance}
          bulkDeleteLabel="reset presensi P1–P9"
          onDownloadTemplateXls={handleDownloadTemplateXls}
          onDownloadTemplateWord={handleDownloadTemplateWord}
          onImportFile={handleImportFile}
          onExportXls={() =>
            exportRecordsToXls(
              targetStudents.map((st) => {
                const snap = getSnapshotForPeriode(st.perkembangan, activePeriode);
                return {
                  NIS: st.nis,
                  'Nama Murid': st.nama_lengkap,
                  Kelas: st.kelas,
                  P1: st.kehadiran?.[0] ? 'v' : '-',
                  P2: st.kehadiran?.[1] ? 'v' : '-',
                  P3: st.kehadiran?.[2] ? 'v' : '-',
                  P4: st.kehadiran?.[3] ? 'v' : '-',
                  P5: st.kehadiran?.[4] ? 'v' : '-',
                  P6: st.kehadiran?.[5] ? 'v' : '-',
                  P7: st.kehadiran?.[6] ? 'v' : '-',
                  P8: st.kehadiran?.[7] ? 'v' : '-',
                  P9: st.kehadiran?.[8] ? 'v' : '-',
                  Kehadiran: `${calcAttendancePct(st.kehadiran)}%`,
                  Periode: activePeriode,
                  Akademik: snap.akademik || '-',
                  Karakter: snap.karakter || '-',
                  'Sosial-Emosional': snap.sosial_emosional || '-',
                  Kedisiplinan: snap.kedisiplinan || '-',
                  'Potensi & Minat': snap.potensi_minat || '-',
                };
              }),
              'Presensi_5Aspek',
              'Presensi_5Aspek_WaliConnect.xlsx'
            )
          }
          onExportPdf={() =>
            exportRecordsToPdf(
              `MATRIKS PRESENSI P1–P9 & EVALUASI 5 ASPEK (${activePeriode})`,
              `Jumlah Murid: ${targetStudents.length}`,
              MATRIX_HEADERS,
              toMatrixRows(targetStudents),
              'Presensi_5Aspek_WaliConnect.pdf',
              true
            )
          }
          onExportWord={() =>
            exportRecordsToWord(
              `MATRIKS PRESENSI P1–P9 & EVALUASI 5 ASPEK (${activePeriode})`,
              `Jumlah Murid: ${targetStudents.length}`,
              MATRIX_HEADERS,
              toMatrixRows(targetStudents),
              'Presensi_5Aspek_WaliConnect.docx',
              true
            )
          }
          onPrint={() =>
            triggerTablePrint({
              title: `MATRIKS PRESENSI P1–P9 & EVALUASI 5 ASPEK (${activePeriode})`,
              subtitle: `Jumlah Murid: ${targetStudents.length}`,
              headers: MATRIX_HEADERS,
              rows: toMatrixRows(targetStudents),
              landscape: true,
            })
          }
          notice={matrixNotice}
          error={matrixError}
        />

        {visibleStudents.length > 10 && (
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="relative flex-1 min-w-[200px] max-w-sm">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={matrixSearch}
                onChange={(e) => setMatrixSearch(e.target.value)}
                placeholder="Cari nama, NIS, NISN, atau kelas murid..."
                className="w-full pl-8 pr-3 py-1.5 rounded-xl text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {uniqueMatrixClasses.length > 1 && (
                <select
                  value={matrixClassFilter}
                  onChange={(e) => setMatrixClassFilter(e.target.value)}
                  className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200"
                >
                  <option value="Semua">Semua Kelas ({visibleStudents.length})</option>
                  {uniqueMatrixClasses.map((cls) => (
                    <option key={cls} value={cls}>
                      {cls}
                    </option>
                  ))}
                </select>
              )}
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Menampilkan {pagedMatrixStudents.length} dari {filteredMatrixStudents.length} murid
              </span>
            </div>
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
              <tr>
                <th className="py-3 px-3 w-10">
                  <button
                    type="button"
                    onClick={toggleSelectAll}
                    title="Pilih Semua"
                    className="p-0.5 text-slate-500 hover:text-blue-600 cursor-pointer"
                  >
                    {allSelected ? (
                      <CheckSquare className="w-4 h-4 text-blue-600" />
                    ) : (
                      <Square className="w-4 h-4" />
                    )}
                  </button>
                </th>
                <th className="py-3 px-4 font-bold">Nama Murid</th>
                <th className="py-3 px-3 font-bold">Kelas</th>
                {Array.from({ length: 9 }, (_, i) => (
                  <th key={i} className="py-3 px-2 font-bold text-center font-mono-tabular">
                    P{i + 1}
                  </th>
                ))}
                <th className="py-3 px-4 font-bold text-right">Kehadiran</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {pagedMatrixStudents.map((st) => {
                const pct = calcAttendancePct(st.kehadiran);
                const isChecked = activeChecked.includes(st.id);
                return (
                  <tr
                    key={st.id}
                    className={`hover:bg-slate-50 dark:hover:bg-slate-800/40 ${
                      isChecked
                        ? 'bg-blue-50/70 dark:bg-blue-950/30'
                        : selectedStudent?.id === st.id
                          ? 'bg-blue-50/40 dark:bg-blue-950/20'
                          : ''
                    }`}
                  >
                    <td className="py-3 px-3">
                      <button
                        type="button"
                        onClick={() => toggleSelect(st.id)}
                        className="p-0.5 text-slate-500 hover:text-blue-600 cursor-pointer"
                      >
                        {isChecked ? (
                          <CheckSquare className="w-4 h-4 text-blue-600" />
                        ) : (
                          <Square className="w-4 h-4" />
                        )}
                      </button>
                    </td>
                    <td className="py-3 px-4 font-semibold text-slate-900 dark:text-white">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedId(st.id);
                          setInfoStudent(st);
                        }}
                        title="Klik nama untuk melihat pop-up informasi murid"
                        className="text-left font-bold hover:text-blue-600 dark:hover:text-blue-400 hover:underline cursor-pointer"
                      >
                        {st.nama_lengkap}
                      </button>
                    </td>
                    <td className="py-3 px-3 text-slate-500 dark:text-slate-400">{st.kelas}</td>
                    {Array.from({ length: 9 }, (_, idx) => {
                      const checked = Boolean(st.kehadiran?.[idx]);
                      return (
                        <td key={idx} className="py-3 px-2 text-center">
                          <button
                            type="button"
                            disabled={!canEdit}
                            onClick={() => handleToggleSession(st, idx)}
                            aria-label={`Sesi ${idx + 1} ${st.nama_lengkap}`}
                            className={`w-6 h-6 rounded-md inline-flex items-center justify-center border transition-colors ${
                              checked
                                ? 'bg-blue-600 border-blue-600 text-white'
                                : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-transparent'
                            } ${canEdit ? 'cursor-pointer hover:border-blue-500' : 'cursor-default'}`}
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      );
                    })}
                    <td className="py-3 px-4 text-right font-mono-tabular font-bold text-blue-600 dark:text-blue-400">
                      {pct}%
                    </td>
                  </tr>
                );
              })}
              {pagedMatrixStudents.length === 0 && (
                <tr>
                  <td colSpan={13} className="py-8 text-center text-slate-500">
                    {visibleStudents.length === 0
                      ? 'Belum ada data murid.'
                      : 'Tidak ada murid yang cocok dengan filter.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {totalMatrixPages > 1 && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
            <span className="text-slate-500 dark:text-slate-400">
              Halaman <strong>{safeMatrixPage}</strong> dari <strong>{totalMatrixPages}</strong>
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safeMatrixPage <= 1}
                onClick={() => setMatrixPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Sebelumnya</span>
              </button>
              <button
                type="button"
                disabled={safeMatrixPage >= totalMatrixPages}
                onClick={() => setMatrixPage((p) => Math.min(totalMatrixPages, p + 1))}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 disabled:opacity-40 cursor-pointer"
              >
                <span>Berikutnya</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Visual Growth Tracking Chart (Recharts) */}
      {selectedStudent && (
        <GrowthTrackingChart
          student={selectedStudent}
          activePeriode={activePeriode}
          periodDrafts={periodDrafts}
          canEdit={canEdit}
          onSelectPeriode={(p) => {
            setActivePeriode(p);
            setStatusMsg('');
            setErrorMsg('');
          }}
          onApplyEstimatedScores={handleApplyEstimatedScores}
          onFocusEditor={() => {
            editorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }}
        />
      )}

      {/* Lampiran B: Evaluasi 5 Aspek Perkembangan */}
      {selectedStudent && (
        <div
          ref={editorRef}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Evaluasi 5 Aspek Perkembangan Murid (Lampiran B)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Murid terpilih:{' '}
                <button
                  type="button"
                  onClick={() => setInfoStudent(selectedStudent)}
                  title="Klik nama untuk melihat pop-up informasi murid"
                  className="font-bold text-slate-900 dark:text-white hover:text-blue-600 dark:hover:text-blue-400 hover:underline cursor-pointer"
                >
                  {selectedStudent.nama_lengkap}
                </button>{' '}
                ({selectedStudent.kelas}) · Siklus{' '}
                <strong>{activePeriode}</strong> ({activePeriodMeta?.hint})
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {visibleStudents.length > 1 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {visibleStudents.length > 60 && (
                    <input
                      type="text"
                      value={studentSelectFilter}
                      onChange={(e) => setStudentSelectFilter(e.target.value)}
                      placeholder="Filter murid..."
                      className="w-36 px-2.5 py-2 rounded-xl text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
                    />
                  )}
                  <select
                    value={selectedStudent.id}
                    onChange={(e) => setSelectedId(e.target.value)}
                    className="max-w-[230px] px-3 py-2 rounded-xl text-xs font-semibold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                  >
                    {filteredAspectSelectStudents.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.nama_lengkap} ({s.kelas})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {canEdit && (
                <>
                  <button
                    type="button"
                    onClick={handleFillScoresForActivePeriod}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold cursor-pointer whitespace-nowrap"
                  >
                    <Wand2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    <span>Hitung Skor Awal</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleAiFillAspects}
                    disabled={aiBusy}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-60 whitespace-nowrap"
                  >
                    {aiBusy ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5" />
                    )}
                    <span>Isi 5 Aspek AI ({activePeriode})</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Period Tabs: 3 Bulan, 6 Bulan, 9 Bulan, 1 Tahun */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
              <CalendarRange className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
              <span>Periode Evaluasi Berkala:</span>
            </div>
            <div className="grid grid-cols-2 sm:flex items-center gap-1.5">
              {EVALUASI_PERIODES.map((p) => {
                const isSelected = activePeriode === p.value;
                const savedSnap = getSnapshotForPeriode(selectedStudent.perkembangan, p.value);
                const filled = hasSnapshotContent(savedSnap);
                return (
                  <button
                    key={p.value}
                    type="button"
                    onClick={() => {
                      setActivePeriode(p.value);
                      setStatusMsg('');
                      setErrorMsg('');
                    }}
                    className={`inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      isSelected
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span>{p.label}</span>
                    {filled && (
                      <span
                        title="Sudah ada catatan tersimpan"
                        className={`w-1.5 h-1.5 rounded-full ${
                          isSelected ? 'bg-emerald-300' : 'bg-emerald-500'
                        }`}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {statusMsg && (
            <div className="px-4 py-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-700 dark:text-emerald-300 font-medium">
              {statusMsg}
            </div>
          )}
          {errorMsg && (
            <div className="px-4 py-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 font-medium">
              {errorMsg}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {ASPECT_FIELDS.map((field) => {
              const scoreVal = currentDraft.scores?.[field.key];
              return (
                <div
                  key={field.key}
                  className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-800 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-3">
                    <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-100">
                      <span
                        className="w-2.5 h-2.5 rounded-xs shrink-0"
                        style={{ backgroundColor: field.color }}
                      />
                      <span>{field.label}</span>
                    </label>
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        Skor:
                      </span>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        disabled={!canEdit}
                        value={scoreVal ?? ''}
                        onChange={(e) => updateCurrentScore(field.key, e.target.value)}
                        placeholder="—"
                        aria-label={`Skor ${field.label}`}
                        className="w-16 px-2 py-1 rounded-lg text-xs font-mono-tabular font-bold text-right bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white disabled:opacity-80"
                      />
                    </div>
                  </div>

                  {canEdit && (
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={scoreVal ?? 75}
                      onChange={(e) => updateCurrentScore(field.key, e.target.value)}
                      aria-label={`Slider skor ${field.label}`}
                      className="w-full h-1.5 accent-blue-600 cursor-pointer"
                    />
                  )}

                  <textarea
                    rows={3}
                    disabled={!canEdit}
                    value={currentDraft[field.key]}
                    onChange={(e) => updateCurrentField(field.key, e.target.value)}
                    placeholder={`Tuliskan catatan perkembangan ${field.label.toLowerCase()} untuk periode ${activePeriode}...`}
                    className="w-full px-3 py-2 rounded-xl text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white disabled:opacity-80"
                  />
                </div>
              );
            })}
          </div>

          {canEdit && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Setiap periode (3 Bulan, 6 Bulan, 9 Bulan, 1 Tahun) disimpan terpisah sebagai riwayat Lampiran B.
              </p>
              <button
                type="button"
                onClick={handleSaveAspects}
                disabled={saving}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                {saving ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                <span>Simpan Evaluasi {activePeriode}</span>
              </button>
            </div>
          )}
        </div>
      )}
      <StudentInfoModal
        student={infoStudent}
        onClose={() => setInfoStudent(null)}
        logsCount={
          infoStudent ? logs.filter((l) => l.student_id === infoStudent.id).length : undefined
        }
      />
    </div>
  );
};
