import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged,
  type User,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDocFromServer,
  getDocs,
  getDoc,
  setDoc,
  deleteDoc,
  collection,
  limit,
  query,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type { DesaPencairan, DesaSettings, MasterDesa, RiwayatAudit } from '../types.ts';

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);

// Required Google Workspace scope for official PDF archiving (least privilege)
export const DRIVE_SCOPES = [
  'https://www.googleapis.com/auth/drive.file',
];

// In-memory ONLY Drive access token & email (NEVER stored in localStorage/sessionStorage)
let cachedDriveAccessToken: string | null = null;
let cachedDriveEmail: string | null = null;

export function getInMemoryDriveToken(): string | null {
  return cachedDriveAccessToken;
}

export function getInMemoryDriveEmail(): string | null {
  return cachedDriveEmail;
}

export function clearInMemoryDriveToken(): void {
  cachedDriveAccessToken = null;
  cachedDriveEmail = null;
}

export function setInMemoryDriveSession(token: string, email: string): void {
  cachedDriveAccessToken = token;
  cachedDriveEmail = email.trim().toLowerCase();
}

export const OperationType = {
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write',
} as const;

export type OperationTypeValue = (typeof OperationType)[keyof typeof OperationType];

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationTypeValue;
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
  operationType: OperationTypeValue,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Konfigurasi Firebase belum terhubung dengan benar.');
    }
  }
}
void testConnection();

// Suppress onAuthStateChanged side-effects while running a transient Google popup
// (e.g. linking Google to a local account or verifying Google sign-in for a linked local account).
let suppressAuthObserver = false;

export function isAuthObserverSuppressed(): boolean {
  return suppressAuthObserver;
}

export function setAuthObserverSuppressed(value: boolean): void {
  suppressAuthObserver = value;
}

export function subscribeAuthState(callback: (user: User | null) => void) {
  return onAuthStateChanged(auth, (user) => {
    if (suppressAuthObserver) {
      return;
    }
    if (!user) {
      clearInMemoryDriveToken();
    }
    callback(user);
  });
}

// Unified Google Sign-In popup (Admin Utama requests Drive scope; local linked accounts / delegates use returned ID token)
export async function signInWithGoogleAdmin(): Promise<{
  user: User;
  idToken: string;
  driveAccessToken: string | null;
}> {
  const provider = new GoogleAuthProvider();
  provider.addScope('https://www.googleapis.com/auth/drive.file');
  provider.setCustomParameters({ prompt: 'select_account' });

  suppressAuthObserver = true;
  try {
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    const idToken = await result.user.getIdToken(true);
    const driveAccessToken = credential?.accessToken || null;
    if (driveAccessToken && result.user.email) {
      setInMemoryDriveSession(driveAccessToken, result.user.email);
    }
    return {
      user: result.user,
      idToken,
      driveAccessToken,
    };
  } finally {
    suppressAuthObserver = false;
  }
}

// Lightweight Google popup ONLY to obtain a verified ID token for linking a Google account
// to an already signed-in local account or Kaban delegate. Immediately signs out Firebase Auth
// without disturbing any in-memory local session token or Drive token.
export async function getGoogleIdTokenForLinking(): Promise<{
  idToken: string;
  email: string;
}> {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });

  suppressAuthObserver = true;
  try {
    const result = await signInWithPopup(auth, provider);
    const idToken = await result.user.getIdToken(true);
    const email = (result.user.email || '').trim().toLowerCase();
    try {
      await signOut(auth);
    } catch {
      // ignore
    }
    return { idToken, email };
  } finally {
    suppressAuthObserver = false;
  }
}

// Connect Google Drive ONLY (in-memory token). For PMD locked account, passes login_hint & validates email match!
export async function connectGoogleDriveAccount(options?: {
  loginHint?: string;
  forceSelectAccount?: boolean;
}): Promise<{ accessToken: string; email: string }> {
  const provider = new GoogleAuthProvider();
  provider.addScope('https://www.googleapis.com/auth/drive.file');
  const params: Record<string, string> = {};
  if (options?.forceSelectAccount !== false) {
    params.prompt = 'select_account';
  }
  if (options?.loginHint) {
    params.login_hint = options.loginHint;
  }
  provider.setCustomParameters(params);

  // NOTE: signInWithPopup is used for in-memory Drive token only when Admin is configuring Drive,
  // or when Operator PMD connects to the locked official Drive account.
  // We fetch the Drive account email via Google userinfo endpoint to confirm exact match.
  const previousUser = auth.currentUser;
  suppressAuthObserver = true;
  let result;
  try {
    result = await signInWithPopup(auth, provider);
  } finally {
    suppressAuthObserver = false;
  }
  const credential = GoogleAuthProvider.credentialFromResult(result);
  const accessToken = credential?.accessToken;
  if (!accessToken) {
    throw new Error('Token akses Google Drive tidak diterima. Pastikan izin Drive disetujui.');
  }

  let verifiedEmail = (result.user.email || '').trim().toLowerCase();
  try {
    const infoRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (infoRes.ok) {
      const info = (await infoRes.json()) as { email?: string };
      if (info.email) verifiedEmail = info.email.trim().toLowerCase();
    }
  } catch {
    // Fallback to result.user.email
  }

  if (options?.loginHint && verifiedEmail !== options.loginHint.trim().toLowerCase()) {
    // Immediately reject wrong Drive account without storing its token
    clearInMemoryDriveToken();
    if (!previousUser) {
      suppressAuthObserver = true;
      try {
        await signOut(auth);
      } catch {
        // ignore
      } finally {
        suppressAuthObserver = false;
      }
    }
    throw new Error(
      `Akun Google Drive yang dipilih tidak sesuai dengan akun resmi yang dikunci Admin Utama. Anda memilih ${verifiedEmail}.`
    );
  }

  setInMemoryDriveSession(accessToken, verifiedEmail);
  return { accessToken, email: verifiedEmail };
}

