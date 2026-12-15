import React, { useMemo, useState } from 'react';
import {
  UserPlus,
  Trash2,
  Link2,
  Loader2,
  Edit3,
  X,
  CheckSquare,
  Square,
  Eye,
  EyeOff,
  Sparkles,
  Upload,
  GraduationCap,
  RefreshCw,
  CheckCircle2,
  Search,
  ChevronLeft,
  ChevronRight,
  Database,
} from 'lucide-react';
import { doc, setDoc, writeBatch } from 'firebase/firestore';
import {
  activateStudentAccountsBatch,
  COLLECTIONS,
  db,
  findStudentSiswaAccount,
  handleFirestoreError,
  OperationType,
  sanitizeUserForFirestore,
} from '../lib/firebase';
import {
  buildDapodikSyncPlan,
  executeDapodikSyncToFirestore,
  fetchBundledDapodikStudents,
  type DapodikSyncProgress,
} from '../lib/dapodikImport';
import {
  downloadRecordsXlsTemplate,
  exportRecordsToPdf,
  exportRecordsToWord,
  exportRecordsToXls,
  importRecordsFromFile,
  triggerTablePrint,
} from '../lib/docExportImport';
import { compressSignatureFile, normalizeExternalImageUrl } from '../lib/imageUtils';
import { PerwalianAssignmentPanel } from './PerwalianAssignmentPanel';
import { DataActionsBar } from './DataActionsBar';
import { ProfilePhotoPicker } from './ProfilePhotoPicker';
import { UserAvatar } from './UserAvatar';
import type { UserRole, WcStudent, WcUser } from '../types/waliconnect';

interface AccountsViewProps {
  users: WcUser[];
  students: WcStudent[];
  currentUser: WcUser;
  focusMode?: 'add_only' | 'full';
}

const ACCOUNT_HEADERS = ['Nama', 'NIP_Login', 'Peran', 'PIN', 'Murid Tertaut'];

function pickAccountCell(row: Record<string, unknown>, ...keys: string[]): string {
  const entries = Object.entries(row);
  for (const key of keys) {
    const found = entries.find(
      ([k]) => k.trim().toLowerCase() === key.trim().toLowerCase()
    );
    if (found && String(found[1] ?? '').trim()) {
      return String(found[1]).trim();
    }
  }
  return '';
}

function normalizeUserRole(raw: string, allowAdmin: boolean): UserRole {
  const lower = raw.toLowerCase();
  if (lower.includes('admin') && allowAdmin) return 'Admin';
  if (lower.includes('guru') && allowAdmin) return 'Guru Wali';
  if (lower.includes('siswa') || lower.includes('murid')) return 'Siswa';
  return 'Orang Tua';
}

