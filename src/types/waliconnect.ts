export type UserRole = 'Guru Wali' | 'Orang Tua' | 'Siswa' | 'Admin';

export interface WcUser {
  id: string;
  nama: string;
  nip: string;
  role: UserRole;
  password: string;
  linked_student_id?: string;
  jabatan?: string;
  foto_url?: string;
  ttd_url?: string;
  created_at?: string;
}

export type EvaluasiPeriode = '3 Bulan' | '6 Bulan' | '9 Bulan' | '1 Tahun';

export type AspectFieldKey =
  | 'akademik'
  | 'karakter'
  | 'sosial_emosional'
  | 'kedisiplinan'
  | 'potensi_minat';

export type AspectScoreMap = Partial<Record<AspectFieldKey, number>>;

export interface PerkembanganSnapshot {
  akademik: string;
  karakter: string;
  sosial_emosional: string;
  kedisiplinan: string;
  potensi_minat: string;
  scores?: AspectScoreMap;
  updated_at?: string;
}

export interface PerkembanganAspek extends PerkembanganSnapshot {
  periode: EvaluasiPeriode | 'Semester' | 'Tahun';
  by_periode?: Partial<Record<EvaluasiPeriode, PerkembanganSnapshot>>;
}

export interface BkDetail {
  // Bagian A (18 Poin Identitas & Latar Belakang Keluarga)
  a1_nama_lengkap: string;
  a2_nama_panggilan: string;
  a3_ttl: string;
  a4_agama: string;
  a5_suku_bangsa: string;
  a6_bahasa_rumah: string;
  a7_anak_ke: string;
  a8_jumlah_saudara: string;
  a9_status_keluarga: string;
  a10_tinggal_bersama: string;
  a11_jarak_rumah: string;
  a12_transportasi: string;
  a13_nama_ayah: string;
  a14_pendidikan_pekerjaan_ayah: string;
  a15_nama_ibu: string;
  a16_pendidikan_pekerjaan_ibu: string;
  a17_penghasilan_keluarga: string;
  a18_wali_kontak_darurat: string;
  // Bagian B (Riwayat Kesehatan Fisik & Psikis)
  b_tinggi_berat: string;
  b_golongan_darah: string;
  b_riwayat_penyakit: string;
  b_alergi_pantangan: string;
  b_kondisi_penglihatan_pendengaran: string;
  b_kondisi_psikis: string;
  // Bagian C (Bidang Akademik & Kebiasaan Belajar)
  c_mapel_disukai: string;
  c_mapel_sulit: string;
  c_waktu_belajar: string;
  c_fasilitas_belajar: string;
  c_hambatan_akademik: string;
  c_prestasi_akademik: string;
  // Bagian D (Bidang Pribadi & Sosial)
  d_sifat_kelebihan: string;
  d_aspek_perlu_dikembangkan: string;
  d_hubungan_keluarga: string;
  d_hubungan_teman_sebaya: string;
  d_organisasi_ekskul: string;
  d_masalah_pribadi_sosial: string;
  // Bagian E (Bidang Karir & Perencanaan Masa Depan)
  e_cita_cita: string;
  e_rencana_setelah_lulus: string;
  e_pilihan_studi_kerja: string;
  e_dukungan_orang_tua: string;
  // Bagian F (Harapan Terhadap Layanan BK)
  f_harapan_layanan_bk: string;
  f_topik_konseling_diinginkan: string;
  f_kesediaan_orang_tua: string;
}

export interface PerwalianIndukData {
  // A. Data Identitas, Dokumen & Kontak Siswa
  nik: string;
  no_kk: string;
  no_reg_akta: string;
  skhun: string;
  no_peserta_un: string;
  no_seri_ijazah: string;
  email_pribadi: string;
  telepon_rumah: string;
  media_sosial: string;
  // B. Data Alamat, Domisili & Geografis
  alamat_kk: string;
  rt_rw: string;
  dusun: string;
  kelurahan: string;
  kecamatan: string;
  kabupaten_kota: string;
  kode_pos: string;
  alamat_domisili: string;
  status_tempat_tinggal: string;
  koordinat_rumah: string;
  link_google_maps: string;
  jarak_tempuh_km: string;
  waktu_tempuh_menit: string;
  moda_transportasi: string;
  // C. Data Orang Tua / Wali & Kontak Darurat
  status_ayah: string;
  tahun_lahir_ayah: string;
  nik_ayah: string;
  hp_ayah: string;
  pendidikan_ayah: string;
  penghasilan_ayah: string;
  status_ibu: string;
  tahun_lahir_ibu: string;
  nik_ibu: string;
  hp_ibu: string;
  pendidikan_ibu: string;
  penghasilan_ibu: string;
  nama_wali: string;
  tahun_lahir_wali: string;
  nik_wali: string;
  pendidikan_wali: string;
  pekerjaan_wali: string;
  penghasilan_wali: string;
  hubungan_wali: string;
  hp_wali: string;
  alamat_wali: string;
  kontak_darurat_nama: string;
  kontak_darurat_hp: string;
  // D. Data Sosial-Ekonomi, Bantuan & Rekening Bank
  anak_ke: string;
  jumlah_saudara: string;
  status_kepemilikan_rumah: string;
  penerima_bantuan: string;
  jenis_bantuan: string;
  no_kartu_bantuan: string;
  no_kps: string;
  no_kip: string;
  nama_di_kip: string;
  no_kks: string;
  layak_pip: string;
  bank: string;
  no_rekening: string;
  rekening_atas_nama: string;
  kendala_ekonomi: string;
  // E. Data Kesehatan Fisik & Psikologis
  golongan_darah: string;
  tinggi_badan_cm: string;
  berat_badan_kg: string;
  lingkar_kepala_cm: string;
  riwayat_penyakit: string;
  riwayat_alergi: string;
  kebutuhan_alat_bantu: string;
  kondisi_psikologis: string;
  kerentanan_sosial: string;
  // F. Data Akademik, Minat & Kebiasaan
  asal_sekolah: string;
  mapel_disukai: string;
  mapel_sulit: string;
  gaya_belajar: string;
  hobi_bakat: string;
  prestasi: string;
  ekskul_organisasi: string;
  cita_cita: string;
  aktivitas_luar_sekolah: string;
  kepemilikan_gawai_internet: string;
}

