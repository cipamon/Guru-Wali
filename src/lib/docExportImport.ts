import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import JSZip from 'jszip';
import {
  AlignmentType,
  BorderStyle,
  convertMillimetersToTwip,
  Document,
  HeightRule,
  HorizontalPositionRelativeFrom,
  ImageRun,
  Packer,
  PageOrientation,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  TextWrappingType,
  VerticalAlign,
  VerticalPositionRelativeFrom,
  WidthType,
} from 'docx';
import { calcAttendancePct, getImageCandidateUrls, normalizeExternalImageUrl } from './imageUtils';
import {
  EVALUASI_PERIODES,
  getSnapshotForPeriode,
  normalizeEvaluasiPeriode,
} from './aspectPeriods';
import {
  createEmptyPerwalianInduk,
  createEmptyStudent,
  resolveCoverDetails,
  resolveStudentInduk,
} from './firebase';
import {
  buildDapodikSyncPlan,
  formatTempatLahirTitleCase,
  isDapodikAoa,
  parseDapodikAoa,
} from './dapodikImport';
import { resolveTableStyle } from './tableStyles';
import type {
  CoverElementKey,
  CoverElementTransform,
  EvaluasiPeriode,
  KopLine,
  PaperOrientation,
  PrintDocumentType,
  PrintTableId,
  SheetKey,
  SignatureImageTransform,
  SignatureRow,
  SignatureSettings,
  TableStyleConfig,
  WcLog,
  WcPrintConfig,
  WcStudent,
  WcUser,
} from '../types/waliconnect';

// ---------- Shared Download & Signature Helpers ----------

const SHORT_MONTHS_ID_EXPORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

function formatShortIdDateExport(iso?: string): string {
  if (!iso) return '-';
  const d = new Date(`${iso}T09:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return `${String(d.getDate()).padStart(2, '0')} ${SHORT_MONTHS_ID_EXPORT[d.getMonth()]} ${d.getFullYear()}`;
}

function isActivityPhotoUrl(
  url?: string,
  studentFotoUrl?: string,
  students?: WcStudent[]
): boolean {
  const clean = (url || '').trim();
  if (!clean || clean === '-') return false;
  if (/pas_foto_siswa/i.test(clean)) return false;
  if (studentFotoUrl && clean === studentFotoUrl.trim()) return false;
  if (students && students.some((s) => (s.foto_url || '').trim() === clean)) return false;
  return true;
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function resolveTempatTanggalLahir(st: WcStudent): { tempat: string; tanggal: string } {
  let tempat = (st.tempat_lahir || '').trim();
  let tanggal = (st.tanggal_lahir || '').trim();
  if ((!tempat || !tanggal) && st.ttl?.trim()) {
    const raw = st.ttl.trim();
    const commaIdx = raw.indexOf(',');
    if (commaIdx >= 0) {
      if (!tempat) tempat = raw.slice(0, commaIdx).trim();
      if (!tanggal) tanggal = raw.slice(commaIdx + 1).trim();
    } else if (!tempat) {
      tempat = raw;
    }
  }
  return { tempat, tanggal };
}

export function buildLampiranAData(st: WcStudent, schoolName?: string) {
  const { tempat, tanggal } = resolveTempatTanggalLahir(st);
  const ind = resolveStudentInduk(st);
  const jkDisplay =
    st.jenis_kelamin === 'P' ? 'Perempuan (P)' : st.jenis_kelamin === 'L' ? 'Laki-Laki (L)' : '-';
  const alamatDisplay =
    (st.alamat || '').trim() || (ind.alamat_domisili || '').trim() || (ind.alamat_kk || '').trim();
  const alamatOrtuDisplay =
    (st.alamat_ortu || '').trim() || (ind.alamat_kk || '').trim() || alamatDisplay;
  const kontakOrtuDisplay =
    (st.kontak_ortu || '').trim() || (ind.hp_ayah || '').trim() || (ind.hp_ibu || '').trim();
  const hobiDisplay = (st.hobi || '').trim() || (ind.hobi_bakat || '').trim();
  const schoolDisplay = (schoolName || '').trim() || 'Sekolah';

  const identityRows: [string, string][] = [
    ['Nama Lengkap', st.nama_lengkap || '-'],
    ['Nama Panggilan', st.nama_panggilan || '-'],
    ['Jenis Kelamin (L/P)', jkDisplay],
    ['Kelas', st.kelas || '-'],
    ['NIS', st.nis || '-'],
    ['NISN', st.nisn || '-'],
    ['Tempat Lahir', tempat || '-'],
    ['Tanggal Lahir', tanggal || '-'],
    ['Nomor WhatsApp', st.whatsapp || '-'],
    ['Email Aktif', st.email || '-'],
    ['Alamat', alamatDisplay || '-'],
    ['Agama', st.agama || '-'],
    ['Hobi', hobiDisplay || '-'],
    ['Nama Ayah', st.nama_ayah || '-'],
    ['Nama Ibu', st.nama_ibu || '-'],
    ['Pekerjaan Ayah', st.pekerjaan_ayah || '-'],
    ['Pekerjaan Ibu', st.pekerjaan_ibu || '-'],
    ['Alamat Orang Tua', alamatOrtuDisplay || '-'],
    ['Nomor Kontak Orang Tua', kontakOrtuDisplay || '-'],
  ];

  return {
    identityRows,
    schoolDisplay,
    deskripsiPrompt: `Jelaskan tentang diri Anda dan apa yang akan Anda lakukan setelah lulus dari ${schoolDisplay}!`,
    langkahPrompt: 'Jelaskan langkah yang harus Anda lakukan untuk mencapainya!',
    deskripsiDiri: (st.deskripsi_diri || '').trim(),
    langkahPencapaian: (st.langkah_pencapaian || '').trim(),
    rencanaLulus: st.rencana_lulus || '',
    prodiPilihan: (st.prodi_pilihan || '').trim(),
    catatanKhusus: (st.catatan_khusus || '').trim(),
  };
}

export interface SopTextRun {
  text: string;
  bold?: boolean;
}

export function resolveJenjangSekolah(schoolName?: string): string {
  const s = (schoolName || '').toUpperCase();
  if (/\bSMK\b|SMKN|SMKS|SEKOLAH MENENGAH KEJURUAN/.test(s)) return 'SMK';
  if (/\bSMP\b|SMPN|SMPS|\bMTS\b|MTSN|SEKOLAH MENENGAH PERTAMA/.test(s)) return 'SMP';
  if (/\bSD\b|SDN|SDS|\bMI\b|MIN|SEKOLAH DASAR/.test(s)) return 'SD';
  if (/\bMA\b|MAN|MAS|MADRASAH ALIYAH/.test(s)) return 'MA';
  if (/\bSLB\b/.test(s)) return 'SLB';
  return 'SMA';
}

export function buildSopGuruWaliData(schoolName?: string, tahunAjaran?: string) {
  const schoolDisplay = (schoolName || '').trim() || 'Sekolah';
  const jenjang = resolveJenjangSekolah(schoolDisplay);
  const tahunDisplay = (tahunAjaran || '').trim() || '2026/2027';

  return {
    titleLines: ['STANDAR OPERASIONAL PROSEDUR (SOP)', 'GURU WALI'] as const,
    metaRows: [
      ['Satuan Pendidikan', schoolDisplay],
      ['Jenjang', jenjang],
      ['Tahun Ajaran', tahunDisplay],
    ] as [string, string][],
    dasarHukumIntro:
      'Permendikdasmen No. 11 Tahun 2025 (tentang pemenuhan beban kerja guru) menetapkan peran dan kewajiban Guru Wali di sekolah, dengan ketentuan dalam Pasal 9, 14, 17, dan 18 sebagai berikut:',
    dasarHukumItems: [
      'Pasal 9 ayat (1–5): Penugasan dan ruang lingkup tugas Guru Wali.',
      'Pasal 14: Ekuivalensi tugas Guru Wali setara 2 JP per minggu.',
      'Pasal 17 dan 18: Penetapan, pelaksanaan, dan penghitungan beban kerja.',
    ],
    pengertianText:
      'Guru Wali adalah guru mata pelajaran yang diberi tugas mendampingi perkembangan akademik, karakter, keterampilan, dan kompetensi murid dari saat masuk hingga lulus pada satuan pendidikan yang sama.',
    tujuanIntro: 'Adapun tujuan Guru Wali yaitu:',
    tujuanItems: [
      'Menjamin pelaksanaan pendampingan murid secara menyeluruh dan berkesinambungan.',
      'Meningkatkan keterlibatan guru dalam pendidikan karakter dan pengembangan potensi murid.',
      'Memberikan dukungan sistematis terhadap pertumbuhan akademik dan non-akademik murid.',
    ],
    ruangLingkupIntro: 'Berdasarkan Pasal 9 ayat (2), Guru Wali melaksanakan tugas sebagai berikut:',
    ruangLingkupTable: [
      ['Pendamping Akademik', 'Memantau dan membantu capaian belajar murid.'],
      [
        'Pengembangan Karakter',
        'Mendorong tumbuhnya sikap integritas, tanggung jawab, dan disiplin.',
      ],
      ['Pendamping Pendidikan', 'Mendampingi murid sepanjang jenjang pendidikan.'],
      ['Penghubung Komunikasi', 'Menjembatani murid, guru, dan orang tua.'],
      [
        'Mediator & Koordinator',
        'Mengatasi isu murid, menyampaikan informasi, serta memfasilitasi komunikasi dengan orang tua.',
      ],
      [
        'Beban Kerja',
        'Tugas diakui setara 2 jam tatap muka per minggu, bagian dari 37,5 jam kerja.',
      ],
    ] as [string, string][],
    tugasPokokItems: [
      [
        { text: 'Pendampingan akademik: ', bold: true },
        { text: 'aktif memantau capaian belajar murid serta membantu mengatasi kendala akademik.' },
      ],
      [
        { text: 'Pengembangan kompetensi, keterampilan, dan karakter: ', bold: true },
        { text: 'membimbing murid sesuai kebutuhan dan potensinya.' },
      ],
      [
        { text: 'Pendampingan sepanjang pendidikan: ', bold: true },
        {
          text: 'mendampingi murid sejak awal masuk hingga mereka menyelesaikan jenjang pendidikan di satuan yang sama.',
        },
      ],
      [
        { text: 'Fungsi penghubung: ', bold: true },
        { text: 'menjadi jembatan antara murid, guru mata pelajaran, guru BK, dan orang tua/wali murid.' },
      ],
    ] as SopTextRun[][],
    fungsiItems: [
      [
        { text: 'Pendamping pembelajaran: ', bold: true },
        { text: 'memastikan tujuan akademik tercapai.' },
      ],
      [
        { text: 'Pembimbing karakter dan keterampilan sosial: ', bold: true },
        { text: 'sesuai dengan Profil Pelajar Pancasila.' },
      ],
      [
        { text: 'Mediator: ', bold: true },
        { text: 'membantu menyelesaikan berbagai persoalan murid.' },
      ],
      [
        { text: 'Koordinator informasi: ', bold: true },
        { text: 'tentang kegiatan sekolah, pengembangan diri, dan layanan BK.' },
      ],
      [
        { text: 'Fasilitator komunikasi ', bold: true },
        { text: 'antara sekolah dan orang tua/wali murid.' },
      ],
    ] as SopTextRun[][],
    kolaborasiIntro: 'Guru Wali bekerja sama dengan berbagai pihak internal sekolah:',
    kolaborasiItems: [
      [
        { text: 'Guru BK', bold: true },
        { text: ', guru mata pelajaran, dan wali kelas.' },
      ],
      [
        { text: 'Kepala Sekolah', bold: true },
        { text: ' serta tenaga kependidikan lainnya.' },
      ],
      [
        {
          text: 'Tujuan kolaborasi ini adalah untuk memantau dan mendukung perkembangan murid secara menyeluruh.',
        },
      ],
    ] as SopTextRun[][],
    bebanKerjaItems: [
      [
        { text: 'Tugas Guru Wali ' },
        { text: 'setara dengan 2 jam tatap muka per minggu', bold: true },
        { text: ' (Pasal 14 dan Lampiran Permendikdasmen No. 11 Tahun 2025).' },
      ],
      [
        { text: 'Kegiatan pendampingan yang dilaksanakan oleh Guru Wali dihitung ekuivalen 2 jam ' },
        { text: 'tatap muka per minggu', bold: true },
        { text: '.' },
      ],
      [
        { text: 'Ini menjadi bagian dari pemenuhan beban kerja guru yaitu ' },
        { text: '37 jam 30 menit per minggu', bold: true },
        { text: ', sesuai ketentuan dalam Permendikdasmen No. 11 Tahun 2025.' },
      ],
    ] as SopTextRun[][],
    penunjukanItems: [
      'Dilakukan oleh Kepala Sekolah (Pasal 18 ayat 1).',
      'Berdasarkan rasio jumlah murid dengan jumlah guru mata pelajaran (Pasal 18 ayat 2).',
    ],
    prosedurTable: [
      [
        '1',
        'Identifikasi murid dampingan',
        'Memahami latar belakang, potensi, dan tantangan murid',
        'Awal tahun ajaran',
      ],
      [
        '2',
        'Penyusunan dan pelaksanaan rencana pendampingan',
        'Disesuaikan dengan kebutuhan murid',
        'Per semester',
      ],
      [
        '3',
        'Pertemuan berkala dengan murid',
        'Secara individual atau kelompok kecil',
        '2x per bulan',
      ],
      [
        '4',
        'Kolaborasi dengan guru BK & wali kelas',
        'Untuk tindak lanjut masalah tertentu',
        'Sesuai kebutuhan',
      ],
      [
        '5',
        'Pelaporan perkembangan murid',
        'Secara berkala (bulanan/semester)',
        'Setiap akhir bulan atau semester',
      ],
      [
        '6',
        'Dokumentasi dan refleksi',
        'Catatan kemajuan, hambatan, dan rekomendasi',
        'Berkelanjutan',
      ],
    ] as [string, string, string, string][],
    evaluasiIntro: 'Guru Wali menyusun laporan singkat setiap semester berisi:',
    evaluasiSubItems: [
      'Rekap pertemuan dan kegiatan',
      'Catatan perkembangan murid',
      'Rekomendasi tindak lanjut',
    ],
    evaluasiOutro: 'Laporan dikumpulkan ke Wakil Kepala Sekolah bidang Kesiswaan atau Kurikulum.',
    penutupPara1:
      'SOP ini menjadi acuan pelaksanaan tugas Guru Wali untuk memastikan pendampingan murid berjalan sistematis, profesional, dan berdampak pada perkembangan murid secara utuh.',
    penutupPara2:
      'Guru Wali menurut Permendikdasmen No. 11/2025 bukan sekadar jabatan administratif. Mereka memiliki peran strategis dalam:',
    penutupBullets: [
      [
        { text: 'Membangun ' },
        { text: 'akademik dan karakter murid', bold: true },
        { text: '.' },
      ],
      [
        { text: 'Menjaga kesinambungan pendampingan', bold: true },
        { text: ' sepanjang masa pendidikan.' },
      ],
      [
        { text: 'Menghubungkan dan memfasilitasi', bold: true },
        { text: ' komunikasi antara sekolah, murid, serta orang tua.' },
      ],
    ] as SopTextRun[][],
    penutupClosing: [
      { text: 'Dan yang penting, tugas ini diakui secara resmi dalam penghitungannya sebagai bagian dari ' },
      { text: 'beban kerja wajib guru', bold: true },
      { text: '.' },
    ] as SopTextRun[],
  };
}

export function getSignatureForOrientation(
  config: WcPrintConfig,
  orientation: PaperOrientation
): SignatureSettings {
  if (orientation === 'landscape' && config.ttd_landscape) {
    return {
      ...config.ttd_landscape,
      ttd_kepsek_transform:
        config.ttd_landscape.ttd_kepsek_transform ?? config.ttd_kepsek_transform,
      ttd_guru_transform:
        config.ttd_landscape.ttd_guru_transform ?? config.ttd_guru_transform,
      stempel_kepsek_transform:
        config.ttd_landscape.stempel_kepsek_transform ?? config.stempel_kepsek_transform,
    };
  }
  return {
    ttd_layout: config.ttd_layout,
    ttd_offset_x: config.ttd_offset_x ?? 0,
    ttd_left_offset_x: config.ttd_left_offset_x ?? 0,
    ttd_right_offset_x: config.ttd_right_offset_x ?? 0,
    ttd_spacer: config.ttd_spacer ?? 48,
    ttd_align: config.ttd_align ?? 'left',
    ttd_left_rows: config.ttd_left_rows || [],
    ttd_right_rows: config.ttd_right_rows || [],
    ttd_kepsek_transform: config.ttd_kepsek_transform,
    ttd_guru_transform: config.ttd_guru_transform,
    stempel_kepsek_transform: config.stempel_kepsek_transform,
  };
}

const INDONESIAN_MONTHS = [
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

export function formatTanggalIndonesia(date: Date = new Date()): string {
  return `${date.getDate()} ${INDONESIAN_MONTHS[date.getMonth()]} ${date.getFullYear()}`;
}

export function extractKotaCetak(tempatTanggal?: string): string {
  if (!tempatTanggal) return '';
  const commaIdx = tempatTanggal.indexOf(',');
  return commaIdx >= 0 ? tempatTanggal.slice(0, commaIdx).trim() : '';
}

export function resolvePrintTempatTanggal(config: WcPrintConfig): string {
  const mode = config.tanggal_cetak_mode ?? 'auto';
  const kota =
    config.kota_cetak !== undefined
      ? config.kota_cetak.trim()
      : extractKotaCetak(config.tempat_tanggal);
  const todayStr = formatTanggalIndonesia(new Date());
  if (mode === 'auto') {
    return kota ? `${kota}, ${todayStr}` : todayStr;
  }
  const manual = config.tempat_tanggal?.trim();
  if (manual) return manual;
  return kota ? `${kota}, ${todayStr}` : todayStr;
}

export function buildAutoRightSignatureRows(
  config: WcPrintConfig,
  currentUser?: WcUser | null
): SignatureRow[] {
  const dateText = resolvePrintTempatTanggal(config);
  if (!currentUser) {
    return [
      { id: 'auto-r1', text: dateText, bold: false, underline: false },
      { id: 'auto-r2', text: 'Guru Wali Pendamping,', bold: true, underline: false },
      {
        id: 'auto-r3',
        text: config.nama_guru_wali || '-',
        bold: true,
        underline: true,
        spacerBefore: true,
      },
      { id: 'auto-r4', text: `NIP. ${config.nip_guru_wali || '-'}`, bold: false, underline: false },
    ];
  }

  const customJabatan = currentUser.jabatan?.trim();
  const defaultRoleLabel =
    currentUser.role === 'Guru Wali'
      ? 'Guru Wali Pendamping'
      : currentUser.role === 'Admin'
        ? 'Administrator / Pengelola'
        : currentUser.role === 'Siswa'
          ? 'Peserta Didik'
          : 'Orang Tua / Wali Murid';
  const roleText = customJabatan
    ? customJabatan.endsWith(',')
      ? customJabatan
      : `${customJabatan},`
    : `${defaultRoleLabel},`;
  const idPrefix =
    currentUser.role === 'Siswa'
      ? 'NIS.'
      : currentUser.role === 'Orang Tua'
        ? 'ID.'
        : 'NIP.';

  return [
    { id: 'auto-r1', text: dateText, bold: false, underline: false },
    { id: 'auto-r2', text: roleText, bold: true, underline: false },
    {
      id: 'auto-r3',
      text: currentUser.nama || config.nama_guru_wali || '-',
      bold: true,
      underline: true,
      spacerBefore: true,
    },
    {
      id: 'auto-r4',
      text: `${idPrefix} ${currentUser.nip || '-'}`,
      bold: false,
      underline: false,
    },
  ];
}

function applyAccountNameAndNipToManualRows(
  rows: SignatureRow[],
  config: WcPrintConfig,
  currentUser: WcUser
): SignatureRow[] {
  if (rows.length === 0) {
    return buildAutoRightSignatureRows(config, currentUser);
  }
  const userName = currentUser.nama?.trim() || config.nama_guru_wali || '-';
  const idPrefix =
    currentUser.role === 'Siswa'
      ? 'NIS.'
      : currentUser.role === 'Orang Tua'
        ? 'ID.'
        : 'NIP.';
  const userNipValue = currentUser.nip?.trim() || '-';

  const hasPlaceholders = rows.some(
    (r) => /\{nama\}|\{nip\}/i.test(r.text || '')
  );
  if (hasPlaceholders) {
    return rows.map((r) => ({
      ...r,
      text: (r.text || '')
        .replace(/\{nama\}/gi, userName)
        .replace(/\{nip\}/gi, userNipValue),
    }));
  }

  let nipIdx = -1;
  for (let i = rows.length - 1; i >= 0; i--) {
    if (/^\s*(NIP|NUPTK|NISN?|ID)\b/i.test(rows[i].text || '')) {
      nipIdx = i;
      break;
    }
  }

  let nameIdx = -1;
  if (nipIdx > 0) {
    nameIdx = nipIdx - 1;
  } else {
    const spacedIdx = rows.findIndex((r, idx) => idx > 0 && Boolean(r.spacerBefore));
    if (spacedIdx >= 0) {
      nameIdx = spacedIdx;
    } else if (rows.length >= 2 && nipIdx === -1) {
      nameIdx = rows.length - 1;
    }
  }

  return rows.map((r, idx) => {
    if (idx === nameIdx) {
      return { ...r, text: userName };
    }
    if (idx === nipIdx) {
      const prefixMatch = (r.text || '').match(/^\s*(NIP\.?|NUPTK\.?|NISN?\.?|ID\.?)/i);
      const effectivePrefix =
        currentUser.role === 'Siswa' || currentUser.role === 'Orang Tua'
          ? idPrefix
          : prefixMatch?.[1] || idPrefix;
      return { ...r, text: `${effectivePrefix} ${userNipValue}` };
    }
    return r;
  });
}

export function resolveSignatureColumns(
  config: WcPrintConfig,
  orientation: PaperOrientation,
  currentUser?: WcUser | null
): { sig: SignatureSettings; leftRows: SignatureRow[]; rightRows: SignatureRow[] } {
  const sig = getSignatureForOrientation(config, orientation);
  const dateMode = config.tanggal_cetak_mode ?? 'auto';
  const rightMode = config.ttd_kanan_mode ?? 'auto_user';
  const dateText = resolvePrintTempatTanggal(config);

  const applyDateToRowZero = (rows: SignatureRow[]): SignatureRow[] => {
    if (dateMode !== 'auto' || rows.length === 0) return rows;
    const hasDatePlaceholder = rows.some((r) => /\{tanggal\}/i.test(r.text || ''));
    if (hasDatePlaceholder) {
      return rows.map((r) => ({
        ...r,
        text: (r.text || '').replace(/\{tanggal\}/gi, dateText),
      }));
    }
    return rows.map((r, idx) => (idx === 0 ? { ...r, text: dateText } : r));
  };

  const leftRows =
    sig.ttd_layout === 'guru_kepsek'
      ? applyDateToRowZero(sig.ttd_right_rows)
      : sig.ttd_left_rows;
  let rightRows =
    sig.ttd_layout === 'guru_kepsek'
      ? sig.ttd_left_rows
      : applyDateToRowZero(sig.ttd_right_rows);

  if (rightMode === 'auto_user' && currentUser) {
    rightRows = applyAccountNameAndNipToManualRows(rightRows, config, currentUser);
  }

  return { sig, leftRows, rightRows };
}

function splitTempatTanggalLahir(st: WcStudent): { tempat: string; tanggal: string } {
  if (st.tempat_lahir || st.tanggal_lahir) {
    return {
      tempat: st.tempat_lahir || '',
      tanggal: st.tanggal_lahir || '',
    };
  }
  const raw = (st.ttl || '').trim();
  if (!raw) return { tempat: '', tanggal: '' };
  const commaIdx = raw.indexOf(',');
  if (commaIdx === -1) return { tempat: raw, tanggal: '' };
  return {
    tempat: raw.slice(0, commaIdx).trim(),
    tanggal: raw.slice(commaIdx + 1).trim(),
  };
}

function formatExcelCellValue(val: unknown, isDateHint = false): string {
  if (val === null || val === undefined) return '';
  if (isDateHint && typeof val === 'number' && val > 1000 && val < 90000) {
    const parsed = XLSX.SSF.parse_date_code(val);
    if (parsed && parsed.y && parsed.m && parsed.d) {
      const months = [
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
      const monthName = months[parsed.m - 1] || String(parsed.m).padStart(2, '0');
      return `${String(parsed.d).padStart(2, '0')} ${monthName} ${parsed.y}`;
    }
  }
  return String(val).trim();
}

function getStudentExportColumns(st: WcStudent): Record<string, string | number> {
  const { tempat, tanggal } = splitTempatTanggalLahir(st);
  const ind = resolveStudentInduk(st);
  return {
    NIS: st.nis,
    NISN: st.nisn,
    Nama: st.nama_lengkap,
    Kelas: st.kelas,
    'No Absen': st.no_absen || '',
    Tempat: tempat,
    'Tanggal Lahir': tanggal,
    Email: st.email,
    Foto: st.foto_url || '',
    ALAMAT: st.alamat,
    NO_HP: st.whatsapp,
    JENIS_KELAMIN: st.jenis_kelamin,
    Status: st.status_siswa || 'Aktif',
    'Wali Kelas': st.wali_kelas || '',
    'Guru BK': st.guru_bk || '',
    'Guru Wali': st.guru_wali_nama || '',
    // A. Identitas & Kontak
    'Nama Panggilan': st.nama_panggilan,
    NIK: ind.nik,
    'No KK': ind.no_kk,
    'No Reg Akta Lahir': ind.no_reg_akta,
    SKHUN: ind.skhun,
    'No Peserta UN': ind.no_peserta_un,
    'No Seri Ijazah': ind.no_seri_ijazah,
    'Email Pribadi': ind.email_pribadi,
    'Telepon Rumah': ind.telepon_rumah,
    Agama: st.agama,
    'Media Sosial': ind.media_sosial,
    // B. Alamat, Domisili & Koordinat
    'Alamat KK': ind.alamat_kk,
    'RT / RW': ind.rt_rw,
    Dusun: ind.dusun,
    'Desa / Kelurahan': ind.kelurahan,
    Kecamatan: ind.kecamatan,
    'Kabupaten / Kota': ind.kabupaten_kota,
    'Kode Pos': ind.kode_pos,
    'Alamat Domisili': ind.alamat_domisili,
    'Status Tempat Tinggal': ind.status_tempat_tinggal,
    'Koordinat Rumah': ind.koordinat_rumah,
    'Link Google Maps': ind.link_google_maps,
    'Jarak Tempuh (km)': ind.jarak_tempuh_km,
    'Waktu Tempuh (menit)': ind.waktu_tempuh_menit,
    'Moda Transportasi': ind.moda_transportasi,
    // C. Orang Tua / Wali & Kontak Darurat
    'Nama Ayah': st.nama_ayah,
    'Status Ayah': ind.status_ayah,
    'Tahun Lahir Ayah': ind.tahun_lahir_ayah,
    'NIK Ayah': ind.nik_ayah,
    'HP Ayah': ind.hp_ayah,
    'Pendidikan Ayah': ind.pendidikan_ayah,
    'Pekerjaan Ayah': st.pekerjaan_ayah,
    'Penghasilan Ayah': ind.penghasilan_ayah,
    'Nama Ibu': st.nama_ibu,
    'Status Ibu': ind.status_ibu,
    'Tahun Lahir Ibu': ind.tahun_lahir_ibu,
    'NIK Ibu': ind.nik_ibu,
    'HP Ibu': ind.hp_ibu,
    'Pendidikan Ibu': ind.pendidikan_ibu,
    'Pekerjaan Ibu': st.pekerjaan_ibu,
    'Penghasilan Ibu': ind.penghasilan_ibu,
    'Nama Wali': ind.nama_wali,
    'Tahun Lahir Wali': ind.tahun_lahir_wali,
    'NIK Wali': ind.nik_wali,
    'Pendidikan Wali': ind.pendidikan_wali,
    'Pekerjaan Wali': ind.pekerjaan_wali,
    'Penghasilan Wali': ind.penghasilan_wali,
    'Hubungan Wali': ind.hubungan_wali,
    'HP Wali': ind.hp_wali,
    'Alamat Wali': ind.alamat_wali,
    'Kontak Darurat Nama': ind.kontak_darurat_nama,
    'Kontak Darurat HP': ind.kontak_darurat_hp,
    'Alamat Orang Tua': st.alamat_ortu,
    'Kontak Orang Tua': st.kontak_ortu,
    // D. Sosial-Ekonomi & Bantuan
    'Anak Ke': ind.anak_ke,
    'Jumlah Saudara': ind.jumlah_saudara,
    'Kepemilikan Rumah': ind.status_kepemilikan_rumah,
    'Penerima Bantuan': ind.penerima_bantuan,
    'Jenis Bantuan': ind.jenis_bantuan,
    'No Kartu Bantuan': ind.no_kartu_bantuan,
    'No KPS': ind.no_kps,
    'No KIP': ind.no_kip,
    'Nama di KIP': ind.nama_di_kip,
    'No KKS': ind.no_kks,
    'Layak PIP': ind.layak_pip,
    Bank: ind.bank,
    'No Rekening': ind.no_rekening,
    'Rekening Atas Nama': ind.rekening_atas_nama,
    'Kendala Ekonomi': ind.kendala_ekonomi,
    // E. Kesehatan Fisik & Psikologis
    'Golongan Darah': ind.golongan_darah,
    'Tinggi Badan (cm)': ind.tinggi_badan_cm,
    'Berat Badan (kg)': ind.berat_badan_kg,
    'Lingkar Kepala (cm)': ind.lingkar_kepala_cm,
    'Riwayat Penyakit': ind.riwayat_penyakit,
    'Riwayat Alergi': ind.riwayat_alergi,
    'Alat Bantu Khusus': ind.kebutuhan_alat_bantu,
    'Kondisi Psikologis': ind.kondisi_psikologis,
    'Kerentanan Sosial': ind.kerentanan_sosial,
    // F. Akademik, Minat & Kebiasaan
    'Asal Sekolah': ind.asal_sekolah,
    'Mapel Disukai': ind.mapel_disukai,
    'Mapel Sulit': ind.mapel_sulit,
    'Gaya Belajar': ind.gaya_belajar,
    Hobi: st.hobi || ind.hobi_bakat,
    Prestasi: ind.prestasi,
    'Ekskul & Organisasi': ind.ekskul_organisasi,
    'Cita-cita': ind.cita_cita,
    'Rencana Pasca Lulus': st.rencana_lulus,
    'Program Studi / Bidang': st.prodi_pilihan,
    'Aktivitas Luar Sekolah': ind.aktivitas_luar_sekolah,
    'Gawai & Akses Internet': ind.kepemilikan_gawai_internet,
    'Deskripsi Diri': st.deskripsi_diri,
    'Langkah Pencapaian': st.langkah_pencapaian,
    'Catatan Khusus': st.catatan_khusus,
    'Kehadiran (%)': calcAttendancePct(st.kehadiran),
  };
}

const STUDENT_TEMPLATE_SAMPLE: Record<string, string> = {
  NIS: '20241199',
  NISN: '0081234599',
  Nama: 'Aulia Rahman',
  Kelas: 'XI MIPA 2',
  'No Absen': '04',
  Tempat: 'Jakarta',
  'Tanggal Lahir': '10 Mei 2008',
  Email: 'aulia.rahman@student.sch.id',
  Foto: '',
  ALAMAT: 'Jl. Melati No. 12, Jakarta',
  NO_HP: '081234567890',
  JENIS_KELAMIN: 'L',
  Status: 'Aktif',
  'Wali Kelas': 'Dra. Ratna Sari Dewi, M.Pd.',
  'Guru BK': 'Drs. Wahyu Pratama, M.Psi.',
  NIK: '3171051005080001',
  Agama: 'Islam',
  'Nama Panggilan': 'Aulia',
  'Media Sosial': '@aulia.rahman',
  'Alamat KK': 'Jl. Melati No. 12',
  'RT / RW': '002 / 005',
  'Desa / Kelurahan': 'Menteng',
  Kecamatan: 'Menteng',
  'Kabupaten / Kota': 'Jakarta Pusat',
  'Kode Pos': '10310',
  'Status Tempat Tinggal': 'Tinggal bersama orang tua',
  'Koordinat Rumah': '-6.193125, 106.832145',
  'Jarak Tempuh (km)': '3.5',
  'Waktu Tempuh (menit)': '15',
  'Moda Transportasi': 'Diantar orang tua',
  'Nama Ayah': 'Ahmad Rahman',
  'Status Ayah': 'Masih hidup',
  'HP Ayah': '081234567891',
  'Pendidikan Ayah': 'S1',
  'Pekerjaan Ayah': 'Pegawai Swasta',
  'Penghasilan Ayah': 'Rp 6.000.000',
  'Nama Ibu': 'Siti Aminah',
  'Status Ibu': 'Masih hidup',
  'HP Ibu': '081234567892',
  'Pendidikan Ibu': 'S1',
  'Pekerjaan Ibu': 'Ibu Rumah Tangga',
  'Golongan Darah': 'O',
  'Tinggi Badan (cm)': '168',
  'Berat Badan (kg)': '58',
  'Asal Sekolah': 'SMPN 1 Jakarta',
  'Mapel Disukai': 'Matematika',
  'Gaya Belajar': 'Visual',
  'Rencana Pasca Lulus': 'Kuliah',
  'Program Studi / Bidang': 'Teknik Sipil',
};

function mapRowToStudent(raw: Record<string, unknown>, idx: number): WcStudent | null {
  const normMap = new Map<string, { val: unknown; str: string }>();
  Object.entries(raw).forEach(([k, v]) => {
    const normKey = k.trim().toLowerCase().replace(/\s+/g, ' ');
    normMap.set(normKey, { val: v, str: String(v ?? '').trim() });
  });

  const pick = (...aliases: string[]): string => {
    for (const a of aliases) {
      const hit = normMap.get(a.toLowerCase());
      if (hit && hit.str !== '') return hit.str;
    }
    return '';
  };

  const pickDate = (...aliases: string[]): string => {
    for (const a of aliases) {
      const hit = normMap.get(a.toLowerCase());
      if (hit && hit.str !== '') return formatExcelCellValue(hit.val, true);
    }
    return '';
  };

  const namaLengkap = pick('nama', 'nama lengkap', 'nama murid', 'nama siswa');
  const kelas = pick('kelas');
  const nis = pick('nis') || `IMP${Date.now().toString().slice(-5)}${idx + 1}`;

  if (!namaLengkap && !kelas && !pick('nis')) return null;

  const base = createEmptyStudent(`std-imp-${Date.now()}-${idx}`);
  const emptyInduk = createEmptyPerwalianInduk();
  const jkRaw = pick('jenis_kelamin', 'jenis kelamin', 'jenis kelamin (l/p)', 'l/p', 'jk').toUpperCase();
  const jenisKelamin: 'L' | 'P' = jkRaw.startsWith('P') || jkRaw.includes('WANITA') ? 'P' : 'L';

  const rencanaRaw = pick('rencana pasca lulus', 'rencana lulus', 'rencana');
  let rencanaLulus: 'Kuliah' | 'Bekerja' | 'Gap-year' | '' = 'Kuliah';
  if (/bekerja|kerja/i.test(rencanaRaw)) rencanaLulus = 'Bekerja';
  else if (/gap/i.test(rencanaRaw)) rencanaLulus = 'Gap-year';
  else if (/kuliah/i.test(rencanaRaw)) rencanaLulus = 'Kuliah';

  const namaPanggilan = pick('nama panggilan', 'panggilan') || namaLengkap.split(' ')[0] || '';
  const tempatLahir = pick('tempat', 'tempat lahir', 'tempat_lahir');
  const tanggalLahir = pickDate('tanggal lahir', 'tgl lahir', 'tanggal_lahir', 'tgl_lahir');
  const ttlRaw = pick('tempat, tanggal lahir', 'ttl');
  const ttl = [tempatLahir, tanggalLahir].filter(Boolean).join(', ') || ttlRaw;

  const fotoRaw = pick('foto', 'foto_url', 'url foto', 'pas foto', 'link foto');
  const fotoUrl = normalizeExternalImageUrl(fotoRaw);

  const noAbsen = pick('no absen', 'no_absen', 'no. absen', 'absen');
  const statusSiswa = pick('status', 'status_siswa', 'status murid', 'status siswa') || 'Aktif';
  const waliKelas = pick('wali kelas', 'wali_kelas', 'walikelas');
  const guruBk = pick('guru bk', 'guru_bk', 'konselor bk');
  const guruWaliNama = pick('guru wali', 'guru_wali_nama');

  const agama = pick('agama') || 'Islam';
  const hobi = pick('hobi', 'hobi & bakat', 'hobi & minat');
  const alamat = pick('alamat', 'alamat domisili', 'alamat kk');
  const namaAyah = pick('nama ayah', 'ayah');
  const pekerjaanAyah = pick('pekerjaan ayah');
  const namaIbu = pick('nama ibu', 'ibu');
  const pekerjaanIbu = pick('pekerjaan ibu');
  const prodiPilihan = pick('program studi / bidang', 'prodi pilihan', 'prodi', 'jurusan');
  const koordinat = pick('koordinat rumah', 'koordinat');
  const linkMaps =
    pick('link google maps', 'google maps') ||
    (koordinat ? `https://maps.google.com/?q=${encodeURIComponent(koordinat.replace(/\s+/g, ''))}` : '');

  const perwalian_induk = {
    ...emptyInduk,
    nik: pick('nik'),
    no_kk: pick('no kk', 'no. kk'),
    no_reg_akta: pick('no reg akta lahir', 'no registrasi akta lahir'),
    skhun: pick('skhun'),
    no_peserta_un: pick('no peserta un', 'no peserta ujian nasional'),
    no_seri_ijazah: pick('no seri ijazah'),
    email_pribadi: pick('email pribadi'),
    telepon_rumah: pick('telepon rumah', 'telepon'),
    media_sosial: pick('media sosial', 'akun media sosial'),
    alamat_kk: pick('alamat kk') || alamat,
    rt_rw: pick('rt / rw', 'rt/rw'),
    dusun: pick('dusun'),
    kelurahan: pick('desa / kelurahan', 'kelurahan', 'desa'),
    kecamatan: pick('kecamatan'),
    kabupaten_kota: pick('kabupaten / kota', 'kabupaten', 'kota'),
    kode_pos: pick('kode pos'),
    alamat_domisili: pick('alamat domisili') || alamat,
    status_tempat_tinggal: pick('status tempat tinggal') || emptyInduk.status_tempat_tinggal,
    koordinat_rumah: koordinat,
    link_google_maps: linkMaps,
    jarak_tempuh_km: pick('jarak tempuh (km)', 'jarak tempuh'),
    waktu_tempuh_menit: pick('waktu tempuh (menit)', 'waktu tempuh'),
    moda_transportasi: pick('moda transportasi', 'transportasi'),
    status_ayah: pick('status ayah') || emptyInduk.status_ayah,
    tahun_lahir_ayah: pick('tahun lahir ayah'),
    nik_ayah: pick('nik ayah'),
    hp_ayah: pick('hp ayah', 'no hp ayah'),
    pendidikan_ayah: pick('pendidikan ayah'),
    penghasilan_ayah: pick('penghasilan ayah'),
    status_ibu: pick('status ibu') || emptyInduk.status_ibu,
    tahun_lahir_ibu: pick('tahun lahir ibu'),
    nik_ibu: pick('nik ibu'),
    hp_ibu: pick('hp ibu', 'no hp ibu'),
    pendidikan_ibu: pick('pendidikan ibu'),
    penghasilan_ibu: pick('penghasilan ibu'),
    nama_wali: pick('nama wali'),
    tahun_lahir_wali: pick('tahun lahir wali'),
    nik_wali: pick('nik wali'),
    pendidikan_wali: pick('pendidikan wali'),
    pekerjaan_wali: pick('pekerjaan wali'),
    penghasilan_wali: pick('penghasilan wali'),
    hubungan_wali: pick('hubungan wali'),
    hp_wali: pick('hp wali'),
    alamat_wali: pick('alamat wali'),
    kontak_darurat_nama: pick('kontak darurat nama', 'nama kontak darurat'),
    kontak_darurat_hp: pick('kontak darurat hp', 'hp kontak darurat'),
    anak_ke: pick('anak ke', 'anak ke-') || emptyInduk.anak_ke,
    jumlah_saudara: pick('jumlah saudara') || emptyInduk.jumlah_saudara,
    status_kepemilikan_rumah: pick('kepemilikan rumah', 'status kepemilikan rumah') || emptyInduk.status_kepemilikan_rumah,
    penerima_bantuan: pick('penerima bantuan', 'status penerima bantuan') || emptyInduk.penerima_bantuan,
    jenis_bantuan: pick('jenis bantuan'),
    no_kartu_bantuan: pick('no kartu bantuan', 'nomor kartu bantuan'),
    no_kps: pick('no kps', 'no. kps'),
    no_kip: pick('no kip', 'nomor kip'),
    nama_di_kip: pick('nama di kip'),
    no_kks: pick('no kks', 'nomor kks'),
    layak_pip: pick('layak pip'),
    bank: pick('bank'),
    no_rekening: pick('no rekening', 'nomor rekening bank'),
    rekening_atas_nama: pick('rekening atas nama'),
    kendala_ekonomi: pick('kendala ekonomi'),
    golongan_darah: pick('golongan darah', 'gol darah'),
    tinggi_badan_cm: pick('tinggi badan (cm)', 'tinggi badan'),
    berat_badan_kg: pick('berat badan (kg)', 'berat badan'),
    lingkar_kepala_cm: pick('lingkar kepala (cm)', 'lingkar kepala'),
    riwayat_penyakit: pick('riwayat penyakit') || emptyInduk.riwayat_penyakit,
    riwayat_alergi: pick('riwayat alergi') || emptyInduk.riwayat_alergi,
    kebutuhan_alat_bantu: pick('alat bantu khusus', 'kebutuhan alat bantu') || emptyInduk.kebutuhan_alat_bantu,
    kondisi_psikologis: pick('kondisi psikologis') || emptyInduk.kondisi_psikologis,
    kerentanan_sosial: pick('kerentanan sosial') || emptyInduk.kerentanan_sosial,
    asal_sekolah: pick('asal sekolah'),
    mapel_disukai: pick('mapel disukai', 'mata pelajaran disukai'),
    mapel_sulit: pick('mapel sulit', 'mata pelajaran sulit'),
    gaya_belajar: pick('gaya belajar') || emptyInduk.gaya_belajar,
    hobi_bakat: hobi,
    prestasi: pick('prestasi'),
    ekskul_organisasi: pick('ekskul & organisasi', 'ekstrakurikuler'),
    cita_cita: pick('cita-cita', 'cita cita'),
    aktivitas_luar_sekolah: pick('aktivitas luar sekolah'),
    kepemilikan_gawai_internet: pick('gawai & akses internet', 'kepemilikan gawai'),
  };

  return {
    ...base,
    nama_lengkap: namaLengkap || `Murid Impor ${idx + 1}`,
    nama_panggilan: namaPanggilan,
    jenis_kelamin: jenisKelamin,
    kelas: kelas || 'XI',
    no_absen: noAbsen,
    nis,
    nisn: pick('nisn'),
    tempat_lahir: tempatLahir,
    tanggal_lahir: tanggalLahir,
    ttl,
    whatsapp: pick('no_hp', 'no hp', 'no. hp', 'hp', 'no. whatsapp', 'whatsapp', 'no wa', 'wa', 'telepon', 'telp'),
    email: pick('email', 'email aktif'),
    alamat,
    agama,
    hobi,
    status_siswa: statusSiswa,
    guru_wali_nama: guruWaliNama,
    wali_kelas: waliKelas,
    guru_bk: guruBk,
    foto_url: fotoUrl,
    nama_ayah: namaAyah,
    pekerjaan_ayah: pekerjaanAyah,
    nama_ibu: namaIbu,
    pekerjaan_ibu: pekerjaanIbu,
    alamat_ortu: pick('alamat orang tua', 'alamat ortu') || alamat,
    kontak_ortu: pick('kontak orang tua', 'kontak ortu', 'kontak wali') || perwalian_induk.hp_ayah || perwalian_induk.hp_ibu,
    rencana_lulus: rencanaLulus,
    prodi_pilihan: prodiPilihan,
    deskripsi_diri: pick('deskripsi diri'),
    langkah_pencapaian: pick('langkah pencapaian'),
    catatan_khusus: pick('catatan khusus'),
    perwalian_induk,
    bk_detail: {
      ...base.bk_detail,
      a1_nama_lengkap: namaLengkap,
      a2_nama_panggilan: namaPanggilan,
      a3_ttl: ttl,
      a4_agama: agama,
      a7_anak_ke: perwalian_induk.anak_ke,
      a8_jumlah_saudara: perwalian_induk.jumlah_saudara,
      a10_tinggal_bersama: perwalian_induk.status_tempat_tinggal,
      a11_jarak_rumah: perwalian_induk.jarak_tempuh_km,
      a12_transportasi: perwalian_induk.moda_transportasi,
      a13_nama_ayah: namaAyah,
      a14_pendidikan_pekerjaan_ayah: [perwalian_induk.pendidikan_ayah, pekerjaanAyah].filter(Boolean).join(' / '),
      a15_nama_ibu: namaIbu,
      a16_pendidikan_pekerjaan_ibu: [perwalian_induk.pendidikan_ibu, pekerjaanIbu].filter(Boolean).join(' / '),
      b_golongan_darah: perwalian_induk.golongan_darah,
      b_riwayat_penyakit: perwalian_induk.riwayat_penyakit,
      b_alergi_pantangan: perwalian_induk.riwayat_alergi,
      b_kondisi_psikis: perwalian_induk.kondisi_psikologis,
      c_mapel_disukai: perwalian_induk.mapel_disukai,
      c_mapel_sulit: perwalian_induk.mapel_sulit,
      c_prestasi_akademik: perwalian_induk.prestasi,
      c_fasilitas_belajar: perwalian_induk.kepemilikan_gawai_internet,
      d_organisasi_ekskul: perwalian_induk.ekskul_organisasi,
      e_cita_cita: perwalian_induk.cita_cita,
      e_rencana_setelah_lulus: rencanaLulus,
      e_pilihan_studi_kerja: prodiPilihan,
    },
  };
}

// ---------- 1. STUDENTS EXPORT / TEMPLATE / IMPORT ----------

export function downloadStudentsXlsTemplate() {
  const wb = XLSX.utils.book_new();
  const wsData = XLSX.utils.json_to_sheet([STUDENT_TEMPLATE_SAMPLE]);
  wsData['!cols'] = Object.keys(STUDENT_TEMPLATE_SAMPLE).map((k) => ({
    wch: Math.max(15, k.length + 5),
  }));
  XLSX.utils.book_append_sheet(wb, wsData, 'Data_Murid');

  const guide = [
    ['Petunjuk Pengisian Template Import Data Murid WaliConnect Pro'],
    ['Urutan 15 Kolom Standar: NIS | NISN | Nama | Kelas | No Absen | Tempat | Tanggal Lahir | Email | Foto | ALAMAT | NO_HP | JENIS_KELAMIN | Status | Wali Kelas | Guru BK'],
    ['1. Jangan mengubah nama kolom pada baris pertama sheet Data_Murid.'],
    ['2. Kolom wajib diisi: NIS, Nama, dan Kelas.'],
    ['3. JENIS_KELAMIN diisi L (Laki-laki) atau P (Perempuan).'],
    ['4. Status dapat diisi Aktif, Pindah, Lulus, atau Cuti (bawaan: Aktif).'],
    ['5. Foto boleh dikosongkan atau diisi tautan URL foto / link Google Drive (pastikan akses "Siapa saja yang memiliki link").'],
    ['6. Simpan sebagai .xlsx / .xls / .csv lalu unggah lewat tombol Import XLS / Word.'],
  ];
  const wsGuide = XLSX.utils.aoa_to_sheet(guide);
  wsGuide['!cols'] = [{ wch: 110 }];
  XLSX.utils.book_append_sheet(wb, wsGuide, 'Petunjuk');

  XLSX.writeFile(wb, 'Template_Data_Murid_WaliConnect.xlsx');
}

export function exportStudentsToXls(students: WcStudent[], filename = 'Data_Murid_WaliConnect.xlsx') {
  const rows = students.map(getStudentExportColumns);
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(
    rows.length > 0 ? rows : [STUDENT_TEMPLATE_SAMPLE]
  );
  const keys = Object.keys(rows[0] || STUDENT_TEMPLATE_SAMPLE);
  ws['!cols'] = keys.map((k) => ({ wch: Math.max(15, k.length + 4) }));
  XLSX.utils.book_append_sheet(wb, ws, 'Data_Murid');
  XLSX.writeFile(wb, filename);
}

export function exportStudentsToPdf(students: WcStudent[], filename = 'Data_Murid_WaliConnect.pdf') {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: [215, 330] });
  doc.setFont('times', 'bold');
  doc.setFontSize(13);
  doc.text('DIREKTORI DATA MURID DAMPINGAN (LAMPIRAN A)', 14, 16);
  doc.setFont('times', 'normal');
  doc.setFontSize(9.5);
  doc.text(
    `WaliConnect Pro · Jumlah Data: ${students.length} Murid · Dicetak: ${new Date().toLocaleDateString('id-ID')}`,
    14,
    22
  );

  autoTable(doc, {
    startY: 27,
    rowPageBreak: 'avoid',
    head: [[
      'No Absen',
      'NIS / NISN',
      'Nama',
      'Kelas',
      'Tempat, Tgl Lahir',
      'NO_HP / Email',
      'ALAMAT',
      'L/P',
      'Status',
      'Wali Kelas / Guru BK',
    ]],
    body: students.map((st, idx) => {
      const { tempat, tanggal } = splitTempatTanggalLahir(st);
      const ttlStr = [tempat, tanggal].filter(Boolean).join(', ') || st.ttl || '-';
      return [
        st.no_absen || String(idx + 1),
        `${st.nis}\n${st.nisn || '-'}`,
        st.nama_lengkap,
        st.kelas,
        ttlStr,
        `${st.whatsapp || '-'}\n${st.email || '-'}`,
        st.alamat || '-',
        st.jenis_kelamin,
        st.status_siswa || 'Aktif',
        `Wali: ${st.wali_kelas || '-'}\nBK: ${st.guru_bk || '-'}`,
      ];
    }),
    styles: { font: 'times', fontSize: 8, cellPadding: 2 },
    headStyles: { fillColor: [30, 64, 175], textColor: 255, fontStyle: 'bold' },
  });

  doc.save(filename);
}

