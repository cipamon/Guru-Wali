import type { UserRole, WcStudent, WcUser } from '../types/waliconnect';

export interface TeacherPresetAvatar {
  id: 'guru-putri-hijab' | 'guru-putra' | 'guru-putri-hair';
  label: string;
  shortLabel: string;
  url: string;
}

export const TEACHER_PRESET_AVATARS: TeacherPresetAvatar[] = [
  {
    id: 'guru-putri-hijab',
    label: 'Ibu Guru (Berhijab)',
    shortLabel: 'Guru Putri Hijab',
    url: '/assets/aistudio/Guru_Putri_05c5b30c.png',
  },
  {
    id: 'guru-putri-hair',
    label: 'Ibu Guru',
    shortLabel: 'Guru Putri',
    url: '/assets/aistudio/Guru_Putri_Hair_b519a08c.png',
  },
  {
    id: 'guru-putra',
    label: 'Bapak Guru',
    shortLabel: 'Guru Putra',
    url: '/assets/aistudio/Guru_Putra_75beabf3.png',
  },
];

const MALE_KEYWORDS = [
  'bapak',
  'pak',
  'drs',
  'muhammad',
  'mohammad',
  'mohamad',
  'ahmad',
  'aditya',
  'lukman',
  'hafidh',
  'hery',
  'heru',
  'rifa',
  'irwan',
  'agus',
  'budi',
  'andi',
  'eko',
  'fajar',
  'hendro',
  'hendra',
  'joko',
  'kurniawan',
  'prasetya',
  'putra',
  'rahmat',
  'rizky',
  'rizki',
  'rudy',
  'rudi',
  'santoso',
  'slamet',
  'supriyadi',
  'taufik',
  'wahyu',
  'yudi',
  'zainal',
  'abdul',
  'arif',
  'bayu',
  'bagus',
  'dimas',
  'farhan',
  'galih',
  'ilham',
  'imam',
  'reza',
  'yoga',
];

const FEMALE_HIJAB_KEYWORDS = [
  'hj',
  'siti',
  'nur',
  'nurul',
  'fatimah',
  'aisyah',
  'fitri',
  'rahma',
  'rahmawati',
  'syifa',
  'khairun',
  'ummu',
  'aminah',
  'khadijah',
  'zainab',
  'halimah',
  'muslimah',
  'hidayah',
  'wardah',
  'zahra',
];

const FEMALE_KEYWORDS = [
  'ibu',
  'bu',
  'dra',
  'ratna',
  'sari',
  'dewi',
  'sri',
  'ayu',
  'putri',
  'wati',
  'lestari',
  'kartika',
  'indira',
  'rina',
  'ani',
  'utami',
  'wulandari',
  'wahyuni',
  'permata',
  'dian',
  'maya',
  'melati',
  'novi',
  'indah',
  'intan',
  'citra',
  'tiara',
  'mega',
  'rina',
  'puspita',
  'anggraini',
  'kusuma',
  'febriani',
  'handayani',
  ...FEMALE_HIJAB_KEYWORDS,
];

function simpleHash(input: string): number {
  let hash = 0;
  for (let i = 0; i < input.length; i++) {
    hash = (hash * 31 + input.charCodeAt(i)) | 0;
  }
  return Math.abs(hash);
}

export function isTeacherRole(role?: UserRole): boolean {
  return role === 'Guru Wali' || role === 'Admin';
}

export function resolveDefaultTeacherAvatar(
  user?: Pick<WcUser, 'id' | 'nama' | 'jabatan' | 'role'> | null
): string {
  const rawName = `${user?.nama || ''} ${user?.jabatan || ''}`.toLowerCase();
  const tokens = rawName
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

  const hasHijabFemale = tokens.some((t) => FEMALE_HIJAB_KEYWORDS.includes(t));
  if (hasHijabFemale) {
    return TEACHER_PRESET_AVATARS[0].url;
  }

  const hasFemale = tokens.some((t) => FEMALE_KEYWORDS.includes(t));
  const hasMale = tokens.some((t) => MALE_KEYWORDS.includes(t));

  if (hasFemale && !hasMale) {
    // Alternate consistently between hijab & non-hijab female teacher portraits
    const idx = simpleHash(user?.id || rawName) % 2;
    return TEACHER_PRESET_AVATARS[idx].url;
  }

  if (hasMale && !hasFemale) {
    return TEACHER_PRESET_AVATARS[2].url;
  }

  const fallbackIdx = simpleHash(user?.id || user?.nama || 'guru') % TEACHER_PRESET_AVATARS.length;
  return TEACHER_PRESET_AVATARS[fallbackIdx].url;
}

export function resolveUserAvatarUrl(
  user:
    | Pick<WcUser, 'id' | 'nama' | 'jabatan' | 'role' | 'foto_url' | 'linked_student_id' | 'nip'>
    | null
    | undefined,
  students?: WcStudent[]
): string {
  if (!user) return '';
  const custom = (user.foto_url || '').trim();
  if (custom) return custom;

  if (isTeacherRole(user.role)) {
    return resolveDefaultTeacherAvatar(user);
  }

  if (user.role === 'Siswa' && Array.isArray(students) && students.length > 0) {
    const linked = students.find((s) =>
      user.linked_student_id
        ? s.id === user.linked_student_id
        : s.nis.trim().toLowerCase() === (user.nip || '').trim().toLowerCase()
    );
    if (linked?.foto_url?.trim()) {
      return linked.foto_url.trim();
    }
  }

  return '';
}

export function getUserInitials(nama?: string): string {
  return (nama || 'U')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}
