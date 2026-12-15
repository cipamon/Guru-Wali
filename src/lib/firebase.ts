import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import {
  initializeFirestore,
  doc,
  getDoc,
  getDocFromServer,
  collection,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type {
  BkDetail,
  CoverConfig,
  CoverElementKey,
  CoverElementTransform,
  CoverFontChoice,
  FontFamilyChoice,
  PerwalianIndukData,
  SignatureImageTransform,
  UserRole,
  WcAnnouncement,
  WcAppConfig,
  WcLog,
  WcMessage,
  WcPrintConfig,
  WcStudent,
  WcUser,
} from '../types/waliconnect';
import { sanitizeTableStyles } from './tableStyles';

const app = initializeApp(firebaseConfig);
export const db = initializeFirestore(
  app,
  { experimentalForceLongPolling: true },
  firebaseConfig.firestoreDatabaseId
);
export const auth = getAuth(app);

export const APP_ID = 'waliconnect-pro';
export const BASE_DATA_PATH = `artifacts/${APP_ID}/public/data`;

export const COLLECTIONS = {
  users: `${BASE_DATA_PATH}/wc_users`,
  students: `${BASE_DATA_PATH}/wc_students`,
  logs: `${BASE_DATA_PATH}/wc_logs`,
  messages: `${BASE_DATA_PATH}/wc_messages`,
  announcements: `${BASE_DATA_PATH}/wc_announcements`,
  settings: `${BASE_DATA_PATH}/wc_settings`,
} as const;

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid ?? null,
      email: auth.currentUser?.email ?? null,
      emailVerified: auth.currentUser?.emailVerified ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
      tenantId: auth.currentUser?.tenantId ?? null,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      try {
        await getDocFromServer(doc(db, 'test', 'connection'));
        return true;
      } catch (retryError) {
        if (retryError instanceof Error && retryError.message.includes('the client is offline')) {
          console.warn('Koneksi Firestore sedang offline. Mencoba menyambung kembali...');
        }
        return false;
      }
    }
    return false;
  }
}

export function colRef(path: string) {
  return collection(db, path);
}

export function docRef(path: string, id: string) {
  return doc(db, path, id);
}

export const DEFAULT_LOGO_URL = '/src/assets/images/logo_tut_wuri_sekolah_1795497577574.jpg';

export const DEFAULT_COVER_CONFIG: CoverConfig = {
  style: 'modern_ornament',
  font_family: 'rounded',
  show_logos: true,
  logo_layout: 'dual_center',
  logo_size: 88,
  logo_gap: 20,
  title_top: 'BUKU JURNAL',
  title_top_size: 36,
  title_main: 'GURU WALI',
  title_main_size: 48,
  title_color: '#0f172a',
  show_divider: true,
  divider_width: 220,
  divider_height: 5,
  accent_color: '#7c22a8',
  secondary_color: '#facc15',
  subtitle_line1: 'REFLEKSI DAN PENDAMPINGAN',
  subtitle_size: 16,
  year_mode: 'auto',
  year_text: 'Tahun Ajaran 2025–2026',
  year_size: 17,
  badge_mode: 'auto_user',
  badge_text: 'Dra. Ratna Sari Dewi, M.Pd.',
  badge_subtext: '',
  badge_bg_color: '#dfc7f7',
  badge_text_color: '#0f172a',
  badge_size: 17,
  badge_width: 76,
  show_student_meta: false,
  show_decorations: true,
  footer_mode: 'from_kop',
  footer_lines: [
    'PEMERINTAH PROVINSI DAERAH KHUSUS JAKARTA',
    'DINAS PENDIDIKAN',
    'SMA NEGERI 1 JAYAKARTA',
    'Jl. Pendidikan Raya No. 45, Menteng, Jakarta Pusat Kode Pos 10310 Telepon (021) 3190-4455',
    'Laman www.sman1jayakarta.sch.id Surat Elektronik info@sman1jayakarta.sch.id',
  ],
  footer_size: 11,
  footer_width: 86,
  top_padding_mm: 18,
  elements: {},
};

export function getCoverElementBounds(_key: CoverElementKey): {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
} {
  return { minX: -1100, maxX: 1100, minY: -1200, maxY: 1200 };
}

const VALID_COVER_ELEMENT_KEYS: CoverElementKey[] = [
  'logos',
  'title',
  'divider',
  'subtitle',
  'badge',
  'student_meta',
  'footer',
  'ornament_left',
  'ornament_right',
];

export function normalizeCoverElementsMap(
  rawElements: unknown
): Partial<Record<CoverElementKey, CoverElementTransform>> {
  const result: Partial<Record<CoverElementKey, CoverElementTransform>> = {};
  if (!rawElements || typeof rawElements !== 'object') return result;
  const rawMap = rawElements as Record<string, Partial<CoverElementTransform> | undefined>;

  const numOr = (v: unknown, fb: number) => (typeof v === 'number' && Number.isFinite(v) ? v : fb);

  for (const k of VALID_COVER_ELEMENT_KEYS) {
    const tr = rawMap[k];
    if (!tr || typeof tr !== 'object') continue;
    const rawX = Math.round(numOr(tr.x, 0));
    const rawY = Math.round(numOr(tr.y, 0));
    const rawScale = Number(numOr(tr.scale, 1).toFixed(2));
    const rawRotate = Math.round(numOr(tr.rotate, 0));

    const bounds = getCoverElementBounds(k);
    const x = Math.min(bounds.maxX, Math.max(bounds.minX, rawX));
    const y = Math.min(bounds.maxY, Math.max(bounds.minY, rawY));
    const scale = Math.min(4.0, Math.max(0.15, rawScale));
    const rotate = Math.min(180, Math.max(-180, rawRotate));

    result[k] = { x, y, scale, rotate };
  }

  return result;
}

export function resolveCoverConfig(config?: Partial<WcPrintConfig> | null): CoverConfig {
  const raw = (config?.cover_config || {}) as Partial<CoverConfig>;
  return {
    ...DEFAULT_COVER_CONFIG,
    ...raw,
    divider_height: raw.divider_height ?? DEFAULT_COVER_CONFIG.divider_height,
    badge_width: raw.badge_width ?? DEFAULT_COVER_CONFIG.badge_width,
    footer_width: raw.footer_width ?? DEFAULT_COVER_CONFIG.footer_width,
    elements: normalizeCoverElementsMap(raw.elements),
    footer_lines:
      Array.isArray(raw.footer_lines) && raw.footer_lines.length > 0
        ? raw.footer_lines
        : DEFAULT_COVER_CONFIG.footer_lines,
  };
}

export function resolveCoverDetails(
  config: WcPrintConfig,
  currentUser?: WcUser | null
): {
  cover: CoverConfig;
  yearText: string;
  badgeText: string;
  footerLines: string[];
} {
  const cover = resolveCoverConfig(config);
  const formattedTa = (config.tahun_ajaran || '').trim().replace(/\s*\/\s*/g, '–');
  const yearText =
    cover.year_mode === 'manual'
      ? cover.year_text || ''
      : formattedTa
        ? `Tahun Ajaran ${formattedTa}`
        : '';

  let badgeText = '';
  if (cover.badge_mode === 'manual') {
    badgeText = cover.badge_text || '';
  } else if (cover.badge_mode === 'auto_user') {
    badgeText = currentUser?.nama?.trim() || config.nama_guru_wali?.trim() || cover.badge_text || '-';
  }

  let footerLines: string[] = [];
  if (cover.footer_mode === 'manual') {
    footerLines = (cover.footer_lines || []).map((l) => l.trim()).filter(Boolean);
  } else {
    const kopTexts = (config.kop_lines || [])
      .slice(0, 5)
      .map((l) => (l.text || '').trim())
      .filter(Boolean);
    footerLines = kopTexts.length > 0 ? kopTexts : [config.nama_sekolah].filter(Boolean);
  }

  return { cover, yearText, badgeText, footerLines };
}

export const DEFAULT_PRINT_CONFIG: WcPrintConfig = {
  tahun_ajaran: '2025 / 2026',
  tempat_tanggal: 'Jakarta, 24 November 2025',
  kota_cetak: 'Jakarta',
  tanggal_cetak_mode: 'auto',
  ttd_kanan_mode: 'auto_user',
  ttd_kepsek_url: '',
  ttd_guru_url: '',
  stempel_kepsek_url: '',
  ttd_show_images: true,
  ttd_show_kepsek: true,
  ttd_show_guru: true,
  ttd_show_stempel: true,
  logo_kiri: DEFAULT_LOGO_URL,
  logo_kanan: DEFAULT_LOGO_URL,
  logo_kiri_size: 64,
  logo_kanan_size: 64,
  nama_sekolah: 'SMA NEGERI 1 JAYAKARTA',
  nama_guru_wali: 'Dra. Ratna Sari Dewi, M.Pd.',
  nip_guru_wali: '197804122005012008',
  nama_kepsek: 'Dr. H. Ahmad Fauzan, M.M.',
  nip_kepsek: '197108171998021003',
  kop_lines: [
    {
      id: 'kop-1',
      text: 'PEMERINTAH PROVINSI DAERAH KHUSUS JAKARTA',
      fontFamily: 'serif',
      fontSize: 11,
      bold: true,
      italic: false,
      underline: false,
    },
    {
      id: 'kop-2',
      text: 'DINAS PENDIDIKAN MENENGAH DAN KEJURUAN',
      fontFamily: 'serif',
      fontSize: 12,
      bold: true,
      italic: false,
      underline: false,
    },
    {
      id: 'kop-3',
      text: 'SMA NEGERI 1 JAYAKARTA',
      fontFamily: 'serif',
      fontSize: 15,
      bold: true,
      italic: false,
      underline: false,
    },
    {
      id: 'kop-4',
      text: 'Jl. Pendidikan Raya No. 45, Menteng, Jakarta Pusat 10310',
      fontFamily: 'sans',
      fontSize: 9,
      bold: false,
      italic: false,
      underline: false,
    },
    {
      id: 'kop-5',
      text: 'Telp. (021) 3190-4455 | Laman: www.sman1jayakarta.sch.id | Pos-el: info@sman1jayakarta.sch.id',
      fontFamily: 'sans',
      fontSize: 8.5,
      bold: false,
      italic: true,
      underline: false,
    },
    {
      id: 'kop-6',
      text: 'TERAKREDITASI A (UNGGUL) — SK BAN-PDM NOMOR 104/BAN-PDM/2024',
      fontFamily: 'sans',
      fontSize: 8,
      bold: true,
      italic: false,
      underline: false,
    },
  ],
  ttd_layout: 'kepsek_guru',
  ttd_offset_x: 0,
  ttd_left_offset_x: 0,
  ttd_right_offset_x: 0,
  ttd_spacer: 48,
  ttd_align: 'left',
  ttd_left_rows: [
    { id: 'l1', text: 'Mengetahui,', bold: false, underline: false },
    { id: 'l2', text: 'Kepala SMA Negeri 1 Jayakarta', bold: true, underline: false },
    { id: 'l3', text: 'Dr. H. Ahmad Fauzan, M.M.', bold: true, underline: true, spacerBefore: true },
    { id: 'l4', text: 'NIP. 197108171998021003', bold: false, underline: false },
  ],
  ttd_right_rows: [
    { id: 'r1', text: 'Jakarta, 24 November 2025', bold: false, underline: false },
    { id: 'r2', text: 'Guru Wali Pendamping,', bold: true, underline: false },
    { id: 'r3', text: 'Dra. Ratna Sari Dewi, M.Pd.', bold: true, underline: true, spacerBefore: true },
    { id: 'r4', text: 'NIP. 197804122005012008', bold: false, underline: false },
  ],
  ttd_kepsek_transform: { x: 0, y: 0, scale: 1 },
  ttd_guru_transform: { x: 0, y: 0, scale: 1 },
  stempel_kepsek_transform: { x: -28, y: 0, scale: 1 },
  orientations: {
    sampul: 'portrait',
    sop: 'portrait',
    lampiran_a: 'portrait',
    lampiran_b: 'portrait',
    lampiran_c: 'portrait',
    lampiran_d: 'portrait',
    lampiran_e: 'portrait',
  },
  doc_font: 'times',
  ttd_landscape: {
    ttd_layout: 'kepsek_guru',
    ttd_offset_x: 0,
    ttd_left_offset_x: 0,
    ttd_right_offset_x: 0,
    ttd_spacer: 44,
    ttd_align: 'left',
    ttd_left_rows: [
      { id: 'ls-l1', text: 'Mengetahui,', bold: false, underline: false },
      { id: 'ls-l2', text: 'Kepala SMA Negeri 1 Jayakarta', bold: true, underline: false },
      { id: 'ls-l3', text: 'Dr. H. Ahmad Fauzan, M.M.', bold: true, underline: true, spacerBefore: true },
      { id: 'ls-l4', text: 'NIP. 197108171998021003', bold: false, underline: false },
    ],
    ttd_right_rows: [
      { id: 'ls-r1', text: 'Jakarta, 24 November 2025', bold: false, underline: false },
      { id: 'ls-r2', text: 'Guru Wali Pendamping,', bold: true, underline: false },
      { id: 'ls-r3', text: 'Dra. Ratna Sari Dewi, M.Pd.', bold: true, underline: true, spacerBefore: true },
      { id: 'ls-r4', text: 'NIP. 197804122005012008', bold: false, underline: false },
    ],
    ttd_kepsek_transform: { x: 0, y: 0, scale: 1 },
    ttd_guru_transform: { x: 0, y: 0, scale: 1 },
    stempel_kepsek_transform: { x: -28, y: 0, scale: 1 },
  },
  cover_config: DEFAULT_COVER_CONFIG,
};