export async function exportStudentsToWord(
  students: WcStudent[],
  isTemplate = false,
  filename?: string
) {
  const headers = [
    'NIS',
    'NISN',
    'Nama',
    'Kelas',
    'No Absen',
    'Tempat',
    'Tanggal Lahir',
    'Email',
    'Foto',
    'ALAMAT',
    'NO_HP',
    'JENIS_KELAMIN',
    'Status',
    'Wali Kelas',
    'Guru BK',
  ];

  const sourceRows: string[][] = isTemplate
    ? [
        [
          STUDENT_TEMPLATE_SAMPLE.NIS,
          STUDENT_TEMPLATE_SAMPLE.NISN,
          STUDENT_TEMPLATE_SAMPLE.Nama,
          STUDENT_TEMPLATE_SAMPLE.Kelas,
          STUDENT_TEMPLATE_SAMPLE['No Absen'],
          STUDENT_TEMPLATE_SAMPLE.Tempat,
          STUDENT_TEMPLATE_SAMPLE['Tanggal Lahir'],
          STUDENT_TEMPLATE_SAMPLE.Email,
          STUDENT_TEMPLATE_SAMPLE.Foto,
          STUDENT_TEMPLATE_SAMPLE.ALAMAT,
          STUDENT_TEMPLATE_SAMPLE.NO_HP,
          STUDENT_TEMPLATE_SAMPLE.JENIS_KELAMIN,
          STUDENT_TEMPLATE_SAMPLE.Status,
          STUDENT_TEMPLATE_SAMPLE['Wali Kelas'],
          STUDENT_TEMPLATE_SAMPLE['Guru BK'],
        ],
      ]
    : students.map((st) => {
        const { tempat, tanggal } = splitTempatTanggalLahir(st);
        return [
          st.nis,
          st.nisn,
          st.nama_lengkap,
          st.kelas,
          st.no_absen || '',
          tempat,
          tanggal,
          st.email,
          st.foto_url || '',
          st.alamat,
          st.whatsapp,
          st.jenis_kelamin,
          st.status_siswa || 'Aktif',
          st.wali_kelas || '',
          st.guru_bk || '',
        ];
      });

  const tableRows = [
    new TableRow({
      tableHeader: true,
      children: headers.map(
        (h) =>
          new TableCell({
            shading: { fill: 'E2E8F0' },
            children: [
              new Paragraph({
                children: [new TextRun({ text: h, bold: true, size: 15 })],
              }),
            ],
          })
      ),
    }),
    ...sourceRows.map(
      (r) =>
        new TableRow({
          children: r.map(
            (val) =>
              new TableCell({
                children: [
                  new Paragraph({
                    children: [new TextRun({ text: val || '-', size: 15 })],
                  }),
                ],
              })
          ),
        })
    ),
  ];

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            size: {
              width: convertMillimetersToTwip(330),
              height: convertMillimetersToTwip(215),
              orientation: PageOrientation.LANDSCAPE,
            },
            margin: {
              top: convertMillimetersToTwip(12),
              bottom: convertMillimetersToTwip(12),
              left: convertMillimetersToTwip(12),
              right: convertMillimetersToTwip(12),
            },
          },
        },
        children: [
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 120 },
            children: [
              new TextRun({
                text: isTemplate
                  ? 'TEMPLATE IMPORT DATA MURID — WALICONNECT PRO'
                  : 'DATA MURID DAMPINGAN (LAMPIRAN A) — WALICONNECT PRO',
                bold: true,
                size: 26,
              }),
            ],
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 200 },
            children: [
              new TextRun({
                text: isTemplate
                  ? 'Isi atau tambahkan baris pada tabel di bawah ini, simpan file .docx, lalu unggah ke menu Import Data Murid.'
                  : `Total: ${students.length} Murid · Dicetak pada ${new Date().toLocaleDateString('id-ID')}`,
                italics: true,
                size: 18,
              }),
            ],
          }),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: tableRows,
          }),
        ],
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  triggerDownload(
    blob,
    filename ||
      (isTemplate ? 'Template_Data_Murid_WaliConnect.docx' : 'Data_Murid_WaliConnect.docx')
  );
}

async function readDocxTables(file: File): Promise<string[][][]> {
  const buf = await file.arrayBuffer();
  const zip = await JSZip.loadAsync(buf);
  const docXml = await zip.file('word/document.xml')?.async('string');
  if (!docXml) {
    throw new Error('File Word (.docx) tidak valid atau tidak berisi document.xml.');
  }

  const parser = new DOMParser();
  const xml = parser.parseFromString(docXml, 'application/xml');
  const tables = Array.from(xml.getElementsByTagNameNS('*', 'tbl'));

  return tables.map((tbl) => {
    const rows = Array.from(tbl.getElementsByTagNameNS('*', 'tr'));
    return rows.map((tr) => {
      const cells = Array.from(tr.getElementsByTagNameNS('*', 'tc'));
      return cells.map((tc) => {
        const paras = Array.from(tc.getElementsByTagNameNS('*', 'p'));
        return paras
          .map((p) => {
            const texts = Array.from(p.getElementsByTagNameNS('*', 't'));
            return texts.map((t) => t.textContent || '').join('');
          })
          .join('\n')
          .trim();
      });
    });
  });
}

export async function importStudentsFromFile(
  file: File,
  existingStudents: WcStudent[] = []
): Promise<WcStudent[]> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.docx')) {
    const tables = await readDocxTables(file);
    const out: WcStudent[] = [];
    for (const tbl of tables) {
      if (tbl.length < 2) continue;
      const headers = tbl[0].map((h) => h.trim());
      if (!headers.some((h) => /nama|nis|kelas/i.test(h))) continue;
      for (let i = 1; i < tbl.length; i++) {
        const rowObj: Record<string, string> = {};
        headers.forEach((h, colIdx) => {
          rowObj[h] = tbl[i][colIdx] || '';
        });
        const st = mapRowToStudent(rowObj, out.length);
        if (st) out.push(st);
      }
    }
    if (out.length === 0) {
      throw new Error(
        'Tabel data murid tidak ditemukan di file Word (.docx). Gunakan Template Word (.docx) agar kolom terbaca otomatis.'
      );
    }
    return out;
  }

  if (lower.endsWith('.xlsx') || lower.endsWith('.xls') || lower.endsWith('.csv')) {
    const isCsv = lower.endsWith('.csv');
    const wb = isCsv
      ? XLSX.read(await file.text(), { type: 'string', raw: true })
      : XLSX.read(await file.arrayBuffer(), { type: 'array' });
    const sheetName =
      wb.SheetNames.find((n) => /murid|data|peserta/i.test(n)) || wb.SheetNames[0];
    const ws = wb.Sheets[sheetName];
    const aoa = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: isCsv });
    if (isDapodikAoa(aoa)) {
      const dapodikRows = parseDapodikAoa(aoa);
      if (dapodikRows.length === 0) {
        throw new Error('Tidak ada baris peserta didik valid pada file Dapodik.');
      }
      const plan = buildDapodikSyncPlan(dapodikRows, existingStudents, []);
      return plan.studentsToWrite;
    }

    const json = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: '' });
    const out: WcStudent[] = [];
    json.forEach((row, idx) => {
      const st = mapRowToStudent(row, idx);
      if (st) out.push(st);
    });
    if (out.length === 0) {
      throw new Error('Tidak ada baris murid valid pada file Excel/CSV.');
    }
    return out;
  }

  throw new Error('Format file belum didukung untuk import. Gunakan file .xlsx, .xls, .csv, atau .docx.');
}

// ---------- 2. PRINT SYSTEM EXPORT / TEMPLATE / IMPORT ----------

export type MultiStudentOrderMode = 'berkas_per_orang' | 'paket_per_orang';

export interface PrintTask {
  sheet: SheetKey;
  student: WcStudent | null;
  studentIndex?: number;
  scopedStudentOnly?: boolean;
}

export interface PrintExportDummyMeta {
  startDate: string;
  effectiveEndDate: string;
  activeMonths: number;
  periodRanges?: Partial<Record<EvaluasiPeriode, string>>;
  sessionDates?: string[];
}

export interface PrintExportGuruBundle {
  currentUser?: WcUser | null;
  students: WcStudent[];
  selectedStudents?: WcStudent[];
  activeStudent?: WcStudent | null;
  logs: WcLog[];
  dummyMeta?: PrintExportDummyMeta | null;
}

export interface PrintExportContext {
  config: WcPrintConfig;
  selectedDoc: PrintDocumentType;
  students: WcStudent[];
  activeStudent: WcStudent | null;
  selectedStudents?: WcStudent[];
  multiStudentOrder?: MultiStudentOrderMode;
  logs: WcLog[];
  lampiranBPeriode: EvaluasiPeriode | 'semua';
  visiblePeriodes?: EvaluasiPeriode[];
  activeSessionCount?: number;
  dummyMeta?: PrintExportDummyMeta | null;
  currentUser?: WcUser | null;
  guruBundles?: PrintExportGuruBundle[];
}

const SHEET_ORDER: SheetKey[] = [
  'sampul',
  'sop',
  'lampiran_a',
  'lampiran_b',
  'lampiran_c',
  'lampiran_d',
  'lampiran_e',
];

export function buildPrintTasks(
  selectedDoc: PrintDocumentType,
  targetStudents: WcStudent[],
  fallbackStudent: WcStudent | null,
  orderMode: MultiStudentOrderMode = 'berkas_per_orang'
): PrintTask[] {
  if (selectedDoc !== 'paket_lengkap') {
    if (selectedDoc === 'lampiran_a' || selectedDoc === 'lampiran_b' || selectedDoc === 'lampiran_e') {
      return targetStudents.map((st, idx) => ({
        sheet: selectedDoc,
        student: st,
        studentIndex: idx,
      }));
    }
    if (orderMode === 'paket_per_orang' && targetStudents.length > 1) {
      return targetStudents.map((st, idx) => ({
        sheet: selectedDoc,
        student: st,
        studentIndex: idx,
        scopedStudentOnly: true,
      }));
    }
    return [{ sheet: selectedDoc, student: fallbackStudent }];
  }

  if (targetStudents.length === 0) {
    return SHEET_ORDER.filter(
      (sheet) => sheet !== 'lampiran_a' && sheet !== 'lampiran_b' && sheet !== 'lampiran_e'
    ).map((sheet) => ({
      sheet,
      student: null,
      studentIndex: 0,
    }));
  }

  if (targetStudents.length <= 1) {
    const single = targetStudents[0] ?? fallbackStudent;
    return SHEET_ORDER.map((sheet) => ({
      sheet,
      student: single,
      studentIndex: 0,
    }));
  }

  if (orderMode === 'paket_per_orang') {
    const tasks: PrintTask[] = [];
    targetStudents.forEach((st, idx) => {
      SHEET_ORDER.forEach((sheet) => {
        tasks.push({
          sheet,
          student: st,
          studentIndex: idx,
          scopedStudentOnly: true,
        });
      });
    });
    return tasks;
  }

  // Default: 'berkas_per_orang' -> Sampul + SOP, lalu per berkas murid (Lamp. A, B, E per orang), lalu Lamp. C & D
  const tasks: PrintTask[] = [
    { sheet: 'sampul', student: fallbackStudent },
    { sheet: 'sop', student: fallbackStudent },
  ];
  targetStudents.forEach((st, idx) => {
    tasks.push({ sheet: 'lampiran_a', student: st, studentIndex: idx });
    tasks.push({ sheet: 'lampiran_b', student: st, studentIndex: idx });
    tasks.push({ sheet: 'lampiran_e', student: st, studentIndex: idx });
  });
  tasks.push({ sheet: 'lampiran_c', student: fallbackStudent });
  tasks.push({ sheet: 'lampiran_d', student: fallbackStudent });
  return tasks;
}

function getSheetOri(config: WcPrintConfig, sheet: SheetKey): PaperOrientation {
  return config.orientations?.[sheet] ?? 'portrait';
}

function resolvePdfFontName(docFont?: string): 'times' | 'helvetica' {
  if (docFont === 'times' || docFont === 'serif' || docFont === 'georgia') return 'times';
  return 'helvetica';
}

function resolveWordFontName(docFont?: string): string {
  if (docFont === 'georgia') return 'Georgia';
  if (docFont === 'times' || docFont === 'serif') return 'Times New Roman';
  return 'Arial';
}

function hexToRgb(hex: string, fallback: [number, number, number] = [15, 23, 42]): [number, number, number] {
  const clean = (hex || '').trim().replace(/^#/, '');
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) return [r, g, b];
  }
  if (clean.length >= 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) return [r, g, b];
  }
  return fallback;
}

