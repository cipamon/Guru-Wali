import { doc, writeBatch } from 'firebase/firestore';
import * as XLSX from 'xlsx';
import {
  COLLECTIONS,
  createEmptyBkDetail,
  createEmptyPerwalianInduk,
  createEmptyStudent,
  db,
  findStudentSiswaAccount,
  handleFirestoreError,
  OperationType,
  sanitizeStudentForFirestore,
  sanitizeUserForFirestore,
} from './firebase';
import type { WcStudent, WcUser } from '../types/waliconnect';

export const BUNDLED_DAFTAP_PD_CSV_URL =
  '/assets/aistudio/daftar_pd-SMA_NEGERI_1_KUDUS-2026-09-07_07_56_07-sort_146e41db.csv';

const MONTHS_ID = [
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

export interface ParsedDapodikStudent {
  rowNo: string;
  nama: string;
  nipd: string;
  jk: 'L' | 'P';
  nisn: string;
  tempatLahir: string;
  tanggalLahirRaw: string;
  tanggalLahirIndo: string;
  nik: string;
  agama: string;
  alamatJalan: string;
  rt: string;
  rw: string;
  dusun: string;
  kelurahan: string;
  kecamatan: string;
  kodePos: string;
  jenisTinggal: string;
  alatTransportasi: string;
  telepon: string;
  hp: string;
  email: string;
  skhun: string;
  penerimaKps: string;
  noKps: string;
  ayahNama: string;
  ayahTahunLahir: string;
  ayahPendidikan: string;
  ayahPekerjaan: string;
  ayahPenghasilan: string;
  ayahNik: string;
  ibuNama: string;
  ibuTahunLahir: string;
  ibuPendidikan: string;
  ibuPekerjaan: string;
  ibuPenghasilan: string;
  ibuNik: string;
  waliNama: string;
  waliTahunLahir: string;
  waliPendidikan: string;
  waliPekerjaan: string;
  waliPenghasilan: string;
  waliNik: string;
  rombel: string;
  noPesertaUn: string;
  noSeriIjazah: string;
  penerimaKip: string;
  noKip: string;
  namaDiKip: string;
  noKks: string;
  noRegAkta: string;
  bank: string;
  noRekening: string;
  rekeningAtasNama: string;
  layakPip: string;
  alasanLayakPip: string;
  kebutuhanKhusus: string;
  sekolahAsal: string;
  anakKe: string;
  lintang: string;
  bujur: string;
  noKk: string;
  beratBadan: string;
  tinggiBadan: string;
  lingkarKepala: string;
  jmlSaudara: string;
  jarakSekolahKm: string;
}

export interface DapodikSyncPlan {
  parsedCount: number;
  studentsToWrite: WcStudent[];
  usersToWrite: WcUser[];
  studentCreatedCount: number;
  studentUpdatedCount: number;
  studentUnchangedCount: number;
  siswaCreatedCount: number;
  siswaUpdatedCount: number;
  ortuCreatedCount: number;
  ortuUpdatedCount: number;
  totalWrites: number;
}

export interface DapodikSyncProgress {
  phase: 'students' | 'users' | 'done';
  completedBatches: number;
  totalBatches: number;
  completedWrites: number;
  totalWrites: number;
}

function cleanCell(raw: unknown): string {
  if (raw === null || raw === undefined) return '';
  let s = String(raw)
    .replace(/\u00a0/g, ' ')
    .replace(/â€“/g, '–')
    .replace(/â€”/g, '—')
    .replace(/\s+/g, ' ')
    .trim();
  if (!s || s === '-' || s === '--' || s === '---') return '';
  return s;
}

function cleanNumericId(raw: unknown): string {
  const s = cleanCell(raw).replace(/^'+/, '');
  if (!s || /^0+$/.test(s)) return '';
  return s;
}

function cleanPositiveNumStr(raw: unknown): string {
  const s = cleanCell(raw);
  if (!s || s === '0' || s === '0.0') return '';
  return s;
}

function cleanPhone(raw: unknown): string {
  let s = cleanCell(raw).replace(/[^\d+]/g, '');
  if (!s || /^0+$/.test(s) || s.length < 7) return '';
  if (s.startsWith('+62')) s = '0' + s.slice(3);
  else if (s.startsWith('62') && s.length >= 11) s = '0' + s.slice(2);
  else if (s.startsWith('8') && s.length >= 9) s = '0' + s;
  return s;
}

export function formatTempatLahirTitleCase(raw: string): string {
  const cleaned = cleanCell(raw);
  if (!cleaned) return '';
  const titled = cleaned
    .toLowerCase()
    .replace(/(^|[\s(./-])([a-z\u00C0-\u024F])/g, (_, sep: string, ch: string) => {
      return `${sep}${ch.toUpperCase()}`;
    });
  return titled.replace(/\b(Dki|Diy|Ntb|Ntt)\b/g, (m) => m.toUpperCase());
}

function formatTanggalIndo(raw: string): string {
  const s = cleanCell(raw);
  if (!s) return '';
  const isoMatch = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  if (isoMatch) {
    const year = isoMatch[1];
    const monthIdx = Number(isoMatch[2]) - 1;
    const day = Number(isoMatch[3]);
    if (monthIdx >= 0 && monthIdx < 12 && day >= 1 && day <= 31) {
      return `${day} ${MONTHS_ID[monthIdx]} ${year}`;
    }
  }
  const shortUsMatch = /^(\d{1,2})\/(\d{1,2})\/(\d{2})$/.exec(s);
  if (shortUsMatch) {
    const monthIdx = Number(shortUsMatch[1]) - 1;
    const day = Number(shortUsMatch[2]);
    const yy = Number(shortUsMatch[3]);
    const year = String(yy >= 50 ? 1900 + yy : 2000 + yy);
    if (monthIdx >= 0 && monthIdx < 12 && day >= 1 && day <= 31) {
      return `${day} ${MONTHS_ID[monthIdx]} ${year}`;
    }
  }
  const dmyMatch = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(s);
  if (dmyMatch) {
    const day = Number(dmyMatch[1]);
    const monthIdx = Number(dmyMatch[2]) - 1;
    const year = dmyMatch[3];
    if (monthIdx >= 0 && monthIdx < 12 && day >= 1 && day <= 31) {
      return `${day} ${MONTHS_ID[monthIdx]} ${year}`;
    }
  }
  return s;
}

function formatAlamat(p: ParsedDapodikStudent): string {
  const parts: string[] = [];
  if (p.alamatJalan) parts.push(p.alamatJalan);
  if (p.rt || p.rw) {
    parts.push(`RT ${p.rt || '-'} / RW ${p.rw || '-'}`);
  }
  if (p.dusun && !p.alamatJalan.toLowerCase().includes(p.dusun.toLowerCase())) {
    parts.push(`Dusun ${p.dusun}`);
  }
  if (p.kelurahan) parts.push(`Kel. ${p.kelurahan}`);
  if (p.kecamatan) parts.push(`Kec. ${p.kecamatan}`);
  if (p.kodePos) parts.push(p.kodePos);
  return parts.join(', ');
}

function buildCoordAndMapUrl(lintangRaw: string, bujurRaw: string): {
  koordinat: string;
  mapUrl: string;
} {
  let lat = Number(cleanCell(lintangRaw).replace(',', '.'));
  const lng = Number(cleanCell(bujurRaw).replace(',', '.'));
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return { koordinat: '', mapUrl: '' };
  }
  if (Math.abs(lat) < 0.001 && Math.abs(lng) < 0.001) {
    return { koordinat: '', mapUrl: '' };
  }
  // Fix occasional positive latitude typo for Kudus/Central Java (around -6.8 S)
  if (lat > 5 && lat < 11 && lng > 95 && lng < 141) {
    lat = -lat;
  }
  if (lat < -15 || lat > 10 || lng < 90 || lng > 145) {
    return { koordinat: '', mapUrl: '' };
  }
  const latStr = Number(lat.toFixed(6)).toString();
  const lngStr = Number(lng.toFixed(6)).toString();
  return {
    koordinat: `${latStr}, ${lngStr}`,
    mapUrl: `https://maps.google.com/?q=${latStr},${lngStr}`,
  };
}

function normalizeClassCompare(raw: string): string {
  return cleanCell(raw)
    .toUpperCase()
    .replace(/\b0+(\d+)\b/g, '$1')
    .replace(/\s+/g, ' ');
}

function normalizeNameCompare(raw: string): string {
  return cleanCell(raw)
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isUsefulParentName(name: string): boolean {
  const s = cleanCell(name).toLowerCase();
  if (!s) return false;
  if (s === 'tidak ada' || s === 'alm' || s === 'almarhum' || s === 'sudah meninggal') return false;
  return true;
}

function formatParentEduJob(edu: string, job: string): string {
  const e = cleanCell(edu);
  const j = cleanCell(job);
  const cleanEdu = e && e !== 'Tidak sekolah' ? e : e === 'Tidak sekolah' && j ? e : '';
  if (cleanEdu && j) return `${cleanEdu} / ${j}`;
  return j || cleanEdu || '';
}

function combineFamilyIncome(ayahInc: string, ibuInc: string, waliInc: string): string {
  const parts: string[] = [];
  if (ayahInc && !ayahInc.toLowerCase().includes('tidak berpenghasilan')) {
    parts.push(`Ayah: ${ayahInc}`);
  }
  if (ibuInc && !ibuInc.toLowerCase().includes('tidak berpenghasilan')) {
    parts.push(`Ibu: ${ibuInc}`);
  }
  if (parts.length === 0 && waliInc && !waliInc.toLowerCase().includes('tidak berpenghasilan')) {
    parts.push(`Wali: ${waliInc}`);
  }
  if (parts.length > 0) return parts.join(' | ');
  return ayahInc || ibuInc || waliInc || '';
}

function inferParentStatus(name: string, job: string): string {
  if (!name) return '';
  if (job.toLowerCase().includes('meninggal')) return 'Sudah Meninggal';
  return 'Masih Hidup';
}

export function isDapodikAoa(aoa: unknown[][]): boolean {
  for (let r = 0; r < Math.min(aoa.length, 15); r++) {
    const row = aoa[r] || [];
    const c0 = cleanCell(row[0]).toLowerCase();
    const c1 = cleanCell(row[1]).toLowerCase();
    const c2 = cleanCell(row[2]).toLowerCase();
    const c4 = cleanCell(row[4]).toLowerCase();
    if (c0 === 'no' && c1 === 'nama' && (c2 === 'nipd' || c4 === 'nisn')) {
      return true;
    }
  }
  return false;
}

export function parseDapodikAoa(aoa: unknown[][]): ParsedDapodikStudent[] {
  let headerRowIdx = -1;
  for (let r = 0; r < Math.min(aoa.length, 20); r++) {
    const row = aoa[r] || [];
    const c0 = cleanCell(row[0]).toLowerCase();
    const c1 = cleanCell(row[1]).toLowerCase();
    const c2 = cleanCell(row[2]).toLowerCase();
    const c4 = cleanCell(row[4]).toLowerCase();
    if (c0 === 'no' && c1 === 'nama' && (c2 === 'nipd' || c4 === 'nisn')) {
      headerRowIdx = r;
      break;
    }
  }

  const startIdx = headerRowIdx >= 0 ? headerRowIdx + 1 : 0;
  const parsed: ParsedDapodikStudent[] = [];

  for (let r = startIdx; r < aoa.length; r++) {
    const row = aoa[r] || [];
    const noStr = cleanCell(row[0]);
    if (!/^\d+$/.test(noStr)) continue;

    const nama = cleanCell(row[1]);
    if (!nama || nama.toLowerCase() === 'nama') continue;

    const jkRaw = cleanCell(row[3]).toUpperCase();
    const tanggalLahirRaw = cleanCell(row[6]);

    // Check if Wali block (cols 36..41) actually has a real wali name
    const rawWaliNama = cleanCell(row[36]);
    const hasWali = isUsefulParentName(rawWaliNama);

    parsed.push({
      rowNo: noStr,
      nama,
      nipd: cleanNumericId(row[2]),
      jk: jkRaw.startsWith('P') ? 'P' : 'L',
      nisn: cleanNumericId(row[4]),
      tempatLahir: formatTempatLahirTitleCase(cleanCell(row[5])),
      tanggalLahirRaw,
      tanggalLahirIndo: formatTanggalIndo(tanggalLahirRaw),
      nik: cleanNumericId(row[7]),
      agama: cleanCell(row[8]),
      alamatJalan: cleanCell(row[9]),
      rt: cleanCell(row[10]),
      rw: cleanCell(row[11]),
      dusun: cleanCell(row[12]),
      kelurahan: cleanCell(row[13]),
      kecamatan: cleanCell(row[14]),
      kodePos: cleanCell(row[15]),
      jenisTinggal: cleanCell(row[16]),
      alatTransportasi: cleanCell(row[17]),
      telepon: cleanPhone(row[18]),
      hp: cleanPhone(row[19]),
      email: cleanCell(row[20]),
      skhun: cleanCell(row[21]),
      penerimaKps: cleanCell(row[22]),
      noKps: cleanCell(row[23]),
      ayahNama: cleanCell(row[24]),
      ayahTahunLahir: cleanPositiveNumStr(row[25]),
      ayahPendidikan: cleanCell(row[26]),
      ayahPekerjaan: cleanCell(row[27]),
      ayahPenghasilan: cleanCell(row[28]),
      ayahNik: cleanNumericId(row[29]),
      ibuNama: cleanCell(row[30]),
      ibuTahunLahir: cleanPositiveNumStr(row[31]),
      ibuPendidikan: cleanCell(row[32]),
      ibuPekerjaan: cleanCell(row[33]),
      ibuPenghasilan: cleanCell(row[34]),
      ibuNik: cleanNumericId(row[35]),
      waliNama: hasWali ? rawWaliNama : '',
      waliTahunLahir: hasWali ? cleanPositiveNumStr(row[37]) : '',
      waliPendidikan: hasWali ? cleanCell(row[38]) : '',
      waliPekerjaan: hasWali ? cleanCell(row[39]) : '',
      waliPenghasilan: hasWali ? cleanCell(row[40]) : '',
      waliNik: hasWali ? cleanNumericId(row[41]) : '',
      rombel: cleanCell(row[42]),
      noPesertaUn: cleanCell(row[43]),
      noSeriIjazah: cleanCell(row[44]),
      penerimaKip: cleanCell(row[45]),
      noKip: cleanCell(row[46]),
      namaDiKip: cleanCell(row[47]),
      noKks: cleanCell(row[48]),
      noRegAkta: cleanCell(row[49]),
      bank: cleanCell(row[50]),
      noRekening: cleanNumericId(row[51]),
      rekeningAtasNama: cleanCell(row[52]),
      layakPip: cleanCell(row[53]),
      alasanLayakPip: cleanCell(row[54]),
      kebutuhanKhusus: cleanCell(row[55]),
      sekolahAsal: cleanCell(row[56]),
      anakKe: cleanPositiveNumStr(row[57]),
      lintang: cleanCell(row[58]),
      bujur: cleanCell(row[59]),
      noKk: cleanNumericId(row[60]),
      beratBadan: cleanPositiveNumStr(row[61]),
      tinggiBadan: cleanPositiveNumStr(row[62]),
      lingkarKepala: cleanPositiveNumStr(row[63]),
      jmlSaudara: cleanPositiveNumStr(row[64]),
      jarakSekolahKm: cleanPositiveNumStr(row[65]),
    });
  }

  return parsed;
}

export function parseDapodikCsvText(csvText: string): ParsedDapodikStudent[] {
  const wb = XLSX.read(csvText, { type: 'string', raw: true });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  if (!sheet) return [];
  const aoa = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: true }) as unknown[][];
  return parseDapodikAoa(aoa);
}

export function parseDapodikArrayBuffer(buffer: ArrayBuffer): ParsedDapodikStudent[] {
  const wb = XLSX.read(buffer, { type: 'array' });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  if (!sheet) return [];
  const aoa = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: false }) as unknown[][];
  return parseDapodikAoa(aoa);
}