export function createEmptyBkDetail(): BkDetail {
  return {
    a1_nama_lengkap: '',
    a2_nama_panggilan: '',
    a3_ttl: '',
    a4_agama: 'Islam',
    a5_suku_bangsa: 'Indonesia',
    a6_bahasa_rumah: 'Bahasa Indonesia',
    a7_anak_ke: '1',
    a8_jumlah_saudara: '2',
    a9_status_keluarga: 'Anak Kandung',
    a10_tinggal_bersama: 'Orang Tua Kandung',
    a11_jarak_rumah: '',
    a12_transportasi: '',
    a13_nama_ayah: '',
    a14_pendidikan_pekerjaan_ayah: '',
    a15_nama_ibu: '',
    a16_pendidikan_pekerjaan_ibu: '',
    a17_penghasilan_keluarga: '',
    a18_wali_kontak_darurat: '',
    b_tinggi_berat: '',
    b_golongan_darah: '',
    b_riwayat_penyakit: 'Tidak ada keluhan kronis',
    b_alergi_pantangan: 'Tidak ada',
    b_kondisi_penglihatan_pendengaran: 'Baik / Normal',
    b_kondisi_psikis: 'Stabil dan kooperatif',
    c_mapel_disukai: '',
    c_mapel_sulit: '',
    c_waktu_belajar: '',
    c_fasilitas_belajar: '',
    c_hambatan_akademik: '',
    c_prestasi_akademik: '',
    d_sifat_kelebihan: '',
    d_aspek_perlu_dikembangkan: '',
    d_hubungan_keluarga: 'Harmonis dan komunikatif',
    d_hubungan_teman_sebaya: 'Aktif berinteraksi baik',
    d_organisasi_ekskul: '',
    d_masalah_pribadi_sosial: 'Tidak ada masalah menonjol',
    e_cita_cita: '',
    e_rencana_setelah_lulus: '',
    e_pilihan_studi_kerja: '',
    e_dukungan_orang_tua: 'Mendukung penuh',
    f_harapan_layanan_bk: '',
    f_topik_konseling_diinginkan: '',
    f_kesediaan_orang_tua: 'Bersedia hadir saat diundang sekolah',
  };
}

export function createEmptyPerwalianInduk(): PerwalianIndukData {
  return {
    nik: '',
    no_kk: '',
    no_reg_akta: '',
    skhun: '',
    no_peserta_un: '',
    no_seri_ijazah: '',
    email_pribadi: '',
    telepon_rumah: '',
    media_sosial: '',
    alamat_kk: '',
    rt_rw: '',
    dusun: '',
    kelurahan: '',
    kecamatan: '',
    kabupaten_kota: '',
    kode_pos: '',
    alamat_domisili: '',
    status_tempat_tinggal: 'Tinggal bersama orang tua',
    koordinat_rumah: '',
    link_google_maps: '',
    jarak_tempuh_km: '',
    waktu_tempuh_menit: '',
    moda_transportasi: '',
    status_ayah: 'Masih hidup',
    tahun_lahir_ayah: '',
    nik_ayah: '',
    hp_ayah: '',
    pendidikan_ayah: '',
    penghasilan_ayah: '',
    status_ibu: 'Masih hidup',
    tahun_lahir_ibu: '',
    nik_ibu: '',
    hp_ibu: '',
    pendidikan_ibu: '',
    penghasilan_ibu: '',
    nama_wali: '',
    tahun_lahir_wali: '',
    nik_wali: '',
    pendidikan_wali: '',
    pekerjaan_wali: '',
    penghasilan_wali: '',
    hubungan_wali: '',
    hp_wali: '',
    alamat_wali: '',
    kontak_darurat_nama: '',
    kontak_darurat_hp: '',
    anak_ke: '1',
    jumlah_saudara: '1',
    status_kepemilikan_rumah: 'Milik sendiri',
    penerima_bantuan: 'Tidak',
    jenis_bantuan: '',
    no_kartu_bantuan: '',
    no_kps: '',
    no_kip: '',
    nama_di_kip: '',
    no_kks: '',
    layak_pip: '',
    bank: '',
    no_rekening: '',
    rekening_atas_nama: '',
    kendala_ekonomi: '',
    golongan_darah: '',
    tinggi_badan_cm: '',
    berat_badan_kg: '',
    lingkar_kepala_cm: '',
    riwayat_penyakit: 'Tidak ada',
    riwayat_alergi: 'Tidak ada',
    kebutuhan_alat_bantu: 'Tidak ada',
    kondisi_psikologis: 'Stabil',
    kerentanan_sosial: 'Tidak ada',
    asal_sekolah: '',
    mapel_disukai: '',
    mapel_sulit: '',
    gaya_belajar: 'Visual',
    hobi_bakat: '',
    prestasi: '',
    ekskul_organisasi: '',
    cita_cita: '',
    aktivitas_luar_sekolah: '',
    kepemilikan_gawai_internet: '',
  };
}

export function resolveStudentInduk(st?: Partial<WcStudent> | null): PerwalianIndukData {
  const empty = createEmptyPerwalianInduk();
  const ind: Partial<PerwalianIndukData> = st?.perwalian_induk || {};
  const bk: Partial<BkDetail> = st?.bk_detail || {};
  return {
    ...empty,
    ...ind,
    alamat_kk: ind.alamat_kk || st?.alamat || '',
    alamat_domisili: ind.alamat_domisili || st?.alamat || '',
    status_tempat_tinggal:
      ind.status_tempat_tinggal || bk.a10_tinggal_bersama || empty.status_tempat_tinggal,
    jarak_tempuh_km: ind.jarak_tempuh_km || bk.a11_jarak_rumah || '',
    moda_transportasi: ind.moda_transportasi || bk.a12_transportasi || '',
    hp_ayah: ind.hp_ayah || st?.kontak_ortu || '',
    penghasilan_ayah: ind.penghasilan_ayah || bk.a17_penghasilan_keluarga || '',
    kontak_darurat_hp: ind.kontak_darurat_hp || st?.kontak_ortu || '',
    kontak_darurat_nama:
      ind.kontak_darurat_nama || (bk.a18_wali_kontak_darurat ? bk.a18_wali_kontak_darurat.split('-')[0].trim() : ''),
    anak_ke: ind.anak_ke || bk.a7_anak_ke || '1',
    jumlah_saudara: ind.jumlah_saudara || bk.a8_jumlah_saudara || '1',
    golongan_darah: ind.golongan_darah || bk.b_golongan_darah || '',
    riwayat_penyakit: ind.riwayat_penyakit || bk.b_riwayat_penyakit || '',
    riwayat_alergi: ind.riwayat_alergi || bk.b_alergi_pantangan || '',
    kebutuhan_alat_bantu:
      ind.kebutuhan_alat_bantu || bk.b_kondisi_penglihatan_pendengaran || '',
    kondisi_psikologis: ind.kondisi_psikologis || bk.b_kondisi_psikis || '',
    kerentanan_sosial: ind.kerentanan_sosial || bk.d_masalah_pribadi_sosial || '',
    mapel_disukai: ind.mapel_disukai || bk.c_mapel_disukai || '',
    mapel_sulit: ind.mapel_sulit || bk.c_mapel_sulit || '',
    hobi_bakat: ind.hobi_bakat || st?.hobi || '',
    prestasi: ind.prestasi || bk.c_prestasi_akademik || '',
    ekskul_organisasi: ind.ekskul_organisasi || bk.d_organisasi_ekskul || '',
    cita_cita: ind.cita_cita || bk.e_cita_cita || '',
    kepemilikan_gawai_internet:
      ind.kepemilikan_gawai_internet || bk.c_fasilitas_belajar || '',
  };
}

export function createEmptyStudent(id: string): WcStudent {
  return {
    id,
    nama_lengkap: '',
    nama_panggilan: '',
    jenis_kelamin: 'L',
    kelas: 'XI-A',
    no_absen: '',
    nis: '',
    nisn: '',
    tempat_lahir: '',
    tanggal_lahir: '',
    ttl: '',
    whatsapp: '',
    email: '',
    alamat: '',
    agama: 'Islam',
    hobi: '',
    status_siswa: 'Aktif',
    guru_wali_id: '',
    guru_wali_nama: '',
    wali_kelas: '',
    guru_bk: '',
    nama_ayah: '',
    pekerjaan_ayah: '',
    nama_ibu: '',
    pekerjaan_ibu: '',
    alamat_ortu: '',
    kontak_ortu: '',
    deskripsi_diri: '',
    rencana_lulus: 'Kuliah',
    prodi_pilihan: '',
    langkah_pencapaian: '',
    catatan_khusus: '',
    foto_url: '',
    kehadiran: [false, false, false, false, false, false, false, false, false],
    perkembangan: {
      akademik: '',
      karakter: '',
      sosial_emosional: '',
      kedisiplinan: '',
      potensi_minat: '',
      periode: '3 Bulan',
      by_periode: {},
      updated_at: new Date().toISOString(),
    },
    bk_detail: createEmptyBkDetail(),
    perwalian_induk: createEmptyPerwalianInduk(),
    data_locked: false,
    data_locked_at: '',
    data_locked_by: '',
    updated_at: new Date().toISOString(),
  };
}