function getCoverElPdfTransform(
  elements: Partial<Record<CoverElementKey, CoverElementTransform>> | undefined,
  key: CoverElementKey
): { dx: number; dy: number; scale: number; rotate: number } {
  const raw = elements?.[key];
  const pxToMm = 0.264583;
  return {
    dx: Number.isFinite(raw?.x) ? Number(raw?.x) * pxToMm : 0,
    dy: Number.isFinite(raw?.y) ? Number(raw?.y) * pxToMm : 0,
    scale: Number.isFinite(raw?.scale) ? Math.max(0.15, Math.min(4.0, Number(raw?.scale))) : 1,
    rotate: Number.isFinite(raw?.rotate) ? Number(raw?.rotate) : 0,
  };
}

function rotatePointAround(
  x: number,
  y: number,
  cx: number,
  cy: number,
  deg: number
): [number, number] {
  if (!deg) return [x, y];
  const rad = (deg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const rx = x - cx;
  const ry = y - cy;
  return [cx + rx * cos - ry * sin, cy + rx * sin + ry * cos];
}

function cubicBezierPt(
  p0: [number, number],
  p1: [number, number],
  p2: [number, number],
  p3: [number, number],
  t: number
): [number, number] {
  const u = 1 - t;
  const tt = t * t;
  const uu = u * u;
  const uuu = uu * u;
  const ttt = tt * t;
  return [
    uuu * p0[0] + 3 * uu * t * p1[0] + 3 * u * tt * p2[0] + ttt * p3[0],
    uuu * p0[1] + 3 * uu * t * p1[1] + 3 * u * tt * p2[1] + ttt * p3[1],
  ];
}

function drawCoverOrnamentsPdf(
  doc: jsPDF,
  pageW: number,
  pageH: number,
  accentHex: string,
  secondaryHex: string,
  isLandscape: boolean,
  leftT?: { dx: number; dy: number; scale: number; rotate: number },
  rightT?: { dx: number; dy: number; scale: number; rotate: number }
) {
  const [ar, ag, ab] = hexToRgb(accentHex, [124, 34, 168]);
  const [sr, sg, sb] = hexToRgb(secondaryHex, [250, 204, 21]);
  const lDx = leftT?.dx ?? 0;
  const lDy = leftT?.dy ?? 0;
  const lScale = leftT?.scale ?? 1;
  const lRot = leftT?.rotate ?? 0;
  const boxL = (isLandscape ? 48 : 64) * lScale;
  const lOriginX = lDx;
  const lOriginY = pageH + lDy;
  const ptL = (svgX: number, svgY: number): [number, number] => {
    const ux = (svgX / 260) * boxL;
    const uy = pageH - ((260 - svgY) / 260) * boxL;
    return rotatePointAround(ux + lDx, uy + lDy, lOriginX, lOriginY, lRot);
  };

  // Bottom-left filled curved dome matching SVG: M 0 38 C 122 40 198 130 198 260 L 0 260 Z
  const steps = 32;
  doc.setFillColor(ar, ag, ab);
  const cornerL = ptL(0, 260);
  const domePts: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const [sx, sy] = cubicBezierPt([0, 38], [122, 40], [198, 130], [198, 260], i / steps);
    domePts.push(ptL(sx, sy));
  }
  for (let i = 0; i < domePts.length - 1; i++) {
    doc.triangle(
      cornerL[0],
      cornerL[1],
      domePts[i][0],
      domePts[i][1],
      domePts[i + 1][0],
      domePts[i + 1][1],
      'F'
    );
  }

  // Golden inner curve arc: M 0 70 C 102 72 174 146 174 260 (strokeWidth=10)
  doc.setDrawColor(sr, sg, sb);
  doc.setLineWidth(Math.max(0.5, (10 / 260) * boxL));
  for (let i = 0; i < steps; i++) {
    const [sx0, sy0] = cubicBezierPt([0, 70], [102, 72], [174, 146], [174, 260], i / steps);
    const [sx1, sy1] = cubicBezierPt([0, 70], [102, 72], [174, 146], [174, 260], (i + 1) / steps);
    const [xA, yA] = ptL(sx0, sy0);
    const [xB, yB] = ptL(sx1, sy1);
    doc.line(xA, yA, xB, yB);
  }

  // Outer dashed golden arc: M 0 42 C 138 46 218 134 218 260 (strokeWidth=3.2)
  doc.setLineWidth(Math.max(0.3, (3.2 / 260) * boxL));
  for (let i = 0; i < steps; i += 2) {
    const [sx0, sy0] = cubicBezierPt([0, 42], [138, 46], [218, 134], [218, 260], i / steps);
    const [sx1, sy1] = cubicBezierPt([0, 42], [138, 46], [218, 134], [218, 260], (i + 1) / steps);
    const [xA, yA] = ptL(sx0, sy0);
    const [xB, yB] = ptL(sx1, sy1);
    doc.line(xA, yA, xB, yB);
  }

  // Accent circle dot: cx=198, cy=182, r=14
  doc.setFillColor(ar, ag, ab);
  const [dotX, dotY] = ptL(198, 182);
  doc.circle(dotX, dotY, (14 / 260) * boxL, 'F');

  // Bottom-right diagonal geometric ribbon ornament matching SVG viewBox="0 0 340 150"
  const rDx = rightT?.dx ?? 0;
  const rDy = rightT?.dy ?? 0;
  const rScale = rightT?.scale ?? 1;
  const rRot = rightT?.rotate ?? 0;
  const boxRW = (isLandscape ? 64 : 86) * rScale;
  const boxRH = (isLandscape ? 28 : 38) * rScale;
  const rOriginX = pageW + rDx;
  const rOriginY = pageH + rDy;
  const ptR = (svgX: number, svgY: number): [number, number] => {
    const ux = pageW - ((340 - svgX) / 340) * boxRW;
    const uy = pageH - ((150 - svgY) / 150) * boxRH;
    return rotatePointAround(ux + rDx, uy + rDy, rOriginX, rOriginY, rRot);
  };

  const lineSvg = (ax: number, ay: number, bx: number, by: number) => {
    const [xA, yA] = ptR(ax, ay);
    const [xB, yB] = ptR(bx, by);
    doc.line(xA, yA, xB, yB);
  };

  doc.setDrawColor(ar, ag, ab);
  doc.setLineWidth(Math.max(0.4, (4 / 340) * boxRW));
  lineSvg(45, 150, 150, 56);
  lineSvg(150, 56, 226, 56);
  lineSvg(226, 56, 290, 0);

  doc.setLineWidth(Math.max(0.3, (2.8 / 340) * boxRW));
  lineSvg(120, 150, 185, 92);
  lineSvg(185, 92, 252, 92);
  lineSvg(252, 92, 340, 14);

  // Filled polygon 1: 296,0 318,0 266,46 244,46
  doc.setFillColor(ar, ag, ab);
  const p1 = [ptR(296, 0), ptR(318, 0), ptR(266, 46), ptR(244, 46)];
  doc.triangle(p1[0][0], p1[0][1], p1[1][0], p1[1][1], p1[2][0], p1[2][1], 'F');
  doc.triangle(p1[0][0], p1[0][1], p1[2][0], p1[2][1], p1[3][0], p1[3][1], 'F');

  // Filled polygon 2 (opacity ~0.88): 272,150 340,88 340,104 289,150
  doc.setFillColor(
    Math.round(ar * 0.88 + 255 * 0.12),
    Math.round(ag * 0.88 + 255 * 0.12),
    Math.round(ab * 0.88 + 255 * 0.12)
  );
  const p2 = [ptR(272, 150), ptR(340, 88), ptR(340, 104), ptR(289, 150)];
  doc.triangle(p2[0][0], p2[0][1], p2[1][0], p2[1][1], p2[2][0], p2[2][1], 'F');
  doc.triangle(p2[0][0], p2[0][1], p2[2][0], p2[2][1], p2[3][0], p2[3][1], 'F');
}

function clampExportLogoPx(val?: number): number {
  const num = Number(val);
  if (!Number.isFinite(num) || num <= 0) return 64;
  return Math.min(200, Math.max(24, Math.round(num)));
}

interface ExportImageAsset {
  dataUrl: string;
  bytes: Uint8Array;
  width: number;
  height: number;
}

function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const commaIdx = dataUrl.indexOf(',');
  const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  const binStr = atob(base64);
  const bytes = new Uint8Array(binStr.length);
  for (let i = 0; i < binStr.length; i++) {
    bytes[i] = binStr.charCodeAt(i);
  }
  return bytes;
}

function decodeImageSrcToPng(src: string, useCors: boolean, maxDim = 720): Promise<ExportImageAsset> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (useCors) {
      img.crossOrigin = 'anonymous';
    }
    const timer = window.setTimeout(() => {
      reject(new Error('Image load timeout'));
    }, 9000);
    img.onload = () => {
      window.clearTimeout(timer);
      try {
        let w = img.naturalWidth || img.width || 200;
        let h = img.naturalHeight || img.height || 200;
        if (w > maxDim || h > maxDim) {
          if (w >= h) {
            h = Math.max(1, Math.round((h * maxDim) / w));
            w = maxDim;
          } else {
            w = Math.max(1, Math.round((w * maxDim) / h));
            h = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas context unavailable'));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const dataUrl = canvas.toDataURL('image/png');
        resolve({
          dataUrl,
          bytes: dataUrlToUint8Array(dataUrl),
          width: w,
          height: h,
        });
      } catch (err) {
        reject(err);
      }
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      reject(new Error('Image load failed'));
    };
    img.src = src;
  });
}

async function loadExportImage(rawUrl?: string): Promise<ExportImageAsset | null> {
  const candidates = getImageCandidateUrls(rawUrl);
  if (candidates.length === 0) return null;

  for (const candidate of candidates) {
    const isLocalOrData =
      candidate.startsWith('data:') || candidate.startsWith('blob:') || candidate.startsWith('/');
    if (isLocalOrData) {
      try {
        return await decodeImageSrcToPng(candidate, false);
      } catch {
        continue;
      }
    }

    try {
      return await decodeImageSrcToPng(candidate, true);
    } catch {
      // Fallback to same-origin server image proxy to bypass browser CORS restrictions
    }

    try {
      const resp = await fetch(`/api/image-proxy?url=${encodeURIComponent(candidate)}`);
      if (!resp.ok) continue;
      const blob = await resp.blob();
      if (!blob.size) continue;
      const objUrl = URL.createObjectURL(blob);
      try {
        return await decodeImageSrcToPng(objUrl, false);
      } finally {
        URL.revokeObjectURL(objUrl);
      }
    } catch {
      continue;
    }
  }
  return null;
}

async function preloadExportImages(
  urls: (string | undefined)[]
): Promise<Map<string, ExportImageAsset | null>> {
  const unique = Array.from(
    new Set(urls.map((u) => (u || '').trim()).filter((u) => Boolean(u) && u !== '-'))
  );
  const map = new Map<string, ExportImageAsset | null>();
  await Promise.all(
    unique.map(async (u) => {
      const asset = await loadExportImage(u);
      map.set(u, asset);
    })
  );
  return map;
}

function getPreloadedImage(
  map: Map<string, ExportImageAsset | null>,
  rawUrl?: string
): ExportImageAsset | null {
  const key = (rawUrl || '').trim();
  if (!key || key === '-') return null;
  return map.get(key) ?? null;
}

function fitDimensions(
  srcW: number,
  srcH: number,
  maxW: number,
  maxH: number
): { w: number; h: number } {
  if (srcW <= 0 || srcH <= 0) return { w: maxW, h: maxH };
  const ratio = Math.min(maxW / srcW, maxH / srcH);
  return {
    w: Math.max(1, srcW * ratio),
    h: Math.max(1, srcH * ratio),
  };
}

function renderKopPdf(
  doc: jsPDF,
  config: WcPrintConfig,
  pageW: number,
  imageMap: Map<string, ExportImageAsset | null>
): number {
  const margin = 15;
  const topY = 12;

  const leftImg = getPreloadedImage(imageMap, config.logo_kiri);
  const rightImg = getPreloadedImage(imageMap, config.logo_kanan);
  const leftBoxMm = leftImg ? Math.min(28, Math.max(12, clampExportLogoPx(config.logo_kiri_size) * 0.24)) : 0;
  const rightBoxMm = rightImg ? Math.min(28, Math.max(12, clampExportLogoPx(config.logo_kanan_size) * 0.24)) : 0;

  const leftReserve = leftBoxMm > 0 ? leftBoxMm + 4 : 0;
  const rightReserve = rightBoxMm > 0 ? rightBoxMm + 4 : 0;
  const textLeft = margin + leftReserve;
  const textRight = pageW - margin - rightReserve;
  const textMaxW = Math.max(70, textRight - textLeft);
  const textCenterX = (textLeft + textRight) / 2;

  doc.setTextColor(15, 23, 42);
  let y = topY;
  const lines = config.kop_lines || [];
  for (const line of lines) {
    const style =
      line.bold && line.italic
        ? 'bolditalic'
        : line.bold
          ? 'bold'
          : line.italic
            ? 'italic'
            : 'normal';
    const lineFont = resolvePdfFontName(line.fontFamily || config.doc_font);
    const pt = Math.max(7, Number(line.fontSize) || 10);
    const ascenderMm = pt * 0.3528 * 0.86;
    const descenderGapMm = Math.max(1.15, pt * 0.3528 * 0.36);

    doc.setFont(lineFont, style);
    doc.setFontSize(pt);
    const wrapped = doc.splitTextToSize(line.text || '', textMaxW) as string[];
    const segments = wrapped.length > 0 ? wrapped : [''];

    for (const seg of segments) {
      y += ascenderMm;
      doc.text(seg, textCenterX, y, { align: 'center' });
      if (line.underline && seg.trim()) {
        const w = doc.getTextWidth(seg);
        doc.setDrawColor(15, 23, 42);
        doc.setLineWidth(0.22);
        doc.line(textCenterX - w / 2, y + 0.8, textCenterX + w / 2, y + 0.8);
      }
      y += descenderGapMm;
    }
  }

  const textBlockH = Math.max(10, y - topY);
  const totalHeaderH = Math.max(textBlockH, leftBoxMm, rightBoxMm);

  if (leftImg && leftBoxMm > 0) {
    const fitted = fitDimensions(leftImg.width, leftImg.height, leftBoxMm, leftBoxMm);
    const lx = margin + (leftBoxMm - fitted.w) / 2;
    const ly = topY + (totalHeaderH - fitted.h) / 2;
    doc.addImage(leftImg.dataUrl, 'PNG', lx, ly, fitted.w, fitted.h);
  }
  if (rightImg && rightBoxMm > 0) {
    const fitted = fitDimensions(rightImg.width, rightImg.height, rightBoxMm, rightBoxMm);
    const rx = pageW - margin - rightBoxMm + (rightBoxMm - fitted.w) / 2;
    const ry = topY + (totalHeaderH - fitted.h) / 2;
    doc.addImage(rightImg.dataUrl, 'PNG', rx, ry, fitted.w, fitted.h);
  }

  const ruleY = topY + totalHeaderH + 2.5;
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.75);
  doc.line(margin, ruleY, pageW - margin, ruleY);
  doc.setLineWidth(0.25);
  doc.line(margin, ruleY + 1.3, pageW - margin, ruleY + 1.3);
  return ruleY + 7.5;
}

function estimateSignatureColumnHeight(rows: SignatureRow[], spacerMm: number): number {
  const hasExplicit = rows.some((r) => r.spacerBefore !== undefined);
  const fallbackIdx = Math.max(1, rows.length - 2);
  let h = 0;
  rows.forEach((r, idx) => {
    const applySpacer =
      r.spacerBefore !== undefined ? r.spacerBefore : !hasExplicit && idx === fallbackIdx;
    if (applySpacer) h += spacerMm;
    h += 4.8;
  });
  return h;
}

function renderSignaturePdf(
  doc: jsPDF,
  config: WcPrintConfig,
  orientation: PaperOrientation,
  startY: number,
  pageW: number,
  pageH: number,
  currentUser?: WcUser | null,
  imageMap?: Map<string, ExportImageAsset | null>
) {
  const { sig, leftRows, rightRows } = resolveSignatureColumns(config, orientation, currentUser);
  const pdfFont = resolvePdfFontName(config.doc_font);
  const align =
    sig.ttd_align === 'center'
      ? 'center'
      : sig.ttd_align === 'right'
        ? 'right'
        : 'left';

  const shiftMm = (sig.ttd_offset_x || 0) * 0.26;
  const leftShiftMm = (sig.ttd_left_offset_x || 0) * 0.26;
  const rightShiftMm = (sig.ttd_right_offset_x || 0) * 0.26;
  const spacerMm = Math.max(8, (sig.ttd_spacer || 48) * 0.26);

  const showMaster = config.ttd_show_images !== false;
  const kepsekAsset =
    showMaster && config.ttd_show_kepsek !== false && imageMap
      ? getPreloadedImage(imageMap, config.ttd_kepsek_url)
      : null;
  const stempelAsset =
    showMaster && config.ttd_show_stempel !== false && imageMap
      ? getPreloadedImage(imageMap, config.stempel_kepsek_url)
      : null;
  const guruUrl = currentUser?.ttd_url || config.ttd_guru_url;
  const guruAsset =
    showMaster && config.ttd_show_guru !== false && imageMap
      ? getPreloadedImage(imageMap, guruUrl)
      : null;

  const leftRole: 'kepsek' | 'guru' = sig.ttd_layout === 'guru_kepsek' ? 'guru' : 'kepsek';
  const rightRole: 'kepsek' | 'guru' = sig.ttd_layout === 'guru_kepsek' ? 'kepsek' : 'guru';

  const getSigTransformMm = (
    role: 'kepsek' | 'guru' | 'stempel'
  ): SignatureImageTransform => {
    const raw =
      role === 'kepsek'
        ? sig.ttd_kepsek_transform
        : role === 'stempel'
          ? sig.stempel_kepsek_transform
          : sig.ttd_guru_transform;
    const defaultX = role === 'stempel' ? -28 : 0;
    return {
      x: raw?.x ?? defaultX,
      y: raw?.y ?? 0,
      scale: Math.min(4.5, Math.max(0.2, raw?.scale ?? 1)),
    };
  };

  const leftH = estimateSignatureColumnHeight(leftRows, spacerMm);
  const rightH = estimateSignatureColumnHeight(rightRows, spacerMm);
  const totalSigH =
    sig.ttd_layout === 'stacked' ? 6 + leftH + 6 + rightH : 6 + Math.max(leftH, rightH);

  let effectiveStartY = startY;
  if (effectiveStartY + totalSigH > pageH - 12) {
    doc.addPage([215, 330], orientation);
    effectiveStartY = 18;
  }

  const drawColSigImg = (
    asset: ExportImageAsset,
    tr: SignatureImageTransform,
    baseX: number,
    slotCenterY: number,
    isStempel = false
  ) => {
    const maxW = (isStempel ? 24 : 36) * tr.scale;
    const maxH =
      (isStempel ? 24 : Math.max(11.5, Math.min(19.5, spacerMm + 2.5))) * tr.scale;
    const fitted = fitDimensions(asset.width, asset.height, maxW, maxH);
    const anchorHalfW = isStempel ? 12 : 18;
    const anchorCenterX =
      align === 'center'
        ? baseX
        : align === 'right'
          ? baseX - anchorHalfW
          : baseX + anchorHalfW;
    const imgCenterX = anchorCenterX + (tr.x || 0) * 0.26;
    const imgCenterY = slotCenterY + (tr.y || 0) * 0.26;
    doc.addImage(
      asset.dataUrl,
      'PNG',
      imgCenterX - fitted.w / 2,
      imgCenterY - fitted.h / 2,
      fitted.w,
      fitted.h
    );
  };

  const renderCol = (rows: SignatureRow[], baseX: number, y0: number, role: 'kepsek' | 'guru') => {
    let y = y0;
    const hasExplicit = rows.some((r) => r.spacerBefore !== undefined);
    const fallbackIdx = Math.max(1, rows.length - 2);
    const asset = role === 'kepsek' ? kepsekAsset : guruAsset;
    const tr = getSigTransformMm(role);
    const stempelTr = getSigTransformMm('stempel');
    let imgDrawn = false;
    const drawColumnAssets = (centerY: number) => {
      if (role === 'kepsek' && stempelAsset) {
        drawColSigImg(stempelAsset, stempelTr, baseX, centerY, true);
      }
      if (asset) {
        drawColSigImg(asset, tr, baseX, centerY, false);
      }
    };
    rows.forEach((r, idx) => {
      const applySpacer =
        r.spacerBefore !== undefined ? r.spacerBefore : !hasExplicit && idx === fallbackIdx;
      if (applySpacer) {
        const spacerStartY = y;
        y += spacerMm;
        if (!imgDrawn && (asset || (role === 'kepsek' && stempelAsset))) {
          imgDrawn = true;
          drawColumnAssets(spacerStartY - 2 + spacerMm / 2);
        }
      }
      doc.setFont(pdfFont, r.bold ? 'bold' : 'normal');
      doc.setFontSize(10);
      doc.setTextColor(15, 23, 42);
      doc.text(r.text || '', baseX, y, { align });
      if (r.underline && r.text) {
        const w = doc.getTextWidth(r.text);
        const lineX =
          align === 'center' ? baseX - w / 2 : align === 'right' ? baseX - w : baseX;
        doc.setDrawColor(15, 23, 42);
        doc.setLineWidth(0.25);
        doc.line(lineX, y + 0.8, lineX + w, y + 0.8);
      }
      y += 4.8;
    });
    if (!imgDrawn && (asset || (role === 'kepsek' && stempelAsset))) {
      drawColumnAssets(y + spacerMm / 2);
    }
    return y;
  };

  const margin = 15;
  const colW = (pageW - margin * 2 - 12) / 2;
  const leftBaseX =
    (align === 'center'
      ? margin + colW / 2
      : align === 'right'
        ? margin + colW
        : margin) +
    shiftMm +
    leftShiftMm;
  const rightBaseX =
    (align === 'center'
      ? margin + colW + 12 + colW / 2
      : align === 'right'
        ? pageW - margin
        : margin + colW + 12) +
    shiftMm +
    rightShiftMm;

  if (sig.ttd_layout === 'stacked') {
    const nextY = renderCol(leftRows, leftBaseX, effectiveStartY + 6, leftRole);
    renderCol(rightRows, leftBaseX, nextY + 6, rightRole);
  } else {
    renderCol(leftRows, leftBaseX, effectiveStartY + 6, leftRole);
    renderCol(rightRows, rightBaseX, effectiveStartY + 6, rightRole);
  }
}

function expandPrintBundleTasks(ctx: PrintExportContext): Array<{
  bundleCtx: PrintExportContext;
  task: PrintTask;
}> {
  const bundles: PrintExportGuruBundle[] =
    ctx.guruBundles && ctx.guruBundles.length > 0
      ? ctx.guruBundles
      : [
          {
            currentUser: ctx.currentUser,
            students: ctx.students,
            selectedStudents: ctx.selectedStudents,
            activeStudent: ctx.activeStudent,
            logs: ctx.logs,
          },
        ];

  const entries: Array<{ bundleCtx: PrintExportContext; task: PrintTask }> = [];
  bundles.forEach((b) => {
    const fallbackSt = b.activeStudent ?? b.students[0] ?? null;
    const targetStudents: WcStudent[] =
      b.selectedStudents && b.selectedStudents.length > 0
        ? b.selectedStudents
        : b.students.length > 0
          ? b.students
          : [];
    const tasks = buildPrintTasks(
      ctx.selectedDoc,
      targetStudents,
      fallbackSt,
      ctx.multiStudentOrder ?? 'berkas_per_orang'
    );
    const resolvedDummyMeta = b.dummyMeta !== undefined ? b.dummyMeta : ctx.dummyMeta;
    const bundleCtx: PrintExportContext = {
      ...ctx,
      currentUser: b.currentUser,
      students: b.students,
      selectedStudents: targetStudents,
      activeStudent: fallbackSt,
      logs: b.logs,
      dummyMeta: resolvedDummyMeta,
      visiblePeriodes:
        b.dummyMeta && !ctx.visiblePeriodes ? ctx.visiblePeriodes : ctx.visiblePeriodes,
      activeSessionCount:
        resolvedDummyMeta?.sessionDates?.length ?? ctx.activeSessionCount,
    };
    tasks.forEach((task) => entries.push({ bundleCtx, task }));
  });
  return entries;
}

