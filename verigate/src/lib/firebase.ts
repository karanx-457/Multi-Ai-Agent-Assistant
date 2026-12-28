import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import { loadUserRole } from './roleAccess';

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const googleAuthProvider = new GoogleAuthProvider();

export const signInWithGoogle = () => signInWithPopup(auth, googleAuthProvider);
export const signInWithEmail = (email: string, password: string) =>
  signInWithEmailAndPassword(auth, email, password);

export interface SignUpProfile {
  firstName: string;
  lastName: string;
  nickname?: string;
}

export async function signUpWithEmail(
  email: string,
  password: string,
  profile?: SignUpProfile,
) {
  const credential = await createUserWithEmailAndPassword(auth, email, password);
  if (profile) {
    const fullName = `${profile.firstName.trim()} ${profile.lastName.trim()}`.trim();
    const nick = profile.nickname?.trim();
    const displayName = nick ? `${fullName} (${nick})` : fullName;
    if (displayName) {
      await updateProfile(credential.user, { displayName });
      await credential.user.reload();
      await credential.user.getIdToken(true);
    }
  }
  return credential;
}
export const logOut = () => signOut(auth);

export async function authFetch(input: string, init: RequestInit = {}): Promise<Response> {
  await auth.authStateReady();
  const user = auth.currentUser;
  if (!user) {
    throw new Error('User must be signed in.');
  }
  const token = await user.getIdToken();
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  headers.set('x-user-role', loadUserRole(user.uid));
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(input, { ...init, headers });
}
