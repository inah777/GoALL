/* ==========================================================
   accessibility.js – personalisation services
   voice (speechSynthesis), voice input (SpeechRecognition),
   distinct vibration patterns, visual toasts, system
   notifications, text size & contrast.
   ========================================================== */

const DEFAULT_SETTINGS = {
  voice: false,
  vibration: false,
  largeText: false,
  highContrast: false,
  preferAccessible: false,
  voiceMode: false,       // hands-free voice commands
  notifications: false,   // system notifications
  demoMode: false         // speeds up tracking when there's no live data (for testing)
};

const SETTINGS_ROWS = [
  { key: 'voice',            icon: 'i-volume',   title: 'setVoice',     desc: 'setVoiceD' },
  { key: 'voiceMode',        icon: 'i-mic',      title: 'setVoiceMode', desc: 'setVoiceModeD' },
  { key: 'vibration',        icon: 'i-vibrate',  title: 'setVib',       desc: 'setVibD' },
  { key: 'notifications',    icon: 'i-bell',     title: 'setNotif',     desc: 'setNotifD' },
  { key: 'largeText',        icon: 'i-text',     title: 'setLarge',     desc: 'setLargeD' },
  { key: 'highContrast',     icon: 'i-contrast', title: 'setContrast',  desc: 'setContrastD' },
  { key: 'preferAccessible', icon: 'i-wheel',    title: 'setStepFree',  desc: 'setStepFreeD' },
  { key: 'demoMode',         icon: 'i-clock',    title: 'setDemo',      desc: 'setDemoD' }
];

/* Each alert type has its own rhythm so it can be recognised by touch alone */
const VIBES = {
  confirm:    { pattern: [80],                          name: 'vibConfirm' },
  arriving:   { pattern: [300, 150, 300, 150, 300],     name: 'vibArriving' },
  nextStop:   { pattern: [100, 60, 100, 60, 100],       name: 'vibNextStop' },
  disruption: { pattern: [700, 200, 700],               name: 'vibDisruption' },
  arrived:    { pattern: [200, 100, 200, 100, 600],     name: 'vibArrived' },
  error:      { pattern: [50, 50, 50, 50, 50, 50, 50],  name: 'vibError' }
};

const A11y = {
  settings: { ...DEFAULT_SETTINGS },

  apply(settings) {
    this.settings = { ...DEFAULT_SETTINGS, ...(settings || {}) };
    const root = document.documentElement;
    root.classList.toggle('large-text', !!this.settings.largeText);
    root.classList.toggle('high-contrast', !!this.settings.highContrast);
    const fab = document.getElementById('voiceFab');
    if (fab) fab.hidden = !this.settings.voiceMode;
    document.body.classList.toggle('voice-on', !!this.settings.voiceMode);
  },

  recommend(needs) {
    const s = { ...DEFAULT_SETTINGS };
    if (needs.includes('visual'))    { s.voice = true; s.voiceMode = true; s.largeText = true; s.highContrast = true; s.vibration = true; }
    if (needs.includes('hearing'))   { s.vibration = true; s.notifications = true; }
    if (needs.includes('mobility'))  { s.preferAccessible = true; }
    if (needs.includes('cognitive')) { s.voice = true; s.largeText = true; }
    return s;
  },

  speechLang() {
    const l = I18n.lang;
    return l === 'fr' || l === 'mfe' ? 'fr-FR' : 'en-GB';   // no Kreol voice exists in browsers yet
  },

  speak(text, force) {
    if (!(this.settings.voice || this.settings.voiceMode || force)) return;
    if (!('speechSynthesis' in window) || !text) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = this.speechLang();
    u.rate = 1;
    window.speechSynthesis.speak(u);
    return u;
  },

  vibrate(type, force) {
    if (!(this.settings.vibration || force)) return;
    const v = VIBES[type] || VIBES.confirm;
    if (navigator.vibrate) navigator.vibrate(v.pattern);
  },

  /* Screen-reader-only announcement */
  announce(text) {
    const el = document.getElementById('srLive');
    if (!el) return;
    el.textContent = '';
    setTimeout(() => { el.textContent = text; }, 50);
  },

  toast(message, type) {
    const region = document.getElementById('toasts');
    if (!region) return;
    const el = document.createElement('div');
    el.className = 'toast ' + (type || '');
    const icon = type === 'alert' ? 'i-bell' : type === 'ok' ? 'i-check' : 'i-info';
    el.innerHTML = '<svg><use href="#' + icon + '"/></svg><span></span>';
    el.querySelector('span').textContent = message;
    region.appendChild(el);
    while (region.children.length > 2) region.firstChild.remove();
    setTimeout(() => el.remove(), 3800);
  },

  /* toast + voice + vibration (+ system notification if enabled and the page is hidden) */
  notify(message, opts) {
    const o = Object.assign({ type: '', vibe: 'confirm', system: false, title: 'GoALL' }, opts || {});
    this.toast(message, o.type);
    this.speak(message);
    this.vibrate(o.vibe);
    if (o.system) this.systemNotify(o.title, message, o.vibe);
  },

  async systemNotify(title, body, tag) {
    if (!this.settings.notifications || !('Notification' in window) || Notification.permission !== 'granted') return;
    try {
      const reg = navigator.serviceWorker && await navigator.serviceWorker.getRegistration();
      const opts = { body, tag: tag || 'goall', icon: 'assets/logo.svg', badge: 'assets/logo.svg', vibrate: (VIBES[tag] || VIBES.confirm).pattern };
      if (reg) reg.showNotification(title, opts); else new Notification(title, opts);
    } catch (e) { /* ignore */ }
  },

  async requestNotifications() {
    if (!('Notification' in window)) return 'unsupported';
    if (Notification.permission === 'granted') return 'granted';
    return Notification.requestPermission();
  },

  /* Voice input; returns false if unsupported */
  listen(onResult, onEnd) {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return false;
    const rec = new SR();
    rec.lang = this.speechLang();
    rec.interimResults = false;
    rec.maxAlternatives = 3;
    rec.onresult = e => onResult(Array.from(e.results[0]).map(a => a.transcript));
    rec.onerror = ev => onEnd && onEnd(ev.error || true);
    rec.onend = () => onEnd && onEnd(false);
    try { rec.start(); } catch (e) { return false; }
    return rec;
  }
};
