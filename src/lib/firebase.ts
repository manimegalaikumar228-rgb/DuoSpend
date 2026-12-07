import { initializeApp, type FirebaseApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, type Auth } from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  type Firestore,
} from 'firebase/firestore';

export let app: FirebaseApp;
export let db: Firestore;
export let auth: Auth;
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

let initPromise: Promise<void> | null = null;

interface RuntimeFirebaseConfig {
  apiKey?: string;
  authDomain?: string;
  projectId?: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId?: string;
  firestoreDatabaseId?: string;
}

async function loadFirebaseConfig(): Promise<Required<RuntimeFirebaseConfig>> {
  let runtime: RuntimeFirebaseConfig = {};
  try {
    const res = await fetch('/api/firebase-config', { cache: 'no-store' });
    if (res.ok) {
      const data = (await res.json()) as RuntimeFirebaseConfig;
      if (data && typeof data === 'object') {
        runtime = data;
      }
    }
  } catch {
    // Fall back to build-time Vite env vars if backend config route is unreachable
  }

  const apiKey = (runtime.apiKey || import.meta.env.VITE_FIREBASE_API_KEY || '').trim();
  const projectId = (runtime.projectId || import.meta.env.VITE_FIREBASE_PROJECT_ID || '').trim();
  const rawAuthDomain = (
    runtime.authDomain ||
    import.meta.env.VITE_FIREBASE_AUTH_DOMAIN ||
    ''
  ).trim();
  const authDomain = (rawAuthDomain || (projectId ? `${projectId}.firebaseapp.com` : ''))
    .replace(/^https?:\/\//i, '')
    .replace(/\/.*$/, '');
  const storageBucket = (
    runtime.storageBucket ||
    import.meta.env.VITE_FIREBASE_STORAGE_BUCKET ||
    ''
  ).trim();
  const messagingSenderId = (
    runtime.messagingSenderId ||
    import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID ||
    ''
  ).trim();
  const appId = (runtime.appId || import.meta.env.VITE_FIREBASE_APP_ID || '').trim();
  const firestoreDatabaseId =
    (runtime.firestoreDatabaseId || import.meta.env.VITE_FIREBASE_DATABASE_ID || '').trim() ||
    '(default)';

  return {
    apiKey,
    authDomain,
    projectId,
    storageBucket,
    messagingSenderId,
    appId,
    firestoreDatabaseId,
  };
}

export async function initFirebase(): Promise<void> {
  if (initPromise) return initPromise;

  initPromise = (async () => {
    const {
      apiKey,
      authDomain,
      projectId,
      storageBucket,
      messagingSenderId,
      appId,
      firestoreDatabaseId,
    } = await loadFirebaseConfig();

    if (!apiKey || !projectId) {
      throw new Error(
        'Missing Firebase environment variables. Set VITE_FIREBASE_API_KEY and VITE_FIREBASE_PROJECT_ID in your deployment secrets or .env file.'
      );
    }

    app = initializeApp({
      apiKey,
      authDomain,
      projectId,
      storageBucket,
      messagingSenderId,
      appId,
    });
    try {
      db = initializeFirestore(
        app,
        { experimentalAutoDetectLongPolling: true },
        firestoreDatabaseId
      );
    } catch {
      db = getFirestore(app, firestoreDatabaseId);
    }
    auth = getAuth(app);

    void testConnection();
  })();

  return initPromise;
}

export async function getAuthHeaders(
  extra: Record<string, string> = {}
): Promise<Record<string, string>> {
  const user = auth?.currentUser;
  if (!user) return { ...extra };
  const token = await user.getIdToken();
  return {
    ...extra,
    Authorization: `Bearer ${token}`,
  };
}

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
      userId: auth?.currentUser?.uid,
      email: auth?.currentUser?.email,
      emailVerified: auth?.currentUser?.emailVerified,
      isAnonymous: auth?.currentUser?.isAnonymous,
      tenantId: auth?.currentUser?.tenantId,
      providerInfo:
        auth?.currentUser?.providerData?.map((provider) => ({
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

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
