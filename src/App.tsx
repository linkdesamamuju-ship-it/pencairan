import React, { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  ClipboardList,
  FileSpreadsheet,
  History,
  Home,
  Link2,
  Loader2,
  LogOut,
  MapPin,
  Menu,
  MessageSquare,
  Settings,
  UserCircle2,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import type {
  AppNotificationPublic,
  AuthUser,
  ChatChannel,
  ChatMessage,
  DesaPencairan,
  DesaSettings,
  JenisPencairan,
  LocalAccountPublic,
  MasterDesa,
  RekapDesaItem,
  RiwayatAudit,
  RolePresenceMap,
  StatistikSummary,
  StatusPengajuan,
  TahapPencairan,
  UserRole,
} from './types.ts';
import {
  apiFetch,
  clearApiSession,
  setApiGoogleSession,
  setApiLocalSession,
} from './lib/api.ts';
import {
  fetchCloudBackupSnapshot,
  getGoogleIdTokenForLinking,
  signInWithGoogleAdmin,
  signOutFirebase,
  signOutFirebaseQuietly,
  subscribeAuthState,
  syncDeleteMasterDesa,
  syncDeletePengajuan,
  syncPushMasterDesa,
  syncPushPengajuan,
  syncPushRiwayat,
  syncPushSettings,
} from './lib/firebase.ts';
import { ROLE_LABELS } from './lib/formatters.ts';
import { LoginPage } from './components/LoginPage.tsx';
import { BerandaView } from './components/BerandaView.tsx';
import { PengajuanView } from './components/PengajuanView.tsx';
import { PengajuanFormModal } from './components/PengajuanFormModal.tsx';
import { RekapitulasiView } from './components/RekapitulasiView.tsx';
import { MasterDesaView } from './components/MasterDesaView.tsx';
import { RiwayatView } from './components/RiwayatView.tsx';
import { AkunDesaView } from './components/AkunDesaView.tsx';
import { PengaturanAdminView } from './components/PengaturanAdminView.tsx';
import { EkinerjaView } from './components/EkinerjaView.tsx';
import { ProfilModal } from './components/ProfilModal.tsx';
import { DelegasiKabanModal } from './components/DelegasiKabanModal.tsx';
import { ForcePasswordModal } from './components/ForcePasswordModal.tsx';
import { NotificationBell } from './components/NotificationBell.tsx';
import { ChatView } from './components/ChatView.tsx';
import { useRealtime } from './lib/useRealtime.ts';
import { ConfirmModal, NoticeBanner } from './components/UiPrimitives.tsx';
import { BrandLogoLockup, BrandLogoMark } from './components/BrandLogo.tsx';

type NavTab =
  | 'beranda'
  | 'pengajuan'
  | 'rekapitulasi'
  | 'ekinerja'
  | 'chat'
  | 'master-desa'
  | 'riwayat'
  | 'akun-desa'
  | 'pengaturan';

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error.message || 'Terjadi kesalahan pada tampilan.' };
  }
  componentDidCatch(err: Error) {
    console.error('UI ErrorBoundary:', err);
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="app-canvas-bg min-h-screen flex items-center justify-center p-6">
          <div className="surface-card max-w-md w-full p-6 text-center">
            <h2 className="text-lg font-bold text-[#361f29]">Terjadi Kendala Antarmuka</h2>
            <p className="mt-2 text-sm text-[#6f535f]">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="btn-primary mt-5"
            >
              Muat Ulang Halaman
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  return (
    <AppErrorBoundary>
      <MainApp />
    </AppErrorBoundary>
  );
}