function buildExportFileSuffix(rootCtx: PrintExportContext): string {
  if (rootCtx.guruBundles && rootCtx.guruBundles.length > 1) {
    return `_${rootCtx.guruBundles.length}_Guru`;
  }
  const singleUser = rootCtx.guruBundles?.[0]?.currentUser ?? rootCtx.currentUser;
  if (singleUser && singleUser.role === 'Guru Wali' && singleUser.nama.trim()) {
    const safe = singleUser.nama
      .trim()
      .replace(/[^a-zA-Z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 32);
    if (safe) return `_${safe}`;
  }
  return '';
}

function buildPdfTableMetrics(
  config: WcPrintConfig,
  tableId: PrintTableId,
  availWidthMm: number,
  expectedCols: number
) {
  const s = resolveTableStyle(config, tableId, expectedCols);
  const tableWidthMm = Number(((availWidthMm * s.widthPct) / 100).toFixed(2));
  const sideExtraMargin = Number(((availWidthMm - tableWidthMm) / 2).toFixed(2));
  const cellPaddingMm = Number((s.cellPadPx * 0.28).toFixed(2));
  const minCellHeightMm =
    s.minRowHeightPx > 0 ? Number((s.minRowHeightPx * 0.264583).toFixed(2)) : undefined;
  const colWidthsMm = s.colWidths.map((pct) => Number(((tableWidthMm * pct) / 100).toFixed(2)));
  return {
    fontSize: s.fontSizePt,
    cellPaddingMm,
    minCellHeightMm,
    colWidthsMm,
    tableWidthMm,
    sideExtraMargin,
  };
}

export async function exportPrintDocToPdf(rootCtx: PrintExportContext) {
  const entries = expandPrintBundleTasks(rootCtx);
  if (entries.length === 0) {
    throw new Error('Tidak ada halaman laporan yang dapat diekspor untuk pilihan guru/murid saat ini.');
  }

  const imageUrls: (string | undefined)[] = [
    rootCtx.config.logo_kiri,
    rootCtx.config.logo_kanan,
    rootCtx.config.ttd_kepsek_url,
    rootCtx.config.stempel_kepsek_url,
    rootCtx.config.ttd_guru_url,
  ];
  entries.forEach(({ bundleCtx }) => {
    if (bundleCtx.currentUser?.ttd_url) imageUrls.push(bundleCtx.currentUser.ttd_url);
    bundleCtx.students.forEach((s) => imageUrls.push(s.foto_url));
    bundleCtx.selectedStudents?.forEach((s) => imageUrls.push(s.foto_url));
    bundleCtx.logs.forEach((l) => {
      if (l.foto_url) imageUrls.push(l.foto_url);
    });
  });
  const imageMap = await preloadExportImages(imageUrls);

  const firstOri = getSheetOri(rootCtx.config, entries[0]?.task.sheet ?? 'sampul');
  const doc = new jsPDF({
    orientation: firstOri,
    unit: 'mm',
    format: [215, 330],
  });
  const pdfFont = resolvePdfFontName(rootCtx.config.doc_font);
  const gridHeadStyles = {
    fillColor: [241, 245, 249] as [number, number, number],
    textColor: 15,
    fontStyle: 'bold' as const,
    lineColor: [51, 65, 85] as [number, number, number],
    lineWidth: 0.2,
  };
  const gridBaseStyles = {
    font: pdfFont,
    lineColor: [51, 65, 85] as [number, number, number],
    lineWidth: 0.2,
    textColor: [15, 23, 42] as [number, number, number],
  };

  entries.forEach(({ bundleCtx: ctx, task: { sheet, student: st, scopedStudentOnly } }, pageIdx) => {
    const ori = getSheetOri(ctx.config, sheet);
    if (pageIdx > 0) {
      doc.addPage([215, 330], ori);
    }
    const pageW = ori === 'landscape' ? 330 : 215;
    const pageH = ori === 'landscape' ? 215 : 330;
    const sheetStudents = scopedStudentOnly && st ? [st] : ctx.students;
    const sheetLogs =
      scopedStudentOnly && st ? ctx.logs.filter((l) => l.student_id === st.id) : ctx.logs;

    // Halaman Sampul TANPA Kop Surat
    if (sheet === 'sampul') {
      const { cover, yearText, badgeText, footerLines } = resolveCoverDetails(
        ctx.config,
        ctx.currentUser
      );
      const isLandscape = ori === 'landscape';
      const coverPdfFont = resolvePdfFontName(cover.font_family);
      const [tr, tg, tb] = hexToRgb(cover.title_color, [15, 23, 42]);
      const [ar, ag, ab] = hexToRgb(cover.accent_color, [124, 34, 168]);
      const [pr, pg, pb] = hexToRgb(cover.badge_bg_color, [223, 199, 247]);
      const [ptr, ptg, ptb] = hexToRgb(cover.badge_text_color, [15, 23, 42]);

      const leftLogo = getPreloadedImage(imageMap, ctx.config.logo_kiri);
      const rightLogo = getPreloadedImage(imageMap, ctx.config.logo_kanan);
      const showLeft = cover.show_logos && cover.logo_layout !== 'right_only' && Boolean(leftLogo);
      const showRight = cover.show_logos && cover.logo_layout !== 'left_only' && Boolean(rightLogo);

      const tLogos = getCoverElPdfTransform(cover.elements, 'logos');
      const tTitle = getCoverElPdfTransform(cover.elements, 'title');
      const tDivider = getCoverElPdfTransform(cover.elements, 'divider');
      const tSub = getCoverElPdfTransform(cover.elements, 'subtitle');
      const tBadge = getCoverElPdfTransform(cover.elements, 'badge');
      const tMeta = getCoverElPdfTransform(cover.elements, 'student_meta');
      const tFooter = getCoverElPdfTransform(cover.elements, 'footer');
      const tOrnLeft = getCoverElPdfTransform(cover.elements, 'ornament_left');
      const tOrnRight = getCoverElPdfTransform(cover.elements, 'ornament_right');

      if (cover.style === 'classic_formal') {
        const classicTopY = (isLandscape ? 16 : Math.max(16, cover.top_padding_mm)) + 10;
        doc.setTextColor(tr, tg, tb);
        doc.setFont(coverPdfFont, 'bold');
        doc.setFontSize(Math.max(10, Math.round(cover.subtitle_size * 0.72 * tSub.scale)));
        if (cover.subtitle_line1) {
          doc.text(
            cover.subtitle_line1.toUpperCase(),
            pageW / 2 + tSub.dx,
            classicTopY + tSub.dy,
            { align: 'center' }
          );
        }
        doc.setFontSize(
          Math.round((cover.title_top_size + cover.title_main_size) * 0.34 * tTitle.scale)
        );
        doc.text(
          [cover.title_top, cover.title_main].filter(Boolean).join(' '),
          pageW / 2 + tTitle.dx,
          classicTopY + 11 + tTitle.dy,
          { align: 'center' }
        );
        doc.setFont(coverPdfFont, 'normal');
        doc.setFontSize(Math.max(10, Math.round(cover.year_size * 0.75)));
        if (yearText) {
          doc.text(yearText, pageW / 2 + tTitle.dx, classicTopY + 20 + tTitle.dy, {
            align: 'center',
          });
        }

        const logoStartY = classicTopY + 29;
        let tableStartY = logoStartY + 8;
        const logoMm = Math.min(48, Math.max(12, cover.logo_size * 0.28 * tLogos.scale));
        const gapMm = Math.max(4, cover.logo_gap * 0.26 * tLogos.scale);
        if (showLeft && showRight && leftLogo && rightLogo) {
          const totalW = logoMm * 2 + gapMm;
          const startX = (pageW - totalW) / 2 + tLogos.dx;
          const fL = fitDimensions(leftLogo.width, leftLogo.height, logoMm, logoMm);
          const fR = fitDimensions(rightLogo.width, rightLogo.height, logoMm, logoMm);
          doc.addImage(
            leftLogo.dataUrl,
            'PNG',
            startX + (logoMm - fL.w) / 2,
            logoStartY + tLogos.dy + (logoMm - fL.h) / 2,
            fL.w,
            fL.h
          );
          doc.addImage(
            rightLogo.dataUrl,
            'PNG',
            startX + logoMm + gapMm + (logoMm - fR.w) / 2,
            logoStartY + tLogos.dy + (logoMm - fR.h) / 2,
            fR.w,
            fR.h
          );
          tableStartY = logoStartY + logoMm + 12;
        } else if ((showLeft && leftLogo) || (showRight && rightLogo)) {
          const single = showLeft && leftLogo ? leftLogo : rightLogo!;
          const fitted = fitDimensions(single.width, single.height, logoMm, logoMm);
          doc.addImage(
            single.dataUrl,
            'PNG',
            (pageW - fitted.w) / 2 + tLogos.dx,
            logoStartY + tLogos.dy + (logoMm - fitted.h) / 2,
            fitted.w,
            fitted.h
          );
          tableStartY = logoStartY + logoMm + 12;
        }

        autoTable(doc, {
          startY: tableStartY + tMeta.dy,
          rowPageBreak: 'avoid',
          margin: {
            left: Math.max(12, pageW / 2 - 68 + tMeta.dx),
            right: Math.max(12, pageW / 2 - 68 - tMeta.dx),
          },
          theme: 'grid',
          body: [
            ['Satuan Pendidikan', `: ${ctx.config.nama_sekolah}`],
            ['Nama Guru Wali', `: ${badgeText || ctx.config.nama_guru_wali}`],
            ['NIP / NUPTK', `: ${ctx.currentUser?.nip || ctx.config.nip_guru_wali}`],
            [
              scopedStudentOnly && st ? 'Murid Dampingan' : 'Jumlah Dampingan',
              scopedStudentOnly && st
                ? `: ${st.nama_lengkap} (${st.kelas})`
                : `: ${sheetStudents.length} Murid Aktif`,
            ],
            ['Tahun Ajaran', `: ${ctx.config.tahun_ajaran}`],
          ],
          styles: { ...gridBaseStyles, font: coverPdfFont, fontSize: 10.5, cellPadding: 3 },
          columnStyles: { 0: { fontStyle: 'bold', cellWidth: 46 } },
        });

        doc.setDrawColor(148, 163, 184);
        doc.setLineWidth(0.3);
        doc.line(
          20 + tFooter.dx,
          pageH - 36 + tFooter.dy,
          pageW - 20 + tFooter.dx,
          pageH - 36 + tFooter.dy
        );
        let fy = pageH - 29 + tFooter.dy;
        footerLines.slice(0, 5).forEach((line, idx) => {
          doc.setFont(coverPdfFont, idx < 3 ? 'bold' : 'normal');
          doc.setFontSize(
            Math.max(8, Math.round((cover.footer_size - (idx >= 3 ? 1 : 0)) * tFooter.scale))
          );
          doc.text(line, pageW / 2 + tFooter.dx, fy, { align: 'center' });
          fy += 4.5 * tFooter.scale;
        });
        return;
      }

      // Modern Ornamental Cover PDF (uncoupled layout flow + center-origin scaling matching HTML preview)
      if (cover.show_decorations) {
        drawCoverOrnamentsPdf(
          doc,
          pageW,
          pageH,
          cover.accent_color,
          cover.secondary_color,
          isLandscape,
          tOrnLeft,
          tOrnRight
        );
      }

      const pxToMm = 25.4 / 96;
      const ptToMm = 25.4 / 72;
      const scale = isLandscape ? 0.76 : 1;
      const topPadMm = isLandscape ? Math.min(12, cover.top_padding_mm) : cover.top_padding_mm;
      let baseY = (isLandscape ? 12 : 14) + topPadMm;
      const maxContentW = pageW - 32;

      // 1. Logos
      const baseLogoMm = Math.min(isLandscape ? 88 : 180, Math.max(36, cover.logo_size)) * pxToMm;
      const baseGapMm = cover.logo_gap * pxToMm;
      if (cover.show_logos && ((showLeft && leftLogo) || (showRight && rightLogo))) {
        const logoCy = baseY + 1 + baseLogoMm / 2;
        const logoMm = Math.min(isLandscape ? 52 : 84, baseLogoMm * tLogos.scale);
        const gapMm = Math.max(2, baseGapMm * tLogos.scale);
        if (showLeft && showRight && leftLogo && rightLogo) {
          const totalW = logoMm * 2 + gapMm;
          const startX = (pageW - totalW) / 2 + tLogos.dx;
          const drawY = logoCy - logoMm / 2 + tLogos.dy;
          const fL = fitDimensions(leftLogo.width, leftLogo.height, logoMm, logoMm);
          const fR = fitDimensions(rightLogo.width, rightLogo.height, logoMm, logoMm);
          doc.addImage(
            leftLogo.dataUrl,
            'PNG',
            startX + (logoMm - fL.w) / 2,
            drawY + (logoMm - fL.h) / 2,
            fL.w,
            fL.h
          );
          doc.addImage(
            rightLogo.dataUrl,
            'PNG',
            startX + logoMm + gapMm + (logoMm - fR.w) / 2,
            drawY + (logoMm - fR.h) / 2,
            fR.w,
            fR.h
          );
        } else {
          const single = showLeft && leftLogo ? leftLogo : rightLogo!;
          const fitted = fitDimensions(single.width, single.height, logoMm, logoMm);
          doc.addImage(
            single.dataUrl,
            'PNG',
            (pageW - fitted.w) / 2 + tLogos.dx,
            logoCy - fitted.h / 2 + tLogos.dy,
            fitted.w,
            fitted.h
          );
        }
        baseY += 2 + baseLogoMm + (isLandscape ? 4 : 8);
      } else {
        baseY += isLandscape ? 6 : 10;
      }

      // 2. Title (2-line bold display)
      doc.setTextColor(tr, tg, tb);
      doc.setFont(coverPdfFont, 'bold');
      const baseTopPt = Math.round(cover.title_top_size * scale);
      const baseMainPt = Math.round(cover.title_main_size * scale);
      const hasTopTitle = Boolean(cover.title_top);
      const hasMainTitle = Boolean(cover.title_main);
      const topH = hasTopTitle ? baseTopPt * ptToMm * 1.08 : 0;
      const mainH = hasMainTitle ? baseMainPt * ptToMm * 1.07 : 0;
      const gapTitleMm = hasTopTitle && hasMainTitle ? 1.0 : 0;
      const totalTitleH = 2 + topH + gapTitleMm + mainH;
      const titleCy = baseY + totalTitleH / 2;

      const scaledTopPt = baseTopPt * tTitle.scale;
      const scaledMainPt = baseMainPt * tTitle.scale;
      const scaledTopH = hasTopTitle ? scaledTopPt * ptToMm * 1.08 : 0;
      const scaledMainH = hasMainTitle ? scaledMainPt * ptToMm * 1.07 : 0;
      const scaledGapTitle = hasTopTitle && hasMainTitle ? 1.0 * tTitle.scale : 0;
      let curTitleTop = titleCy - (scaledTopH + scaledGapTitle + scaledMainH) / 2 + tTitle.dy;

      if (hasTopTitle) {
        doc.setFontSize(scaledTopPt);
        const w1 = doc.getTextWidth(cover.title_top.toUpperCase());
        const effPt1 = w1 > maxContentW ? scaledTopPt * (maxContentW / w1) : scaledTopPt;
        doc.setFontSize(effPt1);
        doc.text(
          cover.title_top.toUpperCase(),
          pageW / 2 + tTitle.dx,
          curTitleTop + effPt1 * ptToMm * 0.82,
          { align: 'center' }
        );
        curTitleTop += scaledTopH + scaledGapTitle;
      }
      if (hasMainTitle) {
        doc.setFontSize(scaledMainPt);
        const w2 = doc.getTextWidth(cover.title_main.toUpperCase());
        const effPt2 = w2 > maxContentW ? scaledMainPt * (maxContentW / w2) : scaledMainPt;
        doc.setFontSize(effPt2);
        doc.text(
          cover.title_main.toUpperCase(),
          pageW / 2 + tTitle.dx,
          curTitleTop + effPt2 * ptToMm * 0.82,
          { align: 'center' }
        );
      }
      baseY += totalTitleH;

      // 3. Divider
      if (cover.show_divider) {
        const divTop = baseY + (isLandscape ? 1.1 : 2.1) + 2.1;
        const baseDivH = Math.min(14, Math.max(2, cover.divider_height ?? 5)) * pxToMm;
        const divCy = divTop + baseDivH / 2;
        const divMm = Math.min(
          pageW - 24,
          Math.max(12, Math.round(cover.divider_width * scale) * pxToMm * tDivider.scale)
        );
        const divH = Math.min(6, Math.max(0.5, baseDivH * tDivider.scale));
        doc.setFillColor(ar, ag, ab);
        doc.roundedRect(
          (pageW - divMm) / 2 + tDivider.dx,
          divCy - divH / 2 + tDivider.dy,
          divMm,
          divH,
          divH / 2,
          divH / 2,
          'F'
        );
        baseY += (isLandscape ? 2.7 : 5.8) + 4.2 + baseDivH;
      } else {
        baseY += 4.2;
      }

      // 4. Subtitle + Year
      doc.setFont(coverPdfFont, 'bold');
      const baseSubPt = Math.round(cover.subtitle_size * scale);
      const baseYearPt = Math.round(cover.year_size * scale);
      const hasSub1 = Boolean(cover.subtitle_line1);
      const hasYear = Boolean(yearText);
      const subH1 = hasSub1 ? baseSubPt * ptToMm * 1.32 : 0;
      const subH2 = hasYear ? baseYearPt * ptToMm * 1.32 : 0;
      const subGapMm = hasSub1 && hasYear ? (isLandscape ? 0.6 : 1.1) : 0;
      const totalSubH = 2 + subH1 + subGapMm + subH2;
      const subCy = baseY + totalSubH / 2;

      const sPtRaw = baseSubPt * tSub.scale;
      const yPtRaw = baseYearPt * tSub.scale;
      const sH = hasSub1 ? sPtRaw * ptToMm * 1.32 : 0;
      const yH = hasYear ? yPtRaw * ptToMm * 1.32 : 0;
      const sGap = hasSub1 && hasYear ? (isLandscape ? 0.6 : 1.1) * tSub.scale : 0;
      let curSubTop = subCy - (sH + sGap + yH) / 2 + tSub.dy;

      if (hasSub1) {
        doc.setFontSize(sPtRaw);
        const wSub = doc.getTextWidth(cover.subtitle_line1);
        const effSPt = wSub > maxContentW ? sPtRaw * (maxContentW / wSub) : sPtRaw;
        doc.setFontSize(effSPt);
        doc.text(
          cover.subtitle_line1,
          pageW / 2 + tSub.dx,
          curSubTop + effSPt * ptToMm * 0.92,
          { align: 'center' }
        );
        curSubTop += sH + sGap;
      }
      if (hasYear) {
        doc.setFontSize(yPtRaw);
        const wYr = doc.getTextWidth(yearText);
        const effYPt = wYr > maxContentW ? yPtRaw * (maxContentW / wYr) : yPtRaw;
        doc.setFontSize(effYPt);
        doc.text(yearText, pageW / 2 + tSub.dx, curSubTop + effYPt * ptToMm * 0.92, {
          align: 'center',
        });
      }
      baseY += totalSubH;

      // 5. Rounded Pill Badge
      if (badgeText) {
        const marginPillY = isLandscape ? 5.3 : 14.8;
        const hasSub = Boolean(cover.badge_subtext?.trim());
        const basePillPt = Math.round(cover.badge_size * scale);
        const basePillSubPt = Math.max(8.5, Math.round(cover.badge_size * 0.58 * scale));
        const basePillH =
          (isLandscape ? 4.2 : 6.4) +
          basePillPt * ptToMm * 1.35 +
          (hasSub ? basePillSubPt * ptToMm * 1.3 : 0);
        const pillCy = baseY + marginPillY + basePillH / 2;

        const pctWidth =
          Math.min(
            96,
            Math.max(25, Math.round((cover.badge_width ?? 76) * (isLandscape ? 0.85 : 1)))
          ) / 100;
        const scaledPillPt = basePillPt * tBadge.scale;
        doc.setFont(coverPdfFont, 'bold');
        doc.setFontSize(scaledPillPt);
        const badgeTxtW = doc.getTextWidth(badgeText);
        const pillMinW = maxContentW * pctWidth * tBadge.scale;
        const pillW = Math.min(pageW - 16, Math.max(pillMinW, badgeTxtW + 20 * tBadge.scale));
        const pillH = basePillH * tBadge.scale;
        const pillX = (pageW - pillW) / 2 + tBadge.dx;
        const pillY = pillCy - pillH / 2 + tBadge.dy;

        doc.setFillColor(pr, pg, pb);
        doc.roundedRect(pillX, pillY, pillW, pillH, pillH / 2, pillH / 2, 'F');
        doc.setTextColor(ptr, ptg, ptb);

        if (hasSub) {
          const subPt = basePillSubPt * tBadge.scale;
          const mainH = scaledPillPt * ptToMm;
          const subTextH = subPt * ptToMm;
          const topBlockY = pillY + (pillH - (mainH + subTextH + 1.5 * tBadge.scale)) / 2;
          doc.setFont(coverPdfFont, 'bold');
          doc.setFontSize(scaledPillPt);
          doc.text(badgeText, pageW / 2 + tBadge.dx, topBlockY + mainH * 0.85, {
            align: 'center',
          });
          doc.setFont(coverPdfFont, 'normal');
          doc.setFontSize(subPt);
          doc.text(
            cover.badge_subtext,
            pageW / 2 + tBadge.dx,
            topBlockY + mainH + 1.5 * tBadge.scale + subTextH * 0.85,
            { align: 'center' }
          );
        } else {
          doc.setFont(coverPdfFont, 'bold');
          doc.setFontSize(scaledPillPt);
          doc.text(
            badgeText,
            pageW / 2 + tBadge.dx,
            pillY + pillH / 2 + scaledPillPt * ptToMm * 0.34,
            { align: 'center' }
          );
        }
        baseY += marginPillY * 2 + basePillH;
      }

      // 6. Optional Student / Group Metadata Strip
      if (cover.show_student_meta) {
        doc.setTextColor(51, 65, 85);
        doc.setFont(coverPdfFont, 'normal');
        const metaPt = 10 * tMeta.scale;
        doc.setFontSize(metaPt);
        const metaTxt =
          scopedStudentOnly && st
            ? `Murid Dampingan: ${st.nama_lengkap} (${st.kelas})`
            : `Jumlah Murid Dampingan: ${sheetStudents.length} Murid Aktif`;
        const boxW = Math.min(maxContentW, doc.getTextWidth(metaTxt) + 14 * tMeta.scale);
        const boxH = 8.5 * tMeta.scale;
        const boxX = (pageW - boxW) / 2 + tMeta.dx;
        const boxY = baseY + 2 + tMeta.dy;
        doc.setFillColor(248, 250, 252);
        doc.setDrawColor(226, 232, 240);
        doc.setLineWidth(0.3);
        doc.roundedRect(boxX, boxY, boxW, boxH, 2.5, 2.5, 'FD');
        doc.text(metaTxt, pageW / 2 + tMeta.dx, boxY + boxH / 2 + metaPt * ptToMm * 0.34, {
          align: 'center',
        });
      }

      // 7. Bottom Institution Lines (pre-measured wrapped lines so footer anchors cleanly at bottom)
      doc.setTextColor(tr, tg, tb);
      const footerPct =
        Math.min(
          96,
          Math.max(30, Math.round((cover.footer_width ?? 86) * (isLandscape ? 0.92 : 1)))
        ) / 100;
      const footerMaxW = Math.min(pageW - 20, maxContentW * footerPct * tFooter.scale);
      const preparedFooter = footerLines.map((line, idx) => {
        const isBold = idx < 3;
        const fPt =
          idx === 2
            ? Math.round((cover.footer_size + 1.5) * scale) * tFooter.scale
            : isBold
              ? Math.round(cover.footer_size * scale) * tFooter.scale
              : Math.max(7.5, Math.round((cover.footer_size - 2.3) * scale)) * tFooter.scale;
        doc.setFont(coverPdfFont, isBold ? 'bold' : 'normal');
        doc.setFontSize(fPt);
        const wrapped = doc.splitTextToSize(line, footerMaxW) as string[];
        const lineStepMm = fPt * ptToMm * 1.35;
        return {
          isBold,
          fPt,
          wrapped: wrapped.length > 0 ? wrapped : [line],
          lineStepMm,
          extraTopMm: idx === 3 ? 0.9 * tFooter.scale : 0,
        };
      });
      const totalFooterH = preparedFooter.reduce(
        (sum, item) => sum + item.extraTopMm + item.wrapped.length * item.lineStepMm,
        0
      );
      const footerBottomY = pageH - (isLandscape ? 15 : 19) + tFooter.dy;
      let fy = footerBottomY - totalFooterH;
      preparedFooter.forEach((item) => {
        fy += item.extraTopMm;
        doc.setFont(coverPdfFont, item.isBold ? 'bold' : 'normal');
        doc.setFontSize(item.fPt);
        item.wrapped.forEach((subLine) => {
          doc.text(subLine, pageW / 2 + tFooter.dx, fy + item.fPt * ptToMm * 0.85, {
            align: 'center',
          });
          fy += item.lineStepMm;
        });
      });
      return;
    }

    let y = renderKopPdf(doc, ctx.config, pageW, imageMap);

    if (sheet === 'sop') {
      const sop = buildSopGuruWaliData(ctx.config.nama_sekolah, ctx.config.tahun_ajaran);
      const maxTextW = pageW - 30;
      const lineH = 4.1;

      const ensureSopSpace = (neededMm: number) => {
        if (y + neededMm > pageH - 16) {
          doc.addPage([215, 330], ori);
          y = 16;
        }
      };

      const drawSopParagraph = (text: string, xPos = 15, indentWidth = maxTextW, bold = false) => {
        doc.setFont(pdfFont, bold ? 'bold' : 'normal');
        doc.setFontSize(8.8);
        const lines = doc.splitTextToSize(text, indentWidth) as string[];
        ensureSopSpace(lines.length * lineH + 1.5);
        doc.text(lines, xPos, y);
        y += lines.length * lineH + 1;
      };

      const drawSopRichRuns = (
        runs: SopTextRun[],
        xStart: number,
        maxW: number,
        prefix?: string,
        xPrefix?: number
      ) => {
        doc.setFontSize(8.8);
        const tokens: { text: string; bold: boolean }[] = [];
        runs.forEach((run) => {
          const parts = run.text.split(/(\s+)/);
          parts.forEach((part) => {
            if (part.length > 0) {
              tokens.push({ text: part, bold: Boolean(run.bold) });
            }
          });
        });

        const wrappedLines: { text: string; bold: boolean }[][] = [];
        let currentLine: { text: string; bold: boolean }[] = [];
        let currentLineW = 0;

        tokens.forEach((tok) => {
          const isSpace = /^\s+$/.test(tok.text);
          if (currentLine.length === 0 && isSpace) return;
          doc.setFont(pdfFont, tok.bold ? 'bold' : 'normal');
          const tw = doc.getTextWidth(tok.text);
          if (currentLine.length > 0 && !isSpace && currentLineW + tw > maxW) {
            while (
              currentLine.length > 0 &&
              /^\s+$/.test(currentLine[currentLine.length - 1].text)
            ) {
              currentLine.pop();
            }
            wrappedLines.push(currentLine);
            currentLine = [tok];
            currentLineW = tw;
          } else {
            currentLine.push(tok);
            currentLineW += tw;
          }
        });
        if (currentLine.length > 0) {
          wrappedLines.push(currentLine);
        }
        if (wrappedLines.length === 0) wrappedLines.push([]);

        ensureSopSpace(wrappedLines.length * lineH + 1);
        if (prefix && xPrefix !== undefined) {
          doc.setFont(pdfFont, 'normal');
          doc.text(prefix, xPrefix, y);
        }
        wrappedLines.forEach((lineTokens, lineIdx) => {
          let lx = xStart;
          const ly = y + lineIdx * lineH;
          lineTokens.forEach((tok) => {
            doc.setFont(pdfFont, tok.bold ? 'bold' : 'normal');
            doc.text(tok.text, lx, ly);
            lx += doc.getTextWidth(tok.text);
          });
        });
        y += wrappedLines.length * lineH + 0.8;
      };

      const drawSopBullet = (prefix: string, runs: SopTextRun[], xPrefix = 19, xText = 24) => {
        drawSopRichRuns(runs, xText, pageW - 15 - xText, prefix, xPrefix);
      };

      const drawSectionTitle = (title: string) => {
        ensureSopSpace(8);
        doc.setFont(pdfFont, 'bold');
        doc.setFontSize(9.5);
        doc.text(title, 15, y);
        y += 4.5;
      };

      doc.setFont(pdfFont, 'bold');
      doc.setFontSize(11.5);
      doc.setTextColor(15, 23, 42);
      doc.text(sop.titleLines[0], pageW / 2, y, { align: 'center' });
      y += 4.8;
      doc.text(sop.titleLines[1], pageW / 2, y, { align: 'center' });
      y += 6.5;

      doc.setFontSize(9);
      sop.metaRows.forEach(([k, v]) => {
        doc.setFont(pdfFont, 'bold');
        doc.text(k, 15, y);
        doc.setFont(pdfFont, 'normal');
        doc.text(`: ${v}`, 56, y);
        y += 4.5;
      });
      y += 1.5;

      drawSectionTitle('I. Dasar Hukum');
      drawSopParagraph(sop.dasarHukumIntro, 20, maxTextW - 5);
      sop.dasarHukumItems.forEach((item, idx) => {
        drawSopBullet(`${idx + 1}.`, [{ text: item }], 20, 26);
      });
      y += 1;

      drawSectionTitle('II. Pengertian');
      drawSopParagraph(sop.pengertianText, 20, maxTextW - 5);
      y += 1;

      drawSectionTitle('III. Tujuan');
      drawSopParagraph(sop.tujuanIntro, 20, maxTextW - 5);
      sop.tujuanItems.forEach((item) => {
        drawSopBullet('•', [{ text: item }], 22, 27);
      });
      y += 1;

      drawSectionTitle('IV. Ruang Lingkup Tugas');
      drawSopParagraph(sop.ruangLingkupIntro, 20, maxTextW - 5);
      const mSopRuang = buildPdfTableMetrics(ctx.config, 'sop_ruang_lingkup', pageW - 35, 2);
      autoTable(doc, {
        startY: y,
        rowPageBreak: 'avoid',
        margin: {
          left: 20 + mSopRuang.sideExtraMargin,
          right: 15 + mSopRuang.sideExtraMargin,
        },
        theme: 'grid',
        head: [['Kategori', 'Penjelasan Singkat']],
        body: sop.ruangLingkupTable,
        styles: {
          ...gridBaseStyles,
          fontSize: mSopRuang.fontSize,
          cellPadding: mSopRuang.cellPaddingMm,
          ...(mSopRuang.minCellHeightMm ? { minCellHeight: mSopRuang.minCellHeightMm } : {}),
          lineColor: [15, 23, 42],
        },
        headStyles: { ...gridHeadStyles, fillColor: [226, 232, 240] },
        columnStyles: {
          0: { cellWidth: mSopRuang.colWidthsMm[0], fontStyle: 'bold' },
          1: { cellWidth: mSopRuang.colWidthsMm[1] },
        },
      });
      y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y) + 3.5;

      ensureSopSpace(8);
      doc.setFont(pdfFont, 'bold');
      doc.setFontSize(9);
      doc.text('Rincian Tupoksi Guru Wali:', 20, y);
      y += 4.5;

      drawSopParagraph('1. Tugas Pokok Guru Wali', 20, maxTextW - 5, true);
      sop.tugasPokokItems.forEach((runs) => drawSopBullet('•', runs, 25, 30));

      drawSopParagraph('2. Fungsi Guru Wali', 20, maxTextW - 5, true);
      sop.fungsiItems.forEach((runs) => drawSopBullet('•', runs, 25, 30));

      drawSopParagraph('3. Kolaborasi', 20, maxTextW - 5, true);
      drawSopParagraph(sop.kolaborasiIntro, 24, maxTextW - 9);
      sop.kolaborasiItems.forEach((runs) => drawSopBullet('•', runs, 25, 30));

      drawSopParagraph('4. Beban Kerja & Ekuivalensi', 20, maxTextW - 5, true);
      sop.bebanKerjaItems.forEach((runs) => drawSopBullet('•', runs, 25, 30));
      y += 1.5;

      drawSectionTitle('V. Prosedur Pelaksanaan');
      drawSopParagraph('1. Penunjukan Guru Wali', 20, maxTextW - 5, true);
      sop.penunjukanItems.forEach((item) => drawSopBullet('•', [{ text: item }], 25, 30));

      drawSopParagraph('2. Pelaksanaan Tugas', 20, maxTextW - 5, true);
      const mSopPros = buildPdfTableMetrics(ctx.config, 'sop_prosedur', pageW - 35, 4);
      autoTable(doc, {
        startY: y,
        rowPageBreak: 'avoid',
        margin: {
          left: 20 + mSopPros.sideExtraMargin,
          right: 15 + mSopPros.sideExtraMargin,
        },
        theme: 'grid',
        head: [['No', 'Kegiatan', 'Penjelasan', 'Waktu Pelaksanaan']],
        body: sop.prosedurTable,
        styles: {
          ...gridBaseStyles,
          fontSize: mSopPros.fontSize,
          cellPadding: mSopPros.cellPaddingMm,
          ...(mSopPros.minCellHeightMm ? { minCellHeight: mSopPros.minCellHeightMm } : {}),
          lineColor: [15, 23, 42],
        },
        headStyles: { ...gridHeadStyles, fillColor: [226, 232, 240] },
        columnStyles: {
          0: { cellWidth: mSopPros.colWidthsMm[0], halign: 'center' },
          1: { cellWidth: mSopPros.colWidthsMm[1] },
          2: { cellWidth: mSopPros.colWidthsMm[2] },
          3: { cellWidth: mSopPros.colWidthsMm[3] },
        },
      });
      y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y) + 4;

      drawSectionTitle('VI. Evaluasi dan Pelaporan');
      drawSopBullet('•', [{ text: sop.evaluasiIntro }], 20, 25);
      sop.evaluasiSubItems.forEach((item) => drawSopBullet('>', [{ text: item }], 26, 31));
      drawSopBullet('•', [{ text: sop.evaluasiOutro }], 20, 25);
      y += 1.5;

      drawSectionTitle('VII. Penutup');
      drawSopParagraph(sop.penutupPara1, 20, maxTextW - 5);
      drawSopParagraph(sop.penutupPara2, 20, maxTextW - 5);
      sop.penutupBullets.forEach((runs) => drawSopBullet('•', runs, 22, 27));
      drawSopRichRuns(sop.penutupClosing, 20, maxTextW - 5);
      y += 3;

      renderSignaturePdf(doc, ctx.config, ori, y, pageW, pageH, ctx.currentUser, imageMap);
    } else if (sheet === 'lampiran_a' && st) {
      const dataA = buildLampiranAData(st, ctx.config.nama_sekolah);
      const stPhoto = getPreloadedImage(imageMap, st.foto_url);

      doc.setFont(pdfFont, 'italic');
      doc.setFontSize(8.5);
      doc.text('LAMPIRAN A', 15, y);
      doc.setFont(pdfFont, 'bold');
      doc.setFontSize(11.5);
      doc.text('IDENTITAS MURID DAMPINGAN', pageW / 2, y + 4.5, { align: 'center' });
      y += 8;

      const bodyRows = dataA.identityRows.map(([label, val], idx) => {
        if (idx === 0) {
          return [
            label,
            ':',
            val,
            {
              content: '',
              rowSpan: 8,
              styles: { halign: 'center' as const, valign: 'middle' as const },
            },
          ];
        }
        if (idx < 8) {
          return [label, ':', val];
        }
        return [label, ':', { content: val, colSpan: 2 }];
      });

      const mLampAId = buildPdfTableMetrics(ctx.config, 'lampiran_a_identitas', pageW - 30, 4);
      autoTable(doc, {
        startY: y,
        rowPageBreak: 'avoid',
        margin: {
          left: 15 + mLampAId.sideExtraMargin,
          right: 15 + mLampAId.sideExtraMargin,
        },
        theme: 'grid',
        body: bodyRows,
        styles: {
          ...gridBaseStyles,
          fontSize: mLampAId.fontSize,
          cellPadding: mLampAId.cellPaddingMm,
          ...(mLampAId.minCellHeightMm ? { minCellHeight: mLampAId.minCellHeightMm } : {}),
          lineColor: [15, 23, 42],
          lineWidth: 0.25,
        },
        columnStyles: {
          0: { cellWidth: mLampAId.colWidthsMm[0] },
          1: { cellWidth: mLampAId.colWidthsMm[1], halign: 'center' },
          2: { cellWidth: mLampAId.colWidthsMm[2] },
          3: { cellWidth: mLampAId.colWidthsMm[3] },
        },
        didDrawCell: (hookData) => {
          if (
            hookData.section === 'body' &&
            hookData.row.index === 0 &&
            hookData.column.index === 3
          ) {
            if (stPhoto) {
              const pad = 1.5;
              const fitted = fitDimensions(
                stPhoto.width,
                stPhoto.height,
                hookData.cell.width - pad * 2,
                hookData.cell.height - pad * 2
              );
              doc.addImage(
                stPhoto.dataUrl,
                'PNG',
                hookData.cell.x + (hookData.cell.width - fitted.w) / 2,
                hookData.cell.y + (hookData.cell.height - fitted.h) / 2,
                fitted.w,
                fitted.h
              );
            } else {
              doc.setFont(pdfFont, 'bold');
              doc.setFontSize(9);
              doc.setTextColor(15, 23, 42);
              doc.text(
                'Foto 4 × 6',
                hookData.cell.x + hookData.cell.width / 2,
                hookData.cell.y + hookData.cell.height / 2 + 1,
                { align: 'center' }
              );
            }
          }
        },
      });

      y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y) + 3.5;

      doc.setFont(pdfFont, 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(15, 23, 42);
      doc.text(dataA.deskripsiPrompt, 15, y + 2, { maxWidth: pageW - 30 });
      y += 4;

      autoTable(doc, {
        startY: y,
        rowPageBreak: 'avoid',
        margin: { left: 15, right: 15 },
        theme: 'grid',
        body: [[{ content: dataA.deskripsiDiri || ' ', styles: { minCellHeight: 15 } }]],
        styles: {
          ...gridBaseStyles,
          fontSize: 8.3,
          cellPadding: 1.8,
          lineColor: [15, 23, 42],
          lineWidth: 0.25,
        },
      });

      y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y) + 3.5;

      doc.setFont(pdfFont, 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(15, 23, 42);
      doc.text(dataA.langkahPrompt, 15, y + 2, { maxWidth: pageW - 30 });
      y += 4;

      const planChoicesText = 'Kuliah/Bekerja/Gap-year (lingkari yang sesuai)';

      const mLampALangkah = buildPdfTableMetrics(ctx.config, 'lampiran_a_langkah', pageW - 30, 1);
      autoTable(doc, {
        startY: y,
        rowPageBreak: 'avoid',
        margin: {
          left: 15 + mLampALangkah.sideExtraMargin,
          right: 15 + mLampALangkah.sideExtraMargin,
        },
        theme: 'grid',
        body: [
          [
            {
              content: dataA.langkahPencapaian || ' ',
              styles: { minCellHeight: Math.max(15, mLampALangkah.minCellHeightMm ?? 0) },
            },
          ],
          [planChoicesText],
          [`Jika kuliah, program studi yang akan dipilih: ${dataA.prodiPilihan}`],
          [
            {
              content: `Catatan Khusus Siswa:\n${dataA.catatanKhusus}`,
              styles: { minCellHeight: Math.max(15, mLampALangkah.minCellHeightMm ?? 0) },
            },
          ],
        ],
        styles: {
          ...gridBaseStyles,
          fontSize: mLampALangkah.fontSize,
          cellPadding: mLampALangkah.cellPaddingMm,
          ...(mLampALangkah.minCellHeightMm
            ? { minCellHeight: mLampALangkah.minCellHeightMm }
            : {}),
          lineColor: [15, 23, 42],
          lineWidth: 0.25,
        },
        columnStyles: {
          0: { cellWidth: mLampALangkah.colWidthsMm[0] },
        },
        didDrawCell: (hookData) => {
          if (
            hookData.section === 'body' &&
            hookData.row.index === 1 &&
            hookData.column.index === 0 &&
            dataA.rencanaLulus
          ) {
            const target = dataA.rencanaLulus;
            const pos = planChoicesText.indexOf(target);
            if (pos >= 0) {
              const padLeft = mLampALangkah.cellPaddingMm;
              doc.setFont(pdfFont, 'normal');
              doc.setFontSize(mLampALangkah.fontSize);
              const prefix = planChoicesText.slice(0, pos);
              const prefixW = doc.getTextWidth(prefix);
              const targetW = doc.getTextWidth(target);
              const cx = hookData.cell.x + padLeft + prefixW;
              const cy = hookData.cell.y + hookData.cell.height / 2;
              doc.setDrawColor(15, 23, 42);
              doc.setLineWidth(0.35);
              doc.roundedRect(cx - 1.1, cy - 2.35, targetW + 2.2, 4.7, 2.2, 2.2, 'S');
            }
          }
        },
      });
      y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y) + 3.5;
      renderSignaturePdf(doc, ctx.config, ori, y, pageW, pageH, ctx.currentUser, imageMap);
    } else if (sheet === 'lampiran_b' && st) {
      const visiblePeriodesMeta =
        ctx.visiblePeriodes && ctx.visiblePeriodes.length > 0
          ? EVALUASI_PERIODES.filter((p) => ctx.visiblePeriodes!.includes(p.value))
          : EVALUASI_PERIODES;
      const isAll = ctx.lampiranBPeriode === 'semua';
      const effectiveSinglePeriode: EvaluasiPeriode =
        ctx.lampiranBPeriode !== 'semua' &&
        visiblePeriodesMeta.some((p) => p.value === ctx.lampiranBPeriode)
          ? ctx.lampiranBPeriode
          : (visiblePeriodesMeta[visiblePeriodesMeta.length - 1]?.value ?? '6 Bulan');
      const periodeTitle = isAll
        ? visiblePeriodesMeta
            .map((p) => (p.value === '1 Tahun' ? '1 Tahun (12 Bulan)' : p.label))
            .join(', ')
        : effectiveSinglePeriode;
      const startSuffix = ctx.dummyMeta?.startDate
        ? ` · Mulai: ${formatShortIdDateExport(ctx.dummyMeta.startDate)}`
        : '';

      doc.setFont(pdfFont, 'bold');
      doc.setFontSize(12);
      doc.text('LAMPIRAN B — CATATAN PERKEMBANGAN MURID (5 ASPEK)', pageW / 2, y, {
        align: 'center',
      });
      y += 5;
      doc.setFont(pdfFont, 'normal');
      doc.setFontSize(9.5);
      doc.text(
        `Nama: ${st.nama_lengkap} · Kelas: ${st.kelas} · Periode: ${periodeTitle}${startSuffix}`,
        pageW / 2,
        y,
        { align: 'center' }
      );
      y += 5;

      if (!isAll) {
        doc.setFontSize(8.2);
        const itemWidths = visiblePeriodesMeta.map((p) => {
          const lbl =
            effectiveSinglePeriode === p.value ? `v ${p.label}` : p.label;
          return doc.getTextWidth(lbl) + 5;
        });
        const gap = 3;
        const totalStripW =
          itemWidths.reduce((acc, w) => acc + w, 0) + Math.max(0, visiblePeriodesMeta.length - 1) * gap;
        let sx = (pageW - totalStripW) / 2;
        visiblePeriodesMeta.forEach((p, idx) => {
          const isActiveP = effectiveSinglePeriode === p.value;
          const lbl = isActiveP ? `v ${p.label}` : p.label;
          const bw = itemWidths[idx];
          if (isActiveP) {
            doc.setDrawColor(15, 23, 42);
            doc.setLineWidth(0.3);
            doc.rect(sx, y - 3.3, bw, 4.8);
            doc.setFont(pdfFont, 'bold');
            doc.setTextColor(15, 23, 42);
          } else {
            doc.setFont(pdfFont, 'normal');
            doc.setTextColor(100, 116, 139);
          }
          doc.text(lbl, sx + bw / 2, y, { align: 'center' });
          sx += bw + gap;
        });
        doc.setTextColor(15, 23, 42);
        y += 4.5;
      } else {
        y += 1.5;
      }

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

      if (isAll) {
        const rekapHeads = [
          'No',
          'Aspek',
          ...visiblePeriodesMeta.map((p) => {
            const baseLbl = p.value === '1 Tahun' ? '1 Tahun (12 Bln)' : p.label;
            const rangeLbl = ctx.dummyMeta?.periodRanges?.[p.value];
            return rangeLbl ? `${baseLbl}\n${rangeLbl}` : baseLbl;
          }),
        ];
        const mLampBRekap = buildPdfTableMetrics(
          ctx.config,
          'lampiran_b_rekap',
          pageW - 30,
          rekapHeads.length
        );
        const rekapColStyles: Record<number, { cellWidth: number; halign?: 'center'; fontStyle?: 'bold' }> = {};
        mLampBRekap.colWidthsMm.forEach((cw, ci) => {
          rekapColStyles[ci] = {
            cellWidth: cw,
            ...(ci === 0 ? { halign: 'center' } : {}),
            ...(ci === 1 ? { fontStyle: 'bold' } : {}),
          };
        });
        autoTable(doc, {
          startY: y,
          rowPageBreak: 'avoid',
          margin: {
            left: 15 + mLampBRekap.sideExtraMargin,
            right: 15 + mLampBRekap.sideExtraMargin,
          },
          theme: 'grid',
          head: [rekapHeads],
          body: aspectRows.map((r) => [
            r.no,
            r.label,
            ...visiblePeriodesMeta.map(
              (p) => getSnapshotForPeriode(st.perkembangan, p.value)[r.key] || '-'
            ),
          ]),
          styles: {
            ...gridBaseStyles,
            fontSize: mLampBRekap.fontSize,
            cellPadding: mLampBRekap.cellPaddingMm,
            ...(mLampBRekap.minCellHeightMm ? { minCellHeight: mLampBRekap.minCellHeightMm } : {}),
          },
          headStyles: gridHeadStyles,
          columnStyles: rekapColStyles,
        });
      } else {
        const snap = getSnapshotForPeriode(st.perkembangan, effectiveSinglePeriode);
        const mLampBSingle = buildPdfTableMetrics(ctx.config, 'lampiran_b_single', pageW - 30, 3);
        autoTable(doc, {
          startY: y,
          rowPageBreak: 'avoid',
          margin: {
            left: 15 + mLampBSingle.sideExtraMargin,
            right: 15 + mLampBSingle.sideExtraMargin,
          },
          theme: 'grid',
          head: [
            [
              'No',
              'Aspek Perkembangan',
              `Catatan Capaian & Pembinaan Guru Wali (${effectiveSinglePeriode})`,
            ],
          ],
          body: aspectRows.map((r) => [r.no, r.label, snap[r.key] || '-']),
          styles: {
            ...gridBaseStyles,
            fontSize: mLampBSingle.fontSize,
            cellPadding: mLampBSingle.cellPaddingMm,
            ...(mLampBSingle.minCellHeightMm ? { minCellHeight: mLampBSingle.minCellHeightMm } : {}),
          },
          headStyles: gridHeadStyles,
          columnStyles: {
            0: { cellWidth: mLampBSingle.colWidthsMm[0], halign: 'center' },
            1: { cellWidth: mLampBSingle.colWidthsMm[1], fontStyle: 'bold' },
            2: { cellWidth: mLampBSingle.colWidthsMm[2] },
          },
        });
      }
      y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y) + 4;
      renderSignaturePdf(doc, ctx.config, ori, y, pageW, pageH, ctx.currentUser, imageMap);
    } else if (sheet === 'lampiran_c') {
      const dummySuffixC = ctx.dummyMeta
        ? ` · Kebutuhan ${ctx.dummyMeta.activeMonths} Bulan (${formatShortIdDateExport(
            ctx.dummyMeta.startDate
          )} s.d. ${formatShortIdDateExport(ctx.dummyMeta.effectiveEndDate)})`
        : '';
      doc.setFont(pdfFont, 'bold');
      doc.setFontSize(12);
      doc.text('LAMPIRAN C — REKAP PERTEMUAN & JURNAL PERWALIAN', pageW / 2, y, {
        align: 'center',
      });
      y += 5;
      doc.setFont(pdfFont, 'normal');
      doc.setFontSize(9.5);
      doc.text(
        `Tahun Ajaran ${ctx.config.tahun_ajaran}${
          scopedStudentOnly && st ? ` · Murid: ${st.nama_lengkap} (${st.kelas})` : ''
        }${dummySuffixC}`,
        pageW / 2,
        y,
        { align: 'center' }
      );
      y += 6;

      const mLampC = buildPdfTableMetrics(ctx.config, 'lampiran_c_rekap', pageW - 30, 6);
      const lampCPad = mLampC.cellPaddingMm;
      const lampCFontSize = mLampC.fontSize;
      const lampCLineH = Math.max(3.0, lampCFontSize * 0.42);
      const lampCBaseMinH = Math.max(14, mLampC.minCellHeightMm ?? 0);
      const lampCInnerW = Math.max(15, mLampC.colWidthsMm[3] - lampCPad * 2 - 0.3);
      const lampCTopicGap = 0.6;
      const lampCCol3Layouts = sheetLogs.map((l) => {
        const topikText = (l.topik || '').trim();
        const uraianText = (l.uraian || '').trim();
        doc.setFontSize(lampCFontSize);
        doc.setFont(pdfFont, 'bold');
        const topicLines = topikText
          ? (doc.splitTextToSize(topikText, lampCInnerW) as string[])
          : [];
        doc.setFont(pdfFont, 'normal');
        const bodyLines = uraianText
          ? (doc.splitTextToSize(uraianText, lampCInnerW) as string[])
          : [];
        const totalLines = topicLines.length + bodyLines.length;
        const gapMm = topicLines.length > 0 && bodyLines.length > 0 ? lampCTopicGap : 0;
        const requiredH =
          totalLines > 0
            ? lampCPad * 2 + totalLines * lampCLineH + gapMm + 0.8
            : lampCBaseMinH;
        return {
          topicLines,
          bodyLines,
          gapMm,
          minCellHeight: Math.max(lampCBaseMinH, Number(requiredH.toFixed(2))),
        };
      });

      autoTable(doc, {
        startY: y,
        rowPageBreak: 'avoid',
        margin: {
          left: 15 + mLampC.sideExtraMargin,
          right: 15 + mLampC.sideExtraMargin,
        },
        theme: 'grid',
        head: [['No', 'Tanggal / Sesi', 'Murid & Bidang', 'Topik & Uraian', 'Tindak Lanjut', 'Foto']],
        body:
          sheetLogs.length > 0
            ? sheetLogs.map((l, idx) => {
                const validDocPhoto =
                  isActivityPhotoUrl(l.foto_url, st?.foto_url, sheetStudents) &&
                  Boolean(getPreloadedImage(imageMap, l.foto_url));
                return [
                  idx + 1,
                  `${l.tanggal}\nSesi ${l.sesi_ke}`,
                  `${l.student_name}\n${l.kategori}`,
                  {
                    content: '',
                    styles: {
                      minCellHeight: lampCCol3Layouts[idx]?.minCellHeight ?? lampCBaseMinH,
                    },
                  },
                  l.tindak_lanjut || '-',
                  validDocPhoto ? '' : '-',
                ];
              })
            : [['-', '-', '-', 'Belum ada catatan pertemuan perwalian.', '-', '-']],
        styles: {
          ...gridBaseStyles,
          fontSize: lampCFontSize,
          cellPadding: lampCPad,
          minCellHeight: lampCBaseMinH,
        },
        headStyles: gridHeadStyles,
        columnStyles: {
          0: { cellWidth: mLampC.colWidthsMm[0], halign: 'center' },
          1: { cellWidth: mLampC.colWidthsMm[1] },
          2: { cellWidth: mLampC.colWidthsMm[2] },
          3: { cellWidth: mLampC.colWidthsMm[3] },
          4: { cellWidth: mLampC.colWidthsMm[4] },
          5: { cellWidth: mLampC.colWidthsMm[5], halign: 'center' },
        },
        didDrawCell: (data) => {
          if (data.section === 'body' && data.column.index === 3 && sheetLogs.length > 0) {
            const layout = lampCCol3Layouts[data.row.index];
            if (layout) {
              let ty = data.cell.y + lampCPad + lampCFontSize * 0.31;
              const maxBaselineY = data.cell.y + data.cell.height - lampCPad * 0.4;
              doc.setTextColor(15, 23, 42);
              doc.setFontSize(lampCFontSize);
              if (layout.topicLines.length > 0) {
                doc.setFont(pdfFont, 'bold');
                layout.topicLines.forEach((tl) => {
                  if (ty <= maxBaselineY) {
                    doc.text(tl, data.cell.x + lampCPad, ty);
                  }
                  ty += lampCLineH;
                });
              }
              if (layout.bodyLines.length > 0) {
                ty += layout.gapMm;
                doc.setFont(pdfFont, 'normal');
                layout.bodyLines.forEach((bl) => {
                  if (ty <= maxBaselineY) {
                    doc.text(bl, data.cell.x + lampCPad, ty);
                  }
                  ty += lampCLineH;
                });
              }
            }
          }
          if (data.section === 'body' && data.column.index === 5) {
            const rowLog = sheetLogs[data.row.index];
            const validDoc = rowLog
              ? isActivityPhotoUrl(rowLog.foto_url, st?.foto_url, sheetStudents)
              : false;
            const asset =
              validDoc && rowLog?.foto_url ? getPreloadedImage(imageMap, rowLog.foto_url) : null;
            if (asset) {
              const pad = 1.5;
              const fitted = fitDimensions(
                asset.width,
                asset.height,
                data.cell.width - pad * 2,
                data.cell.height - pad * 2
              );
              doc.addImage(
                asset.dataUrl,
                'PNG',
                data.cell.x + (data.cell.width - fitted.w) / 2,
                data.cell.y + (data.cell.height - fitted.h) / 2,
                fitted.w,
                fitted.h
              );
            }
          }
        },
      });
      y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y) + 4;
      renderSignaturePdf(doc, ctx.config, ori, y, pageW, pageH, ctx.currentUser, imageMap);
    } else if (sheet === 'lampiran_d') {
      const sessCount = Math.min(9, Math.max(1, ctx.activeSessionCount ?? 9));
      const dummySuffixD = ctx.dummyMeta
        ? ` · Kebutuhan ${ctx.dummyMeta.activeMonths} Bulan (${formatShortIdDateExport(
            ctx.dummyMeta.startDate
          )} s.d. ${formatShortIdDateExport(ctx.dummyMeta.effectiveEndDate)})`
        : '';
      doc.setFont(pdfFont, 'bold');
      doc.setFontSize(12);
      doc.text(`LAMPIRAN D — DAFTAR HADIR PERTEMUAN PERWALIAN (SESI 1–${sessCount})`, pageW / 2, y, {
        align: 'center',
      });
      y += 5;
      doc.setFont(pdfFont, 'normal');
      doc.setFontSize(9.5);
      doc.text(
        `Tahun Ajaran ${ctx.config.tahun_ajaran}${
          scopedStudentOnly && st ? ` · Murid: ${st.nama_lengkap} (${st.kelas})` : ''
        }${dummySuffixD}`,
        pageW / 2,
        y,
        { align: 'center' }
      );
      y += 6;

      const mLampD = buildPdfTableMetrics(
        ctx.config,
        'lampiran_d_hadir',
        pageW - 30,
        4 + sessCount
      );
      const sessionColStyles: Record<number, { cellWidth: number; halign: 'center' }> = {};
      for (let i = 0; i < sessCount; i++) {
        sessionColStyles[3 + i] = {
          cellWidth: mLampD.colWidthsMm[3 + i],
          halign: 'center',
        };
      }

      autoTable(doc, {
        startY: y,
        rowPageBreak: 'avoid',
        margin: {
          left: 15 + mLampD.sideExtraMargin,
          right: 15 + mLampD.sideExtraMargin,
        },
        theme: 'grid',
        head: [
          [
            'No',
            'Nama Murid',
            'Kelas',
            ...Array.from({ length: sessCount }, (_, i) => String(i + 1)),
            '%',
          ],
        ],
        body: sheetStudents.map((s, idx) => {
          const sliced = Array.from({ length: sessCount }, (_, i) => Boolean(s.kehadiran?.[i]));
          return [
            idx + 1,
            s.nama_lengkap,
            s.kelas,
            ...sliced.map((v) => (v ? '' : '—')),
            `${calcAttendancePct(sliced)}%`,
          ];
        }),
        styles: {
          ...gridBaseStyles,
          fontSize: mLampD.fontSize,
          cellPadding: mLampD.cellPaddingMm,
          ...(mLampD.minCellHeightMm ? { minCellHeight: mLampD.minCellHeightMm } : {}),
        },
        headStyles: { ...gridHeadStyles, halign: 'center' },
        columnStyles: {
          0: { cellWidth: mLampD.colWidthsMm[0], halign: 'center' },
          1: { cellWidth: mLampD.colWidthsMm[1] },
          2: { cellWidth: mLampD.colWidthsMm[2] },
          ...sessionColStyles,
          [3 + sessCount]: {
            cellWidth: mLampD.colWidthsMm[3 + sessCount],
            halign: 'center',
            fontStyle: 'bold',
          },
        },
        didDrawCell: (data) => {
          if (
            data.section === 'body' &&
            data.column.index >= 3 &&
            data.column.index < 3 + sessCount
          ) {
            const stu = sheetStudents[data.row.index];
            const sessIdx = data.column.index - 3;
            if (stu && Boolean(stu.kehadiran?.[sessIdx])) {
              const cx = data.cell.x + data.cell.width / 2;
              const cy = data.cell.y + data.cell.height / 2;
              doc.setDrawColor(15, 23, 42);
              doc.setLineWidth(0.45);
              doc.line(cx - 1.3, cy + 0.1, cx - 0.3, cy + 1.1);
              doc.line(cx - 0.3, cy + 1.1, cx + 1.5, cy - 1.1);
            }
          }
        },
      });
      y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y) + 3.5;

      if (ctx.dummyMeta?.sessionDates && ctx.dummyMeta.sessionDates.length > 0) {
        const schedText = `Jadwal Sesi Pertemuan (Sesi 1–${sessCount}): ${ctx.dummyMeta.sessionDates
          .map((d, i) => `(${i + 1}) ${formatShortIdDateExport(d)}`)
          .join(' · ')}`;
        autoTable(doc, {
          startY: y,
          rowPageBreak: 'avoid',
          margin: { left: 15, right: 15 },
          theme: 'grid',
          body: [[schedText]],
          styles: {
            ...gridBaseStyles,
            fontSize: 7.8,
            cellPadding: 2,
            fillColor: [248, 250, 252],
            lineColor: [148, 163, 184],
          },
        });
        y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y) + 4;
      } else {
        y += 0.5;
      }

      renderSignaturePdf(doc, ctx.config, ori, y, pageW, pageH, ctx.currentUser, imageMap);
    } else if (sheet === 'lampiran_e' && st) {
      doc.setFont(pdfFont, 'bold');
      doc.setFontSize(11.5);
      doc.text(
        'LAMPIRAN E — DOKUMENTASI FOTO & FORMULIR DATA DETAIL PESERTA DIDIK (BK)',
        pageW / 2,
        y,
        { align: 'center' }
      );
      y += 4.8;
      doc.setFont(pdfFont, 'italic');
      doc.setFontSize(9);
      doc.text(
        'Rahasia Profesional Layanan Bimbingan & Konseling',
        pageW / 2,
        y,
        { align: 'center' }
      );
      y += 6;

      // Section A: Documentation Photos (exclude student pas foto)
      const studentOwnPhotos = ctx.logs.filter(
        (l) => isActivityPhotoUrl(l.foto_url, st.foto_url, ctx.students) && l.student_id === st.id
      );
      const docPhotos = (
        studentOwnPhotos.length > 0
          ? studentOwnPhotos
          : ctx.logs.filter((l) => isActivityPhotoUrl(l.foto_url, st.foto_url, ctx.students))
      ).slice(0, 3);

      doc.setFont(pdfFont, 'bold');
      doc.setFontSize(9.5);
      doc.text('A. Dokumentasi Foto Kegiatan Pendampingan', 15, y);
      y += 3;

      if (docPhotos.length > 0) {
        const gap = 4;
        const cardW = (pageW - 30 - gap * 2) / 3;
        const cardH = 34;
        docPhotos.forEach((l, idx) => {
          const cx = 15 + idx * (cardW + gap);
          doc.setDrawColor(51, 65, 85);
          doc.setLineWidth(0.25);
          doc.rect(cx, y, cardW, cardH);
          const photoAsset = getPreloadedImage(imageMap, l.foto_url);
          if (photoAsset) {
            const fitted = fitDimensions(photoAsset.width, photoAsset.height, cardW - 3, 22);
            doc.addImage(
              photoAsset.dataUrl,
              'PNG',
              cx + (cardW - fitted.w) / 2,
              y + 1.5 + (22 - fitted.h) / 2,
              fitted.w,
              fitted.h
            );
          } else {
            doc.setFont(pdfFont, 'italic');
            doc.setFontSize(7.5);
            doc.text('Foto tidak tersedia', cx + cardW / 2, y + 12, { align: 'center' });
          }
          doc.setFont(pdfFont, 'bold');
          doc.setFontSize(7.8);
          const title = (l.topik || '-').slice(0, 34);
          doc.text(title, cx + cardW / 2, y + 27.5, { align: 'center' });
          doc.setFont(pdfFont, 'normal');
          doc.setFontSize(7.2);
          doc.text(l.tanggal || '', cx + cardW / 2, y + 31.5, { align: 'center' });
        });
        y += cardH + 6;
      } else {
        doc.setFont(pdfFont, 'italic');
        doc.setFontSize(8.5);
        doc.setTextColor(100, 116, 139);
        doc.text('Belum ada foto dokumentasi pada jurnal pertemuan.', 15, y + 3.5);
        doc.setTextColor(15, 23, 42);
        y += 8;
      }

      doc.setFont(pdfFont, 'bold');
      doc.setFontSize(9.5);
      doc.text(
        `B. Formulir Data Detail Peserta Didik (Bagian A–F) — ${st.nama_lengkap} (${st.kelas})`,
        15,
        y
      );
      y += 2.5;

      const mLampE = buildPdfTableMetrics(ctx.config, 'lampiran_e_bk', pageW - 30, 2);
      autoTable(doc, {
        startY: y,
        rowPageBreak: 'avoid',
        margin: {
          left: 15 + mLampE.sideExtraMargin,
          right: 15 + mLampE.sideExtraMargin,
        },
        theme: 'grid',
        body: [
          [
            'Bagian A (Identitas & Keluarga)',
            `Anak ke-${st.bk_detail?.a7_anak_ke || '-'} dari ${st.bk_detail?.a8_jumlah_saudara || '-'} bersaudara · Tinggal bersama: ${st.bk_detail?.a10_tinggal_bersama || '-'} · Jarak: ${st.bk_detail?.a11_jarak_rumah || '-'} (${st.bk_detail?.a12_transportasi || '-'}) · Kontak Darurat: ${st.bk_detail?.a18_wali_kontak_darurat || '-'}`,
          ],
          [
            'Bagian B (Kesehatan Fisik & Psikis)',
            `TB/BB: ${st.bk_detail?.b_tinggi_berat || '-'} · Gol. Darah: ${st.bk_detail?.b_golongan_darah || '-'} · Riwayat: ${st.bk_detail?.b_riwayat_penyakit || '-'} · Psikis: ${st.bk_detail?.b_kondisi_psikis || '-'}`,
          ],
          [
            'Bagian C (Akademik & Belajar)',
            `Mapel Disukai: ${st.bk_detail?.c_mapel_disukai || '-'} · Sulit: ${st.bk_detail?.c_mapel_sulit || '-'} · Hambatan: ${st.bk_detail?.c_hambatan_akademik || '-'} · Prestasi: ${st.bk_detail?.c_prestasi_akademik || '-'}`,
          ],
          [
            'Bagian D (Pribadi & Sosial)',
            `Kelebihan: ${st.bk_detail?.d_sifat_kelebihan || '-'} · Organisasi: ${st.bk_detail?.d_organisasi_ekskul || '-'} · Hubungan Sosial: ${st.bk_detail?.d_hubungan_teman_sebaya || '-'}`,
          ],
          [
            'Bagian E (Karir & Masa Depan)',
            `Cita-cita: ${st.bk_detail?.e_cita_cita || '-'} · Rencana Lulus: ${st.bk_detail?.e_rencana_setelah_lulus || '-'} · Pilihan Studi/Kerja: ${st.bk_detail?.e_pilihan_studi_kerja || '-'}`,
          ],
          [
            'Bagian F (Harapan Layanan BK)',
            `Harapan: ${st.bk_detail?.f_harapan_layanan_bk || '-'} · Topik Konseling: ${st.bk_detail?.f_topik_konseling_diinginkan || '-'} · Kesediaan Ortu: ${st.bk_detail?.f_kesediaan_orang_tua || '-'}`,
          ],
        ],
        styles: {
          ...gridBaseStyles,
          fontSize: mLampE.fontSize,
          cellPadding: mLampE.cellPaddingMm,
          ...(mLampE.minCellHeightMm ? { minCellHeight: mLampE.minCellHeightMm } : {}),
        },
        columnStyles: {
          0: { fontStyle: 'bold', cellWidth: mLampE.colWidthsMm[0], fillColor: [248, 250, 252] },
          1: { cellWidth: mLampE.colWidthsMm[1] },
        },
      });
      y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y) + 4;
      renderSignaturePdf(doc, ctx.config, ori, y, pageW, pageH, ctx.currentUser, imageMap);
    }
  });

  doc.save(`Laporan_SOP_F4_${rootCtx.selectedDoc}${buildExportFileSuffix(rootCtx)}.pdf`);
}