export interface WcStudent {
  id: string;
  nama_lengkap: string;
  nama_panggilan: string;
  jenis_kelamin: 'L' | 'P';
  kelas: string;
  no_absen?: string;
  nis: string;
  nisn: string;
  tempat_lahir?: string;
  tanggal_lahir?: string;
  ttl: string;
  whatsapp: string;
  email: string;
  alamat: string;
  agama: string;
  hobi: string;
  status_siswa?: string;
  guru_wali_id?: string;
  guru_wali_nama?: string;
  wali_kelas?: string;
  guru_bk?: string;
  nama_ayah: string;
  pekerjaan_ayah: string;
  nama_ibu: string;
  pekerjaan_ibu: string;
  alamat_ortu: string;
  kontak_ortu: string;
  deskripsi_diri: string;
  rencana_lulus: 'Kuliah' | 'Bekerja' | 'Gap-year' | '';
  prodi_pilihan: string;
  langkah_pencapaian: string;
  catatan_khusus: string;
  foto_url: string;
  kehadiran: boolean[]; // 9 sessions
  perkembangan: PerkembanganAspek;
  bk_detail: BkDetail;
  perwalian_induk?: PerwalianIndukData;
  data_locked?: boolean;
  data_locked_at?: string;
  data_locked_by?: string;
  updated_at?: string;
}

export type LogKategori = 'Akademik' | 'Karakter' | 'Sosial-Emosional' | 'Kedisiplinan' | 'Karir';
export type KanbanStatus = 'Dalam Proses' | 'Perlu Tindak Lanjut' | 'Selesai Tertangani';

export interface WcLog {
  id: string;
  student_id: string;
  student_name: string;
  tanggal: string;
  sesi_ke: number;
  kategori: LogKategori;
  topik: string;
  uraian: string;
  tindak_lanjut: string;
  status_kanban: KanbanStatus;
  author_name: string;
  author_role: string;
  foto_url?: string;
  created_at: string;
}

export interface WcMessage {
  id: string;
  channel_type: 'account' | 'student';
  target_id: string;
  sender_id: string;
  sender_name: string;
  sender_role: string;
  text: string;
  foto_url?: string;
  created_at: string;
}

export interface WcAnnouncement {
  id: string;
  judul: string;
  isi: string;
  tanggal: string;
  waktu?: string;
  lokasi?: string;
  kategori?: string;
  author_name?: string;
  foto_url?: string;
  created_at?: string;
}

export type FontFamilyChoice =
  | 'serif'
  | 'sans'
  | 'times'
  | 'tahoma'
  | 'verdana'
  | 'arial'
  | 'calibri'
  | 'georgia'
  | 'trebuchet';

export interface KopLine {
  id: string;
  text: string;
  fontFamily: FontFamilyChoice;
  fontSize: number;
  bold: boolean;
  italic: boolean;
  underline: boolean;
}

export interface SignatureRow {
  id: string;
  text: string;
  bold: boolean;
  underline: boolean;
  spacerBefore?: boolean;
}

export type SheetKey =
  | 'sampul'
  | 'sop'
  | 'lampiran_a'
  | 'lampiran_b'
  | 'lampiran_c'
  | 'lampiran_d'
  | 'lampiran_e';

export type PaperOrientation = 'portrait' | 'landscape';

export interface SignatureImageTransform {
  x: number;
  y: number;
  scale: number;
}

export interface SignatureSettings {
  ttd_layout: 'kepsek_guru' | 'guru_kepsek' | 'stacked';
  ttd_offset_x: number;
  ttd_left_offset_x?: number;
  ttd_right_offset_x?: number;
  ttd_spacer: number;
  ttd_align: 'left' | 'center' | 'right' | 'justify';
  ttd_left_rows: SignatureRow[];
  ttd_right_rows: SignatureRow[];
  ttd_kepsek_transform?: SignatureImageTransform;
  ttd_guru_transform?: SignatureImageTransform;
  stempel_kepsek_transform?: SignatureImageTransform;
}