export async function seedFullEcosystem(): Promise<void> {
  const now = new Date().toISOString();

  const demoStudents: WcStudent[] = [
    {
      id: 'std-bimo-01',
      nama_lengkap: 'Bimo Setiawan',
      nama_panggilan: 'Bimo',
      jenis_kelamin: 'L',
      kelas: 'XI MIPA 1',
      no_absen: '05',
      nis: '20241101',
      nisn: '0084512301',
      tempat_lahir: 'Jakarta',
      tanggal_lahir: '14 Mei 2008',
      ttl: 'Jakarta, 14 Mei 2008',
      whatsapp: '081288901122',
      email: 'bimo.setiawan@student.sman1jayakarta.sch.id',
      alamat: 'Jl. Cempaka Putih Tengah No. 18, Jakarta Pusat',
      agama: 'Islam',
      hobi: 'Robotika, Pemrograman Python, Catur',
      status_siswa: 'Aktif',
      guru_wali_id: 'usr-guru-01',
      guru_wali_nama: 'Dra. Ratna Sari Dewi, M.Pd.',
      wali_kelas: 'Dra. Ratna Sari Dewi, M.Pd.',
      guru_bk: 'Drs. Wahyu Pratama, M.Psi.',
      nama_ayah: 'Hendra Setiawan, S.T.',
      pekerjaan_ayah: 'Insinyur Sipil',
      nama_ibu: 'Sri Wahyuni, S.E.',
      pekerjaan_ibu: 'Akuntan Publik',
      alamat_ortu: 'Jl. Cempaka Putih Tengah No. 18, Jakarta Pusat',
      kontak_ortu: '081288901100',
      deskripsi_diri:
        'Saya menyukai tantangan logika, eksperimen sains terapan, serta aktif sebagai pengurus ekstrakurikuler Robotika dan Tim Olimpiade Informatika sekolah.',
      rencana_lulus: 'Kuliah',
      prodi_pilihan: 'Teknik Informatika / Ilmu Komputer (ITB / UI)',
      langkah_pencapaian:
        '1. Menjaga rata-rata nilai rapor Matematika dan Fisika di atas 90.\n2. Mengikuti pembinaan intensif OSN Informatika tingkat provinsi.\n3. Menyusun portofolio proyek sistem otomasi sekolah.\n4. Mengikuti try-out SNBT berkala setiap bulan.',
      catatan_khusus:
        'Perlu pendampingan manajemen waktu agar persiapan lomba tidak mengganggu waktu istirahat malam.',
      foto_url: '/src/assets/images/pas_foto_siswa_putra_1795497576745.jpg',
      kehadiran: [true, true, true, true, true, true, true, false, false],
      perkembangan: {
        akademik:
          'Capaian nilai Matematika Peminatan dan Fisika sangat baik (rata-rata 91). Aktif berdiskusi di kelas dan konsisten mengumpulkan tugas tepat waktu.',
        karakter:
          'Menunjukkan integritas tinggi, jujur, santun terhadap guru, dan bertanggung jawab saat memimpin kelompok praktikum.',
        sosial_emosional:
          'Mampu bekerja sama dengan teman sebaya, namun sesekali tampak cemas menjelang jadwal ujian dan seleksi olimpiade.',
        kedisiplinan:
          'Kehadiran tatap muka di sekolah 98%, berpakaian rapi sesuai tata tertib, dan hadir tepat waktu di setiap sesi perwalian.',
        potensi_minat:
          'Memiliki bakat menonjol pada bidang komputasi, logika algoritmik, dan rekayasa teknologi tepat guna.',
        periode: '6 Bulan',
        by_periode: {
          '3 Bulan': {
            akademik:
              'Adaptasi sangat baik pada materi awal kelas XI MIPA; rata-rata nilai Matematika dan Fisika mencapai 88 dengan ketuntasan seluruh tugas awal.',
            karakter:
              'Sopan santun, jujur, dan langsung menunjukkan tanggung jawab saat ditunjuk menjadi koordinator kelompok praktikum fisika.',
            sosial_emosional:
              'Mudah membaur di klub robotika, masih perlu penyesuaian ritme belajar menghadapi target seleksi olimpiade.',
            kedisiplinan:
              'Hadir 100% pada 3 sesi perwalian pertama serta tertib mengenakan atribut sekolah.',
            potensi_minat:
              'Mulai terlihat minat kuat pada pemrograman Python, otomasi mikrokontroler, dan pemecahan soal logika.',
            scores: {
              akademik: 88,
              karakter: 86,
              sosial_emosional: 82,
              kedisiplinan: 90,
              potensi_minat: 89,
            },
            updated_at: now,
          },
          '6 Bulan': {
            akademik:
              'Capaian nilai Matematika Peminatan dan Fisika sangat baik (rata-rata 91). Aktif berdiskusi di kelas dan konsisten mengumpulkan tugas tepat waktu.',
            karakter:
              'Menunjukkan integritas tinggi, jujur, santun terhadap guru, dan bertanggung jawab saat memimpin kelompok praktikum.',
            sosial_emosional:
              'Mampu bekerja sama dengan teman sebaya, namun sesekali tampak cemas menjelang jadwal ujian dan seleksi olimpiade.',
            kedisiplinan:
              'Kehadiran tatap muka di sekolah 98%, berpakaian rapi sesuai tata tertib, dan hadir tepat waktu di setiap sesi perwalian.',
            potensi_minat:
              'Memiliki bakat menonjol pada bidang komputasi, logika algoritmik, dan rekayasa teknologi tepat guna.',
            scores: {
              akademik: 91,
              karakter: 90,
              sosial_emosional: 84,
              kedisiplinan: 94,
              potensi_minat: 93,
            },
            updated_at: now,
          },
        },
        scores: {
          akademik: 91,
          karakter: 90,
          sosial_emosional: 84,
          kedisiplinan: 94,
          potensi_minat: 93,
        },
        updated_at: now,
      },
      bk_detail: {
        a1_nama_lengkap: 'Bimo Setiawan',
        a2_nama_panggilan: 'Bimo',
        a3_ttl: 'Jakarta, 14 Mei 2008',
        a4_agama: 'Islam',
        a5_suku_bangsa: 'Jawa',
        a6_bahasa_rumah: 'Bahasa Indonesia',
        a7_anak_ke: '1',
        a8_jumlah_saudara: '2',
        a9_status_keluarga: 'Anak Kandung',
        a10_tinggal_bersama: 'Orang Tua Kandung',
        a11_jarak_rumah: '4,5 km dari sekolah',
        a12_transportasi: 'Sepeda motor diantar orang tua / TransJakarta',
        a13_nama_ayah: 'Hendra Setiawan, S.T.',
        a14_pendidikan_pekerjaan_ayah: 'S1 Teknik Sipil / Konsultan Konstruksi',
        a15_nama_ibu: 'Sri Wahyuni, S.E.',
        a16_pendidikan_pekerjaan_ibu: 'S1 Akuntansi / Akuntan Publik',
        a17_penghasilan_keluarga: 'Rp 12.000.000 - Rp 18.000.000 / bulan',
        a18_wali_kontak_darurat: 'Hendra Setiawan (Ayah) - 081288901100',
        b_tinggi_berat: '171 cm / 60 kg',
        b_golongan_darah: 'O',
        b_riwayat_penyakit: 'Tidak ada riwayat penyakit berat',
        b_alergi_pantangan: 'Alergi debu ringan',
        b_kondisi_penglihatan_pendengaran: 'Menggunakan kacamata minus 1.25, pendengaran normal',
        b_kondisi_psikis: 'Stabil, antusias, terkadang perfeksionis saat mendekati lomba',
        c_mapel_disukai: 'Matematika Peminatan, Fisika, Informatika',
        c_mapel_sulit: 'Bahasa Indonesia (esai sastra) dan Sejarah',
        c_waktu_belajar: 'Pukul 19.30 - 21.30 WIB setiap hari kerja',
        c_fasilitas_belajar: 'Meja belajar pribadi, laptop, akses internet stabil',
        c_hambatan_akademik: 'Kesulitan membagi jadwal latihan OSN dengan tugas hafalan',
        c_prestasi_akademik: 'Juara 2 Lomba Karya Tulis Ilmiah Remaja Kota Jakarta Pusat 2024',
        d_sifat_kelebihan: 'Tekun, analitis, jujur, mudah diajak berdiskusi',
        d_aspek_perlu_dikembangkan: 'Public speaking di forum besar dan relaksasi stres',
        d_hubungan_keluarga: 'Sangat dekat dengan orang tua dan adik',
        d_hubungan_teman_sebaya: 'Memiliki lingkaran pertemanan positif di klub robotika',
        d_organisasi_ekskul: 'Ketua Divisi Pemrograman Ekskul Robotika, Anggota OSIS Sekbid TIK',
        d_masalah_pribadi_sosial: 'Belum ada kendala sosial berarti',
        e_cita_cita: 'Software Architect & Peneliti Kecerdasan Artifisial',
        e_rencana_setelah_lulus: 'Kuliah PTN jalur SNBP / SNBT',
        e_pilihan_studi_kerja: 'Teknik Informatika ITB atau Ilmu Komputer UI',
        e_dukungan_orang_tua: 'Orang tua mendukung penuh dan memfasilitasi bimbingan belajar',
        f_harapan_layanan_bk: 'Pendampingan strategi SNBP, manajemen stres lomba, dan pemetaan minat',
        f_topik_konseling_diinginkan: 'Strategi belajar efektif dan kesiapan kuliah teknik',
        f_kesediaan_orang_tua: 'Sangat bersedia berkolaborasi dengan Guru Wali dan BK',
      },
      perwalian_induk: {
        ...createEmptyPerwalianInduk(),
        nik: '3171051405080001',
        media_sosial: '@bimosetiawan.dev',
        alamat_kk: 'Jl. Cempaka Putih Tengah No. 18',
        rt_rw: '004 / 007',
        kelurahan: 'Cempaka Putih Timur',
        kecamatan: 'Cempaka Putih',
        kabupaten_kota: 'Jakarta Pusat',
        kode_pos: '10510',
        alamat_domisili: 'Jl. Cempaka Putih Tengah No. 18, Jakarta Pusat',
        status_tempat_tinggal: 'Tinggal bersama orang tua',
        koordinat_rumah: '-6.175392, 106.871234',
        link_google_maps: 'https://maps.google.com/?q=-6.175392,106.871234',
        jarak_tempuh_km: '4.5',
        waktu_tempuh_menit: '20',
        moda_transportasi: 'Diantar orang tua',
        status_ayah: 'Masih hidup',
        hp_ayah: '081288901100',
        pendidikan_ayah: 'S1 Teknik Sipil',
        penghasilan_ayah: 'Rp 10.000.000 - Rp 15.000.000',
        status_ibu: 'Masih hidup',
        hp_ibu: '081288901101',
        pendidikan_ibu: 'S1 Akuntansi',
        penghasilan_ibu: 'Rp 5.000.000 - Rp 10.000.000',
        nama_wali: '-',
        hubungan_wali: '-',
        hp_wali: '-',
        alamat_wali: '-',
        kontak_darurat_nama: 'Pak Bambang (Paman)',
        kontak_darurat_hp: '081299004455',
        anak_ke: '1',
        jumlah_saudara: '2',
        status_kepemilikan_rumah: 'Milik sendiri',
        penerima_bantuan: 'Tidak',
        jenis_bantuan: '-',
        no_kartu_bantuan: '-',
        kendala_ekonomi: 'Tidak ada kendala berarti',
        golongan_darah: 'O',
        tinggi_badan_cm: '171',
        berat_badan_kg: '60',
        riwayat_penyakit: 'Tidak ada riwayat penyakit berat',
        riwayat_alergi: 'Alergi debu ringan',
        kebutuhan_alat_bantu: 'Berkacamata minus 1.25',
        kondisi_psikologis: 'Stabil, antusias, terkadang perfeksionis menjelang lomba',
        kerentanan_sosial: 'Tidak ada',
        asal_sekolah: 'SMP Negeri 77 Jakarta',
        mapel_disukai: 'Matematika Peminatan, Fisika, Informatika',
        mapel_sulit: 'Bahasa Indonesia (esai sastra) dan Sejarah',
        gaya_belajar: 'Visual',
        hobi_bakat: 'Robotika, Pemrograman Python, Catur',
        prestasi: 'Juara 2 Lomba Karya Tulis Ilmiah Remaja Kota Jakarta Pusat 2024',
        ekskul_organisasi: 'Ketua Divisi Pemrograman Robotika, Anggota OSIS Sekbid TIK',
        cita_cita: 'Software Architect & Peneliti Kecerdasan Artifisial',
        aktivitas_luar_sekolah: 'Pelatihan intensif OSN Informatika setiap Sabtu',
        kepemilikan_gawai_internet: 'Laptop & HP milik sendiri, Wi-Fi rumah stabil',
      },
      updated_at: now,
    },
    {
      id: 'std-nadira-02',
      nama_lengkap: 'Nadira Putri Maharani',
      nama_panggilan: 'Nadira',
      jenis_kelamin: 'P',
      kelas: 'XI IPS 2',
      no_absen: '18',
      nis: '20241102',
      nisn: '0089123402',
      tempat_lahir: 'Bandung',
      tanggal_lahir: '22 Agustus 2008',
      ttl: 'Bandung, 22 Agustus 2008',
      whatsapp: '081377654321',
      email: 'nadira.putri@student.sman1jayakarta.sch.id',
      alamat: 'Jl. Rawamangun Muka Selatan No. 9, Jakarta Timur',
      agama: 'Islam',
      hobi: 'Desain Grafis, Debat Bahasa Inggris, Fotografi',
      status_siswa: 'Aktif',
      guru_wali_id: 'usr-guru-01',
      guru_wali_nama: 'Dra. Ratna Sari Dewi, M.Pd.',
      wali_kelas: 'Dra. Ratna Sari Dewi, M.Pd.',
      guru_bk: 'Drs. Wahyu Pratama, M.Psi.',
      nama_ayah: 'Budi Santoso',
      pekerjaan_ayah: 'Wiraswasta Kuliner',
      nama_ibu: 'Dewi Lestari, S.Pd.',
      pekerjaan_ibu: 'Guru Sekolah Dasar',
      alamat_ortu: 'Jl. Rawamangun Muka Selatan No. 9, Jakarta Timur',
      kontak_ortu: '081377654300',
      deskripsi_diri:
        'Saya senang berkomunikasi dengan banyak orang, tertarik pada dunia ekonomi kreatif, pemasaran digital, dan desain komunikasi visual.',
      rencana_lulus: 'Kuliah',
      prodi_pilihan: 'Desain Komunikasi Visual (DKV) / Manajemen Bisnis Kreatif',
      langkah_pencapaian:
        '1. Mengumpulkan 12 karya desain portofolio untuk seleksi SNBP jalur seni/desain.\n2. Mempertahankan peringkat 5 besar di kelas XI IPS 2.\n3. Mengikuti pelatihan kewirausahaan muda dan kompetisi debat Bahasa Inggris.',
      catatan_khusus:
        'Sangat aktif di kegiatan sekolah; perlu bimbingan menjaga fokus akademik mata pelajaran Ekonomi dan Sosiologi.',
      foto_url: '/src/assets/images/pas_foto_siswa_putri_1795497575673.jpg',
      kehadiran: [true, true, true, true, true, true, false, false, false],
      perkembangan: {
        akademik:
          'Unggul dalam Bahasa Inggris, Ekonomi, dan Seni Budaya. Nilai Matematika Umum meningkat dari 78 ke 84 dalam dua bulan terakhir.',
        karakter:
          'Ramah, empatik kepada teman yang kesulitan, serta berani mengambil inisiatif dalam kegiatan sosial sekolah.',
        sosial_emosional:
          'Memiliki kecerdasan interpersonal yang sangat baik, mudah beradaptasi, dan komunikatif saat sesi refleksi perwalian.',
        kedisiplinan:
          'Tertib mengikuti tata tertib sekolah, sesekali terlambat mengumpulkan ringkasan bacaan karena padatnya agenda OSIS.',
        potensi_minat:
          'Bakat kuat pada komunikasi visual, desain media sekolah, presentasi publik, dan manajemen acara.',
        periode: '6 Bulan',
        by_periode: {
          '3 Bulan': {
            akademik:
              'Menunjukkan minat tinggi pada Bahasa Inggris dan Seni Rupa; perlu penguatan latihan soal Matematika Umum.',
            karakter:
              'Aktif membantu teman sebaya dan sangat kooperatif dalam kegiatan kepanitiaan sekolah.',
            sosial_emosional:
              'Ekspresif dan percaya diri saat berdiskusi, perlu menjaga keseimbangan waktu istirahat di tengah agenda OSIS.',
            kedisiplinan:
              'Hadir rutin di kelas dan kegiatan ekstrakurikuler, perlu pengingat tenggat ringkasan tugas mandiri.',
            potensi_minat:
              'Menonjol dalam desain poster acara sekolah, fotografi dokumentasi, dan debat Bahasa Inggris.',
            scores: {
              akademik: 80,
              karakter: 86,
              sosial_emosional: 88,
              kedisiplinan: 79,
              potensi_minat: 89,
            },
            updated_at: now,
          },
          '6 Bulan': {
            akademik:
              'Unggul dalam Bahasa Inggris, Ekonomi, dan Seni Budaya. Nilai Matematika Umum meningkat dari 78 ke 84 dalam dua bulan terakhir.',
            karakter:
              'Ramah, empatik kepada teman yang kesulitan, serta berani mengambil inisiatif dalam kegiatan sosial sekolah.',
            sosial_emosional:
              'Memiliki kecerdasan interpersonal yang sangat baik, mudah beradaptasi, dan komunikatif saat sesi refleksi perwalian.',
            kedisiplinan:
              'Tertib mengikuti tata tertib sekolah, sesekali terlambat mengumpulkan ringkasan bacaan karena padatnya agenda OSIS.',
            potensi_minat:
              'Bakat kuat pada komunikasi visual, desain media sekolah, presentasi publik, dan manajemen acara.',
            scores: {
              akademik: 84,
              karakter: 89,
              sosial_emosional: 91,
              kedisiplinan: 83,
              potensi_minat: 92,
            },
            updated_at: now,
          },
        },
        scores: {
          akademik: 84,
          karakter: 89,
          sosial_emosional: 91,
          kedisiplinan: 83,
          potensi_minat: 92,
        },
        updated_at: now,
      },
      bk_detail: {
        a1_nama_lengkap: 'Nadira Putri Maharani',
        a2_nama_panggilan: 'Nadira',
        a3_ttl: 'Bandung, 22 Agustus 2008',
        a4_agama: 'Islam',
        a5_suku_bangsa: 'Sunda',
        a6_bahasa_rumah: 'Bahasa Indonesia & Sunda',
        a7_anak_ke: '2',
        a8_jumlah_saudara: '3',
        a9_status_keluarga: 'Anak Kandung',
        a10_tinggal_bersama: 'Orang Tua Kandung',
        a11_jarak_rumah: '7 km dari sekolah',
        a12_transportasi: 'LRT / Angkutan umum',
        a13_nama_ayah: 'Budi Santoso',
        a14_pendidikan_pekerjaan_ayah: 'SMA / Pengusaha Kuliner',
        a15_nama_ibu: 'Dewi Lestari, S.Pd.',
        a16_pendidikan_pekerjaan_ibu: 'S1 PGSD / Guru SD Negeri',
        a17_penghasilan_keluarga: 'Rp 8.000.000 - Rp 12.000.000 / bulan',
        a18_wali_kontak_darurat: 'Dewi Lestari (Ibu) - 081377654300',
        b_tinggi_berat: '160 cm / 51 kg',
        b_golongan_darah: 'A',
        b_riwayat_penyakit: 'Maag ringan jika telat makan',
        b_alergi_pantangan: 'Tidak ada',
        b_kondisi_penglihatan_pendengaran: 'Normal',
        b_kondisi_psikis: 'Ceria, ekspresif, optimis',
        c_mapel_disukai: 'Bahasa Inggris, Ekonomi, Seni Rupa',
        c_mapel_sulit: 'Matematika Umum (statistika lanjut)',
        c_waktu_belajar: 'Pukul 20.00 - 21.30 WIB',
        c_fasilitas_belajar: 'Tablet gambar, laptop keluarga, koneksi Wi-Fi rumah',
        c_hambatan_akademik: 'Jadwal kegiatan ekstrakurikuler cukup padat di hari Rabu-Jumat',
        c_prestasi_akademik: 'Finalis English Debate Championship Jabodetabek 2025',
        d_sifat_kelebihan: 'Kreatif, komunikatif, percaya diri, kooperatif',
        d_aspek_perlu_dikembangkan: 'Prioritas tugas akademik dibanding aktivitas non-akademik',
        d_hubungan_keluarga: 'Hangat dan terbuka berdiskusi dengan ibu',
        d_hubungan_teman_sebaya: 'Disenangi teman sekelas dan aktif sebagai koordinator publikasi',
        d_organisasi_ekskul: 'English Club & Jurnalistik / Dokumentasi OSIS',
        d_masalah_pribadi_sosial: 'Terkadang kelelahan menjelang acara besar sekolah',
        e_cita_cita: 'Creative Director & Brand Strategist',
        e_rencana_setelah_lulus: 'Kuliah jurusan DKV atau Manajemen Pemasaran',
        e_pilihan_studi_kerja: 'FSRD ITB / DKV UNJ / Manajemen FEB',
        e_dukungan_orang_tua: 'Mendukung minat seni selama prestasi akademik terjaga',
        f_harapan_layanan_bk: 'Bimbingan penyusunan portofolio SNBP dan manajemen energi',
        f_topik_konseling_diinginkan: 'Keseimbangan organisasi dan nilai rapor',
        f_kesediaan_orang_tua: 'Siap berkomunikasi rutin dengan Guru Wali',
      },
      perwalian_induk: {
        ...createEmptyPerwalianInduk(),
        nik: '3175026208080002',
        media_sosial: '@nadiraputri.art',
        alamat_kk: 'Jl. Rawamangun Muka Selatan No. 9',
        rt_rw: '002 / 012',
        kelurahan: 'Rawamangun',
        kecamatan: 'Pulogadung',
        kabupaten_kota: 'Jakarta Timur',
        kode_pos: '13220',
        alamat_domisili: 'Jl. Rawamangun Muka Selatan No. 9, Jakarta Timur',
        status_tempat_tinggal: 'Tinggal bersama orang tua',
        koordinat_rumah: '-6.196512, 106.883421',
        link_google_maps: 'https://maps.google.com/?q=-6.196512,106.883421',
        jarak_tempuh_km: '7',
        waktu_tempuh_menit: '30',
        moda_transportasi: 'Angkutan umum',
        status_ayah: 'Masih hidup',
        hp_ayah: '081377654399',
        pendidikan_ayah: 'SMA',
        penghasilan_ayah: 'Rp 5.000.000 - Rp 8.000.000',
        status_ibu: 'Masih hidup',
        hp_ibu: '081377654300',
        pendidikan_ibu: 'S1 PGSD',
        penghasilan_ibu: 'Rp 4.000.000 - Rp 6.000.000',
        nama_wali: '-',
        hubungan_wali: '-',
        hp_wali: '-',
        alamat_wali: '-',
        kontak_darurat_nama: 'Ibu Rina (Bibi)',
        kontak_darurat_hp: '081377654388',
        anak_ke: '2',
        jumlah_saudara: '3',
        status_kepemilikan_rumah: 'Milik sendiri',
        penerima_bantuan: 'Tidak',
        jenis_bantuan: '-',
        no_kartu_bantuan: '-',
        kendala_ekonomi: 'Tidak ada',
        golongan_darah: 'A',
        tinggi_badan_cm: '160',
        berat_badan_kg: '51',
        riwayat_penyakit: 'Maag ringan jika telat makan',
        riwayat_alergi: 'Tidak ada',
        kebutuhan_alat_bantu: 'Tidak ada',
        kondisi_psikologis: 'Ceria, ekspresif, optimis',
        kerentanan_sosial: 'Tidak ada',
        asal_sekolah: 'SMP Negeri 99 Jakarta',
        mapel_disukai: 'Bahasa Inggris, Ekonomi, Seni Rupa',
        mapel_sulit: 'Matematika Umum (statistika lanjut)',
        gaya_belajar: 'Auditori',
        hobi_bakat: 'Desain Grafis, Debat Bahasa Inggris, Fotografi',
        prestasi: 'Finalis English Debate Championship Jabodetabek 2025',
        ekskul_organisasi: 'English Club & Jurnalistik / Dokumentasi OSIS',
        cita_cita: 'Creative Director & Brand Strategist',
        aktivitas_luar_sekolah: 'Kursus ilustrasi digital dan membantu usaha kuliner keluarga akhir pekan',
        kepemilikan_gawai_internet: 'Tablet gambar, HP pribadi, Wi-Fi rumah',
      },
      updated_at: now,
    },
  ];

  const demoUsers: WcUser[] = [
    {
      id: 'usr-guru-01',
      nama: 'Dra. Ratna Sari Dewi, M.Pd.',
      nip: '197804122005012008',
      role: 'Guru Wali',
      password: '123',
      jabatan: 'Guru Wali Kelas XI MIPA 1 & XI IPS 2',
      created_at: now,
    },
    {
      id: 'usr-ortu-01',
      nama: 'Hendra Setiawan, S.T.',
      nip: '081288901100',
      role: 'Orang Tua',
      password: '123',
      linked_student_id: 'std-bimo-01',
      jabatan: 'Wali Murid dari Bimo Setiawan',
      created_at: now,
    },
    {
      id: 'usr-siswa-01',
      nama: 'Bimo Setiawan',
      nip: '20241101',
      role: 'Siswa',
      password: '0084512301',
      linked_student_id: 'std-bimo-01',
      jabatan: 'Murid Kelas XI MIPA 1',
      created_at: now,
    },
    {
      id: 'usr-admin-01',
      nama: 'Drs. Wahyu Pratama, M.Psi.',
      nip: '197503202003121004',
      role: 'Admin',
      password: '123',
      jabatan: 'Koordinator Bimbingan & Konseling (BK)',
      created_at: now,
    },
    {
      id: 'usr-admin-super',
      nama: 'Administrator Sekolah',
      nip: 'admin',
      role: 'Admin',
      password: 'admin123',
      jabatan: 'Akun Khusus Admin Sistem',
      created_at: now,
    },
  ];

  const demoLogs: WcLog[] = [
    {
      id: 'log-001',
      student_id: 'std-bimo-01',
      student_name: 'Bimo Setiawan',
      tanggal: '2025-11-18',
      sesi_ke: 7,
      kategori: 'Karir',
      topik: 'Pemetaan Portofolio SNBP & Keseimbangan Latihan OSN',
      uraian:
        'Bimo memaparkan progres persiapan seleksi olimpiade informatika tingkat provinsi sekaligus konsultasi pemilihan prodi Teknik Informatika sebagai pilihan utama.',
      tindak_lanjut:
        '1. Menyusun jadwal blok belajar malam maksimal pukul 21.30 WIB.\n2. Berkoordinasi dengan pembina olimpiade untuk simulasi soal akhir pekan.\n3. Menginformasikan jadwal persiapan SNBP kepada orang tua.',
      status_kanban: 'Dalam Proses',
      author_name: 'Dra. Ratna Sari Dewi, M.Pd.',
      author_role: 'Guru Wali',
      foto_url: '/src/assets/images/dokumentasi_perwalian_sesi_1795497577158.jpg',
      created_at: '2025-11-18T09:30:00.000Z',
    },
    {
      id: 'log-002',
      student_id: 'std-nadira-02',
      student_name: 'Nadira Putri Maharani',
      tanggal: '2025-11-19',
      sesi_ke: 6,
      kategori: 'Akademik',
      topik: 'Pendampingan Strategi Belajar Statistika & Prioritas OSIS',
      uraian:
        'Nadira menyampaikan kendala pembagian waktu saat menangani dokumentasi kegiatan OSIS yang berdekatan dengan ulangan harian Matematika Umum.',
      tindak_lanjut:
        '1. Membentuk kelompok belajar sebaya setiap Selasa sepulang sekolah.\n2. Delegasi tugas desain publikasi OSIS kepada anggota junior divisi.',
      status_kanban: 'Perlu Tindak Lanjut',
      author_name: 'Dra. Ratna Sari Dewi, M.Pd.',
      author_role: 'Guru Wali',
      foto_url: '/src/assets/images/dokumentasi_perwalian_sesi_1795497577158.jpg',
      created_at: '2025-11-19T10:15:00.000Z',
    },
    {
      id: 'log-003',
      student_id: 'std-bimo-01',
      student_name: 'Bimo Setiawan',
      tanggal: '2025-11-10',
      sesi_ke: 6,
      kategori: 'Sosial-Emosional',
      topik: 'Pengelolaan Kecemasan Menjelang Penilaian Akhir Semester',
      uraian:
        'Refleksi kondisi emosional murid selama masa persiapan ujian. Murid menunjukkan kesiapan lebih tenang setelah menerapkan teknik perencanaan mingguan.',
      tindak_lanjut:
        'Melakukan evaluasi berkala setiap dua minggu dan menjaga komunikasi dengan orang tua di rumah.',
      status_kanban: 'Selesai Tertangani',
      author_name: 'Dra. Ratna Sari Dewi, M.Pd.',
      author_role: 'Guru Wali',
      created_at: '2025-11-10T11:00:00.000Z',
    },
    {
      id: 'log-004',
      student_id: 'std-nadira-02',
      student_name: 'Nadira Putri Maharani',
      tanggal: '2025-11-12',
      sesi_ke: 5,
      kategori: 'Karakter',
      topik: 'Penguatan Etika Kepemimpinan dan Kedisiplinan Tugas',
      uraian:
        'Evaluasi sikap proaktif dalam kepanitiaan sekolah serta komitmen ketepatan pengumpulan tugas Bahasa Indonesia.',
      tindak_lanjut:
        'Nadira membuat daftar periksa mingguan tugas dan dilaporkan pada sesi perwalian berikutnya.',
      status_kanban: 'Selesai Tertangani',
      author_name: 'Drs. Wahyu Pratama, M.Psi.',
      author_role: 'Admin',
      created_at: '2025-11-12T13:20:00.000Z',
    },
  ];

  const demoMessages: WcMessage[] = [
    {
      id: 'msg-001',
      channel_type: 'student',
      target_id: 'std-bimo-01',
      sender_id: 'usr-guru-01',
      sender_name: 'Dra. Ratna Sari Dewi, M.Pd.',
      sender_role: 'Guru Wali',
      text: 'Selamat pagi Bapak Hendra dan Bimo. Terima kasih sudah meninjau target belajar semester ini. Mohon pastikan Bimo tetap beristirahat sebelum pukul 22.00 ya Pak.',
      created_at: '2025-11-20T08:10:00.000Z',
    },
    {
      id: 'msg-002',
      channel_type: 'student',
      target_id: 'std-bimo-01',
      sender_id: 'usr-ortu-01',
      sender_name: 'Hendra Setiawan, S.T.',
      sender_role: 'Orang Tua',
      text: 'Baik Bu Ratna, terima kasih atas perhatian dan pendampingannya. Kami di rumah juga sudah mulai membatasi jadwal latihan soal Bimo di malam hari.',
      created_at: '2025-11-20T09:05:00.000Z',
    },
    {
      id: 'msg-003',
      channel_type: 'account',
      target_id: 'usr-guru-01',
      sender_id: 'usr-admin-01',
      sender_name: 'Drs. Wahyu Pratama, M.Psi.',
      sender_role: 'Admin',
      text: 'Ibu Ratna, mohon rekap Lampiran A–D murid perwalian disiapkan sebelum supervisi BK hari Jumat pukul 13.00 WIB.',
      created_at: '2025-11-21T10:00:00.000Z',
    },
  ];

  const demoAnnouncements: WcAnnouncement[] = [
    {
      id: 'ann-001',
      judul: 'Pertemuan Konsultasi Orang Tua & Pemetaan Karir Kelas XI',
      isi: 'Mengundang seluruh orang tua/wali murid kelas XI untuk menghadiri sesi pemaparan sistem Guru Wali (Permendikdasmen No. 11/2025), evaluasi 5 aspek perkembangan semester ganjil, serta konsultasi rencana studi pasca-lulus bersama Guru Wali dan Tim BK.',
      tanggal: '2025-11-28',
      waktu: '08.30 - 11.30 WIB',
      lokasi: 'Aula Utama SMA Negeri 1 Jayakarta',
      kategori: 'Undangan Wali Murid',
      author_name: 'Drs. Wahyu Pratama, M.Psi.',
      foto_url: '/src/assets/images/poster_agenda_sekolah_1795497576721.jpg',
      created_at: '2025-11-20T07:00:00.000Z',
    },
    {
      id: 'ann-002',
      judul: 'Batas Akhir Pengisian Refleksi Diri & Pas Foto 4x6 Lampiran A',
      isi: 'Seluruh murid dampingan dimohon melengkapi biodata, pas foto 4x6 formal berseragam sekolah, dan 5 pertanyaan refleksi rencana pasca-lulus melalui menu Biodata & Rencana Lulus paling lambat akhir pekan ini.',
      tanggal: '2025-11-26',
      waktu: '16.00 WIB',
      lokasi: 'Portal WaliConnect Pro',
      kategori: 'Akademik & Perwalian',
      author_name: 'Dra. Ratna Sari Dewi, M.Pd.',
      created_at: '2025-11-21T08:00:00.000Z',
    },
  ];

  const batch = writeBatch(db);

  for (const s of demoStudents) {
    batch.set(doc(db, COLLECTIONS.students, s.id), sanitizeStudentForFirestore(s));
  }
  for (const u of demoUsers) {
    batch.set(doc(db, COLLECTIONS.users, u.id), sanitizeUserForFirestore(u));
  }
  for (const l of demoLogs) {
    batch.set(doc(db, COLLECTIONS.logs, l.id), sanitizeLogForFirestore(l));
  }
  for (const m of demoMessages) {
    batch.set(doc(db, COLLECTIONS.messages, m.id), sanitizeMessageForFirestore(m));
  }
  for (const a of demoAnnouncements) {
    batch.set(doc(db, COLLECTIONS.announcements, a.id), sanitizeAnnouncementForFirestore(a));
  }
  const [existingPrintSnap, existingAppSnap] = await Promise.all([
    getDoc(doc(db, COLLECTIONS.settings, 'print_config')),
    getDoc(doc(db, COLLECTIONS.settings, 'app_config')),
  ]);
  if (!existingPrintSnap.exists()) {
    const appData = existingAppSnap.exists()
      ? (existingAppSnap.data() as Partial<WcAppConfig>)
      : null;
    const customLogo =
      typeof appData?.app_logo === 'string' && appData.app_logo.trim()
        ? appData.app_logo.trim()
        : '';
    const customSchool =
      typeof appData?.school_name === 'string' && appData.school_name.trim()
        ? appData.school_name.trim()
        : '';
    batch.set(
      doc(db, COLLECTIONS.settings, 'print_config'),
      sanitizePrintConfigForFirestore({
        ...DEFAULT_PRINT_CONFIG,
        ...(customLogo ? { logo_kiri: customLogo, logo_kanan: customLogo } : {}),
        ...(customSchool ? { nama_sekolah: customSchool } : {}),
      })
    );
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, BASE_DATA_PATH);
  }
}

