/* ==========================================================
   accessibility.js – personalisation services
   - applies Larger Text / High Contrast to <html>
   - voice guidance (Web Speech API: speechSynthesis)
   - vibration alerts (Vibration API – Android browsers)
   - visual notifications (toasts) – always on
   - voice input (SpeechRecognition – Chrome / Edge)
   ========================================================== */

const DEFAULT_SETTINGS = {
  voice: false,
  vibration: false,
  largeText: false,
  highContrast: false,
  preferAccessible: false
};

/* Settings rows shown on the Personalise screen and on Profile. */
const SETTINGS_ROWS = [
  { key: 'voice',            icon: 'i-volume',   title: 'Voice Guidance',      desc: 'Audio announcements and navigation' },
  { key: 'vibration',        icon: 'i-vibrate',  title: 'Vibration Alerts',    desc: 'For notifications and vehicle arrival' },
  { key: 'largeText',        icon: 'i-text',     title: 'Larger Text',         desc: 'Improved visibility and readability' },
  { key: 'highContrast',     icon: 'i-contrast', title: 'High Contrast',       desc: 'Stronger colours and borders' },
  { key: 'preferAccessible', icon: 'i-wheel',    title: 'Step-free Routes First', desc: 'Show wheelchair-accessible options first' }
];

const A11y = {
  settings: { ...DEFAULT_SETTINGS },

  /* Apply a settings object to the page. */
  apply(settings) {
    this.settings = { ...DEFAULT_SETTINGS, ...(settings || {}) };
    const root = document.documentElement;
    root.classList.toggle('large-text', !!this.settings.largeText);
    root.classList.toggle('high-contrast', !!this.settings.highContrast);
  },

  /* Suggested defaults from the needs a user selected. */
  recommend(needs) {
    const s = { ...DEFAULT_SETTINGS };
    if (needs.includes('visual'))    { s.voice = true; s.largeText = true; s.highContrast = true; }
    if (needs.includes('hearing'))   { s.vibration = true; }
    if (needs.includes('mobility'))  { s.preferAccessible = true; }
    if (needs.includes('cognitive')) { s.voice = true; s.largeText = true; }
    return s;
  },

  /* Speak text if voice guidance is on (or force = true for previews). */
  speak(text, force) {
    if (!(this.settings.voice || force)) return;
    if (!('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'en-GB';
    u.rate = 1;
    window.speechSynthesis.speak(u);
  },

  vibrate(pattern, force) {
    if (!(this.settings.vibration || force)) return;
    if (navigator.vibrate) navigator.vibrate(pattern || 150);
  },

  /* Visual toast – always shown (benefits deaf / hard of hearing users). */
  toast(message, type) {
    const region = document.getElementById('toasts');
    if (!region) return;
    const el = document.createElement('div');
    el.className = 'toast ' + (type || '');
    if (type === 'alert' && this.settings.vibration === false) el.classList.add('flash');
    const icon = type === 'alert' ? 'i-bell' : type === 'ok' ? 'i-check' : 'i-info';
    el.innerHTML = '<svg><use href="#' + icon + '"/></svg><span></span>';
    el.querySelector('span').textContent = message;
    region.appendChild(el);
    setTimeout(() => el.remove(), 3800);
  },

  /* One call = visual + audio + haptic, each respecting the user's settings. */
  notify(message, type) {
    this.toast(message, type);
    this.speak(message);
    this.vibrate(type === 'alert' ? [200, 100, 200] : 120);
  },

  /* Voice input. Returns false if the browser doesn't support it. */
  listen(onResult, onEnd) {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return false;
    const rec = new SR();
    rec.lang = 'en-GB';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = e => onResult(e.results[0][0].transcript);
    rec.onerror = () => onEnd && onEnd(true);
    rec.onend = () => onEnd && onEnd(false);
    rec.start();
    return true;
  }
};
