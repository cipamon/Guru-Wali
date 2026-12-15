import React, { useEffect, useMemo, useState } from 'react';
import {
  Eye,
  EyeOff,
  Sun,
  Moon,
  User,
  Lock,
  BadgeInfo,
  ShieldCheck,
  GraduationCap,
  Users,
  UserCheck,
  Briefcase,
  Database,
  Loader2,
  ChevronRight,
  Search,
} from 'lucide-react';
import { doc, setDoc } from 'firebase/firestore';
import {
  buildStudentNisNisnAccount,
  COLLECTIONS,
  createEmptyStudent,
  DEFAULT_APP_CONFIG,
  DEFAULT_LOGO_URL,
  db,
  findStudentByNisAndNisn,
  findStudentSiswaAccount,
  handleFirestoreError,
  OperationType,
  sanitizeStudentForFirestore,
  sanitizeUserForFirestore,
} from '../lib/firebase';
import { UserAvatar } from './UserAvatar';
import { isTeacherRole } from '../lib/teacherAvatars';
import type { UserRole, WcAppConfig, WcStudent, WcUser } from '../types/waliconnect';

interface LoginViewProps {
  users: WcUser[];
  students: WcStudent[];
  appConfig?: WcAppConfig;
  darkMode: boolean;
  onToggleDark: () => void;
  onLoginSuccess: (user: WcUser) => void;
  onSeedDemo: () => Promise<void>;
  isSeeding: boolean;
}

const ROLE_ICON: Record<UserRole, React.ReactNode> = {
  'Guru Wali': <Briefcase className="w-4 h-4 text-[#5b3ce8] dark:text-[#a78bfa]" />,
  'Orang Tua': <Users className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />,
  Siswa: <GraduationCap className="w-4 h-4 text-amber-600 dark:text-amber-400" />,
  Admin: <ShieldCheck className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />,
};

const ROLE_LABELS: Record<UserRole, string> = {
  'Guru Wali': 'Guru Wali',
  'Orang Tua': 'Orang Tua',
  Siswa: 'Siswa',
  Admin: 'Admin (Koordinator BK)',
};