export const DEFAULT_APP_CONFIG: WcAppConfig = {
  app_name: 'WaliConnect Pro',
  app_subtitle: 'Sistem Guru Wali & Perwalian Sekolah Terpadu · Permendikdasmen No. 11/2025',
  app_logo: DEFAULT_LOGO_URL,
  school_name: 'SMA NEGERI 1 JAYAKARTA',
  sidebar_sop_title: 'SOP Guru Wali Resmi',
  sidebar_sop_desc:
    'Ekuivalensi beban kerja 2 JP / Minggu sesuai regulasi Permendikdasmen No. 11/2025.',
  allow_registration: true,
  allowed_register_roles: ['Orang Tua', 'Siswa'],
  show_quick_login: false,
  show_demo_seed: true,
  default_theme_mode: 'light',
  theme_accent: 'violet',
  login_bg_preset: 'indigo_dusk',
  ui_density: 'comfortable',
};

function sanitizeSafeId(val: unknown, fallbackPrefix: string): string {
  const raw = typeof val === 'string' ? val.trim() : '';
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 128);
  return cleaned.length > 0 ? cleaned : `${fallbackPrefix}-${Date.now()}`;
}

function clampStr(val: unknown, maxLen: number, fallback = ''): string {
  const raw = typeof val === 'string' ? val : val == null ? fallback : String(val);
  return raw.length > maxLen ? raw.slice(0, maxLen) : raw;
}

