/* ==========================================================
   firebase-config.js
   ----------------------------------------------------------
   HOW TO ENABLE FIREBASE
   1. Firebase console → Project settings → Your apps → Web app
      → copy the config object into FIREBASE_CONFIG below.
   2. Build → Authentication → Sign-in method → enable "Anonymous".
   3. Build → Firestore Database → create database.
   4. In index.html, uncomment the three Firebase <script> tags.

   Until then the app runs fully offline on localStorage.
   NOTE: a Firebase web config is NOT a secret – it is safe in a
   public GitHub repo. Your Firestore *rules* protect the data.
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

/* Small wrapper so the rest of the app never talks to Firebase directly.
   storage.js calls GoALLCloud.saveUser / saveTrip if ready === true. */
window.GoALLCloud = (function () {
  const api = { ready: false, status: 'Offline mode – data saved on this device only.' };

  if (!FIREBASE_CONFIG.apiKey || typeof firebase === 'undefined') {
    console.info('[GoALL] Firebase not configured – using localStorage only.');
    return api;
  }

  try {
    firebase.initializeApp(FIREBASE_CONFIG);
    const auth = firebase.auth();
    const db = firebase.firestore();

    // Anonymous sign-in gives each device a uid we can store data under.
    // Errors are caught here so the app keeps working offline.
    const uidReady = auth.signInAnonymously()
      .then(cred => {
        api.status = 'Synced with GoALL cloud.';
        return cred.user.uid;
      })
      .catch(err => {
        api.ready = false;
        api.status = 'Cloud sync unavailable (' + (err.code || err.message) + '). Data saved on this device.';
        console.warn('[GoALL] Firebase sign-in failed:', err.code, err.message);
        if (err.code === 'auth/admin-restricted-operation') {
          console.warn('[GoALL] Fix: Firebase console → Authentication → Sign-in method → enable Anonymous.');
        }
        throw err;
      });
    uidReady.catch(() => {}); // prevent "Uncaught (in promise)"

    api.ready = true;
    api.status = 'Connecting to GoALL cloud…';

    api.saveUser = async function (user) {
      const uid = await uidReady;
      await db.collection('users').doc(uid).set(
        { ...user, updatedAt: firebase.firestore.FieldValue.serverTimestamp() },
        { merge: true }
      );
    };

    api.saveTrip = async function (trip) {
      const uid = await uidReady;
      await db.collection('users').doc(uid).collection('trips').doc(trip.id).set(trip);
    };

    api.deleteUser = async function () {
      const uid = await uidReady;
      await db.collection('users').doc(uid).delete();
    };
  } catch (err) {
    console.warn('[GoALL] Firebase failed to start:', err);
    api.ready = false;
  }

  return api;
})();
