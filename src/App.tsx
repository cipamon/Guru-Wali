import React, { useEffect, useState } from 'react';
import {
  LayoutDashboard,
  Users,
  ClipboardCheck,
  BookOpen,
  MessageSquare,
  Megaphone,
  UserCog,
  UserPlus,
  Printer,
  Search,
  Sun,
  Moon,
  LogOut,
  Menu,
  X,
  ShieldCheck,
  SlidersHorizontal,
  AlertTriangle,
  Bell,
  ArrowRight,
} from 'lucide-react';
import { APIProvider } from '@vis.gl/react-google-maps';
import { GOOGLE_MAPS_API_KEY } from './lib/googleMaps';
import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import {
  COLLECTIONS,
  DEFAULT_APP_CONFIG,
  DEFAULT_LOGO_URL,
  DEFAULT_PRINT_CONFIG,
  colRef,
  db,
  docRef,
  handleFirestoreError,
  OperationType,
  resolveCoverConfig,
  resolveLinkedStudentForUser,
  sanitizeUserForFirestore,
  seedFullEcosystem,
  testConnection,
} from './lib/firebase';
import { applyAppTheme } from './lib/themeUtils';
import { normalizeExternalImageUrl } from './lib/imageUtils';
import type { PrintTablePayload } from './lib/docExportImport';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LoginView } from './components/LoginView';
import { DashboardHome } from './components/DashboardHome';
import { StudentsView } from './components/StudentsView';
import { AttendanceAspectsView } from './components/AttendanceAspectsView';
import { JournalView } from './components/JournalView';
import { CommunicationView } from './components/CommunicationView';
import { AnnouncementsView } from './components/AnnouncementsView';
import { AccountsView } from './components/AccountsView';
import { PrintSystemView } from './components/PrintSystemView';
import { AdminSettingsView } from './components/AdminSettingsView';
import { UserAvatar } from './components/UserAvatar';
import { ProfilePhotoPicker } from './components/ProfilePhotoPicker';
import type {
  NavTabId,
  UserRole,
  WcAnnouncement,
  WcAppConfig,
  WcLog,
  WcMessage,
  WcPrintConfig,
  WcStudent,
  WcUser,
} from './types/waliconnect';

interface MenuItem {
  id: NavTabId;
  label: string;
  icon: React.ReactNode;
  iconTone: string;
}