function clampReqStr(val: unknown, maxLen: number, fallback: string): string {
  const s = clampStr(val, maxLen).trim();
  return s.length > 0 ? s : fallback;
}

export function resolveLinkedStudentForUser(
  user: Pick<WcUser, 'role' | 'nip' | 'linked_student_id'> | null | undefined,
  students: WcStudent[]
): WcStudent | undefined {
  if (!user) return undefined;
  if (user.linked_student_id) {
    const direct = students.find((s) => s.id === user.linked_student_id);
    if (direct) return direct;
  }
  if (user.role === 'Siswa' && user.nip?.trim()) {
    const nipLower = user.nip.trim().toLowerCase();
    return students.find((s) => s.nis.trim().toLowerCase() === nipLower);
  }
  return undefined;
}

export function sanitizeUserForFirestore(u: WcUser): WcUser {
  const validRoles: WcUser['role'][] = ['Guru Wali', 'Orang Tua', 'Siswa', 'Admin'];
  const role: WcUser['role'] = validRoles.includes(u.role) ? u.role : 'Orang Tua';
  const linked = clampStr(u.linked_student_id, 128).trim();
  const jabatan = clampStr(u.jabatan, 160).trim();
  const foto = clampStr(u.foto_url, 600000).trim();
  const ttd = clampStr(u.ttd_url, 260000).trim();
  const createdAt = clampStr(u.created_at, 64).trim();
  return {
    id: sanitizeSafeId(u.id, 'usr'),
    nama: clampReqStr(u.nama, 160, 'Pengguna'),
    nip: clampReqStr(u.nip, 64, `id-${Date.now()}`),
    role,
    password: clampReqStr(u.password, 128, '123'),
    ...(linked ? { linked_student_id: linked } : {}),
    ...(jabatan ? { jabatan } : {}),
    ...(foto ? { foto_url: foto } : {}),
    ...(ttd ? { ttd_url: ttd } : {}),
    ...(createdAt ? { created_at: createdAt } : {}),
  };
}

