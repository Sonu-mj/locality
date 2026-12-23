import { initializeApp } from 'firebase/app'
import { getAuth } from 'firebase/auth'
import { getFirestore } from 'firebase/firestore'
import { getStorage } from 'firebase/storage'

// Firebase web config is public client configuration (not a secret).
// Security is enforced by Firestore / Storage rules, not by hiding these values.
// Env vars override the connected Locality demo project defaults.
const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || 'AIzaSyDQRycSWcKICGsIaHTXcylWHqOrdkzcoh0',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'locality-26113.firebaseapp.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'locality-26113',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || 'locality-26113.firebasestorage.app',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '947971191807',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '1:947971191807:web:657f86b8961c946312edca',
}
export const firebaseConfigured = Boolean(config.apiKey && config.projectId && config.appId)
const app = firebaseConfigured ? initializeApp(config) : null
export const auth = app ? getAuth(app) : null
export const db = app ? getFirestore(app) : null
// Storage bucket is configured but uploads need Blaze on new projects; poster URL is the free fallback.
export const storage = app && config.storageBucket ? getStorage(app) : null
