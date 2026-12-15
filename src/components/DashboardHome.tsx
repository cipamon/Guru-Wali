import React, { useMemo, useState } from 'react';
import {
  Users,
  CalendarCheck,
  BookOpen,
  AlertCircle,
  ArrowRight,
  Calendar,
  MapPin,
  Clock,
  Sparkles,
  CheckCircle2,
  MessageSquare,
  Plus,
  ChevronLeft,
  ChevronRight,
  Target,
  Award,
  HeartHandshake,
  ShieldCheck,
  GraduationCap,
} from 'lucide-react';
import { doc, setDoc } from 'firebase/firestore';
import {
  COLLECTIONS,
  db,
  handleFirestoreError,
  OperationType,
  resolveLinkedStudentForUser,
  sanitizeLogForFirestore,
} from '../lib/firebase';
import { calcAttendancePct } from '../lib/imageUtils';
import {
  EVALUASI_PERIODES,
  getSnapshotForPeriode,
  hasSnapshotContent,
  normalizeEvaluasiPeriode,
} from '../lib/aspectPeriods';
import {
  AttendanceLineChart,
  CategoryStackedBarChart,
  JournalDonutChart,
} from './D3Charts';
import { SmartPhoto } from './SmartPhoto';
import { StudentInfoModal } from './StudentInfoModal';
import { UserAvatar } from './UserAvatar';
import heroWorkspaceImg from '../assets/images/hero_dashboard_workspace_1796001276004.jpg';
import type {
  EvaluasiPeriode,
  KanbanStatus,
  NavTabId,
  WcAnnouncement,
  WcLog,
  WcStudent,
  WcUser,
} from '../types/waliconnect';

interface DashboardHomeProps {
  currentUser: WcUser;
  users: WcUser[];
  students: WcStudent[];
  logs: WcLog[];
  announcements: WcAnnouncement[];
  darkMode: boolean;
  onNavigate: (tab: NavTabId, studentId?: string) => void;
}

const KANBAN_COLS: KanbanStatus[] = [
  'Dalam Proses',
  'Perlu Tindak Lanjut',
  'Selesai Tertangani',
];

