import { createEmptyBkDetail, createEmptyPerwalianInduk } from './firebase';
import type {
  BkDetail,
  EvaluasiPeriode,
  PerkembanganAspek,
  PerkembanganSnapshot,
  PerwalianIndukData,
  WcLog,
  WcPrintConfig,
  WcStudent,
  WcUser,
} from '../types/waliconnect';

export type DummySpanMode =
  | 'to_end_date'
  | '3_months'
  | '6_months'
  | '9_months'
  | '12_months'
  | 'full_12_months';

export type DummyDurationMonths = 3 | 6 | 9 | 12;

export interface DummyReportOptions {
  startDate: string; // YYYY-MM-DD, default early July
  endDate: string; // YYYY-MM-DD, default today
  spanMode: DummySpanMode;
  includeSampleClassmates?: boolean;
}

export interface DummyReportBundle {
  students: WcStudent[];
  logs: WcLog[];
  sessionDates: string[]; // Dynamic dates matching activeMonths (3, 6, 8, or 9 sessions)
  periodRanges: Record<EvaluasiPeriode, string>;
  activeMonths: DummyDurationMonths;
  includedPeriodes: EvaluasiPeriode[];
  effectiveEndDate: string;
}

const SHORT_MONTHS_ID = [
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

const FULL_MONTHS_ID = [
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

export function getDefaultJulyStartDate(refDate: Date = new Date()): string {
  const year = refDate.getMonth() >= 6 ? refDate.getFullYear() : refDate.getFullYear() - 1;
  return `${year}-07-01`;
}

export function getTodayIsoDate(refDate: Date = new Date()): string {
  const y = refDate.getFullYear();
  const m = String(refDate.getMonth() + 1).padStart(2, '0');
  const d = String(refDate.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseIsoDateSafe(iso: string, fallback: Date = new Date()): Date {
  if (!iso) return new Date(fallback);
  const parsed = new Date(`${iso}T09:00:00`);
  return Number.isNaN(parsed.getTime()) ? new Date(fallback) : parsed;
}

export function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function formatShortIdDate(iso: string): string {
  const d = parseIsoDateSafe(iso);
  return `${d.getDate()} ${SHORT_MONTHS_ID[d.getMonth()]} ${d.getFullYear()}`;
}

export function formatLongIdDate(iso: string): string {
  const d = parseIsoDateSafe(iso);
  return `${d.getDate()} ${FULL_MONTHS_ID[d.getMonth()]} ${d.getFullYear()}`;
}

function snapToSchoolDay(d: Date): Date {
  const copy = new Date(d);
  const day = copy.getDay();
  if (day === 0) {
    copy.setDate(copy.getDate() + 1);
  } else if (day === 6) {
    copy.setDate(copy.getDate() - 1);
  }
  return copy;
}

function addMonths(base: Date, months: number): Date {
  const copy = new Date(base);
  copy.setMonth(copy.getMonth() + months);
  return copy;
}

export function computeEndDateForMonths(startDate: string, months: DummyDurationMonths): string {
  const start = parseIsoDateSafe(startDate);
  const endRaw = new Date(addMonths(start, months).getTime() - 86400000);
  return toIsoDate(snapToSchoolDay(endRaw));
}

export function resolveDummyDurationMonths(
  startDate: string,
  endDate: string,
  spanMode: DummySpanMode
): DummyDurationMonths {
  if (spanMode === '3_months') return 3;
  if (spanMode === '6_months') return 6;
  if (spanMode === '9_months') return 9;
  if (spanMode === '12_months' || spanMode === 'full_12_months') return 12;

  const start = parseIsoDateSafe(startDate);
  const end = parseIsoDateSafe(endDate);
  const diffMonths =
    (end.getFullYear() - start.getFullYear()) * 12 +
    (end.getMonth() - start.getMonth()) +
    (end.getDate() >= start.getDate() ? 0.5 : 0);

  if (diffMonths <= 4) return 3;
  if (diffMonths <= 7) return 6;
  if (diffMonths <= 10) return 9;
  return 12;
}

export function getIncludedPeriodesForMonths(months: DummyDurationMonths): EvaluasiPeriode[] {
  if (months === 3) return ['3 Bulan'];
  if (months === 6) return ['3 Bulan', '6 Bulan'];
  if (months === 9) return ['3 Bulan', '6 Bulan', '9 Bulan'];
  return ['3 Bulan', '6 Bulan', '9 Bulan', '1 Tahun'];
}

export function getSessionCountForMonths(months: DummyDurationMonths): number {
  if (months === 3) return 3;
  if (months === 6) return 6;
  if (months === 9) return 8;
  return 9;
}

export function computeDummyPeriodRanges(startDate: string): Record<EvaluasiPeriode, string> {
  const start = parseIsoDateSafe(startDate);
  const fmtSpan = (from: Date, to: Date) => {
    const fLabel = `${SHORT_MONTHS_ID[from.getMonth()]} ${from.getFullYear()}`;
    const tLabel = `${SHORT_MONTHS_ID[to.getMonth()]} ${to.getFullYear()}`;
    return from.getFullYear() === to.getFullYear()
      ? `${SHORT_MONTHS_ID[from.getMonth()]}–${tLabel}`
      : `${fLabel}–${tLabel}`;
  };

  const m3Start = start;
  const m3End = new Date(addMonths(start, 3).getTime() - 86400000);
  const m6Start = addMonths(start, 3);
  const m6End = new Date(addMonths(start, 6).getTime() - 86400000);
  const m9Start = addMonths(start, 6);
  const m9End = new Date(addMonths(start, 9).getTime() - 86400000);
  const m12Start = addMonths(start, 9);
  const m12End = new Date(addMonths(start, 12).getTime() - 86400000);

  return {
    '3 Bulan': fmtSpan(m3Start, m3End),
    '6 Bulan': fmtSpan(m6Start, m6End),
    '9 Bulan': fmtSpan(m9Start, m9End),
    '1 Tahun': fmtSpan(m12Start, m12End),
  };
}

export function computeSessionDates(
  startDate: string,
  endDate: string,
  spanMode: DummySpanMode,
  activeMonths?: DummyDurationMonths
): string[] {
  const months = activeMonths ?? resolveDummyDurationMonths(startDate, endDate, spanMode);
  const sessionCount = getSessionCountForMonths(months);
  const start = parseIsoDateSafe(startDate);

  let end =
    spanMode === 'to_end_date'
      ? parseIsoDateSafe(endDate)
      : parseIsoDateSafe(computeEndDateForMonths(startDate, months));

  if (end.getTime() <= start.getTime() + 14 * 86400000) {
    end = new Date(addMonths(start, months).getTime() - 86400000);
  }

  const totalMs = Math.max(28 * 86400000, end.getTime() - start.getTime());
  const dates: string[] = [];
  let prevTime = 0;

  for (let i = 0; i < sessionCount; i++) {
    const ratio = sessionCount > 1 ? i / (sessionCount - 1) : 0;
    const raw = new Date(start.getTime() + totalMs * ratio);
    const schoolDay = snapToSchoolDay(raw);
    if (schoolDay.getTime() <= prevTime) {
      schoolDay.setTime(prevTime + 86400000 * 2);
      const adjusted = snapToSchoolDay(schoolDay);
      prevTime = adjusted.getTime();
      dates.push(toIsoDate(adjusted));
    } else {
      prevTime = schoolDay.getTime();
      dates.push(toIsoDate(schoolDay));
    }
  }

  return dates;
}

function isBlankOrStub(val?: string, minLen = 2): boolean {
  const s = (val || '').trim();
  return !s || s === '-' || s.length < minLen;
}

function splitTtlParts(ttl?: string, tempat?: string, tanggal?: string) {
  let tp = (tempat || '').trim();
  let tg = (tanggal || '').trim();
  if ((!tp || !tg) && ttl?.trim()) {
    const idx = ttl.indexOf(',');
    if (idx >= 0) {
      if (!tp) tp = ttl.slice(0, idx).trim();
      if (!tg) tg = ttl.slice(idx + 1).trim();
    } else if (!tp) {
      tp = ttl.trim();
    }
  }
  return {
    tempat: tp || 'Jakarta',
    tanggal: tg || '14 Mei 2008',
  };
}

const SAMPLE_BACKGROUNDS = [
  {
    kota: 'Kudus',
    tglLahir: '14 Mei 2008',
    alamat: 'Jl. Sunan Muria No. 42, Kel. Barongan, Kec. Kota, Kab. Kudus',
    hobi: 'Pemrograman Web, Robotika, dan Catur Strategi',
    ayahPekerjaan: 'Pegawai Negeri Sipil (PNS)',
    ibuPekerjaan: 'Wiraswasta / UMKM Kuliner',
    mapelSuka: 'Matematika, Informatika, dan Bahasa Inggris',
    mapelSulit: 'Penalaran Soal Analisis Kuantitatif & Penulisan Karya Ilmiah',
    prodi: 'Teknik Informatika / Ilmu Komputer',
    rencana: 'Kuliah' as const,
  },
  {
    kota: 'Semarang',
    tglLahir: '22 Agustus 2008',
    alamat: 'Jl. Diponegoro No. 18, Kel. Nganguk, Kec. Kota, Kab. Kudus',
    hobi: 'Desain Grafis, Jurnalistik Sekolah, dan Debat Bahasa Inggris',
    ayahPekerjaan: 'Karyawan Swasta Manufaktur',
    ibuPekerjaan: 'Guru Sekolah Dasar',
    mapelSuka: 'Bahasa Indonesia, Bahasa Inggris, dan Seni Budaya',
    mapelSulit: 'Statistika Lanjutan & Manajemen Waktu Proyek Kelompok',
    prodi: 'Desain Komunikasi Visual (DKV) / Ilmu Komunikasi',
    rencana: 'Kuliah' as const,
  },
  {
    kota: 'Pati',
    tglLahir: '03 Februari 2008',
    alamat: 'Jl. Jenderal Sudirman No. 105, Rendeng, Kec. Kota, Kab. Kudus',
    hobi: 'Elektronika Terapan, Bola Basket, dan Desain Produk 3D',
    ayahPekerjaan: 'Teknisi Otomotif & Bengkel Mandiri',
    ibuPekerjaan: 'Pengelola Usaha Dagang Rumah Tangga',
    mapelSuka: 'Fisika Terapan, Kimia Industri, dan Prakarya Rekayasa',
    mapelSulit: 'Pemahaman Konsep Teoretis Abstrak & Presentasi Lisan',
    prodi: 'Teknik Otomasi Industri / Vokasi Mekatronika',
    rencana: 'Bekerja' as const,
  },
];

function enrichBaseStudentProfile(st: WcStudent, idx: number): WcStudent {
  const preset = SAMPLE_BACKGROUNDS[idx % SAMPLE_BACKGROUNDS.length];
  const fullName = (st.nama_lengkap || '').trim() || `Murid Dampingan ${idx + 1}`;
  const firstWord = fullName.split(' ')[0] || 'Murid';
  const nick = !isBlankOrStub(st.nama_panggilan) ? st.nama_panggilan.trim() : firstWord;
  const jk: 'L' | 'P' = st.jenis_kelamin === 'P' ? 'P' : 'L';
  const { tempat, tanggal } = splitTtlParts(st.ttl, st.tempat_lahir, st.tanggal_lahir);
  const ttlCombined = `${tempat}, ${tanggal}`;
  const kelas = !isBlankOrStub(st.kelas) ? st.kelas.trim() : 'XI-A';
  const nis = !isBlankOrStub(st.nis) ? st.nis.trim() : `2025${String(1101 + idx)}`;
  const nisn = !isBlankOrStub(st.nisn) ? st.nisn.trim() : `008451230${idx + 1}`;
  const emailSlug = fullName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '.')
    .replace(/^\.+|\.+$/g, '');

  const prevInd = { ...createEmptyPerwalianInduk(), ...(st.perwalian_induk || {}) };
  const hobi = !isBlankOrStub(st.hobi, 4) ? st.hobi.trim() : prevInd.hobi_bakat?.trim() || preset.hobi;
  const alamat =
    !isBlankOrStub(st.alamat, 6)
      ? st.alamat.trim()
      : prevInd.alamat_domisili?.trim() || preset.alamat;
  const alamatOrtu =
    !isBlankOrStub(st.alamat_ortu, 6) ? st.alamat_ortu.trim() : alamat;
  const namaAyah =
    !isBlankOrStub(st.nama_ayah) ? st.nama_ayah.trim() : `Bapak Hendra ${firstWord}`;
  const pekerjaanAyah =
    !isBlankOrStub(st.pekerjaan_ayah) ? st.pekerjaan_ayah.trim() : preset.ayahPekerjaan;
  const namaIbu =
    !isBlankOrStub(st.nama_ibu) ? st.nama_ibu.trim() : `Ibu Siti Rahmawati`;
  const pekerjaanIbu =
    !isBlankOrStub(st.pekerjaan_ibu) ? st.pekerjaan_ibu.trim() : preset.ibuPekerjaan;
  const kontakOrtu =
    !isBlankOrStub(st.kontak_ortu, 6) ? st.kontak_ortu.trim() : `08128890110${idx}`;
  const rencanaLulus = st.rencana_lulus || preset.rencana;
  const prodiPilihan =
    !isBlankOrStub(st.prodi_pilihan, 4) ? st.prodi_pilihan.trim() : preset.prodi;

  const defaultDeskripsi = `Saya adalah siswa kelas ${kelas} yang memiliki ketertarikan kuat pada bidang ${hobi}. Di sekolah saya berusaha aktif mengikuti pembelajaran di kelas maupun kegiatan pengembangan diri untuk melatih tanggung jawab, kerja sama tim, dan kemampuan berpikir analitis. Setelah lulus nanti saya berencana memilih jalur ${rencanaLulus} di bidang ${prodiPilihan} agar dapat mengembangkan potensi diri secara maksimal serta membanggakan orang tua.`;

  const defaultLangkah =
    `1. Menjaga konsistensi nilai rapor pada seluruh mata pelajaran utama dengan target rata-rata di atas 88 setiap semester.\n` +
    `2. Menerapkan jadwal belajar mandiri terstruktur setiap malam pukul 19.30–21.00 WIB serta mengerjakan latihan soal penalaran tingkat lanjut.\n` +
    `3. Menghimpun portofolio prestasi, sertifikat kegiatan ${hobi}, dan proyek karya siswa sebagai bukti kompetensi jalur ${rencanaLulus} (${prodiPilihan}).\n` +
    `4. Melakukan konsultasi rutin bersama Guru Wali, Guru BK, dan orang tua setiap akhir bulan untuk mengevaluasi hambatan belajar maupun kesiapan target.`;

  const defaultCatatan = `${nick} menunjukkan motivasi belajar yang positif, sikap kooperatif dalam sesi bimbingan, serta responsif terhadap masukan guru. Pendampingan difokuskan pada manajemen waktu antara tugas akademik harian, pembiasaan literasi soal analisis, dan kestabilan ritme istirahat menjelang evaluasi berkala.`;

  const fotoUrl =
    !isBlankOrStub(st.foto_url, 6)
      ? st.foto_url
      : jk === 'P'
        ? '/src/assets/images/pas_foto_siswa_putri_1795497575673.jpg'
        : '/src/assets/images/pas_foto_siswa_putra_1795497576745.jpg';

  const enrichedInduk: PerwalianIndukData = {
    ...prevInd,
    nik: !isBlankOrStub(prevInd.nik, 6) ? prevInd.nik : `331902140508000${idx + 1}`,
    media_sosial: !isBlankOrStub(prevInd.media_sosial) ? prevInd.media_sosial : `@${emailSlug}`,
    alamat_kk: !isBlankOrStub(prevInd.alamat_kk, 6) ? prevInd.alamat_kk : alamatOrtu,
    rt_rw: !isBlankOrStub(prevInd.rt_rw) ? prevInd.rt_rw : `00${idx + 2}/004`,
    kelurahan: !isBlankOrStub(prevInd.kelurahan) ? prevInd.kelurahan : 'Barongan',
    kecamatan: !isBlankOrStub(prevInd.kecamatan) ? prevInd.kecamatan : 'Kota',
    kabupaten_kota: !isBlankOrStub(prevInd.kabupaten_kota) ? prevInd.kabupaten_kota : 'Kab. Kudus',
    kode_pos: !isBlankOrStub(prevInd.kode_pos) ? prevInd.kode_pos : '59312',
    alamat_domisili: !isBlankOrStub(prevInd.alamat_domisili, 6) ? prevInd.alamat_domisili : alamat,
    status_tempat_tinggal: !isBlankOrStub(prevInd.status_tempat_tinggal)
      ? prevInd.status_tempat_tinggal
      : 'Rumah Orang Tua Kandung',
    jarak_tempuh_km: !isBlankOrStub(prevInd.jarak_tempuh_km, 1) ? prevInd.jarak_tempuh_km : '3.5',
    waktu_tempuh_menit: !isBlankOrStub(prevInd.waktu_tempuh_menit, 1)
      ? prevInd.waktu_tempuh_menit
      : '15',
    moda_transportasi: !isBlankOrStub(prevInd.moda_transportasi)
      ? prevInd.moda_transportasi
      : 'Sepeda Motor / Diantar Orang Tua',
    status_ayah: !isBlankOrStub(prevInd.status_ayah) ? prevInd.status_ayah : 'Masih Hidup',
    hp_ayah: !isBlankOrStub(prevInd.hp_ayah, 6) ? prevInd.hp_ayah : kontakOrtu,
    pendidikan_ayah: !isBlankOrStub(prevInd.pendidikan_ayah) ? prevInd.pendidikan_ayah : 'S1 / Sarjana',
    penghasilan_ayah: !isBlankOrStub(prevInd.penghasilan_ayah)
      ? prevInd.penghasilan_ayah
      : 'Rp 5.000.000 - Rp 8.000.000 / bulan',
    status_ibu: !isBlankOrStub(prevInd.status_ibu) ? prevInd.status_ibu : 'Masih Hidup',
    hp_ibu: !isBlankOrStub(prevInd.hp_ibu, 6) ? prevInd.hp_ibu : `08137765430${idx}`,
    pendidikan_ibu: !isBlankOrStub(prevInd.pendidikan_ibu) ? prevInd.pendidikan_ibu : 'S1 / Sarjana',
    penghasilan_ibu: !isBlankOrStub(prevInd.penghasilan_ibu)
      ? prevInd.penghasilan_ibu
      : 'Rp 3.000.000 - Rp 5.000.000 / bulan',
    anak_ke: !isBlankOrStub(prevInd.anak_ke, 1) ? prevInd.anak_ke : String((idx % 2) + 1),
    jumlah_saudara: !isBlankOrStub(prevInd.jumlah_saudara, 1) ? prevInd.jumlah_saudara : '2',
    tinggi_badan_cm: !isBlankOrStub(prevInd.tinggi_badan_cm, 2)
      ? prevInd.tinggi_badan_cm
      : jk === 'P'
        ? '160'
        : '169',
    berat_badan_kg: !isBlankOrStub(prevInd.berat_badan_kg, 2)
      ? prevInd.berat_badan_kg
      : jk === 'P'
        ? '51'
        : '59',
    golongan_darah: !isBlankOrStub(prevInd.golongan_darah, 1) ? prevInd.golongan_darah : 'O',
    riwayat_penyakit: !isBlankOrStub(prevInd.riwayat_penyakit)
      ? prevInd.riwayat_penyakit
      : 'Tidak ada riwayat penyakit kronis maupun gangguan fisik berat',
    riwayat_alergi: !isBlankOrStub(prevInd.riwayat_alergi)
      ? prevInd.riwayat_alergi
      : 'Tidak memiliki alergi obat maupun makanan',
    kondisi_psikologis: !isBlankOrStub(prevInd.kondisi_psikologis)
      ? prevInd.kondisi_psikologis
      : 'Stabil, terbuka terhadap arahan guru, mampu mengelola tekanan akademik dengan baik',
    mapel_disukai: !isBlankOrStub(prevInd.mapel_disukai) ? prevInd.mapel_disukai : preset.mapelSuka,
    mapel_sulit: !isBlankOrStub(prevInd.mapel_sulit) ? prevInd.mapel_sulit : preset.mapelSulit,
    hobi_bakat: !isBlankOrStub(prevInd.hobi_bakat) ? prevInd.hobi_bakat : hobi,
    cita_cita: !isBlankOrStub(prevInd.cita_cita)
      ? prevInd.cita_cita
      : `Profesional & Akademisi di bidang ${prodiPilihan}`,
    ekskul_organisasi: !isBlankOrStub(prevInd.ekskul_organisasi)
      ? prevInd.ekskul_organisasi
      : `Ekstrakurikuler & Komunitas ${hobi}`,
    prestasi: !isBlankOrStub(prevInd.prestasi)
      ? prevInd.prestasi
      : 'Masuk 5 besar peringkat kelas serta aktif dalam kegiatan lomba akademik dan organisasi sekolah',
    kepemilikan_gawai_internet: !isBlankOrStub(prevInd.kepemilikan_gawai_internet)
      ? prevInd.kepemilikan_gawai_internet
      : 'Memiliki laptop, ponsel pintar, meja belajar mandiri, dan akses Wi-Fi stabil di rumah',
  };

  return {
    ...st,
    nama_lengkap: fullName,
    nama_panggilan: nick,
    jenis_kelamin: jk,
    kelas,
    no_absen: !isBlankOrStub(st.no_absen, 1) ? st.no_absen : String(idx * 4 + 7).padStart(2, '0'),
    nis,
    nisn,
    tempat_lahir: tempat,
    tanggal_lahir: tanggal,
    ttl: ttlCombined,
    whatsapp: !isBlankOrStub(st.whatsapp, 6) ? st.whatsapp : `08128890112${idx}`,
    email: !isBlankOrStub(st.email, 5) ? st.email : `${emailSlug}@student.sch.id`,
    alamat,
    agama: !isBlankOrStub(st.agama) ? st.agama : 'Islam',
    hobi,
    status_siswa: st.status_siswa || 'Aktif',
    nama_ayah: namaAyah,
    pekerjaan_ayah: pekerjaanAyah,
    nama_ibu: namaIbu,
    pekerjaan_ibu: pekerjaanIbu,
    alamat_ortu: alamatOrtu,
    kontak_ortu: kontakOrtu,
    rencana_lulus: rencanaLulus,
    prodi_pilihan: prodiPilihan,
    deskripsi_diri:
      (st.deskripsi_diri || '').trim().length >= 45 ? st.deskripsi_diri : defaultDeskripsi,
    langkah_pencapaian:
      (st.langkah_pencapaian || '').trim().length >= 45
        ? st.langkah_pencapaian
        : defaultLangkah,
    catatan_khusus:
      (st.catatan_khusus || '').trim().length >= 30 ? st.catatan_khusus : defaultCatatan,
    foto_url: fotoUrl,
    perwalian_induk: enrichedInduk,
  };
}

function buildStudentPerkembangan(
  student: WcStudent,
  startDate: string,
  activeMonths: DummyDurationMonths
): PerkembanganAspek {
  const ranges = computeDummyPeriodRanges(startDate);
  const nama = student.nama_panggilan?.trim() || student.nama_lengkap.split(' ')[0] || 'Murid';
  const kelas = student.kelas || 'XI';
  const hobi =
    student.hobi?.trim() ||
    student.perwalian_induk?.hobi_bakat?.trim() ||
    'kegiatan akademik dan organisasi sekolah';
  const mapelSuka =
    student.bk_detail?.c_mapel_disukai?.trim() ||
    student.perwalian_induk?.mapel_disukai?.trim() ||
    'mata pelajaran peminatan utama';
  const mapelSulit =
    student.bk_detail?.c_mapel_sulit?.trim() ||
    student.perwalian_induk?.mapel_sulit?.trim() ||
    'pemecahan soal penalaran tingkat lanjut';
  const prodi = student.prodi_pilihan?.trim() || 'bidang studi/karir pilihan';
  const rencana = student.rencana_lulus || 'Kuliah';

  const snap3: PerkembanganSnapshot = {
    akademik: `[${ranges['3 Bulan']}] Pada fase awal Triwulan I di kelas ${kelas}, ${nama} beradaptasi dengan baik terhadap ritme pembelajaran dan target kompetensi kurikulum. Pemahaman konsep pada ${mapelSuka} terlihat menonjol dengan rerata tugas dan kuis awal di atas KKM. Guru Wali bersama guru mata pelajaran memfokuskan penguatan strategi belajar pada ${mapelSulit} melalui latihan soal bertahap dan catatan ringkas mingguan.`,
    karakter: `Sejak awal pendampingan, ${nama} menunjukkan sikap santun, jujur dalam mengerjakan evaluasi individu, serta responsif terhadap arahan Guru Wali. Kesadaran menjaga etika berdiskusi di kelas dan tanggung jawab piket kebersihan mulai terbentuk konsisten. Sikap saling menghargai antar teman sekelas berjalan sangat kondusif.`,
    sosial_emosional: `${nama} menjalin komunikasi yang sehat dengan teman sebaya dan mulai terbuka menyampaikan hambatan belajar pada sesi tatap muka perwalian. Saat menghadapi penumpukan tugas awal semester, ${nama} bersedia mendiskusikan prioritas aktivitas harian bersama Guru Wali sehingga ketenangan emosi tetap terjaga.`,
    kedisiplinan: `Kehadiran pagi ke sekolah, kelengkapan atribut seragam, dan ketepatan mengikuti jadwal bimbingan tercatat sangat baik pada 3 bulan pertama. ${nama} mulai membiasakan penggunaan buku agenda belajar untuk mencatat tenggat tugas sehingga keterlambatan pengumpulan tugas berkurang drastis.`,
    potensi_minat: `Ketertarikan dan bakat ${nama} di bidang ${hobi} tampak menonjol sejak awal triwulan dan menjadi modal positif bagi kesiapan rencana ${rencana} (${prodi}). Guru Wali merekomendasikan keterlibatan aktif pada kegiatan ekstrakurikuler relevan serta mulai mendokumentasikan hasil karya awal.`,
    scores: {
      akademik: 80,
      karakter: 84,
      sosial_emosional: 81,
      kedisiplinan: 83,
      potensi_minat: 82,
    },
    updated_at: startDate,
  };

  const snap6: PerkembanganSnapshot = {
    akademik: `[${ranges['6 Bulan']}] Memasuki evaluasi Semester I (6 bulan), grafik capaian ulangan harian, praktik, dan asesmen sumatif tengah hingga akhir semester menunjukkan kenaikan stabil. ${nama} mampu mempraktikkan metode belajar mandiri secara konsisten dan aktif berdiskusi kelompok untuk menuntaskan materi ${mapelSulit}. Seluruh tugas mata pelajaran ${mapelSuka} tuntas dengan capaian nilai sangat memuaskan.`,
    karakter: `Tanggung jawab pribadi dalam menyelesaikan proyek kelompok, ketulusan membantu teman yang tertinggal materi, dan kejujuran akademik semakin menguat. ${nama} mulai berani mengambil peran koordinator kelompok kecil dengan sikap rendah hati dan terbuka terhadap kritik membangun dari guru maupun teman.`,
    sosial_emosional: `Kestabilan emosi menghadapi jadwal ujian akhir semester ganjil mengalami kemajuan berarti dibandingkan triwulan awal. Komunikasi dua arah antara ${nama}, orang tua di rumah, dan Guru Wali berjalan lancar sehingga dukungan psikologis keluarga terasa optimal.`,
    kedisiplinan: `Tingkat ketepatan pengumpulan tugas terstruktur mencapai lebih dari 92%, disertai kehadiran perwalian yang tertib tanpa pelanggaran tata tertib sekolah. Kebiasaan mengatur jam istirahat malam dan pembatasan gawai pada waktu belajar efektif mulai berjalan disiplin.`,
    potensi_minat: `${nama} mulai mengkurasi portofolio kegiatan, sertifikat partisipasi, dan produk karya unggulan di bidang ${hobi}. Konsultasi bersama Guru Wali dan orang tua menegaskan keselarasan minat tersebut dengan target jalur ${rencana} (${prodi}) untuk semester berikutnya.`,
    scores: {
      akademik: 85,
      karakter: 88,
      sosial_emosional: 86,
      kedisiplinan: 87,
      potensi_minat: 87,
    },
    updated_at: startDate,
  };

  const snap9: PerkembanganSnapshot = {
    akademik: `[${ranges['9 Bulan']}] Pada evaluasi 9 bulan (Triwulan III), capaian akademik ${nama} konsisten melampaui kriteria ketuntasan pada mayoritas mata pelajaran wajib maupun peminatan. ${nama} terampil melakukan refleksi mandiri atas kekeliruan latihan soal ${mapelSulit} dan mampu menyusun rangkuman materi secara sistematis. Kualitas argumentasi saat presentasi di kelas meningkat tajam.`,
    karakter: `Kematangan sikap, konsistensi integritas, dan keteladanan kedisiplinan di lingkungan kelas menjadikan ${nama} sebagai figur positif bagi teman sebayanya. Inisiatif menjaga ketertiban kelas dan kepedulian sosial dalam kegiatan sekolah terus bertumbuh tanpa perlu banyak diingatkan.`,
    sosial_emosional: `Kemandirian dalam mengelola tekanan target nilai dan keorganisasian sudah sangat matang. ${nama} bersikap asertif serta bijaksana ketika menyelesaikan perbedaan pendapat dalam kerja tim, sekaligus proaktif berkonsultasi dengan Guru Wali dan Tim BK mengenai kesiapan rencana studi/karir.`,
    kedisiplinan: `Ritme belajar harian di sekolah dan di rumah terjaga sangat konsisten dengan pemantauan berkala dari orang tua. Presensi kehadiran sekolah serta kehadiran pada sesi pendampingan perwalian tercatat tertib dan penuh komitmen.`,
    potensi_minat: `${nama} aktif mengikuti pembinaan prestasi, proyek terapan, atau kepanitiaan organisasi sekolah yang memperkuat portofolio di bidang ${hobi}. Kesiapan kompetensi teknis maupun non-teknis menuju bidang ${prodi} berkembang sangat terarah.`,
    scores: {
      akademik: 89,
      karakter: 91,
      sosial_emosional: 89,
      kedisiplinan: 90,
      potensi_minat: 91,
    },
    updated_at: startDate,
  };

  const snap12: PerkembanganSnapshot = {
    akademik: `[${ranges['1 Tahun']}] Pada evaluasi akhir 1 tahun ajaran (12 bulan), ${nama} menuntaskan seluruh target pembelajaran tahunan dengan peningkatan rata-rata nilai rapor yang sangat membanggakan. Penguasaan konsep pada ${mapelSuka} maupun kemampuan pemecahan masalah pada ${mapelSulit} telah mencapai standar kesiapan penuh untuk jenjang atau fase berikutnya.`,
    karakter: `Selama 1 tahun pendampingan intensif, ${nama} tumbuh menjadi pribadi yang berintegritas, tekun, santun dalam bertutur kata, dan mampu mempertanggungjawabkan setiap komitmen yang disepakati bersama Guru Wali dan orang tua.`,
    sosial_emosional: `Kemandirian emosional, empati sosial, dan ketahanan diri menghadapi tantangan akademik maupun lingkungan sosial telah terbentuk secara seimbang. ${nama} mampu mengevaluasi kekuatan serta kebutuhan pengembangannya secara objektif dan dewasa.`,
    kedisiplinan: `Menjadi salah satu murid teladan dalam aspek kedisiplinan kehadiran, kerapian, ketepatan waktu penyelesaian tugas, dan ketaatan terhadap kontrak belajar perwalian sepanjang satu tahun penuh.`,
    potensi_minat: `Portofolio prestasi di bidang ${hobi} serta peta jalan konkret pasca-lulus (${rencana} — ${prodi}) telah tersusun matang, terverifikasi bersama orang tua dan Tim BK, dan siap ditindaklanjuti pada tahun ajaran berikutnya.`,
    scores: {
      akademik: 92,
      karakter: 94,
      sosial_emosional: 92,
      kedisiplinan: 93,
      potensi_minat: 94,
    },
    updated_at: startDate,
  };

  const byPeriode: Partial<Record<EvaluasiPeriode, PerkembanganSnapshot>> = {
    '3 Bulan': snap3,
  };
  let latestPeriode: EvaluasiPeriode = '3 Bulan';
  let latestSnap = snap3;

  if (activeMonths >= 6) {
    byPeriode['6 Bulan'] = snap6;
    latestPeriode = '6 Bulan';
    latestSnap = snap6;
  }
  if (activeMonths >= 9) {
    byPeriode['9 Bulan'] = snap9;
    latestPeriode = '9 Bulan';
    latestSnap = snap9;
  }
  if (activeMonths >= 12) {
    byPeriode['1 Tahun'] = snap12;
    latestPeriode = '1 Tahun';
    latestSnap = snap12;
  }

  return {
    ...latestSnap,
    periode: latestPeriode,
    by_periode: byPeriode,
    updated_at: new Date().toISOString(),
  };
}

function buildCompleteBkDetail(student: WcStudent): BkDetail {
  const empty = createEmptyBkDetail();
  const prev = student.bk_detail || empty;
  const ind = student.perwalian_induk || createEmptyPerwalianInduk();
  const hobi = student.hobi || ind.hobi_bakat || 'Literasi Digital, Olahraga, & Organisasi';
  const prodi = student.prodi_pilihan || 'Perguruan Tinggi Negeri / Bidang Vokasi Unggulan';
  const ayahWork = student.pekerjaan_ayah || 'Karyawan Swasta';
  const ibuWork = student.pekerjaan_ibu || 'Ibu Rumah Tangga / Wiraswasta';

  const pick = (v: string | undefined, fallback: string) => (!isBlankOrStub(v, 3) ? v!.trim() : fallback);

  return {
    a1_nama_lengkap: pick(prev.a1_nama_lengkap, student.nama_lengkap),
    a2_nama_panggilan: pick(
      prev.a2_nama_panggilan,
      student.nama_panggilan || student.nama_lengkap.split(' ')[0]
    ),
    a3_ttl: pick(prev.a3_ttl, student.ttl || 'Kudus, 14 Mei 2008'),
    a4_agama: pick(prev.a4_agama, student.agama || 'Islam'),
    a5_suku_bangsa: pick(prev.a5_suku_bangsa, 'Jawa / Indonesia'),
    a6_bahasa_rumah: pick(prev.a6_bahasa_rumah, 'Bahasa Indonesia & Bahasa Jawa'),
    a7_anak_ke: !isBlankOrStub(prev.a7_anak_ke, 1) ? prev.a7_anak_ke : ind.anak_ke || '1',
    a8_jumlah_saudara: !isBlankOrStub(prev.a8_jumlah_saudara, 1)
      ? prev.a8_jumlah_saudara
      : ind.jumlah_saudara || '2',
    a9_status_keluarga: pick(prev.a9_status_keluarga, 'Anak Kandung'),
    a10_tinggal_bersama: pick(
      prev.a10_tinggal_bersama,
      ind.status_tempat_tinggal || 'Orang Tua Kandung'
    ),
    a11_jarak_rumah: pick(
      prev.a11_jarak_rumah,
      ind.jarak_tempuh_km ? `${ind.jarak_tempuh_km} km (±${ind.waktu_tempuh_menit || '15'} menit)` : '3,5 km (±15 menit)'
    ),
    a12_transportasi: pick(
      prev.a12_transportasi,
      ind.moda_transportasi || 'Sepeda motor / Diantar orang tua'
    ),
    a13_nama_ayah: pick(prev.a13_nama_ayah, student.nama_ayah || 'Bapak Hendra Wijaya'),
    a14_pendidikan_pekerjaan_ayah: pick(
      prev.a14_pendidikan_pekerjaan_ayah,
      `${ind.pendidikan_ayah || 'S1 / Sarjana'} — ${ayahWork}`
    ),
    a15_nama_ibu: pick(prev.a15_nama_ibu, student.nama_ibu || 'Ibu Siti Rahmawati'),
    a16_pendidikan_pekerjaan_ibu: pick(
      prev.a16_pendidikan_pekerjaan_ibu,
      `${ind.pendidikan_ibu || 'S1 / Sarjana'} — ${ibuWork}`
    ),
    a17_penghasilan_keluarga: pick(
      prev.a17_penghasilan_keluarga,
      ind.penghasilan_ayah || 'Rp 6.000.000 - Rp 10.000.000 / bulan (cukup mendukung kebutuhan pendidikan)'
    ),
    a18_wali_kontak_darurat: pick(
      prev.a18_wali_kontak_darurat,
      student.kontak_ortu
        ? `${student.nama_ayah || 'Orang Tua'} (${student.kontak_ortu})`
        : 'Orang Tua / Wali (081288901100)'
    ),
    b_tinggi_berat: pick(
      prev.b_tinggi_berat,
      ind.tinggi_badan_cm && ind.berat_badan_kg
        ? `${ind.tinggi_badan_cm} cm / ${ind.berat_badan_kg} kg (proporsional)`
        : '166 cm / 56 kg (proporsional)'
    ),
    b_golongan_darah: !isBlankOrStub(prev.b_golongan_darah, 1)
      ? prev.b_golongan_darah
      : ind.golongan_darah || 'O',
    b_riwayat_penyakit: pick(
      prev.b_riwayat_penyakit,
      ind.riwayat_penyakit || 'Tidak memiliki riwayat penyakit kronis maupun gangguan fisik yang menghambat belajar'
    ),
    b_alergi_pantangan: pick(
      prev.b_alergi_pantangan,
      ind.riwayat_alergi || 'Tidak terdapat alergi obat atau pantangan makanan khusus'
    ),
    b_kondisi_penglihatan_pendengaran: pick(
      prev.b_kondisi_penglihatan_pendengaran,
      ind.kebutuhan_alat_bantu || 'Fungsi penglihatan dan pendengaran normal, siap mengikuti pembelajaran di kelas'
    ),
    b_kondisi_psikis: pick(
      prev.b_kondisi_psikis,
      ind.kondisi_psikologis ||
        'Emosi stabil, kooperatif, percaya diri dalam diskusi, dan memiliki motivasi berprestasi tinggi'
    ),
    c_mapel_disukai: pick(
      prev.c_mapel_disukai,
      ind.mapel_disukai || 'Matematika, Bahasa Inggris, Informatika'
    ),
    c_mapel_sulit: pick(
      prev.c_mapel_sulit,
      ind.mapel_sulit || 'Penalaran soal analisis bertingkat dan penulisan karya tulis ilmiah'
    ),
    c_waktu_belajar: pick(
      prev.c_waktu_belajar,
      'Terjadwal mandiri pukul 19.30–21.00 WIB setiap Senin–Jumat dan pengulangan materi akhir pekan'
    ),
    c_fasilitas_belajar: pick(
      prev.c_fasilitas_belajar,
      ind.kepemilikan_gawai_internet ||
        'Meja belajar khusus di kamar, laptop/ponsel pintar untuk tugas daring, serta koneksi Wi-Fi keluarga'
    ),
    c_hambatan_akademik: pick(
      prev.c_hambatan_akademik,
      'Sesekali mengalami kepadatan jadwal antara persiapan ulangan harian dan aktivitas ekstrakurikuler'
    ),
    c_prestasi_akademik: pick(
      prev.c_prestasi_akademik,
      ind.prestasi || 'Masuk jajaran 5 besar nilai rapor kelas dan peserta aktif kompetisi akademik sekolah'
    ),
    d_sifat_kelebihan: pick(
      prev.d_sifat_kelebihan,
      'Disiplin, komunikatif, teliti dalam menyusun catatan, bertanggung jawab, dan mudah bekerja sama dalam tim'
    ),
    d_aspek_perlu_dikembangkan: pick(
      prev.d_aspek_perlu_dikembangkan,
      'Keberanian berbicara di depan forum besar serta konsistensi menjaga jam istirahat malam sebelum ujian'
    ),
    d_hubungan_keluarga: pick(
      prev.d_hubungan_keluarga,
      'Sangat harmonis; orang tua terbuka berdialog mengenai pilihan studi dan rutin memantau belajar di rumah'
    ),
    d_hubungan_teman_sebaya: pick(
      prev.d_hubungan_teman_sebaya,
      'Akrab dengan teman sekelas, suka berdiskusi belajar bersama, dan tidak terlibat konflik pergaulan'
    ),
    d_organisasi_ekskul: pick(
      prev.d_organisasi_ekskul,
      ind.ekskul_organisasi || `Aktif mengikuti ekstrakurikuler & komunitas ${hobi}`
    ),
    d_masalah_pribadi_sosial: pick(
      prev.d_masalah_pribadi_sosial,
      'Tidak ditemukan permasalahan relasi sosial; hanya membutuhkan penguatan manajemen stres menjelang ujian'
    ),
    e_cita_cita: pick(
      prev.e_cita_cita,
      ind.cita_cita || `Menjadi praktisi profesional dan akademisi unggul di bidang ${prodi}`
    ),
    e_rencana_setelah_lulus: pick(
      prev.e_rencana_setelah_lulus,
      `${student.rencana_lulus || 'Kuliah'} — melanjutkan penguatan kompetensi serta portofolio di ${prodi}`
    ),
    e_pilihan_studi_kerja: pick(prev.e_pilihan_studi_kerja, prodi),
    e_dukungan_orang_tua: pick(
      prev.e_dukungan_orang_tua,
      'Orang tua mendukung penuh pilihan rencana pasca-lulus dan bersedia memfasilitasi pembinaan belajar'
    ),
    f_harapan_layanan_bk: pick(
      prev.f_harapan_layanan_bk,
      'Pendampingan pemetaan bakat-minat karir, strategi seleksi perguruan tinggi/vokasi, dan konseling rutin'
    ),
    f_topik_konseling_diinginkan: pick(
      prev.f_topik_konseling_diinginkan,
      'Teknik belajar efektif, pengelolaan waktu kegiatan organisasi vs akademik, dan kesiapan mental evaluasi'
    ),
    f_kesediaan_orang_tua: pick(
      prev.f_kesediaan_orang_tua,
      'Bersedia penuh hadir dalam panggilan konsultasi serta berkoordinasi aktif dengan Guru Wali dan Tim BK'
    ),
  };
}

const FALLBACK_DUMMY_STUDENTS: WcStudent[] = [
  {
    id: 'dummy-std-01',
    nama_lengkap: 'Bimo Setiawan',
    nama_panggilan: 'Bimo',
    jenis_kelamin: 'L',
    kelas: 'XI MIPA 1',
    no_absen: '07',
    nis: '20241101',
    nisn: '0084512301',
    tempat_lahir: 'Kudus',
    tanggal_lahir: '14 Mei 2008',
    ttl: 'Kudus, 14 Mei 2008',
    whatsapp: '081288901122',
    email: 'bimo.setiawan@student.sch.id',
    alamat: 'Jl. Sunan Muria No. 42, Kel. Barongan, Kec. Kota, Kab. Kudus',
    agama: 'Islam',
    hobi: 'Robotika, Pemrograman Python, Catur Strategi',
    status_siswa: 'Aktif',
    nama_ayah: 'Hendra Setiawan, S.T.',
    pekerjaan_ayah: 'Insinyur Sipil',
    nama_ibu: 'Rina Kusuma, S.E.',
    pekerjaan_ibu: 'Akuntan Publik',
    alamat_ortu: 'Jl. Sunan Muria No. 42, Kel. Barongan, Kec. Kota, Kab. Kudus',
    kontak_ortu: '081288901100',
    deskripsi_diri: '',
    rencana_lulus: 'Kuliah',
    prodi_pilihan: 'Teknik Informatika / Ilmu Komputer',
    langkah_pencapaian: '',
    catatan_khusus: '',
    foto_url: '/src/assets/images/pas_foto_siswa_putra_1795497576745.jpg',
    kehadiran: [true, true, true, true, true, true, true, true, true],
    perkembangan: {
      akademik: '',
      karakter: '',
      sosial_emosional: '',
      kedisiplinan: '',
      potensi_minat: '',
      periode: '6 Bulan',
    },
    bk_detail: createEmptyBkDetail(),
  },
  {
    id: 'dummy-std-02',
    nama_lengkap: 'Nadira Putri Maharani',
    nama_panggilan: 'Nadira',
    jenis_kelamin: 'P',
    kelas: 'XI IPS 2',
    no_absen: '18',
    nis: '20241102',
    nisn: '0089123402',
    tempat_lahir: 'Semarang',
    tanggal_lahir: '22 Agustus 2008',
    ttl: 'Semarang, 22 Agustus 2008',
    whatsapp: '081377654321',
    email: 'nadira.putri@student.sch.id',
    alamat: 'Jl. Diponegoro No. 18, Kel. Nganguk, Kec. Kota, Kab. Kudus',
    agama: 'Islam',
    hobi: 'Desain Grafis, Debat Bahasa Inggris, Fotografi Dokumenter',
    status_siswa: 'Aktif',
    nama_ayah: 'Budi Santoso',
    pekerjaan_ayah: 'Wiraswasta Kuliner',
    nama_ibu: 'Dewi Lestari, S.Pd.',
    pekerjaan_ibu: 'Guru Sekolah Dasar',
    alamat_ortu: 'Jl. Diponegoro No. 18, Kel. Nganguk, Kec. Kota, Kab. Kudus',
    kontak_ortu: '081377654300',
    deskripsi_diri: '',
    rencana_lulus: 'Kuliah',
    prodi_pilihan: 'Desain Komunikasi Visual (DKV)',
    langkah_pencapaian: '',
    catatan_khusus: '',
    foto_url: '/src/assets/images/pas_foto_siswa_putri_1795497575673.jpg',
    kehadiran: [true, true, true, true, true, true, true, false, true],
    perkembangan: {
      akademik: '',
      karakter: '',
      sosial_emosional: '',
      kedisiplinan: '',
      potensi_minat: '',
      periode: '6 Bulan',
    },
    bk_detail: createEmptyBkDetail(),
  },
  {
    id: 'dummy-std-03',
    nama_lengkap: 'Rafka Pratama Wijaya',
    nama_panggilan: 'Rafka',
    jenis_kelamin: 'L',
    kelas: 'XI MIPA 1',
    no_absen: '24',
    nis: '20241103',
    nisn: '0086678903',
    tempat_lahir: 'Pati',
    tanggal_lahir: '03 Februari 2008',
    ttl: 'Pati, 03 Februari 2008',
    whatsapp: '081599887766',
    email: 'rafka.pratama@student.sch.id',
    alamat: 'Jl. Jenderal Sudirman No. 105, Rendeng, Kec. Kota, Kab. Kudus',
    agama: 'Islam',
    hobi: 'Elektronika Terapan, Basket, dan Desain Produk 3D',
    status_siswa: 'Aktif',
    nama_ayah: 'Agus Wijaya',
    pekerjaan_ayah: 'Teknisi Otomotif',
    nama_ibu: 'Lestari Handayani',
    pekerjaan_ibu: 'Wirausaha Mandiri',
    alamat_ortu: 'Jl. Jenderal Sudirman No. 105, Rendeng, Kec. Kota, Kab. Kudus',
    kontak_ortu: '081599887700',
    deskripsi_diri: '',
    rencana_lulus: 'Bekerja',
    prodi_pilihan: 'Teknik Otomasi Industri / Vokasi Mekatronika',
    langkah_pencapaian: '',
    catatan_khusus: '',
    foto_url: '/src/assets/images/pas_foto_siswa_putra_1795497576745.jpg',
    kehadiran: [true, true, false, true, true, true, true, true, true],
    perkembangan: {
      akademik: '',
      karakter: '',
      sosial_emosional: '',
      kedisiplinan: '',
      potensi_minat: '',
      periode: '6 Bulan',
    },
    bk_detail: createEmptyBkDetail(),
  },
];

const ATTENDANCE_PATTERNS: boolean[][] = [
  [true, true, true, true, true, true, true, true, true],
  [true, true, true, true, true, true, true, true, false],
  [true, true, true, false, true, true, true, true, true],
  [true, true, true, true, true, true, false, true, true],
  [true, true, true, true, true, true, true, false, true],
];

function buildLogsForStudent(
  st: WcStudent,
  sessionDates: string[],
  activeMonths: DummyDurationMonths,
  startDate: string,
  authorName: string,
  authorRole: WcUser['role']
): WcLog[] {
  const nama = st.nama_panggilan || st.nama_lengkap.split(' ')[0];
  const prodi = st.prodi_pilihan || 'program studi tujuan';
  const mapelSuka = st.bk_detail?.c_mapel_disukai || 'mata pelajaran peminatan';
  const mapelSulit = st.bk_detail?.c_mapel_sulit || 'materi penalaran tingkat lanjut';
  const hobi = st.hobi || 'kegiatan ekstrakurikuler sekolah';
  const photoSesi = '/src/assets/images/dokumentasi_perwalian_sesi_1795497577158.jpg';
  const photoAgenda = '/src/assets/images/poster_agenda_sekolah_1795497576721.jpg';

  const allSessionTemplates: Omit<
    WcLog,
    'id' | 'student_id' | 'student_name' | 'created_at' | 'author_name' | 'author_role' | 'tanggal' | 'sesi_ke'
  >[] = [
    {
      kategori: 'Akademik',
      topik: 'Pemetaan Profil Awal, Gaya Belajar & Kontrak Perwalian Semester Ganjil',
      uraian: `Pertemuan perdana bersama ${st.nama_lengkap} untuk memetakan gaya belajar dominan (visual-analitis), riwayat capaian rapor sebelumnya, serta menyusun kontrak kesepakatan kehadiran bimbingan perwalian. Murid menyampaikan antusiasme tinggi pada ${mapelSuka} sekaligus mengidentifikasi perlunya penguatan khusus pada ${mapelSulit}. Orang tua telah dihubungi melalui pesan wali guna menyinkronkan pemantauan jam belajar mandiri di rumah.`,
      tindak_lanjut:
        '1. Melengkapi seluruh bagian Formulir Identitas Murid (Lampiran A) dan Data Detail BK Bagian A–F.\n2. Menyusun jadwal belajar mandiri malam hari pukul 19.30–21.00 WIB dengan target evaluasi mingguan.\n3. Mengarsipkan hasil asesmen diagnostik awal sebagai dasar pendampingan.',
      status_kanban: 'Selesai Tertangani',
      foto_url: photoSesi,
    },
    {
      kategori: 'Karakter',
      topik: 'Adaptasi Lingkungan Kelas, Etika Komunikasi & Pembiasaan Tanggung Jawab Harian',
      uraian: `${nama} merefleksikan proses adaptasi sosial dan akademik selama bulan kedua di kelas ${st.kelas}. Berdasarkan observasi guru mata pelajaran serta wali kelas, ${nama} menunjukkan sikap santun, jujur saat evaluasi, serta aktif berkontribusi dalam kerja kelompok. Sesi ini membahas strategi menjaga konsistensi integritas dan manajemen waktu agar kegiatan ${hobi} tidak berbenturan dengan jadwal tugas utama.`,
      tindak_lanjut:
        '1. Menerapkan daftar periksa (checklist) tanggung jawab tugas harian di buku agenda siswa.\n2. Membiasakan komunikasi sopan kepada guru mapel bila menemui kendala teknis atau materi.\n3. Melaporkan perkembangan keaktifan kelas pada pertemuan perwalian berikutnya.',
      status_kanban: 'Selesai Tertangani',
      foto_url: photoAgenda,
    },
    {
      kategori: 'Akademik',
      topik: `Evaluasi Triwulan I (3 Bulan): Strategi Penguatan ${mapelSulit}`,
      uraian: `Peninjauan hasil ulangan harian dan tugas proyek selama 3 bulan pertama sejak ${formatLongIdDate(startDate)}. Capaian nilai pada ${mapelSuka} konsisten berada di atas kriteria ketuntasan, sedangkan pada ${mapelSulit} masih ditemukan kekeliruan pemahaman soal analisis berjenjang. Guru Wali bersama ${nama} menyusun rencana latihan soal terarah dan mencocokkan metode belajar berpasangan bersama teman sebaya.`,
      tindak_lanjut:
        '1. Mengikuti kelompok belajar sebaya setiap hari Kamis sepulang sekolah selama 45 menit.\n2. Menyelesaikan minimal 5 soal analisis bertahap per pekan untuk dikonsultasikan ke guru mapel.\n3. Mengesahkan catatan Evaluasi 3 Bulan (5 Aspek) dan menyampaikannya ke orang tua.',
      status_kanban: 'Selesai Tertangani',
      foto_url: photoSesi,
    },
    {
      kategori: 'Sosial-Emosional',
      topik: 'Pengelolaan Stres Tugas, Relasi Teman Sebaya & Sinkronisasi Dukungan Keluarga',
      uraian: `Sesi konseling individual membahas dinamika beban tugas tengah semester dan cara mengelola kecemasan akademik menjelang asesmen. ${nama} menceritakan pola tidur yang sempat bergeser karena persiapan proyek kelas, lalu bersama Guru Wali merancang ulang pembagian prioritas harian. Komunikasi terbuka bersama orang tua di rumah dinilai sangat membantu kestabilan emosi dan rasa percaya diri ${nama}.`,
      tindak_lanjut:
        '1. Membatasi penggunaan gawai non-belajar setelah pukul 21.15 WIB untuk menjaga waktu istirahat.\n2. Mempraktikkan teknik relaksasi pernapasan dan pembagian tugas bertahap sebelum tenggat.\n3. Mengirimkan ringkasan perkembangan emosi dan motivasi belajar kepada orang tua.',
      status_kanban: 'Selesai Tertangani',
    },
    {
      kategori: 'Kedisiplinan',
      topik: 'Monitoring Kedisiplinan Kehadiran, Ketepatan Tugas & Penggunaan Gawai Produktif',
      uraian: `Evaluasi kepatuhan terhadap jadwal belajar mandiri, ketepatan kehadiran pagi, serta ketuntasan pengumpulan tugas mata pelajaran menjelang akhir semester ganjil. Data pemantauan menunjukkan penurunan signifikan pada keterlambatan tugas dan peningkatan ketertiban catatan belajar. Guru Wali memberikan apresiasi atas komitmen ${nama} serta mengingatkan pentingnya menjaga konsistensi hingga evaluasi semester.`,
      tindak_lanjut:
        '1. Mempertahankan tingkat kehadiran kelas di atas 95% hingga akhir semester ganjil.\n2. Mengarsipkan seluruh lembar tugas dan umpan balik guru ke dalam map portofolio pribadi.\n3. Memastikan tidak ada tanggungan tugas sebelum pekan asesmen akhir semester dimulai.',
      status_kanban: 'Selesai Tertangani',
    },
    {
      kategori: 'Karir',
      topik: `Evaluasi Semester I (6 Bulan): Pemetaan Bakat ${hobi} & Rencana ${prodi}`,
      uraian: `Evaluasi menyeluruh capaian 6 bulan (5 Aspek Perkembangan) sekaligus konsultasi lanjutan mengenai kesiapan target pasca-lulus (${st.rencana_lulus || 'Kuliah'} — ${prodi}). Hasil refleksi bersama menunjukkan kemajuan berarti pada aspek akademik, kedisiplinan, dan pengumpulan portofolio karya di bidang ${hobi}. Guru Wali dan orang tua menyepakati langkah penguatan kompetensi agar performa tetap terjaga konsisten.`,
      tindak_lanjut:
        '1. Menghimpun seluruh bukti karya, sertifikat keaktifan, dan capaian nilai semester I ke folder portofolio.\n2. Menyelaraskan target peningkatan nilai rapor pada mata pelajaran pendukung bidang tujuan.\n3. Mengesahkan laporan evaluasi periode 6 bulan (Triwulan I & Semester I) bersama orang tua.',
      status_kanban: activeMonths === 6 ? 'Selesai Tertangani' : 'Selesai Tertangani',
      foto_url: photoAgenda,
    },
    {
      kategori: 'Akademik',
      topik: 'Pendampingan Proyek Kompetensi Genap, Ekstrakurikuler & Peningkatan Rapor',
      uraian: `Pertemuan awal semester genap untuk meninjau hasil rapor semester ganjil dan menetapkan target peningkatan skor akademik pada periode 9 bulan. ${nama} telah menuntaskan mayoritas indikator kesulitan belajar di ${mapelSulit} dan siap memperdalam proyek kompetisi di bidang ${hobi}. Pembagian waktu antara organisasi sekolah dan pendalaman materi disusun lebih rinci.`,
      tindak_lanjut:
        '1. Menetapkan target kenaikan rerata nilai rapor minimal 2–3 poin pada mata pelajaran utama.\n2. Menyelesaikan rancangan proyek karya atau persiapan lomba terapan tepat waktu.\n3. Menjalani evaluasi latihan soal berkala setiap dua minggu bersama guru pembina.',
      status_kanban: 'Dalam Proses',
    },
    {
      kategori: 'Sosial-Emosional',
      topik: 'Evaluasi 9 Bulan: Kemandirian Emosi, Kepemimpinan Kelas & Ketahanan Diri',
      uraian: `Evaluasi capaian 9 bulan (Triwulan III) memperlihatkan kematangan sosial-emosional ${nama} yang semakin baik saat memimpin diskusi kelompok maupun membantu teman sebaya. Dalam menghadapi jadwal padat kompetisi dan evaluasi semester genap, ${nama} tetap mampu bersikap tenang, asertif, dan proaktif berkonsultasi dengan Guru Wali serta Guru BK.`,
      tindak_lanjut:
        '1. Menguatkan peran positif sebagai penggerak kelompok belajar sebaya di kelas.\n2. Melakukan pengecekan berkala terhadap kelengkapan portofolio akademik dan non-akademik.\n3. Menyusun refleksi kemajuan pribadi sebagai bahan evaluasi tahap akhir.',
      status_kanban: activeMonths === 9 ? 'Selesai Tertangani' : 'Dalam Proses',
    },
    {
      kategori: 'Karir',
      topik: `Evaluasi Akhir Tahun (12 Bulan) & Finalisasi Peta Jalan ${prodi}`,
      uraian: `Evaluasi komprehensif 5 Aspek perkembangan selama satu tahun penuh pendampingan perwalian sejak ${formatLongIdDate(startDate)}. Seluruh target peningkatan rapor, pembentukan karakter, stabilitas sosial-emosional, kedisiplinan harian, dan kesiapan portofolio menuju ${st.rencana_lulus || 'Kuliah'} (${prodi}) telah terpenuhi dengan sangat baik. Laporan lengkap siap disampaikan kepada Kepala Sekolah dan Orang Tua/Wali Murid.`,
      tindak_lanjut:
        '1. Finalisasi seluruh dokumen Lampiran A–E Buku Jurnal Guru Wali tanpa ada kolom kosong.\n2. Penyerahan laporan evaluasi tahunan kepada Kepala Sekolah dan orang tua untuk pengesahan.\n3. Penetapan rencana tindak lanjut pembinaan lanjutan pada tingkat kelas berikutnya.',
      status_kanban: 'Selesai Tertangani',
      foto_url: photoSesi,
    },
  ];

  return sessionDates.map((tgl, idx) => {
    const tpl = allSessionTemplates[idx] ?? allSessionTemplates[allSessionTemplates.length - 1];
    return {
      ...tpl,
      id: `dummy-log-${st.id}-${idx + 1}`,
      tanggal: tgl,
      sesi_ke: idx + 1,
      student_id: st.id,
      student_name: st.nama_lengkap,
      author_name: authorName,
      author_role: authorRole,
      created_at: `${tgl}T09:00:00.000Z`,
    };
  });
}

export function generateDummyReportBundle(
  realStudents: WcStudent[],
  activeStudentIds: string | string[],
  config: WcPrintConfig,
  options: DummyReportOptions,
  currentUser?: WcUser | null
): DummyReportBundle {
  const activeMonths = resolveDummyDurationMonths(
    options.startDate,
    options.endDate,
    options.spanMode
  );
  const includedPeriodes = getIncludedPeriodesForMonths(activeMonths);
  const periodRanges = computeDummyPeriodRanges(options.startDate);
  const effectiveEndDate =
    options.spanMode === 'to_end_date'
      ? options.endDate
      : computeEndDateForMonths(options.startDate, activeMonths);
  const sessionDates = computeSessionDates(
    options.startDate,
    effectiveEndDate,
    options.spanMode,
    activeMonths
  );
  const sessionCount = sessionDates.length;

  const baseList: WcStudent[] =
    realStudents.length > 0 ? [...realStudents] : [...FALLBACK_DUMMY_STUDENTS];

  if (options.includeSampleClassmates !== false && baseList.length < 3) {
    const existingIds = new Set(baseList.map((s) => s.id));
    for (const sample of FALLBACK_DUMMY_STUDENTS) {
      if (!existingIds.has(sample.id) && baseList.length < 4) {
        baseList.push(sample);
      }
    }
  }

  const enrichedStudents: WcStudent[] = baseList.map((rawSt, idx) => {
    const st = enrichBaseStudentProfile(rawSt, idx);
    const pattern = ATTENDANCE_PATTERNS[idx % ATTENDANCE_PATTERNS.length];
    const hasCustomAttendance =
      Array.isArray(rawSt.kehadiran) && rawSt.kehadiran.filter(Boolean).length >= Math.min(3, sessionCount);

    const kehadiran: boolean[] = Array.from({ length: sessionCount }, (_, sIdx) =>
      hasCustomAttendance
        ? rawSt.kehadiran?.[sIdx] ?? pattern[sIdx % pattern.length]
        : pattern[sIdx % pattern.length]
    );

    const withBk: WcStudent = {
      ...st,
      bk_detail: buildCompleteBkDetail(st),
    };

    return {
      ...withBk,
      kehadiran,
      perkembangan: buildStudentPerkembangan(withBk, options.startDate, activeMonths),
    };
  });

  const targetIdList = Array.isArray(activeStudentIds)
    ? activeStudentIds
    : activeStudentIds
      ? [activeStudentIds]
      : [];
  const selectedPool = enrichedStudents.filter((s) => targetIdList.includes(s.id));
  const focusList = selectedPool.length > 0 ? selectedPool : [enrichedStudents[0]];

  const authorName = currentUser?.nama || config.nama_guru_wali || 'Dra. Ratna Sari Dewi, M.Pd.';
  const authorRole = currentUser?.role || 'Guru Wali';

  const logTargetStudents = focusList.slice(0, 4);
  const dummyLogs: WcLog[] = logTargetStudents
    .flatMap((st) =>
      buildLogsForStudent(st, sessionDates, activeMonths, options.startDate, authorName, authorRole)
    )
    .sort((a, b) => a.sesi_ke - b.sesi_ke || a.tanggal.localeCompare(b.tanggal));

  return {
    students: enrichedStudents,
    logs: dummyLogs,
    sessionDates,
    periodRanges,
    activeMonths,
    includedPeriodes,
    effectiveEndDate,
  };
}