export const LoginView: React.FC<LoginViewProps> = ({
  users,
  students,
  appConfig = DEFAULT_APP_CONFIG,
  darkMode,
  onToggleDark,
  onLoginSuccess,
  onSeedDemo,
  isSeeding,
}) => {
  const allowedRoles: UserRole[] =
    appConfig.allowed_register_roles && appConfig.allowed_register_roles.length > 0
      ? appConfig.allowed_register_roles
      : ['Orang Tua', 'Siswa'];

  const [authTab, setAuthTab] = useState<'login' | 'register'>('login');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);

  const [regNama, setRegNama] = useState('');
  const [regNip, setRegNip] = useState('');
  const [regRole, setRegRole] = useState<UserRole>(allowedRoles[0]);
  const [regPass, setRegPass] = useState('');
  const [showRegPass, setShowRegPass] = useState(false);
  const [regStudentId, setRegStudentId] = useState('');
  const [regStudentQuery, setRegStudentQuery] = useState('');
  const [quickQuery, setQuickQuery] = useState('');
  const [regBusy, setRegBusy] = useState(false);
  const [loginBusy, setLoginBusy] = useState(false);

  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  const filteredRegStudents = useMemo(() => {
    const q = regStudentQuery.trim().toLowerCase();
    const list = q
      ? students.filter(
          (s) =>
            s.nama_lengkap.toLowerCase().includes(q) ||
            s.kelas.toLowerCase().includes(q) ||
            s.nis.toLowerCase().includes(q)
        )
      : students;
    const sliced = list.slice(0, 60);
    if (regStudentId && !sliced.some((s) => s.id === regStudentId)) {
      const sel = students.find((s) => s.id === regStudentId);
      if (sel) return [sel, ...sliced];
    }
    return sliced;
  }, [students, regStudentQuery, regStudentId]);

  const filteredQuickUsers = useMemo(() => {
    const q = quickQuery.trim().toLowerCase();
    const roleRank = (r: UserRole) =>
      r === 'Admin' ? 0 : r === 'Guru Wali' ? 1 : r === 'Siswa' ? 2 : 3;
    return users
      .filter((u) => {
        if (!q) return true;
        return (
          u.nama.toLowerCase().includes(q) ||
          u.nip.toLowerCase().includes(q) ||
          u.role.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => roleRank(a.role) - roleRank(b.role) || a.nama.localeCompare(b.nama, 'id'))
      .slice(0, 40);
  }, [users, quickQuery]);

  useEffect(() => {
    if (!appConfig.allow_registration && authTab === 'register') {
      setAuthTab('login');
    }
  }, [appConfig.allow_registration, authTab]);

  useEffect(() => {
    if (!allowedRoles.includes(regRole)) {
      setRegRole(allowedRoles[0]);
    }
  }, [allowedRoles, regRole]);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');

    const key = identifier.trim().toLowerCase();
    const pwd = password.trim();
    if (!key || !pwd) {
      setErrorMsg('Mohon masukkan Username / NIP / NIS / Nama Lengkap serta Kata Sandi atau PIN.');
      return;
    }

    const found =
      users.find((u) => u.nip.trim().toLowerCase() === key && u.password === pwd) ??
      users.find((u) => u.nama.trim().toLowerCase() === key && u.password === pwd);

    if (found) {
      onLoginSuccess(found);
      return;
    }

    // Student direct login & auto-activation with Username = NIS and Password = NISN
    const matchedStudent = findStudentByNisAndNisn(students, identifier, password);
    if (matchedStudent) {
      const existingSiswa = findStudentSiswaAccount(matchedStudent, users);
      if (
        existingSiswa &&
        existingSiswa.password !== '123' &&
        existingSiswa.nip.trim().toLowerCase() === key
      ) {
        setErrorMsg(
          'Kata sandi akun siswa ini telah diubah dari NISN standar. Gunakan kata sandi terbaru atau hubungi Admin untuk sinkronisasi.'
        );
        return;
      }

      const conflictingNonSiswa = users.find(
        (u) => u.role !== 'Siswa' && u.nip.trim().toLowerCase() === key
      );
      if (conflictingNonSiswa) {
        setErrorMsg(
          `NIS "${matchedStudent.nis}" bentrok dengan ID login akun lain. Hubungi Admin sekolah.`
        );
        return;
      }

      setLoginBusy(true);
      try {
        const studentAccount = buildStudentNisNisnAccount(
          matchedStudent,
          existingSiswa,
          users
        );
        await setDoc(doc(db, COLLECTIONS.users, studentAccount.id), studentAccount);
        onLoginSuccess(studentAccount);
        return;
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, COLLECTIONS.users);
      } finally {
        setLoginBusy(false);
      }
    }

    // Special dedicated admin account fallback & auto-registration to Firestore
    if (key === 'admin' && pwd === 'admin123') {
      setLoginBusy(true);
      try {
        const adminUser = sanitizeUserForFirestore({
          id: 'usr-admin-super',
          nama: 'Administrator Sekolah',
          nip: 'admin',
          role: 'Admin',
          password: 'admin123',
          jabatan: 'Akun Khusus Admin Sistem',
          created_at: new Date().toISOString(),
        });
        await setDoc(doc(db, COLLECTIONS.users, adminUser.id), adminUser);
        onLoginSuccess(adminUser);
        return;
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `${COLLECTIONS.users}/usr-admin-super`);
      } finally {
        setLoginBusy(false);
      }
    }

    setErrorMsg(
      'Akun tidak ditemukan atau kata sandi salah. Siswa dapat masuk memakai NIS dan kata sandi NISN.'
    );
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');

    if (!appConfig.allow_registration) {
      setErrorMsg('Pendaftaran akun baru saat ini dinonaktifkan oleh Admin.');
      return;
    }

    if (!regNama.trim() || !regNip.trim() || !regPass.trim()) {
      setErrorMsg('Nama Lengkap, NIP/NIS/No. HP, dan Kata Sandi wajib diisi.');
      return;
    }

    const duplicate = users.find((u) => u.nip.toLowerCase() === regNip.trim().toLowerCase());
    if (duplicate) {
      setErrorMsg('NIP / NIS / Identitas tersebut sudah terdaftar pada database.');
      return;
    }

    const targetRole = allowedRoles.includes(regRole) ? regRole : allowedRoles[0];
    const isStaffRole = targetRole === 'Guru Wali' || targetRole === 'Admin';

    setRegBusy(true);
    try {
      const newId = `usr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      let resolvedStudentId = isStaffRole ? '' : regStudentId;

      if (targetRole === 'Siswa' && !resolvedStudentId) {
        const matchedByNis = students.find(
          (s) => s.nis.trim().toLowerCase() === regNip.trim().toLowerCase()
        );
        if (matchedByNis) {
          resolvedStudentId = matchedByNis.id;
        } else {
          const newStudentId = `std-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
          const newStudent = createEmptyStudent(newStudentId);
          newStudent.nama_lengkap = regNama.trim();
          newStudent.nama_panggilan = regNama.trim().split(' ')[0] || regNama.trim();
          newStudent.nis = regNip.trim();
          newStudent.kelas = 'Belum Diisi';
          newStudent.bk_detail = {
            ...newStudent.bk_detail,
            a1_nama_lengkap: regNama.trim(),
            a2_nama_panggilan: newStudent.nama_panggilan,
          };
          await setDoc(
            doc(db, COLLECTIONS.students, newStudentId),
            sanitizeStudentForFirestore(newStudent)
          );
          resolvedStudentId = newStudentId;
        }
      }

      const newUser = sanitizeUserForFirestore({
        id: newId,
        nama: regNama.trim(),
        nip: regNip.trim(),
        role: targetRole,
        password: regPass.trim(),
        ...(resolvedStudentId ? { linked_student_id: resolvedStudentId } : {}),
        jabatan:
          targetRole === 'Guru Wali'
            ? 'Guru Wali Pendamping'
            : targetRole === 'Admin'
            ? 'Koordinator BK'
            : targetRole === 'Orang Tua'
            ? 'Wali Murid'
            : 'Murid Dampingan',
        created_at: new Date().toISOString(),
      });
      await setDoc(doc(db, COLLECTIONS.users, newId), newUser);
      setInfoMsg('Akun baru berhasil didaftarkan dan langsung masuk.');
      onLoginSuccess(newUser);
    } catch (err) {
      if (err instanceof Error && err.message.includes('{')) {
        throw err;
      }
      handleFirestoreError(err, OperationType.CREATE, COLLECTIONS.users);
    } finally {
      setRegBusy(false);
    }
  };

  const handleSeedClick = async () => {
    setErrorMsg('');
    setInfoMsg('');
    await onSeedDemo();
    setInfoMsg('Data demo ekosistem lengkap berhasil dimuat ke Firestore.');
  };

  const logoSrc = appConfig.app_logo || DEFAULT_LOGO_URL;
  const appTitle = appConfig.app_name || DEFAULT_APP_CONFIG.app_name;
  const schoolName = appConfig.school_name || DEFAULT_APP_CONFIG.school_name;
  const isRegisterView = authTab === 'register' && appConfig.allow_registration;

  return (
    <div
      className="min-h-screen relative overflow-x-hidden flex flex-col items-center justify-center px-4 py-10 transition-colors duration-200"
      style={{
        background: darkMode
          ? 'linear-gradient(135deg, #0d1633 0%, #1e1645 50%, #38123b 100%)'
          : 'linear-gradient(135deg, #3b82f6 0%, #6d5ce8 48%, #dc6ac9 100%)',
      }}
    >
      {/* Top-Right Theme Toggle */}
      <div className="fixed top-5 right-5 z-30">
        <button
          type="button"
          onClick={onToggleDark}
          aria-label={darkMode ? 'Aktifkan Tema Terang' : 'Aktifkan Tema Gelap'}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-white/20 hover:bg-white/30 text-white backdrop-blur-md border border-white/25 transition-colors cursor-pointer shrink-0"
        >
          {darkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
          <span>{darkMode ? 'Terang' : 'Gelap'}</span>
        </button>
      </div>

      {/* Main Centered Soft-Neumorphic Card */}
      <div className="w-full max-w-[440px] rounded-[28px] bg-[#f8f9fc]/95 dark:bg-[#17152b]/95 backdrop-blur-xl px-6 py-8 sm:px-9 sm:py-9 shadow-[0_28px_60px_rgba(15,23,42,0.28)] border border-white/80 dark:border-white/10">
        {/* Top Circular App Logo Emblem & Branding Inside Card */}
        <div className="flex flex-col items-center text-center mb-6">
          <div
            className="w-20 h-20 rounded-full p-1 shadow-[0_10px_25px_rgba(91,60,232,0.22)] mb-3.5"
            style={{
              background:
                'linear-gradient(135deg, #ec6aa7 0%, #8658e8 52%, #478ff2 100%)',
            }}
          >
            <div className="w-full h-full rounded-full bg-white dark:bg-[#231f3f] p-2 flex items-center justify-center overflow-hidden">
              <img
                src={logoSrc}
                alt={`Logo ${appTitle}`}
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain rounded-full"
              />
            </div>
          </div>

          <h1 className="text-2xl sm:text-[26px] font-extrabold tracking-tight text-[#252242] dark:text-white">
            {appTitle}
          </h1>
          <p className="text-xs font-semibold text-[#5b3ce8] dark:text-[#a78bfa] mt-0.5">
            {schoolName}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
            {isRegisterView
              ? 'Daftar Akun · Buat akun baru portal perwalian'
              : 'Masuk · Gunakan NIP/Username atau NIS & sandi NISN (Siswa)'}
          </p>
        </div>

        {errorMsg && (
          <div className="mb-4 px-3.5 py-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 font-medium">
            {errorMsg}
          </div>
        )}
        {infoMsg && (
          <div className="mb-4 px-3.5 py-2.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-xs text-indigo-700 dark:text-indigo-300 font-medium">
            {infoMsg}
          </div>
        )}

        {!isRegisterView ? (
          <form onSubmit={handleLoginSubmit} className="space-y-4">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  NIP / NIS / Username
                </label>
              </div>
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="Masukkan NIP, NIS (Siswa), atau Username"
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-xl text-sm bg-white dark:bg-[#110f21] border border-slate-200/80 dark:border-slate-700/80 shadow-[0_3px_12px_rgba(30,41,59,0.05)] text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#6b4ce6]"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Kata Sandi / NISN (Siswa)
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg('');
                    setInfoMsg(
                      'Untuk akun Siswa, gunakan NIS sebagai Username dan NISN sebagai Kata Sandi. Untuk akun Orang Tua/Wali, gunakan ortu-<NIS> dan PIN awal 123. Jika lupa sandi khusus, hubungi Admin atau Guru Wali.'
                    );
                  }}
                  className="text-[11px] font-medium text-[#4f67eb] dark:text-[#9cb0ff] hover:underline cursor-pointer"
                >
                  Info login &amp; sandi?
                </button>
              </div>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type={showPass ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Masukkan kata sandi atau NISN"
                  className="w-full pl-10 pr-11 py-2.5 rounded-xl text-sm bg-white dark:bg-[#110f21] border border-slate-200/80 dark:border-slate-700/80 shadow-[0_3px_12px_rgba(30,41,59,0.05)] text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#6b4ce6]"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((v) => !v)}
                  aria-label={showPass ? 'Sembunyikan sandi' : 'Lihat sandi'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer p-1"
                >
                  {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="pt-1">
              <button
                type="submit"
                disabled={loginBusy}
                style={{
                  background: 'linear-gradient(90deg, #8e5ee8 0%, #4863eb 100%)',
                }}
                className="w-full py-3 px-4 rounded-xl text-white text-sm font-bold shadow-[0_10px_24px_rgba(79,99,235,0.34)] hover:opacity-95 disabled:opacity-60 active:scale-[0.99] transition-all cursor-pointer inline-flex items-center justify-center gap-2"
              >
                {loginBusy && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>Masuk</span>
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleRegisterSubmit} className="space-y-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Nama Lengkap
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={regNama}
                  onChange={(e) => setRegNama(e.target.value)}
                  placeholder="Masukkan nama lengkap"
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-xl text-sm bg-white dark:bg-[#110f21] border border-slate-200/80 dark:border-slate-700/80 shadow-[0_3px_12px_rgba(30,41,59,0.05)] text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#6b4ce6]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                NIP / NIS / No. HP
              </label>
              <div className="relative">
                <BadgeInfo className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={regNip}
                  onChange={(e) => setRegNip(e.target.value)}
                  placeholder="Masukkan nomor identitas login"
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-xl text-sm bg-white dark:bg-[#110f21] border border-slate-200/80 dark:border-slate-700/80 shadow-[0_3px_12px_rgba(30,41,59,0.05)] text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#6b4ce6]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Peran Akun
              </label>
              <select
                value={regRole}
                onChange={(e) => setRegRole(e.target.value as UserRole)}
                className="w-full px-3.5 py-2.5 rounded-xl text-sm bg-white dark:bg-[#110f21] border border-slate-200/80 dark:border-slate-700/80 shadow-[0_3px_12px_rgba(30,41,59,0.05)] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#6b4ce6]"
              >
                {allowedRoles.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABELS[r]}
                  </option>
                ))}
              </select>
            </div>

            {(regRole === 'Orang Tua' || regRole === 'Siswa') && students.length > 0 && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Tautkan ke Profil Murid
                </label>
                {students.length > 50 && (
                  <div className="relative mb-1.5">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={regStudentQuery}
                      onChange={(e) => setRegStudentQuery(e.target.value)}
                      placeholder="Cari nama, kelas, atau NIS murid..."
                      className="w-full pl-8 pr-3 py-1.5 rounded-xl text-xs bg-white dark:bg-[#110f21] border border-slate-200/80 dark:border-slate-700/80 text-slate-900 dark:text-white"
                    />
                  </div>
                )}
                <select
                  value={regStudentId}
                  onChange={(e) => setRegStudentId(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl text-sm bg-white dark:bg-[#110f21] border border-slate-200/80 dark:border-slate-700/80 shadow-[0_3px_12px_rgba(30,41,59,0.05)] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#6b4ce6]"
                >
                  <option value="">-- Pilih Murid (Opsional) --</option>
                  {filteredRegStudents.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.nama_lengkap} ({s.kelas} · NIS {s.nis})
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                  {regRole === 'Orang Tua'
                    ? 'Jika belum dipilih saat daftar, Guru Wali atau Admin dapat menautkan akun ke putra/putri Anda.'
                    : 'Jika dikosongkan, sistem otomatis mencocokkan NIS atau membuat profil murid baru untuk Anda lengkapi.'}
                </p>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Kata Sandi / PIN
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type={showRegPass ? 'text' : 'password'}
                  value={regPass}
                  onChange={(e) => setRegPass(e.target.value)}
                  placeholder="Buat kata sandi baru"
                  className="w-full pl-10 pr-11 py-2.5 rounded-xl text-sm bg-white dark:bg-[#110f21] border border-slate-200/80 dark:border-slate-700/80 shadow-[0_3px_12px_rgba(30,41,59,0.05)] text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#6b4ce6]"
                />
                <button
                  type="button"
                  onClick={() => setShowRegPass((v) => !v)}
                  aria-label={showRegPass ? 'Sembunyikan sandi' : 'Lihat sandi'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer p-1"
                >
                  {showRegPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="pt-1">
              <button
                type="submit"
                disabled={regBusy}
                style={{
                  background: 'linear-gradient(90deg, #de66b9 0%, #6b4ce6 100%)',
                }}
                className="w-full py-3 px-4 rounded-xl text-white text-sm font-bold shadow-[0_10px_24px_rgba(107,76,230,0.34)] hover:opacity-95 disabled:opacity-60 active:scale-[0.99] transition-all cursor-pointer inline-flex items-center justify-center gap-2"
              >
                {regBusy && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>Daftar Akun</span>
              </button>
            </div>
          </form>
        )}

        {/* Bottom Switcher Link (No Social Login Buttons) */}
        {appConfig.allow_registration && (
          <div className="mt-6 pt-5 border-t border-slate-200/80 dark:border-slate-700/70 text-center">
            {!isRegisterView ? (
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Belum punya akun?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab('register');
                    setErrorMsg('');
                    setInfoMsg('');
                  }}
                  className="font-bold text-[#4f67eb] dark:text-[#9cb0ff] hover:underline inline-flex items-center gap-0.5 cursor-pointer"
                >
                  <span>Daftar Baru</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </p>
            ) : (
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Sudah punya akun?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab('login');
                    setErrorMsg('');
                    setInfoMsg('');
                  }}
                  className="font-bold text-[#4f67eb] dark:text-[#9cb0ff] hover:underline inline-flex items-center gap-0.5 cursor-pointer"
                >
                  <span>Masuk</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </p>
            )}
          </div>
        )}

        {/* Optional Quick Login & Demo Seeder Controlled by Admin */}
        {(appConfig.show_quick_login || appConfig.show_demo_seed) && (
          <div className="mt-5 pt-4 border-t border-slate-200/80 dark:border-slate-700/70">
            <div
              className={`flex flex-wrap items-center justify-between gap-2 ${
                appConfig.show_quick_login ? 'mb-3' : ''
              }`}
            >
              {appConfig.show_quick_login ? (
                <div className="flex items-center gap-1.5">
                  <UserCheck className="w-3.5 h-3.5 text-[#5b3ce8] dark:text-[#a78bfa]" />
                  <h2 className="text-xs font-bold text-slate-700 dark:text-slate-200">
                    Akun Terhubung Database (Login Sekali Klik)
                  </h2>
                </div>
              ) : (
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Pengisian Data Contoh
                </span>
              )}

              {appConfig.show_demo_seed && (
                <button
                  type="button"
                  onClick={handleSeedClick}
                  disabled={isSeeding}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-semibold bg-white dark:bg-[#221e3f] border border-slate-200 dark:border-slate-700 text-[#5b3ce8] dark:text-[#c4b5fd] hover:bg-slate-50 dark:hover:bg-[#2c2750] disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
                >
                  {isSeeding ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Database className="w-3 h-3" />
                  )}
                  <span>Muat Data Demo</span>
                </button>
              )}
            </div>

            {appConfig.show_quick_login && (
              <>
                {users.length === 0 ? (
                  <div className="p-3 rounded-xl bg-white/80 dark:bg-[#110f21] border border-slate-200/80 dark:border-slate-700 text-center">
                    <p className="text-[11px] text-slate-600 dark:text-slate-300">
                      Database belum memiliki akun. Klik <strong>Muat Data Demo</strong> untuk mengisi data contoh.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {users.length > 20 && (
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          value={quickQuery}
                          onChange={(e) => setQuickQuery(e.target.value)}
                          placeholder={`Cari dari ${users.length} akun (nama / NIP / NIS)...`}
                          className="w-full pl-8 pr-3 py-1.5 rounded-xl text-xs bg-white dark:bg-[#110f21] border border-slate-200/80 dark:border-slate-700 text-slate-900 dark:text-white"
                        />
                      </div>
                    )}
                    <div className="grid grid-cols-1 gap-2 max-h-44 overflow-y-auto pr-0.5">
                      {filteredQuickUsers.map((u) => (
                        <button
                          key={u.id}
                          type="button"
                          onClick={() => onLoginSuccess(u)}
                          className="text-left p-2.5 rounded-xl bg-white dark:bg-[#110f21] border border-slate-200/80 dark:border-slate-700 hover:border-[#6b4ce6] transition-all cursor-pointer flex items-center gap-2.5"
                        >
                          {isTeacherRole(u.role) || u.foto_url ? (
                            <UserAvatar
                              user={u}
                              students={students}
                              sizeClass="w-8 h-8"
                              textClass="text-[10px]"
                            />
                          ) : (
                            <div className="w-8 h-8 rounded-full bg-slate-100 dark:bg-[#221e3f] flex items-center justify-center shrink-0">
                              {ROLE_ICON[u.role]}
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                              {u.nama}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              {u.role} · <span className="font-mono-tabular">{u.nip}</span>
                            </p>
                          </div>
                        </button>
                      ))}
                      {users.length > 40 && filteredQuickUsers.length === 40 && (
                        <p className="text-[10px] text-center text-slate-500 py-1">
                          Menampilkan 40 akun teratas. Ketik di kolom pencarian untuk mencari akun lainnya.
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