export function findStudentSiswaAccount(st: WcStudent, users: WcUser[]): WcUser | undefined {
  const byLink = users.find((u) => u.role === 'Siswa' && u.linked_student_id === st.id);
  if (byLink) return byLink;
  const cleanNis = (st.nis || '').trim().toLowerCase();
  if (!cleanNis) return undefined;
  return users.find(
    (u) =>
      u.role === 'Siswa' &&
      !u.linked_student_id &&
      u.nip.trim().toLowerCase() === cleanNis
  );
}

export function findStudentByNisAndNisn(
  students: WcStudent[],
  nisInput: string,
  nisnInput: string
): WcStudent | undefined {
  const cleanNis = nisInput.trim().toLowerCase();
  const cleanNisn = nisnInput.trim();
  if (!cleanNis || !cleanNisn) return undefined;
  return students.find((s) => {
    const sNis = (s.nis || '').trim().toLowerCase();
    const sNisn = (s.nisn || '').trim();
    return Boolean(sNis) && Boolean(sNisn) && sNis === cleanNis && sNisn === cleanNisn;
  });
}

export function buildStudentNisNisnAccount(
  st: WcStudent,
  existingUser?: WcUser,
  existingUsers: WcUser[] = []
): WcUser {
  const cleanNis = (st.nis || '').trim();
  const cleanNisn = (st.nisn || '').trim();
  const baseId = sanitizeSafeId(`usr-siswa-${st.id}`, 'usr-siswa');
  const idCollision = existingUsers.some((u) => u.id === baseId && u.role !== 'Siswa');
  const resolvedId =
    existingUser?.id ||
    (idCollision ? sanitizeSafeId(`${baseId}-${Date.now().toString(36)}`, 'usr-siswa') : baseId);

  return sanitizeUserForFirestore({
    id: resolvedId,
    nama: (st.nama_lengkap || existingUser?.nama || 'Murid').trim(),
    nip: cleanNis,
    role: 'Siswa',
    password: cleanNisn,
    linked_student_id: st.id,
    jabatan:
      existingUser?.jabatan?.trim() ||
      (st.kelas?.trim() ? `Murid Kelas ${st.kelas.trim()}` : 'Peserta Didik'),
    ...(existingUser?.foto_url?.trim()
      ? { foto_url: existingUser.foto_url.trim() }
      : st.foto_url?.trim()
        ? { foto_url: st.foto_url.trim() }
        : {}),
    created_at: existingUser?.created_at || new Date().toISOString(),
  });
}

export interface StudentActivationSummary {
  createdCount: number;
  updatedCount: number;
  skippedMissing: number;
  skippedConflict: number;
  conflictNames: string[];
}

export async function activateStudentAccountsBatch(
  targetStudents: WcStudent[],
  existingUsers: WcUser[],
  options: { syncExisting?: boolean } = {}
): Promise<StudentActivationSummary> {
  const occupiedNips = new Map<string, string>();
  existingUsers.forEach((u) => {
    const k = (u.nip || '').trim().toLowerCase();
    if (k && !occupiedNips.has(k)) {
      occupiedNips.set(k, u.id);
    }
  });

  const toWrite: WcUser[] = [];
  let createdCount = 0;
  let updatedCount = 0;
  let skippedMissing = 0;
  let skippedConflict = 0;
  const conflictNames: string[] = [];

  for (const st of targetStudents) {
    const cleanNis = (st.nis || '').trim();
    const cleanNisn = (st.nisn || '').trim();
    if (!cleanNis || !cleanNisn) {
      skippedMissing += 1;
      continue;
    }

    const nisLower = cleanNis.toLowerCase();
    const existingSiswa = findStudentSiswaAccount(st, existingUsers);
    const occupantId = occupiedNips.get(nisLower);

    if (occupantId && (!existingSiswa || occupantId !== existingSiswa.id)) {
      skippedConflict += 1;
      conflictNames.push(st.nama_lengkap || cleanNis);
      continue;
    }

    if (existingSiswa) {
      if (!options.syncExisting) continue;
      const needsUpdate =
        existingSiswa.nip.trim() !== cleanNis ||
        existingSiswa.password !== cleanNisn ||
        existingSiswa.linked_student_id !== st.id ||
        existingSiswa.nama.trim() !== (st.nama_lengkap || '').trim();
      if (!needsUpdate) continue;

      const oldNisLower = existingSiswa.nip.trim().toLowerCase();
      if (oldNisLower && oldNisLower !== nisLower && occupiedNips.get(oldNisLower) === existingSiswa.id) {
        occupiedNips.delete(oldNisLower);
      }
      const nextUser = buildStudentNisNisnAccount(st, existingSiswa, existingUsers);
      occupiedNips.set(nisLower, nextUser.id);
      toWrite.push(nextUser);
      updatedCount += 1;
    } else {
      const nextUser = buildStudentNisNisnAccount(st, undefined, existingUsers);
      occupiedNips.set(nisLower, nextUser.id);
      toWrite.push(nextUser);
      createdCount += 1;
    }
  }

  for (let i = 0; i < toWrite.length; i += 400) {
    const chunk = toWrite.slice(i, i + 400);
    const batch = writeBatch(db);
    chunk.forEach((u) => {
      batch.set(doc(db, COLLECTIONS.users, u.id), u);
    });
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, COLLECTIONS.users);
    }
  }

  return {
    createdCount,
    updatedCount,
    skippedMissing,
    skippedConflict,
    conflictNames,
  };
}

export function sanitizeLogForFirestore(l: WcLog): WcLog {
  const validCategories: WcLog['kategori'][] = [
    'Akademik',
    'Karakter',
    'Sosial-Emosional',
    'Kedisiplinan',
    'Karir',
  ];
  const validStatuses: WcLog['status_kanban'][] = [
    'Dalam Proses',
    'Perlu Tindak Lanjut',
    'Selesai Tertangani',
  ];
  const kategori = validCategories.includes(l.kategori) ? l.kategori : 'Akademik';
  const status_kanban = validStatuses.includes(l.status_kanban)
    ? l.status_kanban
    : 'Dalam Proses';
  const sesiNum = Number(l.sesi_ke);
  const sesi_ke = Number.isFinite(sesiNum) && sesiNum >= 1 ? Math.round(sesiNum) : 1;
  const foto = clampStr(l.foto_url, 600000).trim();

  return {
    id: sanitizeSafeId(l.id, 'log'),
    student_id: clampReqStr(l.student_id, 128, 'unknown'),
    student_name: clampStr(l.student_name, 160, 'Murid'),
    tanggal: clampReqStr(l.tanggal, 32, new Date().toISOString().slice(0, 10)),
    sesi_ke,
    kategori,
    topik: clampReqStr(l.topik, 300, 'Pertemuan Perwalian'),
    uraian: clampStr(l.uraian, 4000),
    tindak_lanjut: clampStr(l.tindak_lanjut, 3000),
    status_kanban,
    author_name: clampStr(l.author_name, 160),
    author_role: clampStr(l.author_role, 64),
    ...(foto ? { foto_url: foto } : {}),
    created_at: clampStr(l.created_at, 64, new Date().toISOString()),
  };
}

export function sanitizeMessageForFirestore(m: WcMessage): WcMessage {
  const channel_type: WcMessage['channel_type'] =
    m.channel_type === 'account' ? 'account' : 'student';
  const foto = clampStr(m.foto_url, 600000).trim();
  const text = clampStr(m.text, 3000);
  const validRoles: UserRole[] = ['Guru Wali', 'Orang Tua', 'Siswa', 'Admin'];
  const senderRole = validRoles.includes(m.sender_role as UserRole)
    ? (m.sender_role as UserRole)
    : clampReqStr(m.sender_role, 64, 'Guru Wali');
  return {
    id: sanitizeSafeId(m.id, 'msg'),
    channel_type,
    target_id: clampReqStr(m.target_id, 128, 'unknown'),
    sender_id: clampReqStr(m.sender_id, 128, 'unknown'),
    sender_name: clampReqStr(m.sender_name, 160, 'Pengguna'),
    sender_role: senderRole,
    text,
    ...(foto ? { foto_url: foto } : {}),
    created_at: clampReqStr(m.created_at, 64, new Date().toISOString()),
  };
}

export function sanitizeAnnouncementForFirestore(a: WcAnnouncement): WcAnnouncement {
  const foto = clampStr(a.foto_url, 600000).trim();
  return {
    id: sanitizeSafeId(a.id, 'ann'),
    judul: clampReqStr(a.judul, 240, 'Pengumuman Sekolah'),
    isi: clampReqStr(a.isi, 4000, '-'),
    tanggal: clampReqStr(a.tanggal, 32, new Date().toISOString().slice(0, 10)),
    waktu: clampStr(a.waktu, 64),
    lokasi: clampStr(a.lokasi, 200),
    kategori: clampStr(a.kategori, 80),
    author_name: clampStr(a.author_name, 160),
    ...(foto ? { foto_url: foto } : {}),
    created_at: clampStr(a.created_at, 64, new Date().toISOString()),
  };
}