function makeWordImageRun(asset: ExportImageAsset, maxW: number, maxH: number): ImageRun {
  const fitted = fitDimensions(asset.width, asset.height, maxW, maxH);
  return new ImageRun({
    type: 'png',
    data: asset.bytes,
    transformation: {
      width: Math.round(fitted.w),
      height: Math.round(fitted.h),
    },
  });
}

function buildKopWordNodes(
  config: WcPrintConfig,
  imageMap: Map<string, ExportImageAsset | null>
): (Paragraph | Table)[] {
  const leftImg = getPreloadedImage(imageMap, config.logo_kiri);
  const rightImg = getPreloadedImage(imageMap, config.logo_kanan);
  const leftPx = clampExportLogoPx(config.logo_kiri_size);
  const rightPx = clampExportLogoPx(config.logo_kanan_size);

  const noSideBorder = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
  const bottomDoubleBorder = { style: BorderStyle.DOUBLE, size: 12, color: '0F172A' };
  const cellBorders = {
    top: noSideBorder,
    left: noSideBorder,
    right: noSideBorder,
    bottom: bottomDoubleBorder,
  };

  const kopTextParas = config.kop_lines.map(
    (line, idx) =>
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: {
          before: idx === 0 ? 0 : 15,
          after: idx === config.kop_lines.length - 1 ? 40 : 25,
        },
        children: [
          new TextRun({
            text: line.text || '',
            font: resolveWordFontName(line.fontFamily || config.doc_font),
            bold: line.bold,
            italics: line.italic,
            underline: line.underline ? {} : undefined,
            size: Math.round((line.fontSize || 10) * 2),
          }),
        ],
      })
  );

  const kopTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: {
      top: noSideBorder,
      left: noSideBorder,
      right: noSideBorder,
      bottom: bottomDoubleBorder,
      insideHorizontal: noSideBorder,
      insideVertical: noSideBorder,
    },
    rows: [
      new TableRow({
        children: [
          new TableCell({
            width: { size: 16, type: WidthType.PERCENTAGE },
            verticalAlign: VerticalAlign.CENTER,
            borders: cellBorders,
            margins: { top: 40, bottom: 100, left: 40, right: 60 },
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: leftImg ? [makeWordImageRun(leftImg, leftPx, leftPx)] : [],
              }),
            ],
          }),
          new TableCell({
            width: { size: 68, type: WidthType.PERCENTAGE },
            verticalAlign: VerticalAlign.CENTER,
            borders: cellBorders,
            margins: { top: 40, bottom: 100, left: 60, right: 60 },
            children: kopTextParas.length > 0 ? kopTextParas : [new Paragraph({ children: [] })],
          }),
          new TableCell({
            width: { size: 16, type: WidthType.PERCENTAGE },
            verticalAlign: VerticalAlign.CENTER,
            borders: cellBorders,
            margins: { top: 40, bottom: 100, left: 60, right: 40 },
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: rightImg ? [makeWordImageRun(rightImg, rightPx, rightPx)] : [],
              }),
            ],
          }),
        ],
      }),
    ],
  });

  return [kopTable];
}

