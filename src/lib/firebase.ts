import { initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  getAuth,
  setPersistence,
  signInAnonymously,
  type User,
} from 'firebase/auth';
import { initializeFirestore } from 'firebase/firestore';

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
export const db = initializeFirestore(firebaseApp, {
  experimentalAutoDetectLongPolling: true,
});

let authInitPromise: Promise<User | null> | null = null;

/**
 * Ensures persistent Firebase Auth session so Firestore security rules
 * (request.auth != null) pass seamlessly across reloads.
 */
export function ensureFirebaseAuth(): Promise<User | null> {
  if (auth.currentUser) return Promise.resolve(auth.currentUser);
  if (authInitPromise) return authInitPromise;

  authInitPromise = (async () => {
    try {
      await setPersistence(auth, browserLocalPersistence);
      if (auth.currentUser) return auth.currentUser;
      const cred = await signInAnonymously(auth);
      return cred.user;
    } catch (err) {
      console.warn(
        '[Traditio Firebase] Não foi possível autenticar (ative "Anônimo" em Authentication → Sign-in method):',
        err,
      );
      authInitPromise = null;
      return null;
    }
  })();

  return authInitPromise;
}