function canonicalJson(val: unknown): string {
  if (val === null || typeof val !== 'object') {
    return JSON.stringify(val);
  }
  if (Array.isArray(val)) {
    return `[${val.map((item) => canonicalJson(item)).join(',')}]`;
  }
  const entries = Object.entries(val as Record<string, unknown>)
    .filter(([k, v]) => v !== undefined && k !== 'updated_at' && k !== 'created_at')
    .sort(([ka], [kb]) => ka.localeCompare(kb));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`;
}

function stableEqualStudent(a: WcStudent, b: WcStudent): boolean {
  return canonicalJson(sanitizeStudentForFirestore(a)) === canonicalJson(sanitizeStudentForFirestore(b));
}

function stableEqualUser(a: WcUser, b: WcUser): boolean {
  return canonicalJson(sanitizeUserForFirestore(a)) === canonicalJson(sanitizeUserForFirestore(b));
}

function pickStudentValue(newVal: string, existingVal?: string): string {
  const n = cleanCell(newVal);
  if (n) return n;
  return cleanCell(existingVal);
}

function mergeBkDetailWithDapodik(
  parsed: ParsedDapodikStudent,
  merged: {
    namaLengkap: string;
    namaPanggilan: string;
    ttl: string;
    agama: string;
    alamatOrtu: string;
    kontakOrtu: string;
  },
  existing?: WcStudent
) {
  const base = createEmptyBkDetail();
  const prev = { ...base, ...(existing?.bk_detail || {}) };
  const tinggiBerat =
    parsed.tinggiBadan && parsed.beratBadan
      ? `${parsed.tinggiBadan} cm / ${parsed.beratBadan} kg`
      : parsed.tinggiBadan
        ? `${parsed.tinggiBadan} cm`
        : parsed.beratBadan
          ? `${parsed.beratBadan} kg`
          : prev.b_tinggi_berat;

  const ayahEduJob = formatParentEduJob(parsed.ayahPendidikan, parsed.ayahPekerjaan);
  const ibuEduJob = formatParentEduJob(parsed.ibuPendidikan, parsed.ibuPekerjaan);
  const income = combineFamilyIncome(
    parsed.ayahPenghasilan,
    parsed.ibuPenghasilan,
    parsed.waliPenghasilan
  );
  const waliEmergency = parsed.waliNama
    ? `${parsed.waliNama}${merged.kontakOrtu ? ` (${merged.kontakOrtu})` : ''}`
    : isUsefulParentName(parsed.ayahNama)
      ? `${parsed.ayahNama}${merged.kontakOrtu ? ` (${merged.kontakOrtu})` : ''}`
      : isUsefulParentName(parsed.ibuNama)
        ? `${parsed.ibuNama}${merged.kontakOrtu ? ` (${merged.kontakOrtu})` : ''}`
        : prev.a18_wali_kontak_darurat;

  return {
    ...prev,
    a1_nama_lengkap: merged.namaLengkap,
    a2_nama_panggilan: merged.namaPanggilan,
    a3_ttl: merged.ttl || prev.a3_ttl,
    a4_agama: merged.agama || prev.a4_agama,
    a7_anak_ke: parsed.anakKe || prev.a7_anak_ke,
    a8_jumlah_saudara: parsed.jmlSaudara || prev.a8_jumlah_saudara,
    a10_tinggal_bersama: parsed.jenisTinggal || prev.a10_tinggal_bersama,
    a11_jarak_rumah: parsed.jarakSekolahKm
      ? `${parsed.jarakSekolahKm} km`
      : prev.a11_jarak_rumah,
    a12_transportasi: parsed.alatTransportasi || prev.a12_transportasi,
    a13_nama_ayah: parsed.ayahNama || prev.a13_nama_ayah,
    a14_pendidikan_pekerjaan_ayah: ayahEduJob || prev.a14_pendidikan_pekerjaan_ayah,
    a15_nama_ibu: parsed.ibuNama || prev.a15_nama_ibu,
    a16_pendidikan_pekerjaan_ibu: ibuEduJob || prev.a16_pendidikan_pekerjaan_ibu,
    a17_penghasilan_keluarga: income || prev.a17_penghasilan_keluarga,
    a18_wali_kontak_darurat: waliEmergency,
    b_tinggi_berat: tinggiBerat,
    e_rencana_setelah_lulus: prev.e_rencana_setelah_lulus || existing?.rencana_lulus || 'Kuliah',
  };
}

function fillIfMissing(existingVal: string | undefined, parsedVal: string, ...stubValues: string[]): string {
  const curr = cleanCell(existingVal);
  if (!curr || stubValues.some((s) => s.toLowerCase() === curr.toLowerCase())) {
    return cleanCell(parsedVal) || curr;
  }
  return curr;
}

function formatNamaDiKip(raw: string): string {
  const s = cleanCell(raw);
  if (!s || s === '0') return '';
  if (s === '1') return 'Sesuai Nama (Kode 1)';
  return s;
}

function mergePerwalianIndukWithDapodik(
  parsed: ParsedDapodikStudent,
  formattedAlamat: string,
  kontakOrtu: string,
  existing?: WcStudent
) {
  const base = createEmptyPerwalianInduk();
  const prev = { ...base, ...(existing?.perwalian_induk || {}) };
  const { koordinat, mapUrl } = buildCoordAndMapUrl(parsed.lintang, parsed.bujur);

  const assistanceTypes: string[] = [];
  if (parsed.penerimaKip.toLowerCase() === 'ya') assistanceTypes.push('KIP');
  if (parsed.penerimaKps.toLowerCase() === 'ya') assistanceTypes.push('KPS');
  if (parsed.layakPip.toLowerCase() === 'ya') assistanceTypes.push('PIP');
  if (parsed.noKks) assistanceTypes.push('KKS');

  const cardNumbers = [
    parsed.noKip ? `KIP: ${parsed.noKip}` : '',
    parsed.noKps ? `KPS: ${parsed.noKps}` : '',
    parsed.noKks ? `KKS: ${parsed.noKks}` : '',
  ]
    .filter(Boolean)
    .join(' · ');

  const rtRw =
    parsed.rt || parsed.rw
      ? `${parsed.rt || '-'} / ${parsed.rw || '-'}`
      : prev.rt_rw;

  const daruratNama = parsed.waliNama || parsed.ibuNama || parsed.ayahNama || prev.kontak_darurat_nama;

  return {
    ...prev,
    nik: fillIfMissing(prev.nik, parsed.nik),
    no_kk: fillIfMissing(prev.no_kk, parsed.noKk),
    no_reg_akta: fillIfMissing(prev.no_reg_akta, parsed.noRegAkta),
    skhun: fillIfMissing(prev.skhun, parsed.skhun),
    no_peserta_un: fillIfMissing(prev.no_peserta_un, parsed.noPesertaUn),
    no_seri_ijazah: fillIfMissing(prev.no_seri_ijazah, parsed.noSeriIjazah),
    email_pribadi: fillIfMissing(prev.email_pribadi, parsed.email),
    telepon_rumah: fillIfMissing(prev.telepon_rumah, parsed.telepon),
    alamat_kk: fillIfMissing(prev.alamat_kk, formattedAlamat),
    rt_rw: fillIfMissing(prev.rt_rw, rtRw),
    dusun: fillIfMissing(prev.dusun, parsed.dusun),
    kelurahan: fillIfMissing(prev.kelurahan, parsed.kelurahan),
    kecamatan: fillIfMissing(prev.kecamatan, parsed.kecamatan),
    kabupaten_kota: prev.kabupaten_kota || 'Kabupaten Kudus',
    kode_pos: fillIfMissing(prev.kode_pos, parsed.kodePos),
    alamat_domisili: fillIfMissing(prev.alamat_domisili, formattedAlamat),
    status_tempat_tinggal: fillIfMissing(
      prev.status_tempat_tinggal,
      parsed.jenisTinggal,
      base.status_tempat_tinggal
    ),
    koordinat_rumah: fillIfMissing(prev.koordinat_rumah, koordinat),
    link_google_maps: fillIfMissing(prev.link_google_maps, mapUrl),
    jarak_tempuh_km: fillIfMissing(prev.jarak_tempuh_km, parsed.jarakSekolahKm),
    moda_transportasi: fillIfMissing(prev.moda_transportasi, parsed.alatTransportasi),
    status_ayah: fillIfMissing(
      prev.status_ayah,
      inferParentStatus(parsed.ayahNama, parsed.ayahPekerjaan),
      base.status_ayah
    ),
    tahun_lahir_ayah: fillIfMissing(prev.tahun_lahir_ayah, parsed.ayahTahunLahir),
    nik_ayah: fillIfMissing(prev.nik_ayah, parsed.ayahNik),
    hp_ayah: fillIfMissing(prev.hp_ayah, parsed.telepon),
    pendidikan_ayah: fillIfMissing(prev.pendidikan_ayah, parsed.ayahPendidikan),
    penghasilan_ayah: fillIfMissing(prev.penghasilan_ayah, parsed.ayahPenghasilan),
    status_ibu: fillIfMissing(
      prev.status_ibu,
      inferParentStatus(parsed.ibuNama, parsed.ibuPekerjaan),
      base.status_ibu
    ),
    tahun_lahir_ibu: fillIfMissing(prev.tahun_lahir_ibu, parsed.ibuTahunLahir),
    nik_ibu: fillIfMissing(prev.nik_ibu, parsed.ibuNik),
    hp_ibu: fillIfMissing(prev.hp_ibu, parsed.telepon),
    pendidikan_ibu: fillIfMissing(prev.pendidikan_ibu, parsed.ibuPendidikan),
    penghasilan_ibu: fillIfMissing(prev.penghasilan_ibu, parsed.ibuPenghasilan),
    nama_wali: fillIfMissing(prev.nama_wali, parsed.waliNama),
    tahun_lahir_wali: fillIfMissing(prev.tahun_lahir_wali, parsed.waliTahunLahir),
    nik_wali: fillIfMissing(prev.nik_wali, parsed.waliNik),
    pendidikan_wali: fillIfMissing(prev.pendidikan_wali, parsed.waliPendidikan),
    pekerjaan_wali: fillIfMissing(prev.pekerjaan_wali, parsed.waliPekerjaan),
    penghasilan_wali: fillIfMissing(prev.penghasilan_wali, parsed.waliPenghasilan),
    hubungan_wali: parsed.waliNama ? (prev.hubungan_wali || 'Wali') : prev.hubungan_wali,
    hp_wali: parsed.waliNama ? fillIfMissing(prev.hp_wali, kontakOrtu) : prev.hp_wali,
    kontak_darurat_nama: fillIfMissing(prev.kontak_darurat_nama, daruratNama),
    kontak_darurat_hp: fillIfMissing(prev.kontak_darurat_hp, kontakOrtu || parsed.hp),
    anak_ke: parsed.anakKe || prev.anak_ke,
    jumlah_saudara: parsed.jmlSaudara || prev.jumlah_saudara,
    penerima_bantuan:
      assistanceTypes.length > 0 && (!cleanCell(prev.penerima_bantuan) || prev.penerima_bantuan === 'Tidak')
        ? `Ya (${assistanceTypes.join(', ')})`
        : prev.penerima_bantuan || 'Tidak',
    jenis_bantuan: fillIfMissing(prev.jenis_bantuan, assistanceTypes.join(', ')),
    no_kartu_bantuan: fillIfMissing(prev.no_kartu_bantuan, cardNumbers),
    no_kps: fillIfMissing(prev.no_kps, parsed.noKps),
    no_kip: fillIfMissing(prev.no_kip, parsed.noKip),
    nama_di_kip: fillIfMissing(prev.nama_di_kip, formatNamaDiKip(parsed.namaDiKip)),
    no_kks: fillIfMissing(prev.no_kks, parsed.noKks),
    layak_pip: fillIfMissing(prev.layak_pip, parsed.layakPip),
    bank: fillIfMissing(prev.bank, parsed.bank),
    no_rekening: fillIfMissing(prev.no_rekening, parsed.noRekening),
    rekening_atas_nama: fillIfMissing(prev.rekening_atas_nama, parsed.rekeningAtasNama),
    kendala_ekonomi: fillIfMissing(prev.kendala_ekonomi, parsed.alasanLayakPip),
    tinggi_badan_cm: fillIfMissing(prev.tinggi_badan_cm, parsed.tinggiBadan),
    berat_badan_kg: fillIfMissing(prev.berat_badan_kg, parsed.beratBadan),
    lingkar_kepala_cm: fillIfMissing(prev.lingkar_kepala_cm, parsed.lingkarKepala),
    kebutuhan_alat_bantu:
      parsed.kebutuhanKhusus && parsed.kebutuhanKhusus.toLowerCase() !== 'tidak ada'
        ? fillIfMissing(prev.kebutuhan_alat_bantu, parsed.kebutuhanKhusus, base.kebutuhan_alat_bantu)
        : prev.kebutuhan_alat_bantu,
    asal_sekolah: fillIfMissing(prev.asal_sekolah, parsed.sekolahAsal),
  };
}

export function buildDapodikSyncPlan(
  parsedRows: ParsedDapodikStudent[],
  existingStudents: WcStudent[],
  existingUsers: WcUser[]
): DapodikSyncPlan {
  const now = new Date().toISOString();

  // Index existing students for deterministic matching
  const byNisn = new Map<string, WcStudent>();
  const byNis = new Map<string, WcStudent>();
  const byNameClass = new Map<string, WcStudent>();
  const byNameCount = new Map<string, number>();
  const byNameFirst = new Map<string, WcStudent>();

  for (const s of existingStudents) {
    const nisn = cleanNumericId(s.nisn);
    const nis = cleanNumericId(s.nis);
    const normName = normalizeNameCompare(s.nama_lengkap);
    const normClass = normalizeClassCompare(s.kelas);
    if (nisn && !byNisn.has(nisn)) byNisn.set(nisn, s);
    if (nis && !byNis.has(nis)) byNis.set(nis, s);
    if (normName && normClass) byNameClass.set(`${normName}__${normClass}`, s);
    if (normName) {
      byNameCount.set(normName, (byNameCount.get(normName) || 0) + 1);
      if (!byNameFirst.has(normName)) byNameFirst.set(normName, s);
    }
  }

  // Track occupied NIPs across non-Siswa / Siswa / Ortu users
  const occupiedNipToUserId = new Map<string, string>();
  for (const u of existingUsers) {
    const k = (u.nip || '').trim().toLowerCase();
    if (k && !occupiedNipToUserId.has(k)) {
      occupiedNipToUserId.set(k, u.id);
    }
  }

  const ortuByStudentId = new Map<string, WcUser>();
  for (const u of existingUsers) {
    if (u.role === 'Orang Tua' && u.linked_student_id && !ortuByStudentId.has(u.linked_student_id)) {
      ortuByStudentId.set(u.linked_student_id, u);
    }
  }

  const studentsToWrite: WcStudent[] = [];
  const usersToWrite: WcUser[] = [];
  let studentCreatedCount = 0;
  let studentUpdatedCount = 0;
  let studentUnchangedCount = 0;
  let siswaCreatedCount = 0;
  let siswaUpdatedCount = 0;
  let ortuCreatedCount = 0;
  let ortuUpdatedCount = 0;

  const workingUsers = [...existingUsers];

  for (const parsed of parsedRows) {
    const normName = normalizeNameCompare(parsed.nama);
    const normClass = normalizeClassCompare(parsed.rombel);
    const existing =
      (parsed.nisn ? byNisn.get(parsed.nisn) : undefined) ||
      (parsed.nipd ? byNis.get(parsed.nipd) : undefined) ||
      (normName && normClass ? byNameClass.get(`${normName}__${normClass}`) : undefined) ||
      (normName && byNameCount.get(normName) === 1 ? byNameFirst.get(normName) : undefined);

    const resolvedNis =
      parsed.nipd ||
      cleanNumericId(existing?.nis) ||
      parsed.nisn ||
      `PD-${parsed.rowNo}`;
    const resolvedNisn = parsed.nisn || cleanNumericId(existing?.nisn);
    const studentId = existing?.id || `std-sman1kudus-${resolvedNis.replace(/[^a-zA-Z0-9_-]/g, '-')}`;

    const baseStudent = existing ? { ...existing } : createEmptyStudent(studentId);
    const formattedAlamat = formatAlamat(parsed) || cleanCell(existing?.alamat);
    const tempatLahir = formatTempatLahirTitleCase(
      parsed.tempatLahir || cleanCell(existing?.tempat_lahir)
    );
    const tanggalLahir = parsed.tanggalLahirIndo || cleanCell(existing?.tanggal_lahir);
    const ttl =
      tempatLahir && tanggalLahir
        ? `${tempatLahir}, ${tanggalLahir}`
        : tempatLahir || tanggalLahir || cleanCell(existing?.ttl);
    const namaLengkap = parsed.nama;
    const namaPanggilan = cleanCell(existing?.nama_panggilan) || namaLengkap.split(' ')[0] || namaLengkap;
    const agama = parsed.agama || cleanCell(existing?.agama) || 'Islam';
    const kontakOrtu =
      parsed.telepon ||
      cleanCell(existing?.kontak_ortu) ||
      parsed.hp ||
      cleanCell(existing?.whatsapp);
    const whatsapp =
      cleanPhone(parsed.hp) ||
      cleanPhone(existing?.whatsapp) ||
      cleanCell(existing?.whatsapp) ||
      parsed.telepon;
    const email = cleanCell(existing?.email) || parsed.email;

    // Keep class absen (1..50) if already stored, otherwise use CSV No
    const existingAbsenNum = Number(existing?.no_absen);
    const resolvedAbsen =
      existing?.no_absen && Number.isFinite(existingAbsenNum) && existingAbsenNum >= 1 && existingAbsenNum <= 60
        ? cleanCell(existing.no_absen)
        : parsed.rowNo;

    const bkDetail = mergeBkDetailWithDapodik(
      parsed,
      {
        namaLengkap,
        namaPanggilan,
        ttl,
        agama,
        alamatOrtu: formattedAlamat,
        kontakOrtu,
      },
      existing
    );

    const perwalianInduk = mergePerwalianIndukWithDapodik(
      parsed,
      formattedAlamat,
      kontakOrtu,
      existing
    );

    const mergedStudent = sanitizeStudentForFirestore({
      ...baseStudent,
      id: studentId,
      nama_lengkap: namaLengkap,
      nama_panggilan: namaPanggilan,
      jenis_kelamin: parsed.jk,
      kelas: parsed.rombel || existing?.kelas || 'X E 01',
      no_absen: resolvedAbsen,
      nis: resolvedNis,
      nisn: resolvedNisn,
      tempat_lahir: tempatLahir,
      tanggal_lahir: tanggalLahir,
      ttl,
      whatsapp,
      email,
      alamat: formattedAlamat,
      agama,
      status_siswa: existing?.status_siswa || 'Aktif',
      guru_wali_id: existing?.guru_wali_id || '',
      guru_wali_nama: existing?.guru_wali_nama || '',
      wali_kelas: existing?.wali_kelas || '',
      guru_bk: existing?.guru_bk || '',
      nama_ayah: pickStudentValue(parsed.ayahNama, existing?.nama_ayah),
      pekerjaan_ayah: pickStudentValue(parsed.ayahPekerjaan, existing?.pekerjaan_ayah),
      nama_ibu: pickStudentValue(parsed.ibuNama, existing?.nama_ibu),
      pekerjaan_ibu: pickStudentValue(parsed.ibuPekerjaan, existing?.pekerjaan_ibu),
      alamat_ortu: formattedAlamat || cleanCell(existing?.alamat_ortu),
      kontak_ortu: kontakOrtu,
      rencana_lulus: existing?.rencana_lulus || 'Kuliah',
      bk_detail: bkDetail,
      perwalian_induk: perwalianInduk,
      updated_at: now,
    });

    if (!existing) {
      studentsToWrite.push(mergedStudent);
      studentCreatedCount += 1;
    } else if (!stableEqualStudent(existing, mergedStudent)) {
      studentsToWrite.push(mergedStudent);
      studentUpdatedCount += 1;
    } else {
      studentUnchangedCount += 1;
    }

    // 1. Synchronize Siswa account
    const existingSiswa = findStudentSiswaAccount(mergedStudent, workingUsers);
    const siswaId = existingSiswa?.id || `usr-siswa-${studentId}`;
    let siswaNip = resolvedNis;
    const siswaNipKey = siswaNip.toLowerCase();
    const siswaNipOwner = occupiedNipToUserId.get(siswaNipKey);
    if (siswaNipOwner && siswaNipOwner !== siswaId) {
      siswaNip = resolvedNisn || `siswa-${resolvedNis}`;
    }
    const siswaPassword =
      existingSiswa?.password &&
      existingSiswa.password !== '123' &&
      existingSiswa.password !== existing?.nisn &&
      existingSiswa.password.trim().length > 0
        ? existingSiswa.password
        : resolvedNisn || resolvedNis;

    const nextSiswa = sanitizeUserForFirestore({
      id: siswaId,
      nama: mergedStudent.nama_lengkap,
      nip: siswaNip,
      role: 'Siswa',
      password: siswaPassword,
      linked_student_id: studentId,
      jabatan: `Murid Kelas ${mergedStudent.kelas}`,
      ...(existingSiswa?.foto_url || mergedStudent.foto_url
        ? { foto_url: existingSiswa?.foto_url || mergedStudent.foto_url }
        : {}),
      created_at: existingSiswa?.created_at || now,
    });

    occupiedNipToUserId.set(nextSiswa.nip.toLowerCase(), nextSiswa.id);
    if (!existingSiswa) {
      usersToWrite.push(nextSiswa);
      workingUsers.push(nextSiswa);
      siswaCreatedCount += 1;
    } else if (!stableEqualUser(existingSiswa, nextSiswa)) {
      usersToWrite.push(nextSiswa);
      siswaUpdatedCount += 1;
    }

    // 2. Synchronize Orang Tua account
    const existingOrtu = ortuByStudentId.get(studentId);
    const ortuId = existingOrtu?.id || `usr-ortu-${studentId}`;
    const parentDisplayName =
      (isUsefulParentName(parsed.ayahNama) &&
      !parsed.ayahPekerjaan.toLowerCase().includes('meninggal')
        ? parsed.ayahNama
        : '') ||
      (isUsefulParentName(parsed.ibuNama) &&
      !parsed.ibuPekerjaan.toLowerCase().includes('meninggal')
        ? parsed.ibuNama
        : '') ||
      (isUsefulParentName(parsed.waliNama) ? parsed.waliNama : '') ||
      parsed.ayahNama ||
      parsed.ibuNama ||
      existingOrtu?.nama ||
      `Wali ${mergedStudent.nama_lengkap}`;

    let ortuNip = existingOrtu?.nip?.trim() || `ortu-${resolvedNis}`;
    const ortuNipOwner = occupiedNipToUserId.get(ortuNip.toLowerCase());
    if (ortuNipOwner && ortuNipOwner !== ortuId) {
      ortuNip = `ortu-${resolvedNis}-${studentId.slice(-4)}`;
    }

    const ortuPassword =
      existingOrtu?.password && existingOrtu.password.trim().length > 0
        ? existingOrtu.password
        : '123';

    const nextOrtu = sanitizeUserForFirestore({
      id: ortuId,
      nama: parentDisplayName,
      nip: ortuNip,
      role: 'Orang Tua',
      password: ortuPassword,
      linked_student_id: studentId,
      jabatan: `Wali Murid ${mergedStudent.nama_lengkap} (${mergedStudent.kelas})`,
      ...(existingOrtu?.foto_url ? { foto_url: existingOrtu.foto_url } : {}),
      created_at: existingOrtu?.created_at || now,
    });

    occupiedNipToUserId.set(nextOrtu.nip.toLowerCase(), nextOrtu.id);
    if (!existingOrtu) {
      usersToWrite.push(nextOrtu);
      ortuByStudentId.set(studentId, nextOrtu);
      ortuCreatedCount += 1;
    } else if (!stableEqualUser(existingOrtu, nextOrtu)) {
      usersToWrite.push(nextOrtu);
      ortuUpdatedCount += 1;
    }
  }

  return {
    parsedCount: parsedRows.length,
    studentsToWrite,
    usersToWrite,
    studentCreatedCount,
    studentUpdatedCount,
    studentUnchangedCount,
    siswaCreatedCount,
    siswaUpdatedCount,
    ortuCreatedCount,
    ortuUpdatedCount,
    totalWrites: studentsToWrite.length + usersToWrite.length,
  };
}

export async function fetchBundledDapodikStudents(): Promise<ParsedDapodikStudent[]> {
  const res = await fetch(BUNDLED_DAFTAP_PD_CSV_URL);
  if (!res.ok) {
    throw new Error(`Gagal memuat berkas CSV SMA Negeri 1 Kudus (HTTP ${res.status}).`);
  }
  const text = await res.text();
  return parseDapodikCsvText(text);
}

export async function executeDapodikSyncToFirestore(
  plan: DapodikSyncPlan,
  onProgress?: (progress: DapodikSyncProgress) => void
): Promise<void> {
  const CHUNK_SIZE = 300;
  const studentChunks: WcStudent[][] = [];
  for (let i = 0; i < plan.studentsToWrite.length; i += CHUNK_SIZE) {
    studentChunks.push(plan.studentsToWrite.slice(i, i + CHUNK_SIZE));
  }
  const userChunks: WcUser[][] = [];
  for (let i = 0; i < plan.usersToWrite.length; i += CHUNK_SIZE) {
    userChunks.push(plan.usersToWrite.slice(i, i + CHUNK_SIZE));
  }

  const totalBatches = studentChunks.length + userChunks.length;
  let completedBatches = 0;
  let completedWrites = 0;

  for (const chunk of studentChunks) {
    const batch = writeBatch(db);
    chunk.forEach((st) => {
      batch.set(doc(db, COLLECTIONS.students, st.id), sanitizeStudentForFirestore(st));
    });
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, COLLECTIONS.students);
    }
    completedBatches += 1;
    completedWrites += chunk.length;
    onProgress?.({
      phase: 'students',
      completedBatches,
      totalBatches,
      completedWrites,
      totalWrites: plan.totalWrites,
    });
  }

  for (const chunk of userChunks) {
    const batch = writeBatch(db);
    chunk.forEach((u) => {
      batch.set(doc(db, COLLECTIONS.users, u.id), sanitizeUserForFirestore(u));
    });
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, COLLECTIONS.users);
    }
    completedBatches += 1;
    completedWrites += chunk.length;
    onProgress?.({
      phase: 'users',
      completedBatches,
      totalBatches,
      completedWrites,
      totalWrites: plan.totalWrites,
    });
  }

  onProgress?.({
    phase: 'done',
    completedBatches: totalBatches,
    totalBatches,
    completedWrites: plan.totalWrites,
    totalWrites: plan.totalWrites,
  });
}
