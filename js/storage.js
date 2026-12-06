/* ==========================================================
   storage.js – profile + saved trips
   Always written to localStorage (works offline) and mirrored
   to Firestore users/{uid} when signed in.
   ========================================================== */

const Store = (function () {
  const USER_KEY = 'goall.user.v2';
  const TRIPS_KEY = 'goall.trips.v2';

  const read = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } };
  const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* full / blocked */ } };

  function cloudUser() {
    const c = window.GoALLCloud;
    return c && c.available && c.user ? c : null;
  }

  return {
    getUser() { return read(USER_KEY, null); },

    saveUser(user) {
      write(USER_KEY, user);
      const c = cloudUser();
      if (c) {
        c.db.collection('users').doc(c.user.uid)
          .set(Object.assign({}, user, { updatedAt: c.ts() }), { merge: true })
          .catch(e => console.warn('[GoALL] profile sync failed', e.code || e));
      }
    },

    async loadCloudProfile(uid) {
      const c = window.GoALLCloud;
      if (!c || !c.available) return null;
      try {
        const snap = await withTimeout(c.db.collection('users').doc(uid).get(), 6000);
        if (!snap.exists) return null;
        const data = snap.data();
        delete data.updatedAt;
        write(USER_KEY, data);
        // pull trips too
        const ts = await c.db.collection('users').doc(uid).collection('trips').orderBy('createdAt', 'desc').limit(20).get();
        const trips = []; ts.forEach(d => trips.push(d.data()));
        if (trips.length) write(TRIPS_KEY, trips);
        return data;
      } catch (e) { console.warn('[GoALL] could not load profile', e.code || e.message); return null; }
    },

    getTrips() { return read(TRIPS_KEY, []); },

    addTrip(trip) {
      const trips = this.getTrips().filter(t => t.id !== trip.id);
      trips.unshift(trip);
      write(TRIPS_KEY, trips.slice(0, 20));
      const c = cloudUser();
      if (c) c.db.collection('users').doc(c.user.uid).collection('trips').doc(trip.id).set(trip).catch(() => {});
    },

    clearTrips() { write(TRIPS_KEY, []); },

    clearLocal() {
      try { localStorage.removeItem(USER_KEY); localStorage.removeItem(TRIPS_KEY); } catch (e) { /* ignore */ }
    },

    /* Small key/value helper for settings like language before login */
    pref(key, value) {
      const k = 'goall.pref.' + key;
      if (value === undefined) return read(k, null);
      write(k, value);
    }
  };
})();