export function sanitizePrintConfigForFirestore(cfg: WcPrintConfig): WcPrintConfig {
  const finiteOr = (val: unknown, fallback: number): number => {
    const n = Number(val);
    return Number.isFinite(n) ? n : fallback;
  };
  const clampLogo = (val: unknown, fallback: number) =>
    Math.min(220, Math.max(24, Math.round(finiteOr(val, fallback))));
  const validTtdLayout = (val: unknown): WcPrintConfig['ttd_layout'] =>
    val === 'guru_kepsek' || val === 'stacked' ? val : 'kepsek_guru';
  const validTtdAlign = (val: unknown): WcPrintConfig['ttd_align'] =>
    val === 'center' || val === 'right' || val === 'justify' ? val : 'left';
  const cleanRows = (rows: unknown) =>
    Array.isArray(rows)
      ? rows.slice(0, 15).map((r, i) => {
          const item = (r && typeof r === 'object' ? r : {}) as Record<string, unknown>;
          return {
            id: clampReqStr(item.id, 64, `row-${i + 1}`),
            text: clampStr(item.text, 240),
            bold: Boolean(item.bold),
            underline: Boolean(item.underline),
            ...(item.spacerBefore ? { spacerBefore: true } : {}),
          };
        })
      : [];

  const cleanOrientations: WcPrintConfig['orientations'] = {
    sampul: cfg.orientations?.sampul === 'landscape' ? 'landscape' : 'portrait',
    sop: cfg.orientations?.sop === 'landscape' ? 'landscape' : 'portrait',
    lampiran_a: cfg.orientations?.lampiran_a === 'landscape' ? 'landscape' : 'portrait',
    lampiran_b: cfg.orientations?.lampiran_b === 'landscape' ? 'landscape' : 'portrait',
    lampiran_c: cfg.orientations?.lampiran_c === 'landscape' ? 'landscape' : 'portrait',
    lampiran_d: cfg.orientations?.lampiran_d === 'landscape' ? 'landscape' : 'portrait',
    lampiran_e: cfg.orientations?.lampiran_e === 'landscape' ? 'landscape' : 'portrait',
  };

  const validFonts: FontFamilyChoice[] = [
    'serif',
    'sans',
    'times',
    'tahoma',
    'verdana',
    'arial',
    'calibri',
    'georgia',
    'trebuchet',
  ];
  const sanitizeFont = (val: unknown, fallback: FontFamilyChoice): FontFamilyChoice =>
    validFonts.includes(val as FontFamilyChoice) ? (val as FontFamilyChoice) : fallback;

  const cleanSigTransform = (raw: unknown, defaultX = 0): SignatureImageTransform => {
    const obj = (raw && typeof raw === 'object' ? raw : {}) as Partial<SignatureImageTransform>;
    return {
      x: Math.min(650, Math.max(-650, Math.round(finiteOr(obj.x, defaultX)))),
      y: Math.min(600, Math.max(-600, Math.round(finiteOr(obj.y, 0)))),
      scale: Math.min(4.5, Math.max(0.2, Number(finiteOr(obj.scale, 1).toFixed(2)))),
    };
  };

  const result: WcPrintConfig = {
    tahun_ajaran: clampStr(cfg.tahun_ajaran, 64, DEFAULT_PRINT_CONFIG.tahun_ajaran),
    tempat_tanggal: clampStr(cfg.tempat_tanggal, 160, DEFAULT_PRINT_CONFIG.tempat_tanggal),
    kota_cetak: clampStr(cfg.kota_cetak, 100, DEFAULT_PRINT_CONFIG.kota_cetak || ''),
    tanggal_cetak_mode: cfg.tanggal_cetak_mode === 'manual' ? 'manual' : 'auto',
    ttd_kanan_mode: cfg.ttd_kanan_mode === 'manual' ? 'manual' : 'auto_user',
    ttd_kepsek_url: clampStr(cfg.ttd_kepsek_url, 260000).trim(),
    ttd_guru_url: clampStr(cfg.ttd_guru_url, 260000).trim(),
    stempel_kepsek_url: clampStr(cfg.stempel_kepsek_url, 260000).trim(),
    ttd_show_images: cfg.ttd_show_images !== false,
    ttd_show_kepsek: cfg.ttd_show_kepsek !== false,
    ttd_show_guru: cfg.ttd_show_guru !== false,
    ttd_show_stempel: cfg.ttd_show_stempel !== false,
    logo_kiri: clampStr(cfg.logo_kiri, 600000, DEFAULT_LOGO_URL),
    logo_kanan: clampStr(cfg.logo_kanan, 600000, DEFAULT_LOGO_URL),
    logo_kiri_size: clampLogo(cfg.logo_kiri_size, 64),
    logo_kanan_size: clampLogo(cfg.logo_kanan_size, 64),
    kop_lines: Array.isArray(cfg.kop_lines)
      ? cfg.kop_lines.slice(0, 10).map((line, i) => ({
          id: clampReqStr(line.id, 64, `kop-${i + 1}`),
          text: clampStr(line.text, 300),
          fontFamily: sanitizeFont(line.fontFamily, 'serif'),
          fontSize: Math.min(28, Math.max(6, finiteOr(line.fontSize, 11))),
          bold: Boolean(line.bold),
          italic: Boolean(line.italic),
          underline: Boolean(line.underline),
        }))
      : DEFAULT_PRINT_CONFIG.kop_lines,
    ttd_layout: validTtdLayout(cfg.ttd_layout),
    ttd_offset_x: finiteOr(cfg.ttd_offset_x, 0),
    ttd_left_offset_x: finiteOr(cfg.ttd_left_offset_x, 0),
    ttd_right_offset_x: finiteOr(cfg.ttd_right_offset_x, 0),
    ttd_spacer: Math.max(0, finiteOr(cfg.ttd_spacer, 48)),
    ttd_align: validTtdAlign(cfg.ttd_align),
    ttd_left_rows: cleanRows(cfg.ttd_left_rows),
    ttd_right_rows: cleanRows(cfg.ttd_right_rows),
    ttd_kepsek_transform: cleanSigTransform(cfg.ttd_kepsek_transform),
    ttd_guru_transform: cleanSigTransform(cfg.ttd_guru_transform),
    stempel_kepsek_transform: cleanSigTransform(cfg.stempel_kepsek_transform, -28),
    nama_sekolah: clampStr(cfg.nama_sekolah, 200, DEFAULT_PRINT_CONFIG.nama_sekolah),
    nama_guru_wali: clampStr(cfg.nama_guru_wali, 160),
    nip_guru_wali: clampStr(cfg.nip_guru_wali, 64),
    nama_kepsek: clampStr(cfg.nama_kepsek, 160),
    nip_kepsek: clampStr(cfg.nip_kepsek, 64),
    orientations: cleanOrientations,
    doc_font: sanitizeFont(cfg.doc_font, 'times'),
  };

  if (cfg.ttd_landscape && typeof cfg.ttd_landscape === 'object') {
    result.ttd_landscape = {
      ttd_layout: validTtdLayout(cfg.ttd_landscape.ttd_layout),
      ttd_offset_x: finiteOr(cfg.ttd_landscape.ttd_offset_x, 0),
      ttd_left_offset_x: finiteOr(cfg.ttd_landscape.ttd_left_offset_x, 0),
      ttd_right_offset_x: finiteOr(cfg.ttd_landscape.ttd_right_offset_x, 0),
      ttd_spacer: Math.max(0, finiteOr(cfg.ttd_landscape.ttd_spacer, 44)),
      ttd_align: validTtdAlign(cfg.ttd_landscape.ttd_align),
      ttd_left_rows: cleanRows(cfg.ttd_landscape.ttd_left_rows),
      ttd_right_rows: cleanRows(cfg.ttd_landscape.ttd_right_rows),
      ttd_kepsek_transform: cleanSigTransform(cfg.ttd_landscape.ttd_kepsek_transform),
      ttd_guru_transform: cleanSigTransform(cfg.ttd_landscape.ttd_guru_transform),
      stempel_kepsek_transform: cleanSigTransform(cfg.ttd_landscape.stempel_kepsek_transform, -28),
    };
  }

  const validCoverFonts: CoverFontChoice[] = [
    'rounded',
    'nunito',
    'jakarta',
    'times',
    'arial',
    'georgia',
    'calibri',
  ];
  const sanitizeHex = (val: unknown, fallback: string): string => {
    const s = typeof val === 'string' ? val.trim() : '';
    return /^#[0-9a-fA-F]{3,8}$/.test(s) ? s : fallback;
  };
  const rawCover = (cfg.cover_config && typeof cfg.cover_config === 'object'
    ? cfg.cover_config
    : DEFAULT_COVER_CONFIG) as Partial<CoverConfig>;

  const cleanElements = normalizeCoverElementsMap(rawCover.elements);

  result.cover_config = {
    style: rawCover.style === 'classic_formal' ? 'classic_formal' : 'modern_ornament',
    font_family: validCoverFonts.includes(rawCover.font_family as CoverFontChoice)
      ? (rawCover.font_family as CoverFontChoice)
      : DEFAULT_COVER_CONFIG.font_family,
    show_logos: rawCover.show_logos !== undefined ? Boolean(rawCover.show_logos) : DEFAULT_COVER_CONFIG.show_logos,
    logo_layout:
      rawCover.logo_layout === 'left_only' || rawCover.logo_layout === 'right_only'
        ? rawCover.logo_layout
        : 'dual_center',
    logo_size: Math.min(180, Math.max(36, Math.round(finiteOr(rawCover.logo_size, DEFAULT_COVER_CONFIG.logo_size)))),
    logo_gap: Math.min(80, Math.max(4, Math.round(finiteOr(rawCover.logo_gap, DEFAULT_COVER_CONFIG.logo_gap)))),
    title_top: clampStr(rawCover.title_top, 120, DEFAULT_COVER_CONFIG.title_top),
    title_top_size: Math.min(60, Math.max(12, Math.round(finiteOr(rawCover.title_top_size, DEFAULT_COVER_CONFIG.title_top_size)))),
    title_main: clampStr(rawCover.title_main, 120, DEFAULT_COVER_CONFIG.title_main),
    title_main_size: Math.min(72, Math.max(16, Math.round(finiteOr(rawCover.title_main_size, DEFAULT_COVER_CONFIG.title_main_size)))),
    title_color: sanitizeHex(rawCover.title_color, DEFAULT_COVER_CONFIG.title_color),
    show_divider: rawCover.show_divider !== undefined ? Boolean(rawCover.show_divider) : DEFAULT_COVER_CONFIG.show_divider,
    divider_width: Math.min(540, Math.max(30, Math.round(finiteOr(rawCover.divider_width, DEFAULT_COVER_CONFIG.divider_width)))),
    divider_height: Math.min(14, Math.max(2, Math.round(finiteOr(rawCover.divider_height, DEFAULT_COVER_CONFIG.divider_height ?? 5)))),
    accent_color: sanitizeHex(rawCover.accent_color, DEFAULT_COVER_CONFIG.accent_color),
    secondary_color: sanitizeHex(rawCover.secondary_color, DEFAULT_COVER_CONFIG.secondary_color),
    subtitle_line1: clampStr(rawCover.subtitle_line1, 200, DEFAULT_COVER_CONFIG.subtitle_line1),
    subtitle_size: Math.min(32, Math.max(9, Math.round(finiteOr(rawCover.subtitle_size, DEFAULT_COVER_CONFIG.subtitle_size)))),
    year_mode: rawCover.year_mode === 'manual' ? 'manual' : 'auto',
    year_text: clampStr(rawCover.year_text, 120, DEFAULT_COVER_CONFIG.year_text),
    year_size: Math.min(32, Math.max(9, Math.round(finiteOr(rawCover.year_size, DEFAULT_COVER_CONFIG.year_size)))),
    badge_mode:
      rawCover.badge_mode === 'manual' || rawCover.badge_mode === 'hidden'
        ? rawCover.badge_mode
        : 'auto_user',
    badge_text: clampStr(rawCover.badge_text, 160, DEFAULT_COVER_CONFIG.badge_text),
    badge_subtext: clampStr(rawCover.badge_subtext, 160, DEFAULT_COVER_CONFIG.badge_subtext),
    badge_bg_color: sanitizeHex(rawCover.badge_bg_color, DEFAULT_COVER_CONFIG.badge_bg_color),
    badge_text_color: sanitizeHex(rawCover.badge_text_color, DEFAULT_COVER_CONFIG.badge_text_color),
    badge_size: Math.min(32, Math.max(10, Math.round(finiteOr(rawCover.badge_size, DEFAULT_COVER_CONFIG.badge_size)))),
    badge_width: Math.min(96, Math.max(25, Math.round(finiteOr(rawCover.badge_width, DEFAULT_COVER_CONFIG.badge_width ?? 76)))),
    show_student_meta: Boolean(rawCover.show_student_meta),
    show_decorations:
      rawCover.show_decorations !== undefined
        ? Boolean(rawCover.show_decorations)
        : DEFAULT_COVER_CONFIG.show_decorations,
    footer_mode: rawCover.footer_mode === 'manual' ? 'manual' : 'from_kop',
    footer_lines: Array.isArray(rawCover.footer_lines)
      ? rawCover.footer_lines.slice(0, 10).map((l) => clampStr(l, 240))
      : DEFAULT_COVER_CONFIG.footer_lines,
    footer_size: Math.min(20, Math.max(7, Math.round(finiteOr(rawCover.footer_size, DEFAULT_COVER_CONFIG.footer_size)))),
    footer_width: Math.min(96, Math.max(30, Math.round(finiteOr(rawCover.footer_width, DEFAULT_COVER_CONFIG.footer_width ?? 86)))),
    top_padding_mm: Math.min(50, Math.max(6, Math.round(finiteOr(rawCover.top_padding_mm, DEFAULT_COVER_CONFIG.top_padding_mm)))),
    elements: cleanElements,
  };

  const cleanTableStyles = sanitizeTableStyles(cfg.table_styles);
  if (cleanTableStyles) {
    result.table_styles = cleanTableStyles;
  }

  return result;
}

