import { initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  getAuth,
  setPersistence,
  signInAnonymously,
  type User,
} from 'firebase/auth';
import { getFirestore, initializeFirestore, type Firestore } from 'firebase/firestore';

const firebaseConfig = {
  apiKey: 'AIzaSyCmDlMTpfc33vBGBN_kHrHSWTn8Xsv-Hsk',
  authDomain: 'traditio-c72ce.firebaseapp.com',
  databaseURL: 'https://traditio-c72ce-default-rtdb.firebaseio.com',
  projectId: 'traditio-c72ce',
  storageBucket: 'traditio-c72ce.firebasestorage.app',
  messagingSenderId: '163169405036',
  appId: '1:163169405036:web:1e19540ac5d59e179d3049',
};

export const firebaseApp = initializeApp(firebaseConfig);
export const auth = getAuth(firebaseApp);

function createFirestoreInstance(): Firestore {
  try {
    return initializeFirestore(firebaseApp, {
      experimentalAutoDetectLongPolling: true,
    });
  } catch {
    // Fallback if already initialized (e.g. Vite HMR reload)
    return getFirestore(firebaseApp);
  }
}

export const db = createFirestoreInstance();

let authInitPromise: Promise<User | null> | null = null;
let lastAuthError: string | null = null;

export function getLastFirebaseAuthError(): string | null {
  return lastAuthError;
}

/**
 * Ensures Firebase Auth anonymous session so Firestore security rules
 * (request.auth != null) pass seamlessly across reloads and mobile browsers.
 */
export function ensureFirebaseAuth(): Promise<User | null> {
  if (auth.currentUser) {
    lastAuthError = null;
    return Promise.resolve(auth.currentUser);
  }
  if (authInitPromise) return authInitPromise;

  authInitPromise = (async () => {
    try {
      await auth.authStateReady();
      if (auth.currentUser) {
        lastAuthError = null;
        return auth.currentUser;
      }
    } catch {
      // Continue to explicit anonymous sign-in
    }

    try {
      await setPersistence(auth, browserLocalPersistence);
    } catch {
      // Persistence may fail in private mode or restricted storage; still sign in in-memory
    }

    try {
      if (auth.currentUser) {
        lastAuthError = null;
        return auth.currentUser;
      }
      const cred = await signInAnonymously(auth);
      lastAuthError = null;
      return cred.user;
    } catch (err) {
      const code =
        err && typeof err === 'object' && 'code' in err
          ? String((err as { code?: unknown }).code)
          : String(err);
      lastAuthError = code;
      console.warn(
        `[Traditio Firebase] Falha na autenticação anônima (${code}):`,
        err,
      );
      authInitPromise = null;
      return null;
    }
  })();

  return authInitPromise;
}
