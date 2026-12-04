/* ==========================================================
   storage.js – one place for saving/loading data.
   Local first (localStorage), then mirrored to Firebase
   when GoALLCloud.ready is true.
   ========================================================== */

const Store = (function () {
  const USER_KEY = 'goall.user.v1';
  const TRIPS_KEY = 'goall.trips.v1';

  function read(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
      return fallback; // private mode / corrupted JSON
    }
  }

  function write(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* storage full or blocked */ }
  }

  // Fire-and-forget cloud call; never blocks the UI.
  function cloud(method, payload) {
    const c = window.GoALLCloud;
    if (c && c.ready && typeof c[method] === 'function') {
      c[method](payload).catch(err => console.warn('[GoALL] cloud ' + method + ' failed', err));
    }
  }

  return {
    getUser() { return read(USER_KEY, null); },

    saveUser(user) {
      write(USER_KEY, user);
      cloud('saveUser', user);
    },

    getTrips() { return read(TRIPS_KEY, []); },

    addTrip(trip) {
      const trips = this.getTrips().filter(t => t.id !== trip.id);
      trips.unshift(trip);
      write(TRIPS_KEY, trips.slice(0, 20));
      cloud('saveTrip', trip);
    },

    clearTrips() { write(TRIPS_KEY, []); },

    resetAll() {
      cloud('deleteUser');
      try {
        localStorage.removeItem(USER_KEY);
        localStorage.removeItem(TRIPS_KEY);
      } catch (e) { /* ignore */ }
    }
  };
})();