const KpiSparkline: React.FC<{ color: string; path: string; areaPath: string; id: string }> = ({
  color,
  path,
  areaPath,
  id,
}) => (
  <svg viewBox="0 0 120 34" className="w-full h-8 mt-2 overflow-visible" aria-hidden="true">
    <defs>
      <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor={color} stopOpacity="0.28" />
        <stop offset="100%" stopColor={color} stopOpacity="0.02" />
      </linearGradient>
    </defs>
    <path d={areaPath} fill={`url(#${id})`} />
    <path d={path} fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const MONTH_NAMES_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

const SHORT_MONTHS_ID = [
  'JAN',
  'FEB',
  'MAR',
  'APR',
  'MEI',
  'JUN',
  'JUL',
  'AGU',
  'SEP',
  'OKT',
  'NOV',
  'DES',
];

const DAY_HEADERS = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

function parseMonthDayBadge(dateStr?: string): { month: string; day: string } {
  if (!dateStr) return { month: 'INFO', day: '--' };
  const parts = dateStr.split('-');
  if (parts.length === 3) {
    const m = parseInt(parts[1], 10);
    const d = parseInt(parts[2], 10);
    if (!Number.isNaN(m) && !Number.isNaN(d) && m >= 1 && m <= 12) {
      return { month: SHORT_MONTHS_ID[m - 1], day: String(d) };
    }
  }
  return { month: 'AGENDA', day: dateStr.slice(-2) || '--' };
}

export const DashboardHome: React.FC<DashboardHomeProps> = ({
  currentUser,
  users,
  students,
  logs,
  announcements,
  darkMode,
  onNavigate,
}) => {
  const [aspectPeriodeOverride, setAspectPeriodeOverride] = useState<EvaluasiPeriode | null>(null);
  const [infoStudent, setInfoStudent] = useState<WcStudent | null>(null);

  const now = new Date();
  const [calYear, setCalYear] = useState(now.getFullYear());
  const [calMonth, setCalMonth] = useState(now.getMonth());

  const calendarCells = useMemo(() => {
    const firstDay = new Date(calYear, calMonth, 1).getDay();
    const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
    const prevMonthDays = new Date(calYear, calMonth, 0).getDate();
    const cells: { day: number; inMonth: boolean; dateKey: string }[] = [];

    for (let i = firstDay - 1; i >= 0; i--) {
      const d = prevMonthDays - i;
      const m = calMonth === 0 ? 12 : calMonth;
      const y = calMonth === 0 ? calYear - 1 : calYear;
      cells.push({
        day: d,
        inMonth: false,
        dateKey: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
      });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({
        day: d,
        inMonth: true,
        dateKey: `${calYear}-${String(calMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
      });
    }
    const remaining = 35 - cells.length > 0 ? 35 - cells.length : 42 - cells.length;
    for (let d = 1; d <= remaining; d++) {
      const m = calMonth === 11 ? 1 : calMonth + 2;
      const y = calMonth === 11 ? calYear + 1 : calYear;
      cells.push({
        day: d,
        inMonth: false,
        dateKey: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
      });
    }
    return cells;
  }, [calYear, calMonth]);

  const announcementDateSet = useMemo(() => {
    return new Set(announcements.map((a) => a.tanggal));
  }, [announcements]);

  const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;

  const aspectCardStats = useMemo(() => {
    const calcAvg = (field: 'akademik' | 'karakter' | 'sosial_emosional' | 'kedisiplinan') => {
      if (students.length === 0) return 0;
      let total = 0;
      let count = 0;
      students.forEach((s) => {
        const snap = getSnapshotForPeriode(
          s.perkembangan,
          normalizeEvaluasiPeriode(s.perkembangan?.periode)
        );
        const val = snap.scores?.[field];
        if (typeof val === 'number' && Number.isFinite(val)) {
          total += val;
          count++;
        } else if (snap[field] && snap[field].trim()) {
          total += 80;
          count++;
        }
      });
      return count === 0 ? 0 : Math.round(total / count);
    };
    return [
      {
        title: 'Aspek Akademik',
        score: calcAvg('akademik'),
        subtitle: 'Capaian belajar & nilai',
        bg: 'from-[#f4e9f5] to-[#f8eff9] dark:from-[#261b30] dark:to-[#1e1729]',
        barColor: 'bg-[#a855f7]',
        iconBg: 'bg-[#f0d9f6] dark:bg-[#3d234a] text-[#9333ea] dark:text-[#d8b4fe]',
        icon: <GraduationCap className="w-6 h-6" />,
      },
      {
        title: 'Aspek Karakter',
        score: calcAvg('karakter'),
        subtitle: 'Integritas & etika murid',
        bg: 'from-[#fdebec] to-[#fff4f5] dark:from-[#2e1a21] dark:to-[#22151c]',
        barColor: 'bg-[#f43f5e]',
        iconBg: 'bg-[#fad5dc] dark:bg-[#49212c] text-[#e11d48] dark:text-[#fda4af]',
        icon: <Award className="w-6 h-6" />,
      },
      {
        title: 'Sosial-Emosional',
        score: calcAvg('sosial_emosional'),
        subtitle: 'Keseimbangan interaksi',
        bg: 'from-[#e8f4fe] to-[#f3f9ff] dark:from-[#162436] dark:to-[#141d2b]',
        barColor: 'bg-[#3b82f6]',
        iconBg: 'bg-[#d5ebfd] dark:bg-[#1e3754] text-[#2563eb] dark:text-[#93c5fd]',
        icon: <HeartHandshake className="w-6 h-6" />,
      },
      {
        title: 'Kedisiplinan',
        score: calcAvg('kedisiplinan'),
        subtitle: 'Kepatuhan & kehadiran',
        bg: 'from-[#eeeafe] to-[#f7f4ff] dark:from-[#1f1b38] dark:to-[#19162e]',
        barColor: 'bg-[#6b4df2]',
        iconBg: 'bg-[#dfd7fc] dark:bg-[#2f275a] text-[#5b3ce8] dark:text-[#c4b5fd]',
        icon: <ShieldCheck className="w-6 h-6" />,
      },
    ];
  }, [students]);

  const shiftMonth = (delta: number) => {
    let nextM = calMonth + delta;
    let nextY = calYear;
    if (nextM < 0) {
      nextM = 11;
      nextY -= 1;
    } else if (nextM > 11) {
      nextM = 0;
      nextY += 1;
    }
    setCalMonth(nextM);
    setCalYear(nextY);
  };

  const handleMoveKanban = async (logItem: WcLog, newStatus: KanbanStatus) => {
    if (currentUser.role !== 'Guru Wali' && currentUser.role !== 'Admin') return;
    if (logItem.status_kanban === newStatus) return;
    try {
      await setDoc(
        doc(db, COLLECTIONS.logs, logItem.id),
        sanitizeLogForFirestore({
          ...logItem,
          status_kanban: newStatus,
        })
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `${COLLECTIONS.logs}/${logItem.id}`);
    }
  };

  // Parent & Student specific home views
  if (currentUser.role === 'Orang Tua' || currentUser.role === 'Siswa') {
    const linkedStudent = resolveLinkedStudentForUser(currentUser, students);

    if (!linkedStudent) {
      return (
        <div className="bg-white/90 dark:bg-[#17142b]/90 border border-white dark:border-[#2a244a] rounded-2xl p-8 text-center space-y-4 shadow-sm">
          <div>
            <h2 className="text-lg font-bold text-[#1e1b3a] dark:text-white mb-2">
              {currentUser.role === 'Siswa'
                ? 'Profil Data Diri Anda Belum Terisi'
                : 'Profil Murid Belum Tertaut'}
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              {currentUser.role === 'Siswa'
                ? 'Silakan isi data diri profil Anda (biodata, pas foto, dan data orang tua) terlebih dahulu.'
                : 'Hubungi Guru Wali atau Admin BK untuk menautkan akun Anda ke profil murid.'}
            </p>
          </div>
          {currentUser.role === 'Siswa' && (
            <button
              type="button"
              onClick={() => onNavigate('students')}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-gradient-to-r from-[#7d5ff4] to-[#5b3ce8] text-white text-xs font-semibold shadow-sm cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              <span>Isi Data Diri Profil Sekarang</span>
            </button>
          )}
        </div>
      );
    }

    const attPct = calcAttendancePct(linkedStudent.kehadiran);
    const studentLogs = logs.filter((l) => l.student_id === linkedStudent.id);
    const activePeriode =
      aspectPeriodeOverride ?? normalizeEvaluasiPeriode(linkedStudent.perkembangan?.periode);
    const activeSnapshot = getSnapshotForPeriode(linkedStudent.perkembangan, activePeriode);
    const aspekItems = [
      { key: 'Akademik', val: activeSnapshot.akademik, score: activeSnapshot.scores?.akademik ?? 80 },
      { key: 'Karakter', val: activeSnapshot.karakter, score: activeSnapshot.scores?.karakter ?? 82 },
      { key: 'Sosial-Emosional', val: activeSnapshot.sosial_emosional, score: activeSnapshot.scores?.sosial_emosional ?? 78 },
      { key: 'Kedisiplinan', val: activeSnapshot.kedisiplinan, score: activeSnapshot.scores?.kedisiplinan ?? 85 },
      { key: 'Potensi & Minat', val: activeSnapshot.potensi_minat, score: activeSnapshot.scores?.potensi_minat ?? 84 },
    ];

    return (
      <div className="space-y-5">
        {/* Sunlit Hero Banner for Parent / Student */}
        <div className="relative overflow-hidden rounded-3xl border border-white/80 dark:border-[#2a244a] shadow-[0_12px_36px_rgba(91,60,232,0.08)] bg-[#fdeee4] dark:bg-[#1b1733] min-h-[190px] flex items-center">
          <img
            src={heroWorkspaceImg}
            alt="Ilustrasi Ruang Belajar"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover object-right opacity-90 dark:opacity-35"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-r from-[#fdeee4] via-[#fdeee4]/95 to-transparent dark:from-[#17142b] dark:via-[#17142b]/90 dark:to-transparent"
          />
          <div className="relative z-10 p-6 sm:p-8 max-w-xl">
            <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#1e1b3a] dark:text-white leading-tight">
              Pantau Tumbuh Kembang Secara Terpadu
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
              Lihat kehadiran bimbingan, evaluasi 5 aspek, serta riwayat catatan pendampingan untuk {linkedStudent.nama_lengkap}.
            </p>
            <div className="flex flex-wrap items-center gap-2.5 mt-4">
              {currentUser.role === 'Siswa' ? (
                <button
                  type="button"
                  onClick={() => onNavigate('students', linkedStudent.id)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-gradient-to-r from-[#8567f5] to-[#5b3ce8] text-white text-xs font-bold shadow-[0_10px_22px_rgba(91,60,232,0.28)] hover:opacity-95 transition-opacity cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Lengkapi Data Diri Saya</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onNavigate('communication')}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-gradient-to-r from-[#8567f5] to-[#5b3ce8] text-white text-xs font-bold shadow-[0_10px_22px_rgba(91,60,232,0.28)] hover:opacity-95 transition-opacity cursor-pointer"
                >
                  <MessageSquare className="w-4 h-4" />
                  <span>Konsultasi Guru Wali</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Highlight Profile Card */}
        <div className="bg-white/90 dark:bg-[#17142b]/90 backdrop-blur-md border border-white dark:border-[#2a244a] rounded-2xl p-6 shadow-xs">
          <div className="flex flex-col md:flex-row md:items-center gap-6">
            <button
              type="button"
              onClick={() => setInfoStudent(linkedStudent)}
              title="Klik untuk melihat pop-up informasi murid"
              className="w-24 h-32 rounded-xl overflow-hidden bg-[#f5f3fe] dark:bg-[#221d42] border border-[#e3dcfb] dark:border-[#342c63] shrink-0 flex items-center justify-center cursor-pointer hover:ring-2 hover:ring-blue-500/50 transition-all"
            >
              <SmartPhoto
                src={linkedStudent.foto_url}
                alt={linkedStudent.nama_lengkap}
                fallback={
                  <span className="text-xl font-bold text-slate-400">
                    {linkedStudent.nama_lengkap.slice(0, 2).toUpperCase()}
                  </span>
                }
              />
            </button>

            <div className="flex-1 min-w-0">
              <p className="text-xs font-semibold text-[#5b3ce8] dark:text-[#a78bfa] mb-1">
                {currentUser.role === 'Orang Tua'
                  ? 'Profil Putra / Putri Tertaut'
                  : 'Profil Murid Dampingan'}
              </p>
              <button
                type="button"
                onClick={() => setInfoStudent(linkedStudent)}
                title="Klik nama untuk melihat pop-up informasi murid"
                className="text-left text-2xl font-extrabold text-[#1e1b3a] dark:text-white hover:text-[#5b3ce8] dark:hover:text-[#a78bfa] hover:underline truncate cursor-pointer block max-w-full"
              >
                {linkedStudent.nama_lengkap}
              </button>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Kelas {linkedStudent.kelas} · NIS {linkedStudent.nis} · NISN {linkedStudent.nisn || '-'}
                {(linkedStudent.guru_wali_nama || linkedStudent.wali_kelas) &&
                  ` · Guru Wali: ${linkedStudent.guru_wali_nama || linkedStudent.wali_kelas}`}
              </p>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-5 pt-4 border-t border-slate-100 dark:border-slate-800">
                <div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">Kehadiran Bimbingan</p>
                  <p className="text-lg font-extrabold font-mono-tabular text-[#5b3ce8] dark:text-[#a78bfa]">
                    {attPct}%
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">Target Pasca Lulus</p>
                  <p className="text-sm font-bold text-[#1e1b3a] dark:text-white mt-0.5">
                    {linkedStudent.rencana_lulus || 'Belum diisi'}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">Program / Bidang</p>
                  <p className="text-sm font-semibold text-slate-800 dark:text-slate-200 truncate mt-0.5">
                    {linkedStudent.prodi_pilihan || '-'}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">Catatan Bimbingan</p>
                  <p className="text-lg font-extrabold font-mono-tabular text-[#1e1b3a] dark:text-white">
                    {studentLogs.length} sesi
                  </p>
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => onNavigate('attendance_aspects')}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#f4f1fe] dark:bg-[#231e45] text-[#5b3ce8] dark:text-[#c4b5fd] hover:bg-[#ebe5fc] text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
              >
                <span>Lihat Presensi &amp; 5 Aspek</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* 5 Aspects Summary + Calendar & Announcements */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="lg:col-span-2 bg-white/90 dark:bg-[#17142b]/90 backdrop-blur-md border border-white dark:border-[#2a244a] rounded-2xl p-6 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div>
                <h3 className="text-base font-bold text-[#1e1b3a] dark:text-white">
                  Ringkasan Evaluasi 5 Aspek Perkembangan (Lampiran B)
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Periode evaluasi terpilih: <strong>{activePeriode}</strong>
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#f5f3fe] dark:bg-[#221d42] border border-[#e6e0fb] dark:border-[#342c63]">
                {EVALUASI_PERIODES.map((p) => {
                  const selected = activePeriode === p.value;
                  const filled = hasSnapshotContent(
                    getSnapshotForPeriode(linkedStudent.perkembangan, p.value)
                  );
                  return (
                    <button
                      key={p.value}
                      type="button"
                      onClick={() => setAspectPeriodeOverride(p.value)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                        selected
                          ? 'bg-[#6b4df2] text-white'
                          : 'text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-[#151228]'
                      }`}
                    >
                      <span>{p.label}</span>
                      {filled && (
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            selected ? 'bg-emerald-300' : 'bg-emerald-500'
                          }`}
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {aspekItems.map((item) => (
                <div key={item.key} className="py-3 first:pt-0 last:pb-0">
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <p className="text-xs font-bold text-[#1e1b3a] dark:text-slate-200">
                      {item.key}
                    </p>
                    <span className="text-xs font-bold font-mono-tabular text-[#5b3ce8] dark:text-[#a78bfa]">
                      {item.score}%
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    {item.val || 'Belum ada catatan evaluasi untuk aspek ini.'}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white/90 dark:bg-[#17142b]/90 backdrop-blur-md border border-white dark:border-[#2a244a] rounded-2xl p-6 shadow-xs">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-[#1e1b3a] dark:text-white">
                Agenda Mendatang
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('announcements')}
                className="text-xs font-semibold text-[#5b3ce8] dark:text-[#a78bfa] hover:underline cursor-pointer"
              >
                Lihat Semua
              </button>
            </div>
            <div className="space-y-3.5">
              {announcements.slice(0, 4).map((ann) => {
                const badge = parseMonthDayBadge(ann.tanggal);
                return (
                  <div
                    key={ann.id}
                    className="flex items-start gap-3 pb-3 border-b border-slate-100 dark:border-slate-800 last:border-0 last:pb-0"
                  >
                    <div className="w-11 h-11 rounded-xl bg-[#f4f0fe] dark:bg-[#231d45] flex flex-col items-center justify-center shrink-0">
                      <span className="text-[9px] font-bold text-[#5b3ce8] dark:text-[#a78bfa]">
                        {badge.month}
                      </span>
                      <span className="text-sm font-extrabold font-mono-tabular text-[#1e1b3a] dark:text-white leading-none mt-0.5">
                        {badge.day}
                      </span>
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#1e1b3a] dark:text-white truncate">
                        {ann.judul}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-2">
                        {ann.waktu ? `${ann.waktu} · ` : ''}{ann.isi}
                      </p>
                    </div>
                  </div>
                );
              })}
              {announcements.length === 0 && (
                <p className="text-xs text-slate-500">Belum ada pengumuman sekolah.</p>
              )}
            </div>
          </div>
        </div>
        <StudentInfoModal
          student={infoStudent}
          onClose={() => setInfoStudent(null)}
          logsCount={studentLogs.length}
        />
      </div>
    );
  }

  // Guru Wali & Admin Dashboard
  const totalStudents = students.length;
  const avgAttendance =
    totalStudents === 0
      ? 0
      : Math.round(
          students.reduce((sum, s) => sum + calcAttendancePct(s.kehadiran), 0) / totalStudents
        );
  const totalLogs = logs.length;
  const resolvedLogs = logs.filter((l) => l.status_kanban === 'Selesai Tertangani').length;
  const needFollowUp = logs.filter((l) => l.status_kanban === 'Perlu Tindak Lanjut').length;

  return (
    <div className="space-y-5">
      {/* 1. Sunlit Hero Banner Matching Reference */}
      <div className="relative overflow-hidden rounded-3xl border border-white/80 dark:border-[#2a244a] shadow-[0_14px_38px_rgba(91,60,232,0.08)] bg-[#fdeee4] dark:bg-[#1b1733] min-h-[200px] flex items-center">
        <img
          src={heroWorkspaceImg}
          alt="Ilustrasi Ruang Kerja Guru Wali"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover object-right opacity-95 dark:opacity-35"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-[#fdeee4] via-[#fdeee4]/92 to-transparent dark:from-[#17142b] dark:via-[#17142b]/90 dark:to-transparent"
        />
        <div className="relative z-10 p-6 sm:p-8 max-w-lg">
          <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#1e1b3a] dark:text-white leading-tight">
            Ubah Rencana Jadi Perkembangan Nyata
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
            Kelola pendampingan murid, pantau kehadiran 9 sesi, dan tindak lanjuti catatan konseling setiap hari secara terstruktur.
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => onNavigate('journal')}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-gradient-to-r from-[#8567f5] to-[#5b3ce8] text-white text-xs font-bold shadow-[0_10px_22px_rgba(91,60,232,0.3)] hover:opacity-95 transition-opacity cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Catat Jurnal Baru</span>
            </button>
          </div>
        </div>
      </div>

      {/* 2. 4 Pastel Gradient KPI Cards with Inline Sparklines */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="rounded-2xl p-4 sm:p-5 bg-gradient-to-br from-[#eeeafe] to-[#f8f6ff] dark:from-[#211c3d] dark:to-[#18142e] border border-white/90 dark:border-[#2e2852] shadow-xs">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#886af5] to-[#6446ea] text-white flex items-center justify-center shadow-xs mb-3">
            <Users className="w-4 h-4" />
          </div>
          <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            Murid Dampingan
          </p>
          <p className="text-2xl font-extrabold font-mono-tabular text-[#1e1b3a] dark:text-white mt-0.5">
            {totalStudents}
          </p>
          <p className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 mt-0.5">
            Aktif di Lampiran A
          </p>
          <KpiSparkline
            id="kpi-spark-1"
            color="#6b4df2"
            path="M2 26 Q 20 18, 35 22 T 68 14 T 95 16 T 118 6"
            areaPath="M2 26 Q 20 18, 35 22 T 68 14 T 95 16 T 118 6 L 118 34 L 2 34 Z"
          />
        </div>

        <div className="rounded-2xl p-4 sm:p-5 bg-gradient-to-br from-[#fdeaf1] to-[#fff5f8] dark:from-[#301925] dark:to-[#21141c] border border-white/90 dark:border-[#3d2332] shadow-xs">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#fb6087] to-[#e11d48] text-white flex items-center justify-center shadow-xs mb-3">
            <Target className="w-4 h-4" />
          </div>
          <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            Rata-Rata Kehadiran
          </p>
          <p className="text-2xl font-extrabold font-mono-tabular text-[#1e1b3a] dark:text-white mt-0.5">
            {avgAttendance}%
          </p>
          <p className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 mt-0.5">
            Dari 9 sesi terjadwal
          </p>
          <KpiSparkline
            id="kpi-spark-2"
            color="#f43f5e"
            path="M2 28 Q 22 22, 40 24 T 72 15 T 98 18 T 118 8"
            areaPath="M2 28 Q 22 22, 40 24 T 72 15 T 98 18 T 118 8 L 118 34 L 2 34 Z"
          />
        </div>

        <div className="rounded-2xl p-4 sm:p-5 bg-gradient-to-br from-[#fff2de] to-[#fff9ef] dark:from-[#2e2114] dark:to-[#201811] border border-white/90 dark:border-[#3d2d1d] shadow-xs">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#f79d38] to-[#ea580c] text-white flex items-center justify-center shadow-xs mb-3">
            <BookOpen className="w-4 h-4" />
          </div>
          <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            Catatan Jurnal
          </p>
          <p className="text-2xl font-extrabold font-mono-tabular text-[#1e1b3a] dark:text-white mt-0.5">
            {totalLogs}
          </p>
          <p className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 mt-0.5">
            {resolvedLogs} selesai tertangani
          </p>
          <KpiSparkline
            id="kpi-spark-3"
            color="#f59e0b"
            path="M2 25 Q 25 27, 45 19 T 78 16 T 100 11 T 118 7"
            areaPath="M2 25 Q 25 27, 45 19 T 78 16 T 100 11 T 118 7 L 118 34 L 2 34 Z"
          />
        </div>

        <div className="rounded-2xl p-4 sm:p-5 bg-gradient-to-br from-[#e6f9ef] to-[#f4fcf8] dark:from-[#132b20] dark:to-[#102019] border border-white/90 dark:border-[#1f4232] shadow-xs">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#34d399] to-[#059669] text-white flex items-center justify-center shadow-xs mb-3">
            <AlertCircle className="w-4 h-4" />
          </div>
          <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            Perlu Tindak Lanjut
          </p>
          <p className="text-2xl font-extrabold font-mono-tabular text-[#1e1b3a] dark:text-white mt-0.5">
            {needFollowUp}
          </p>
          <p className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 mt-0.5">
            Prioritas pendampingan
          </p>
          <KpiSparkline
            id="kpi-spark-4"
            color="#10b981"
            path="M2 27 Q 22 19, 38 23 T 70 14 T 96 17 T 118 8"
            areaPath="M2 27 Q 22 19, 38 23 T 70 14 T 96 17 T 118 8 L 118 34 L 2 34 Z"
          />
        </div>
      </div>

      {/* 3. Main 2-Column Workspace (Tasks/Progress Left + Mini Calendar/Upcoming Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left Column: Recent Guidance Tasks + Student Attendance Goals */}
        <div className="lg:col-span-7 space-y-5">
          {/* Today's Tasks -> Aktivitas Perwalian Terbaru */}
          <div className="bg-white/90 dark:bg-[#17142b]/90 backdrop-blur-md border border-white dark:border-[#2a244a] rounded-2xl p-5 shadow-xs">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-[#1e1b3a] dark:text-white">
                Agenda &amp; Jurnal Terkini
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('journal')}
                className="text-xs font-semibold text-[#5b3ce8] dark:text-[#a78bfa] hover:underline cursor-pointer"
              >
                Lihat Semua
              </button>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {logs.slice(0, 5).map((item, idx) => {
                const isDone = item.status_kanban === 'Selesai Tertangani';
                const iconStyles = [
                  'bg-[#e9efff] dark:bg-[#1d2a4d] text-blue-600 dark:text-blue-400',
                  'bg-[#fdeaf1] dark:bg-[#3a1d2a] text-rose-500 dark:text-rose-400',
                  'bg-[#ede9fe] dark:bg-[#2a2155] text-[#6b4df2] dark:text-[#b8a5ff]',
                  'bg-[#fff3e0] dark:bg-[#3a2a16] text-amber-600 dark:text-amber-400',
                  'bg-[#e3f6ea] dark:bg-[#143525] text-emerald-600 dark:text-emerald-400',
                ][idx % 5];

                return (
                  <div key={item.id} className="py-3 first:pt-0 last:pb-0 flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() =>
                        handleMoveKanban(item, isDone ? 'Dalam Proses' : 'Selesai Tertangani')
                      }
                      title={isDone ? 'Tandai masih dalam proses' : 'Tandai selesai tertangani'}
                      className={`w-6 h-6 rounded-full border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                        isDone
                          ? 'bg-[#6b4df2] border-[#6b4df2] text-white'
                          : 'border-slate-300 dark:border-slate-600 hover:border-[#6b4df2]'
                      }`}
                    >
                      {isDone && <CheckCircle2 className="w-3.5 h-3.5" />}
                    </button>

                    <span
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${iconStyles}`}
                    >
                      <BookOpen className="w-4 h-4" />
                    </span>

                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-[#1e1b3a] dark:text-white truncate">
                        {item.topik}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {item.student_name} · Sesi {item.sesi_ke} ·{' '}
                        <span className="font-mono-tabular">{item.tanggal}</span>
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        const matched = students.find(
                          (s) => s.id === item.student_id || s.nama_lengkap === item.student_name
                        );
                        if (matched) setInfoStudent(matched);
                        else onNavigate('journal');
                      }}
                      className="text-[11px] font-semibold text-slate-500 hover:text-[#5b3ce8] dark:text-slate-400 dark:hover:text-[#a78bfa] px-2 py-1 rounded-lg hover:bg-[#f4f1fe] dark:hover:bg-[#231d45] cursor-pointer shrink-0"
                    >
                      Detail
                    </button>
                  </div>
                );
              })}

              {logs.length === 0 && (
                <p className="text-xs text-slate-500 py-4 text-center">
                  Belum ada catatan jurnal perwalian.
                </p>
              )}
            </div>
          </div>

          {/* Current Goals -> Progres Kehadiran Murid */}
          <div className="bg-white/90 dark:bg-[#17142b]/90 backdrop-blur-md border border-white dark:border-[#2a244a] rounded-2xl p-5 shadow-xs">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-[#1e1b3a] dark:text-white">
                Progres Kehadiran Bimbingan Murid
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('attendance_aspects')}
                className="text-xs font-semibold text-[#5b3ce8] dark:text-[#a78bfa] hover:underline cursor-pointer"
              >
                Lihat Semua
              </button>
            </div>

            <div className="space-y-4">
              {students.slice(0, 4).map((st, idx) => {
                const pct = calcAttendancePct(st.kehadiran);
                const barGradient = [
                  'from-[#7f62f5] to-[#60a5fa]',
                  'from-[#60a5fa] to-[#34d399]',
                  'from-[#34d399] to-[#10b981]',
                  'from-[#fb7185] to-[#a855f7]',
                ][idx % 4];
                const iconBox = [
                  'bg-[#fdeaf1] dark:bg-[#3a1d2a] text-rose-500',
                  'bg-[#e9efff] dark:bg-[#1d2a4d] text-blue-600',
                  'bg-[#e3f6ea] dark:bg-[#143525] text-emerald-600',
                  'bg-[#ede9fe] dark:bg-[#2a2155] text-[#6b4df2]',
                ][idx % 4];

                return (
                  <div key={st.id} className="flex items-center gap-3">
                    <span
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${iconBox}`}
                    >
                      <CalendarCheck className="w-4 h-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <button
                          type="button"
                          onClick={() => setInfoStudent(st)}
                          className="text-xs font-bold text-[#1e1b3a] dark:text-white hover:text-[#5b3ce8] truncate cursor-pointer text-left"
                        >
                          {st.nama_lengkap} ({st.kelas})
                        </button>
                        <span className="text-xs font-bold font-mono-tabular text-slate-600 dark:text-slate-300 shrink-0">
                          {pct}%
                        </span>
                      </div>
                      <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full rounded-full bg-gradient-to-r ${barGradient}`}
                          style={{ width: `${Math.min(100, Math.max(4, pct))}%` }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}

              {students.length === 0 && (
                <p className="text-xs text-slate-500 py-3 text-center">
                  Belum ada murid terdaftar untuk ditampilkan.
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Right Column: Interactive Mini Calendar + Upcoming Announcements */}
        <div className="lg:col-span-5 space-y-5">
          {/* Mini Calendar */}
          <div className="bg-white/90 dark:bg-[#17142b]/90 backdrop-blur-md border border-white dark:border-[#2a244a] rounded-2xl p-5 shadow-xs">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-[#1e1b3a] dark:text-white">
                {MONTH_NAMES_ID[calMonth]} {calYear}
              </h3>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => shiftMonth(-1)}
                  aria-label="Bulan sebelumnya"
                  className="p-1.5 rounded-lg hover:bg-[#f4f1fe] dark:hover:bg-[#231d45] text-slate-600 dark:text-slate-300 cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => shiftMonth(1)}
                  aria-label="Bulan berikutnya"
                  className="p-1.5 rounded-lg hover:bg-[#f4f1fe] dark:hover:bg-[#231d45] text-slate-600 dark:text-slate-300 cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1 text-center mb-2">
              {DAY_HEADERS.map((d) => (
                <span key={d} className="text-[11px] font-semibold text-slate-400">
                  {d}
                </span>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1 text-center">
              {calendarCells.map((cell, idx) => {
                const isToday = cell.dateKey === todayKey;
                const hasEvent = announcementDateSet.has(cell.dateKey);
                return (
                  <button
                    key={`${cell.dateKey}-${idx}`}
                    type="button"
                    onClick={() => {
                      if (hasEvent) onNavigate('announcements');
                    }}
                    className={`h-8 rounded-full text-xs font-semibold font-mono-tabular flex items-center justify-center transition-colors ${
                      isToday
                        ? 'bg-[#6b4df2] text-white shadow-xs'
                        : hasEvent
                        ? 'bg-[#e3f2fd] dark:bg-[#1e3754] text-[#2563eb] dark:text-[#93c5fd] cursor-pointer hover:bg-[#cde6fc]'
                        : cell.inMonth
                        ? 'text-[#1e1b3a] dark:text-slate-200 hover:bg-[#f4f1fe] dark:hover:bg-[#221d42]'
                        : 'text-slate-300 dark:text-slate-600'
                    }`}
                  >
                    {cell.day}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Upcoming Agenda */}
          <div className="bg-white/90 dark:bg-[#17142b]/90 backdrop-blur-md border border-white dark:border-[#2a244a] rounded-2xl p-5 shadow-xs">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-[#1e1b3a] dark:text-white">
                Agenda Mendatang
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('announcements')}
                className="text-xs font-semibold text-[#5b3ce8] dark:text-[#a78bfa] hover:underline cursor-pointer"
              >
                Lihat Semua
              </button>
            </div>

            <div className="space-y-3.5">
              {announcements.slice(0, 3).map((ann, idx) => {
                const badge = parseMonthDayBadge(ann.tanggal);
                const badgeTone = [
                  'bg-[#fdeaf1] dark:bg-[#3a1d2a] text-[#e11d48] dark:text-[#fda4af]',
                  'bg-[#e9efff] dark:bg-[#1d2a4d] text-[#2563eb] dark:text-[#93c5fd]',
                  'bg-[#fff3e0] dark:bg-[#3a2a16] text-[#ea580c] dark:text-[#fdba74]',
                ][idx % 3];

                return (
                  <div
                    key={ann.id}
                    className="flex items-center gap-3 pb-3 border-b border-slate-100 dark:border-slate-800/70 last:border-0 last:pb-0"
                  >
                    <div
                      className={`w-11 h-11 rounded-xl flex flex-col items-center justify-center shrink-0 ${badgeTone}`}
                    >
                      <span className="text-[9px] font-extrabold leading-none">
                        {badge.month}
                      </span>
                      <span className="text-sm font-extrabold font-mono-tabular text-[#1e1b3a] dark:text-white leading-tight">
                        {badge.day}
                      </span>
                    </div>

                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-[#1e1b3a] dark:text-white truncate">
                        {ann.judul}
                      </p>
                      <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                        {ann.waktu ? (
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            {ann.waktu}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="w-3 h-3" />
                            {ann.tanggal}
                          </span>
                        )}
                        {ann.lokasi && (
                          <span className="inline-flex items-center gap-1 truncate">
                            · <MapPin className="w-3 h-3 shrink-0" />
                            <span className="truncate">{ann.lokasi}</span>
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}

              {announcements.length === 0 && (
                <p className="text-xs text-slate-500 py-3 text-center">
                  Belum ada agenda terjadwal.
                </p>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 4. Bottom 4-Column Pastel Aspect Cards ("Build Better Habits" style) */}
      <div className="bg-white/90 dark:bg-[#17142b]/90 backdrop-blur-md border border-white dark:border-[#2a244a] rounded-2xl p-5 shadow-xs">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-base font-bold text-[#1e1b3a] dark:text-white">
            Capaian Aspek Perkembangan Murid
          </h3>
          <button
            type="button"
            onClick={() => onNavigate('attendance_aspects')}
            className="text-xs font-semibold text-[#5b3ce8] dark:text-[#a78bfa] hover:underline cursor-pointer"
          >
            Kelola 5 Aspek
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {aspectCardStats.map((card) => (
            <div
              key={card.title}
              className={`rounded-2xl p-4 bg-gradient-to-br ${card.bg} border border-white/80 dark:border-[#2e2852]`}
            >
              <div className="flex items-center justify-center py-2">
                <span
                  className={`w-12 h-12 rounded-2xl flex items-center justify-center shadow-xs ${card.iconBg}`}
                >
                  {card.icon}
                </span>
              </div>
              <div className="mt-2">
                <p className="text-xs font-bold text-[#1e1b3a] dark:text-white">{card.title}</p>
                <p className="text-[11px] font-semibold font-mono-tabular text-slate-600 dark:text-slate-300 mt-0.5">
                  Rata-rata: {card.score} / 100
                </p>
                <div className="w-full h-1.5 rounded-full bg-white/80 dark:bg-slate-800 mt-2 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${card.barColor}`}
                    style={{ width: `${Math.min(100, Math.max(5, card.score))}%` }}
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 5. Deep Analytics Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 bg-white/90 dark:bg-[#17142b]/90 backdrop-blur-md border border-white dark:border-[#2a244a] rounded-2xl p-6 shadow-xs">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="text-base font-bold text-[#1e1b3a] dark:text-white">
                Grafik Progres Kehadiran Bimbingan (Sesi 1–9)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Persentase partisipasi murid per pertemuan Lampiran D
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('attendance_aspects')}
              className="text-xs font-semibold text-[#5b3ce8] dark:text-[#a78bfa] hover:underline cursor-pointer whitespace-nowrap"
            >
              Kelola Presensi
            </button>
          </div>
          <AttendanceLineChart students={students} darkMode={darkMode} />
        </div>

        <div className="bg-white/90 dark:bg-[#17142b]/90 backdrop-blur-md border border-white dark:border-[#2a244a] rounded-2xl p-6 shadow-xs">
          <h3 className="text-base font-bold text-[#1e1b3a] dark:text-white mb-1">
            Ringkasan Status Jurnal
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
            Distribusi tindak lanjut perwalian
          </p>
          <JournalDonutChart logs={logs} darkMode={darkMode} />
        </div>
      </div>

      {/* 6. Stacked Bar + Connected Accounts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 bg-white/90 dark:bg-[#17142b]/90 backdrop-blur-md border border-white dark:border-[#2a244a] rounded-2xl p-6 shadow-xs">
          <h3 className="text-base font-bold text-[#1e1b3a] dark:text-white mb-1">
            Analitik Kategori Pendampingan
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-3">
            Sebaran 5 bidang perwalian per status
          </p>
          <CategoryStackedBarChart logs={logs} darkMode={darkMode} />
        </div>

        <div className="bg-white/90 dark:bg-[#17142b]/90 backdrop-blur-md border border-white dark:border-[#2a244a] rounded-2xl p-6 shadow-xs">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-bold text-[#1e1b3a] dark:text-white">
              Daftar Akun Terhubung
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('accounts')}
              className="text-xs font-semibold text-[#5b3ce8] dark:text-[#a78bfa] hover:underline cursor-pointer"
            >
              Kelola
            </button>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-60 overflow-y-auto">
            {[...users]
              .sort((a, b) => {
                const rank = (r: string) =>
                  r === 'Admin' ? 0 : r === 'Guru Wali' ? 1 : r === 'Siswa' ? 2 : 3;
                return rank(a.role) - rank(b.role) || a.nama.localeCompare(b.nama, 'id');
              })
              .slice(0, 25)
              .map((u) => (
                <div key={u.id} className="py-2.5 first:pt-0 last:pb-0 flex items-center gap-2.5">
                  <UserAvatar
                    user={u}
                    students={students}
                    sizeClass="w-8 h-8"
                    textClass="text-[10px]"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-[#1e1b3a] dark:text-white truncate">
                      {u.nama}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {u.role} · <span className="font-mono-tabular">{u.nip}</span>
                    </p>
                  </div>
                </div>
              ))}
          </div>
          {users.length > 25 && (
            <p className="mt-2.5 pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
              Menampilkan 25 dari <strong>{users.length}</strong> akun · Lihat semua di Kelola
            </p>
          )}
        </div>
      </div>

      {/* 7. Interactive Kanban Board */}
      <div className="bg-white/90 dark:bg-[#17142b]/90 backdrop-blur-md border border-white dark:border-[#2a244a] rounded-2xl p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
          <div>
            <h3 className="text-base font-bold text-[#1e1b3a] dark:text-white">
              Papan Kanban Tindak Lanjut Perwalian
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Klik tombol status pada kartu untuk memindahkan progres penanganan secara real-time
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('journal')}
            className="text-xs font-semibold text-[#5b3ce8] dark:text-[#a78bfa] hover:underline cursor-pointer"
          >
            Buka Buku Jurnal Lengkap
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {KANBAN_COLS.map((col) => {
            const colLogs = logs.filter((l) => l.status_kanban === col);
            return (
              <div
                key={col}
                className="rounded-xl bg-[#f7f5fd] dark:bg-[#120f24] border border-[#ebe7fc] dark:border-[#2a244a] p-3.5"
              >
                <div className="flex items-center justify-between mb-3 pb-2 border-b border-[#e5defb] dark:border-[#2a244a]">
                  <span className="text-xs font-bold text-[#1e1b3a] dark:text-slate-100">
                    {col}
                  </span>
                  <span className="text-xs font-mono-tabular font-bold text-slate-500 dark:text-slate-400">
                    {colLogs.length}
                  </span>
                </div>

                <div className="space-y-3">
                  {colLogs.map((item) => (
                    <div
                      key={item.id}
                      className="p-3.5 rounded-xl bg-white dark:bg-[#1b1733] border border-[#ebe7fc] dark:border-[#2e2852] shadow-xs"
                    >
                      <p className="text-[11px] font-semibold text-[#5b3ce8] dark:text-[#a78bfa]">
                        {item.kategori} · Sesi {item.sesi_ke} ·{' '}
                        <span className="font-mono-tabular">{item.tanggal}</span>
                      </p>
                      <p className="text-xs font-bold text-[#1e1b3a] dark:text-white mt-1">
                        {item.topik}
                      </p>
                      <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-1">
                        Murid:{' '}
                        <button
                          type="button"
                          onClick={() => {
                            const matched = students.find(
                              (s) => s.id === item.student_id || s.nama_lengkap === item.student_name
                            );
                            if (matched) setInfoStudent(matched);
                          }}
                          title="Klik nama untuk melihat pop-up informasi murid"
                          className="font-bold text-[#1e1b3a] dark:text-white hover:text-[#5b3ce8] dark:hover:text-[#a78bfa] hover:underline cursor-pointer"
                        >
                          {item.student_name}
                        </button>
                      </p>

                      <div className="flex flex-wrap gap-1.5 mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800">
                        {KANBAN_COLS.filter((target) => target !== col).map((target) => (
                          <button
                            key={target}
                            type="button"
                            onClick={() => handleMoveKanban(item, target)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium bg-[#f5f3fe] dark:bg-[#241f45] text-slate-700 dark:text-slate-300 hover:bg-[#eae4ff] hover:text-[#5b3ce8] dark:hover:bg-[#312961] dark:hover:text-[#c4b5fd] transition-colors cursor-pointer"
                          >
                            {target === 'Selesai Tertangani' && (
                              <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                            )}
                            <span>{target}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                  {colLogs.length === 0 && (
                    <p className="text-xs text-slate-400 dark:text-slate-500 text-center py-6">
                      Tidak ada item di kolom ini
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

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