function getMenuForRole(role: UserRole): MenuItem[] {
  if (role === 'Guru Wali') {
    return [
      { id: 'home', label: 'Beranda Guru Wali', icon: <LayoutDashboard className="w-4 h-4" />, iconTone: 'text-[#5b3ce8] dark:text-[#a78bfa]' },
      { id: 'students', label: 'Murid Dampingan', icon: <Users className="w-4 h-4" />, iconTone: 'text-sky-500' },
      { id: 'attendance_aspects', label: 'Presensi & 5 Aspek', icon: <ClipboardCheck className="w-4 h-4" />, iconTone: 'text-teal-500' },
      { id: 'journal', label: 'Buku Jurnal Perwalian', icon: <BookOpen className="w-4 h-4" />, iconTone: 'text-rose-500' },
      { id: 'communication', label: 'Komunikasi Wali & Siswa', icon: <MessageSquare className="w-4 h-4" />, iconTone: 'text-violet-500' },
      { id: 'announcements', label: 'Agenda & Pengumuman', icon: <Megaphone className="w-4 h-4" />, iconTone: 'text-amber-500' },
      { id: 'add_account', label: 'Tambah Akun', icon: <UserPlus className="w-4 h-4" />, iconTone: 'text-emerald-500' },
      { id: 'accounts', label: 'Tautan Akun Wali', icon: <UserCog className="w-4 h-4" />, iconTone: 'text-indigo-500' },
      { id: 'print_f4', label: 'Cetak Laporan SOP (F4)', icon: <Printer className="w-4 h-4" />, iconTone: 'text-blue-600 dark:text-blue-400' },
    ];
  }
  if (role === 'Orang Tua') {
    return [
      { id: 'home', label: 'Beranda Wali Murid', icon: <LayoutDashboard className="w-4 h-4" />, iconTone: 'text-[#5b3ce8] dark:text-[#a78bfa]' },
      { id: 'students', label: 'Profil Putra/Putri', icon: <Users className="w-4 h-4" />, iconTone: 'text-sky-500' },
      { id: 'attendance_aspects', label: 'Kehadiran & Perkembangan', icon: <ClipboardCheck className="w-4 h-4" />, iconTone: 'text-teal-500' },
      { id: 'journal', label: 'Catatan Konseling Anak', icon: <BookOpen className="w-4 h-4" />, iconTone: 'text-rose-500' },
      { id: 'communication', label: 'Konsultasi Guru Wali', icon: <MessageSquare className="w-4 h-4" />, iconTone: 'text-violet-500' },
      { id: 'announcements', label: 'Info & Undangan Sekolah', icon: <Megaphone className="w-4 h-4" />, iconTone: 'text-amber-500' },
    ];
  }
  if (role === 'Siswa') {
    return [
      { id: 'home', label: 'Beranda Saya', icon: <LayoutDashboard className="w-4 h-4" />, iconTone: 'text-[#5b3ce8] dark:text-[#a78bfa]' },
      { id: 'students', label: 'Profil & Data Diri Saya', icon: <Users className="w-4 h-4" />, iconTone: 'text-sky-500' },
      { id: 'attendance_aspects', label: 'Rekap Hadir & 5 Aspek', icon: <ClipboardCheck className="w-4 h-4" />, iconTone: 'text-teal-500' },
      { id: 'journal', label: 'Riwayat Bimbingan Saya', icon: <BookOpen className="w-4 h-4" />, iconTone: 'text-rose-500' },
      { id: 'communication', label: 'Tanya Guru Wali', icon: <MessageSquare className="w-4 h-4" />, iconTone: 'text-violet-500' },
      { id: 'announcements', label: 'Pengumuman Sekolah', icon: <Megaphone className="w-4 h-4" />, iconTone: 'text-amber-500' },
    ];
  }
  // Admin (Koordinator BK)
  return [
    { id: 'home', label: 'Beranda Supervisi BK', icon: <LayoutDashboard className="w-4 h-4" />, iconTone: 'text-[#5b3ce8] dark:text-[#a78bfa]' },
    { id: 'students', label: 'Direktori Seluruh Murid', icon: <Users className="w-4 h-4" />, iconTone: 'text-sky-500' },
    { id: 'attendance_aspects', label: 'Rekap Hadir & 5 Aspek', icon: <ClipboardCheck className="w-4 h-4" />, iconTone: 'text-teal-500' },
    { id: 'journal', label: 'Log Konseling Lintas Kelas', icon: <BookOpen className="w-4 h-4" />, iconTone: 'text-rose-500' },
    { id: 'communication', label: 'Koordinasi Guru & Wali', icon: <MessageSquare className="w-4 h-4" />, iconTone: 'text-violet-500' },
    { id: 'announcements', label: 'Papan Informasi Sekolah', icon: <Megaphone className="w-4 h-4" />, iconTone: 'text-amber-500' },
    { id: 'add_account', label: 'Tambah Akun', icon: <UserPlus className="w-4 h-4" />, iconTone: 'text-emerald-500' },
    { id: 'accounts', label: 'Manajemen Akun & Role', icon: <UserCog className="w-4 h-4" />, iconTone: 'text-indigo-500' },
    { id: 'print_f4', label: 'Arsip & Cetak SOP (F4)', icon: <Printer className="w-4 h-4" />, iconTone: 'text-blue-600 dark:text-blue-400' },
    { id: 'admin_settings', label: 'Pengaturan Aplikasi & Tema', icon: <SlidersHorizontal className="w-4 h-4" />, iconTone: 'text-fuchsia-500' },
  ];
}

