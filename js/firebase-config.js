/* ==========================================================
   firebase-config.js – shared by index.html, driver.html, admin.html
   A Firebase web config is not a secret; firestore.rules protect data.
   ========================================================== */

const FIREBASE_CONFIG = {
  apiKey: "AIzaSyA5yAafr9RNA61ANkYBOBksUcY1_8l53MA",
  authDomain: "goall-2b7fe.firebaseapp.com",
  projectId: "goall-2b7fe",
  storageBucket: "goall-2b7fe.firebasestorage.app",
  messagingSenderId: "277368427617",
  appId: "1:277368427617:web:fefb9574089b0817998620",
  measurementId: "G-BL5QSN5HWJ"
};

/* Optional – for real push notifications when the app is closed.
   Firebase console → Project settings → Cloud Messaging → Web Push certificates → Generate key pair. */
const FCM_VAPID_KEY = "";

window.GoALLCloud = (function () {
  const api = { available: false, user: undefined, status: 'offline', _subs: [] };

  api.onUser = function (fn) {
    api._subs.push(fn);
    if (api.user !== undefined) fn(api.user);
  };

  if (typeof firebase === 'undefined' || !FIREBASE_CONFIG.apiKey) {
    console.info('[GoALL] Firebase SDK not loaded – offline mode.');
    api.user = null;
    return api;
  }

  try {
    firebase.initializeApp(FIREBASE_CONFIG);
    api.fb = firebase;
    api.auth = firebase.auth();
    api.db = firebase.firestore();
    // Offline cache: reads work without signal, writes are queued
    api.db.enablePersistence({ synchronizeTabs: true }).catch(() => { /* another tab or unsupported */ });
    api.available = true;
    api.status = 'connecting';
    api.ts = () => firebase.firestore.FieldValue.serverTimestamp();
    api.auth.onAuthStateChanged(u => {
      api.user = u || null;
      api.status = u ? 'online' : 'signed-out';
      api._subs.forEach(fn => { try { fn(api.user); } catch (e) { console.error(e); } });
    });
  } catch (err) {
    console.warn('[GoALL] Firebase failed to start:', err);
    api.available = false;
    api.user = null;
  }
  return api;
})();