export const AccountsView: React.FC<AccountsViewProps> = ({
  users,
  students,
  currentUser,
  focusMode = 'full',
}) => {
  const isAdmin = currentUser.role === 'Admin';
  const canManage = isAdmin || currentUser.role === 'Guru Wali';
  const [nama, setNama] = useState('');
  const [nip, setNip] = useState('');
  const [role, setRole] = useState<UserRole>('Orang Tua');
  const [password, setPassword] = useState('123');
  const [showPin, setShowPin] = useState(false);
  const [jabatan, setJabatan] = useState('');
  const [fotoUrl, setFotoUrl] = useState('');
  const anyPerwalianConfigured = students.some((s) => Boolean(s.guru_wali_id));
  const scopedStudents =
    isAdmin || !anyPerwalianConfigured
      ? students
      : students.filter((s) => s.guru_wali_id === currentUser.id);
  const scopedStudentIds = new Set(scopedStudents.map((s) => s.id));

  const [linkedStudentId, setLinkedStudentId] = useState(scopedStudents[0]?.id || '');
  const [addStudentSearch, setAddStudentSearch] = useState('');
  const [editStudentSearch, setEditStudentSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [roleFilter, setRoleFilter] = useState<'Semua' | UserRole>('Semua');
  const [accountSearch, setAccountSearch] = useState('');
  const [accountClassFilter, setAccountClassFilter] = useState('Semua');
  const [accountPage, setAccountPage] = useState(1);
  const ACCOUNTS_PER_PAGE = 30;

  const [editingUser, setEditingUser] = useState<WcUser | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState('');

  const [linkPickerUser, setLinkPickerUser] = useState<WcUser | null>(null);
  const [linkPickerSearch, setLinkPickerSearch] = useState('');

  const [checkedIds, setCheckedIds] = useState<string[]>([]);
  const [activatingStudents, setActivatingStudents] = useState(false);
  const [syncingDapodik, setSyncingDapodik] = useState(false);
  const [dapodikProgress, setDapodikProgress] = useState<DapodikSyncProgress | null>(null);
  const [studentActivationNotice, setStudentActivationNotice] = useState('');
  const [studentActivationError, setStudentActivationError] = useState('');
  const [notice, setNotice] = useState('');
  const [actionError, setActionError] = useState('');

  const studentById = useMemo(() => {
    const map = new Map<string, WcStudent>();
    students.forEach((s) => map.set(s.id, s));
    return map;
  }, [students]);

  const mentoredCountByGuruId = useMemo(() => {
    const map = new Map<string, number>();
    students.forEach((s) => {
      if (s.guru_wali_id) {
        map.set(s.guru_wali_id, (map.get(s.guru_wali_id) || 0) + 1);
      }
    });
    return map;
  }, [students]);

  const classOptions = useMemo(() => {
    const set = new Set<string>();
    scopedStudents.forEach((s) => {
      if (s.kelas) set.add(s.kelas);
    });
    return ['Semua', ...Array.from(set).sort((a, b) => a.localeCompare(b))];
  }, [scopedStudents]);

  const visibleUsers = useMemo(
    () =>
      isAdmin || !anyPerwalianConfigured
        ? users
        : users.filter(
            (u) =>
              u.id === currentUser.id ||
              u.role === 'Admin' ||
              u.role === 'Guru Wali' ||
              !u.linked_student_id ||
              scopedStudentIds.has(u.linked_student_id)
          ),
    [isAdmin, anyPerwalianConfigured, users, currentUser.id, scopedStudentIds]
  );

  const canModifyAccount = (target: WcUser) => {
    if (isAdmin) return true;
    if (currentUser.role !== 'Guru Wali') return false;
    if (target.role !== 'Orang Tua' && target.role !== 'Siswa') return false;
    if (!anyPerwalianConfigured) return true;
    return !target.linked_student_id || scopedStudentIds.has(target.linked_student_id);
  };

  const filteredUsers = useMemo(() => {
    const q = accountSearch.trim().toLowerCase();
    return visibleUsers.filter((u) => {
      if (roleFilter !== 'Semua' && u.role !== roleFilter) return false;
      const linked = u.linked_student_id ? studentById.get(u.linked_student_id) : undefined;
      if (accountClassFilter !== 'Semua') {
        if (!linked || linked.kelas !== accountClassFilter) return false;
      }
      if (q) {
        const hitUser =
          u.nama.toLowerCase().includes(q) ||
          u.nip.toLowerCase().includes(q) ||
          (u.jabatan || '').toLowerCase().includes(q) ||
          u.role.toLowerCase().includes(q);
        const hitStudent =
          linked &&
          (linked.nama_lengkap.toLowerCase().includes(q) ||
            linked.nis.toLowerCase().includes(q) ||
            linked.kelas.toLowerCase().includes(q));
        if (!hitUser && !hitStudent) return false;
      }
      return true;
    });
  }, [visibleUsers, roleFilter, accountClassFilter, accountSearch, studentById]);

  const totalAccountPages = Math.max(1, Math.ceil(filteredUsers.length / ACCOUNTS_PER_PAGE));
  const safeAccountPage = Math.min(accountPage, totalAccountPages);
  const paginatedUsers = useMemo(() => {
    const start = (safeAccountPage - 1) * ACCOUNTS_PER_PAGE;
    return filteredUsers.slice(start, start + ACCOUNTS_PER_PAGE);
  }, [filteredUsers, safeAccountPage]);

  const allIds = filteredUsers.map((u) => u.id);
  const activeCheckedSet = new Set(checkedIds);
  const activeChecked = allIds.filter((id) => activeCheckedSet.has(id));
  const allSelected = allIds.length > 0 && activeChecked.length === allIds.length;
  const targetUsers =
    activeChecked.length > 0
      ? filteredUsers.filter((u) => activeCheckedSet.has(u.id))
      : filteredUsers;

  const toggleSelect = (id: string) => {
    setCheckedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleSelectAll = () => {
    if (allSelected) {
      setCheckedIds([]);
    } else {
      setCheckedIds(allIds);
    }
  };

  const getStudentLabel = (studentId?: string) => {
    if (!studentId) return '-';
    const st = studentById.get(studentId);
    return st ? `${st.nama_lengkap} (${st.kelas})` : studentId;
  };

  const defaultJabatanFor = (r: UserRole, studentId?: string) => {
    const st = studentId ? students.find((s) => s.id === studentId) : undefined;
    if (r === 'Orang Tua') return st ? `Wali Murid dari ${st.nama_lengkap}` : 'Orang Tua / Wali Murid';
    if (r === 'Siswa') return st ? `Murid Kelas ${st.kelas}` : 'Peserta Didik';
    if (r === 'Guru Wali') return 'Guru Wali Pendamping';
    return 'Administrator / Koordinator BK';
  };

  const handlePrefillFromStudent = (studentId: string, targetRole: 'Siswa' | 'Orang Tua') => {
    const st = students.find((s) => s.id === studentId);
    if (!st) return;
    setRole(targetRole);
    setLinkedStudentId(st.id);
    if (targetRole === 'Siswa') {
      setNama(st.nama_lengkap);
      setNip(st.nis || st.nisn || st.whatsapp || '');
      setJabatan(`Murid Kelas ${st.kelas}`);
      setPassword(st.nisn?.trim() || '123');
    } else {
      setNama(st.nama_ayah || st.nama_ibu || `Wali ${st.nama_lengkap}`);
      setNip(st.kontak_ortu || st.perwalian_induk?.hp_ayah || st.perwalian_induk?.hp_ibu || `ortu-${st.nis}`);
      setJabatan(`Wali Murid dari ${st.nama_lengkap}`);
      setPassword('123');
    }
    setActionError('');
    setNotice(
      targetRole === 'Siswa'
        ? `Formulir diisi otomatis untuk akun Siswa ${st.nama_lengkap} (User: NIS, Password: ${st.nisn?.trim() ? 'NISN' : '123'}). Silakan cek lalu klik Simpan Akun.`
        : `Formulir diisi otomatis untuk akun ${targetRole} dari data ${st.nama_lengkap}. Silakan cek lalu klik Simpan Akun.`
    );
  };

  const handleAddAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionError('');
    setNotice('');
    const cleanNama = nama.trim();
    const cleanNip = nip.trim();
    const cleanPin = password.trim();
    if (!cleanNama || !cleanNip || !cleanPin) {
      setActionError('Nama Lengkap, NIP/NIS/Login, dan PIN wajib diisi.');
      return;
    }
    const duplicate = users.find(
      (u) => u.nip.trim().toLowerCase() === cleanNip.toLowerCase()
    );
    if (duplicate) {
      setActionError(
        `ID Login / NIP "${cleanNip}" sudah digunakan oleh akun "${duplicate.nama}". Gunakan NIP/NIS/No. HP lain.`
      );
      return;
    }

    setBusy(true);
    try {
      const id = `usr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const resolvedRole: UserRole = isAdmin ? role : role === 'Siswa' ? 'Siswa' : 'Orang Tua';
      const isStaffRole = resolvedRole === 'Guru Wali' || resolvedRole === 'Admin';
      const allowedLinkId =
        !isStaffRole &&
        linkedStudentId &&
        (isAdmin || !anyPerwalianConfigured || scopedStudentIds.has(linkedStudentId))
          ? linkedStudentId
          : '';
      const normalizedFoto = fotoUrl.trim()
        ? normalizeExternalImageUrl(fotoUrl) || fotoUrl.trim()
        : '';
      const newUser = sanitizeUserForFirestore({
        id,
        nama: cleanNama,
        nip: cleanNip,
        role: resolvedRole,
        password: cleanPin,
        ...(allowedLinkId ? { linked_student_id: allowedLinkId } : {}),
        jabatan: (jabatan.trim() || defaultJabatanFor(resolvedRole, allowedLinkId)).slice(0, 160),
        ...(normalizedFoto ? { foto_url: normalizedFoto } : {}),
        created_at: new Date().toISOString(),
      });
      await setDoc(doc(db, COLLECTIONS.users, id), newUser);
      setNama('');
      setNip('');
      setJabatan('');
      setFotoUrl('');
      setNotice(`Akun "${newUser.nama}" (${newUser.role}) berhasil ditambahkan dan siap digunakan untuk login.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Gagal menyimpan akun baru.');
      handleFirestoreError(err, OperationType.CREATE, COLLECTIONS.users);
    } finally {
      setBusy(false);
    }
  };

  const handleSaveEditUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    setEditError('');
    const cleanNama = editingUser.nama.trim();
    const cleanNip = editingUser.nip.trim();
    if (!cleanNama || !cleanNip) {
      setEditError('Nama Lengkap dan NIP/NIS/Login wajib diisi.');
      return;
    }
    const prevUser = users.find((u) => u.id === editingUser.id);
    if (prevUser && !canModifyAccount(prevUser)) {
      setEditError('Anda tidak memiliki izin mengubah akun ini.');
      return;
    }
    const duplicate = users.find(
      (u) => u.id !== editingUser.id && u.nip.trim().toLowerCase() === cleanNip.toLowerCase()
    );
    if (duplicate) {
      setEditError(
        `ID Login / NIP "${cleanNip}" sudah digunakan oleh akun "${duplicate.nama}".`
      );
      return;
    }

    setSavingEdit(true);
    try {
      const nextRole = isAdmin ? editingUser.role : prevUser?.role || editingUser.role;
      const isNextStaff = nextRole === 'Guru Wali' || nextRole === 'Admin';
      const normalizedEditFoto = (editingUser.foto_url || '').trim()
        ? normalizeExternalImageUrl(editingUser.foto_url) || (editingUser.foto_url || '').trim()
        : '';
      const validEditStudentId =
        !isNextStaff &&
        editingUser.linked_student_id &&
        (isAdmin || !anyPerwalianConfigured || scopedStudentIds.has(editingUser.linked_student_id))
          ? editingUser.linked_student_id
          : '';
      const normalizedEditTtd = (editingUser.ttd_url || '').trim()
        ? normalizeExternalImageUrl(editingUser.ttd_url) || (editingUser.ttd_url || '').trim()
        : '';
      const payload = sanitizeUserForFirestore({
        id: editingUser.id,
        nama: cleanNama,
        nip: cleanNip,
        role: nextRole,
        password: editingUser.password.trim() || '123',
        jabatan: (editingUser.jabatan?.trim() || nextRole).slice(0, 160),
        ...(normalizedEditFoto ? { foto_url: normalizedEditFoto } : {}),
        ...(isNextStaff && normalizedEditTtd ? { ttd_url: normalizedEditTtd } : {}),
        ...(validEditStudentId ? { linked_student_id: validEditStudentId } : {}),
        ...(editingUser.created_at ? { created_at: editingUser.created_at } : {}),
      });

      const batch = writeBatch(db);
      batch.set(doc(db, COLLECTIONS.users, editingUser.id), payload);

      const wasStaff = prevUser?.role === 'Guru Wali' || prevUser?.role === 'Admin';
      if (wasStaff) {
        const now = new Date().toISOString();
        const assignedStudents = students.filter((s) => s.guru_wali_id === editingUser.id);
        if (!isNextStaff) {
          assignedStudents.forEach((st) => {
            batch.update(doc(db, COLLECTIONS.students, st.id), {
              guru_wali_id: '',
              guru_wali_nama: '',
              updated_at: now,
            });
          });
        } else if (prevUser && payload.nama !== prevUser.nama) {
          assignedStudents.forEach((st) => {
            batch.update(doc(db, COLLECTIONS.students, st.id), {
              guru_wali_id: editingUser.id.slice(0, 128),
              guru_wali_nama: payload.nama.slice(0, 160),
              updated_at: now,
            });
          });
        }
      }

      await batch.commit();
      setNotice(`Akun "${payload.nama}" berhasil diperbarui dan disinkronkan.`);
      setEditingUser(null);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Gagal memperbarui akun.');
      handleFirestoreError(err, OperationType.UPDATE, `${COLLECTIONS.users}/${editingUser.id}`);
    } finally {
      setSavingEdit(false);
    }
  };

  const handleUpdateLink = async (userId: string, studentId: string) => {
    const targetUser = users.find((u) => u.id === userId);
    if (!targetUser || !canModifyAccount(targetUser)) return;
    if (studentId && !isAdmin && anyPerwalianConfigured && !scopedStudentIds.has(studentId)) return;
    try {
      const payload = sanitizeUserForFirestore({
        ...targetUser,
        linked_student_id: studentId || '',
      });
      await setDoc(doc(db, COLLECTIONS.users, userId), payload);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `${COLLECTIONS.users}/${userId}`);
    }
  };

  const handleUpdateRole = async (userId: string, newRole: UserRole) => {
    if (!isAdmin) return;
    const targetUser = users.find((u) => u.id === userId);
    if (!targetUser) return;
    try {
      const isNextStaff = newRole === 'Guru Wali' || newRole === 'Admin';
      const batch = writeBatch(db);
      batch.set(
        doc(db, COLLECTIONS.users, userId),
        sanitizeUserForFirestore({
          ...targetUser,
          role: newRole,
          ...(isNextStaff ? { linked_student_id: '' } : {}),
        })
      );
      if (newRole !== 'Guru Wali' && newRole !== 'Admin') {
        const now = new Date().toISOString();
        students
          .filter((s) => s.guru_wali_id === userId)
          .forEach((st) => {
            batch.update(doc(db, COLLECTIONS.students, st.id), {
              guru_wali_id: '',
              guru_wali_nama: '',
              updated_at: now,
            });
          });
      }
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `${COLLECTIONS.users}/${userId}`);
    }
  };

  const handleDelete = async (userId: string) => {
    if (userId === currentUser.id) return;
    const targetUser = users.find((u) => u.id === userId);
    if (targetUser && !canModifyAccount(targetUser)) {
      setActionError('Hanya Admin yang dapat menghapus akun Guru Wali atau Admin lain.');
      return;
    }
    try {
      const batch = writeBatch(db);
      batch.delete(doc(db, COLLECTIONS.users, userId));
      const now = new Date().toISOString();
      students
        .filter((s) => s.guru_wali_id === userId)
        .forEach((st) => {
          batch.update(doc(db, COLLECTIONS.students, st.id), {
            guru_wali_id: '',
            guru_wali_nama: '',
            updated_at: now,
          });
        });
      await batch.commit();
      setCheckedIds((prev) => prev.filter((item) => item !== userId));
      setNotice(`Akun "${targetUser?.nama || userId}" berhasil dihapus.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `${COLLECTIONS.users}/${userId}`);
    }
  };

  const handleBulkDelete = async () => {
    setActionError('');
    setNotice('');
    try {
      const deletableUsers = users.filter(
        (u) => activeChecked.includes(u.id) && u.id !== currentUser.id && canModifyAccount(u)
      );
      if (deletableUsers.length === 0) {
        setActionError('Tidak ada akun terpilih yang dapat dihapus (akun aktif atau akun Admin/Guru Wali terlindungi).');
        return;
      }
      const deletableSet = new Set(deletableUsers.map((u) => u.id));
      const batch = writeBatch(db);
      deletableUsers.forEach((u) => {
        batch.delete(doc(db, COLLECTIONS.users, u.id));
      });
      const now = new Date().toISOString();
      students
        .filter((s) => (s.guru_wali_id ? deletableSet.has(s.guru_wali_id) : false))
        .forEach((st) => {
          batch.update(doc(db, COLLECTIONS.students, st.id), {
            guru_wali_id: '',
            guru_wali_nama: '',
            updated_at: now,
          });
        });
      await batch.commit();
      setNotice(`${deletableUsers.length} akun pengguna berhasil dihapus.`);
      setCheckedIds([]);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Gagal menghapus akun terpilih.');
    }
  };

  const handleDownloadTemplateXls = () => {
    downloadRecordsXlsTemplate(
      [
        {
          Nama: 'Bapak Budi Santoso',
          NIP_Login: 'ortu2025001',
          Peran: 'Orang Tua',
          PIN: '123',
          'Murid Tertaut': students[0]?.nama_lengkap || '',
        },
      ],
      [
        'Petunjuk Import Akun Pengguna WaliConnect Pro',
        'Kolom wajib: Nama | NIP_Login | Peran | PIN | Murid Tertaut',
        'Peran valid: Orang Tua, Siswa, Guru Wali, Admin',
        'Murid Tertaut boleh diisi Nama Murid atau NIS murid yang sudah terdaftar.',
      ],
      'Daftar_Akun',
      'Template_Akun_WaliConnect.xlsx'
    );
  };

  const handleDownloadTemplateWord = async () => {
    await exportRecordsToWord(
      'TEMPLATE IMPORT AKUN PENGGUNA',
      'Isi tabel berikut, simpan .docx, lalu unggah melalui tombol Import XLS / Word.',
      ACCOUNT_HEADERS,
      [
        [
          'Bapak Budi Santoso',
          'ortu2025001',
          'Orang Tua',
          '123',
          students[0]?.nama_lengkap || '',
        ],
      ],
      'Template_Akun_WaliConnect.docx',
      true
    );
  };

  const handleImportFile = async (file: File) => {
    setActionError('');
    setNotice('');
    try {
      const rows = await importRecordsFromFile(file);
      const baseTs = Date.now();
      const imported: WcUser[] = [];

      const seenNips = new Set(users.map((u) => u.nip.trim().toLowerCase()));
      rows.forEach((row, idx) => {
        const nm = pickAccountCell(row, 'Nama', 'Nama Akun', 'Nama Lengkap');
        const loginId = pickAccountCell(row, 'NIP_Login', 'NIP', 'NIS', 'Login');
        if (!nm || !loginId) return;
        const nipKey = loginId.trim().toLowerCase();
        if (seenNips.has(nipKey)) return;
        seenNips.add(nipKey);

        const rawRole = pickAccountCell(row, 'Peran', 'Role') || 'Orang Tua';
        const resolvedRole = normalizeUserRole(rawRole, isAdmin);
        const pin = pickAccountCell(row, 'PIN', 'Password', 'Sandi') || '123';
        const linkedRaw = pickAccountCell(row, 'Murid Tertaut', 'Murid', 'Nama Murid', 'NIS Murid');
        const matchedStudent =
          resolvedRole === 'Guru Wali' || resolvedRole === 'Admin'
            ? undefined
            : scopedStudents.find(
                (s) =>
                  s.nama_lengkap.toLowerCase() === linkedRaw.toLowerCase() ||
                  s.nis.toLowerCase() === linkedRaw.toLowerCase()
              );

        imported.push(
          sanitizeUserForFirestore({
            id: `usr-imp-${baseTs}-${idx}`,
            nama: nm,
            nip: loginId,
            role: resolvedRole,
            password: pin,
            ...(matchedStudent ? { linked_student_id: matchedStudent.id } : {}),
            jabatan: resolvedRole,
            created_at: new Date().toISOString(),
          })
        );
      });

      if (imported.length === 0) {
        throw new Error('Tidak ada baris akun baru yang valid (atau semua NIP_Login sudah terdaftar).');
      }

      for (let i = 0; i < imported.length; i += 400) {
        const chunk = imported.slice(i, i + 400);
        const batch = writeBatch(db);
        chunk.forEach((u) => batch.set(doc(db, COLLECTIONS.users, u.id), u));
        await batch.commit();
      }
      setNotice(`Berhasil mengimpor ${imported.length} akun pengguna.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Gagal mengimpor data akun.');
    }
  };

  const toAccountMatrix = (items: WcUser[]) =>
    items.map((u) => [
      u.nama,
      u.nip,
      u.role,
      '***',
      getStudentLabel(u.linked_student_id),
    ]);

  const siswaAccountByStudentId = useMemo(() => {
    const map = new Map<string, WcUser>();
    users.forEach((u) => {
      if (u.role === 'Siswa' && u.linked_student_id && !map.has(u.linked_student_id)) {
        map.set(u.linked_student_id, u);
      }
    });
    return map;
  }, [users]);

  const ortuAccountByStudentId = useMemo(() => {
    const map = new Map<string, WcUser>();
    users.forEach((u) => {
      if (u.role === 'Orang Tua' && u.linked_student_id && !map.has(u.linked_student_id)) {
        map.set(u.linked_student_id, u);
      }
    });
    return map;
  }, [users]);

  const studentsMissingAccount = useMemo(
    () =>
      scopedStudents.filter(
        (st) =>
          (!siswaAccountByStudentId.has(st.id) && !findStudentSiswaAccount(st, users)) ||
          !ortuAccountByStudentId.has(st.id)
      ),
    [scopedStudents, siswaAccountByStudentId, ortuAccountByStudentId, users]
  );

  const eligibleStudents = useMemo(
    () =>
      scopedStudents.filter(
        (st) => Boolean((st.nis || '').trim()) && Boolean((st.nisn || '').trim())
      ),
    [scopedStudents]
  );
  const missingNisOrNisnCount = scopedStudents.length - eligibleStudents.length;
  const notActivatedStudents = useMemo(
    () =>
      eligibleStudents.filter(
        (st) => !siswaAccountByStudentId.has(st.id) && !findStudentSiswaAccount(st, users)
      ),
    [eligibleStudents, siswaAccountByStudentId, users]
  );
  const outOfSyncSiswaStudents = useMemo(
    () =>
      eligibleStudents.filter((st) => {
        const existing = siswaAccountByStudentId.get(st.id) || findStudentSiswaAccount(st, users);
        if (!existing) return false;
        return (
          existing.nip.trim() !== (st.nis || '').trim() ||
          existing.password !== (st.nisn || '').trim() ||
          existing.linked_student_id !== st.id ||
          existing.nama.trim() !== (st.nama_lengkap || '').trim()
        );
      }),
    [eligibleStudents, siswaAccountByStudentId, users]
  );
  const activeSyncedStudentsCount =
    eligibleStudents.length - notActivatedStudents.length - outOfSyncSiswaStudents.length;
  const activeOrtuCount = useMemo(
    () => scopedStudents.filter((st) => ortuAccountByStudentId.has(st.id)).length,
    [scopedStudents, ortuAccountByStudentId]
  );

  const filteredAddStudents = useMemo(() => {
    const q = addStudentSearch.trim().toLowerCase();
    const list = !q
      ? scopedStudents
      : scopedStudents.filter(
          (s) =>
            s.nama_lengkap.toLowerCase().includes(q) ||
            s.kelas.toLowerCase().includes(q) ||
            s.nis.toLowerCase().includes(q)
        );
    const slice = list.slice(0, 60);
    if (linkedStudentId && !slice.some((s) => s.id === linkedStudentId)) {
      const selected = studentById.get(linkedStudentId);
      if (selected) return [selected, ...slice];
    }
    return slice;
  }, [scopedStudents, addStudentSearch, linkedStudentId, studentById]);

  const filteredEditStudents = useMemo(() => {
    if (!editingUser) return [];
    const q = editStudentSearch.trim().toLowerCase();
    const list = !q
      ? scopedStudents
      : scopedStudents.filter(
          (s) =>
            s.nama_lengkap.toLowerCase().includes(q) ||
            s.kelas.toLowerCase().includes(q) ||
            s.nis.toLowerCase().includes(q)
        );
    const slice = list.slice(0, 60);
    if (
      editingUser.linked_student_id &&
      !slice.some((s) => s.id === editingUser.linked_student_id)
    ) {
      const selected = studentById.get(editingUser.linked_student_id);
      if (selected) return [selected, ...slice];
    }
    return slice;
  }, [scopedStudents, editStudentSearch, editingUser, studentById]);

  const filteredLinkPickerStudents = useMemo(() => {
    const q = linkPickerSearch.trim().toLowerCase();
    const list = !q
      ? scopedStudents
      : scopedStudents.filter(
          (s) =>
            s.nama_lengkap.toLowerCase().includes(q) ||
            s.kelas.toLowerCase().includes(q) ||
            s.nis.toLowerCase().includes(q) ||
            (s.nisn || '').toLowerCase().includes(q)
        );
    return list.slice(0, 50);
  }, [scopedStudents, linkPickerSearch]);

  const handleBulkActivateStudents = async (syncExisting: boolean) => {
    if (!canManage) return;
    setStudentActivationError('');
    setStudentActivationNotice('');
    setActionError('');
    setNotice('');
    setActivatingStudents(true);
    try {
      const summary = await activateStudentAccountsBatch(scopedStudents, users, {
        syncExisting,
      });
      const parts: string[] = [];
      if (summary.createdCount > 0) {
        parts.push(`${summary.createdCount} akun siswa baru diaktifkan`);
      }
      if (summary.updatedCount > 0) {
        parts.push(`${summary.updatedCount} akun siswa disinkronkan ke NIS & NISN`);
      }
      if (summary.skippedMissing > 0) {
        parts.push(`${summary.skippedMissing} siswa dilewati karena NIS atau NISN belum diisi`);
      }
      if (summary.skippedConflict > 0) {
        parts.push(
          `${summary.skippedConflict} dilewati karena NIS bentrok (${summary.conflictNames.slice(0, 3).join(', ')})`
        );
      }

      if (summary.createdCount === 0 && summary.updatedCount === 0) {
        if (summary.skippedMissing > 0 || summary.skippedConflict > 0) {
          setStudentActivationError(
            `Belum ada akun yang diaktifkan. ${parts.join(' · ')}.`
          );
        } else {
          setStudentActivationNotice(
            'Semua akun siswa yang memiliki NIS dan NISN sudah aktif dan sinkron.'
          );
        }
      } else {
        const msg = `Berhasil: ${parts.join(' · ')}. Siswa kini dapat login dengan Username = NIS dan Kata Sandi = NISN.`;
        setStudentActivationNotice(msg);
        setNotice(msg);
      }
    } catch (err) {
      setStudentActivationError(
        err instanceof Error ? err.message : 'Gagal mengaktifkan akun siswa.'
      );
    } finally {
      setActivatingStudents(false);
    }
  };

  const handleSyncBundledDapodik = async () => {
    if (!canManage) return;
    setStudentActivationError('');
    setStudentActivationNotice('');
    setActionError('');
    setNotice('');
    setSyncingDapodik(true);
    setDapodikProgress(null);
    try {
      const parsed = await fetchBundledDapodikStudents();
      const plan = buildDapodikSyncPlan(parsed, students, users);
      if (plan.totalWrites === 0) {
        setStudentActivationNotice(
          `Seluruh ${plan.parsedCount} data murid SMA Negeri 1 Kudus beserta akun Siswa & Orang Tua sudah lengkap dan sinkron.`
        );
        return;
      }
      await executeDapodikSyncToFirestore(plan, (prog) => setDapodikProgress(prog));
      const summaryMsg = `Sinkronisasi Dapodik selesai (${plan.parsedCount} murid): ${plan.studentCreatedCount} murid baru, ${plan.studentUpdatedCount} murid diperbarui, ${plan.siswaCreatedCount + plan.siswaUpdatedCount} akun Siswa & ${plan.ortuCreatedCount + plan.ortuUpdatedCount} akun Orang Tua disesuaikan.`;
      setStudentActivationNotice(summaryMsg);
      setNotice(summaryMsg);
    } catch (err) {
      setStudentActivationError(
        err instanceof Error ? err.message : 'Gagal menyinkronkan dataset Dapodik.'
      );
    } finally {
      setSyncingDapodik(false);
      setDapodikProgress(null);
    }
  };

  return (
    <div className="space-y-6">
      {focusMode !== 'add_only' && (
        <PerwalianAssignmentPanel users={users} students={students} currentUser={currentUser} />
      )}

      {canManage && scopedStudents.length > 0 && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                <GraduationCap className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Aktivasi Akun Siswa (User: NIS · Sandi: NISN)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                  Aktifkan akun login untuk semua murid sekaligus memakai <strong>NIS</strong> sebagai ID Login dan <strong>NISN</strong> sebagai kata sandi, atau siswa juga dapat langsung login otomatis menggunakan NIS &amp; NISN masing-masing.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={activatingStudents || syncingDapodik || eligibleStudents.length === 0}
                onClick={() => handleBulkActivateStudents(false)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                {activatingStudents ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                )}
                <span>
                  {notActivatedStudents.length > 0
                    ? `Aktifkan ${notActivatedStudents.length} Akun Siswa`
                    : 'Aktifkan Akun Siswa (NIS/NISN)'}
                </span>
              </button>

              {outOfSyncSiswaStudents.length > 0 && (
                <button
                  type="button"
                  disabled={activatingStudents || syncingDapodik}
                  onClick={() => handleBulkActivateStudents(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/50 hover:bg-amber-100 dark:hover:bg-amber-900/60 text-amber-800 dark:text-amber-200 border border-amber-200 dark:border-amber-800 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Sinkronkan {outOfSyncSiswaStudents.length} Akun ke NIS &amp; NISN</span>
                </button>
              )}

              {isAdmin && (
                <button
                  type="button"
                  disabled={syncingDapodik || activatingStudents}
                  onClick={handleSyncBundledDapodik}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                >
                  {syncingDapodik ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Database className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {syncingDapodik && dapodikProgress
                      ? `Menyinkronkan (${dapodikProgress.completedWrites}/${dapodikProgress.totalWrites})...`
                      : 'Sinkronkan Dapodik + Akun Ortu/Siswa'}
                  </span>
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Siap Aktivasi (NIS &amp; NISN)</p>
              <p className="text-base font-extrabold text-slate-900 dark:text-white font-mono-tabular">
                {eligibleStudents.length} <span className="text-[11px] font-medium text-slate-500">/ {scopedStudents.length}</span>
              </p>
            </div>
            <div className="px-3.5 py-2.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-800/60">
              <p className="text-[11px] text-emerald-700 dark:text-emerald-300">Akun Siswa / Ortu Aktif</p>
              <p className="text-base font-extrabold text-emerald-700 dark:text-emerald-300 font-mono-tabular">
                {activeSyncedStudentsCount} <span className="text-[11px] font-medium">/ {activeOrtuCount} Ortu</span>
              </p>
            </div>
            <div className="px-3.5 py-2.5 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200/80 dark:border-blue-800/60">
              <p className="text-[11px] text-blue-700 dark:text-blue-300">Belum Diaktifkan</p>
              <p className="text-base font-extrabold text-blue-700 dark:text-blue-300 font-mono-tabular">
                {notActivatedStudents.length}
              </p>
            </div>
            <div className="px-3.5 py-2.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/60">
              <p className="text-[11px] text-amber-700 dark:text-amber-300">Perlu Sinkron / Data Kurang</p>
              <p className="text-base font-extrabold text-amber-700 dark:text-amber-300 font-mono-tabular">
                {outOfSyncSiswaStudents.length} <span className="text-[11px] font-medium">/ {missingNisOrNisnCount} blm NISN</span>
              </p>
            </div>
          </div>

          {studentActivationNotice && (
            <div className="px-3.5 py-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-xs font-medium text-emerald-800 dark:text-emerald-200">
              {studentActivationNotice}
            </div>
          )}
          {studentActivationError && (
            <div className="px-3.5 py-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs font-medium text-rose-700 dark:text-rose-300">
              {studentActivationError}
            </div>
          )}
        </div>
      )}

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <UserPlus className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                {isAdmin ? 'Tambah Akun Pengguna Baru' : 'Buat Akun Orang Tua / Siswa Baru'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Isi data akun di bawah untuk membuat akun login baru dan menautkannya ke murid jika diperlukan.
              </p>
            </div>
          </div>
          <span className="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
            Total Akun: {visibleUsers.length}
          </span>
        </div>

        <form onSubmit={handleAddAccount} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <div>
            <label className="block text-[11px] font-semibold mb-1 text-slate-700 dark:text-slate-300">
              Nama Lengkap *
            </label>
            <input
              required
              type="text"
              value={nama}
              onChange={(e) => setNama(e.target.value)}
              placeholder="Contoh: Budi Santoso"
              className="w-full px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold mb-1 text-slate-700 dark:text-slate-300">
              ID Login (NIP / NIS / No. HP) *
            </label>
            <input
              required
              type="text"
              value={nip}
              onChange={(e) => setNip(e.target.value)}
              placeholder="Contoh: 19780412... atau 20241101"
              className="w-full px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold mb-1 text-slate-700 dark:text-slate-300">
              Peran Akun *
            </label>
            <select
              value={role}
              onChange={(e) => {
                const nextRole = e.target.value as UserRole;
                setRole(nextRole);
                if (nextRole === 'Guru Wali' || nextRole === 'Admin') {
                  setLinkedStudentId('');
                } else if (!linkedStudentId && scopedStudents[0]?.id) {
                  setLinkedStudentId(scopedStudents[0].id);
                }
              }}
              className="w-full px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
            >
              <option value="Orang Tua">Orang Tua</option>
              <option value="Siswa">Siswa</option>
              {isAdmin && <option value="Guru Wali">Guru Wali</option>}
              {isAdmin && <option value="Admin">Admin</option>}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold mb-1 text-slate-700 dark:text-slate-300">
              {role === 'Guru Wali' || role === 'Admin'
                ? 'Tautan Murid (Khusus Orang Tua / Siswa)'
                : 'Tautkan Murid'}
            </label>
            <div className="space-y-1.5">
              {scopedStudents.length > 40 && role !== 'Guru Wali' && role !== 'Admin' && (
                <input
                  type="text"
                  value={addStudentSearch}
                  onChange={(e) => setAddStudentSearch(e.target.value)}
                  placeholder="Filter nama / kelas / NIS murid..."
                  className="w-full px-3 py-1.5 rounded-lg text-[11px] bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                />
              )}
              <select
                disabled={role === 'Guru Wali' || role === 'Admin'}
                value={role === 'Guru Wali' || role === 'Admin' ? '' : linkedStudentId}
                onChange={(e) => setLinkedStudentId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 disabled:opacity-60"
              >
                <option value="">
                  {role === 'Guru Wali' || role === 'Admin'
                    ? '-- Ditetapkan via Panel Perwalian --'
                    : '-- Tidak Tertaut --'}
                </option>
                {filteredAddStudents.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.nama_lengkap} ({s.kelas} · NIS {s.nis})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold mb-1 text-slate-700 dark:text-slate-300">
              Jabatan / Keterangan
            </label>
            <input
              type="text"
              value={jabatan}
              onChange={(e) => setJabatan(e.target.value)}
              placeholder={defaultJabatanFor(role, linkedStudentId)}
              className="w-full px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold mb-1 text-slate-700 dark:text-slate-300">
              PIN / Kata Sandi *
            </label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <input
                  required
                  type={showPin ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="PIN"
                  className="w-full pl-3 pr-8 py-2 rounded-xl text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                />
                <button
                  type="button"
                  onClick={() => setShowPin((v) => !v)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  title={showPin ? 'Sembunyikan PIN' : 'Tampilkan PIN'}
                >
                  {showPin ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </button>
              </div>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-60 whitespace-nowrap"
              >
                {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <UserPlus className="w-3.5 h-3.5" />}
                <span>Simpan Akun</span>
              </button>
            </div>
          </div>

          <div className="sm:col-span-2 lg:col-span-3">
            <ProfilePhotoPicker
              value={fotoUrl}
              onChange={setFotoUrl}
              userId="new-account"
              nama={nama}
              jabatan={jabatan}
              role={role}
              compact={true}
            />
          </div>
        </form>

        {studentsMissingAccount.length > 0 && (
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
            <p className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-700 dark:text-slate-200">
              <Sparkles className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>Isi Cepat Formulir dari Daftar Murid Belum Memiliki Akun:</span>
            </p>
            <div className="flex flex-wrap gap-2">
              {studentsMissingAccount.slice(0, 6).map((st) => {
                const hasSiswa = users.some(
                  (u) => u.role === 'Siswa' && u.linked_student_id === st.id
                );
                const hasOrtu = users.some(
                  (u) => u.role === 'Orang Tua' && u.linked_student_id === st.id
                );
                return (
                  <div
                    key={st.id}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-[11px]"
                  >
                    <span className="font-semibold text-slate-800 dark:text-slate-200">
                      {st.nama_lengkap}
                    </span>
                    {!hasSiswa && (
                      <button
                        type="button"
                        onClick={() => handlePrefillFromStudent(st.id, 'Siswa')}
                        className="px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-semibold hover:bg-blue-100 cursor-pointer"
                      >
                        + Akun Siswa
                      </button>
                    )}
                    {!hasOrtu && (
                      <button
                        type="button"
                        onClick={() => handlePrefillFromStudent(st.id, 'Orang Tua')}
                        className="px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 font-semibold hover:bg-emerald-100 cursor-pointer"
                      >
                        + Akun Ortu
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Link2 className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Daftar Akun &amp; Tautan Murid
              </h3>
            </div>
            <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
              {(['Semua', 'Guru Wali', 'Orang Tua', 'Siswa', 'Admin'] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => {
                    setRoleFilter(r);
                    setAccountPage(1);
                  }}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                    roleFilter === r
                      ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-xs'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div className="relative sm:col-span-2">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={accountSearch}
                onChange={(e) => {
                  setAccountSearch(e.target.value);
                  setAccountPage(1);
                }}
                placeholder="Cari nama akun, NIP/NIS/ortu-ID, atau nama murid tertaut..."
                className="w-full pl-8 pr-8 py-2 rounded-xl text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
              />
              {accountSearch && (
                <button
                  type="button"
                  onClick={() => {
                    setAccountSearch('');
                    setAccountPage(1);
                  }}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <select
              value={accountClassFilter}
              onChange={(e) => {
                setAccountClassFilter(e.target.value);
                setAccountPage(1);
              }}
              className="px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
            >
              {classOptions.map((c) => (
                <option key={c} value={c}>
                  {c === 'Semua' ? 'Semua Kelas Murid' : `Kelas ${c}`}
                </option>
              ))}
            </select>
          </div>

          <DataActionsBar
            totalCount={filteredUsers.length}
            selectedCount={activeChecked.length}
            allSelected={allSelected}
            onToggleSelectAll={toggleSelectAll}
            canManage={canManage}
            onEditSelected={() => {
              const found = users.find((u) => u.id === activeChecked[0]);
              if (found) {
                if (!canModifyAccount(found)) {
                  setActionError('Hanya Admin yang dapat mengubah akun Guru Wali atau Admin.');
                  return;
                }
                setEditError('');
                setEditingUser({ ...found });
              }
            }}
            onBulkDelete={handleBulkDelete}
            bulkDeleteLabel="akun pengguna"
            onDownloadTemplateXls={handleDownloadTemplateXls}
            onDownloadTemplateWord={handleDownloadTemplateWord}
            onImportFile={handleImportFile}
            onExportXls={() =>
              exportRecordsToXls(
                targetUsers.map((u) => ({
                  Nama: u.nama,
                  NIP_Login: u.nip,
                  Peran: u.role,
                  'Murid Tertaut': getStudentLabel(u.linked_student_id),
                })),
                'Daftar_Akun',
                'Daftar_Akun_WaliConnect.xlsx'
              )
            }
            onExportPdf={() =>
              exportRecordsToPdf(
                'DAFTAR AKUN PENGGUNA & TAUTAN MURID',
                `Jumlah Akun: ${targetUsers.length}`,
                ACCOUNT_HEADERS,
                toAccountMatrix(targetUsers),
                'Daftar_Akun_WaliConnect.pdf',
                true
              )
            }
            onExportWord={() =>
              exportRecordsToWord(
                'DAFTAR AKUN PENGGUNA & TAUTAN MURID',
                `Jumlah Akun: ${targetUsers.length}`,
                ACCOUNT_HEADERS,
                toAccountMatrix(targetUsers),
                'Daftar_Akun_WaliConnect.docx',
                true
              )
            }
            onPrint={() =>
              triggerTablePrint({
                title: 'DAFTAR AKUN PENGGUNA & TAUTAN MURID',
                subtitle: `Jumlah Akun: ${targetUsers.length}`,
                headers: ACCOUNT_HEADERS,
                rows: toAccountMatrix(targetUsers),
                landscape: true,
              })
            }
            notice={notice}
            error={actionError}
          />
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800">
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
                <th className="py-3 px-4 font-bold">Nama Akun</th>
                <th className="py-3 px-4 font-bold">NIP / NIS / Login</th>
                <th className="py-3 px-4 font-bold">Peran</th>
                <th className="py-3 px-4 font-bold">Murid Tertaut</th>
                <th className="py-3 px-4 font-bold text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {paginatedUsers.map((u) => {
                const isChecked = activeCheckedSet.has(u.id);
                const linkedSt = u.linked_student_id ? studentById.get(u.linked_student_id) : undefined;
                return (
                  <tr
                    key={u.id}
                    className={`hover:bg-slate-50 dark:hover:bg-slate-800/40 ${
                      isChecked ? 'bg-blue-50/70 dark:bg-blue-950/30' : ''
                    }`}
                  >
                    <td className="py-3 px-3">
                      <button
                        type="button"
                        onClick={() => toggleSelect(u.id)}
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
                      <div className="flex items-center gap-2.5">
                        <UserAvatar
                          user={u}
                          students={students}
                          sizeClass="w-8 h-8"
                          textClass="text-[10px]"
                        />
                        <span className="truncate">{u.nama}</span>
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono-tabular text-slate-600 dark:text-slate-300">
                      {u.nip}
                    </td>
                    <td className="py-3 px-4">
                      {isAdmin ? (
                        <select
                          value={u.role}
                          onChange={(e) => handleUpdateRole(u.id, e.target.value as UserRole)}
                          className="px-2.5 py-1 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold"
                        >
                          <option value="Guru Wali">Guru Wali</option>
                          <option value="Orang Tua">Orang Tua</option>
                          <option value="Siswa">Siswa</option>
                          <option value="Admin">Admin</option>
                        </select>
                      ) : (
                        <span className="font-semibold text-slate-700 dark:text-slate-200">
                          {u.role}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      {u.role === 'Guru Wali' || u.role === 'Admin' ? (
                        <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[11px] font-medium">
                          Perwalian: {mentoredCountByGuruId.get(u.id) || 0} murid
                        </span>
                      ) : (
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs text-slate-700 dark:text-slate-200 truncate max-w-[220px]">
                            {linkedSt
                              ? `${linkedSt.nama_lengkap} (${linkedSt.kelas})`
                              : '-- Tidak Tertaut --'}
                          </span>
                          {canModifyAccount(u) && (
                            <button
                              type="button"
                              onClick={() => {
                                setLinkPickerSearch('');
                                setLinkPickerUser(u);
                              }}
                              className="px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-950/50 text-blue-600 dark:text-blue-400 border border-slate-200 dark:border-slate-700 text-[10.5px] font-semibold cursor-pointer"
                            >
                              {linkedSt ? 'Ubah' : 'Tautkan'}
                            </button>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        {canModifyAccount(u) && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditError('');
                              setEditStudentSearch('');
                              setEditingUser({ ...u });
                            }}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-blue-600 cursor-pointer"
                            title="Edit Akun"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                        )}
                        {u.id !== currentUser.id && canModifyAccount(u) && (
                          <button
                            type="button"
                            onClick={() => handleDelete(u.id)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 cursor-pointer"
                            title="Hapus Akun"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {paginatedUsers.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500">
                    Tidak ada akun yang sesuai filter pencarian.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {totalAccountPages > 1 && (
          <div className="px-6 py-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300">
            <span>
              Menampilkan {(safeAccountPage - 1) * ACCOUNTS_PER_PAGE + 1}–
              {Math.min(safeAccountPage * ACCOUNTS_PER_PAGE, filteredUsers.length)} dari{' '}
              <strong>{filteredUsers.length}</strong> akun
            </span>
            <div className="inline-flex items-center gap-1.5">
              <button
                type="button"
                disabled={safeAccountPage <= 1}
                onClick={() => setAccountPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Sebelumnya</span>
              </button>
              <span className="px-2 font-mono-tabular font-semibold">
                Hal {safeAccountPage} / {totalAccountPages}
              </span>
              <button
                type="button"
                disabled={safeAccountPage >= totalAccountPages}
                onClick={() => setAccountPage((p) => Math.min(totalAccountPages, p + 1))}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
              >
                <span>Berikutnya</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Modal Edit Akun */}
      {editingUser && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <div
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-lg shadow-xl my-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Edit Akun Pengguna
              </h3>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEditUser} className="p-6 space-y-3.5 max-h-[82vh] overflow-y-auto">
              {editError && (
                <div className="px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 font-medium">
                  {editError}
                </div>
              )}

              <ProfilePhotoPicker
                value={editingUser.foto_url || ''}
                onChange={(nextUrl) => setEditingUser({ ...editingUser, foto_url: nextUrl })}
                userId={editingUser.id}
                nama={editingUser.nama}
                jabatan={editingUser.jabatan}
                role={editingUser.role}
                compact={true}
              />

              <div>
                <label className="block text-xs font-semibold mb-1">Nama Lengkap *</label>
                <input
                  required
                  type="text"
                  value={editingUser.nama}
                  onChange={(e) => setEditingUser({ ...editingUser, nama: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">NIP / NIS / Login *</label>
                  <input
                    required
                    type="text"
                    value={editingUser.nip}
                    onChange={(e) => setEditingUser({ ...editingUser, nip: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">PIN / Sandi</label>
                  <input
                    required
                    type="text"
                    value={editingUser.password}
                    onChange={(e) =>
                      setEditingUser({ ...editingUser, password: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">Peran Akun</label>
                <select
                  disabled={!isAdmin}
                  value={editingUser.role}
                  onChange={(e) =>
                    setEditingUser({ ...editingUser, role: e.target.value as UserRole })
                  }
                  className="w-full px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 disabled:opacity-60"
                >
                  <option value="Orang Tua">Orang Tua</option>
                  <option value="Siswa">Siswa</option>
                  <option value="Guru Wali">Guru Wali</option>
                  <option value="Admin">Admin</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">Jabatan / Keterangan</label>
                <input
                  type="text"
                  value={editingUser.jabatan || ''}
                  onChange={(e) => setEditingUser({ ...editingUser, jabatan: e.target.value })}
                  placeholder="Contoh: Guru Wali Kelas XI MIPA 1"
                  className="w-full px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                />
              </div>

              {(editingUser.role === 'Guru Wali' || editingUser.role === 'Admin') && (
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                      Gambar Tanda Tangan (Cetak Laporan)
                    </span>
                    <div className="flex items-center gap-1.5">
                      <label className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] font-semibold cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800">
                        <Upload className="w-3 h-3" />
                        <span>Upload TTD</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={async (e) => {
                            const f = e.target.files?.[0];
                            if (!f) return;
                            try {
                              const compressed = await compressSignatureFile(f);
                              setEditingUser((prev) =>
                                prev ? { ...prev, ttd_url: compressed } : prev
                              );
                            } catch (err) {
                              setEditError(
                                err instanceof Error
                                  ? err.message
                                  : 'Gagal memproses gambar tanda tangan.'
                              );
                            }
                            e.target.value = '';
                          }}
                        />
                      </label>
                      {editingUser.ttd_url && (
                        <button
                          type="button"
                          onClick={() => setEditingUser({ ...editingUser, ttd_url: '' })}
                          className="px-2 py-1 rounded-lg bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-300 border border-rose-200 dark:border-rose-800 text-[11px] font-semibold cursor-pointer"
                        >
                          Hapus
                        </button>
                      )}
                    </div>
                  </div>
                  {editingUser.ttd_url ? (
                    <div className="h-14 rounded-lg bg-white border border-slate-200 flex items-center justify-center p-1.5">
                      <img
                        src={editingUser.ttd_url}
                        alt={`TTD ${editingUser.nama}`}
                        className="max-h-full max-w-full object-contain"
                      />
                    </div>
                  ) : (
                    <p className="text-[10.5px] text-slate-500 dark:text-slate-400">
                      Unggah gambar tanda tangan PNG transparan atau foto tanda tangan di kertas putih.
                    </p>
                  )}
                </div>
              )}

              {editingUser.role !== 'Guru Wali' && editingUser.role !== 'Admin' && (
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold">Murid Tertaut</label>
                  {scopedStudents.length > 40 && (
                    <input
                      type="text"
                      value={editStudentSearch}
                      onChange={(e) => setEditStudentSearch(e.target.value)}
                      placeholder="Filter nama / kelas / NIS murid..."
                      className="w-full px-3 py-1.5 rounded-lg text-[11px] bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                    />
                  )}
                  <select
                    value={editingUser.linked_student_id || ''}
                    onChange={(e) =>
                      setEditingUser({ ...editingUser, linked_student_id: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                  >
                    <option value="">-- Tidak Tertaut --</option>
                    {filteredEditStudents.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.nama_lengkap} ({s.kelas} · NIS {s.nis})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                >
                  {savingEdit && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Simpan Perubahan</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Tautkan Murid (Searchable) */}
      {linkPickerUser && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setLinkPickerUser(null)}
        >
          <div
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-md shadow-xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Tautkan Murid untuk {linkPickerUser.nama}
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {linkPickerUser.role} · {linkPickerUser.nip}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLinkPickerUser(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-3">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  autoFocus
                  value={linkPickerSearch}
                  onChange={(e) => setLinkPickerSearch(e.target.value)}
                  placeholder="Ketik nama, kelas, NIS, atau NISN..."
                  className="w-full pl-8 pr-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                />
              </div>

              <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl">
                <button
                  type="button"
                  onClick={async () => {
                    await handleUpdateLink(linkPickerUser.id, '');
                    setLinkPickerUser(null);
                  }}
                  className="w-full px-3 py-2 text-left text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                >
                  -- Lepas Tautan Murid --
                </button>
                {filteredLinkPickerStudents.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={async () => {
                      await handleUpdateLink(linkPickerUser.id, s.id);
                      setLinkPickerUser(null);
                    }}
                    className={`w-full px-3 py-2 text-left text-xs hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer ${
                      linkPickerUser.linked_student_id === s.id
                        ? 'bg-blue-50 dark:bg-blue-950/40 font-bold text-blue-700 dark:text-blue-300'
                        : ''
                    }`}
                  >
                    <div>{s.nama_lengkap}</div>
                    <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
                      {s.kelas} · NIS {s.nis} · NISN {s.nisn || '-'}
                    </div>
                  </button>
                ))}
                {filteredLinkPickerStudents.length === 0 && (
                  <div className="py-6 text-center text-xs text-slate-500">
                    Murid tidak ditemukan.
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