function buildSignatureWordNodes(
  config: WcPrintConfig,
  orientation: PaperOrientation,
  currentUser?: WcUser | null,
  imageMap?: Map<string, ExportImageAsset | null>
): (Paragraph | Table)[] {
  const { sig, leftRows, rightRows } = resolveSignatureColumns(config, orientation, currentUser);
  const wordFont = resolveWordFontName(config.doc_font);
  const align =
    sig.ttd_align === 'center'
      ? AlignmentType.CENTER
      : sig.ttd_align === 'right'
        ? AlignmentType.RIGHT
        : sig.ttd_align === 'justify'
          ? AlignmentType.JUSTIFIED
          : AlignmentType.LEFT;

  const showMaster = config.ttd_show_images !== false;
  const kepsekAsset =
    showMaster && config.ttd_show_kepsek !== false && imageMap
      ? getPreloadedImage(imageMap, config.ttd_kepsek_url)
      : null;
  const stempelAsset =
    showMaster && config.ttd_show_stempel !== false && imageMap
      ? getPreloadedImage(imageMap, config.stempel_kepsek_url)
      : null;
  const guruUrl = currentUser?.ttd_url || config.ttd_guru_url;
  const guruAsset =
    showMaster && config.ttd_show_guru !== false && imageMap
      ? getPreloadedImage(imageMap, guruUrl)
      : null;

  const leftRole: 'kepsek' | 'guru' = sig.ttd_layout === 'guru_kepsek' ? 'guru' : 'kepsek';
  const rightRole: 'kepsek' | 'guru' = sig.ttd_layout === 'guru_kepsek' ? 'kepsek' : 'guru';

  const toParas = (rows: SignatureRow[], role: 'kepsek' | 'guru', colShiftPx = 0) => {
    const hasExplicit = rows.some((r) => r.spacerBefore !== undefined);
    const fallbackIdx = Math.max(1, rows.length - 2);
    const asset = role === 'kepsek' ? kepsekAsset : guruAsset;
    const colStempel = role === 'kepsek' ? stempelAsset : null;
    const rawT = role === 'kepsek' ? sig.ttd_kepsek_transform : sig.ttd_guru_transform;
    const scale = Math.min(4.5, Math.max(0.2, rawT?.scale ?? 1));
    const stempelT = sig.stempel_kepsek_transform;
    const stempelScale = Math.min(4.5, Math.max(0.2, stempelT?.scale ?? 1));
    const offsetX = rawT?.x ?? 0;
    const offsetY = rawT?.y ?? 0;
    const hasImg = Boolean(asset || colStempel);
    const totalColShift = (sig.ttd_offset_x || 0) + colShiftPx;
    const baseIndent = totalColShift > 0 ? Math.round(totalColShift * 15) : undefined;

    const buildGraphicChildren = () => {
      const runs: (ImageRun | TextRun)[] = [];
      if (colStempel) {
        const stempelDim = Math.round(90 * stempelScale);
        runs.push(makeWordImageRun(colStempel, stempelDim, stempelDim));
      }
      if (colStempel && asset) {
        runs.push(new TextRun({ text: ' ', font: wordFont }));
      }
      if (asset) {
        const maxW = Math.round(136 * scale);
        const maxH = Math.round(Math.max(44, Math.min(76, (sig.ttd_spacer || 48) + 10)) * scale);
        runs.push(makeWordImageRun(asset, maxW, maxH));
      }
      return runs;
    };

    const paras: Paragraph[] = [];
    let imgInserted = false;
    rows.forEach((r, idx) => {
      const applySpacer =
        r.spacerBefore !== undefined ? r.spacerBefore : !hasExplicit && idx === fallbackIdx;
      if (applySpacer && hasImg && !imgInserted) {
        imgInserted = true;
        const imgIndent = Math.max(0, Math.round((totalColShift + offsetX) * 15));
        paras.push(
          new Paragraph({
            alignment: align,
            indent: imgIndent > 0 ? { left: imgIndent } : undefined,
            spacing: {
              before: Math.max(20, Math.round(80 + offsetY * 10)),
              after: 40,
            },
            children: buildGraphicChildren(),
          })
        );
      }
      paras.push(
        new Paragraph({
          alignment: align,
          indent: baseIndent ? { left: baseIndent } : undefined,
          spacing: {
            before:
              applySpacer && !hasImg ? Math.round((sig.ttd_spacer || 48) * 15) : 30,
            after: 20,
          },
          children: [
            new TextRun({
              text: r.text || ' ',
              font: wordFont,
              bold: r.bold,
              underline: r.underline ? {} : undefined,
              size: 21,
            }),
          ],
        })
      );
    });
    if (hasImg && !imgInserted) {
      paras.push(
        new Paragraph({
          alignment: align,
          spacing: { before: 80, after: 40 },
          children: buildGraphicChildren(),
        })
      );
    }
    return paras;
  };

  if (sig.ttd_layout === 'stacked') {
    return [
      new Paragraph({ spacing: { before: 240 }, children: [] }),
      ...toParas(leftRows, leftRole, sig.ttd_left_offset_x ?? 0),
      new Paragraph({ spacing: { before: 180 }, children: [] }),
      ...toParas(rightRows, rightRole, sig.ttd_right_offset_x ?? 0),
    ];
  }

  const noBorders = {
    top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  };

  return [
    new Paragraph({ spacing: { before: 240 }, children: [] }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: {
        ...noBorders,
        insideHorizontal: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
        insideVertical: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
      },
      rows: [
        new TableRow({
          cantSplit: true,
          children: [
            new TableCell({
              borders: noBorders,
              width: { size: 50, type: WidthType.PERCENTAGE },
              children: toParas(leftRows, leftRole, sig.ttd_left_offset_x ?? 0),
            }),
            new TableCell({
              borders: noBorders,
              width: { size: 50, type: WidthType.PERCENTAGE },
              children: toParas(rightRows, rightRole, sig.ttd_right_offset_x ?? 0),
            }),
          ],
        }),
      ],
    }),
  ];
}

function makeWordTable(
  headers: string[],
  rows: string[][],
  fontName?: string,
  tableStyle?: Required<TableStyleConfig>
): Table {
  const cellBorder = { style: BorderStyle.SINGLE, size: 6, color: '334155' };
  const tableBorders = {
    top: cellBorder,
    bottom: cellBorder,
    left: cellBorder,
    right: cellBorder,
    insideHorizontal: cellBorder,
    insideVertical: cellBorder,
  };
  const padY = tableStyle ? Math.round(tableStyle.cellPadPx * 15) : 80;
  const padX = tableStyle ? Math.round(Math.max(4, tableStyle.cellPadPx * 1.25) * 15) : 110;
  const cellMargins = { top: padY, bottom: padY, left: padX, right: padX };
  const fontHalfPt = tableStyle ? Math.round(tableStyle.fontSizePt * 2) : 18;
  const subHalfPt = Math.max(12, fontHalfPt - 3);
  const rowHeight =
    tableStyle && tableStyle.minRowHeightPx > 0
      ? { value: Math.round(tableStyle.minRowHeightPx * 15), rule: HeightRule.ATLEAST }
      : undefined;
  const getColWidth = (ci: number) =>
    tableStyle && tableStyle.colWidths[ci]
      ? { size: tableStyle.colWidths[ci], type: WidthType.PERCENTAGE }
      : undefined;

  return new Table({
    width: { size: tableStyle?.widthPct ?? 100, type: WidthType.PERCENTAGE },
    alignment: AlignmentType.CENTER,
    borders: tableBorders,
    rows: [
      new TableRow({
        tableHeader: true,
        cantSplit: true,
        children: headers.map((h, hi) => {
          const lines = (h || '').split('\n');
          return new TableCell({
            shading: { fill: 'F1F5F9' },
            margins: cellMargins,
            width: getColWidth(hi),
            children: lines.map(
              (lineTxt, li) =>
                new Paragraph({
                  spacing: { before: li > 0 ? 20 : 0, after: 0 },
                  children: [
                    new TextRun({
                      text: lineTxt,
                      font: fontName,
                      bold: li === 0,
                      size: li === 0 ? fontHalfPt : subHalfPt,
                      color: li === 0 ? undefined : '475569',
                    }),
                  ],
                })
            ),
          });
        }),
      }),
      ...rows.map(
        (r) =>
          new TableRow({
            cantSplit: true,
            height: rowHeight,
            children: r.map(
              (cell, ci) =>
                new TableCell({
                  margins: cellMargins,
                  width: getColWidth(ci),
                  children: [
                    new Paragraph({
                      children: [new TextRun({ text: cell || '-', font: fontName, size: fontHalfPt })],
                    }),
                  ],
                })
            ),
          })
      ),
    ],
  });
}

function makeCanvasAsset(
  wPx: number,
  hPx: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void
): ExportImageAsset | null {
  if (typeof document === 'undefined') return null;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(2, Math.round(wPx));
    canvas.height = Math.max(2, Math.round(hPx));
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    draw(ctx, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/png');
    return {
      dataUrl,
      bytes: dataUrlToUint8Array(dataUrl),
      width: canvas.width,
      height: canvas.height,
    };
  } catch {
    return null;
  }
}

function makeWordLeftOrnamentAsset(accentColor: string, secondaryColor: string): ExportImageAsset | null {
  return makeCanvasAsset(520, 520, (ctx) => {
    ctx.scale(2, 2);
    ctx.fillStyle = accentColor;
    ctx.beginPath();
    ctx.moveTo(0, 38);
    ctx.bezierCurveTo(122, 40, 198, 130, 198, 260);
    ctx.lineTo(0, 260);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = secondaryColor;
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(0, 70);
    ctx.bezierCurveTo(102, 72, 174, 146, 174, 260);
    ctx.stroke();

    ctx.strokeStyle = secondaryColor;
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.setLineDash([10, 10]);
    ctx.beginPath();
    ctx.moveTo(0, 42);
    ctx.bezierCurveTo(138, 46, 218, 134, 218, 260);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = accentColor;
    ctx.beginPath();
    ctx.arc(198, 182, 14, 0, Math.PI * 2);
    ctx.fill();
  });
}

function makeWordRightOrnamentAsset(accentColor: string): ExportImageAsset | null {
  return makeCanvasAsset(680, 300, (ctx) => {
    ctx.scale(2, 2);
    ctx.strokeStyle = accentColor;
    ctx.lineWidth = 4;
    ctx.lineJoin = 'miter';
    ctx.beginPath();
    ctx.moveTo(45, 150);
    ctx.lineTo(150, 56);
    ctx.lineTo(226, 56);
    ctx.lineTo(290, 0);
    ctx.stroke();

    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.moveTo(120, 150);
    ctx.lineTo(185, 92);
    ctx.lineTo(252, 92);
    ctx.lineTo(340, 14);
    ctx.stroke();

    ctx.fillStyle = accentColor;
    ctx.beginPath();
    ctx.moveTo(296, 0);
    ctx.lineTo(318, 0);
    ctx.lineTo(266, 46);
    ctx.lineTo(244, 46);
    ctx.closePath();
    ctx.fill();

    ctx.globalAlpha = 0.88;
    ctx.beginPath();
    ctx.moveTo(272, 150);
    ctx.lineTo(340, 88);
    ctx.lineTo(340, 104);
    ctx.lineTo(289, 150);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;
  });
}

function makeWordRoundedDividerAsset(
  accentColor: string,
  widthPx: number,
  heightPx: number
): ExportImageAsset | null {
  const scale = 3;
  return makeCanvasAsset(widthPx * scale, heightPx * scale, (ctx, w, h) => {
    const r = h / 2;
    ctx.fillStyle = accentColor;
    ctx.beginPath();
    ctx.moveTo(r, 0);
    ctx.lineTo(w - r, 0);
    ctx.arcTo(w, 0, w, r, r);
    ctx.arcTo(w, h, w - r, h, r);
    ctx.lineTo(r, h);
    ctx.arcTo(0, h, 0, r, r);
    ctx.arcTo(0, 0, r, 0, r);
    ctx.closePath();
    ctx.fill();
  });
}

function makeWordPillBadgeAsset(opts: {
  bgColor: string;
  textColor: string;
  mainText: string;
  subText?: string;
  minWidthPx: number;
  maxWidthPx: number;
  mainPt: number;
  subPt: number;
  fontFamily: string;
}): { asset: ExportImageAsset; dispW: number; dispH: number } | null {
  if (typeof document === 'undefined') return null;
  try {
    const probe = document.createElement('canvas').getContext('2d');
    if (!probe) return null;
    const mainPx = opts.mainPt * (96 / 72);
    const subPx = opts.subPt * (96 / 72);
    const hasSub = Boolean(opts.subText?.trim());
    probe.font = `700 ${mainPx}px "${opts.fontFamily}", Arial, sans-serif`;
    const mainW = probe.measureText(opts.mainText).width;
    let subW = 0;
    if (hasSub) {
      probe.font = `600 ${subPx}px "${opts.fontFamily}", Arial, sans-serif`;
      subW = probe.measureText(opts.subText!.trim()).width;
    }
    const dispW = Math.min(
      opts.maxWidthPx,
      Math.max(opts.minWidthPx, Math.ceil(Math.max(mainW, subW) + 84))
    );
    const dispH = Math.ceil(hasSub ? mainPx * 1.35 + subPx * 1.3 + 26 : mainPx * 1.35 + 24);
    const dpr = 3;
    const asset = makeCanvasAsset(dispW * dpr, dispH * dpr, (ctx) => {
      ctx.scale(dpr, dpr);
      const r = dispH / 2;
      ctx.fillStyle = opts.bgColor;
      ctx.beginPath();
      ctx.moveTo(r, 0);
      ctx.lineTo(dispW - r, 0);
      ctx.arcTo(dispW, 0, dispW, r, r);
      ctx.arcTo(dispW, dispH, dispW - r, dispH, r);
      ctx.lineTo(r, dispH);
      ctx.arcTo(0, dispH, 0, r, r);
      ctx.arcTo(0, 0, r, 0, r);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = opts.textColor;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      if (hasSub) {
        const totalTxtH = mainPx * 1.2 + subPx * 1.15;
        const topY = (dispH - totalTxtH) / 2;
        ctx.font = `700 ${mainPx}px "${opts.fontFamily}", Arial, sans-serif`;
        ctx.fillText(opts.mainText, dispW / 2, topY + mainPx * 0.6, dispW - 44);
        ctx.font = `600 ${subPx}px "${opts.fontFamily}", Arial, sans-serif`;
        ctx.fillText(opts.subText!.trim(), dispW / 2, topY + mainPx * 1.2 + subPx * 0.58, dispW - 44);
      } else {
        ctx.font = `700 ${mainPx}px "${opts.fontFamily}", Arial, sans-serif`;
        ctx.fillText(opts.mainText, dispW / 2, dispH / 2 + 1, dispW - 44);
      }
    });
    if (!asset) return null;
    return { asset, dispW, dispH };
  } catch {
    return null;
  }
}