function MainApp() {
  const [authChecking, setAuthChecking] = useState(true);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [simulatedRole, setSimulatedRole] = useState<UserRole | null>(null);

  const [googleLoading, setGoogleLoading] = useState(false);
  const [localLoading, setLocalLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<NavTab>('beranda');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [initialStatusFilter, setInitialStatusFilter] = useState<StatusPengajuan | ''>('');
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [delegationModalOpen, setDelegationModalOpen] = useState(false);
  const [logoutModalOpen, setLogoutModalOpen] = useState(false);
  const [dismissLinkBanner, setDismissLinkBanner] = useState(false);
  const [linkingFromBanner, setLinkingFromBanner] = useState(false);
  const [linkBannerFeedback, setLinkBannerFeedback] = useState<{
    tone: 'success' | 'error';
    msg: string;
  } | null>(null);

  // Domain state
  const [dataLoading, setDataLoading] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);
  const [stats, setStats] = useState<StatistikSummary | null>(null);
  const [pengajuanList, setPengajuanList] = useState<DesaPencairan[]>([]);
  const [rekapList, setRekapList] = useState<RekapDesaItem[]>([]);
  const [masterDesa, setMasterDesa] = useState<MasterDesa[]>([]);
  const [riwayatList, setRiwayatList] = useState<RiwayatAudit[]>([]);
  const [settings, setSettings] = useState<DesaSettings | null>(null);
  const [accounts, setAccounts] = useState<LocalAccountPublic[]>([]);
  const [, setDriveTick] = useState(0);

  // Notifications & Real-Time Chat state
  const [notifications, setNotifications] = useState<AppNotificationPublic[]>([]);
  const [unreadNotifCount, setUnreadNotifCount] = useState(0);
  const [notifOpen, setNotifOpen] = useState(false);
  const [dismissNotifBanner, setDismissNotifBanner] = useState(false);
  const [liveToast, setLiveToast] = useState<AppNotificationPublic | null>(null);
  const [presence, setPresence] = useState<RolePresenceMap>({
    admin: 0,
    pmd: 0,
    kaban: 0,
    pptk: 0,
  });
  const [unreadChat, setUnreadChat] = useState<Record<ChatChannel, number>>({
    public: 0,
    admin: 0,
    pmd: 0,
    kaban: 0,
    pptk: 0,
  });
  const [incomingChatMsg, setIncomingChatMsg] = useState<ChatMessage | null>(null);

  const effectiveRole: UserRole =
    user?.role === 'admin' && simulatedRole ? simulatedRole : user?.role || 'pmd';
  const isAdminView = effectiveRole === 'admin';
  const totalUnreadChat =
    (unreadChat.public || 0) +
    (unreadChat.admin || 0) +
    (unreadChat.pmd || 0) +
    (unreadChat.kaban || 0) +
    (unreadChat.pptk || 0);

  const loadNotifications = useCallback(async () => {
    try {
      const res = await apiFetch<{
        items: AppNotificationPublic[];
        unread_count: number;
      }>('/api/notifications');
      setNotifications(res.items);
      setUnreadNotifCount(res.unread_count);
    } catch {
      // ignore transient notification load failure
    }
  }, []);

  const loadAllData = useCallback(async (roleForFetch: UserRole) => {
    setDataLoading(true);
    setDataError(null);
    try {
      const [statsRes, pRes, rkpRes, mdRes, logRes, setRes, notifRes] = await Promise.all([
        apiFetch<StatistikSummary>('/api/statistik'),
        apiFetch<{ items: DesaPencairan[] }>('/api/pengajuan'),
        apiFetch<{ items: RekapDesaItem[] }>('/api/rekapitulasi'),
        apiFetch<{ items: MasterDesa[] }>('/api/master-desa'),
        apiFetch<{ items: RiwayatAudit[] }>('/api/riwayat?limit=300'),
        apiFetch<{ settings: DesaSettings }>('/api/settings'),
        apiFetch<{ items: AppNotificationPublic[]; unread_count: number }>('/api/notifications'),
      ]);
      setStats(statsRes);
      setPengajuanList(pRes.items);
      setRekapList(rkpRes.items);
      setMasterDesa(mdRes.items);
      setRiwayatList(logRes.items);
      setSettings(setRes.settings);
      setNotifications(notifRes.items);
      setUnreadNotifCount(notifRes.unread_count);

      if (roleForFetch === 'admin') {
        const accRes = await apiFetch<{ items: LocalAccountPublic[] }>('/api/accounts');
        setAccounts(accRes.items);
      } else {
        setAccounts([]);
      }
    } catch (err) {
      setDataError(err instanceof Error ? err.message : 'Gagal memuat data sistem.');
    } finally {
      setDataLoading(false);
    }
  }, []);

  useRealtime(Boolean(user), {
    onNotification: (notif) => {
      setNotifications((prev) => {
        if (prev.some((n) => n.id === notif.id)) return prev;
        setUnreadNotifCount((c) => c + (notif.read ? 0 : 1));
        return [notif, ...prev].slice(0, 100);
      });
      setLiveToast(notif);
    },
    onChatMessage: (msg, nextUnread) => {
      setIncomingChatMsg(msg);
      setUnreadChat(nextUnread);
    },
    onPresence: (nextPresence) => {
      setPresence(nextPresence);
    },
    onUnreadChat: (nextUnread) => {
      setUnreadChat(nextUnread);
    },
    onReconnectSync: () => {
      void loadNotifications();
    },
  });

  useEffect(() => {
    if (!liveToast) return;
    const timer = window.setTimeout(() => setLiveToast(null), 5000);
    return () => window.clearTimeout(timer);
  }, [liveToast]);

  const restoreFromCloudIfNeeded = useCallback(async () => {
    try {
      const snapshot = await fetchCloudBackupSnapshot();
      const hasBackup =
        snapshot.desa_pencairan_2027.length > 0 ||
        snapshot.master_desa_2027.length > 0 ||
        Boolean(snapshot.desa_settings_2027?.drive_account_email) ||
        snapshot.riwayat.length > 0;
      if (hasBackup) {
        await apiFetch('/api/sync/restore', {
          method: 'POST',
          body: JSON.stringify({ ...snapshot, force: false }),
        });
      }
    } catch (err) {
      console.warn('Sinkronisasi cadangan cloud dilewati:', err);
    }
  }, []);

  // Restore Google session on page load if Firebase already signed in
  useEffect(() => {
    const unsubscribe = subscribeAuthState(async (fbUser) => {
      if (fbUser) {
        try {
          const idToken = await fbUser.getIdToken();
          const res = await apiFetch<{ user: AuthUser; token?: string }>(
            '/api/auth/google',
            { method: 'POST' },
            idToken
          );
          if (res.token) {
            setApiLocalSession(res.token);
            await signOutFirebaseQuietly();
          } else {
            setApiGoogleSession();
          }
          setUser(res.user);
          setDismissLinkBanner(false);
          setLinkBannerFeedback(null);
          if (!res.token) {
            await restoreFromCloudIfNeeded();
          }
          await loadAllData(res.user.role);
        } catch {
          clearApiSession();
          setUser(null);
        }
      } else {
        setUser((prev) => (prev?.authProvider === 'local' ? prev : null));
      }
      setAuthChecking(false);
    });
    return unsubscribe;
  }, [loadAllData, restoreFromCloudIfNeeded]);

  const handleGoogleLogin = async () => {
    setGoogleLoading(true);
    setAuthError(null);
    try {
      const { idToken } = await signInWithGoogleAdmin();
      const res = await apiFetch<{ user: AuthUser; token?: string }>(
        '/api/auth/google',
        { method: 'POST' },
        idToken
      );
      if (res.token) {
        // Linked local account or active Kaban delegate
        setApiLocalSession(res.token);
        await signOutFirebaseQuietly();
      } else {
        // Admin Utama
        setApiGoogleSession();
      }
      setUser(res.user);
      setSimulatedRole(null);
      setActiveTab('beranda');
      setDismissLinkBanner(false);
      setLinkBannerFeedback(null);
      if (!res.token) {
        await restoreFromCloudIfNeeded();
      }
      await loadAllData(res.user.role);
    } catch (err) {
      clearApiSession();
      await signOutFirebaseQuietly();
      setAuthError(
        err instanceof Error
          ? err.message
          : 'Gagal masuk dengan Google. Pastikan pop-up diizinkan dan gunakan akun yang terdaftar.'
      );
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleLocalLogin = async (username: string, password: string) => {
    setLocalLoading(true);
    setAuthError(null);
    try {
      const res = await apiFetch<{ token: string; user: AuthUser }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username, password }),
      });
      setApiLocalSession(res.token);
      setUser(res.user);
      setSimulatedRole(null);
      setActiveTab('beranda');
      setDismissLinkBanner(false);
      setLinkBannerFeedback(null);
      await loadAllData(res.user.role);
    } catch (err) {
      clearApiSession();
      setAuthError(err instanceof Error ? err.message : 'Login gagal.');
    } finally {
      setLocalLoading(false);
    }
  };

  const handleLogoutConfirm = async () => {
    setLogoutModalOpen(false);
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    clearApiSession();
    await signOutFirebase();
    setUser(null);
    setSimulatedRole(null);
    setStats(null);
    setPengajuanList([]);
    setRekapList([]);
    setMasterDesa([]);
    setRiwayatList([]);
    setSettings(null);
    setAccounts([]);
    setNotifications([]);
    setUnreadNotifCount(0);
    setNotifOpen(false);
    setDismissNotifBanner(false);
    setLiveToast(null);
    setUnreadChat({ public: 0, admin: 0, pmd: 0, kaban: 0, pptk: 0 });
    setIncomingChatMsg(null);
    setProfileModalOpen(false);
    setDelegationModalOpen(false);
    setDismissLinkBanner(false);
    setLinkBannerFeedback(null);
    setActiveTab('beranda');
  };

  const handleUpdateProfile = async (payload: {
    display_name: string;
    nip: string;
    jabatan: string;
    instansi: string;
    no_hp: string;
  }) => {
    const res = await apiFetch<{ user: AuthUser; log: RiwayatAudit }>('/api/profile', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    setUser(res.user);
    if (isRealGoogleAdmin) {
      syncPushRiwayat(res.log).catch(() => undefined);
    }
    await loadAllData(res.user.role);
  };

  const handleChangeOwnPassword = async (currentPassword: string, newPassword: string) => {
    const res = await apiFetch<{ ok: boolean; user?: AuthUser }>('/api/profile/change-password', {
      method: 'POST',
      body: JSON.stringify({
        current_password: currentPassword,
        new_password: newPassword,
      }),
    });
    if (res.user) {
      setUser(res.user);
      await loadAllData(res.user.role);
    }
  };

  const handleMarkNotifRead = async (id: string) => {
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, read: true } : n))
    );
    setUnreadNotifCount((c) => Math.max(0, c - 1));
    try {
      await apiFetch(`/api/notifications/${encodeURIComponent(id)}/read`, {
        method: 'POST',
      });
    } catch {
      void loadNotifications();
    }
  };

  const handleMarkAllNotifRead = async () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    setUnreadNotifCount(0);
    setDismissNotifBanner(true);
    try {
      await apiFetch('/api/notifications/read-all', { method: 'POST' });
    } catch {
      void loadNotifications();
    }
  };

  const handleLinkGoogleAccount = async () => {
    const { idToken } = await getGoogleIdTokenForLinking();
    const res = await apiFetch<{ user: AuthUser; log: RiwayatAudit }>(
      '/api/profile/link-google',
      {
        method: 'POST',
        body: JSON.stringify({ id_token: idToken }),
      }
    );
    setUser(res.user);
    setLinkBannerFeedback({
      tone: 'success',
      msg: `Akun Google berhasil ditautkan (${res.user.linked_google_email}). Login berikutnya dapat langsung menekan "Masuk dengan Google".`,
    });
  };

  const handleLinkGoogleFromBanner = async () => {
    setLinkingFromBanner(true);
    setLinkBannerFeedback(null);
    try {
      await handleLinkGoogleAccount();
    } catch (err) {
      setLinkBannerFeedback({
        tone: 'error',
        msg: err instanceof Error ? err.message : 'Gagal menautkan akun Google.',
      });
    } finally {
      setLinkingFromBanner(false);
    }
  };

  // Actions
  const isRealGoogleAdmin = user?.role === 'admin' && user.authProvider === 'google';

  const handleCreatePengajuan = async (payload: {
    nama_desa: string;
    kecamatan: string;
    jenis_pencairan: JenisPencairan;
    tahap_pencairan: TahapPencairan;
    nilai_pencairan: number;
    catatan: string;
    dokumen_pdf: string;
  }) => {
    const res = await apiFetch<{
      item: DesaPencairan;
      log: RiwayatAudit;
      auto_master_desa?: MasterDesa | null;
      auto_master_log?: RiwayatAudit | null;
    }>('/api/pengajuan', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (isRealGoogleAdmin) {
      syncPushPengajuan(res.item).catch(() => undefined);
      syncPushRiwayat(res.log).catch(() => undefined);
      if (res.auto_master_desa) {
        syncPushMasterDesa(res.auto_master_desa).catch(() => undefined);
      }
      if (res.auto_master_log) {
        syncPushRiwayat(res.auto_master_log).catch(() => undefined);
      }
    }
    await loadAllData(user!.role);
  };

  const handleDeletePengajuan = async (id: string) => {
    const res = await apiFetch<{ ok: boolean; deletedId: string; log: RiwayatAudit }>(
      `/api/pengajuan/${encodeURIComponent(id)}`,
      { method: 'DELETE' }
    );
    if (isRealGoogleAdmin) {
      syncDeletePengajuan(res.deletedId).catch(() => undefined);
      syncPushRiwayat(res.log).catch(() => undefined);
    }
    await loadAllData(user!.role);
  };

  const handleKabanDecision = async (id: string, action: 'APPROVE' | 'REJECT', note: string) => {
    const res = await apiFetch<{ item: DesaPencairan; log: RiwayatAudit }>(
      `/api/pengajuan/${encodeURIComponent(id)}/kaban-decision`,
      { method: 'POST', body: JSON.stringify({ action, note }) }
    );
    if (isRealGoogleAdmin) {
      syncPushPengajuan(res.item).catch(() => undefined);
      syncPushRiwayat(res.log).catch(() => undefined);
    }
    await loadAllData(user!.role);
  };

  const handlePptkDecision = async (id: string, action: 'APPROVE' | 'REJECT', note: string) => {
    const res = await apiFetch<{ item: DesaPencairan; log: RiwayatAudit }>(
      `/api/pengajuan/${encodeURIComponent(id)}/pptk-decision`,
      { method: 'POST', body: JSON.stringify({ action, note }) }
    );
    if (isRealGoogleAdmin) {
      syncPushPengajuan(res.item).catch(() => undefined);
      syncPushRiwayat(res.log).catch(() => undefined);
    }
    await loadAllData(user!.role);
  };

  const handleBulkMasterDesa = async (rows: { nama_desa: string; kecamatan: string }[]) => {
    const res = await apiFetch<{
      inserted: number;
      updated: number;
      skippedDuplicate: number;
      items: MasterDesa[];
      log: RiwayatAudit;
    }>('/api/master-desa/bulk', {
      method: 'POST',
      body: JSON.stringify({ items: rows }),
    });
    if (isRealGoogleAdmin) {
      Promise.allSettled(res.items.map((m) => syncPushMasterDesa(m))).catch(() => undefined);
      syncPushRiwayat(res.log).catch(() => undefined);
    }
    await loadAllData(user!.role);
    return {
      inserted: res.inserted,
      updated: res.updated,
      skippedDuplicate: res.skippedDuplicate,
    };
  };

  const handleUpdateMasterKecamatan = async (id: string, kecamatan: string) => {
    const res = await apiFetch<{ item: MasterDesa; log: RiwayatAudit }>(
      `/api/master-desa/${encodeURIComponent(id)}`,
      {
        method: 'PUT',
        body: JSON.stringify({ kecamatan }),
      }
    );
    if (isRealGoogleAdmin) {
      syncPushMasterDesa(res.item).catch(() => undefined);
      syncPushRiwayat(res.log).catch(() => undefined);
    }
    await loadAllData(user!.role);
  };

  const handleUpdateMasterDesa = async (
    id: string,
    payload: { nama_desa: string; kecamatan: string }
  ) => {
    const res = await apiFetch<{ item: MasterDesa; log: RiwayatAudit }>(
      `/api/master-desa/${encodeURIComponent(id)}`,
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      }
    );
    if (isRealGoogleAdmin) {
      syncPushMasterDesa(res.item).catch(() => undefined);
      syncPushRiwayat(res.log).catch(() => undefined);
    }
    await loadAllData(user!.role);
  };

  const handleDeleteMasterDesa = async (id: string) => {
    const res = await apiFetch<{ ok: boolean; deletedId: string; log: RiwayatAudit }>(
      `/api/master-desa/${encodeURIComponent(id)}`,
      { method: 'DELETE' }
    );
    if (isRealGoogleAdmin) {
      syncDeleteMasterDesa(res.deletedId).catch(() => undefined);
      syncPushRiwayat(res.log).catch(() => undefined);
    }
    await loadAllData(user!.role);
  };

  const handleSaveSettings = async (payload: {
    drive_account_email: string;
    drive_folder_name: string;
    drive_folder_id: string;
    share_read_only_with_link: boolean;
  }) => {
    const res = await apiFetch<{ settings: DesaSettings; log: RiwayatAudit }>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    setSettings(res.settings);
    if (isRealGoogleAdmin) {
      syncPushSettings(res.settings).catch(() => undefined);
      syncPushRiwayat(res.log).catch(() => undefined);
    }
    await loadAllData(user!.role);
  };

  const handleCreateAccount = async (payload: {
    username: string;
    role: 'pmd' | 'kaban' | 'pptk';
  }) => {
    const res = await apiFetch<{
      item: LocalAccountPublic;
      generated_password: string;
      log: RiwayatAudit;
    }>('/api/accounts', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (isRealGoogleAdmin) {
      syncPushRiwayat(res.log).catch(() => undefined);
    }
    await loadAllData(user!.role);
    return { item: res.item, generated_password: res.generated_password };
  };

  const handleResetPassword = async (id: string) => {
    const res = await apiFetch<{
      ok: boolean;
      generated_password: string;
      log: RiwayatAudit;
    }>(`/api/accounts/${encodeURIComponent(id)}/reset-password`, {
      method: 'POST',
    });
    if (isRealGoogleAdmin) {
      syncPushRiwayat(res.log).catch(() => undefined);
    }
    await loadAllData(user!.role);
    return { generated_password: res.generated_password };
  };

  const handleResetGoogle = async (id: string, replaceOfficial: boolean) => {
    const res = await apiFetch<{
      ok: boolean;
      item: LocalAccountPublic;
      generated_password?: string;
      log: RiwayatAudit;
    }>(`/api/accounts/${encodeURIComponent(id)}/reset-google`, {
      method: 'POST',
      body: JSON.stringify({ replace_official: replaceOfficial }),
    });
    if (isRealGoogleAdmin) {
      syncPushRiwayat(res.log).catch(() => undefined);
    }
    await loadAllData(user!.role);
    return { item: res.item, generated_password: res.generated_password };
  };

  const handleDeleteAccount = async (id: string) => {
    const res = await apiFetch<{ ok: boolean; log: RiwayatAudit }>(
      `/api/accounts/${encodeURIComponent(id)}`,
      { method: 'DELETE' }
    );
    if (isRealGoogleAdmin) {
      syncPushRiwayat(res.log).catch(() => undefined);
    }
    await loadAllData(user!.role);
  };

  if (authChecking) {
    return (
      <div className="app-canvas-bg min-h-screen flex items-center justify-center p-6">
        <div className="flex flex-col items-center text-center gap-3">
          <BrandLogoMark size={50} />
          <div className="mt-1 h-6 w-6 rounded-full border-2 border-pink-200 border-t-pink-700 animate-spin" />
          <p className="text-sm font-medium text-[#6f535f]">
            Memeriksa sesi autentikasi...
          </p>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <LoginPage
        onGoogleLogin={handleGoogleLogin}
        onLocalLogin={handleLocalLogin}
        isGoogleLoading={googleLoading}
        isLocalLoading={localLoading}
        errorMessage={authError}
        onClearError={() => setAuthError(null)}
      />
    );
  }

  const navItems: {
    id: NavTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    adminOnly?: boolean;
  }[] = [
    { id: 'beranda', label: 'Beranda & Statistik', icon: Home },
    { id: 'pengajuan', label: 'Data Pengajuan', icon: FileSpreadsheet },
    { id: 'rekapitulasi', label: 'Rekapitulasi Desa', icon: BarChart3 },
    { id: 'ekinerja', label: 'Laporan e-Kinerja', icon: ClipboardList },
    { id: 'chat', label: 'Chat Antar Peran', icon: MessageSquare },
    { id: 'master-desa', label: 'Master Desa', icon: MapPin, adminOnly: true },
    { id: 'riwayat', label: 'Riwayat Audit', icon: History, adminOnly: true },
    { id: 'akun-desa', label: 'Kelola Akun Desa', icon: Users, adminOnly: true },
    { id: 'pengaturan', label: 'Pengaturan Admin', icon: Settings, adminOnly: true },
  ];

  const mainNav = navItems.filter((item) => !item.adminOnly);
  const adminNav = isAdminView ? navItems.filter((item) => item.adminOnly) : [];

  const pageTitleMap: Record<NavTab, string> = {
    beranda: 'Beranda & Statistik',
    pengajuan: 'Data Pengajuan Pencairan',
    rekapitulasi: 'Rekapitulasi Desa',
    ekinerja: 'Laporan e-Kinerja',
    chat: 'Chat Antar Peran',
    'master-desa': 'Master Desa Kabupaten Mamuju',
    riwayat: 'Riwayat Audit',
    'akun-desa': 'Kelola Akun Desa',
    pengaturan: 'Pengaturan Admin',
  };

  return (
    <div className="app-canvas-bg min-h-screen text-[#361f29] flex">
      {/* Mobile Sidebar Backdrop */}
      {mobileNavOpen && (
        <div
          className="no-print fixed inset-0 z-40 bg-[#361f29]/45 backdrop-blur-[2px] lg:hidden"
          onClick={() => setMobileNavOpen(false)}
        />
      )}

      {/* Sidebar Navigation */}
      <aside
        className={`no-print fixed inset-y-0 left-0 z-40 flex w-[264px] shrink-0 flex-col border-r border-[#eedee4] bg-white/95 backdrop-blur-md transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileNavOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-[68px] items-center justify-between gap-3 border-b border-[#f2e5ea] px-4">
          <BrandLogoLockup size={36} theme="dark" />
          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            className="rounded-lg p-1.5 text-[#6f535f] hover:bg-pink-50 hover:text-[#361f29] lg:hidden"
            aria-label="Tutup menu"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-5 space-y-6">
          <div className="space-y-1">
            <p className="px-3 pb-1.5 text-[10px] font-bold uppercase tracking-[0.12em] text-[#9b7c89]">
              Menu Utama
            </p>
            {mainNav.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setMobileNavOpen(false);
                  }}
                  className={`group flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-[13.5px] font-medium transition-all whitespace-nowrap cursor-pointer ${
                    isActive
                      ? 'bg-gradient-to-r from-pink-50 to-rose-50/40 font-semibold text-pink-900 shadow-[inset_0_0_0_1px_rgba(244,114,182,0.28)]'
                      : 'text-[#664955] hover:bg-[#fdf4f8] hover:text-[#361f29]'
                  }`}
                >
                  <Icon
                    className={`h-4 w-4 shrink-0 transition-colors ${
                      isActive ? 'text-pink-700' : 'text-[#9b7c89] group-hover:text-pink-700'
                    }`}
                  />
                  <span className="truncate flex-1 text-left">{item.label}</span>
                  {item.id === 'chat' && totalUnreadChat > 0 && (
                    <span className="flex min-w-[20px] h-5 items-center justify-center rounded-full bg-rose-600 px-1.5 text-[10px] font-bold text-white tabular-nums shrink-0">
                      {totalUnreadChat > 99 ? '99+' : totalUnreadChat}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {adminNav.length > 0 && (
            <div className="space-y-1 border-t border-[#f2e5ea] pt-4">
              <p className="px-3 pb-1.5 text-[10px] font-bold uppercase tracking-[0.12em] text-[#9b7c89]">
                Administrasi
              </p>
              {adminNav.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileNavOpen(false);
                    }}
                    className={`group flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-[13.5px] font-medium transition-all whitespace-nowrap cursor-pointer ${
                      isActive
                        ? 'bg-gradient-to-r from-pink-50 to-rose-50/40 font-semibold text-pink-900 shadow-[inset_0_0_0_1px_rgba(244,114,182,0.28)]'
                        : 'text-[#664955] hover:bg-[#fdf4f8] hover:text-[#361f29]'
                    }`}
                  >
                    <Icon
                      className={`h-4 w-4 shrink-0 transition-colors ${
                        isActive ? 'text-pink-700' : 'text-[#9b7c89] group-hover:text-pink-700'
                      }`}
                    />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          )}
        </nav>

        <div className="border-t border-[#f2e5ea] bg-[#fffcfd] p-4 space-y-2">
          <div className="pb-1.5 text-xs">
            <p className="font-display font-bold text-[#361f29] truncate">{user.displayName}</p>
            <p className="text-[#6f535f] truncate mt-0.5">
              {user.is_delegate
                ? 'Plh. Kepala Badan (Delegasi)'
                : user.jabatan || ROLE_LABELS[user.role]}
            </p>
            {user.nip && (
              <p className="text-[#9b7c89] font-mono tabular-nums truncate mt-0.5">
                NIP: {user.nip}
              </p>
            )}
          </div>
          {((user.role === 'kaban' && !user.is_delegate) || user.role === 'admin') && (
            <button
              type="button"
              onClick={() => {
                setDelegationModalOpen(true);
                setMobileNavOpen(false);
              }}
              className="btn-secondary w-full py-2 text-xs whitespace-nowrap"
            >
              <UserCog className="h-3.5 w-3.5 text-pink-700 shrink-0" />
              <span>Delegasi Kaban</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setProfileModalOpen(true);
              setMobileNavOpen(false);
            }}
            className="btn-soft w-full py-2 text-xs whitespace-nowrap"
          >
            <UserCircle2 className="h-3.5 w-3.5 shrink-0" />
            <span>Profil Saya</span>
          </button>
          <button
            type="button"
            onClick={() => setLogoutModalOpen(true)}
            className="btn-secondary w-full py-2 text-xs font-medium whitespace-nowrap"
          >
            <LogOut className="h-3.5 w-3.5 shrink-0" />
            <span>Keluar dari Sistem</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="no-print sticky top-0 z-30 flex h-[68px] items-center justify-between gap-4 border-b border-[#eedee4] bg-white/85 px-4 backdrop-blur-md sm:px-6 lg:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="btn-secondary p-2 lg:hidden"
              aria-label="Buka menu navigasi"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <h1 className="truncate font-display text-base font-bold tracking-tight text-[#361f29] sm:text-lg">
                {pageTitleMap[activeTab]}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {user.role === 'admin' && (
              <div className="hidden sm:flex items-center gap-2 text-xs text-[#6f535f]">
                <label htmlFor="sim-role" className="whitespace-nowrap font-medium">
                  Simulasi peran:
                </label>
                <select
                  id="sim-role"
                  value={simulatedRole || 'admin'}
                  onChange={(e) => {
                    const v = e.target.value as UserRole;
                    setSimulatedRole(v === 'admin' ? null : v);
                    if (
                      v !== 'admin' &&
                      (activeTab === 'master-desa' ||
                        activeTab === 'riwayat' ||
                        activeTab === 'akun-desa' ||
                        activeTab === 'pengaturan')
                    ) {
                      setActiveTab('beranda');
                    }
                  }}
                  className="rounded-xl border border-[#e5d2da] bg-[#fffcfd] px-3 py-1.5 text-xs font-semibold text-[#361f29] transition-colors focus:border-pink-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-pink-500/15"
                >
                  <option value="admin">Super Admin (Penuh)</option>
                  <option value="pmd">Operator PMD</option>
                  <option value="kaban">Kepala Badan BPKAD</option>
                  <option value="pptk">PPTK BPKAD</option>
                </select>
              </div>
            )}
            <NotificationBell
              items={notifications}
              unreadCount={unreadNotifCount}
              open={notifOpen}
              onToggle={() => setNotifOpen((v) => !v)}
              onClose={() => setNotifOpen(false)}
              onMarkRead={handleMarkNotifRead}
              onMarkAllRead={handleMarkAllNotifRead}
              onOpenTab={(tab) => {
                if (
                  tab === 'beranda' ||
                  tab === 'pengajuan' ||
                  tab === 'rekapitulasi' ||
                  tab === 'ekinerja' ||
                  tab === 'chat' ||
                  (isAdminView &&
                    (tab === 'master-desa' ||
                      tab === 'riwayat' ||
                      tab === 'akun-desa' ||
                      tab === 'pengaturan'))
                ) {
                  setActiveTab(tab as NavTab);
                }
              }}
            />
            <button
              type="button"
              onClick={() => setProfileModalOpen(true)}
              className="btn-secondary py-1.5 px-3 text-xs whitespace-nowrap"
              title="Ubah Profil Saya"
            >
              <UserCircle2 className="h-4 w-4 text-pink-700 shrink-0" />
              <span className="hidden sm:inline">Profil</span>
            </button>
            <span className="hidden md:inline font-mono text-xs font-medium text-[#6f535f] whitespace-nowrap tabular-nums">
              TA 2027 Terkunci
            </span>
          </div>
        </header>

        <main className="print-area flex-1 px-4 py-6 sm:px-6 lg:px-8 max-w-7xl w-full mx-auto space-y-5">
          {simulatedRole && user.role === 'admin' && (
            <div className="no-print">
              <NoticeBanner
                tone="info"
                message={`Mode simulasi peran aktif: Anda sedang meninjau antarmuka sebagai ${ROLE_LABELS[simulatedRole]}.`}
                onDismiss={() => setSimulatedRole(null)}
              />
            </div>
          )}

          {unreadNotifCount > 0 &&
            !dismissNotifBanner &&
            !(user.authProvider === 'local' && user.must_change_password) && (
              <div className="no-print surface-card border-rose-200 bg-gradient-to-r from-white to-rose-50/60 p-3.5 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                <div className="text-xs leading-relaxed">
                  <p className="font-semibold text-[#361f29]">
                    Anda memiliki {unreadNotifCount} notifikasi belum dibaca
                  </p>
                  <p className="text-[#6f535f] mt-0.5 truncate max-w-xl">
                    Terbaru: {notifications.find((n) => !n.read)?.title || 'Pembaruan sistem'}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setDismissNotifBanner(true)}
                    className="btn-secondary py-1.5 px-3 text-xs whitespace-nowrap"
                  >
                    Tutup
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setNotifOpen(true);
                      setDismissNotifBanner(true);
                    }}
                    className="btn-primary py-1.5 px-3.5 text-xs whitespace-nowrap"
                  >
                    Baca Notifikasi
                  </button>
                </div>
              </div>
            )}

          {linkBannerFeedback && (
            <div className="no-print">
              <NoticeBanner
                tone={linkBannerFeedback.tone}
                message={linkBannerFeedback.msg}
                onDismiss={() => setLinkBannerFeedback(null)}
              />
            </div>
          )}

          {user.authProvider === 'local' &&
            user.profile_completed &&
            !user.linked_google_email &&
            !dismissLinkBanner && (
              <div className="no-print surface-card border-pink-200 bg-gradient-to-r from-white to-pink-50/45 p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-pink-100/80 text-pink-800">
                    <Link2 className="h-4 w-4" />
                  </div>
                  <div className="text-xs leading-relaxed">
                    <p className="font-semibold text-[#361f29]">
                      Dianjurkan: Hubungkan ke Akun Google Anda
                    </p>
                    <p className="text-[#6f535f] mt-0.5">
                      Dengan menautkan Akun Google pribadi Anda, login berikutnya cukup menekan tombol &ldquo;Masuk dengan Google&rdquo; tanpa mengetik ulang kata sandi.
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setDismissLinkBanner(true)}
                    className="btn-secondary py-1.5 px-3 text-xs whitespace-nowrap"
                  >
                    Nanti Saja
                  </button>
                  <button
                    type="button"
                    onClick={handleLinkGoogleFromBanner}
                    disabled={linkingFromBanner}
                    className="btn-primary py-1.5 px-3.5 text-xs whitespace-nowrap"
                  >
                    {linkingFromBanner ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Link2 className="h-3.5 w-3.5" />
                    )}
                    <span>{linkingFromBanner ? 'Menghubungkan...' : 'Hubungkan Google'}</span>
                  </button>
                </div>
              </div>
            )}

          {dataError && (
            <div className="no-print">
              <NoticeBanner
                tone="error"
                message={dataError}
                onDismiss={() => setDataError(null)}
              />
            </div>
          )}

          {activeTab === 'beranda' && (
            <BerandaView
              stats={stats}
              recentLogs={riwayatList}
              loading={dataLoading}
              effectiveRole={effectiveRole}
              onNavigate={(t) => setActiveTab(t as NavTab)}
              onOpenCreate={() => setCreateModalOpen(true)}
              onFilterStatus={(st) => {
                setInitialStatusFilter(st);
                setActiveTab('pengajuan');
              }}
            />
          )}

          {activeTab === 'pengajuan' && (
            <PengajuanView
              items={pengajuanList}
              masterDesa={masterDesa}
              loading={dataLoading}
              effectiveRole={effectiveRole}
              initialStatusFilter={initialStatusFilter}
              onClearInitialStatus={() => setInitialStatusFilter('')}
              onOpenCreate={() => setCreateModalOpen(true)}
              onDelete={handleDeletePengajuan}
              onKabanDecision={handleKabanDecision}
              onPptkDecision={handlePptkDecision}
            />
          )}

          {activeTab === 'rekapitulasi' && (
            <RekapitulasiView items={rekapList} loading={dataLoading} />
          )}

          {activeTab === 'ekinerja' && (
            <EkinerjaView
              user={user}
              simulatedRoleActive={Boolean(simulatedRole && user.role === 'admin')}
              onOpenProfile={() => setProfileModalOpen(true)}
            />
          )}

          {activeTab === 'chat' && (
            <ChatView
              user={user}
              presence={presence}
              unreadByChannel={unreadChat}
              incomingMessage={incomingChatMsg}
              onChannelRead={(_ch, nextUnread) => setUnreadChat(nextUnread)}
              onUnreadChange={(nextUnread) => setUnreadChat(nextUnread)}
            />
          )}

          {activeTab === 'master-desa' && isAdminView && (
            <MasterDesaView
              items={masterDesa}
              loading={dataLoading}
              effectiveRole={effectiveRole}
              onBulkAdd={handleBulkMasterDesa}
              onUpdateKecamatan={handleUpdateMasterKecamatan}
              onUpdateDesa={handleUpdateMasterDesa}
              onDelete={handleDeleteMasterDesa}
              onNavigateSettings={() => setActiveTab('pengaturan')}
            />
          )}

          {activeTab === 'riwayat' && isAdminView && (
            <RiwayatView items={riwayatList} loading={dataLoading} />
          )}

          {activeTab === 'akun-desa' && isAdminView && (
            <AkunDesaView
              accounts={accounts}
              loading={dataLoading}
              onCreate={handleCreateAccount}
              onResetPassword={handleResetPassword}
              onResetGoogle={handleResetGoogle}
              onDelete={handleDeleteAccount}
              onOpenDelegation={() => setDelegationModalOpen(true)}
            />
          )}

          {activeTab === 'pengaturan' && isAdminView && (
            <PengaturanAdminView
              settings={settings}
              masterDesa={masterDesa}
              onSaveSettings={handleSaveSettings}
              onImportMasterDesa={handleBulkMasterDesa}
              onDriveSessionChanged={() => setDriveTick((t) => t + 1)}
            />
          )}
        </main>

        <footer className="no-print border-t border-[#eedee4] px-4 py-4 sm:px-6 lg:px-8 text-xs text-[#6f535f] flex flex-wrap items-center justify-between gap-2">
          <span>Pencairan Desa Kab. Mamuju</span>
          <span className="font-medium">© lenrong_ganteng</span>
        </footer>
      </div>

      {/* Create Pengajuan Modal */}
      <PengajuanFormModal
        open={createModalOpen}
        masterDesa={masterDesa}
        settings={settings}
        onClose={() => setCreateModalOpen(false)}
        onSubmit={handleCreatePengajuan}
        onDriveTokenUpdated={() => setDriveTick((t) => t + 1)}
      />

      <ForcePasswordModal
        open={user.authProvider === 'local' && user.must_change_password === true}
        username={user.username}
        onSubmit={handleChangeOwnPassword}
        onLogout={handleLogoutConfirm}
      />

      <ProfilModal
        open={
          !(user.authProvider === 'local' && user.must_change_password === true) &&
          (profileModalOpen ||
            (user.authProvider === 'local' && user.profile_completed === false))
        }
        requiredOnboarding={
          !(user.authProvider === 'local' && user.must_change_password === true) &&
          user.authProvider === 'local' &&
          user.profile_completed === false
        }
        user={user}
        onClose={() => setProfileModalOpen(false)}
        onSaveProfile={handleUpdateProfile}
        onChangePassword={handleChangeOwnPassword}
        onLinkGoogle={handleLinkGoogleAccount}
      />

      {liveToast && (
        <div className="no-print fixed bottom-5 right-5 z-50 w-[320px] max-w-[calc(100vw-2.5rem)] rounded-2xl border border-pink-200 bg-white p-3.5 shadow-[0_16px_40px_-12px_rgba(110,22,60,0.28)] flex items-start gap-3">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-pink-50 text-pink-700">
            <MessageSquare className="h-4 w-4" />
          </div>
          <button
            type="button"
            onClick={() => {
              void handleMarkNotifRead(liveToast.id);
              if (liveToast.target_tab === 'chat' || liveToast.target_tab === 'pengajuan') {
                setActiveTab(liveToast.target_tab as NavTab);
              }
              setLiveToast(null);
            }}
            className="min-w-0 flex-1 text-left cursor-pointer"
          >
            <p className="text-xs font-bold text-[#361f29] truncate">{liveToast.title}</p>
            <p className="mt-0.5 text-[11px] text-[#6f535f] line-clamp-2">{liveToast.message}</p>
          </button>
          <button
            type="button"
            onClick={() => setLiveToast(null)}
            className="rounded-lg p-1 text-[#9b7c89] hover:bg-pink-50 hover:text-[#361f29] cursor-pointer"
            aria-label="Tutup notifikasi"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <DelegasiKabanModal
        open={delegationModalOpen}
        onClose={() => setDelegationModalOpen(false)}
        onChanged={async () => {
          await loadAllData(user.role);
        }}
      />

      <ConfirmModal
        open={logoutModalOpen}
        title="Keluar dari Sistem?"
        description="Sesi aktif dan koneksi Google Drive pada memori browser akan dibersihkan."
        confirmLabel="Ya, Keluar"
        onConfirm={handleLogoutConfirm}
        onCancel={() => setLogoutModalOpen(false)}
      />
    </div>
  );
}