export async function signOutFirebase(): Promise<void> {
  clearInMemoryDriveToken();
  try {
    await signOut(auth);
  } catch {
    // ignore if already signed out
  }
}

export async function signOutFirebaseQuietly(): Promise<void> {
  clearInMemoryDriveToken();
  suppressAuthObserver = true;
  try {
    await signOut(auth);
  } catch {
    // ignore
  } finally {
    suppressAuthObserver = false;
  }
}

export async function getFreshFirebaseIdToken(): Promise<string | null> {
  const user = auth.currentUser;
  if (!user) return null;
  try {
    return await user.getIdToken();
  } catch {
    return null;
  }
}

// ---------- Cloud Backup Helpers (Admin Utama only, protected by firestore.rules) ----------

export async function syncPushPengajuan(item: DesaPencairan): Promise<void> {
  if (!auth.currentUser) return;
  try {
    await setDoc(doc(db, 'desa_pencairan_2027', item.id), item);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `desa_pencairan_2027/${item.id}`);
  }
}

export async function syncDeletePengajuan(id: string): Promise<void> {
  if (!auth.currentUser) return;
  try {
    await deleteDoc(doc(db, 'desa_pencairan_2027', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `desa_pencairan_2027/${id}`);
  }
}

export async function syncPushMasterDesa(item: MasterDesa): Promise<void> {
  if (!auth.currentUser) return;
  try {
    await setDoc(doc(db, 'master_desa_2027', item.id), item);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `master_desa_2027/${item.id}`);
  }
}

export async function syncDeleteMasterDesa(id: string): Promise<void> {
  if (!auth.currentUser) return;
  try {
    await deleteDoc(doc(db, 'master_desa_2027', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `master_desa_2027/${id}`);
  }
}

export async function syncPushSettings(settings: DesaSettings): Promise<void> {
  if (!auth.currentUser) return;
  try {
    await setDoc(doc(db, 'desa_settings_2027', 'default'), settings);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'desa_settings_2027/default');
  }
}

export async function syncPushRiwayat(log: RiwayatAudit): Promise<void> {
  if (!auth.currentUser || log.peran === 'admin') return;
  try {
    await setDoc(doc(db, 'riwayat', log.id), log);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `riwayat/${log.id}`);
  }
}

export async function fetchCloudBackupSnapshot(): Promise<{
  desa_pencairan_2027: DesaPencairan[];
  master_desa_2027: MasterDesa[];
  desa_settings_2027: DesaSettings | null;
  riwayat: RiwayatAudit[];
}> {
  if (!auth.currentUser) {
    return {
      desa_pencairan_2027: [],
      master_desa_2027: [],
      desa_settings_2027: null,
      riwayat: [],
    };
  }
  try {
    const [pSnap, mSnap, sSnap, rSnap] = await Promise.all([
      getDocs(query(collection(db, 'desa_pencairan_2027'), limit(500))),
      getDocs(query(collection(db, 'master_desa_2027'), limit(1000))),
      getDoc(doc(db, 'desa_settings_2027', 'default')),
      getDocs(query(collection(db, 'riwayat'), limit(300))),
    ]);
    return {
      desa_pencairan_2027: pSnap.docs.map((d) => d.data() as DesaPencairan),
      master_desa_2027: mSnap.docs.map((d) => d.data() as MasterDesa),
      desa_settings_2027: sSnap.exists() ? (sSnap.data() as DesaSettings) : null,
      riwayat: rSnap.docs
        .map((d) => d.data() as RiwayatAudit)
        .filter((r) => r && r.peran !== 'admin')
        .sort((a, b) => b.created_at.localeCompare(a.created_at)),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'cloud_backup_snapshot');
  }
}