export async function exportPrintDocToWord(rootCtx: PrintExportContext) {
  const entries = expandPrintBundleTasks(rootCtx);
  if (entries.length === 0) {
    throw new Error('Tidak ada halaman laporan yang dapat diekspor untuk pilihan guru/murid saat ini.');
  }

  const imageUrls: (string | undefined)[] = [
    rootCtx.config.logo_kiri,
    rootCtx.config.logo_kanan,
    rootCtx.config.ttd_kepsek_url,
    rootCtx.config.stempel_kepsek_url,
    rootCtx.config.ttd_guru_url,
  ];
  entries.forEach(({ bundleCtx }) => {
    if (bundleCtx.currentUser?.ttd_url) imageUrls.push(bundleCtx.currentUser.ttd_url);
    bundleCtx.students.forEach((s) => imageUrls.push(s.foto_url));
    bundleCtx.selectedStudents?.forEach((s) => imageUrls.push(s.foto_url));
    bundleCtx.logs.forEach((l) => {
      if (l.foto_url) imageUrls.push(l.foto_url);
    });
  });
  const imageMap = await preloadExportImages(imageUrls);

  const sections = entries.map(({ bundleCtx: ctx, task: { sheet, student: st, scopedStudentOnly } }) => {
    const ori = getSheetOri(ctx.config, sheet);
    const isLandscape = ori === 'landscape';
    const children: (Paragraph | Table)[] = [];
    const sheetStudents = scopedStudentOnly && st ? [st] : ctx.students;
    const sheetLogs =
      scopedStudentOnly && st ? ctx.logs.filter((l) => l.student_id === st.id) : ctx.logs;
    const docWordFont = resolveWordFontName(ctx.config.doc_font);

    if (sheet === 'sampul') {
      const { cover, yearText, badgeText, footerLines } = resolveCoverDetails(
        ctx.config,
        ctx.currentUser
      );
      const coverWordFont = resolveWordFontName(cover.font_family);
      const leftLogo = getPreloadedImage(imageMap, ctx.config.logo_kiri);
      const rightLogo = getPreloadedImage(imageMap, ctx.config.logo_kanan);
      const showLeft = cover.show_logos && cover.logo_layout !== 'right_only' && Boolean(leftLogo);
      const showRight = cover.show_logos && cover.logo_layout !== 'left_only' && Boolean(rightLogo);
      const scale = isLandscape ? 0.76 : 1;
      const tLogos = getCoverElPdfTransform(cover.elements, 'logos');
      const tTitle = getCoverElPdfTransform(cover.elements, 'title');
      const tDivider = getCoverElPdfTransform(cover.elements, 'divider');
      const tSub = getCoverElPdfTransform(cover.elements, 'subtitle');
      const tBadge = getCoverElPdfTransform(cover.elements, 'badge');
      const tFooter = getCoverElPdfTransform(cover.elements, 'footer');
      const tOrnLeft = getCoverElPdfTransform(cover.elements, 'ornament_left');
      const tOrnRight = getCoverElPdfTransform(cover.elements, 'ornament_right');

      const baseLogoPx = Math.min(isLandscape ? 88 : 180, Math.max(36, cover.logo_size));
      const logoSizePx = Math.min(200, Math.max(32, Math.round(baseLogoPx * tLogos.scale)));
      const noBorder = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
      const noCellBorders = { top: noBorder, bottom: noBorder, left: noBorder, right: noBorder };
      const titleHex = (cover.title_color || '#0f172a').replace('#', '');
      const accentHex = (cover.accent_color || '#7c22a8').replace('#', '');
      const pillBgHex = (cover.badge_bg_color || '#dfc7f7').replace('#', '');
      const pillTextHex = (cover.badge_text_color || '#0f172a').replace('#', '');

      const pageW_mm = isLandscape ? 330 : 215;
      const pageH_mm = isLandscape ? 215 : 330;
      const pxToMm = 25.4 / 96;
      const ptToMm = 25.4 / 72;

      const buildCoverLogoBlock = (): (Paragraph | Table)[] => {
        if (showLeft && showRight && leftLogo && rightLogo) {
          const gapPx = Math.max(8, Math.round(cover.logo_gap * tLogos.scale));
          const pairW = logoSizePx * 2 + gapPx;
          const bodyWidthPx = (pageW_mm - 30) / pxToMm;
          const tblPct = Math.min(82, Math.max(24, Math.round((pairW / bodyWidthPx) * 100)));
          return [
            new Table({
              width: { size: tblPct, type: WidthType.PERCENTAGE },
              alignment: AlignmentType.CENTER,
              borders: {
                ...noCellBorders,
                insideHorizontal: noBorder,
                insideVertical: noBorder,
              },
              rows: [
                new TableRow({
                  children: [
                    new TableCell({
                      borders: noCellBorders,
                      margins: { top: 0, bottom: 0, left: 0, right: Math.round((gapPx / 2) * 15) },
                      children: [
                        new Paragraph({
                          alignment: AlignmentType.CENTER,
                          spacing: { before: 0, after: 0 },
                          children: [makeWordImageRun(leftLogo, logoSizePx, logoSizePx)],
                        }),
                      ],
                    }),
                    new TableCell({
                      borders: noCellBorders,
                      margins: { top: 0, bottom: 0, left: Math.round((gapPx / 2) * 15), right: 0 },
                      children: [
                        new Paragraph({
                          alignment: AlignmentType.CENTER,
                          spacing: { before: 0, after: 0 },
                          children: [makeWordImageRun(rightLogo, logoSizePx, logoSizePx)],
                        }),
                      ],
                    }),
                  ],
                }),
              ],
            }),
            new Paragraph({ spacing: { before: 0, after: isLandscape ? 160 : 320 }, children: [] }),
          ];
        }
        if ((showLeft && leftLogo) || (showRight && rightLogo)) {
          const single = showLeft && leftLogo ? leftLogo : rightLogo!;
          return [
            new Paragraph({
              alignment: AlignmentType.CENTER,
              spacing: { before: 80, after: isLandscape ? 180 : 320 },
              children: [makeWordImageRun(single, logoSizePx, logoSizePx)],
            }),
          ];
        }
        return [new Paragraph({ spacing: { before: 180, after: 120 }, children: [] })];
      };

      if (cover.style === 'classic_formal') {
        const topPadMm = isLandscape ? 10 : cover.top_padding_mm;
        const topSpacerTwip = convertMillimetersToTwip(topPadMm);
        children.push(new Paragraph({ spacing: { before: topSpacerTwip, after: 0 }, children: [] }));
        if (cover.subtitle_line1) {
          children.push(
            new Paragraph({
              alignment: AlignmentType.CENTER,
              spacing: { after: 100 },
              children: [
                new TextRun({
                  text: cover.subtitle_line1.toUpperCase(),
                  font: coverWordFont,
                  bold: true,
                  color: titleHex,
                  size: Math.max(20, Math.round(cover.subtitle_size * 0.72 * 2)),
                }),
              ],
            })
          );
        }
        const combinedClassicTitle = [cover.title_top, cover.title_main].filter(Boolean).join(' ');
        if (combinedClassicTitle) {
          children.push(
            new Paragraph({
              alignment: AlignmentType.CENTER,
              spacing: { after: 100 },
              children: [
                new TextRun({
                  text: combinedClassicTitle,
                  font: coverWordFont,
                  bold: true,
                  color: titleHex,
                  size: Math.round((cover.title_top_size + cover.title_main_size) * 0.34 * 2),
                }),
              ],
            })
          );
        }
        if (yearText) {
          children.push(
            new Paragraph({
              alignment: AlignmentType.CENTER,
              spacing: { after: 420 },
              children: [
                new TextRun({
                  text: yearText,
                  font: coverWordFont,
                  bold: true,
                  color: titleHex,
                  size: Math.max(20, Math.round(cover.year_size * 0.75 * 2)),
                }),
              ],
            })
          );
        }

        children.push(...buildCoverLogoBlock());

        children.push(
          makeWordTable(
            ['Keterangan', 'Isian'],
            [
              ['Satuan Pendidikan', ctx.config.nama_sekolah],
              ['Nama Guru Wali', badgeText || ctx.config.nama_guru_wali],
              ['NIP / NUPTK', ctx.currentUser?.nip || ctx.config.nip_guru_wali],
              [
                scopedStudentOnly && st ? 'Murid Dampingan' : 'Jumlah Dampingan',
                scopedStudentOnly && st
                  ? `${st.nama_lengkap} (${st.kelas})`
                  : `${sheetStudents.length} Murid Aktif`,
              ],
              ['Tahun Ajaran', ctx.config.tahun_ajaran],
            ],
            coverWordFont
          ),
          new Paragraph({ spacing: { after: 900 }, children: [] })
        );

        footerLines.forEach((line, idx) => {
          const isBold = idx < 3;
          children.push(
            new Paragraph({
              alignment: AlignmentType.CENTER,
              border:
                idx === 0
                  ? { top: { style: BorderStyle.SINGLE, size: 6, color: 'CBD5E1', space: 8 } }
                  : undefined,
              spacing: { before: idx === 0 ? 120 : 0, after: 25 },
              children: [
                new TextRun({
                  text: line,
                  font: coverWordFont,
                  bold: isBold,
                  color: titleHex,
                  size: Math.max(16, Math.round((cover.footer_size - (idx >= 3 ? 1 : 0)) * 2)),
                }),
              ],
            })
          );
        });
      } else {
        // Modern Ornamental Word Cover
        const topPadMm = isLandscape ? Math.min(12, cover.top_padding_mm) : cover.top_padding_mm;
        const floatingRuns: ImageRun[] = [];
        if (cover.show_decorations) {
          const leftAsset = makeWordLeftOrnamentAsset(cover.accent_color, cover.secondary_color);
          if (leftAsset) {
            const boxLMm = (isLandscape ? 48 : 64) * tOrnLeft.scale;
            const boxLPx = Math.round(boxLMm / pxToMm);
            floatingRuns.push(
              new ImageRun({
                type: 'png',
                data: leftAsset.bytes,
                transformation: { width: boxLPx, height: boxLPx },
                floating: {
                  horizontalPosition: {
                    relative: HorizontalPositionRelativeFrom.PAGE,
                    offset: Math.round(tOrnLeft.dx * 36000),
                  },
                  verticalPosition: {
                    relative: VerticalPositionRelativeFrom.PAGE,
                    offset: Math.round((pageH_mm - boxLMm + tOrnLeft.dy) * 36000),
                  },
                  wrap: { type: TextWrappingType.NONE },
                  behindDocument: true,
                  allowOverlap: true,
                },
              })
            );
          }
          const rightAsset = makeWordRightOrnamentAsset(cover.accent_color);
          if (rightAsset) {
            const boxRWMm = (isLandscape ? 64 : 86) * tOrnRight.scale;
            const boxRHMm = (isLandscape ? 28 : 38) * tOrnRight.scale;
            floatingRuns.push(
              new ImageRun({
                type: 'png',
                data: rightAsset.bytes,
                transformation: {
                  width: Math.round(boxRWMm / pxToMm),
                  height: Math.round(boxRHMm / pxToMm),
                },
                floating: {
                  horizontalPosition: {
                    relative: HorizontalPositionRelativeFrom.PAGE,
                    offset: Math.round((pageW_mm - boxRWMm + tOrnRight.dx) * 36000),
                  },
                  verticalPosition: {
                    relative: VerticalPositionRelativeFrom.PAGE,
                    offset: Math.round((pageH_mm - boxRHMm + tOrnRight.dy) * 36000),
                  },
                  wrap: { type: TextWrappingType.NONE },
                  behindDocument: true,
                  allowOverlap: true,
                },
              })
            );
          }
        }

        let usedMm = topPadMm + Math.max(0, tLogos.dy);
        children.push(
          new Paragraph({
            spacing: { before: convertMillimetersToTwip(Math.max(0, topPadMm + tLogos.dy)), after: 0 },
            children: floatingRuns,
          })
        );

        children.push(...buildCoverLogoBlock());
        if ((showLeft && leftLogo) || (showRight && rightLogo)) {
          usedMm += logoSizePx * pxToMm + (isLandscape ? 6 : 11);
        } else {
          usedMm += 8;
        }

        if (cover.title_top) {
          const topPt = Math.round(cover.title_top_size * scale * tTitle.scale);
          children.push(
            new Paragraph({
              alignment: AlignmentType.CENTER,
              spacing: { before: 0, after: 40 },
              children: [
                new TextRun({
                  text: cover.title_top.toUpperCase(),
                  font: coverWordFont,
                  bold: true,
                  color: titleHex,
                  size: topPt * 2,
                }),
              ],
            })
          );
          usedMm += topPt * ptToMm * 1.15 + 1.5;
        }

        if (cover.title_main) {
          const mainPt = Math.round(cover.title_main_size * scale * tTitle.scale);
          children.push(
            new Paragraph({
              alignment: AlignmentType.CENTER,
              spacing: { before: 0, after: isLandscape ? 90 : 140 },
              children: [
                new TextRun({
                  text: cover.title_main.toUpperCase(),
                  font: coverWordFont,
                  bold: true,
                  color: titleHex,
                  size: mainPt * 2,
                }),
              ],
            })
          );
          usedMm += mainPt * ptToMm * 1.15 + (isLandscape ? 2.5 : 4.5);
        }

        if (cover.show_divider) {
          const divWPx = Math.min(540, Math.max(40, Math.round(cover.divider_width * scale * tDivider.scale)));
          const divHPx = Math.min(18, Math.max(3, Math.round((cover.divider_height ?? 5) * tDivider.scale)));
          const divAsset = makeWordRoundedDividerAsset(cover.accent_color, divWPx, divHPx);
          if (divAsset) {
            children.push(
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { before: 40, after: isLandscape ? 100 : 180 },
                children: [makeWordImageRun(divAsset, divWPx, divHPx)],
              })
            );
          } else {
            children.push(
              new Table({
                width: { size: 36, type: WidthType.PERCENTAGE },
                alignment: AlignmentType.CENTER,
                borders: {
                  top: noBorder,
                  left: noBorder,
                  right: noBorder,
                  bottom: { style: BorderStyle.SINGLE, size: 18, color: accentHex },
                  insideHorizontal: noBorder,
                  insideVertical: noBorder,
                },
                rows: [
                  new TableRow({
                    children: [
                      new TableCell({
                        borders: {
                          top: noBorder,
                          left: noBorder,
                          right: noBorder,
                          bottom: { style: BorderStyle.SINGLE, size: 18, color: accentHex },
                        },
                        children: [new Paragraph({ spacing: { before: 0, after: 0 }, children: [] })],
                      }),
                    ],
                  }),
                ],
              }),
              new Paragraph({ spacing: { after: 180 }, children: [] })
            );
          }
          usedMm += divHPx * pxToMm + (isLandscape ? 4.5 : 7);
        }

        if (cover.subtitle_line1) {
          const subPt = Math.round(cover.subtitle_size * scale * tSub.scale);
          children.push(
            new Paragraph({
              alignment: AlignmentType.CENTER,
              spacing: { before: 0, after: 60 },
              children: [
                new TextRun({
                  text: cover.subtitle_line1,
                  font: coverWordFont,
                  bold: true,
                  color: titleHex,
                  size: subPt * 2,
                }),
              ],
            })
          );
          usedMm += subPt * ptToMm * 1.3 + 2;
        }

        if (yearText) {
          const yrPt = Math.round(cover.year_size * scale * tSub.scale);
          children.push(
            new Paragraph({
              alignment: AlignmentType.CENTER,
              spacing: { before: 0, after: isLandscape ? 220 : 480 },
              children: [
                new TextRun({
                  text: yearText,
                  font: coverWordFont,
                  bold: true,
                  color: titleHex,
                  size: yrPt * 2,
                }),
              ],
            })
          );
          usedMm += yrPt * ptToMm * 1.3 + (isLandscape ? 5 : 10);
        }

        if (badgeText) {
          const badgePt = Math.round(cover.badge_size * scale * tBadge.scale);
          const badgeSubPt = Math.max(8.5, Math.round(cover.badge_size * 0.58 * scale * tBadge.scale));
          const pctW =
            Math.min(
              96,
              Math.max(25, Math.round((cover.badge_width ?? 76) * (isLandscape ? 0.85 : 1)))
            ) / 100;
          const maxBodyPx = (pageW_mm - 32) / pxToMm;
          const pillRes = makeWordPillBadgeAsset({
            bgColor: cover.badge_bg_color || '#dfc7f7',
            textColor: cover.badge_text_color || '#0f172a',
            mainText: badgeText,
            subText: cover.badge_subtext,
            minWidthPx: Math.round(maxBodyPx * pctW * tBadge.scale),
            maxWidthPx: Math.round(maxBodyPx * 0.96),
            mainPt: badgePt,
            subPt: badgeSubPt,
            fontFamily: coverWordFont,
          });
          if (pillRes) {
            children.push(
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { before: 40, after: isLandscape ? 160 : 320 },
                children: [makeWordImageRun(pillRes.asset, pillRes.dispW, pillRes.dispH)],
              })
            );
            usedMm += pillRes.dispH * pxToMm + (isLandscape ? 5 : 9);
          } else {
            children.push(
              new Table({
                width: {
                  size: Math.min(96, Math.max(25, cover.badge_width ?? 76)),
                  type: WidthType.PERCENTAGE,
                },
                alignment: AlignmentType.CENTER,
                borders: {
                  ...noCellBorders,
                  insideHorizontal: noBorder,
                  insideVertical: noBorder,
                },
                rows: [
                  new TableRow({
                    children: [
                      new TableCell({
                        borders: noCellBorders,
                        shading: { fill: pillBgHex },
                        margins: { top: 180, bottom: 180, left: 260, right: 260 },
                        children: [
                          new Paragraph({
                            alignment: AlignmentType.CENTER,
                            children: [
                              new TextRun({
                                text: badgeText,
                                font: coverWordFont,
                                bold: true,
                                color: pillTextHex,
                                size: badgePt * 2,
                              }),
                            ],
                          }),
                          ...(cover.badge_subtext?.trim()
                            ? [
                                new Paragraph({
                                  alignment: AlignmentType.CENTER,
                                  spacing: { before: 40 },
                                  children: [
                                    new TextRun({
                                      text: cover.badge_subtext,
                                      font: coverWordFont,
                                      color: pillTextHex,
                                      size: badgeSubPt * 2,
                                    }),
                                  ],
                                }),
                              ]
                            : []),
                        ],
                      }),
                    ],
                  }),
                ],
              }),
              new Paragraph({ spacing: { after: 280 }, children: [] })
            );
            usedMm += 22;
          }
        }

        if (cover.show_student_meta) {
          children.push(
            new Paragraph({
              alignment: AlignmentType.CENTER,
              spacing: { after: 220 },
              children: [
                new TextRun({
                  text:
                    scopedStudentOnly && st
                      ? `Murid Dampingan: ${st.nama_lengkap} (${st.kelas})`
                      : `Jumlah Murid Dampingan: ${sheetStudents.length} Murid Aktif`,
                  font: coverWordFont,
                  size: 20,
                }),
              ],
            })
          );
          usedMm += 10;
        }

        const footerEstMm = footerLines.reduce((acc, line, idx) => {
          const isBold = idx < 3;
          const pt =
            idx === 2
              ? Math.round((cover.footer_size + 1.5) * scale * tFooter.scale)
              : isBold
                ? Math.round(cover.footer_size * scale * tFooter.scale)
                : Math.max(7.5, Math.round((cover.footer_size - 2.3) * scale * tFooter.scale));
          const wrappedEst = line.length > 75 ? 2 : 1;
          return acc + wrappedEst * pt * ptToMm * 1.4 + 0.9;
        }, 0);
        const bodyBudgetMm = pageH_mm - 28 - (isLandscape ? 8 : 12);
        const footerGapMm = Math.max(4, Math.min(130, bodyBudgetMm - usedMm - footerEstMm));

        footerLines.forEach((line, idx) => {
          const isBold = idx < 3;
          const pt =
            idx === 2
              ? Math.round((cover.footer_size + 1.5) * scale * tFooter.scale)
              : isBold
                ? Math.round(cover.footer_size * scale * tFooter.scale)
                : Math.max(7.5, Math.round((cover.footer_size - 2.3) * scale * tFooter.scale));
          children.push(
            new Paragraph({
              alignment: AlignmentType.CENTER,
              spacing: {
                before: idx === 0 ? convertMillimetersToTwip(footerGapMm) : idx === 3 ? 60 : 0,
                after: 20,
              },
              children: [
                new TextRun({
                  text: line,
                  font: coverWordFont,
                  bold: isBold,
                  color: titleHex,
                  size: Math.max(15, Math.round(pt * 2)),
                }),
              ],
            })
          );
        });
      }
    } else {
      children.push(...buildKopWordNodes(ctx.config, imageMap));
      children.push(new Paragraph({ spacing: { before: 140 }, children: [] }));

      if (sheet === 'sop') {
        const sop = buildSopGuruWaliData(ctx.config.nama_sekolah, ctx.config.tahun_ajaran);
        const noBorder = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
        const noCellBorders = { top: noBorder, bottom: noBorder, left: noBorder, right: noBorder };
        const makeSopRuns = (runs: SopTextRun[], size = 19) =>
          runs.map(
            (r) => new TextRun({ text: r.text, font: docWordFont, bold: Boolean(r.bold), size })
          );
        const sopSectionHeading = (text: string) =>
          new Paragraph({
            spacing: { before: 140, after: 40 },
            children: [new TextRun({ text, font: docWordFont, bold: true, size: 20 })],
          });
        const sopSubHeading = (text: string) =>
          new Paragraph({
            indent: { left: 320 },
            spacing: { before: 90, after: 30 },
            children: [new TextRun({ text, font: docWordFont, bold: true, size: 19 })],
          });
        const sopBodyPara = (text: string, indentLeft = 320) =>
          new Paragraph({
            indent: { left: indentLeft },
            spacing: { after: 50 },
            children: [new TextRun({ text, font: docWordFont, size: 19 })],
          });
        const sopBulletPara = (runs: SopTextRun[], indentLeft = 640, prefix = '•  ') =>
          new Paragraph({
            indent: { left: indentLeft, hanging: 240 },
            spacing: { after: 35 },
            children: [
              new TextRun({ text: prefix, font: docWordFont, size: 19 }),
              ...makeSopRuns(runs, 19),
            ],
          });

        const sopMetaTable = new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          borders: {
            ...noCellBorders,
            insideHorizontal: noBorder,
            insideVertical: noBorder,
          },
          rows: sop.metaRows.map(
            ([k, v]) =>
              new TableRow({
                cantSplit: true,
                children: [
                  new TableCell({
                    width: { size: 28, type: WidthType.PERCENTAGE },
                    borders: noCellBorders,
                    margins: { top: 20, bottom: 20, left: 0, right: 40 },
                    children: [
                      new Paragraph({
                        children: [new TextRun({ text: k, font: docWordFont, bold: true, size: 19 })],
                      }),
                    ],
                  }),
                  new TableCell({
                    width: { size: 3, type: WidthType.PERCENTAGE },
                    borders: noCellBorders,
                    margins: { top: 20, bottom: 20, left: 0, right: 20 },
                    children: [
                      new Paragraph({
                        children: [new TextRun({ text: ':', font: docWordFont, size: 19 })],
                      }),
                    ],
                  }),
                  new TableCell({
                    width: { size: 69, type: WidthType.PERCENTAGE },
                    borders: noCellBorders,
                    margins: { top: 20, bottom: 20, left: 0, right: 0 },
                    children: [
                      new Paragraph({
                        children: [new TextRun({ text: v, font: docWordFont, size: 19 })],
                      }),
                    ],
                  }),
                ],
              })
          ),
        });

        children.push(
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 20 },
            children: [new TextRun({ text: sop.titleLines[0], font: docWordFont, bold: true, size: 24 })],
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 140 },
            children: [new TextRun({ text: sop.titleLines[1], font: docWordFont, bold: true, size: 24 })],
          }),
          sopMetaTable,
          sopSectionHeading('I. Dasar Hukum'),
          sopBodyPara(sop.dasarHukumIntro),
          ...sop.dasarHukumItems.map((item, idx) =>
            sopBulletPara([{ text: item }], 580, `${idx + 1}. `)
          ),
          sopSectionHeading('II. Pengertian'),
          sopBodyPara(sop.pengertianText),
          sopSectionHeading('III. Tujuan'),
          sopBodyPara(sop.tujuanIntro),
          ...sop.tujuanItems.map((item) => sopBulletPara([{ text: item }], 620)),
          sopSectionHeading('IV. Ruang Lingkup Tugas'),
          sopBodyPara(sop.ruangLingkupIntro),
          makeWordTable(
            ['Kategori', 'Penjelasan Singkat'],
            sop.ruangLingkupTable,
            docWordFont,
            resolveTableStyle(ctx.config, 'sop_ruang_lingkup', 2)
          ),
          new Paragraph({ spacing: { before: 80 }, children: [] }),
          new Paragraph({
            indent: { left: 320 },
            spacing: { after: 40 },
            children: [
              new TextRun({
                text: 'Rincian Tupoksi Guru Wali:',
                font: docWordFont,
                bold: true,
                size: 19,
              }),
            ],
          }),
          sopSubHeading('1. Tugas Pokok Guru Wali'),
          ...sop.tugasPokokItems.map((runs) => sopBulletPara(runs, 680)),
          sopSubHeading('2. Fungsi Guru Wali'),
          ...sop.fungsiItems.map((runs) => sopBulletPara(runs, 680)),
          sopSubHeading('3. Kolaborasi'),
          sopBodyPara(sop.kolaborasiIntro, 520),
          ...sop.kolaborasiItems.map((runs) => sopBulletPara(runs, 680)),
          sopSubHeading('4. Beban Kerja & Ekuivalensi'),
          ...sop.bebanKerjaItems.map((runs) => sopBulletPara(runs, 680)),
          sopSectionHeading('V. Prosedur Pelaksanaan'),
          sopSubHeading('1. Penunjukan Guru Wali'),
          ...sop.penunjukanItems.map((item) => sopBulletPara([{ text: item }], 680)),
          sopSubHeading('2. Pelaksanaan Tugas'),
          makeWordTable(
            ['No', 'Kegiatan', 'Penjelasan', 'Waktu Pelaksanaan'],
            sop.prosedurTable,
            docWordFont,
            resolveTableStyle(ctx.config, 'sop_prosedur', 4)
          ),
          sopSectionHeading('VI. Evaluasi dan Pelaporan'),
          sopBulletPara([{ text: sop.evaluasiIntro }], 600),
          ...sop.evaluasiSubItems.map((item) => sopBulletPara([{ text: item }], 920, '➢  ')),
          sopBulletPara([{ text: sop.evaluasiOutro }], 600),
          sopSectionHeading('VII. Penutup'),
          sopBodyPara(sop.penutupPara1),
          sopBodyPara(sop.penutupPara2),
          ...sop.penutupBullets.map((runs) => sopBulletPara(runs, 620)),
          new Paragraph({
            indent: { left: 320 },
            spacing: { before: 40, after: 80 },
            children: makeSopRuns(sop.penutupClosing, 19),
          })
        );
      } else if (sheet === 'lampiran_a' && st) {
        const dataA = buildLampiranAData(st, ctx.config.nama_sekolah);
        const stPhoto = getPreloadedImage(imageMap, st.foto_url);
        const gridBorder = { style: BorderStyle.SINGLE, size: 6, color: '0F172A' };
        const gridBorders = {
          top: gridBorder,
          bottom: gridBorder,
          left: gridBorder,
          right: gridBorder,
          insideHorizontal: gridBorder,
          insideVertical: gridBorder,
        };
        const compactMargins = { top: 55, bottom: 55, left: 95, right: 95 };

        children.push(
          new Paragraph({
            alignment: AlignmentType.LEFT,
            spacing: { after: 30 },
            children: [
              new TextRun({
                text: 'LAMPIRAN A',
                font: docWordFont,
                italics: true,
                size: 18,
              }),
            ],
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 120 },
            children: [
              new TextRun({
                text: 'IDENTITAS MURID DAMPINGAN',
                font: docWordFont,
                bold: true,
                size: 24,
              }),
            ],
          })
        );

        const wordAIdStyle = resolveTableStyle(ctx.config, 'lampiran_a_identitas', 4);
        const wordALangkahStyle = resolveTableStyle(ctx.config, 'lampiran_a_langkah', 1);
        const wordAIdMargins = {
          top: Math.round(wordAIdStyle.cellPadPx * 14),
          bottom: Math.round(wordAIdStyle.cellPadPx * 14),
          left: Math.round(Math.max(4, wordAIdStyle.cellPadPx * 1.25) * 15),
          right: Math.round(Math.max(4, wordAIdStyle.cellPadPx * 1.25) * 15),
        };
        const wordAIdSize = Math.round(wordAIdStyle.fontSizePt * 2);
        const wordALangkahSize = Math.round(wordALangkahStyle.fontSizePt * 2);
        const wordALangkahPadX = Math.round(Math.max(4, wordALangkahStyle.cellPadPx * 1.25) * 15);
        const wordALangkahPadY = Math.round(wordALangkahStyle.cellPadPx * 14);
        const wordAIdRowH =
          wordAIdStyle.minRowHeightPx > 0
            ? { value: Math.round(wordAIdStyle.minRowHeightPx * 15), rule: HeightRule.ATLEAST }
            : undefined;
        const wordALangkahRowH =
          wordALangkahStyle.minRowHeightPx > 0
            ? { value: Math.round(wordALangkahStyle.minRowHeightPx * 15), rule: HeightRule.ATLEAST }
            : undefined;

        const photoCell = new TableCell({
          rowSpan: 8,
          width: { size: wordAIdStyle.colWidths[3], type: WidthType.PERCENTAGE },
          verticalAlign: VerticalAlign.CENTER,
          margins: wordAIdMargins,
          children: [
            new Paragraph({
              alignment: AlignmentType.CENTER,
              children: stPhoto
                ? [makeWordImageRun(stPhoto, 88, 118)]
                : [new TextRun({ text: 'Foto 4 × 6', font: docWordFont, bold: true, size: wordAIdSize })],
            }),
          ],
        });

        const identityTableRows = dataA.identityRows.map(([label, val], idx) => {
          const labelCell = new TableCell({
            width: { size: wordAIdStyle.colWidths[0], type: WidthType.PERCENTAGE },
            margins: wordAIdMargins,
            children: [
              new Paragraph({
                children: [new TextRun({ text: label, font: docWordFont, size: wordAIdSize })],
              }),
            ],
          });
          const colonCell = new TableCell({
            width: { size: wordAIdStyle.colWidths[1], type: WidthType.PERCENTAGE },
            margins: { top: wordAIdMargins.top, bottom: wordAIdMargins.bottom, left: 40, right: 40 },
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [new TextRun({ text: ':', font: docWordFont, size: wordAIdSize })],
              }),
            ],
          });

          if (idx === 0) {
            return new TableRow({
              cantSplit: true,
              height: wordAIdRowH,
              children: [
                labelCell,
                colonCell,
                new TableCell({
                  width: { size: wordAIdStyle.colWidths[2], type: WidthType.PERCENTAGE },
                  margins: wordAIdMargins,
                  children: [
                    new Paragraph({ children: [new TextRun({ text: val, font: docWordFont, size: wordAIdSize })] }),
                  ],
                }),
                photoCell,
              ],
            });
          }
          if (idx < 8) {
            return new TableRow({
              cantSplit: true,
              height: wordAIdRowH,
              children: [
                labelCell,
                colonCell,
                new TableCell({
                  width: { size: wordAIdStyle.colWidths[2], type: WidthType.PERCENTAGE },
                  margins: wordAIdMargins,
                  children: [
                    new Paragraph({ children: [new TextRun({ text: val, font: docWordFont, size: wordAIdSize })] }),
                  ],
                }),
              ],
            });
          }
          return new TableRow({
            cantSplit: true,
            height: wordAIdRowH,
            children: [
              labelCell,
              colonCell,
              new TableCell({
                columnSpan: 2,
                width: {
                  size: wordAIdStyle.colWidths[2] + wordAIdStyle.colWidths[3],
                  type: WidthType.PERCENTAGE,
                },
                margins: wordAIdMargins,
                children: [
                  new Paragraph({ children: [new TextRun({ text: val, font: docWordFont, size: wordAIdSize })] }),
                ],
              }),
            ],
          });
        });

        children.push(
          new Table({
            width: { size: wordAIdStyle.widthPct, type: WidthType.PERCENTAGE },
            alignment: AlignmentType.CENTER,
            borders: gridBorders,
            rows: identityTableRows,
          }),
          new Paragraph({
            spacing: { before: 120, after: 45 },
            children: [new TextRun({ text: dataA.deskripsiPrompt, font: docWordFont, size: 18 })],
          }),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            borders: gridBorders,
            rows: [
              new TableRow({
                cantSplit: true,
                children: [
                  new TableCell({
                    margins: { top: 90, bottom: 260, left: 100, right: 100 },
                    children: [
                      new Paragraph({
                        children: [
                          new TextRun({
                            text: dataA.deskripsiDiri || ' ',
                            font: docWordFont,
                            size: 18,
                          }),
                        ],
                      }),
                    ],
                  }),
                ],
              }),
            ],
          }),
          new Paragraph({
            spacing: { before: 120, after: 45 },
            children: [new TextRun({ text: dataA.langkahPrompt, font: docWordFont, size: 18 })],
          }),
          new Table({
            width: { size: wordALangkahStyle.widthPct, type: WidthType.PERCENTAGE },
            alignment: AlignmentType.CENTER,
            borders: gridBorders,
            rows: [
              new TableRow({
                cantSplit: true,
                height: wordALangkahRowH,
                children: [
                  new TableCell({
                    margins: {
                      top: wordALangkahPadY,
                      bottom: Math.max(240, wordALangkahPadY),
                      left: wordALangkahPadX,
                      right: wordALangkahPadX,
                    },
                    children: [
                      new Paragraph({
                        children: [
                          new TextRun({
                            text: dataA.langkahPencapaian || ' ',
                            font: docWordFont,
                            size: wordALangkahSize,
                          }),
                        ],
                      }),
                    ],
                  }),
                ],
              }),
              new TableRow({
                cantSplit: true,
                height: wordALangkahRowH,
                children: [
                  new TableCell({
                    margins: {
                      top: wordALangkahPadY,
                      bottom: wordALangkahPadY,
                      left: wordALangkahPadX,
                      right: wordALangkahPadX,
                    },
                    children: [
                      new Paragraph({
                        children: [
                          ...(['Kuliah', 'Bekerja', 'Gap-year'] as const).flatMap((choice, i) => {
                            const selected = dataA.rencanaLulus === choice;
                            return [
                              ...(i > 0
                                ? [new TextRun({ text: '/', font: docWordFont, size: wordALangkahSize })]
                                : []),
                              new TextRun({
                                text: choice,
                                font: docWordFont,
                                bold: selected,
                                border: selected
                                  ? { style: BorderStyle.SINGLE, size: 6, color: '0F172A', space: 2 }
                                  : undefined,
                                size: wordALangkahSize,
                              }),
                            ];
                          }),
                          new TextRun({
                            text: ' (lingkari yang sesuai)',
                            font: docWordFont,
                            size: wordALangkahSize,
                          }),
                        ],
                      }),
                    ],
                  }),
                ],
              }),
              new TableRow({
                cantSplit: true,
                height: wordALangkahRowH,
                children: [
                  new TableCell({
                    margins: {
                      top: wordALangkahPadY,
                      bottom: wordALangkahPadY,
                      left: wordALangkahPadX,
                      right: wordALangkahPadX,
                    },
                    children: [
                      new Paragraph({
                        children: [
                          new TextRun({
                            text: 'Jika kuliah, program studi yang akan dipilih: ',
                            font: docWordFont,
                            size: wordALangkahSize,
                          }),
                          ...(dataA.prodiPilihan
                            ? [
                                new TextRun({
                                  text: dataA.prodiPilihan,
                                  font: docWordFont,
                                  bold: true,
                                  size: wordALangkahSize,
                                }),
                              ]
                            : []),
                        ],
                      }),
                    ],
                  }),
                ],
              }),
              new TableRow({
                cantSplit: true,
                height: wordALangkahRowH,
                children: [
                  new TableCell({
                    margins: {
                      top: wordALangkahPadY,
                      bottom: Math.max(240, wordALangkahPadY),
                      left: wordALangkahPadX,
                      right: wordALangkahPadX,
                    },
                    children: [
                      new Paragraph({
                        children: [
                          new TextRun({ text: 'Catatan Khusus Siswa:', font: docWordFont, size: wordALangkahSize }),
                        ],
                      }),
                      ...(dataA.catatanKhusus
                        ? [
                            new Paragraph({
                              spacing: { before: 40 },
                              children: [
                                new TextRun({
                                  text: dataA.catatanKhusus,
                                  font: docWordFont,
                                  size: wordALangkahSize,
                                }),
                              ],
                            }),
                          ]
                        : []),
                    ],
                  }),
                ],
              }),
            ],
          })
        );
      } else if (sheet === 'lampiran_b' && st) {
        const visiblePeriodesMeta =
          ctx.visiblePeriodes && ctx.visiblePeriodes.length > 0
            ? EVALUASI_PERIODES.filter((p) => ctx.visiblePeriodes!.includes(p.value))
            : EVALUASI_PERIODES;
        const isAll = ctx.lampiranBPeriode === 'semua';
        const effectiveSinglePeriode: EvaluasiPeriode =
          ctx.lampiranBPeriode !== 'semua' &&
          visiblePeriodesMeta.some((p) => p.value === ctx.lampiranBPeriode)
            ? ctx.lampiranBPeriode
            : (visiblePeriodesMeta[visiblePeriodesMeta.length - 1]?.value ?? '6 Bulan');
        const periodSummary = isAll
          ? visiblePeriodesMeta
              .map((p) => (p.value === '1 Tahun' ? '1 Tahun (12 Bulan)' : p.label))
              .join(', ')
          : effectiveSinglePeriode;
        const startSuffix = ctx.dummyMeta?.startDate
          ? ` · Mulai: ${formatShortIdDateExport(ctx.dummyMeta.startDate)}`
          : '';

        children.push(
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 60 },
            children: [
              new TextRun({
                text: 'LAMPIRAN B — CATATAN PERKEMBANGAN MURID (5 ASPEK)',
                font: docWordFont,
                bold: true,
                size: 24,
              }),
            ],
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: isAll ? 140 : 60 },
            children: [
              new TextRun({
                text: `Nama: ${st.nama_lengkap} · Kelas: ${st.kelas} · Periode: ${periodSummary}${startSuffix}`,
                font: docWordFont,
                size: 19,
              }),
            ],
          })
        );

        if (!isAll) {
          children.push(
            new Paragraph({
              alignment: AlignmentType.CENTER,
              spacing: { after: 140 },
              children: visiblePeriodesMeta.flatMap((p, idx) => {
                const isActiveP = effectiveSinglePeriode === p.value;
                return [
                  ...(idx > 0 ? [new TextRun({ text: '   ', font: docWordFont, size: 17 })] : []),
                  new TextRun({
                    text: isActiveP ? ` ✓ ${p.label} ` : ` ${p.label} `,
                    font: docWordFont,
                    bold: isActiveP,
                    color: isActiveP ? '0F172A' : '64748B',
                    border: isActiveP
                      ? { style: BorderStyle.SINGLE, size: 6, color: '0F172A', space: 2 }
                      : undefined,
                    size: 17,
                  }),
                ];
              }),
            })
          );
        }

        const rowsMeta: {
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
        if (isAll) {
          children.push(
            makeWordTable(
              [
                'No',
                'Aspek',
                ...visiblePeriodesMeta.map((p) => {
                  const baseLbl = p.value === '1 Tahun' ? '1 Tahun (12 Bln)' : p.label;
                  const rangeLbl = ctx.dummyMeta?.periodRanges?.[p.value];
                  return rangeLbl ? `${baseLbl}\n${rangeLbl}` : baseLbl;
                }),
              ],
              rowsMeta.map((r) => [
                r.no,
                r.label,
                ...visiblePeriodesMeta.map(
                  (p) => getSnapshotForPeriode(st.perkembangan, p.value)[r.key] || '-'
                ),
              ]),
              docWordFont,
              resolveTableStyle(ctx.config, 'lampiran_b_rekap', 2 + visiblePeriodesMeta.length)
            )
          );
        } else {
          const snap = getSnapshotForPeriode(st.perkembangan, effectiveSinglePeriode);
          children.push(
            makeWordTable(
              [
                'No',
                'Aspek Perkembangan',
                `Catatan Capaian & Pembinaan Guru Wali (${effectiveSinglePeriode})`,
              ],
              rowsMeta.map((r) => [r.no, r.label, snap[r.key] || '-']),
              docWordFont,
              resolveTableStyle(ctx.config, 'lampiran_b_single', 3)
            )
          );
        }
      } else if (sheet === 'lampiran_c') {
        const dummySuffixC = ctx.dummyMeta
          ? ` · Kebutuhan ${ctx.dummyMeta.activeMonths} Bulan (${formatShortIdDateExport(
              ctx.dummyMeta.startDate
            )} s.d. ${formatShortIdDateExport(ctx.dummyMeta.effectiveEndDate)})`
          : '';
        const cellBorder = { style: BorderStyle.SINGLE, size: 6, color: '334155' };
        const tableBorders = {
          top: cellBorder,
          bottom: cellBorder,
          left: cellBorder,
          right: cellBorder,
          insideHorizontal: cellBorder,
          insideVertical: cellBorder,
        };
        const wordCStyle = resolveTableStyle(ctx.config, 'lampiran_c_rekap', 6);
        const wordCPadY = Math.round(wordCStyle.cellPadPx * 14);
        const wordCPadX = Math.round(Math.max(4, wordCStyle.cellPadPx * 1.25) * 15);
        const cellMargins = { top: wordCPadY, bottom: wordCPadY, left: wordCPadX, right: wordCPadX };
        const wordCSize = Math.round(wordCStyle.fontSizePt * 2);
        const wordCRowH =
          wordCStyle.minRowHeightPx > 0
            ? { value: Math.round(wordCStyle.minRowHeightPx * 15), rule: HeightRule.ATLEAST }
            : undefined;
        const headersC = ['No', 'Tanggal / Sesi', 'Murid & Bidang', 'Topik & Uraian', 'Tindak Lanjut', 'Foto'];

        const rowsC =
          sheetLogs.length > 0
            ? sheetLogs.map((l, idx) => {
                const validDocPhoto = isActivityPhotoUrl(
                  l.foto_url,
                  st?.foto_url,
                  sheetStudents
                );
                const photoAsset =
                  validDocPhoto && l.foto_url ? getPreloadedImage(imageMap, l.foto_url) : null;
                return new TableRow({
                  cantSplit: true,
                  height: wordCRowH,
                  children: [
                    new TableCell({
                      width: { size: wordCStyle.colWidths[0], type: WidthType.PERCENTAGE },
                      margins: cellMargins,
                      children: [
                        new Paragraph({
                          alignment: AlignmentType.CENTER,
                          children: [
                            new TextRun({ text: String(idx + 1), font: docWordFont, size: wordCSize }),
                          ],
                        }),
                      ],
                    }),
                    new TableCell({
                      width: { size: wordCStyle.colWidths[1], type: WidthType.PERCENTAGE },
                      margins: cellMargins,
                      children: [
                        new Paragraph({
                          children: [new TextRun({ text: l.tanggal, font: docWordFont, size: wordCSize })],
                        }),
                        new Paragraph({
                          children: [
                            new TextRun({ text: `Sesi ${l.sesi_ke}`, font: docWordFont, size: wordCSize }),
                          ],
                        }),
                      ],
                    }),
                    new TableCell({
                      width: { size: wordCStyle.colWidths[2], type: WidthType.PERCENTAGE },
                      margins: cellMargins,
                      children: [
                        new Paragraph({
                          children: [
                            new TextRun({
                              text: l.student_name,
                              font: docWordFont,
                              bold: true,
                              size: wordCSize,
                            }),
                          ],
                        }),
                        new Paragraph({
                          children: [new TextRun({ text: l.kategori, font: docWordFont, size: wordCSize })],
                        }),
                      ],
                    }),
                    new TableCell({
                      width: { size: wordCStyle.colWidths[3], type: WidthType.PERCENTAGE },
                      margins: cellMargins,
                      children: [
                        new Paragraph({
                          spacing: { after: 30 },
                          children: [
                            new TextRun({
                              text: l.topik || '-',
                              font: docWordFont,
                              bold: true,
                              size: wordCSize,
                            }),
                          ],
                        }),
                        new Paragraph({
                          children: [
                            new TextRun({ text: l.uraian || '-', font: docWordFont, size: wordCSize }),
                          ],
                        }),
                      ],
                    }),
                    new TableCell({
                      width: { size: wordCStyle.colWidths[4], type: WidthType.PERCENTAGE },
                      margins: cellMargins,
                      children: (l.tindak_lanjut || '-')
                        .split('\n')
                        .map(
                          (tl) =>
                            new Paragraph({
                              children: [new TextRun({ text: tl || '-', font: docWordFont, size: wordCSize })],
                            })
                        ),
                    }),
                    new TableCell({
                      width: { size: wordCStyle.colWidths[5], type: WidthType.PERCENTAGE },
                      margins: cellMargins,
                      children: [
                        new Paragraph({
                          alignment: AlignmentType.CENTER,
                          children: photoAsset
                            ? [makeWordImageRun(photoAsset, 64, 48)]
                            : [new TextRun({ text: '-', font: docWordFont, size: wordCSize })],
                        }),
                      ],
                    }),
                  ],
                });
              })
            : [
                new TableRow({
                  cantSplit: true,
                  children: [
                    new TableCell({
                      columnSpan: 6,
                      margins: cellMargins,
                      children: [
                        new Paragraph({
                          alignment: AlignmentType.CENTER,
                          children: [
                            new TextRun({
                              text: 'Belum ada catatan pertemuan perwalian untuk murid ini.',
                              font: docWordFont,
                              color: '64748B',
                              size: wordCSize,
                            }),
                          ],
                        }),
                      ],
                    }),
                  ],
                }),
              ];

        children.push(
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 40 },
            children: [
              new TextRun({
                text: 'LAMPIRAN C — REKAP PERTEMUAN & JURNAL PERWALIAN',
                font: docWordFont,
                bold: true,
                size: 24,
              }),
            ],
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 140 },
            children: [
              new TextRun({
                text: `Tahun Ajaran ${ctx.config.tahun_ajaran}${
                  scopedStudentOnly && st ? ` · Murid: ${st.nama_lengkap} (${st.kelas})` : ''
                }${dummySuffixC}`,
                font: docWordFont,
                size: 19,
              }),
            ],
          }),
          new Table({
            width: { size: wordCStyle.widthPct, type: WidthType.PERCENTAGE },
            alignment: AlignmentType.CENTER,
            borders: tableBorders,
            rows: [
              new TableRow({
                tableHeader: true,
                cantSplit: true,
                children: headersC.map(
                  (h, hi) =>
                    new TableCell({
                      width: { size: wordCStyle.colWidths[hi], type: WidthType.PERCENTAGE },
                      shading: { fill: 'F1F5F9' },
                      margins: cellMargins,
                      children: [
                        new Paragraph({
                          alignment:
                            hi === 0 || hi === 5 ? AlignmentType.CENTER : AlignmentType.LEFT,
                          children: [
                            new TextRun({ text: h, font: docWordFont, bold: true, size: wordCSize }),
                          ],
                        }),
                      ],
                    })
                ),
              }),
              ...rowsC,
            ],
          })
        );
      } else if (sheet === 'lampiran_d') {
        const sessCount = Math.min(9, Math.max(1, ctx.activeSessionCount ?? 9));
        const dummySuffixD = ctx.dummyMeta
          ? ` · Kebutuhan ${ctx.dummyMeta.activeMonths} Bulan (${formatShortIdDateExport(
              ctx.dummyMeta.startDate
            )} s.d. ${formatShortIdDateExport(ctx.dummyMeta.effectiveEndDate)})`
          : '';

        children.push(
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 40 },
            children: [
              new TextRun({
                text: `LAMPIRAN D — DAFTAR HADIR PERTEMUAN PERWALIAN (SESI 1–${sessCount})`,
                font: docWordFont,
                bold: true,
                size: 24,
              }),
            ],
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 140 },
            children: [
              new TextRun({
                text: `Tahun Ajaran ${ctx.config.tahun_ajaran}${
                  scopedStudentOnly && st ? ` · Murid: ${st.nama_lengkap} (${st.kelas})` : ''
                }${dummySuffixD}`,
                font: docWordFont,
                size: 19,
              }),
            ],
          }),
          makeWordTable(
            [
              'No',
              'Nama Murid',
              'Kelas',
              ...Array.from({ length: sessCount }, (_, i) => String(i + 1)),
              '%',
            ],
            sheetStudents.map((s, idx) => {
              const sliced = Array.from({ length: sessCount }, (_, i) => Boolean(s.kehadiran?.[i]));
              return [
                String(idx + 1),
                s.nama_lengkap,
                s.kelas,
                ...sliced.map((v) => (v ? '✓' : '—')),
                `${calcAttendancePct(sliced)}%`,
              ];
            }),
            docWordFont,
            resolveTableStyle(ctx.config, 'lampiran_d_hadir', 4 + sessCount)
          )
        );

        if (ctx.dummyMeta?.sessionDates && ctx.dummyMeta.sessionDates.length > 0) {
          const boxBorder = { style: BorderStyle.SINGLE, size: 4, color: '94A3B8' };
          children.push(
            new Paragraph({ spacing: { before: 100 }, children: [] }),
            new Table({
              width: { size: 100, type: WidthType.PERCENTAGE },
              borders: {
                top: boxBorder,
                bottom: boxBorder,
                left: boxBorder,
                right: boxBorder,
                insideHorizontal: boxBorder,
                insideVertical: boxBorder,
              },
              rows: [
                new TableRow({
                  cantSplit: true,
                  children: [
                    new TableCell({
                      shading: { fill: 'F8FAFC' },
                      margins: { top: 80, bottom: 80, left: 100, right: 100 },
                      children: [
                        new Paragraph({
                          children: [
                            new TextRun({
                              text: `Jadwal Sesi Pertemuan (Sesi 1–${sessCount}): `,
                              font: docWordFont,
                              bold: true,
                              size: 16,
                            }),
                            new TextRun({
                              text: ctx.dummyMeta.sessionDates
                                .map((d, i) => `(${i + 1}) ${formatShortIdDateExport(d)}`)
                                .join(' · '),
                              font: docWordFont,
                              size: 16,
                            }),
                          ],
                        }),
                      ],
                    }),
                  ],
                }),
              ],
            })
          );
        }
      } else if (sheet === 'lampiran_e' && st) {
        const studentOwnPhotos = ctx.logs.filter(
          (l) => isActivityPhotoUrl(l.foto_url, st.foto_url, ctx.students) && l.student_id === st.id
        );
        const docPhotos = (
          studentOwnPhotos.length > 0
            ? studentOwnPhotos
            : ctx.logs.filter((l) => isActivityPhotoUrl(l.foto_url, st.foto_url, ctx.students))
        ).slice(0, 3);

        children.push(
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 60 },
            children: [
              new TextRun({
                text: 'LAMPIRAN E — DOKUMENTASI FOTO & FORMULIR DATA DETAIL PESERTA DIDIK (BK)',
                font: docWordFont,
                bold: true,
                size: 22,
              }),
            ],
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 140 },
            children: [
              new TextRun({
                text: 'Rahasia Profesional Layanan Bimbingan & Konseling',
                font: docWordFont,
                italics: true,
                size: 18,
              }),
            ],
          }),
          new Paragraph({
            spacing: { after: 80 },
            children: [
              new TextRun({
                text: 'A. Dokumentasi Foto Kegiatan Pendampingan',
                font: docWordFont,
                bold: true,
                size: 19,
              }),
            ],
          })
        );

        if (docPhotos.length > 0) {
          const border = { style: BorderStyle.SINGLE, size: 6, color: '334155' };
          children.push(
            new Table({
              width: { size: 100, type: WidthType.PERCENTAGE },
              borders: {
                top: border,
                bottom: border,
                left: border,
                right: border,
                insideHorizontal: border,
                insideVertical: border,
              },
              rows: [
                new TableRow({
                  cantSplit: true,
                  children: docPhotos.map((l) => {
                    const asset = getPreloadedImage(imageMap, l.foto_url);
                    return new TableCell({
                      margins: { top: 80, bottom: 80, left: 80, right: 80 },
                      children: [
                        new Paragraph({
                          alignment: AlignmentType.CENTER,
                          spacing: { after: 60 },
                          children: asset
                            ? [makeWordImageRun(asset, 140, 96)]
                            : [
                                new TextRun({
                                  text: 'Foto tidak tersedia',
                                  font: docWordFont,
                                  italics: true,
                                  size: 16,
                                }),
                              ],
                        }),
                        new Paragraph({
                          alignment: AlignmentType.CENTER,
                          children: [
                            new TextRun({
                              text: l.topik || '-',
                              font: docWordFont,
                              bold: true,
                              size: 16,
                            }),
                          ],
                        }),
                        new Paragraph({
                          alignment: AlignmentType.CENTER,
                          children: [
                            new TextRun({ text: l.tanggal || '', font: docWordFont, size: 15 }),
                          ],
                        }),
                      ],
                    });
                  }),
                }),
              ],
            })
          );
        } else {
          children.push(
            new Paragraph({
              spacing: { after: 120 },
              children: [
                new TextRun({
                  text: 'Belum ada foto dokumentasi pada jurnal pertemuan.',
                  font: docWordFont,
                  italics: true,
                  size: 18,
                }),
              ],
            })
          );
        }

        const cellBorderE = { style: BorderStyle.SINGLE, size: 6, color: '334155' };
        const marginsE = { top: 75, bottom: 75, left: 100, right: 100 };
        const bkRows: [string, string][] = [
          [
            'Bagian A (Identitas & Keluarga)',
            `Anak ke-${st.bk_detail?.a7_anak_ke || '-'} dari ${st.bk_detail?.a8_jumlah_saudara || '-'} bersaudara · Tinggal bersama: ${st.bk_detail?.a10_tinggal_bersama || '-'} · Jarak: ${st.bk_detail?.a11_jarak_rumah || '-'} (${st.bk_detail?.a12_transportasi || '-'}) · Kontak Darurat: ${st.bk_detail?.a18_wali_kontak_darurat || '-'}`,
          ],
          [
            'Bagian B (Kesehatan Fisik & Psikis)',
            `TB/BB: ${st.bk_detail?.b_tinggi_berat || '-'} · Gol. Darah: ${st.bk_detail?.b_golongan_darah || '-'} · Riwayat: ${st.bk_detail?.b_riwayat_penyakit || '-'} · Psikis: ${st.bk_detail?.b_kondisi_psikis || '-'}`,
          ],
          [
            'Bagian C (Akademik & Belajar)',
            `Mapel Disukai: ${st.bk_detail?.c_mapel_disukai || '-'} · Sulit: ${st.bk_detail?.c_mapel_sulit || '-'} · Hambatan: ${st.bk_detail?.c_hambatan_akademik || '-'} · Prestasi: ${st.bk_detail?.c_prestasi_akademik || '-'}`,
          ],
          [
            'Bagian D (Pribadi & Sosial)',
            `Kelebihan: ${st.bk_detail?.d_sifat_kelebihan || '-'} · Organisasi: ${st.bk_detail?.d_organisasi_ekskul || '-'} · Hubungan Sosial: ${st.bk_detail?.d_hubungan_teman_sebaya || '-'}`,
          ],
          [
            'Bagian E (Karir & Masa Depan)',
            `Cita-cita: ${st.bk_detail?.e_cita_cita || '-'} · Rencana Lulus: ${st.bk_detail?.e_rencana_setelah_lulus || '-'} · Pilihan Studi/Kerja: ${st.bk_detail?.e_pilihan_studi_kerja || '-'}`,
          ],
          [
            'Bagian F (Harapan Layanan BK)',
            `Harapan: ${st.bk_detail?.f_harapan_layanan_bk || '-'} · Topik Konseling: ${st.bk_detail?.f_topik_konseling_diinginkan || '-'} · Kesediaan Ortu: ${st.bk_detail?.f_kesediaan_orang_tua || '-'}`,
          ],
        ];

        const wordEStyle = resolveTableStyle(ctx.config, 'lampiran_e_bk', 2);
        const wordEPadY = Math.round(wordEStyle.cellPadPx * 14);
        const wordEPadX = Math.round(Math.max(4, wordEStyle.cellPadPx * 1.25) * 15);
        const wordEMargins = { top: wordEPadY, bottom: wordEPadY, left: wordEPadX, right: wordEPadX };
        const wordESize = Math.round(wordEStyle.fontSizePt * 2);
        const wordERowH =
          wordEStyle.minRowHeightPx > 0
            ? { value: Math.round(wordEStyle.minRowHeightPx * 15), rule: HeightRule.ATLEAST }
            : undefined;

        children.push(
          new Paragraph({
            spacing: { before: 140, after: 80 },
            children: [
              new TextRun({
                text: `B. Formulir Data Detail Peserta Didik (Bagian A–F) — ${st.nama_lengkap} (${st.kelas})`,
                font: docWordFont,
                bold: true,
                size: 19,
              }),
            ],
          }),
          new Table({
            width: { size: wordEStyle.widthPct, type: WidthType.PERCENTAGE },
            alignment: AlignmentType.CENTER,
            borders: {
              top: cellBorderE,
              bottom: cellBorderE,
              left: cellBorderE,
              right: cellBorderE,
              insideHorizontal: cellBorderE,
              insideVertical: cellBorderE,
            },
            rows: bkRows.map(
              ([k, v]) =>
                new TableRow({
                  cantSplit: true,
                  height: wordERowH,
                  children: [
                    new TableCell({
                      width: { size: wordEStyle.colWidths[0], type: WidthType.PERCENTAGE },
                      shading: { fill: 'F8FAFC' },
                      margins: wordEMargins,
                      children: [
                        new Paragraph({
                          children: [new TextRun({ text: k, font: docWordFont, bold: true, size: wordESize })],
                        }),
                      ],
                    }),
                    new TableCell({
                      width: { size: wordEStyle.colWidths[1], type: WidthType.PERCENTAGE },
                      margins: wordEMargins,
                      children: [
                        new Paragraph({
                          children: [new TextRun({ text: v, font: docWordFont, size: wordESize })],
                        }),
                      ],
                    }),
                  ],
                })
            ),
          })
        );
      }

      children.push(...buildSignatureWordNodes(ctx.config, ori, ctx.currentUser, imageMap));
    }

    return {
      properties: {
        page: {
          size: {
            width: convertMillimetersToTwip(isLandscape ? 330 : 215),
            height: convertMillimetersToTwip(isLandscape ? 215 : 330),
            orientation: isLandscape ? PageOrientation.LANDSCAPE : PageOrientation.PORTRAIT,
          },
          margin: {
            top: convertMillimetersToTwip(14),
            bottom: convertMillimetersToTwip(14),
            left: convertMillimetersToTwip(15),
            right: convertMillimetersToTwip(15),
          },
        },
      },
      children,
    };
  });

  const doc = new Document({
    styles: {
      default: {
        document: {
          run: {
            font: resolveWordFontName(rootCtx.config.doc_font),
          },
        },
      },
    },
    sections,
  });
  const blob = await Packer.toBlob(doc);
  triggerDownload(
    blob,
    `Laporan_SOP_F4_${rootCtx.selectedDoc}${buildExportFileSuffix(rootCtx)}.docx`
  );
}

