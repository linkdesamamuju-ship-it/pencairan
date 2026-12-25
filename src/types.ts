export type UserRole = 'admin' | 'pmd' | 'kaban' | 'pptk';

export type JenisPencairan = 'ADD' | 'DD' | 'SILTAP' | 'BLT' | 'BHP';

export type TahapPencairan = 1 | 2 | 3 | 4;

export type StatusPengajuan =
  | 'MENUNGGU_KABAN'
  | 'MENUNGGU_PPTK'
  | 'DISETUJUI'
  | 'DITOLAK';

export interface AuthUser {
  id: string;
  username: string;
  displayName: string;
  email?: string;
  linked_google_email?: string;
  profile_completed?: boolean;
  must_change_password?: boolean;
  is_delegate?: boolean;
  delegated_by_name?: string;
  delegate_expires_at?: string;
  nip?: string;
  jabatan?: string;
  instansi?: string;
  no_hp?: string;
  role: UserRole;
  authProvider: 'google' | 'local';
}

export interface DesaPencairan {
  id: string;
  tahun: 2027;
  nama_desa: string;
  kecamatan: string;
  jenis_pencairan: JenisPencairan;
  tahap_pencairan: TahapPencairan;
  nilai_pencairan: number;
  catatan: string;
  dokumen_pdf: string;
  status: StatusPengajuan;
  kaban_note: string;
  kaban_approved_at: string;
  kaban_approved_by: string;
  pptk_note: string;
  pptk_verified_at: string;
  pptk_verified_by: string;
  created_by: string;
  created_by_name: string;
  created_at: string;
  updated_at: string;
}

export interface MasterDesa {
  id: string;
  nama_desa: string;
  kecamatan: string;
  created_at: string;
  updated_at: string;
}

export interface DesaSettings {
  id: 'default';
  drive_account_email: string;
  drive_folder_name: string;
  drive_folder_id: string;
  share_read_only_with_link: boolean;
  updated_by: string;
  updated_at: string;
}

export interface RiwayatAudit {
  id: string;
  aksi: string;
  entitas: string;
  entitas_id: string;
  deskripsi: string;
  pelaku: string;
  pelaku_id?: string;
  pelaku_username?: string;
  peran: UserRole;
  created_at: string;
}

export interface LocalAccountPublic {
  id: string;
  username: string;
  display_name: string;
  nip?: string;
  jabatan?: string;
  instansi?: string;
  no_hp?: string;
  linked_google_email?: string;
  profile_completed: boolean;
  must_change_password?: boolean;
  role: Exclude<UserRole, 'admin'>;
  created_at: string;
  updated_at: string;
}

export interface KabanDelegationPublic {
  id: string;
  username: string;
  display_name: string;
  nip?: string;
  jabatan?: string;
  instansi?: string;
  no_hp?: string;
  google_email?: string;
  profile_completed: boolean;
  note?: string;
  expires_at?: string;
  delegated_by_name: string;
  active: boolean;
  created_at: string;
  updated_at: string;
}

export interface StatistikSummary {
  tahun: 2027;
  total_pengajuan: number;
  total_nilai: number;
  total_desa_master: number;
  total_desa_mengajukan: number;
  per_status: Record<StatusPengajuan, { count: number; nilai: number }>;
  per_jenis: Record<JenisPencairan, { count: number; nilai: number }>;
  per_tahap: Record<'1' | '2' | '3' | '4', { count: number; nilai: number }>;
}

export interface RekapDesaItem {
  nama_desa: string;
  kecamatan: string;
  total_pengajuan: number;
  total_nilai: number;
  menunggu_kaban: number;
  menunggu_pptk: number;
  disetujui: number;
  disetujui_nilai: number;
  ditolak: number;
  per_jenis: Record<JenisPencairan, number>;
}

export interface EkinerjaActivityItem {
  id: string;
  created_at: string;
  kategori: 'PENGAJUAN' | 'PERSETUJUAN' | 'VERIFIKASI' | 'PENOLAKAN' | 'HAPUS' | 'LAINNYA';
  aksi: string;
  label_aksi: string;
  nama_desa: string;
  detail_singkat: string;
  deskripsi: string;
  nilai_pencairan: number;
}

export interface EkinerjaResponse {
  bulan: number; // 0 = semua bulan, 1..12 = Jan..Des
  tahun: number;
  available_years: number[];
  summary: {
    total_aktivitas: number;
    pengajuan_dibuat: number;
    disetujui_verifikasi: number;
    penolakan: number;
    penghapusan: number;
    total_nominal: number;
  };
  items: EkinerjaActivityItem[];
}

export interface MasterDesaMissingItem {
  nama_desa: string;
  kecamatan: string;
  pengajuan_count: number;
  latest_at: string;
}

export interface MasterDesaMismatchItem {
  master_id: string;
  nama_desa: string;
  master_kecamatan: string;
  pengajuan_kecamatan: string;
  pengajuan_count: number;
  latest_at: string;
}

export interface MasterDesaSyncPreview {
  missing_in_master: MasterDesaMissingItem[];
  mismatched: MasterDesaMismatchItem[];
}

export type NotificationCategory = 'pengajuan' | 'keputusan' | 'chat' | 'akun' | 'sistem';

export interface AppNotification {
  id: string;
  recipient_id?: string;
  recipient_role?: UserRole | 'all';
  exclude_user_id?: string;
  title: string;
  message: string;
  category: NotificationCategory;
  target_tab?: string;
  read_by: string[];
  created_at: string;
}

export interface AppNotificationPublic {
  id: string;
  title: string;
  message: string;
  category: NotificationCategory;
  target_tab?: string;
  read: boolean;
  created_at: string;
}

export type ChatVisibility = 'private' | 'public';

export type ChatChannel = 'public' | UserRole;

export interface ChatMessage {
  id: string;
  visibility: ChatVisibility;
  sender_id: string;
  sender_name: string;
  sender_role: UserRole;
  sender_is_delegate?: boolean;
  recipient_role: UserRole | 'all';
  text: string;
  read_by_roles: UserRole[];
  created_at: string;
}

export interface RolePresenceMap {
  admin: number;
  pmd: number;
  kaban: number;
  pptk: number;
}