function WaliConnectApp() {
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    return localStorage.getItem('wc_dark_mode') === 'true';
  });

  const [users, setUsers] = useState<WcUser[]>([]);
  const [usersLoaded, setUsersLoaded] = useState(false);
  const [students, setStudents] = useState<WcStudent[]>([]);
  const [logs, setLogs] = useState<WcLog[]>([]);
  const [messages, setMessages] = useState<WcMessage[]>([]);
  const [announcements, setAnnouncements] = useState<WcAnnouncement[]>([]);
  const [printConfig, setPrintConfig] = useState<WcPrintConfig>(DEFAULT_PRINT_CONFIG);
  const [appConfig, setAppConfig] = useState<WcAppConfig>(DEFAULT_APP_CONFIG);

  const [currentUserId, setCurrentUserId] = useState<string | null>(() => {
    return localStorage.getItem('wc_session_user_id');
  });
  const [fallbackUser, setFallbackUser] = useState<WcUser | null>(null);
  const [activeTab, setActiveTab] = useState<NavTabId>('home');
  const [focusStudentId, setFocusStudentId] = useState<string | undefined>(undefined);
  const [searchQuery, setSearchQuery] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isSeeding, setIsSeeding] = useState(false);
  const [printTableData, setPrintTableData] = useState<PrintTablePayload | null>(null);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [profilePhotoDraft, setProfilePhotoDraft] = useState('');
  const [savingProfilePhoto, setSavingProfilePhoto] = useState(false);
  const [profilePhotoError, setProfilePhotoError] = useState('');

  useEffect(() => {
    const onPrintTable = (e: Event) => {
      const payload = (e as CustomEvent<PrintTablePayload>).detail;
      if (!payload) return;
      setPrintTableData(payload);
      document.body.classList.add('printing-table-mode');
      const cleanup = () => {
        document.body.classList.remove('printing-table-mode');
        setPrintTableData(null);
      };
      window.addEventListener('afterprint', cleanup, { once: true });
      setTimeout(() => {
        window.print();
        setTimeout(() => {
          document.body.classList.remove('printing-table-mode');
        }, 1200);
      }, 90);
    };
    window.addEventListener('wc-print-table', onPrintTable);
    return () => window.removeEventListener('wc-print-table', onPrintTable);
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    localStorage.setItem('wc_dark_mode', String(darkMode));
  }, [darkMode]);

  useEffect(() => {
    applyAppTheme(appConfig);
  }, [appConfig]);

  useEffect(() => {
    testConnection();

    const unsubUsers = onSnapshot(
      colRef(COLLECTIONS.users),
      (snap) => {
        const list = snap.docs.map((d) => ({ ...(d.data() as WcUser), id: d.id }));
        setUsers(list);
        setUsersLoaded(true);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, COLLECTIONS.users)
    );

    const unsubStudents = onSnapshot(
      colRef(COLLECTIONS.students),
      (snap) => {
        const list = snap.docs.map((d) => ({ ...(d.data() as WcStudent), id: d.id }));
        setStudents(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, COLLECTIONS.students)
    );

    const unsubLogs = onSnapshot(
      colRef(COLLECTIONS.logs),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ ...(d.data() as WcLog), id: d.id }))
          .sort((a, b) => (b.tanggal || '').localeCompare(a.tanggal || ''));
        setLogs(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, COLLECTIONS.logs)
    );

    const unsubMessages = onSnapshot(
      colRef(COLLECTIONS.messages),
      (snap) => {
        const list = snap.docs.map((d) => ({ ...(d.data() as WcMessage), id: d.id }));
        setMessages(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, COLLECTIONS.messages)
    );

    const unsubAnnouncements = onSnapshot(
      colRef(COLLECTIONS.announcements),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ ...(d.data() as WcAnnouncement), id: d.id }))
          .sort((a, b) => (b.tanggal || '').localeCompare(a.tanggal || ''));
        setAnnouncements(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, COLLECTIONS.announcements)
    );

    const unsubSettings = onSnapshot(
      docRef(COLLECTIONS.settings, 'print_config'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as Partial<WcPrintConfig>;
          setPrintConfig({
            ...DEFAULT_PRINT_CONFIG,
            ...data,
            orientations: {
              ...DEFAULT_PRINT_CONFIG.orientations,
              ...(data.orientations || {}),
            },
            ttd_landscape: {
              ...DEFAULT_PRINT_CONFIG.ttd_landscape!,
              ...(data.ttd_landscape || {}),
              ttd_kepsek_transform:
                data.ttd_landscape?.ttd_kepsek_transform ??
                DEFAULT_PRINT_CONFIG.ttd_landscape!.ttd_kepsek_transform,
              ttd_guru_transform:
                data.ttd_landscape?.ttd_guru_transform ??
                DEFAULT_PRINT_CONFIG.ttd_landscape!.ttd_guru_transform,
              stempel_kepsek_transform:
                data.ttd_landscape?.stempel_kepsek_transform ??
                DEFAULT_PRINT_CONFIG.ttd_landscape!.stempel_kepsek_transform,
            },
            cover_config: resolveCoverConfig(data),
            ...(data.table_styles ? { table_styles: data.table_styles } : {}),
          });
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, `${COLLECTIONS.settings}/print_config`)
    );

    const unsubAppSettings = onSnapshot(
      docRef(COLLECTIONS.settings, 'app_config'),
      (snap) => {
        if (snap.exists()) {
          const next = { ...DEFAULT_APP_CONFIG, ...(snap.data() as Partial<WcAppConfig>) };
          setAppConfig(next);
          if (localStorage.getItem('wc_dark_mode') === null) {
            setDarkMode(next.default_theme_mode === 'dark');
          }
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, `${COLLECTIONS.settings}/app_config`)
    );

    return () => {
      unsubUsers();
      unsubStudents();
      unsubLogs();
      unsubMessages();
      unsubAnnouncements();
      unsubSettings();
      unsubAppSettings();
    };
  }, []);

  useEffect(() => {
    if (!usersLoaded || !currentUserId) return;
    const syncedUser = users.find((u) => u.id === currentUserId);
    if (syncedUser) {
      if (fallbackUser !== null) {
        setFallbackUser(null);
      }
      return;
    }
    if (fallbackUser === null) {
      setCurrentUserId(null);
      localStorage.removeItem('wc_session_user_id');
    }
  }, [usersLoaded, users, currentUserId, fallbackUser]);

  const currentUser =
    users.find((u) => u.id === currentUserId) ??
    (fallbackUser && fallbackUser.id === currentUserId ? fallbackUser : null);

  useEffect(() => {
    if (!currentUser) return;
    const allowedTabs = getMenuForRole(currentUser.role).map((m) => m.id);
    if (!allowedTabs.includes(activeTab)) {
      setActiveTab('home');
    }
  }, [currentUser?.role, activeTab]);

  const handleLoginSuccess = (user: WcUser) => {
    setFallbackUser(user);
    setCurrentUserId(user.id);
    localStorage.setItem('wc_session_user_id', user.id);
    setActiveTab('home');
    setSearchQuery('');
  };

  const handleLogout = () => {
    setCurrentUserId(null);
    setFallbackUser(null);
    localStorage.removeItem('wc_session_user_id');
    setMobileMenuOpen(false);
  };

  const handleSeedDemo = async () => {
    setIsSeeding(true);
    try {
      await seedFullEcosystem();
    } finally {
      setIsSeeding(false);
    }
  };

  const handleNavigate = (tab: NavTabId, studentId?: string) => {
    setActiveTab(tab);
    if (studentId) setFocusStudentId(studentId);
    setMobileMenuOpen(false);
  };

  if (!currentUser) {
    return (
      <LoginView
        users={users}
        students={students}
        appConfig={appConfig}
        darkMode={darkMode}
        onToggleDark={() => setDarkMode((d) => !d)}
        onLoginSuccess={handleLoginSuccess}
        onSeedDemo={handleSeedDemo}
        isSeeding={isSeeding}
      />
    );
  }

  const menuItems = getMenuForRole(currentUser.role);
  const currentMenu = menuItems.find((m) => m.id === activeTab) ?? menuItems[0];
  const appTitle = appConfig.app_name || DEFAULT_APP_CONFIG.app_name;
  const appLogo = appConfig.app_logo || DEFAULT_LOGO_URL;

  const anyPerwalianConfigured = students.some((s) => Boolean(s.guru_wali_id));
  const myPerwalianStudents = students.filter((s) => s.guru_wali_id === currentUser.id);
  const isParentOrStudent = currentUser.role === 'Orang Tua' || currentUser.role === 'Siswa';
  const linkedStudent = isParentOrStudent
    ? resolveLinkedStudentForUser(currentUser, students)
    : undefined;

  const effectiveStudents = isParentOrStudent
    ? linkedStudent
      ? [linkedStudent]
      : []
    : currentUser.role === 'Guru Wali' && anyPerwalianConfigured
      ? myPerwalianStudents
      : students;

  const effectiveLogs = isParentOrStudent
    ? linkedStudent
      ? logs.filter((l) => l.student_id === linkedStudent.id)
      : []
    : currentUser.role === 'Guru Wali' && anyPerwalianConfigured
      ? logs.filter((l) => effectiveStudents.some((s) => s.id === l.student_id))
      : logs;

  const effectiveStudentIds = new Set(effectiveStudents.map((s) => s.id));
  const effectiveUsers =
    currentUser.role === 'Guru Wali' && anyPerwalianConfigured
      ? users.filter(
          (u) =>
            u.id === currentUser.id ||
            u.role === 'Admin' ||
            u.role === 'Guru Wali' ||
            (Boolean(u.linked_student_id) && effectiveStudentIds.has(u.linked_student_id!))
        )
      : users;

  const effectiveMessages = messages.filter((m) => {
    if (m.channel_type === 'account') {
      if (currentUser.role === 'Admin') return true;
      return m.sender_id === currentUser.id || m.target_id === currentUser.id;
    }
    if (isParentOrStudent) {
      return linkedStudent ? m.target_id === linkedStudent.id : false;
    }
    if (currentUser.role === 'Guru Wali' && anyPerwalianConfigured) {
      return effectiveStudentIds.has(m.target_id);
    }
    return true;
  });

  const openProfilePhotoModal = () => {
    setProfilePhotoDraft(currentUser.foto_url || '');
    setProfilePhotoError('');
    setProfileModalOpen(true);
  };

  const handleSaveMyProfilePhoto = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfilePhotoError('');
    setSavingProfilePhoto(true);
    try {
      const normalized = profilePhotoDraft.trim()
        ? normalizeExternalImageUrl(profilePhotoDraft) || profilePhotoDraft.trim()
        : '';
      const updatedUser = sanitizeUserForFirestore({
        ...currentUser,
        foto_url: normalized,
      });
      await setDoc(doc(db, COLLECTIONS.users, currentUser.id), updatedUser);
      setFallbackUser(updatedUser);
      setProfileModalOpen(false);
    } catch (err) {
      setProfilePhotoError(
        err instanceof Error ? err.message : 'Gagal menyimpan foto profil akun.'
      );
      handleFirestoreError(err, OperationType.UPDATE, `${COLLECTIONS.users}/${currentUser.id}`);
    } finally {
      setSavingProfilePhoto(false);
    }
  };

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full">
      <div className="px-5 py-5 flex items-center gap-3">
        <img
          src={appLogo}
          alt={`Logo ${appTitle}`}
          referrerPolicy="no-referrer"
          className="w-9 h-9 rounded-xl object-contain border border-[#e6e0fb] dark:border-[#342c63] bg-white p-0.5 shadow-xs shrink-0"
        />
        <div className="min-w-0">
          <p className="text-base font-extrabold tracking-tight text-[#1e1b3a] dark:text-white truncate">
            {appTitle}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
            {currentUser.role}
          </p>
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-2 space-y-1">
        {menuItems.map((item) => {
          const active = currentMenu.id === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNavigate(item.id)}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                active
                  ? 'bg-[#eae4ff] dark:bg-[#2a2155] text-[#5b3ce8] dark:text-[#c4b5fd] shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-white/80 dark:hover:bg-[#1e1a38]'
              }`}
            >
              <span
                className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                  active
                    ? 'bg-[#6b4df2] text-white shadow-xs'
                    : `bg-white/90 dark:bg-[#221d40] ${item.iconTone}`
                }`}
              >
                {item.icon}
              </span>
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Sidebar Highlight Card matching pastel peach-coral card */}
      {(currentUser.role === 'Guru Wali' || currentUser.role === 'Admin') && (
        <div className="m-3 p-4 rounded-2xl bg-gradient-to-br from-[#fdf0e7] via-[#fae7f3] to-[#f1eaff] dark:from-[#261d33] dark:to-[#1f1938] border border-white/80 dark:border-[#342c63] shadow-xs">
          <div className="flex items-center gap-2 text-[#5b3ce8] dark:text-[#c4b5fd] mb-1.5">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span className="text-[11px] font-bold">
              {appConfig.sidebar_sop_title || DEFAULT_APP_CONFIG.sidebar_sop_title}
            </span>
          </div>
          <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed mb-3">
            {appConfig.sidebar_sop_desc || DEFAULT_APP_CONFIG.sidebar_sop_desc}
          </p>
          <button
            type="button"
            onClick={() => handleNavigate('print_f4')}
            className="w-full py-2 px-3 rounded-full bg-gradient-to-r from-[#ff8a7a] to-[#f06496] hover:opacity-95 text-white text-[11px] font-bold shadow-xs transition-opacity inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <span>Cetak SOP F4</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <div className="p-3 border-t border-[#ebe7fc]/80 dark:border-[#241f42]">
        <button
          type="button"
          onClick={handleLogout}
          className="w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50/80 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
          <span>Keluar Akun</span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      <div
        className="app-shell min-h-screen text-[#1e1b3a] dark:text-slate-100 flex"
        style={{
          background: darkMode
            ? 'linear-gradient(135deg, #0d0b1a 0%, #17122a 52%, #0f1629 100%)'
            : 'linear-gradient(135deg, #f3ecff 0%, #fef1ea 45%, #edf6ff 100%)',
        }}
      >
      {/* Desktop Sidebar */}
      <aside className="no-print hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-white/85 dark:bg-[#151228]/92 backdrop-blur-xl border-r border-white/80 dark:border-[#241f42] shadow-[4px_0_24px_rgba(91,60,232,0.04)] z-30">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="no-print fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/50"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] bg-white/95 dark:bg-[#151228] backdrop-blur-xl h-full border-r border-white/80 dark:border-[#241f42] z-10">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="absolute top-4 right-3 p-1.5 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="app-main-wrap flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="no-print sticky top-0 z-20 px-4 sm:px-6 pt-3.5 pb-2 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Buka menu navigasi"
              className="lg:hidden p-2 rounded-xl bg-white/90 dark:bg-[#1a1632] border border-white dark:border-[#2e2852] shadow-xs text-slate-700 dark:text-slate-200 cursor-pointer shrink-0"
            >
              <Menu className="w-4 h-4" />
            </button>

            <div className="hidden sm:flex items-center relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari murid, NIS, atau topik jurnal..."
                className="w-full pl-10 pr-4 py-2 rounded-full text-xs bg-white/90 dark:bg-[#1a1632]/90 border border-white dark:border-[#2e2852] shadow-[0_4px_16px_rgba(30,27,58,0.04)] text-[#1e1b3a] dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#6b4df2]"
              />
            </div>

            <div className="sm:hidden min-w-0">
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {appTitle}
              </p>
              <h1 className="text-sm font-bold text-[#1e1b3a] dark:text-white truncate">
                {currentMenu.label}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => handleNavigate('announcements')}
              aria-label="Pengumuman Sekolah"
              title="Lihat Agenda & Pengumuman"
              className="relative p-2.5 rounded-full bg-white/90 dark:bg-[#1a1632] border border-white dark:border-[#2e2852] shadow-xs text-[#6b4df2] dark:text-[#a78bfa] hover:bg-white cursor-pointer"
            >
              <Bell className="w-4 h-4" />
              {announcements.length > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center">
                  {announcements.length > 9 ? '9+' : announcements.length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              aria-label="Ganti Tema"
              className="p-2.5 rounded-full bg-white/90 dark:bg-[#1a1632] border border-white dark:border-[#2e2852] shadow-xs text-slate-600 dark:text-slate-300 hover:bg-white cursor-pointer"
            >
              {darkMode ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={openProfilePhotoModal}
              title="Klik untuk mengatur foto profil akun"
              className="flex items-center gap-2.5 pl-1 pr-3 py-1 rounded-full bg-white/90 dark:bg-[#1a1632]/90 border border-white dark:border-[#2e2852] shadow-xs hover:ring-2 hover:ring-[#6b4df2]/35 transition-all cursor-pointer"
            >
              <UserAvatar
                user={currentUser}
                students={students}
                sizeClass="w-8 h-8"
                textClass="text-xs"
              />
              <div className="hidden sm:block text-left">
                <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-tight">
                  Selamat datang,
                </p>
                <p className="text-xs font-bold text-[#1e1b3a] dark:text-white truncate max-w-[140px] leading-tight">
                  {currentUser.nama}
                </p>
              </div>
            </button>
          </div>
        </header>

        {/* Active View Content */}
        <main className="app-main-content flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          {currentUser.role === 'Guru Wali' &&
            anyPerwalianConfigured &&
            myPerwalianStudents.length === 0 &&
            currentMenu.id !== 'accounts' &&
            currentMenu.id !== 'add_account' && (
              <div className="mb-5 px-4 py-3 rounded-2xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-800 dark:text-amber-200">
                <span>
                  Belum ada siswa perwalian yang ditetapkan untuk akun Anda. Silakan pilih siswa perwalian di menu{' '}
                  <strong>Tautan Akun Wali</strong> atau hubungi Admin.
                </span>
                <button
                  type="button"
                  onClick={() => handleNavigate('accounts')}
                  className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-semibold cursor-pointer"
                >
                  Pilih Siswa Perwalian
                </button>
              </div>
            )}

          {currentMenu.id === 'home' && (
            <DashboardHome
              currentUser={currentUser}
              users={effectiveUsers}
              students={effectiveStudents}
              logs={effectiveLogs}
              announcements={announcements}
              darkMode={darkMode}
              onNavigate={handleNavigate}
            />
          )}

          {currentMenu.id === 'students' && (
            <StudentsView
              students={effectiveStudents}
              role={currentUser.role}
              linkedStudentId={linkedStudent?.id ?? currentUser.linked_student_id}
              currentUser={currentUser}
              users={users}
              searchQuery={searchQuery}
              initialSelectedId={focusStudentId}
              appConfig={appConfig}
            />
          )}

          {currentMenu.id === 'attendance_aspects' && (
            <AttendanceAspectsView
              students={effectiveStudents}
              logs={effectiveLogs}
              role={currentUser.role}
              linkedStudentId={linkedStudent?.id ?? currentUser.linked_student_id}
              currentUserNip={currentUser.nip}
            />
          )}

          {currentMenu.id === 'journal' && (
            <JournalView
              logs={effectiveLogs}
              students={effectiveStudents}
              currentUser={currentUser}
              searchQuery={searchQuery}
            />
          )}

          {currentMenu.id === 'communication' && (
            <CommunicationView
              messages={effectiveMessages}
              users={effectiveUsers}
              students={effectiveStudents}
              currentUser={currentUser}
              searchQuery={searchQuery}
            />
          )}

          {currentMenu.id === 'announcements' && (
            <AnnouncementsView
              announcements={announcements}
              currentUser={currentUser}
            />
          )}

          {currentMenu.id === 'add_account' && (
            <AccountsView
              users={users}
              students={students}
              currentUser={currentUser}
              focusMode="add_only"
            />
          )}

          {currentMenu.id === 'accounts' && (
            <AccountsView
              users={users}
              students={students}
              currentUser={currentUser}
            />
          )}

          {currentMenu.id === 'print_f4' && (
            <PrintSystemView
              config={printConfig}
              appConfig={appConfig}
              students={effectiveStudents}
              logs={effectiveLogs}
              currentUser={currentUser}
              users={users}
              onConfigSaved={(saved) => setPrintConfig(saved)}
            />
          )}

          {currentMenu.id === 'admin_settings' && currentUser.role === 'Admin' && (
            <AdminSettingsView
              appConfig={appConfig}
              printConfig={printConfig}
              darkMode={darkMode}
              onSetDarkMode={setDarkMode}
              users={users}
              students={students}
              currentUser={currentUser}
            />
          )}
        </main>
      </div>
    </div>
    {printTableData && (
      <div className="hidden print-table-portal bg-white text-slate-900">
        <div className="mb-4 pb-2 border-b-2 border-slate-900">
          <h1 className="text-base font-bold uppercase tracking-wide">{printTableData.title}</h1>
          <p className="text-xs text-slate-600 mt-0.5">
            {printTableData.subtitle ? `${printTableData.subtitle} · ` : ''}
            Dicetak: {new Date().toLocaleDateString('id-ID')}
          </p>
        </div>
        <table className="w-full border-collapse text-[11px]">
          <thead>
            <tr>
              {printTableData.headers.map((h, i) => (
                <th
                  key={i}
                  className="border border-slate-400 bg-slate-100 px-2 py-1.5 text-left font-bold"
                >
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {printTableData.rows.map((row, rIdx) => (
              <tr key={rIdx}>
                {row.map((cell, cIdx) => (
                  <td
                    key={cIdx}
                    className="border border-slate-300 px-2 py-1.5 align-top whitespace-pre-line"
                  >
                    {cell || '-'}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )}
    {profileModalOpen && (
      <div
        className="no-print fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
        role="dialog"
        aria-modal="true"
      >
        <div
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-lg shadow-xl overflow-hidden"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Foto Profil Akun
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {currentUser.nama} · {currentUser.role}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setProfileModalOpen(false)}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          <form onSubmit={handleSaveMyProfilePhoto} className="p-6 space-y-4">
            {profilePhotoError && (
              <div className="px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 font-medium">
                {profilePhotoError}
              </div>
            )}
            <ProfilePhotoPicker
              value={profilePhotoDraft}
              onChange={setProfilePhotoDraft}
              userId={currentUser.id}
              nama={currentUser.nama}
              jabatan={currentUser.jabatan}
              role={currentUser.role}
            />
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setProfileModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingProfilePhoto}
                className="px-4 py-2 rounded-xl bg-[#5b3ce8] hover:bg-[#4b2fd6] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                {savingProfilePhoto ? 'Menyimpan...' : 'Simpan Foto Profil'}
              </button>
            </div>
          </form>
        </div>
      </div>
    )}
    </>
  );
}

export default function App() {
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);

  useEffect(() => {
    const onQuotaExceeded = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  const appTree = (
    <ErrorBoundary>
      {mapsQuotaExceeded && (
        <div
          role="alert"
          className="no-print sticky top-0 z-50 w-full bg-amber-50 dark:bg-amber-950 border-b border-amber-300 dark:border-amber-800 px-4 py-2.5 text-xs text-amber-900 dark:text-amber-100 flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <span>
              <strong>Batas Kuota Demo Google Maps Tercapai:</strong> Fitur peta, pencarian alamat, atau rute jalan sementara tidak tersedia karena kuota demo Google Maps Platform telah habis. Anda dapat menambahkan API key Google Cloud Anda sendiri atau mengisi koordinat/jarak secara manual.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setMapsQuotaExceeded(false)}
            className="px-2.5 py-1 rounded-lg border border-amber-300 dark:border-amber-700 text-[11px] font-semibold hover:bg-amber-100 dark:hover:bg-amber-900 cursor-pointer shrink-0"
          >
            Tutup
          </button>
        </div>
      )}
      <WaliConnectApp />
    </ErrorBoundary>
  );

  if (!GOOGLE_MAPS_API_KEY) {
    return appTree;
  }

  return (
    <APIProvider
      apiKey={GOOGLE_MAPS_API_KEY}
      version="beta"
      language="id"
      region="ID"
      libraries={['places', 'marker', 'routes']}
    >
      {appTree}
    </APIProvider>
  );
}