export function exportPrintReportXls(ctx: PrintExportContext, isTemplate = false) {
  const wb = XLSX.utils.book_new();
  const hasMultiBundles = Boolean(ctx.guruBundles && ctx.guruBundles.length > 0);
  const allStudents = hasMultiBundles
    ? Array.from(
        new Map(
          ctx.guruBundles!.flatMap((b) => b.students).map((s) => [s.id, s])
        ).values()
      )
    : ctx.students;
  const allSelectedStudents = hasMultiBundles
    ? Array.from(
        new Map(
          ctx.guruBundles!
            .flatMap((b) => (b.selectedStudents && b.selectedStudents.length > 0 ? b.selectedStudents : b.students))
            .map((s) => [s.id, s])
        ).values()
      )
    : ctx.selectedStudents && ctx.selectedStudents.length > 0
      ? ctx.selectedStudents
      : ctx.students;
  const allLogs = hasMultiBundles
    ? Array.from(
        new Map(
          ctx.guruBundles!.flatMap((b) => b.logs).map((l) => [l.id, l])
        ).values()
      )
    : ctx.logs;
  const activeGuruUser = ctx.guruBundles?.[0]?.currentUser ?? ctx.currentUser;
  const activeDummyMeta = ctx.guruBundles?.[0]?.dummyMeta ?? ctx.dummyMeta;

  // Sheet 1: Identitas & Kop Surat (editable template & export)
  const configRows: Record<string, string | number>[] = [
    { Field: 'Nama Sekolah', Nilai: ctx.config.nama_sekolah },
    { Field: 'Tahun Ajaran', Nilai: ctx.config.tahun_ajaran },
    { Field: 'Tempat & Tanggal', Nilai: resolvePrintTempatTanggal(ctx.config) },
    { Field: 'Nama Guru Wali', Nilai: activeGuruUser?.nama || ctx.config.nama_guru_wali },
    { Field: 'NIP Guru Wali', Nilai: activeGuruUser?.nip || ctx.config.nip_guru_wali },
    { Field: 'Nama Kepala Sekolah', Nilai: ctx.config.nama_kepsek },
    { Field: 'NIP Kepala Sekolah', Nilai: ctx.config.nip_kepsek },
    ...(activeDummyMeta
      ? [
          {
            Field: 'Kebutuhan Laporan',
            Nilai: `${activeDummyMeta.activeMonths} Bulan (${formatShortIdDateExport(
              activeDummyMeta.startDate
            )} s.d. ${formatShortIdDateExport(activeDummyMeta.effectiveEndDate)})`,
          },
        ]
      : []),
    ...ctx.config.kop_lines.map((line, i) => ({
      Field: `Kop Baris ${i + 1}`,
      Nilai: line.text,
    })),
  ];
  const wsConfig = XLSX.utils.json_to_sheet(configRows);
  wsConfig['!cols'] = [{ wch: 24 }, { wch: 70 }];
  XLSX.utils.book_append_sheet(wb, wsConfig, 'Identitas_Kop');

  if (!isTemplate && ctx.guruBundles && ctx.guruBundles.length > 0) {
    const guruRows = ctx.guruBundles.map((b, idx) => ({
      No: idx + 1,
      'Nama Guru Wali': b.currentUser?.nama || '-',
      'NIP / Login': b.currentUser?.nip || '-',
      Jabatan: b.currentUser?.jabatan || b.currentUser?.role || 'Guru Wali',
      'Jumlah Murid': b.students.length,
      'Jumlah Jurnal': b.logs.length,
    }));
    const wsGuru = XLSX.utils.json_to_sheet(guruRows);
    XLSX.utils.book_append_sheet(wb, wsGuru, 'Daftar_Guru_Wali');
  }

  // Sheet 2: Lampiran A (Data Murid)
  const studentRows = (allStudents.length > 0 ? allStudents : []).map(getStudentExportColumns);
  const wsMurid = XLSX.utils.json_to_sheet(
    studentRows.length > 0 ? studentRows : [STUDENT_TEMPLATE_SAMPLE]
  );
  XLSX.utils.book_append_sheet(wb, wsMurid, 'Data_Murid');

  if (!isTemplate) {
    // Sheet 3: Lampiran B (5 Aspek sesuai periode aktif)
    const visiblePeriodesMeta =
      ctx.visiblePeriodes && ctx.visiblePeriodes.length > 0
        ? EVALUASI_PERIODES.filter((p) => ctx.visiblePeriodes!.includes(p.value))
        : EVALUASI_PERIODES;
    const isAllB = ctx.lampiranBPeriode === 'semua';
    const effectiveSinglePeriode =
      !isAllB && visiblePeriodesMeta.some((p) => p.value === ctx.lampiranBPeriode)
        ? ctx.lampiranBPeriode
        : (visiblePeriodesMeta[visiblePeriodesMeta.length - 1]?.value ?? '6 Bulan');
    const periodesToExport = isAllB
      ? visiblePeriodesMeta
      : visiblePeriodesMeta.filter((p) => p.value === effectiveSinglePeriode);
    const aspekStudents = allSelectedStudents;
    const aspekRows: Record<string, string>[] = [];
    aspekStudents.forEach((st) => {
      periodesToExport.forEach((p) => {
        const snap = getSnapshotForPeriode(st.perkembangan, p.value);
        aspekRows.push({
          'Guru Wali': st.guru_wali_nama || '-',
          'Nama Murid': st.nama_lengkap,
          Kelas: st.kelas,
          Periode: p.value === '1 Tahun' ? '1 Tahun (12 Bulan)' : p.label,
          'Rentang Waktu': activeDummyMeta?.periodRanges?.[p.value] || '-',
          Akademik: snap.akademik || '-',
          Karakter: snap.karakter || '-',
          'Sosial-Emosional': snap.sosial_emosional || '-',
          Kedisiplinan: snap.kedisiplinan || '-',
          'Potensi & Minat': snap.potensi_minat || '-',
        });
      });
    });
    const wsAspek = XLSX.utils.json_to_sheet(aspekRows);
    XLSX.utils.book_append_sheet(wb, wsAspek, 'Lampiran_B_5_Aspek');

    // Sheet 4: Lampiran C (Jurnal)
    const logRows = allLogs.map((l, idx) => ({
      No: idx + 1,
      Tanggal: l.tanggal,
      Sesi: l.sesi_ke,
      Murid: l.student_name,
      Bidang: l.kategori,
      Topik: l.topik,
      Uraian: l.uraian,
      'Tindak Lanjut': l.tindak_lanjut,
      Status: l.status_kanban,
    }));
    const wsLogs = XLSX.utils.json_to_sheet(logRows);
    XLSX.utils.book_append_sheet(wb, wsLogs, 'Lampiran_C_Jurnal');

    // Sheet 5: Lampiran D (Daftar Hadir sesuai sesi aktif)
    const sessCount = Math.min(9, Math.max(1, ctx.activeSessionCount ?? 9));
    const attRows = allStudents.map((st, idx) => {
      const sliced = Array.from({ length: sessCount }, (_, i) => Boolean(st.kehadiran?.[i]));
      const row: Record<string, string | number> = {
        No: idx + 1,
        'Guru Wali': st.guru_wali_nama || '-',
        'Nama Murid': st.nama_lengkap,
        Kelas: st.kelas,
      };
      sliced.forEach((present, i) => {
        const dateTag = activeDummyMeta?.sessionDates?.[i]
          ? ` (${formatShortIdDateExport(activeDummyMeta.sessionDates[i])})`
          : '';
        row[`Sesi ${i + 1}${dateTag}`] = present ? '✓' : '—';
      });
      row['Persentase (%)'] = calcAttendancePct(sliced);
      return row;
    });
    const wsAtt = XLSX.utils.json_to_sheet(attRows);
    XLSX.utils.book_append_sheet(wb, wsAtt, 'Lampiran_D_Presensi');

    // Sheet 6: Lampiran E (Detail BK A-F)
    const bkSheetRows = allSelectedStudents.map((st, idx) => ({
      No: idx + 1,
      'Nama Murid': st.nama_lengkap,
      Kelas: st.kelas,
      'Bagian A (Identitas & Keluarga)': `Anak ke-${st.bk_detail?.a7_anak_ke || '-'} dari ${st.bk_detail?.a8_jumlah_saudara || '-'} bersaudara · Tinggal bersama: ${st.bk_detail?.a10_tinggal_bersama || '-'} · Jarak: ${st.bk_detail?.a11_jarak_rumah || '-'} (${st.bk_detail?.a12_transportasi || '-'}) · Kontak Darurat: ${st.bk_detail?.a18_wali_kontak_darurat || '-'}`,
      'Bagian B (Kesehatan Fisik & Psikis)': `TB/BB: ${st.bk_detail?.b_tinggi_berat || '-'} · Gol. Darah: ${st.bk_detail?.b_golongan_darah || '-'} · Riwayat: ${st.bk_detail?.b_riwayat_penyakit || '-'} · Psikis: ${st.bk_detail?.b_kondisi_psikis || '-'}`,
      'Bagian C (Akademik & Belajar)': `Mapel Disukai: ${st.bk_detail?.c_mapel_disukai || '-'} · Sulit: ${st.bk_detail?.c_mapel_sulit || '-'} · Hambatan: ${st.bk_detail?.c_hambatan_akademik || '-'} · Prestasi: ${st.bk_detail?.c_prestasi_akademik || '-'}`,
      'Bagian D (Pribadi & Sosial)': `Kelebihan: ${st.bk_detail?.d_sifat_kelebihan || '-'} · Organisasi: ${st.bk_detail?.d_organisasi_ekskul || '-'} · Hubungan Sosial: ${st.bk_detail?.d_hubungan_teman_sebaya || '-'}`,
      'Bagian E (Karir & Masa Depan)': `Cita-cita: ${st.bk_detail?.e_cita_cita || '-'} · Rencana Lulus: ${st.bk_detail?.e_rencana_setelah_lulus || '-'} · Pilihan Studi/Kerja: ${st.bk_detail?.e_pilihan_studi_kerja || '-'}`,
      'Bagian F (Harapan Layanan BK)': `Harapan: ${st.bk_detail?.f_harapan_layanan_bk || '-'} · Topik Konseling: ${st.bk_detail?.f_topik_konseling_diinginkan || '-'} · Kesediaan Ortu: ${st.bk_detail?.f_kesediaan_orang_tua || '-'}`,
    }));
    const wsBk = XLSX.utils.json_to_sheet(bkSheetRows);
    XLSX.utils.book_append_sheet(wb, wsBk, 'Lampiran_E_Detail_BK');
  }

  XLSX.writeFile(
    wb,
    isTemplate
      ? 'Template_Cetak_SOP_F4_WaliConnect.xlsx'
      : `Laporan_Cetak_SOP_F4_${ctx.selectedDoc}${buildExportFileSuffix(ctx)}.xlsx`
  );
}

export async function downloadPrintTemplateWord(config: WcPrintConfig) {
  const rows: [string, string][] = [
    ['Nama Sekolah', config.nama_sekolah],
    ['Tahun Ajaran', config.tahun_ajaran],
    ['Tempat & Tanggal', resolvePrintTempatTanggal(config)],
    ['Nama Guru Wali', config.nama_guru_wali],
    ['NIP Guru Wali', config.nip_guru_wali],
    ['Nama Kepala Sekolah', config.nama_kepsek],
    ['NIP Kepala Sekolah', config.nip_kepsek],
    ...config.kop_lines.map((line, i): [string, string] => [`Kop Baris ${i + 1}`, line.text]),
  ];

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            size: {
              width: convertMillimetersToTwip(215),
              height: convertMillimetersToTwip(330),
              orientation: PageOrientation.PORTRAIT,
            },
          },
        },
        children: [
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 120 },
            children: [
              new TextRun({
                text: 'TEMPLATE KONFIGURASI CETAK & KOP SURAT F4 — WALICONNECT PRO',
                bold: true,
                size: 26,
              }),
            ],
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 200 },
            children: [
              new TextRun({
                text: 'Ubah kolom Nilai di bawah, simpan sebagai .docx, lalu unggah kembali lewat tombol Import XLS / Word.',
                italics: true,
                size: 18,
              }),
            ],
          }),
          makeWordTable(['Field', 'Nilai'], rows),
        ],
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  triggerDownload(blob, 'Template_Cetak_SOP_F4_WaliConnect.docx');
}

export interface ImportedPrintPayload {
  configPatch: Partial<WcPrintConfig>;
  importedStudents: WcStudent[];
}

function applyKeyValueConfigRows(
  pairs: { field: string; val: string }[],
  currentConfig: WcPrintConfig
): Partial<WcPrintConfig> {
  const patch: Partial<WcPrintConfig> = {};
  const nextKop: KopLine[] = currentConfig.kop_lines.map((l) => ({ ...l }));

  pairs.forEach(({ field, val }) => {
    const f = field.trim().toLowerCase();
    const v = val.trim();
    if (!v) return;
    if (f.includes('nama sekolah')) patch.nama_sekolah = v;
    else if (f.includes('tahun ajaran')) patch.tahun_ajaran = v;
    else if (f.includes('tempat')) patch.tempat_tanggal = v;
    else if (f.includes('nama guru')) patch.nama_guru_wali = v;
    else if (f.includes('nip guru')) patch.nip_guru_wali = v;
    else if (f.includes('nama kepala') || f.includes('nama kepsek')) patch.nama_kepsek = v;
    else if (f.includes('nip kepala') || f.includes('nip kepsek')) patch.nip_kepsek = v;
    else {
      const m = f.match(/kop baris\s*(\d+)/);
      if (m) {
        const idx = Number(m[1]) - 1;
        if (idx >= 0 && idx < nextKop.length) {
          nextKop[idx] = { ...nextKop[idx], text: v };
          patch.kop_lines = nextKop;
        }
      }
    }
  });

  return patch;
}

export async function importPrintTemplateFromFile(
  file: File,
  currentConfig: WcPrintConfig
): Promise<ImportedPrintPayload> {
  const lower = file.name.toLowerCase();

  if (lower.endsWith('.docx')) {
    const tables = await readDocxTables(file);
    const pairs: { field: string; val: string }[] = [];
    const importedStudents: WcStudent[] = [];

    tables.forEach((tbl) => {
      if (tbl.length < 2) return;
      const h0 = tbl[0].map((c) => c.toLowerCase());
      if (h0.some((c) => c.includes('field')) && h0.some((c) => c.includes('nilai'))) {
        for (let i = 1; i < tbl.length; i++) {
          pairs.push({ field: tbl[i][0] || '', val: tbl[i][1] || '' });
        }
      } else if (h0.some((c) => /nama|nis|kelas/i.test(c))) {
        const headers = tbl[0];
        for (let i = 1; i < tbl.length; i++) {
          const obj: Record<string, string> = {};
          headers.forEach((h, ci) => {
            obj[h] = tbl[i][ci] || '';
          });
          const st = mapRowToStudent(obj, importedStudents.length);
          if (st) importedStudents.push(st);
        }
      }
    });

    const configPatch = applyKeyValueConfigRows(pairs, currentConfig);
    if (Object.keys(configPatch).length === 0 && importedStudents.length === 0) {
      throw new Error(
        'Format tabel pada file Word (.docx) tidak dikenali. Gunakan Template Word Cetak F4.'
      );
    }
    return { configPatch, importedStudents };
  }

  if (lower.endsWith('.xlsx') || lower.endsWith('.xls') || lower.endsWith('.csv')) {
    const buf = await file.arrayBuffer();
    const wb = XLSX.read(buf, { type: 'array' });
    let configPatch: Partial<WcPrintConfig> = {};
    const importedStudents: WcStudent[] = [];

    const cfgSheetName = wb.SheetNames.find((n) => /identitas|kop|konfig/i.test(n));
    if (cfgSheetName) {
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[cfgSheetName], {
        defval: '',
      });
      const pairs = rows.map((r) => ({
        field: String(r.Field ?? r.field ?? Object.values(r)[0] ?? ''),
        val: String(r.Nilai ?? r.nilai ?? Object.values(r)[1] ?? ''),
      }));
      configPatch = applyKeyValueConfigRows(pairs, currentConfig);
    }

    const muridSheetName = wb.SheetNames.find((n) => /murid|data/i.test(n));
    if (muridSheetName) {
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[muridSheetName], {
        defval: '',
      });
      rows.forEach((r, idx) => {
        const st = mapRowToStudent(r, idx);
        if (st) importedStudents.push(st);
      });
    }

    if (Object.keys(configPatch).length === 0 && importedStudents.length === 0) {
      throw new Error('Tidak ditemukan data Identitas/Kop atau Data Murid valid pada file Excel.');
    }
    return { configPatch, importedStudents };
  }

  throw new Error('Format file import harus .xlsx, .xls, .csv, atau .docx.');
}

// ---------- 3. GENERIC TABLE EXPORT / IMPORT / TEMPLATE / PRINT ----------

export interface PrintTablePayload {
  title: string;
  subtitle?: string;
  headers: string[];
  rows: string[][];
  landscape?: boolean;
}

export function triggerTablePrint(payload: PrintTablePayload) {
  window.dispatchEvent(new CustomEvent<PrintTablePayload>('wc-print-table', { detail: payload }));
}

export function exportRecordsToXls(
  rows: Record<string, string | number>[],
  sheetName: string,
  filename: string
) {
  const wb = XLSX.utils.book_new();
  const safeRows = rows.length > 0 ? rows : [{ Info: 'Tidak ada data' }];
  const ws = XLSX.utils.json_to_sheet(safeRows);
  const keys = Object.keys(safeRows[0] || {});
  ws['!cols'] = keys.map((k) => ({ wch: Math.max(15, k.length + 4) }));
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
  XLSX.writeFile(wb, filename);
}

export function downloadRecordsXlsTemplate(
  sampleRows: Record<string, string | number>[],
  guideLines: string[],
  sheetName: string,
  filename: string
) {
  const wb = XLSX.utils.book_new();
  const wsData = XLSX.utils.json_to_sheet(sampleRows);
  const keys = Object.keys(sampleRows[0] || {});
  wsData['!cols'] = keys.map((k) => ({ wch: Math.max(16, k.length + 5) }));
  XLSX.utils.book_append_sheet(wb, wsData, sheetName.slice(0, 31));

  if (guideLines.length > 0) {
    const wsGuide = XLSX.utils.aoa_to_sheet(guideLines.map((l) => [l]));
    wsGuide['!cols'] = [{ wch: 105 }];
    XLSX.utils.book_append_sheet(wb, wsGuide, 'Petunjuk');
  }
  XLSX.writeFile(wb, filename);
}

export function exportRecordsToPdf(
  title: string,
  subtitle: string,
  headers: string[],
  rows: string[][],
  filename: string,
  landscape = true
) {
  const doc = new jsPDF({
    orientation: landscape ? 'landscape' : 'portrait',
    unit: 'mm',
    format: [215, 330],
  });
  doc.setFont('times', 'bold');
  doc.setFontSize(13);
  doc.text(title, 14, 16);
  doc.setFont('times', 'normal');
  doc.setFontSize(9.5);
  doc.text(
    `${subtitle} · Dicetak: ${new Date().toLocaleDateString('id-ID')}`,
    14,
    22
  );

  autoTable(doc, {
    startY: 27,
    rowPageBreak: 'avoid',
    head: [headers],
    body: rows,
    styles: { font: 'times', fontSize: 8.2, cellPadding: 2 },
    headStyles: { fillColor: [30, 64, 175], textColor: 255, fontStyle: 'bold' },
  });

  doc.save(filename);
}

export async function exportRecordsToWord(
  title: string,
  subtitle: string,
  headers: string[],
  rows: string[][],
  filename: string,
  landscape = true
) {
  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            size: {
              width: convertMillimetersToTwip(landscape ? 330 : 215),
              height: convertMillimetersToTwip(landscape ? 215 : 330),
              orientation: landscape ? PageOrientation.LANDSCAPE : PageOrientation.PORTRAIT,
            },
            margin: {
              top: convertMillimetersToTwip(12),
              bottom: convertMillimetersToTwip(12),
              left: convertMillimetersToTwip(12),
              right: convertMillimetersToTwip(12),
            },
          },
        },
        children: [
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 100 },
            children: [new TextRun({ text: title, bold: true, size: 26 })],
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 180 },
            children: [new TextRun({ text: subtitle, italics: true, size: 18 })],
          }),
          makeWordTable(headers, rows),
        ],
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  triggerDownload(blob, filename);
}

export async function importRecordsFromFile(file: File): Promise<Record<string, unknown>[]> {
  const lower = file.name.toLowerCase();

  if (lower.endsWith('.docx')) {
    const tables = await readDocxTables(file);
    const out: Record<string, unknown>[] = [];
    for (const tbl of tables) {
      if (tbl.length < 2) continue;
      const headers = tbl[0].map((h) => h.trim());
      if (headers.filter(Boolean).length === 0) continue;
      for (let i = 1; i < tbl.length; i++) {
        const obj: Record<string, string> = {};
        let nonEmpty = false;
        headers.forEach((h, idx) => {
          const val = (tbl[i][idx] || '').trim();
          if (val && val !== '-') nonEmpty = true;
          obj[h] = val === '-' ? '' : val;
        });
        if (nonEmpty) out.push(obj);
      }
    }
    if (out.length === 0) {
      throw new Error('Tabel data tidak ditemukan di file Word (.docx). Gunakan Template Word (.docx).');
    }
    return out;
  }

  if (lower.endsWith('.xlsx') || lower.endsWith('.xls') || lower.endsWith('.csv')) {
    const buf = await file.arrayBuffer();
    const wb = XLSX.read(buf, { type: 'array' });
    const sheetName =
      wb.SheetNames.find((n) => !/petunjuk|guide/i.test(n)) || wb.SheetNames[0];
    const ws = wb.Sheets[sheetName];
    const json = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: '' });
    if (json.length === 0) {
      throw new Error('Tidak ada baris data pada file Excel/CSV.');
    }
    return json;
  }

  throw new Error('Format file belum didukung. Gunakan .xlsx, .xls, .csv, atau .docx.');
}