export function sanitizeAppConfigForFirestore(config: WcAppConfig): Record<string, unknown> {
  const validRoles: WcUser['role'][] = ['Guru Wali', 'Orang Tua', 'Siswa', 'Admin'];
  const validAccents = ['blue', 'indigo', 'emerald', 'teal', 'violet', 'rose', 'amber', 'slate'];
  const validBgPresets = ['ice_blue', 'emerald_mint', 'indigo_dusk', 'warm_slate'];

  const allowedRoles = Array.isArray(config.allowed_register_roles)
    ? Array.from(new Set(config.allowed_register_roles.filter((r) => validRoles.includes(r)))).slice(
        0,
        4
      )
    : DEFAULT_APP_CONFIG.allowed_register_roles;

  const payload: Record<string, unknown> = {
    app_name: clampReqStr(config.app_name, 120, DEFAULT_APP_CONFIG.app_name),
    app_subtitle: clampStr(config.app_subtitle, 300, DEFAULT_APP_CONFIG.app_subtitle),
    app_logo: clampStr(config.app_logo, 600000, DEFAULT_LOGO_URL),
    school_name: clampStr(config.school_name, 200, DEFAULT_APP_CONFIG.school_name),
    sidebar_sop_title: clampStr(config.sidebar_sop_title, 120, DEFAULT_APP_CONFIG.sidebar_sop_title),
    sidebar_sop_desc: clampStr(config.sidebar_sop_desc, 400, DEFAULT_APP_CONFIG.sidebar_sop_desc),
    allow_registration: Boolean(config.allow_registration),
    allowed_register_roles: allowedRoles.length > 0 ? allowedRoles : ['Orang Tua', 'Siswa'],
    show_quick_login: Boolean(config.show_quick_login),
    show_demo_seed: Boolean(config.show_demo_seed),
    default_theme_mode: config.default_theme_mode === 'dark' ? 'dark' : 'light',
    theme_accent: validAccents.includes(config.theme_accent) ? config.theme_accent : 'blue',
    login_bg_preset: validBgPresets.includes(config.login_bg_preset)
      ? config.login_bg_preset
      : 'ice_blue',
    ui_density: config.ui_density === 'compact' ? 'compact' : 'comfortable',
    updated_at: new Date().toISOString(),
  };

  if (typeof config.school_place_name === 'string' && config.school_place_name.trim()) {
    payload.school_place_name = clampStr(config.school_place_name.trim(), 200);
  }
  if (typeof config.school_address === 'string' && config.school_address.trim()) {
    payload.school_address = clampStr(config.school_address.trim(), 400);
  }
  if (
    typeof config.school_lat === 'number' &&
    Number.isFinite(config.school_lat) &&
    config.school_lat >= -90 &&
    config.school_lat <= 90
  ) {
    payload.school_lat = config.school_lat;
  }
  if (
    typeof config.school_lng === 'number' &&
    Number.isFinite(config.school_lng) &&
    config.school_lng >= -180 &&
    config.school_lng <= 180
  ) {
    payload.school_lng = config.school_lng;
  }

  return payload;
}

export async function savePrintConfig(config: WcPrintConfig): Promise<void> {
  try {
    await setDoc(
      doc(db, COLLECTIONS.settings, 'print_config'),
      sanitizePrintConfigForFirestore(config)
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${COLLECTIONS.settings}/print_config`);
  }
}

export async function saveAppConfig(config: WcAppConfig): Promise<void> {
  try {
    await setDoc(
      doc(db, COLLECTIONS.settings, 'app_config'),
      sanitizeAppConfigForFirestore(config)
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${COLLECTIONS.settings}/app_config`);
  }
}

export function sanitizeStudentForFirestore(st: WcStudent): WcStudent {
  const str = (val: unknown, maxLen: number, fallback = ''): string => {
    const raw = typeof val === 'string' ? val : val == null ? fallback : String(val);
    return raw.length > maxLen ? raw.slice(0, maxLen) : raw;
  };
  const reqStr = (val: unknown, maxLen: number, fallback: string): string => {
    const s = str(val, maxLen).trim();
    return s.length > 0 ? s : fallback;
  };

  const jkRaw = str(st.jenis_kelamin, 16).trim().toUpperCase();
  const jenis_kelamin: 'L' | 'P' = jkRaw.startsWith('P') ? 'P' : 'L';

  const rencanaRaw = str(st.rencana_lulus, 32).trim();
  const rencana_lulus: 'Kuliah' | 'Bekerja' | 'Gap-year' | '' =
    rencanaRaw === 'Kuliah' || rencanaRaw === 'Bekerja' || rencanaRaw === 'Gap-year'
      ? rencanaRaw
      : '';

  const kehadiran = Array.isArray(st.kehadiran)
    ? st.kehadiran.slice(0, 20).map((v) => Boolean(v))
    : [false, false, false, false, false, false, false, false, false];

  const baseBk = createEmptyBkDetail();
  const rawBk = (st.bk_detail && typeof st.bk_detail === 'object' ? st.bk_detail : {}) as Record<string, unknown>;
  const bk_detail: BkDetail = { ...baseBk };
  (Object.keys(baseBk) as (keyof BkDetail)[]).forEach((k) => {
    bk_detail[k] = str(rawBk[k], 2000, baseBk[k]);
  });

  const baseInduk = createEmptyPerwalianInduk();
  const rawInduk = (st.perwalian_induk && typeof st.perwalian_induk === 'object'
    ? st.perwalian_induk
    : {}) as Record<string, unknown>;
  const perwalian_induk: PerwalianIndukData = { ...baseInduk };
  (Object.keys(baseInduk) as (keyof PerwalianIndukData)[]).forEach((k) => {
    perwalian_induk[k] = str(rawInduk[k], 1000, baseInduk[k]);
  });

  const rawPerk = (st.perkembangan && typeof st.perkembangan === 'object'
    ? st.perkembangan
    : {}) as Partial<WcStudent['perkembangan']>;

  const sanitizeScoresMap = (raw: unknown): Record<string, number> | undefined => {
    if (!raw || typeof raw !== 'object') return undefined;
    const obj = raw as Record<string, unknown>;
    const clean: Record<string, number> = {};
    let count = 0;
    for (const k of ['akademik', 'karakter', 'sosial_emosional', 'kedisiplinan', 'potensi_minat']) {
      const n = typeof obj[k] === 'number' ? obj[k] : Number(obj[k]);
      if (obj[k] !== '' && obj[k] !== null && obj[k] !== undefined && Number.isFinite(n)) {
        clean[k] = Math.max(0, Math.min(100, Math.round(n)));
        count += 1;
      }
    }
    return count > 0 ? clean : undefined;
  };

  const sanitizedTopScores = sanitizeScoresMap(rawPerk.scores);
  const sanitizedByPeriode =
    rawPerk.by_periode && typeof rawPerk.by_periode === 'object'
      ? Object.fromEntries(
          Object.entries(rawPerk.by_periode).map(([pKey, pVal]) => {
            const snap = (pVal && typeof pVal === 'object' ? pVal : {}) as Record<string, unknown>;
            const snapScores = sanitizeScoresMap(snap.scores);
            return [
              pKey,
              {
                akademik: str(snap.akademik, 3000),
                karakter: str(snap.karakter, 3000),
                sosial_emosional: str(snap.sosial_emosional, 3000),
                kedisiplinan: str(snap.kedisiplinan, 3000),
                potensi_minat: str(snap.potensi_minat, 3000),
                ...(snapScores ? { scores: snapScores } : {}),
                ...(snap.updated_at ? { updated_at: str(snap.updated_at, 64) } : {}),
              },
            ];
          })
        )
      : undefined;

  return {
    id: reqStr(st.id, 128, `std-${Date.now()}`),
    nama_lengkap: reqStr(st.nama_lengkap, 160, 'Murid'),
    nama_panggilan: str(st.nama_panggilan, 120),
    jenis_kelamin,
    kelas: reqStr(st.kelas, 64, 'XI'),
    no_absen: str(st.no_absen, 64),
    nis: reqStr(st.nis, 64, '000000'),
    nisn: str(st.nisn, 64),
    tempat_lahir: str(st.tempat_lahir, 100),
    tanggal_lahir: str(st.tanggal_lahir, 64),
    ttl: str(st.ttl, 160),
    whatsapp: str(st.whatsapp, 120),
    email: str(st.email, 200),
    alamat: str(st.alamat, 1000),
    agama: str(st.agama, 64),
    hobi: str(st.hobi, 500),
    status_siswa: str(st.status_siswa, 64),
    guru_wali_id: str(st.guru_wali_id, 128),
    guru_wali_nama: str(st.guru_wali_nama, 160),
    wali_kelas: str(st.wali_kelas, 160),
    guru_bk: str(st.guru_bk, 160),
    nama_ayah: str(st.nama_ayah, 160),
    pekerjaan_ayah: str(st.pekerjaan_ayah, 160),
    nama_ibu: str(st.nama_ibu, 160),
    pekerjaan_ibu: str(st.pekerjaan_ibu, 160),
    alamat_ortu: str(st.alamat_ortu, 1000),
    kontak_ortu: str(st.kontak_ortu, 128),
    deskripsi_diri: str(st.deskripsi_diri, 2000),
    rencana_lulus,
    prodi_pilihan: str(st.prodi_pilihan, 400),
    langkah_pencapaian: str(st.langkah_pencapaian, 3000),
    catatan_khusus: str(st.catatan_khusus, 2000),
    foto_url: str(st.foto_url, 600000),
    kehadiran,
    perkembangan: {
      akademik: str(rawPerk.akademik, 3000),
      karakter: str(rawPerk.karakter, 3000),
      sosial_emosional: str(rawPerk.sosial_emosional, 3000),
      kedisiplinan: str(rawPerk.kedisiplinan, 3000),
      potensi_minat: str(rawPerk.potensi_minat, 3000),
      ...(sanitizedTopScores ? { scores: sanitizedTopScores } : {}),
      periode: rawPerk.periode || '3 Bulan',
      ...(sanitizedByPeriode ? { by_periode: sanitizedByPeriode } : {}),
      updated_at: str(rawPerk.updated_at, 64, new Date().toISOString()),
    },
    bk_detail,
    perwalian_induk,
    data_locked: Boolean(st.data_locked),
    data_locked_at: str(st.data_locked_at, 64),
    data_locked_by: str(st.data_locked_by, 160),
    updated_at: str(st.updated_at, 64, new Date().toISOString()),
  };
}