export type CoverTemplateStyle = 'modern_ornament' | 'classic_formal';

export type CoverFontChoice =
  | 'rounded'
  | 'nunito'
  | 'jakarta'
  | 'times'
  | 'arial'
  | 'georgia'
  | 'calibri';

export type CoverElementKey =
  | 'logos'
  | 'title'
  | 'divider'
  | 'subtitle'
  | 'badge'
  | 'student_meta'
  | 'footer'
  | 'ornament_left'
  | 'ornament_right';

export interface CoverElementTransform {
  x: number;
  y: number;
  scale?: number;
  rotate?: number;
}

export interface CoverConfig {
  style: CoverTemplateStyle;
  font_family: CoverFontChoice;
  show_logos: boolean;
  logo_layout: 'dual_center' | 'left_only' | 'right_only';
  logo_size: number;
  logo_gap: number;
  title_top: string;
  title_top_size: number;
  title_main: string;
  title_main_size: number;
  title_color: string;
  show_divider: boolean;
  divider_width: number;
  divider_height?: number;
  accent_color: string;
  secondary_color: string;
  subtitle_line1: string;
  subtitle_size: number;
  year_mode: 'auto' | 'manual';
  year_text: string;
  year_size: number;
  badge_mode: 'auto_user' | 'manual' | 'hidden';
  badge_text: string;
  badge_subtext: string;
  badge_bg_color: string;
  badge_text_color: string;
  badge_size: number;
  badge_width?: number;
  show_student_meta: boolean;
  show_decorations: boolean;
  footer_mode: 'manual' | 'from_kop';
  footer_lines: string[];
  footer_size: number;
  footer_width?: number;
  top_padding_mm: number;
  elements?: Partial<Record<CoverElementKey, CoverElementTransform>>;
}

export type PrintTableId =
  | 'sop_ruang_lingkup'
  | 'sop_prosedur'
  | 'lampiran_a_identitas'
  | 'lampiran_a_langkah'
  | 'lampiran_b_rekap'
  | 'lampiran_b_single'
  | 'lampiran_c_rekap'
  | 'lampiran_d_hadir'
  | 'lampiran_e_bk';

export interface TableStyleConfig {
  widthPct?: number;
  fontSizePt?: number;
  cellPadPx?: number;
  minRowHeightPx?: number;
  colWidths?: number[];
}

export interface WcPrintConfig extends SignatureSettings {
  tahun_ajaran: string;
  tempat_tanggal: string;
  kota_cetak?: string;
  tanggal_cetak_mode?: 'auto' | 'manual';
  ttd_kanan_mode?: 'auto_user' | 'manual';
  ttd_kepsek_url?: string;
  ttd_guru_url?: string;
  stempel_kepsek_url?: string;
  ttd_show_images?: boolean;
  ttd_show_kepsek?: boolean;
  ttd_show_guru?: boolean;
  ttd_show_stempel?: boolean;
  logo_kiri: string;
  logo_kanan: string;
  logo_kiri_size?: number;
  logo_kanan_size?: number;
  kop_lines: KopLine[];
  nama_sekolah: string;
  nama_guru_wali: string;
  nip_guru_wali: string;
  nama_kepsek: string;
  nip_kepsek: string;
  orientations?: Partial<Record<SheetKey, PaperOrientation>>;
  doc_font?: FontFamilyChoice;
  ttd_landscape?: SignatureSettings;
  cover_config?: CoverConfig;
  table_styles?: Partial<Record<PrintTableId, TableStyleConfig>>;
}

export type ThemeAccentId =
  | 'blue'
  | 'indigo'
  | 'emerald'
  | 'teal'
  | 'violet'
  | 'rose'
  | 'amber'
  | 'slate';

export type LoginBgPreset = 'ice_blue' | 'emerald_mint' | 'indigo_dusk' | 'warm_slate';

export type UiDensity = 'comfortable' | 'compact';

export interface WcAppConfig {
  app_name: string;
  app_subtitle: string;
  app_logo: string;
  school_name: string;
  school_place_name?: string;
  school_address?: string;
  school_lat?: number;
  school_lng?: number;
  sidebar_sop_title: string;
  sidebar_sop_desc: string;
  allow_registration: boolean;
  allowed_register_roles: UserRole[];
  show_quick_login: boolean;
  show_demo_seed: boolean;
  default_theme_mode: 'light' | 'dark';
  theme_accent: ThemeAccentId;
  login_bg_preset: LoginBgPreset;
  ui_density: UiDensity;
  updated_at?: string;
}

export type PrintDocumentType = 'paket_lengkap' | SheetKey;

export type NavTabId =
  | 'home'
  | 'students'
  | 'attendance_aspects'
  | 'journal'
  | 'communication'
  | 'announcements'
  | 'add_account'
  | 'accounts'
  | 'print_f4'
  | 'admin_settings';

