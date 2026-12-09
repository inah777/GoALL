/* ==========================================================
   app.js – screens, navigation and UI for the passenger app
   ========================================================== */

(function () {
  'use strict';

  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
  const icon = (id, cls) => `<svg${cls ? ` class="${cls}"` : ''}><use href="#${id}"/></svg>`;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const sName = id => (id === '__origin' ? t('myLocation') : Network.stopName(id));
  const modeIcon = m => ({ metro: 'i-metro', bus: 'i-bus', van: 'i-van', walk: 'i-walk' }[m] || 'i-bus');
  const mins = m => Math.max(0, Math.round(m));

  const MAIN = ['home', 'nearby', 'plan', 'routes', 'details', 'stop', 'tracking', 'alerts', 'tickets', 'profile', 'feedback'];
  const NAV_FOR = { home: 'home', nearby: 'home', alerts: 'home', plan: 'plan', routes: 'plan', details: 'plan', stop: 'plan', tracking: 'plan', tickets: 'tickets', profile: 'profile', feedback: 'profile' };

  const state = {
    current: 'splash', history: [],
    user: null, draft: null,
    plan: Object.assign({ from: 'm-curepipe', to: 'm-place-darmes', mode: 'all', when: 'now', time: '' }, Store.pref('lastPlan') || {}),
    results: [], tab: 'fastest', selected: null, stopId: null,
    myPos: null, banned: []
  };

  /* ================= ROUTER ================= */
  function go(id, opts = {}) {
    const next = document.getElementById(id);
    if (!next) return;
    if (id === state.current) { if (renders[id]) renders[id](); return; }
    if (state.current === 'tracking' && id !== 'tracking') Tracker.pause();
    if (!opts.back && !opts.replace && state.current && state.current !== 'splash') state.history.push(state.current);
    if (opts.clearHistory) state.history = [];
    const prev = document.getElementById(state.current);
    if (prev) prev.classList.remove('active');
    next.classList.add('active');
    next.scrollTop = 0;
    state.current = id;

    const nav = $('#bottomNav');
    nav.hidden = !MAIN.includes(id);
    $$('button', nav).forEach(b => b.dataset.nav === NAV_FOR[id] ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
    $('#voiceFab').hidden = !(A11y.settings.voiceMode && MAIN.includes(id));

    if (renders[id]) renders[id](opts);
    const h = $('.screen-title', next);
    if (h) h.focus({ preventScroll: true });
    if (id !== 'splash') A11y.speak(h ? h.textContent : '');
  }
  function back() {
    const prev = state.history.pop();
    go(prev || (state.user ? 'home' : 'welcome'), { back: true });
  }

  document.addEventListener('click', e => {
    const g = e.target.closest('[data-go]');
    if (g) { e.preventDefault(); go(g.dataset.go); return; }
    if (e.target.closest('[data-back]')) { back(); return; }
    const n = e.target.closest('[data-nav]');
    if (n) go(n.dataset.nav, { clearHistory: true });
    const pw = e.target.closest('[data-pw]');
    if (pw) {
      const inp = document.getElementById(pw.dataset.pw);
      const show = inp.type === 'password';
      inp.type = show ? 'text' : 'password';
      pw.textContent = show ? t('hide') : t('show');
    }
  });

  const renders = {};

  /* ================= LANGUAGE ================= */
  $$('.lang-select').forEach(sel => sel.addEventListener('change', () => {
    I18n.set(sel.value);
    $$('.lang-select').forEach(s => { s.value = sel.value; });
    if (state.user) { state.user.lang = sel.value; Store.saveUser(state.user); }
    if (renders[state.current]) renders[state.current]();
    A11y.speak(t('langChanged'), true);
  }));

  /* ================= WELCOME ================= */
  const slides = $('#slides');
  slides.addEventListener('scroll', () => {
    const i = Math.round(slides.scrollLeft / slides.clientWidth);
    $$('#dots .dot').forEach((d, k) => { d.classList.toggle('active', k === i); d.setAttribute('aria-selected', k === i ? 'true' : 'false'); });
  }, { passive: true });
  $$('#dots .dot').forEach((d, i) => d.addEventListener('click', () => slides.scrollTo({ left: i * slides.clientWidth, behavior: 'smooth' })));
  slides.addEventListener('keydown', e => {
    if (e.key === 'ArrowRight') slides.scrollBy({ left: slides.clientWidth, behavior: 'smooth' });
    if (e.key === 'ArrowLeft') slides.scrollBy({ left: -slides.clientWidth, behavior: 'smooth' });
  });

  $('#guestBtn').addEventListener('click', async () => {
    const btn = $('#guestBtn');
    btn.disabled = true;
    try { await Auth.guest(); } catch (e) { console.warn(e); A11y.toast(Auth.message(e), 'alert'); }
    btn.disabled = false;
    state.draft = newDraft();
    go('setup-profile');
  });

  /* ================= SIGN UP / LOG IN ================= */
  function fieldErr(id, msg) {
    const el = $('#' + id + 'Err'); if (el) el.textContent = msg || '';
    const inp = $('#' + id); if (inp) { inp.setAttribute('aria-invalid', msg ? 'true' : 'false'); inp.closest('.input-wrap').classList.toggle('invalid', !!msg); }
    return !msg;
  }
  const emailOk = e => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

  $('#signupForm').addEventListener('submit', async e => {
    e.preventDefault();
    const name = $('#suName').value.trim(), email = $('#suEmail').value.trim(), pw = $('#suPass').value;
    const ok = [fieldErr('suName', name.length < 2 ? t('errName') : ''), fieldErr('suEmail', emailOk(email) ? '' : t('errEmail')), fieldErr('suPass', pw.length < 6 ? t('errWeakPw') : '')];
    $('#signupErr').textContent = '';
    if (ok.includes(false)) { A11y.vibrate('error'); $('#signupForm [aria-invalid="true"]').focus(); return; }
    const btn = e.submitter; btn.disabled = true;
    try {
      await Auth.signUp(name, email, pw);
      state.draft = newDraft({ name, email });
      A11y.notify(t('accountCreated'), { type: 'ok' });
      go('setup-disability');
    } catch (err) { $('#signupErr').textContent = Auth.message(err); A11y.vibrate('error'); }
    btn.disabled = false;
  });

  $$('#loginTabs [data-ltab]').forEach(b => b.addEventListener('click', () => {
    $$('#loginTabs [data-ltab]').forEach(x => x.setAttribute('aria-selected', x === b ? 'true' : 'false'));
    $('#loginEmail').hidden = b.dataset.ltab !== 'email';
    $('#loginPhone').hidden = b.dataset.ltab !== 'phone';
  }));

  async function afterLogin(user) {
    const profile = await Store.loadCloudProfile(user.uid);
    if (profile && profile.settings) {
      state.user = profile;
      A11y.apply(profile.settings);
      if (profile.lang) { I18n.set(profile.lang); $$('.lang-select').forEach(s => { s.value = profile.lang; }); }
      A11y.notify(t('welcomeBack', { name: firstName() }), { type: 'ok' });
      go('home', { clearHistory: true });
    } else {
      state.draft = newDraft({ name: user.displayName || '', email: user.email || '', phone: user.phoneNumber || '' });
      go(state.draft.name ? 'setup-disability' : 'setup-profile');
    }
  }

  $('#loginEmail').addEventListener('submit', async e => {
    e.preventDefault();
    const email = $('#liEmail').value.trim(), pw = $('#liPass').value;
    $('#loginErr').textContent = '';
    if (!emailOk(email) || !pw) { $('#loginErr').textContent = t('errLogin'); return; }
    const btn = e.submitter; btn.disabled = true;
    try { const u = await Auth.logIn(email, pw); await afterLogin(u); }
    catch (err) { $('#loginErr').textContent = Auth.message(err); A11y.vibrate('error'); }
    btn.disabled = false;
  });

  $('#forgotBtn').addEventListener('click', async () => {
    const email = $('#liEmail').value.trim();
    if (!emailOk(email)) { $('#loginErr').textContent = t('enterEmailFirst'); $('#liEmail').focus(); return; }
    try { await Auth.resetPassword(email); A11y.notify(t('resetSent'), { type: 'ok' }); }
    catch (err) { $('#loginErr').textContent = Auth.message(err); }
  });

  $('#loginPhone').addEventListener('submit', async e => {
    e.preventDefault();
    const btn = $('#phoneBtn'); btn.disabled = true;
    $('#phoneErr').textContent = '';
    try {
      if ($('#phCodeWrap').hidden) {
        const num = await Auth.sendCode($('#phNum').value, 'recaptcha');
        $('#phCodeWrap').hidden = false; btn.textContent = t('verify');
        A11y.notify(t('codeSent', { num }), { type: 'ok' });
        $('#phCode').focus();
      } else {
        const u = await Auth.confirmCode($('#phCode').value.trim());
        await afterLogin(u);
      }
    } catch (err) { $('#phoneErr').textContent = Auth.message(err); A11y.vibrate('error'); }
    btn.disabled = false;
  });

  /* ================= SETUP ================= */
  function newDraft(base) {
    return Object.assign({ name: '', email: '', phone: '', hasDisability: null, disabilities: [], otherNeed: '', settings: { ...DEFAULT_SETTINGS }, settingsTouched: false }, base ? JSON.parse(JSON.stringify(base)) : {});
  }

  renders['setup-profile'] = () => { if (!state.draft) state.draft = newDraft(); $('#fName').value = state.draft.name || ''; };
  $('#profileForm').addEventListener('submit', e => {
    e.preventDefault();
    const name = $('#fName').value.trim();
    if (!fieldErr('fName', name.length < 2 ? t('errName') : '')) { $('#fName').focus(); return; }
    state.draft.name = name;
    go('setup-disability');
  });

  renders['setup-disability'] = () => {
    if (!state.draft) state.draft = newDraft();
    $('#disErr').textContent = '';
    $$('input[name="hasDis"]').forEach(r => { r.checked = r.value === state.draft.hasDisability; });
  };
  $('#disNext').addEventListener('click', () => {
    const p = $('input[name="hasDis"]:checked');
    if (!p) { $('#disErr').textContent = t('chooseOption'); return; }
    state.draft.hasDisability = p.value;
    if (p.value === 'yes') go('setup-types');
    else { state.draft.disabilities = []; go('setup-personalise'); }
  });

  renders['setup-types'] = () => {
    $('#typesErr').textContent = '';
    $$('input[name="dis"]').forEach(c => { c.checked = state.draft.disabilities.includes(c.value); });
    $('#otherNeed').value = state.draft.otherNeed || '';
    $('#otherWrap').hidden = !$('#disOther').checked;
  };
  $('#disOther').addEventListener('change', e => { $('#otherWrap').hidden = !e.target.checked; });
  $('#typesNext').addEventListener('click', () => {
    const chosen = $$('input[name="dis"]:checked').map(c => c.value);
    if (!chosen.length) { $('#typesErr').textContent = t('chooseOne'); return; }
    if (chosen.join() !== state.draft.disabilities.join()) state.draft.settingsTouched = false;
    state.draft.disabilities = chosen;
    state.draft.otherNeed = chosen.includes('other') ? $('#otherNeed').value.trim() : '';
    go('setup-personalise');
  });

  function renderSettingsList(box, settings, onChange) {
    box.innerHTML = SETTINGS_ROWS.map(r => `
      <label class="setting">
        <span class="ci">${icon(r.icon)}</span>
        <span class="ct"><strong>${t(r.title)}</strong><small>${t(r.desc)}</small></span>
        <input type="checkbox" class="switch" role="switch" data-setting="${r.key}" ${settings[r.key] ? 'checked' : ''} aria-label="${esc(t(r.title))}">
      </label>`).join('');
    $$('input[data-setting]', box).forEach(inp => inp.addEventListener('change', async () => {
      const k = inp.dataset.setting;
      settings[k] = inp.checked;
      if (k === 'notifications' && inp.checked) {
        const p = await A11y.requestNotifications();
        if (p !== 'granted') { settings[k] = false; inp.checked = false; A11y.toast(t('notifDenied'), 'alert'); }
        else Alerts.registerPush(settings);
      }
      A11y.apply(settings);
      if (k === 'voice' && inp.checked) A11y.speak(t('voiceOn'), true);
      if (k === 'vibration' && inp.checked) A11y.vibrate('confirm', true);
      if (k === 'voiceMode') { Voice.setHandsFree(inp.checked); if (inp.checked) A11y.speak(t('voiceModeOn'), true); }
      onChange && onChange(settings);
    }));
  }

  renders['setup-personalise'] = () => {
    const d = state.draft;
    if (!d.settingsTouched) d.settings = A11y.recommend(d.disabilities);
    $('#recoNote').textContent = d.disabilities.length ? t('recoOn') : t('recoOff');
    A11y.apply(d.settings);
    renderSettingsList($('#setupSettings'), d.settings, () => { d.settingsTouched = true; });
  };

  $('#finishSetup').addEventListener('click', () => {
    const d = state.draft;
    state.user = {
      name: d.name, email: d.email || '', phone: d.phone || '',
      hasDisability: d.hasDisability, disabilities: d.disabilities, otherNeed: d.otherNeed,
      settings: d.settings, lang: I18n.lang,
      createdAt: (state.user && state.user.createdAt) || new Date().toISOString()
    };
    Store.saveUser(state.user);
    A11y.apply(state.user.settings);
    go('setup-done');
  });
  renders['setup-done'] = () => {
    const on = SETTINGS_ROWS.filter(r => state.user.settings[r.key]).map(r => t(r.title));
    $('#doneSummary').innerHTML = (on.length ? on : [t('standard')]).map(x => `<li>${esc(x)}</li>`).join('');
    A11y.vibrate('arrived');
  };
  $('#startApp').addEventListener('click', () => { state.draft = null; go('home', { clearHistory: true }); });

  /* ================= HOME ================= */
  const firstName = () => ((state.user && state.user.name) || t('traveller')).split(' ')[0];
  function greeting() { const h = Math.floor(Clock.nowMin() / 60); return h < 12 ? t('goodMorning') : h < 18 ? t('goodAfternoon') : t('goodEvening'); }

  renders.home = () => {
    if (!state.user) return;
    $('#greeting').textContent = greeting();
    $('#homeName').textContent = firstName();
    $('#avatarBtn').textContent = firstName().charAt(0).toUpperCase();
    $('#homeTo').value = '';
    renderNetBanner();
    renderAlertsSummary();
    const h = Math.floor(Clock.nowMin() / 60);
    $('#home .hero').classList.toggle('is-night', h < 6 || h >= 18);
    renderWeather();
    setTimeout(renderHomeMap, 30);
    const trips = Store.getTrips().slice(0, 3);
    $('#recentTrips').innerHTML = trips.length ? trips.map(tr => `
      <button class="card trip-mini" data-repeat="${esc(tr.id)}">
        <span class="mode-ic">${icon(modeIcon((tr.modes || [])[0]))}</span>
        <span class="grow"><strong>${esc(tr.originName)} → ${esc(sName(tr.dest))}</strong><br><span class="sub">${esc(tr.title)} · ${tr.duration} min</span></span>${icon('i-chev')}
      </button>`).join('') : `<div class="empty-dodo"><span data-dodo="idle"></span><p class="sub">${t('noTripsYet')}</p></div>`;
    Dodo.fill($('#recentTrips'));
    $$('#recentTrips [data-repeat]').forEach(b => b.addEventListener('click', () => {
      const tr = Store.getTrips().find(x => x.id === b.dataset.repeat);
      if (!tr) return;
      state.plan.from = tr.origin === '__origin' ? '__me' : tr.origin; state.plan.to = tr.dest; state.plan.when = 'now';
      runSearch();
    }));
  };

  function renderNetBanner() {
    const el = $('#netBanner');
    const off = !navigator.onLine;
    const cloudDown = !(window.GoALLCloud && GoALLCloud.available);
    el.hidden = !(off || cloudDown);
    el.innerHTML = icon('i-offline') + '<span>' + esc(off ? t('offlineBanner') : t('cloudDown')) + '</span>';
  }

  function renderAlertsSummary() {
    const list = Alerts.list;
    const badge = $('#alertBadge');
    badge.textContent = list.length || '';
    badge.hidden = !list.length;
    const cy = Alerts.cyclone();
    const cb = $('#cycloneBanner');
    cb.hidden = !cy;
    if (cy) cb.innerHTML = `${icon('i-cyclone')}<div><strong>${esc(cy.title || t('cycloneWarning'))}${cy.cycloneClass ? ' – ' + t('cycloneClass', { n: cy.cycloneClass }) : ''}</strong><p>${esc(cy.body || '')}</p><a href="http://metservice.intnet.mu/" target="_blank" rel="noopener">${t('mmsLink')}</a></div>`;
    const top = list.find(a => a.type !== 'cyclone');
    const strip = $('#homeAlert');
    strip.hidden = !top;
    if (top) { strip.innerHTML = `${icon('i-alert')}<div><strong>${esc(top.title)}</strong><br>${esc(top.body || '')}</div>`; strip.onclick = () => go('alerts'); }
  }

  const WX_ICON = { clear: 'i-sun', partly: 'i-sun', cloudy: 'i-cloud', fog: 'i-cloud', rain: 'i-rain', storm: 'i-storm', windy: 'i-wind' };
  function wxTip(w) {
    if (w.warnings.includes('wStorm') || w.cond === 'storm') return t('tipStorm');
    if (w.warnings.includes('wHeavyRain')) return t('tipHeavyRain');
    if (w.cond === 'rain' || w.maxProb >= 60) return t('tipRain');
    if (w.warnings.includes('wStrongWind') || w.cond === 'windy') return t('tipWind');
    if (w.temp >= 30) return t('tipHot');
    return t('tipNice');
  }
  async function renderWeather() {
    const card = $('#weatherCard');
    const p = state.myPos || { lat: -20.26, lng: 57.48 };
    const w = Alerts.weather || await Alerts.fetchWeather(p.lat, p.lng);
    if (!w || state.current !== 'home') { card.hidden = !w; return; }
    card.hidden = false;
    const night = !w.isDay;
    const place = state.myPos ? t('nearYou') : 'Moka · Rose Hill';
    const dodoExtra = w.cond === 'rain' || w.cond === 'storm' ? 'umbrella' : (w.cond === 'clear' && !night ? 'sun' : '');
    card.className = `wx wx-${w.cond} ${night ? 'wx-night' : 'wx-day'}${w.warnings.length ? ' wx-warn' : ''}`;
    card.innerHTML = `
      <div class="wx-sky" aria-hidden="true">
        <span class="wx-sun"></span><span class="wx-moon"></span>
        <span class="wx-cloud c1"></span><span class="wx-cloud c2"></span>
        <span class="wx-rain">${'<i></i>'.repeat(14)}</span>
        <span class="wx-wind"><i></i><i></i><i></i></span>
        <span class="wx-flash"></span>
      </div>
      <div class="wx-main">
        <div class="wx-now">
          <span class="wx-temp">${Math.round(w.temp)}°</span>
          <span class="wx-desc"><strong>${t('wx_' + w.cond)}</strong><small>${esc(place)} · ${t('feels')} ${Math.round(w.feels ?? w.temp)}°</small></span>
        </div>
        <span class="wx-dodo" data-dodo="${w.cond === 'rain' || w.cond === 'storm' ? 'idle' : 'wave'}" data-dodo-extra="${dodoExtra}"></span>
      </div>
      ${w.warnings.length ? `<div class="wx-warnings">${w.warnings.map(k => `<span>${icon('i-alert')}${t(k)}</span>`).join('')}</div>` : ''}
      <p class="wx-tip">${icon('i-info')}${wxTip(w)}</p>
      <ol class="wx-hours" aria-label="${t('nextHours')}">${(w.hours || []).map(h => `
        <li><span>${h.time}</span>${icon(h.isDay ? (WX_ICON[h.cond] || 'i-sun') : (h.cond === 'clear' || h.cond === 'partly' ? 'i-moon' : (WX_ICON[h.cond] || 'i-cloud')))}<b>${Math.round(h.temp)}°</b><small>${h.prob != null ? h.prob + '%' : ''}</small></li>`).join('')}</ol>
      <p class="wx-src">${t('weatherSource')} · ${t('gusts')} ${Math.round(w.gusts)} km/h</p>`;
    Dodo.fill(card);
  }

  /* ---------- Home "Around you" map ---------- */
  let homeMap = null;
  function renderHomeMap() {
    if (!homeMap) homeMap = MapView.create($('#homeMap'), { interactive: true, label: t('aroundYou') });
    const near = state.myPos ? Network.nearestStops(state.myPos, 2500, 6) : [];
    const TOWNS = ['m-place-darmes', 'm-rose-hill', 'm-curepipe', 'b-grand-baie', 'b-mahebourg', 'b-flacq', 'b-flic-en-flac', 'b-souillac'];
    const layers = near.length
      ? near.map(n => ({ type: 'stop', p: Network.stops[n.id], label: Network.stopName(n.id), showLabel: true, color: '#FACC15' }))
      : TOWNS.filter(id => Network.stops[id]).map(id => ({ type: 'stop', p: Network.stops[id], label: Network.stops[id].town, showLabel: true, color: '#FACC15' }));
    const fit = state.myPos ? [state.myPos].concat(near.map(n => Network.stops[n.id])) : null;
    homeMap.draw(layers, fit && fit.length > 1 ? fit : null);
    if (state.myPos) homeMap.marker('me', state.myPos, 'me', 'i-user');
    updateHomeVehicles();
  }
  function updateHomeVehicles() {
    if (!homeMap) return;
    Object.keys(homeMap.markers).filter(id => id.startsWith('v:')).forEach(id => homeMap.removeMarker(id));
    Object.values(Live.vehicles).forEach(v => {
      if (Live.ageSec(v) > Live.STALE_SEC) return;
      const r = Network.routes[v.routeId];
      homeMap.marker('v:' + v.id, v, Live.ageSec(v) <= Live.FRESH_SEC ? 'live' : 'stale', r && r.mode === 'metro' ? 'i-metro' : 'i-bus');
    });
  }

  $('#homeSearch').addEventListener('submit', e => {
    e.preventDefault();
    const m = Network.search($('#homeTo').value);
    if (!m.length) { A11y.notify(t('placeNotFound'), { type: 'alert', vibe: 'error' }); return; }
    state.plan.to = m[0].id;
    if (state.plan.from === state.plan.to) state.plan.from = '__me';
    go('plan');
  });
  $('#homeMic').addEventListener('click', () => Voice.listen());
  $('#voiceFab').addEventListener('click', () => Voice.listen());
  $$('[data-mode]').forEach(b => b.addEventListener('click', () => { state.plan.mode = b.dataset.mode; go('plan'); }));

  /* ================= NEARBY + TIMETABLES ================= */
  function locate(timeout) {
    return new Promise((res, rej) => {
      if (!navigator.geolocation) return rej({ code: 'no-gps' });
      navigator.geolocation.getCurrentPosition(p => { state.myPos = { lat: p.coords.latitude, lng: p.coords.longitude }; res(state.myPos); },
        err => rej(err), { enableHighAccuracy: true, timeout: timeout || 8000, maximumAge: 60000 });
    });
  }

  let nearbyMap = null;
  renders.nearby = async () => {
    const box = $('#nearbyList');
    box.innerHTML = `<div class="empty-dodo"><span data-dodo="walk"></span><p class="sub">${t('locating')}</p></div>`;
    Dodo.fill(box);
    let pos;
    try { pos = await locate(); } catch (e) { box.innerHTML = `<div class="empty-dodo"><span data-dodo="idle"></span><p class="error">${t('noLocation')}</p></div>`; Dodo.fill(box); return; }
    const near = Network.nearestStops(pos, 3000, 5);
    if (!nearbyMap) nearbyMap = MapView.create($('#nearbyMap'), { label: t('nearbyStops') });
    nearbyMap.draw(near.map(n => ({ type: 'stop', p: Network.stops[n.id], label: Network.stopName(n.id), showLabel: true, color: '#FACC15', big: true })), [pos].concat(near.map(n => Network.stops[n.id])));
    nearbyMap.marker('me', pos, 'me', 'i-user');
    if (!near.length) { box.innerHTML = `<div class="empty-dodo"><span data-dodo="idle"></span><p class="sub">${t('noStopsNear')}</p></div>`; Dodo.fill(box); return; }
    box.innerHTML = near.map(n => {
      const s = Network.stops[n.id];
      const deps = Network.departuresFrom(n.id, Clock.nowMin(), 1).slice(0, 3);
      return `<button class="card stop-card" data-stop="${s.id}">
        <span class="mode-ic">${icon(s.type === 'metro' ? 'i-metro' : 'i-bus')}</span>
        <span class="grow"><strong>${esc(s.name)}</strong> <span class="sub">${Geo.fmtDist(n.m)}</span>
        ${deps.map(d => `<span class="dep-line">${esc(d.route.shortName)} → ${esc(d.towards)} <b>${Clock.fmt(d.at)}</b> <span class="tag sched">${t('scheduled')}</span></span>`).join('')}</span>
        ${a11yBadge(s)}</button>`;
    }).join('');
    $$('[data-stop]', box).forEach(b => b.addEventListener('click', () => { state.stopId = b.dataset.stop; go('stop'); }));
  };

  function a11yBadge(s) {
    const v = s.a11y && s.a11y.stepFree;
    return v === true ? `<span class="a11y-badge yes" title="${t('stepFree')}">${icon('i-wheel')}</span>` : v === false ? '' : `<span class="a11y-badge unknown" title="${t('unknown')}">?</span>`;
  }

  /* ================= STOP DETAILS ================= */
  const A11Y_ROWS = [['stepFree', 'i-steps', 'fStepFree'], ['ramp', 'i-wheel', 'fRamp'], ['lift', 'i-layers', 'fLift'], ['shelter', 'i-home', 'fShelter'], ['seating', 'i-seat', 'fSeating'], ['tactile', 'i-steps', 'fTactile'], ['lighting', 'i-sun', 'fLighting'], ['audio', 'i-volume', 'fAudioStop']];
  function statusCell(v) {
    const k = v === true ? 'yes' : v === false ? 'no' : 'unknown';
    return `<span class="status ${k}" role="img" aria-label="${t(k)}">${k === 'unknown' ? '?' : icon(k === 'yes' ? 'i-check' : 'i-x')}</span>`;
  }

  let stopMap = null;
  renders.stop = () => {
    const s = Network.stops[state.stopId];
    if (!s) return back();
    $('#stopTitle').textContent = s.name;
    $('#stopSub').textContent = (s.town || '') + ' · ' + t(s.type === 'metro' ? 'metroStation' : 'busStop') + (s.approx ? ' · ' + t('approxPos') : '');
    if (!stopMap) stopMap = MapView.create($('#stopMap'), { label: s.name });
    const through = (Network.stopRoutes[s.id] || []).map(({ route }) => ({ type: 'line', pts: route.stops.map(id => Network.stops[id]), color: route.color, width: 4 }));
    const around = Network.near[s.id] ? Network.near[s.id].map(n => Network.stops[n.id]) : [];
    stopMap.draw(through.concat([{ type: 'stop', p: s, label: s.name, big: true, color: '#FACC15' }]), [s].concat(around.length ? around : [{ lat: s.lat + 0.01, lng: s.lng + 0.01 }, { lat: s.lat - 0.01, lng: s.lng - 0.01 }]));
    $('#stopFeatures').innerHTML = A11Y_ROWS.map(([k, ic, label]) => `<li>${icon(ic)}<span>${t(label)}</span>${statusCell((s.a11y || {})[k])}</li>`).join('');
    $('#stopSource').textContent = s.a11ySource ? t('source') + ': ' + s.a11ySource : t('a11yUnverified');
    const now = Clock.nowMin();
    const deps = Network.departuresFrom(s.id, now, 3).slice(0, 10);
    $('#stopDeps').innerHTML = deps.length ? deps.map(d => {
      const leg = { routeId: d.route.id, dir: d.dir, fromIdx: d.idx, start: d.at };
      const st = Live.legStatus(leg);
      const live = st.kind !== 'scheduled';
      return `<div class="dep-row">
        <span class="line-chip" style="background:${esc(d.route.color)}">${esc(d.route.shortName)}</span>
        <span class="grow">→ ${esc(d.towards)}</span>
        <span class="dep-time"><b>${live ? mins(st.etaMin) + ' min' : Clock.fmt(d.at)}</b>
        <span class="tag ${live ? 'live' : 'sched'}">${live ? t('live') : t('scheduled')}</span></span></div>`;
    }).join('') + `<p class="hint">${t('timetableNote')}</p>` : `<p class="sub">${t('noDeps')}</p>`;
    const sa = Alerts.forStop(s.id);
    if (sa.length) A11y.toast(sa[0].title, 'alert');
  };
  $('#stopReport').addEventListener('click', () => openReport({ stopId: state.stopId, kind: 'accessibility' }));

  /* ================= PLAN ================= */
  function fillSelects() {
    const all = Object.values(Network.stops).sort((a, b) => a.name.localeCompare(b.name));
    const group = (label, list) => `<optgroup label="${esc(label)}">${list.map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join('')}</optgroup>`;
    const metro = all.filter(s => s.type === 'metro'), bus = all.filter(s => s.type !== 'metro');
    const opts = group(t('metroStations'), metro) + group(t('busStations'), bus);
    $('#fromSel').innerHTML = `<option value="__me">📍 ${esc(t('myLocation'))}</option>` + opts;
    $('#toSel').innerHTML = opts;
    $('#stopList').innerHTML = all.map(s => `<option value="${esc(s.name)}">`).join('');
  }

  renders.plan = () => {
    fillSelects();
    $('#fromSel').value = state.plan.from;
    if (!$('#fromSel').value) $('#fromSel').value = 'm-curepipe';
    $('#toSel').value = state.plan.to;
    $('#whenSel').value = state.plan.when;
    $('#whenTime').hidden = state.plan.when !== 'at';
    $('#whenTime').value = state.plan.time || Clock.fmt(Clock.nowMin() + 15);
    $('#planErr').textContent = '';
    $$('#prefGrid .pref').forEach(b => b.setAttribute('aria-pressed', b.dataset.pref === state.plan.mode ? 'true' : 'false'));
    $('#dataNote').textContent = dataNote();
    setTimeout(renderPlanMap, 30);
  };
  let planMap = null;
  function renderPlanMap() {
    if (!planMap) planMap = MapView.create($('#planMap'), { interactive: false, label: t('planJourney') });
    const from = state.plan.from === '__me' ? state.myPos : Network.stops[state.plan.from];
    const to = Network.stops[state.plan.to];
    const pts = [from, to].filter(Boolean);
    planMap.draw(pts.length === 2 ? [{ type: 'line', pts, color: '#FACC15', dash: true, width: 3 }] : [], pts.length === 2 ? pts : null);
    planMap.clearMarkers();
    if (from) planMap.marker('from', from, 'from');
    if (to) planMap.marker('to', to, 'to');
  }
  function dataNote() {
    const src = { cloud: t('srcCloud'), bundled: t('srcBundled'), cache: t('srcCache') }[Network.origin] || '';
    return src + ' ' + t('busDataNote');
  }
  $('#fromSel').addEventListener('change', e => { state.plan.from = e.target.value; renderPlanMap(); });
  $('#toSel').addEventListener('change', e => { state.plan.to = e.target.value; renderPlanMap(); });
  $('#whenSel').addEventListener('change', e => { state.plan.when = e.target.value; $('#whenTime').hidden = e.target.value !== 'at'; });
  $('#whenTime').addEventListener('change', e => { state.plan.time = e.target.value; });
  $('#swapBtn').addEventListener('click', () => {
    if (state.plan.from === '__me') { state.plan.from = state.plan.to; state.plan.to = Network.nearestStops(state.myPos || Network.stops['m-curepipe'], 5000, 1)[0]?.id || 'm-curepipe'; }
    else [state.plan.from, state.plan.to] = [state.plan.to, state.plan.from];
    renders.plan();
    A11y.speak(t('fromTo', { a: sName(state.plan.from === '__me' ? '__origin' : state.plan.from), b: sName(state.plan.to) }));
  });
  $$('#prefGrid .pref').forEach(b => b.addEventListener('click', () => { state.plan.mode = b.dataset.pref; renders.plan(); }));
  $('#findRoutes').addEventListener('click', () => runSearch());

  async function runSearch(opts = {}) {
    const p = state.plan;
    $('#planErr').textContent = '';
    let origin;
    if (p.from === '__me') {
      try { origin = opts.originPoint || await locate(); }
      catch (e) {
        $('#planErr').textContent = t('noLocationPick');
        if (state.current !== 'plan') go('plan');
        setTimeout(() => $('#fromSel').focus(), 50);
        return t('noLocation');
      }
    } else origin = { stop: p.from };
    if (origin.stop && origin.stop === p.to) { $('#planErr').textContent = t('sameStop'); A11y.speak(t('sameStop')); return t('sameStop'); }
    const s = (state.user && state.user.settings) || DEFAULT_SETTINGS;
    const mobility = state.user && (state.user.disabilities || []).includes('mobility');
    const departAt = p.when === 'at' && p.time ? Clock.parse(p.time) : Clock.nowMin();
    const opts2 = {
      departAt,
      accessibleOnly: p.mode === 'accessible',
      modes: p.mode === 'metro' ? ['metro'] : p.mode === 'bus' ? ['bus'] : null,
      walkSpeed: mobility ? 50 : 80,
      maxWalk: mobility ? 500 : 900,
      hasDisability: state.user && state.user.hasDisability === 'yes',
      banned: (opts.banned || []).concat(Alerts.cancelled())
    };
    state.results = Planner.plan(origin, { stop: p.to }, opts2);
    state.noStepFree = false;
    if (!state.results.length && opts2.accessibleOnly) {
      // nothing fully step-free: show other options, clearly marked
      state.results = Planner.plan(origin, { stop: p.to }, Object.assign({}, opts2, { accessibleOnly: false }));
      state.noStepFree = true;
    }
    state.originPoint = origin.stop ? null : origin;
    Store.pref('lastPlan', { from: p.from, to: p.to, mode: p.mode });
    state.tab = (s.preferAccessible || p.mode === 'accessible') ? 'accessible' : 'fastest';
    if (state.tab === 'accessible' && !state.results.some(j => j.accessible === true)) state.tab = 'fastest';
    go('routes');
    return (state.noStepFree ? t('noAccessible') + ' ' : '') + summariseOptions();
  }

  function summariseOptions() {
    const list = Planner.forTab(state.results, state.tab);
    if (!list.length) return t('noRoutes');
    return t('foundRoutes', { n: list.length }) + ' ' + list.slice(0, 3).map((j, i) => t('optionSpeech', { n: i + 1, title: j.title, min: j.duration, time: Clock.fmt(j.depart) })).join(' ');
  }

  const fareTxt = j => j.fare === 0 ? t('free') : 'Rs ' + j.fare + (j.fareEstimated ? '*' : '');

  /* ================= ROUTE OPTIONS ================= */
  renders.routes = () => {
    $('#routesSub').textContent = `${sName(state.plan.from === '__me' ? '__origin' : state.plan.from)} → ${sName(state.plan.to)}`;
    $$('#routeTabs [role="tab"]').forEach(b => b.setAttribute('aria-selected', b.dataset.tab === state.tab ? 'true' : 'false'));
    const settings = (state.user && state.user.settings) || DEFAULT_SETTINGS;
    const reco = Planner.recommend(state.results, settings);
    const list = Planner.forTab(state.results, state.tab);
    const box = $('#routeList');
    const cancelled = Alerts.cancelled();
    $('#routesAlert').innerHTML = (state.noStepFree ? `<p class="note">${icon('i-wheel')} ${t('noAccessible')}</p>` : '') + (cancelled.length ? `<p class="note">${icon('i-alert')} ${t('cancelledExcluded', { lines: cancelled.map(id => Network.routes[id] ? Network.routes[id].name : id).join(', ') })}</p>` : '');
    if (!list.length) {
      box.innerHTML = `<div class="empty"><span class="empty-d" data-dodo="idle"></span><p>${state.tab === 'accessible' ? t('noAccessible') : t('noRoutes')}</p></div>`;
      Dodo.fill(box);
      return;
    }
    box.innerHTML = list.map((j, i) => {
      const firstRide = j.legs.find(l => l.type === 'ride');
      const st = Live.legStatus(firstRide);
      const live = st.kind !== 'scheduled';
      const al = Alerts.forRoutes(j.legs.filter(l => l.type === 'ride').map(l => l.routeId)).filter(a => a.type !== 'cyclone');
      const acc = j.accessible === true ? `<span class="rc-tag ok">${icon('i-wheel')}${t('stepFree')}</span>` : j.accessible === null ? `<span class="rc-tag">${icon('i-wheel')}${t('a11yUnknown')}</span>` : `<span class="rc-tag bad">${icon('i-wheel')}${t('notStepFree')}</span>`;
      const label = t('optionSpeech', { n: i + 1, title: j.title, min: j.duration, time: Clock.fmt(j.depart) }) + (j.id === reco ? ' ' + t('recommended') : '');
      return `<button class="route-card ${j.id === reco ? 'reco' : ''}" data-j="${esc(j.id)}" aria-label="${esc(label)}">
        <span class="rc-modes">${j.legs.map(l => l.type === 'walk' ? icon('i-walk', 'walk') : `<span class="line-chip" style="background:${esc(l.color)}">${esc(l.shortName)}</span>`).join(icon('i-chev', 'sep'))}</span>
        <span class="rc-top"><b class="rc-times">${Clock.fmt(j.depart)} – ${Clock.fmt(j.arrive)}</b><span class="rc-dur">${j.duration} min</span>${j.id === reco ? `<span class="pill pill-ok">${t('recommended')}</span>` : ''}</span>
        <span class="rc-status"><span class="tag ${live ? (st.kind === 'live' ? 'live' : 'stale') : 'sched'}">${live ? t('live') : t('scheduled')}</span>
          ${esc(t('departsIn', { min: mins(st.etaMin), stop: sName(firstRide.from) }))}${live ? ' · ' + t('updatedAgo', { s: Math.round(st.ageSec) }) : ''}</span>
        <span class="rc-bar" aria-hidden="true">${j.legs.map(l => `<i style="flex:${Math.max(1, l.end - l.start)};background:${l.type === 'walk' ? 'repeating-linear-gradient(90deg,#94A3B8 0 4px,transparent 4px 8px)' : esc(l.color)}"></i>`).join('')}</span>
        <span class="rc-tags">
          <span class="rc-tag">${icon('i-swap')}${j.transfers === 0 ? t('direct') : t('changes', { n: j.transfers })}</span>
          ${j.walkMeters ? `<span class="rc-tag">${icon('i-walk')}${Geo.fmtDist(j.walkMeters)}</span>` : ''}
          ${acc}
          <span class="rc-tag">${fareTxt(j)}</span>
          ${al.length ? `<span class="rc-tag bad">${icon('i-alert')}${esc(t('type_' + al[0].type))}</span>` : ''}
        </span></button>`;
    }).join('') + `<p class="hint">${t('fareNote')}</p>`;
    $$('[data-j]', box).forEach(b => b.addEventListener('click', () => { state.selected = state.results.find(j => j.id === b.dataset.j); go('details'); }));
  };
  $$('#routeTabs [role="tab"]').forEach(b => b.addEventListener('click', () => { state.tab = b.dataset.tab; renders.routes(); A11y.speak(b.textContent); }));

  /* ================= JOURNEY DETAILS ================= */
  let detailMap = null;
  renders.details = () => {
    const j = state.selected;
    if (!j) return back();
    const firstRide = j.legs.find(l => l.type === 'ride');
    setTimeout(() => {
      if (!detailMap) detailMap = MapView.create($('#detailMap'), { label: j.title });
      detailMap.clearMarkers();
      detailMap.draw(MapView.journeyLayers(j, state.originPoint), MapView.journeyPoints(j, state.originPoint));
    }, 30);
    $('#detailSummary').innerHTML = `<span class="mode-ic">${icon(modeIcon(firstRide.mode))}</span>
      <div class="grow"><strong>${esc(j.title)}</strong><p class="sub">${esc(sName(j.origin))} → ${esc(sName(j.dest))}</p>
      <p class="sub">${Clock.fmt(j.depart)} – ${Clock.fmt(j.arrive)} · ${j.duration} min · ${fareTxt(j)}</p></div>`;
    const al = Alerts.forRoutes(j.legs.filter(l => l.type === 'ride').map(l => l.routeId));
    $('#detailAlerts').innerHTML = al.map(a => `<p class="note">${icon('i-alert')} <b>${esc(a.title)}</b> ${esc(a.body || '')}</p>`).join('');
    const f = j.features;
    const rows = [['wheelchair', 'i-wheel', 'fWheelchair'], ['stepFree', 'i-steps', 'fStepFreeStops'], ['priority', 'i-seat', 'fPriority'], ['audio', 'i-volume', 'fAudio'], ['visual', 'i-text', 'fVisual']];
    $('#featureList').innerHTML = rows.map(([k, ic, label]) => `<li>${icon(ic)}<span>${t(label)}</span>${statusCell(f[k])}</li>`).join('');
    const items = [];
    j.legs.forEach((l, k) => {
      if (l.type === 'walk') {
        items.push(`<li class="walk">${icon('i-walk')} ${t('walkTo', { dist: Geo.fmtDist(l.meters), min: mins(l.end - l.start), stop: sName(l.to) })}</li>`);
        return;
      }
      if (k > 0 && j.legs[k - 1].type === 'ride') items.push(`<li class="transfer">${t('changeAt', { stop: sName(l.from) })}</li>`);
      items.push(`<li class="leg"><span class="line-chip" style="background:${esc(l.color)}">${esc(l.shortName)}</span> ${esc(l.label)} → ${esc(l.towards)} · ${Clock.fmt(l.start)}</li>`);
      l.stops.forEach((sid, i) => {
        const time = l.trip + Network.offset(l.routeId, l.dir, l.fromIdx + (l.dir === 0 ? i : -i));
        items.push(`<li><button class="tl-stop" data-stop="${sid}">${esc(sName(sid))}<span class="sub"> ${Clock.fmt(time)}</span>${a11yBadge(Network.stops[sid])}</button></li>`);
      });
    });
    $('#legTimeline').innerHTML = items.join('');
    $$('#legTimeline [data-stop]').forEach(b => b.addEventListener('click', () => { state.stopId = b.dataset.stop; go('stop'); }));
  };

  $('#selectRoute').addEventListener('click', () => {
    const j = state.selected;
    if (!j) return;
    const trip = {
      id: 'T' + Date.now().toString(36).toUpperCase(),
      journeyId: j.id, signature: j.signature,
      origin: j.origin, originName: sName(j.origin), dest: j.dest,
      title: j.title, modes: j.modes, duration: j.duration, fare: j.fare,
      depart: j.depart, accessible: j.accessible,
      routeIds: j.legs.filter(l => l.type === 'ride').map(l => l.routeId),
      createdAt: new Date().toISOString()
    };
    Store.addTrip(trip);
    A11y.notify(t('routeSelected', { title: j.title }), { type: 'ok' });
    Tracker.load(j);
    go('tracking');
  });

  /* ================= TRACKING ================= */
  const Tracker = (function () {
    let J = null, timer = null, view = 'map', followId = null;
    let announced = {}, demoStart = 0, lastText = '', lastFreshKind = '';

    function load(j) { J = j; announced = {}; followId = null; demoStart = Date.now(); lastText = ''; }

    function nowFor() {
      if (A11y.settings.demoMode) {
        // 1 journey-minute = 0.7 s, starting 1 minute before departure
        return J.depart - 1 + (Date.now() - demoStart) / 700;
      }
      return Clock.nowMin();
    }

    /* Where are we? returns a snapshot used by map, text and status card */
    function snapshot() {
      const now = nowFor();
      const legs = J.legs;
      let k = legs.findIndex(l => (l.type === 'ride' ? l.end + Alerts.delayFor(l.routeId) : l.end) > now);
      if (k === -1) return { phase: 'arrived', now, legIdx: legs.length - 1 };
      const leg = legs[k];
      if (leg.type === 'walk') {
        const f = Math.max(0, Math.min(1, (now - leg.start) / Math.max(0.1, leg.end - leg.start)));
        const a = leg.from === '__origin' ? leg.fromPoint || state.originPoint : Network.stops[leg.from];
        const b = Network.stops[leg.to];
        return { phase: 'walk', now, legIdx: k, leg, pos: a ? Geo.lerp(a, b, f) : b, nextStop: leg.to, etaNext: leg.end - now, kind: 'scheduled' };
      }
      const route = Network.routes[leg.routeId];
      const step = leg.dir === 0 ? 1 : -1;
      // 1) live vehicle
      let v = followId && Live.vehicles[followId];
      if (v && (Live.ageSec(v) > Live.STALE_SEC || v.routeId !== leg.routeId)) v = null;
      let liveIdx = null, age = 0;
      if (v) { liveIdx = Live.progress(v, route); age = Live.ageSec(v); }
      if (liveIdx === null) {
        const found = Live.approaching(leg.routeId, leg.dir, leg.toIdx);
        if (found) { v = found.v; liveIdx = found.idx; age = found.age; followId = v.id; }
      }
      const delay = Alerts.delayFor(leg.routeId);
      let idx, kind;
      if (liveIdx !== null && !A11y.settings.demoMode) {
        idx = liveIdx; kind = age <= Live.FRESH_SEC ? 'live' : 'stale';
      } else {
        // 2) timetable position
        kind = 'scheduled';
        const t0 = leg.trip + delay;
        const offs = leg.stops.map((_, i) => t0 + Network.offset(leg.routeId, leg.dir, leg.fromIdx + step * i));
        if (now <= offs[0]) idx = leg.fromIdx - step * Math.min(1, (offs[0] - now) / 10);
        else {
          let i = 0; while (i < offs.length - 1 && now >= offs[i + 1]) i++;
          const f = i >= offs.length - 1 ? 0 : (now - offs[i]) / Math.max(0.01, offs[i + 1] - offs[i]);
          idx = leg.fromIdx + step * (i + f);
        }
      }
      idx = Math.max(0, Math.min(route.stops.length - 1, idx));
      const pts = route.stops.map(id => Network.stops[id]);
      const lo = Math.floor(idx), hi = Math.min(pts.length - 1, lo + 1);
      const pos = Geo.lerp(pts[lo], pts[hi], idx - lo);
      const boarded = leg.dir === 0 ? idx >= leg.fromIdx - 0.02 : idx <= leg.fromIdx + 0.02;
      let nextIdx = boarded ? (leg.dir === 0 ? Math.floor(idx + 1e-6) + 1 : Math.ceil(idx - 1e-6) - 1) : leg.fromIdx;
      nextIdx = leg.dir === 0 ? Math.min(nextIdx, leg.toIdx) : Math.max(nextIdx, leg.toIdx);
      const eta = i => {
        if (kind !== 'scheduled' && v) return Live.etaFrom(leg.routeId, { v, idx, age }, i);
        return leg.trip + delay + Network.offset(leg.routeId, leg.dir, i) - now;
      };
      return { phase: boarded ? 'ride' : 'wait', now, legIdx: k, leg, route, idx, pos, kind, age, vehicle: v, nextStop: route.stops[nextIdx], nextIdx, etaNext: eta(nextIdx), eta, delay };
    }

    function tick() {
      if (!J || state.current !== 'tracking') return;
      const S = snapshot();
      updateCard(S);
      updateMap(S);
      if (view === 'text') updateText(S);
      announce(S);
      checkCancellation(S);
    }

    function updateCard(S) {
      const legs = J.legs, rideLegs = legs.filter(l => l.type === 'ride');
      const leg = S.leg || legs[legs.length - 1];
      $('#trackIc').innerHTML = icon(modeIcon(leg.type === 'walk' ? 'walk' : leg.mode));
      $('#trackTitle').textContent = leg.type === 'walk' ? t('walking') : `${leg.label} → ${leg.towards}`;
      $('#trackOD').textContent = `${sName(J.origin)} → ${sName(J.dest)}`;
      const total = J.arrive - J.depart;
      $('#trackBar').style.width = Math.max(0, Math.min(100, (S.now - J.depart) / total * 100)).toFixed(1) + '%';
      const status = $('#trackStatus');
      const fresh = $('#trackFresh');
      $('#arriveDodo').hidden = S.phase !== 'arrived';
      if (S.phase === 'arrived') {
        status.className = 'pill pill-ok'; status.textContent = t('arrived');
        $('#nextLabel').textContent = t('destination');
        $('#nextStop').textContent = sName(J.dest);
        $('#nextEtaLine').textContent = t('youArrived');
        $('#trackRemain').textContent = '';
        fresh.textContent = '';
        return;
      }
      const kindLabel = S.kind === 'live' ? t('live') : S.kind === 'stale' ? t('liveOld') : t('scheduled');
      status.className = 'pill ' + (S.kind === 'live' ? 'pill-ok' : S.kind === 'stale' ? 'pill-warn' : 'pill-grey');
      status.textContent = kindLabel;
      fresh.innerHTML = S.kind === 'scheduled'
        ? (A11y.settings.demoMode ? t('demoNote') : t('noLiveData'))
        : `${icon('i-gps')} ${t('updatedAgo', { s: Math.round(S.age) })} · ${S.vehicle && S.vehicle.source === 'driver' ? t('fromDriver') : t('fromPassenger')}`;
      if (S.delay) fresh.innerHTML += ' · ' + t('delayMin', { min: S.delay });
      if (S.phase === 'wait') {
        $('#nextLabel').textContent = t('waitingAt', { stop: sName(S.leg.from) });
        $('#nextStop').textContent = `${S.leg.label} → ${S.leg.towards}`;
        $('#nextEtaLine').innerHTML = t('arrivesIn', { min: `<b class="green">${mins(S.etaNext)} min</b>` });
      } else if (S.phase === 'walk') {
        $('#nextLabel').textContent = t('walkTo', { dist: Geo.fmtDist(S.leg.meters), min: mins(S.leg.end - S.leg.start), stop: '' });
        $('#nextStop').textContent = sName(S.nextStop);
        $('#nextEtaLine').innerHTML = t('arrivesIn', { min: `<b class="green">${mins(S.etaNext)} min</b>` });
      } else {
        const isLast = S.nextStop === S.leg.to;
        $('#nextLabel').textContent = isLast ? t('yourStop') : t('nextStop');
        $('#nextStop').textContent = sName(S.nextStop);
        $('#nextEtaLine').innerHTML = t('arrivesIn', { min: `<b class="green">${S.etaNext < 0.6 ? t('now') : mins(S.etaNext) + ' min'}</b>` });
      }
      const remain = J.arrive + (S.delay || 0) - S.now;
      $('#trackRemain').textContent = t('remaining', { min: mins(remain), dest: sName(J.dest), n: rideLegs.length > 1 ? (rideLegs.indexOf(S.leg) + 1) + '/' + rideLegs.length : '' });
      if (S.kind !== lastFreshKind) { lastFreshKind = S.kind; A11y.announce(kindLabel); }
    }

    function announce(S) {
      const key = (k) => (announced[k] ? false : (announced[k] = true));
      if (S.phase === 'arrived') { if (key('arrived')) A11y.notify(t('youArrivedAt', { stop: sName(J.dest) }), { type: 'ok', vibe: 'arrived', system: document.hidden }); return; }
      if (S.phase === 'wait' && S.etaNext <= 2 && key('arr' + S.legIdx)) {
        A11y.notify(t('busArriving', { line: S.leg.label, min: mins(S.etaNext), stop: sName(S.leg.from) }), { type: 'alert', vibe: 'arriving', system: true, title: t('busArrivingTitle') });
      }
      if (S.phase === 'ride' && S.etaNext <= 1.2 && key('ns' + S.legIdx + S.nextStop)) {
        const last = S.nextStop === S.leg.to;
        const nextLeg = J.legs[S.legIdx + 1];
        const extra = last && nextLeg && nextLeg.type === 'ride' ? ' ' + t('changeHere', { line: nextLeg.label }) : '';
        A11y.notify((last ? t('getReady', { stop: sName(S.nextStop) }) : t('nextStopIs', { stop: sName(S.nextStop) })) + extra,
          { type: last ? 'alert' : '', vibe: last ? 'arriving' : 'nextStop', system: last });
      }
    }

    function checkCancellation(S) {
      const box = $('#trackCancel');
      if (S.phase === 'arrived') { box.innerHTML = ''; return; }
      const cancelled = Alerts.cancelled();
      const hit = J.legs.slice(S.legIdx).find(l => l.type === 'ride' && cancelled.includes(l.routeId));
      if (!hit) { box.innerHTML = ''; return; }
      if (!box.innerHTML) {
        box.innerHTML = `<div class="note bad">${icon('i-alert')} <span>${t('lineCancelled', { line: hit.label })}</span> <button class="btn btn-primary btn-sm" id="rerouteBtn">${t('findAnother')}</button></div>`;
        A11y.notify(t('lineCancelled', { line: hit.label }), { type: 'alert', vibe: 'disruption', system: true });
        $('#rerouteBtn').addEventListener('click', () => reroute(S, hit.routeId));
      }
    }

    function reroute(S, routeId) {
      // start from the stop we are at / heading to
      let from = S.phase === 'ride' ? S.nextStop : (S.leg && S.leg.type === 'ride' ? S.leg.from : S.nextStop);
      state.plan.from = from; state.plan.to = J.dest; state.plan.when = 'now';
      runSearch({ banned: [routeId] });
    }

    /* ---- map ---- */
    let tmap = null;
    function updateMap(S) {
      if (!tmap) tmap = MapView.create($('#trackMap'), { label: t('mapView') });
      const mode = (window.L && navigator.onLine) ? 'leaflet' : 'svg';
      if (tmap._j !== J || tmap.mode !== mode) {
        tmap._j = J;
        tmap.clearMarkers();
        tmap.draw(MapView.journeyLayers(J, state.originPoint), MapView.journeyPoints(J, state.originPoint));
      }
      $('#mapTag').textContent = tmap.mode === 'leaflet' ? t('mapNote') : t('mapOffline');
      if (S.pos) {
        const kind = S.leg && S.leg.type === 'walk' ? 'walk' : S.kind === 'live' ? 'live' : S.kind === 'stale' ? 'stale' : 'vehicle';
        tmap.marker('veh', S.pos, kind, S.leg && S.leg.type === 'walk' ? 'i-walk' : modeIcon(S.leg ? S.leg.mode : 'bus'));
      }
      if (state.myPos) tmap.marker('me', state.myPos, 'me', 'i-user');
    }

    /* ---- text version of the map (screen readers) ---- */
    function updateText(S) {
      const items = [];
      J.legs.forEach((l, k) => {
        if (l.type === 'walk') {
          const state_ = k < S.legIdx || S.phase === 'arrived' ? 'done' : k === S.legIdx ? 'now' : 'todo';
          items.push(`<li class="tj ${state_}">${icon('i-walk')}<span>${t('walkTo', { dist: Geo.fmtDist(l.meters), min: mins(l.end - l.start), stop: sName(l.to) })}${state_ === 'now' ? ' – <b>' + t('youAreHere') + '</b>' : ''}</span></li>`);
          return;
        }
        items.push(`<li class="tj leg">${icon(modeIcon(l.mode))}<span><b>${esc(l.label)}</b> → ${esc(l.towards)}</span></li>`);
        l.stops.forEach((sid, i) => {
          const ridx = l.fromIdx + (l.dir === 0 ? i : -i);
          let st = 'todo', time;
          if (S.phase === 'arrived' || k < S.legIdx) st = 'done';
          else if (k === S.legIdx && S.leg.type === 'ride') {
            const passed = l.dir === 0 ? S.idx >= ridx + 0.02 : S.idx <= ridx - 0.02;
            st = passed ? 'done' : sid === S.nextStop ? 'next' : 'todo';
            if (!passed) time = S.eta(ridx);
          }
          if (time === undefined) time = l.trip + Network.offset(l.routeId, l.dir, ridx) - S.now;
          const label = st === 'done' ? t('passed') : st === 'next' ? (S.phase === 'wait' ? t('boardHere') : t('nextStop')) : '';
          items.push(`<li class="tj ${st}"><span class="tj-dot" aria-hidden="true"></span><span>${esc(sName(sid))}${label ? ' – <b>' + label + '</b>' : ''}</span><span class="tj-time">${st === 'done' ? '' : (time <= 0.5 ? t('now') : mins(time) + ' min')}</span></li>`);
          if (st === 'next' && S.phase === 'ride' && i > 0) {
            items.splice(items.length - 1, 0, `<li class="tj here">${icon('i-gps')}<span><b>${t('vehicleBetween', { a: sName(l.stops[i - 1]), b: sName(sid) })}</b></span></li>`);
          }
        });
      });
      const html = items.join('');
      if (html !== lastText) { $('#textJourney').innerHTML = html; lastText = html; }
    }

    function setView(v) {
      view = v;
      $$('#viewTabs [data-view]').forEach(b => b.setAttribute('aria-selected', b.dataset.view === v ? 'true' : 'false'));
      $('#mapWrap').hidden = v !== 'map';
      $('#textJourney').hidden = v !== 'text';
      lastText = '';
      tick();
      if (v === 'map' && tmap) setTimeout(() => tmap.refresh(), 50);
    }

    function resume() {
      if (!J) {
        const tr = Store.getTrips()[0];
        if (tr) J = rebuild(tr);
        if (!J) { const r = Planner.plan({ stop: 'm-curepipe' }, { stop: 'm-place-darmes' }, {}); J = r[0]; }
        load(J);
      }
      const s = (state.user && state.user.settings) || {};
      if (!J._viewSet) { J._viewSet = true; setView(s.voiceMode || (state.user && (state.user.disabilities || []).includes('visual')) ? 'text' : view); }
      clearInterval(timer);
      timer = setInterval(tick, 1000);
      tick();
      updateShareBtn();
    }
    function pause() { clearInterval(timer); }
    function current() { return J ? snapshot() : null; }
    function journey() { return J; }

    return { load, resume, pause, setView, current, journey, tick };
  })();

  function rebuild(tr) {
    const origin = tr.origin === '__origin' ? (state.myPos || null) : { stop: tr.origin };
    if (!origin) return null;
    const res = Planner.plan(origin, { stop: tr.dest }, { departAt: Clock.nowMin() });
    return res.find(j => j.signature === tr.signature) || res[0] || null;
  }

  renders.tracking = () => Tracker.resume();
  $$('#viewTabs [data-view]').forEach(b => b.addEventListener('click', () => Tracker.setView(b.dataset.view)));

  /* ---- share my bus position ---- */
  function updateShareBtn() {
    const b = $('#shareBtn');
    const S = Tracker.current();
    const onRide = S && (S.phase === 'ride' || S.phase === 'wait') && S.leg && S.leg.type === 'ride';
    b.hidden = !onRide && !Live.isSharing();
    b.querySelector('span').textContent = Live.isSharing() ? t('stopSharing') : t('shareBus');
  }
  $('#shareBtn').addEventListener('click', () => {
    if (Live.isSharing()) { Live.stopSharing(); A11y.toast(t('sharingStopped')); updateShareBtn(); return; }
    if (!(window.GoALLCloud && GoALLCloud.available && GoALLCloud.user)) { A11y.toast(t('needOnline'), 'alert'); return; }
    $('#shareDlg').showModal();
  });
  $('#shareDlg').addEventListener('close', () => {
    if ($('#shareDlg').returnValue !== 'ok') return;
    const S = Tracker.current();
    if (!S || !S.leg || S.leg.type !== 'ride') return;
    Live.startSharing(S.leg.routeId, S.leg.dir, (d, err) => { if (err) A11y.toast(t('noLocation'), 'alert'); })
      .then(() => { A11y.notify(t('sharingOn'), { type: 'ok' }); updateShareBtn(); })
      .catch(() => A11y.toast(t('needOnline'), 'alert'));
  });

  /* ---- report dialog ---- */
  let reportCtx = {};
  function openReport(ctx) {
    reportCtx = ctx || {};
    $('#reportNote').value = '';
    const first = ctx && ctx.kind === 'accessibility' ? 'accessibility' : 'wrong-location';
    $$('input[name="rtype"]').forEach(r => { r.checked = r.value === first; });
    $('#reportDlg').showModal();
  }
  $('#trackReport').addEventListener('click', () => {
    const S = Tracker.current();
    openReport(S && S.leg && S.leg.type === 'ride' ? { routeId: S.leg.routeId, dir: S.leg.dir, vehicleId: S.vehicle ? S.vehicle.id : null, stopId: S.nextStop, kindShown: S.kind } : {});
  });
  $('#reportDlg').addEventListener('close', async () => {
    if ($('#reportDlg').returnValue !== 'send') return;
    const type = $('input[name="rtype"]:checked').value;
    const data = Object.assign({}, reportCtx, { type, note: $('#reportNote').value.trim().slice(0, 500) });
    delete data.kind;
    if (state.myPos) { data.lat = state.myPos.lat; data.lng = state.myPos.lng; }
    try { await Live.report(data); A11y.notify(t('reportThanks'), { type: 'ok' }); }
    catch (e) { A11y.toast(t('errGeneric'), 'alert'); }
  });

  /* ================= ALERTS ================= */
  renders.alerts = () => {
    const ic = { delay: 'i-clock', cancellation: 'i-x', diversion: 'i-route', roadworks: 'i-alert', accessibility: 'i-wheel', weather: 'i-rain', cyclone: 'i-cyclone' };
    const lvl = a => ['cancellation', 'cyclone', 'weather'].includes(a.type) ? 'warning' : a.type === 'accessibility' ? 'info' : 'warning';
    const list = Alerts.list;
    const w = Alerts.weather;
    let html = '';
    if (w && w.warnings.length) html += `<article class="card alert-item"><span class="ai warning">${icon('i-rain')}</span><div><strong>${w.warnings.map(k => t(k)).join(' · ')}</strong><p>${t('weatherSource')}</p></div></article>`;
    html += list.length ? list.map(a => `
      <article class="card alert-item">
        <span class="ai ${lvl(a)}">${icon(ic[a.type] || 'i-info')}</span>
        <div><strong>${esc(a.title)}</strong>
          <p>${esc(a.body || '')}</p>
          <p class="meta">${esc(t('type_' + a.type))}${a.delayMin ? ' · +' + a.delayMin + ' min' : ''}${(a.routes || []).length ? ' · ' + a.routes.map(id => esc(Network.routes[id] ? Network.routes[id].name : id)).join(', ') : ''}${a.createdAt && a.createdAt.toDate ? ' · ' + a.createdAt.toDate().toLocaleTimeString(I18n.locale(), { hour: '2-digit', minute: '2-digit' }) : ''}${a.sample ? ' · ' + t('sample') : ''}</p>
        </div></article>`).join('') : `<div class="empty"><span class="empty-d" data-dodo="wave" data-dodo-extra="sun"></span><p>${t('noAlerts')}</p></div>`;
    $('#alertList').innerHTML = html;
    Dodo.fill($('#alertList'));
  };

  /* ================= TRIPS ================= */
  renders.tickets = () => {
    const trips = Store.getTrips();
    const el = $('#ticketList');
    if (!trips.length) { el.innerHTML = `<div class="empty"><span class="empty-d" data-dodo="walk"></span><p>${t('noTrips')}</p><button class="btn btn-primary mt" data-go="plan">${t('planJourney')}</button></div>`; Dodo.fill(el); return; }
    el.innerHTML = trips.map(tr => `
      <article class="card ticket">
        <div class="grow">
          <strong>${esc(tr.originName)} → ${esc(sName(tr.dest))}</strong>
          <p class="sub">${esc(tr.title)}</p>
          <p class="sub">${tr.duration} min · ${tr.fare ? 'Rs ' + tr.fare : t('free')}${tr.accessible === true ? ' · ' + t('stepFree') : ''}</p>
          <p class="sub">${new Date(tr.createdAt).toLocaleString(I18n.locale(), { dateStyle: 'medium', timeStyle: 'short' })}</p>
          <div class="ticket-actions">
            <button class="btn btn-ghost btn-sm" data-track="${esc(tr.id)}">${icon('i-pin')}${t('track')}</button>
            <button class="btn btn-ghost btn-sm" data-again="${esc(tr.id)}">${icon('i-refresh')}${t('planAgain')}</button>
          </div>
        </div>
      </article>`).join('') + `<button class="btn btn-ghost btn-block" id="clearTrips">${t('clearTrips')}</button><p class="hint">${t('tripsNote')}</p>`;
    $$('[data-track]', el).forEach(b => b.addEventListener('click', () => {
      const tr = Store.getTrips().find(x => x.id === b.dataset.track);
      const j = tr && rebuild(tr);
      if (!j) { A11y.toast(t('noRoutes'), 'alert'); return; }
      Tracker.load(j); go('tracking');
    }));
    $$('[data-again]', el).forEach(b => b.addEventListener('click', () => {
      const tr = Store.getTrips().find(x => x.id === b.dataset.again);
      state.plan.from = tr.origin === '__origin' ? '__me' : tr.origin; state.plan.to = tr.dest; state.plan.when = 'now';
      go('plan');
    }));
    $('#clearTrips').addEventListener('click', () => { Store.clearTrips(); renders.tickets(); });
  };

  /* ================= PROFILE ================= */
  renders.profile = () => {
    const u = state.user; if (!u) return;
    $('#profName').textContent = u.name;
    $('#profAvatar').textContent = (u.name || '?').charAt(0).toUpperCase();
    const au = Auth.current();
    $('#profContact').textContent = [au && au.email || u.email, au && au.phoneNumber || u.phone].filter(Boolean).join(' · ');
    const box = $('#accountBox');
    if (!au) box.innerHTML = `<p>${icon('i-offline')} ${t('localOnly')}</p><button class="btn btn-ghost btn-sm" data-go="signup">${t('createAccount')}</button>`;
    else if (au.isAnonymous) box.innerHTML = `<p>${icon('i-user')} ${t('guestAccount')}</p><button class="btn btn-primary btn-sm" data-go="signup">${t('saveAccount')}</button>`;
    else box.innerHTML = `<p>${icon('i-check')} ${t('signedInAs', { who: esc(au.email || au.phoneNumber) })}${au.email && !au.emailVerified ? ' · ' + t('verifyEmail') : ''}</p>`;
    const needs = u.disabilities || [];
    const NEEDS = { mobility: ['i-wheel', 'needMobility'], visual: ['i-eye', 'needVisual'], hearing: ['i-ear', 'needHearing'], cognitive: ['i-brain', 'needCognitive'], other: ['i-dots', 'needOther'] };
    $('#profNeeds').innerHTML = needs.length ? needs.map(n => `<span class="chip">${icon(NEEDS[n][0])}${esc(n === 'other' && u.otherNeed ? u.otherNeed : t(NEEDS[n][1]))}</span>`).join('') : `<p class="sub">${t('noneSelected')}</p>`;
    renderSettingsList($('#profileSettings'), u.settings, () => Store.saveUser(u));
    $('#patternGrid').innerHTML = Object.keys(VIBES).map(k => `<button class="btn btn-ghost btn-sm" data-vibe="${k}">${icon('i-vibrate')}${t(VIBES[k].name)}</button>`).join('');
    $$('[data-vibe]').forEach(b => b.addEventListener('click', () => {
      A11y.vibrate(b.dataset.vibe, true);
      if (!navigator.vibrate) A11y.toast(t('noVibration'), 'alert'); else A11y.toast(t(VIBES[b.dataset.vibe].name));
    }));
    const c = window.GoALLCloud;
    $('#syncState').textContent = !c || !c.available ? t('syncOffline') : au ? t('syncOn') : t('syncLocal');
    $$('.lang-select').forEach(s => { s.value = I18n.lang; });
  };
  $('#redoSetup').addEventListener('click', () => { state.draft = newDraft(state.user); state.draft.settingsTouched = true; go('setup-disability'); });
  $('#signOutBtn').addEventListener('click', async () => {
    Live.stopSharing();
    try { await Auth.signOut(); } catch (e) { /* ignore */ }
    Store.clearLocal();
    state.user = null;
    A11y.apply(DEFAULT_SETTINGS);
    go('welcome', { clearHistory: true });
  });

  /* ================= FEEDBACK (System Usability Scale) ================= */
  renders.feedback = () => {
    $('#susQs').innerHTML = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => `
      <fieldset class="sus-q"><legend>${n}. ${t('sus' + n)}</legend>
        <div class="sus-scale">${[1, 2, 3, 4, 5].map(v => `<label><input type="radio" name="sus${n}" value="${v}" required><span>${v}</span></label>`).join('')}</div>
      </fieldset>`).join('');
  };
  $('#susForm').addEventListener('submit', async e => {
    e.preventDefault();
    const ans = [];
    for (let n = 1; n <= 10; n++) { const r = $(`input[name="sus${n}"]:checked`); if (!r) { A11y.toast(t('answerAll'), 'alert'); return; } ans.push(+r.value); }
    // SUS score: odd items (x-1), even items (5-x), sum × 2.5
    const score = ans.reduce((s, v, i) => s + (i % 2 === 0 ? v - 1 : 5 - v), 0) * 2.5;
    const doc = { answers: ans, score, note: $('#susNote').value.trim().slice(0, 1000), needs: (state.user && state.user.disabilities) || [], settings: A11y.settings, lang: I18n.lang, ua: navigator.userAgent.slice(0, 200) };
    const c = window.GoALLCloud;
    try {
      if (c && c.available && c.user) { doc.uid = c.user.uid; doc.createdAt = c.ts(); await c.db.collection('feedback').add(doc); }
      A11y.notify(t('feedbackThanks', { score }), { type: 'ok' });
      back();
    } catch (err) { A11y.toast(t('errGeneric'), 'alert'); }
  });

  /* ================= VOICE ACTIONS ================= */
  Voice.init({
    async plan(fromText, toText) {
      const to = Network.search(toText)[0];
      if (!to) return t('placeNotFound');
      let from = '__me';
      if (fromText) { const f = Network.search(fromText)[0]; if (!f) return t('placeNotFound'); from = f.id; }
      const previous = state.plan.from;
      state.plan.from = from; state.plan.to = to.id; state.plan.when = 'now'; state.plan.mode = A11y.settings.preferAccessible ? 'accessible' : 'all';
      let out = await runSearch();
      // no GPS? fall back to the last start point the user planned from
      if (out === t('noLocation') && !fromText) {
        if (previous && previous !== '__me' && previous !== to.id) { state.plan.from = previous; out = t('fromTo', { a: sName(previous), b: to.name }) + '. ' + await runSearch(); }
        else out = t('noLocation') + ' ' + t('sayFromTo');
      }
      return out;
    },
    choose(n) {
      let list = Planner.forTab(state.results, state.tab);
      if (n === 'accessible') list = Planner.forTab(state.results, 'accessible');
      const j = n === 'fastest' || n === 'accessible' ? list[0] : list[n - 1];
      if (!j) return t('noRoutes');
      state.selected = j; $('#selectRoute').click();
      return t('routeSelected', { title: j.title });
    },
    readOptions() { return summariseOptions(); },
    when() {
      const S = Tracker.current();
      if (!S || S.phase === 'arrived') return t('vNoJourney');
      if (S.phase === 'wait') return t('busArriving', { line: S.leg.label, min: mins(S.etaNext), stop: sName(S.leg.from) }) + ' ' + (S.kind === 'scheduled' ? t('scheduled') : t('live'));
      return t('nextStopIs', { stop: sName(S.nextStop) }) + ' ' + t('arrivesIn', { min: mins(S.etaNext) + ' min' });
    },
    nextStop() {
      const S = Tracker.current();
      if (!S) return t('vNoJourney');
      if (S.phase === 'arrived') return t('youArrivedAt', { stop: sName(J0()) });
      return t('nextStopIs', { stop: sName(S.nextStop) }) + ' ' + t('arrivesIn', { min: mins(S.etaNext) + ' min' });
    },
    alerts() {
      const l = Alerts.list;
      if (!l.length) return t('noAlerts');
      return l.slice(0, 3).map(a => a.title + '. ' + (a.body || '')).join(' ');
    },
    async weather() {
      const p = state.myPos || { lat: -20.26, lng: 57.48 };
      const w = await Alerts.fetchWeather(p.lat, p.lng);
      const cy = Alerts.cyclone();
      let out = cy ? (cy.title + '. ') : '';
      if (!w) return out + t('weatherUnavailable');
      return out + (w.warnings.length ? w.warnings.map(k => t(k)).join('. ') : t('weatherOk')) + '. ' + Math.round(w.temp) + '°C.';
    },
    async nearby() {
      try {
        const p = await locate();
        const n = Network.nearestStops(p, 3000, 1)[0];
        if (!n) return t('noStopsNear');
        const d = Network.departuresFrom(n.id, Clock.nowMin(), 1)[0];
        return t('nearestStop', { stop: sName(n.id), dist: Geo.fmtDist(n.m) }) + (d ? ' ' + t('nextDep', { line: d.route.name, towards: d.towards, time: Clock.fmt(d.at) }) : '');
      } catch (e) { return t('noLocation'); }
    },
    go(screen) { go(screen); return document.getElementById(screen).dataset.title; }
  });
  const J0 = () => (Tracker.journey() ? Tracker.journey().dest : '');

  /* ================= NEW ALERTS → notify ================= */
  function onNewAlert(a) {
    const mine = new Set();
    const tj = Tracker.journey();
    if (tj) tj.legs.forEach(l => l.routeId && mine.add(l.routeId));
    Store.getTrips().slice(0, 5).forEach(tr => (tr.routeIds || []).forEach(r => mine.add(r)));
    const relevant = a.type === 'cyclone' || a.type === 'weather' || (a.routes || []).some(r => mine.has(r));
    if (relevant) A11y.notify(a.title, { type: 'alert', vibe: 'disruption', system: true, title: t('type_' + a.type) });
    else A11y.toast(a.title, 'alert');
  }
  Alerts.onChange(() => {
    if (state.current === 'home') renderAlertsSummary();
    if (state.current === 'alerts') renders.alerts();
    if (state.current === 'routes') renders.routes();
  });
  Live.onChange(() => { if (state.current === 'routes') renders.routes(); if (state.current === 'home') updateHomeVehicles(); });
  window.addEventListener('goall:mypos', e => { state.myPos = { lat: e.detail.lat, lng: e.detail.lng }; });
  window.addEventListener('goall:mypos-error', () => A11y.toast(t('noLocation'), 'alert'));
  window.addEventListener('online', () => { if (state.current === 'home') renderNetBanner(); });
  window.addEventListener('offline', () => { if (state.current === 'home') renderNetBanner(); });

  /* ================= BOOT ================= */
  async function boot() {
    I18n.init();
    Dodo.fill();
    $$('.lang-select').forEach(s => { s.value = I18n.lang; });
    state.user = Store.getUser();
    if (state.user) { A11y.apply(state.user.settings); Voice.setHandsFree(!!state.user.settings.voiceMode); }
    $('#splashStatus').textContent = t('loading');

    if ('serviceWorker' in navigator && location.protocol !== 'file:') {
      navigator.serviceWorker.register('sw.js').catch(e => console.info('[GoALL] SW not registered', e.message));
    }

    const splashMin = new Promise(r => setTimeout(r, state.user ? 1200 : 2400)); // let the dodo walk on
    try { await Network.load(); }
    catch (e) { $('#splashStatus').textContent = t('noData'); return; }
    fillSelects();

    // wait (max 4 s) for Firebase to tell us who is signed in
    const authUser = await new Promise(res => {
      const c = window.GoALLCloud;
      if (!c || !c.available) return res(null);
      const timer = setTimeout(() => res(c.auth.currentUser || null), 4000);
      c.onUser(u => { clearTimeout(timer); res(u); });
    });

    Alerts.start(onNewAlert);
    Live.start();
    flushPendingReports();

    if (authUser && !state.user) {
      const prof = await Store.loadCloudProfile(authUser.uid);
      if (prof && prof.settings) { state.user = prof; A11y.apply(prof.settings); if (prof.lang) I18n.set(prof.lang); }
    }
    if (state.user && state.user.settings && state.user.settings.notifications) Alerts.registerPush(state.user.settings);
    await splashMin;
    go(state.user ? 'home' : 'welcome', { replace: true, clearHistory: true });
  }

  async function flushPendingReports() {
    const q = Store.pref('pendingReports') || [];
    const c = window.GoALLCloud;
    if (!q.length || !c || !c.available) return;
    for (const r of q) { try { r.createdAt = c.ts(); await c.db.collection('reports').add(r); } catch (e) { return; } }
    Store.pref('pendingReports', []);
  }

  window.GoALL = { go, state, Tracker, Network, Planner, Live, Alerts, Voice };
  boot();
})();
