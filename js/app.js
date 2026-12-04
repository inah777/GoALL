/* ==========================================================
   app.js – screen router + UI for GoALL
   Single-page app: each <section class="screen"> is a screen,
   go('id') shows it and runs its render function.
   ========================================================== */

(function () {
  'use strict';

  const $ = (sel, el = document) => el.querySelector(sel);
  const $$ = (sel, el = document) => Array.from(el.querySelectorAll(sel));
  const icon = (id, cls) => `<svg${cls ? ` class="${cls}"` : ''}><use href="#${id}"/></svg>`;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const stopName = id => (STOPS[id] ? STOPS[id].name : id);

  const MAIN_SCREENS = ['home', 'plan', 'routes', 'details', 'tracking', 'alerts', 'tickets', 'profile'];
  const NAV_FOR = { home: 'home', alerts: 'home', plan: 'plan', routes: 'plan', details: 'plan', tracking: 'plan', tickets: 'tickets', profile: 'profile' };

  /* ---------------- App state ---------------- */
  const state = {
    current: 'splash',
    history: [],
    user: null,
    draft: null,          // profile being built during setup
    plan: { from: 'curepipe', to: 'port-louis', mode: 'all' },
    results: [],
    usedFallback: false,
    tab: 'fastest',
    selected: null,       // journey chosen on Route Options
    tracking: null        // running simulation
  };

  function newDraft(base) {
    return {
      name: '', email: '', phone: '',
      hasDisability: null, disabilities: [], otherNeed: '',
      settings: { ...DEFAULT_SETTINGS },
      settingsTouched: false,
      ...(base ? JSON.parse(JSON.stringify(base)) : {})
    };
  }

  /* ================= ROUTER ================= */
  function go(id, opts = {}) {
    const next = document.getElementById(id);
    if (!next || id === state.current) { if (renders[id]) renders[id](); return; }

    if (state.current === 'tracking') stopTracking();
    if (!opts.back && !opts.replace && state.current) state.history.push(state.current);
    if (opts.clearHistory) state.history = [];

    const prev = document.getElementById(state.current);
    if (prev) prev.classList.remove('active');
    next.classList.add('active');
    next.scrollTop = 0;
    state.current = id;

    // Bottom nav
    const nav = $('#bottomNav');
    nav.hidden = !MAIN_SCREENS.includes(id);
    $$('button', nav).forEach(b => {
      if (b.dataset.nav === NAV_FOR[id]) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
    });

    if (renders[id]) renders[id]();

    // Move focus to the heading so screen-reader users know the screen changed
    const h = $('.screen-title', next);
    if (h) h.focus({ preventScroll: true });
    if (id !== 'splash') A11y.speak(next.dataset.title || '');
  }

  function back() {
    const prev = state.history.pop();
    go(prev || (state.user ? 'home' : 'welcome'), { back: true });
  }

  /* Global click delegation for data-go / data-back / data-nav */
  document.addEventListener('click', e => {
    const goEl = e.target.closest('[data-go]');
    if (goEl) { go(goEl.dataset.go); return; }
    if (e.target.closest('[data-back]')) { back(); return; }
    const navEl = e.target.closest('[data-nav]');
    if (navEl) { go(navEl.dataset.nav, { clearHistory: navEl.dataset.nav === 'home' }); }
  });

  /* ================= RENDERERS ================= */
  const renders = {};

  /* ---------- Splash ---------- */
  function startFromSplash() {
    if (state.current !== 'splash') return;
    if (state.user) go('home', { replace: true, clearHistory: true });
    else go('welcome', { replace: true, clearHistory: true });
  }
  $('#splashBtn').addEventListener('click', startFromSplash);

  /* ---------- Welcome carousel ---------- */
  let slideIdx = 0, slideTimer = null;
  function showSlide(i) {
    const slides = $$('#carousel .slide');
    const dots = $$('#dots .dot');
    slideIdx = (i + slides.length) % slides.length;
    slides.forEach((s, k) => s.classList.toggle('active', k === slideIdx));
    dots.forEach((d, k) => {
      d.classList.toggle('active', k === slideIdx);
      d.setAttribute('aria-selected', k === slideIdx ? 'true' : 'false');
    });
  }
  $$('#dots .dot').forEach((d, i) => d.addEventListener('click', () => { showSlide(i); clearInterval(slideTimer); }));
  renders.welcome = () => {
    clearInterval(slideTimer);
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      slideTimer = setInterval(() => { if (state.current === 'welcome') showSlide(slideIdx + 1); }, 3800);
    }
  };

  /* ---------- Setup: profile ---------- */
  renders['setup-profile'] = () => {
    if (!state.draft) state.draft = newDraft();
    $('#fName').value = state.draft.name;
    $('#fEmail').value = state.draft.email;
    $('#fPhone').value = state.draft.phone;
  };

  function setFieldError(inputId, msg) {
    const input = $('#' + inputId);
    $('#' + inputId + 'Err').textContent = msg || '';
    input.closest('.input-wrap').classList.toggle('invalid', !!msg);
    input.setAttribute('aria-invalid', msg ? 'true' : 'false');
  }

  $('#profileForm').addEventListener('submit', e => {
    e.preventDefault();
    const name = $('#fName').value.trim();
    const email = $('#fEmail').value.trim();
    const phone = $('#fPhone').value.trim();
    let firstBad = null;

    setFieldError('fName', name.length < 2 ? 'Please enter your name.' : '');
    if (name.length < 2) firstBad = firstBad || 'fName';

    const emailBad = email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
    setFieldError('fEmail', emailBad ? 'That email doesn’t look right.' : '');
    if (emailBad) firstBad = firstBad || 'fEmail';

    const digits = phone.replace(/[^\d]/g, '');
    const phoneBad = phone && (digits.length < 7 || digits.length > 12);
    setFieldError('fPhone', phoneBad ? 'Enter a valid phone number, e.g. +230 5712 3456.' : '');
    if (phoneBad) firstBad = firstBad || 'fPhone';

    if (firstBad) { $('#' + firstBad).focus(); A11y.speak('Please check the form.'); return; }

    Object.assign(state.draft, { name, email, phone });
    go('setup-disability');
  });

  /* ---------- Setup: do you have a disability? ---------- */
  renders['setup-disability'] = () => {
    $('#disErr').textContent = '';
    $$('input[name="hasDis"]').forEach(r => { r.checked = r.value === state.draft.hasDisability; });
  };
  $('#disNext').addEventListener('click', () => {
    const picked = $('input[name="hasDis"]:checked');
    if (!picked) { $('#disErr').textContent = 'Please choose an option.'; return; }
    state.draft.hasDisability = picked.value;
    if (picked.value === 'yes') go('setup-types');
    else { state.draft.disabilities = []; go('setup-personalise'); }
  });

  /* ---------- Setup: select disability ---------- */
  renders['setup-types'] = () => {
    $('#typesErr').textContent = '';
    $$('input[name="dis"]').forEach(c => { c.checked = state.draft.disabilities.includes(c.value); });
    $('#otherNeed').value = state.draft.otherNeed || '';
    $('#otherWrap').hidden = !$('#disOther').checked;
  };
  $('#disOther').addEventListener('change', e => { $('#otherWrap').hidden = !e.target.checked; });
  $('#typesNext').addEventListener('click', () => {
    const chosen = $$('input[name="dis"]:checked').map(c => c.value);
    if (!chosen.length) { $('#typesErr').textContent = 'Choose at least one, or go back and pick “No”.'; return; }
    const changed = chosen.join() !== state.draft.disabilities.join();
    state.draft.disabilities = chosen;
    state.draft.otherNeed = chosen.includes('other') ? $('#otherNeed').value.trim() : '';
    if (changed) state.draft.settingsTouched = false; // re-recommend
    go('setup-personalise');
  });

  /* ---------- Settings list (used by setup + profile) ---------- */
  function renderSettingsList(container, settings, onChange) {
    container.innerHTML = SETTINGS_ROWS.map(row => `
      <label class="setting">
        <span class="ci">${icon(row.icon)}</span>
        <span class="ct"><strong>${row.title}</strong><small>${row.desc}</small></span>
        <input type="checkbox" class="switch" role="switch" data-setting="${row.key}" ${settings[row.key] ? 'checked' : ''} aria-label="${row.title}">
      </label>`).join('');
    $$('input[data-setting]', container).forEach(input => {
      input.addEventListener('change', () => {
        const key = input.dataset.setting;
        settings[key] = input.checked;
        A11y.apply(settings);                       // live preview
        if (key === 'voice' && input.checked) A11y.speak('Voice guidance is on.', true);
        if (key === 'vibration' && input.checked) A11y.vibrate([120, 60, 120], true);
        onChange && onChange(settings);
      });
    });
  }

  /* ---------- Setup: personalise ---------- */
  renders['setup-personalise'] = () => {
    const d = state.draft;
    if (!d.settingsTouched) {
      d.settings = A11y.recommend(d.disabilities);
    }
    $('#recoNote').textContent = d.disabilities.length
      ? 'We’ve switched on what we recommend for you. Changes preview instantly.'
      : 'Turn on anything that would help. Changes preview instantly.';
    A11y.apply(d.settings);
    renderSettingsList($('#setupSettings'), d.settings, () => { d.settingsTouched = true; });
  };

  $('#finishSetup').addEventListener('click', () => {
    const d = state.draft;
    const user = {
      name: d.name, email: d.email, phone: d.phone,
      hasDisability: d.hasDisability, disabilities: d.disabilities, otherNeed: d.otherNeed,
      settings: d.settings,
      createdAt: (state.user && state.user.createdAt) || new Date().toISOString()
    };
    state.user = user;
    Store.saveUser(user);
    A11y.apply(user.settings);
    go('setup-done');
  });

  /* ---------- Setup: done ---------- */
  renders['setup-done'] = () => {
    const on = SETTINGS_ROWS.filter(r => state.user.settings[r.key]).map(r => r.title);
    $('#doneSummary').innerHTML = (on.length ? on : ['Standard experience']).map(t => `<li>${esc(t)}</li>`).join('');
    A11y.vibrate([100, 50, 100]);
  };
  $('#startApp').addEventListener('click', () => {
    state.draft = null;
    go('home', { clearHistory: true });
    state.history = [];
  });

  /* ---------- Home ---------- */
  function greeting() {
    const h = new Date().getHours();
    return h < 12 ? 'Good Morning,' : h < 18 ? 'Good Afternoon,' : 'Good Evening,';
  }
  const firstName = () => ((state.user && state.user.name) || 'Traveller').split(' ')[0];

  renders.home = () => {
    $('#greeting').textContent = greeting();
    $('#homeName').textContent = firstName();
    $('#avatarBtn').textContent = firstName().charAt(0).toUpperCase();
    $('#homeTo').value = '';

    const badge = $('#alertBadge');
    badge.textContent = SERVICE_ALERTS.length;

    // Show the most relevant alert (accessibility ones first for users with needs)
    const needs = (state.user && state.user.disabilities) || [];
    const top = SERVICE_ALERTS.find(a => a.accessibility && needs.length) || SERVICE_ALERTS[0];
    const strip = $('#homeAlert');
    if (top) {
      strip.hidden = false;
      strip.innerHTML = `${icon('i-alert')}<div><strong>${esc(top.title)}</strong><br>${esc(top.body)}</div>`;
      strip.onclick = () => go('alerts');
    }

    // Recent trips
    const trips = Store.getTrips().slice(0, 3);
    $('#recentTrips').innerHTML = trips.length
      ? trips.map(t => `
        <button class="card trip-mini" data-repeat="${esc(t.id)}">
          <span class="mode-ic">${icon(MODE_META[t.mode] ? MODE_META[t.mode].icon : 'i-bus')}</span>
          <span class="grow"><strong>${esc(stopName(t.from))} → ${esc(stopName(t.to))}</strong><br><span class="sub">${esc(t.title)} · ${t.duration} min</span></span>
          ${icon('i-chev')}
        </button>`).join('')
      : `<p class="sub">No trips yet. Search above or choose a transport mode to plan your first journey.</p>`;
    $$('#recentTrips [data-repeat]').forEach(b => b.addEventListener('click', () => {
      const t = Store.getTrips().find(x => x.id === b.dataset.repeat);
      if (!t) return;
      state.plan.from = t.from; state.plan.to = t.to;
      runSearch();
    }));
  };

  function matchStop(text) {
    const q = text.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    if (!q) return null;
    const ids = Object.keys(STOPS);
    const norm = id => STOPS[id].name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    return ids.find(id => norm(id) === q) || ids.find(id => norm(id).includes(q) || q.includes(norm(id))) || null;
  }

  $('#homeSearch').addEventListener('submit', e => {
    e.preventDefault();
    const id = matchStop($('#homeTo').value);
    if (!id) { A11y.notify('Sorry, I couldn’t find that place. Try Port Louis, Curepipe or Ebène.', 'alert'); return; }
    state.plan.to = id;
    if (state.plan.from === id) state.plan.from = id === 'curepipe' ? 'port-louis' : 'curepipe';
    go('plan');
  });

  $('#homeMic').addEventListener('click', () => {
    const btn = $('#homeMic');
    const ok = A11y.listen(text => {
      $('#homeTo').value = text;
      $('#homeSearch').requestSubmit();
    }, () => btn.classList.remove('listening'));
    if (ok) { btn.classList.add('listening'); A11y.toast('Listening… say where you want to go.'); }
    else A11y.toast('Voice search isn’t supported in this browser. Try Chrome or Edge.', 'alert');
  });

  $$('[data-mode]').forEach(tile => tile.addEventListener('click', () => {
    state.plan.mode = tile.dataset.mode;
    go('plan');
  }));

  /* ---------- Plan a journey ---------- */
  function fillStopSelects() {
    const opts = Object.keys(STOPS)
      .sort((a, b) => STOPS[a].name.localeCompare(STOPS[b].name))
      .map(id => `<option value="${id}">${esc(STOPS[id].name)}</option>`).join('');
    $('#fromSel').innerHTML = opts;
    $('#toSel').innerHTML = opts;
    $('#stopList').innerHTML = Object.values(STOPS).map(s => `<option value="${esc(s.name)}">`).join('');
  }

  renders.plan = () => {
    $('#fromSel').value = state.plan.from;
    $('#toSel').value = state.plan.to;
    $('#planErr').textContent = '';
    $$('#prefGrid .pref').forEach(b => b.setAttribute('aria-pressed', b.dataset.pref === state.plan.mode ? 'true' : 'false'));
  };
  $('#fromSel').addEventListener('change', e => { state.plan.from = e.target.value; });
  $('#toSel').addEventListener('change', e => { state.plan.to = e.target.value; });
  $('#swapBtn').addEventListener('click', () => {
    [state.plan.from, state.plan.to] = [state.plan.to, state.plan.from];
    renders.plan();
    A11y.speak(`From ${stopName(state.plan.from)} to ${stopName(state.plan.to)}`);
  });
  $$('#prefGrid .pref').forEach(b => b.addEventListener('click', () => {
    state.plan.mode = b.dataset.pref;
    renders.plan();
  }));
  $('#findRoutes').addEventListener('click', () => {
    if (state.plan.from === state.plan.to) {
      $('#planErr').textContent = 'Start and destination are the same. Please choose a different destination.';
      A11y.speak($('#planErr').textContent);
      return;
    }
    runSearch();
  });

  function runSearch() {
    const res = Planner.find(state.plan.from, state.plan.to, state.plan.mode);
    state.results = res.journeys;
    state.usedFallback = res.usedFallback;
    const s = (state.user && state.user.settings) || {};
    state.tab = (s.preferAccessible || state.plan.mode === 'accessible') ? 'accessible' : 'fastest';
    go('routes');
  }

  /* ---------- Route options ---------- */
  renders.routes = () => {
    $('#routesSub').textContent = `${stopName(state.plan.from)} → ${stopName(state.plan.to)}`;
    $$('#routeTabs [role="tab"]').forEach(t => t.setAttribute('aria-selected', t.dataset.tab === state.tab ? 'true' : 'false'));

    const note = $('#routesNote');
    note.hidden = !state.usedFallback;
    if (state.usedFallback) note.textContent = `No ${MODE_META[state.plan.mode].name.toLowerCase()}-only journeys for this trip, so we're showing all options.`;

    const settings = (state.user && state.user.settings) || DEFAULT_SETTINGS;
    const recoId = Planner.recommend(state.results, settings);
    const list = Planner.forTab(state.results, state.tab);
    const listEl = $('#routeList');

    if (!list.length) {
      listEl.innerHTML = `<div class="empty">${icon('i-route')}<p>${state.tab === 'accessible'
        ? 'No fully step-free journey found for this trip. Check Fastest for partly accessible options, or contact the operator for assistance.'
        : 'No journeys found between these stops.'}</p></div>`;
      if (state.tab === 'accessible') A11y.speak('No fully accessible journey found.');
      return;
    }

    listEl.innerHTML = list.map(j => {
      const first = j.legs[0];
      const ic = j.accessible && first.accessibleService ? 'i-wheel' : MODE_META[first.mode].icon;
      const tags = [];
      tags.push(`<span class="rc-tag">${icon('i-clock')}Departs in ${j.departsIn} min</span>`);
      tags.push(`<span class="rc-tag">${icon('i-swap')}${j.transfers === 0 ? 'Direct' : j.transfers + (j.transfers > 1 ? ' transfers' : ' transfer')}</span>`);
      if (j.features.stepFree && j.accessible) tags.push(`<span class="rc-tag">${icon('i-steps')}Step-free</span>`);
      if (j.features.audio) tags.push(`<span class="rc-tag">${icon('i-volume')}Audio</span>`);
      const alert = SERVICE_ALERTS.find(a => a.level === 'warning' && j.legs.some(l => a.routes.includes(l.routeId)));
      if (alert) tags.push(`<span class="rc-tag" style="color:var(--warn)">${icon('i-alert')}Delay</span>`);
      const label = `${j.title}, ${j.duration} minutes, ${j.fare} rupees, ${j.transfers === 0 ? 'direct' : j.transfers + (j.transfers > 1 ? ' transfers' : ' transfer')}${j.accessible ? ', wheelchair accessible' : ''}${j.id === recoId ? ', recommended' : ''}`;
      return `
        <button class="route-card ${j.id === recoId ? 'reco' : ''}" data-journey="${esc(j.id)}" aria-label="${esc(label)}">
          <span class="mode-ic">${icon(ic)}</span>
          <span class="grow">
            <span class="rc-top"><strong>${esc(j.title)}</strong>${j.id === recoId ? '<span class="pill pill-ok">Recommended</span>' : ''}</span>
            <span class="rc-mid"><b>${j.duration} min</b><span class="sub">MUR ${j.fare}</span></span>
            <span class="sub">${esc(stopName(j.from))} → ${esc(stopName(j.to))}</span>
            <span class="rc-tags">${tags.join('')}</span>
          </span>
          <span class="rc-end">${icon('i-chev')}${j.accessible ? icon('i-wheel', 'wheel') : ''}</span>
        </button>`;
    }).join('');

    $$('[data-journey]', listEl).forEach(b => b.addEventListener('click', () => {
      state.selected = state.results.find(j => j.id === b.dataset.journey);
      go('details');
    }));
  };
  $$('#routeTabs [role="tab"]').forEach(t => t.addEventListener('click', () => {
    state.tab = t.dataset.tab;
    renders.routes();
    A11y.speak(t.textContent);
  }));

  /* ---------- Accessibility details ---------- */
  renders.details = () => {
    const j = state.selected;
    if (!j) { back(); return; }
    const first = j.legs[0];
    $('#detailSummary').innerHTML = `
      <span class="mode-ic">${icon(MODE_META[first.mode].icon)}</span>
      <div class="grow"><strong>${esc(j.title)}</strong>
      <p class="sub">${esc(stopName(j.from))} → ${esc(stopName(j.to))} · ${j.duration} min · MUR ${j.fare}</p></div>`;

    const f = j.features;
    const rows = [
      { ic: 'i-wheel',  name: 'Wheelchair Ramp / Low Floor', val: f.wheelchair ? 'yes' : f.partial.wheelchair ? 'part' : 'no' },
      { ic: 'i-seat',   name: 'Priority Seating',            val: f.priority ? 'yes' : 'no' },
      { ic: 'i-volume', name: 'Audio Announcements',         val: f.audio ? 'yes' : f.partial.audio ? 'part' : 'no' },
      { ic: 'i-text',   name: 'Visual & Large Display',      val: f.visual ? 'yes' : f.partial.visual ? 'part' : 'no' },
      { ic: 'i-steps',  name: 'Step-free Boarding',          val: f.stepFree ? 'yes' : 'no' }
    ];
    const word = { yes: 'available', part: 'on some parts of the journey', no: 'not available' };
    $('#featureList').innerHTML = rows.map(r => `
      <li>${icon(r.ic)}<span>${r.name}</span>
        <span class="status ${r.val}" role="img" aria-label="${word[r.val]}">${icon(r.val === 'no' ? 'i-x' : 'i-check')}</span>
      </li>`).join('');

    // Timeline of legs + stops
    const items = [];
    j.legs.forEach((leg, k) => {
      if (k > 0) items.push(`<li class="transfer">Change at ${esc(stopName(leg.stops[0]))} (allow ~5 min)</li>`);
      items.push(`<li class="leg">${esc(leg.label)} · ${leg.minutes} min</li>`);
      leg.stops.forEach((s, i) => { if (!(k > 0 && i === 0)) items.push(`<li>${esc(stopName(s))}</li>`); });
    });
    $('#legTimeline').innerHTML = items.join('');

    const warn = SERVICE_ALERTS.filter(a => j.legs.some(l => a.routes.includes(l.routeId)));
    if (warn.length) setTimeout(() => A11y.toast(warn[0].title, 'alert'), 400);
  };

  $('#selectRoute').addEventListener('click', () => {
    const j = state.selected;
    if (!j) return;
    Store.addTrip({
      id: 'T' + Date.now().toString(36).toUpperCase(),
      journeyId: j.id,
      from: j.from, to: j.to, title: j.title,
      mode: j.legs[0].mode, duration: j.duration, fare: j.fare,
      accessible: j.accessible,
      routeIds: j.legs.map(l => l.routeId),
      createdAt: new Date().toISOString()
    });
    A11y.notify(`Route selected: ${j.title}. Starting live tracking.`, 'ok');
    go('tracking');
  });

  /* ---------- Live tracking (simulated) ---------- */
  const SECONDS_PER_MINUTE = 0.7; // demo speed: 1 trip-minute = 0.7 real seconds

  function defaultJourney() {
    const leg = Planner.makeLeg(Planner.routeById('bus-120'), 'curepipe', 'port-louis');
    return Planner.buildJourney([leg]);
  }

  function journeyFromTrip(t) {
    // Rebuild a journey from a saved ticket (first matching search result)
    const res = Planner.find(t.from, t.to, 'all').journeys;
    return res.find(j => j.id === t.journeyId) || res[0] || defaultJourney();
  }

  /* Flatten a journey into a list of points with minutes from the previous point. */
  function journeyPoints(j) {
    const pts = [];
    j.legs.forEach((leg, k) => {
      leg.stops.forEach((s, i) => {
        if (k > 0 && i === 0) { pts[pts.length - 1].transferAfter = 5; return; }
        pts.push({ id: s, x: STOPS[s].x, y: STOPS[s].y, mins: i === 0 ? 0 : leg.minPerStop, leg: k });
      });
    });
    return pts;
  }

  function drawMap(j, pts) {
    const svg = $('#map');
    const land = `<path d="M95 38 C140 0 232 8 272 58 C322 108 334 200 324 270 C314 342 302 400 252 412 C192 424 118 384 88 322 C58 262 38 200 52 140 C60 98 70 58 95 38Z" fill="#f4f1fb" stroke="#c9bff0" stroke-width="2"/>`;
    const allRoutes = ROUTES.map(r => `<polyline points="${r.stops.map(s => STOPS[s].x + ',' + STOPS[s].y).join(' ')}" fill="none" stroke="#d8d0f2" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`).join('');
    const path = `<polyline id="jPath" points="${pts.map(p => p.x + ',' + p.y).join(' ')}" fill="none" stroke="#7c3aed" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>`;
    const stops = Object.keys(STOPS).map(id => {
      const s = STOPS[id];
      const on = pts.some(p => p.id === id);
      return `<circle cx="${s.x}" cy="${s.y}" r="${on ? 5 : 3}" fill="${on ? '#fff' : '#b9addf'}" stroke="${on ? '#7c3aed' : 'none'}" stroke-width="3"/>
              <text class="map-label" x="${s.x + 9}" y="${s.y + 4}" ${on ? '' : 'opacity=".55"'}>${esc(s.name)}</text>`;
    }).join('');
    const end = pts[pts.length - 1];
    const dest = `<g transform="translate(${end.x - 12} ${end.y - 30})" style="color:#7c3aed"><svg width="24" height="28" viewBox="0 0 24 24"><path d="M12 22s-7-6.2-7-12a7 7 0 0 1 14 0c0 5.8-7 12-7 12z" fill="#7c3aed" stroke="#fff" stroke-width="1.5"/><circle cx="12" cy="10" r="2.6" fill="#fff" stroke="none"/></svg></g>`;
    const busIc = MODE_META[j.legs[0].mode].icon;
    const bus = `<g id="busMarker" transform="translate(${pts[0].x} ${pts[0].y})">
        <circle r="17" fill="#7c3aed" opacity=".2"><animate attributeName="r" values="14;22;14" dur="2s" repeatCount="indefinite"/></circle>
        <circle r="14" fill="#5b21b6" stroke="#fff" stroke-width="3"/>
        <g style="color:#fff"><svg x="-9" y="-9" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><use href="#${busIc}"/></svg></g>
      </g>`;
    svg.innerHTML = `<rect width="360" height="430" fill="#dbeafe"/>${land}${allRoutes}${path}${stops}${dest}${bus}`;
  }

  function startTracking(j) {
    stopTracking();
    const pts = journeyPoints(j);
    drawMap(j, pts);

    // Cumulative minutes for each point (including transfer waits)
    const cum = [0];
    for (let i = 1; i < pts.length; i++) cum[i] = cum[i - 1] + pts[i].mins + (pts[i - 1].transferAfter || 0);
    const total = cum[cum.length - 1];

    const first = j.legs[0];
    $('#trackIc').innerHTML = icon(MODE_META[first.mode].icon);
    $('#trackTitle').textContent = j.title;
    $('#trackOD').textContent = `${stopName(j.from)} → ${stopName(j.to)}`;

    const t = { j, pts, cum, total, start: performance.now(), lastAnnounced: 0, raf: null, done: false };
    state.tracking = t;

    const marker = $('#busMarker');
    const tick = now => {
      if (state.tracking !== t) return;
      const elapsed = Math.min(total, (now - t.start) / 1000 / SECONDS_PER_MINUTE); // trip minutes
      // which segment are we in?
      let i = 1;
      while (i < cum.length - 1 && elapsed >= cum[i]) i++;
      const segStart = cum[i - 1] + (pts[i - 1].transferAfter || 0);
      const segLen = Math.max(0.01, cum[i] - segStart);
      const f = Math.max(0, Math.min(1, (elapsed - segStart) / segLen));
      const a = pts[i - 1], b = pts[i];
      const x = a.x + (b.x - a.x) * f, y = a.y + (b.y - a.y) * f;
      marker.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)})`);

      const nextIdx = elapsed >= total ? cum.length - 1 : i;
      const etaNext = Math.max(0, Math.ceil(cum[nextIdx] - elapsed));
      const remain = Math.max(0, Math.ceil(total - elapsed));
      $('#trackBar').style.width = (elapsed / total * 100).toFixed(1) + '%';

      if (elapsed >= total) {
        $('#nextStop').textContent = stopName(pts[pts.length - 1].id);
        $('#nextEta').textContent = 'now';
        $('#trackStatus').textContent = 'Arrived';
        $('#trackRemain').textContent = 'You have reached your destination.';
        if (!t.done) {
          t.done = true;
          A11y.notify(`You have arrived at ${stopName(pts[pts.length - 1].id)}.`, 'ok');
        }
        return;
      }

      const waitingTransfer = elapsed < segStart; // standing at a transfer stop
      $('#nextStop').textContent = stopName(b.id);
      $('#nextEta').textContent = etaNext <= 0 ? 'now' : `${etaNext} min`;
      $('#trackStatus').textContent = waitingTransfer ? 'Transfer' : etaNext <= 1 ? 'Arriving' : 'On Route';
      $('#trackStatus').className = 'pill ' + (waitingTransfer ? 'pill-warn' : 'pill-ok');
      $('#trackRemain').textContent = `${remain} min to ${stopName(pts[pts.length - 1].id)} · Stop ${i} of ${pts.length - 1}`;

      // Announce each upcoming stop once (voice + vibration + toast)
      if (etaNext <= 1 && t.lastAnnounced < i) {
        t.lastAnnounced = i;
        const isLast = i === pts.length - 1;
        const transfer = pts[i].transferAfter ? ` Change here for ${j.legs[pts[i].leg + 1].label}.` : '';
        A11y.notify(`${isLast ? 'Your stop' : 'Next stop'}: ${stopName(b.id)}.${transfer}`, isLast || transfer ? 'alert' : '');
      }
      t.raf = requestAnimationFrame(tick);
    };
    t.raf = requestAnimationFrame(tick);
  }

  function stopTracking() {
    if (state.tracking && state.tracking.raf) cancelAnimationFrame(state.tracking.raf);
    state.tracking = null;
  }

  renders.tracking = () => {
    const j = state.selected
      || (Store.getTrips()[0] && journeyFromTrip(Store.getTrips()[0]))
      || defaultJourney();
    state.selected = j;
    startTracking(j);
  };
  $('#restartTrack').addEventListener('click', () => { if (state.selected) startTracking(state.selected); });

  /* ---------- Alerts ---------- */
  renders.alerts = () => {
    const ic = { warning: 'i-alert', info: 'i-info', ok: 'i-check' };
    $('#alertList').innerHTML = SERVICE_ALERTS.map(a => `
      <article class="card alert-item">
        <span class="ai ${a.level}">${icon(ic[a.level])}</span>
        <div>
          <strong>${esc(a.title)}</strong>
          <p>${esc(a.body)}</p>
          <p class="meta">${esc(a.time)} · ${a.routes.map(id => esc(Planner.routeById(id).label)).join(', ')}${a.accessibility ? ' · <b>Accessibility</b>' : ''}</p>
        </div>
      </article>`).join('') + '<p class="hint">Sample alerts for the demo.</p>';
  };

  /* ---------- Tickets ---------- */
  function hashCode(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  /* Draws a QR-style pattern from the ticket id (decorative, not a real QR code). */
  function qrSvg(id) {
    const n = 21, size = 4;
    let seed = hashCode(id);
    const rand = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) / 4294967296; };
    const finder = (x, y) => `<rect x="${x * size}" y="${y * size}" width="${7 * size}" height="${7 * size}" fill="#1e1633"/><rect x="${(x + 1) * size}" y="${(y + 1) * size}" width="${5 * size}" height="${5 * size}" fill="#fff"/><rect x="${(x + 2) * size}" y="${(y + 2) * size}" width="${3 * size}" height="${3 * size}" fill="#1e1633"/>`;
    const inFinder = (x, y) => (x < 8 && y < 8) || (x > 12 && y < 8) || (x < 8 && y > 12);
    let cells = '';
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      if (!inFinder(x, y) && rand() > 0.5) cells += `<rect x="${x * size}" y="${y * size}" width="${size}" height="${size}"/>`;
    }
    return `<svg class="qr" viewBox="0 0 ${n * size} ${n * size}" role="img" aria-label="Ticket code ${esc(id)}"><rect width="100%" height="100%" fill="#fff"/><g fill="#1e1633">${cells}</g>${finder(0, 0)}${finder(14, 0)}${finder(0, 14)}</svg>`;
  }

  renders.tickets = () => {
    const trips = Store.getTrips();
    const el = $('#ticketList');
    if (!trips.length) {
      el.innerHTML = `<div class="empty">${icon('i-ticket')}<p>No tickets yet. Plan a journey and tap <b>Select This Route</b>.</p>
        <button class="btn btn-primary mt" data-go="plan">Plan a Journey</button></div>`;
      return;
    }
    el.innerHTML = trips.map(t => `
      <article class="card ticket">
        ${qrSvg(t.id)}
        <div class="grow">
          <strong>${esc(stopName(t.from))} → ${esc(stopName(t.to))}</strong>
          <p class="sub">${esc(t.title)}</p>
          <p class="sub">${t.duration} min · MUR ${t.fare}${t.accessible ? ' · ♿ step-free' : ''}</p>
          <p class="sub">${new Date(t.createdAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })} · #${esc(t.id)}</p>
          <div class="ticket-actions"><button class="btn btn-ghost btn-sm" data-track="${esc(t.id)}">${icon('i-pin')}Track</button></div>
        </div>
      </article>`).join('') +
      `<button class="btn btn-ghost btn-block" id="clearTrips">Clear tickets</button>
       <p class="hint">Demo tickets – not valid for travel.</p>`;

    $$('[data-track]', el).forEach(b => b.addEventListener('click', () => {
      const t = Store.getTrips().find(x => x.id === b.dataset.track);
      if (t) { state.selected = journeyFromTrip(t); go('tracking'); }
    }));
    $('#clearTrips').addEventListener('click', () => { Store.clearTrips(); renders.tickets(); A11y.toast('Tickets cleared.'); });
  };

  /* ---------- Profile ---------- */
  renders.profile = () => {
    const u = state.user;
    if (!u) return;
    $('#profName').textContent = u.name;
    $('#profAvatar').textContent = u.name.charAt(0).toUpperCase();
    $('#profContact').textContent = [u.email, u.phone].filter(Boolean).join(' · ') || 'No contact details';
    const needs = u.disabilities || [];
    $('#profNeeds').innerHTML = needs.length
      ? needs.map(n => `<span class="chip">${icon(NEEDS_META[n].icon)}${esc(n === 'other' && u.otherNeed ? u.otherNeed : NEEDS_META[n].name)}</span>`).join('')
      : '<p class="sub">None selected</p>';
    renderSettingsList($('#profileSettings'), u.settings, () => Store.saveUser(u));
    $('#syncState').textContent = window.GoALLCloud ? window.GoALLCloud.status : '';
    resetArmed = false;
    $('#resetApp').lastChild.textContent = 'Reset app';
  };

  $('#redoSetup').addEventListener('click', () => {
    state.draft = newDraft(state.user);
    state.draft.settingsTouched = true; // keep their current settings
    go('setup-profile');
  });

  $('#testVoice').addEventListener('click', () => {
    A11y.toast('This is how GoALL notifications look.', 'alert');
    A11y.speak('Next stop: Quatre Bornes. Arriving in 4 minutes.', true);
    A11y.vibrate([200, 100, 200], true);
  });

  let resetArmed = false;
  $('#resetApp').addEventListener('click', () => {
    const btn = $('#resetApp');
    if (!resetArmed) {
      resetArmed = true;
      btn.lastChild.textContent = 'Tap again to confirm reset';
      setTimeout(() => { resetArmed = false; if (btn.isConnected) btn.lastChild.textContent = 'Reset app'; }, 4000);
      return;
    }
    Store.resetAll();
    state.user = null; state.draft = null; state.selected = null;
    A11y.apply(DEFAULT_SETTINGS);
    go('welcome', { clearHistory: true });
    state.history = [];
  });

  /* ================= BOOT ================= */
  function init() {
    fillStopSelects();
    state.user = Store.getUser();
    if (state.user) A11y.apply(state.user.settings);
    $('.screen-title', $('#splash')).focus({ preventScroll: true });
    setTimeout(startFromSplash, state.user ? 1200 : 2600);
  }

  // Expose a tiny API for debugging in the console
  window.GoALL = { go, state };
  init();
})();
