/* ==========================================================
   dodo.js – GoALL's mascot, an original SVG dodo
   Usage in HTML:  <span data-dodo="walk"></span>
                   <span data-dodo="hop" data-dodo-extra="confetti"></span>
   Poses: walk | wave | hop | idle      Extras: umbrella | sun | confetti
   Animations are pure CSS (see "Dodo" in style.css) and stop
   automatically when the user prefers reduced motion.
   ========================================================== */

const Dodo = (function () {
  function svg(pose, extra, label) {
    const umbrella = extra === 'umbrella' ? `
      <g class="dd-umbrella">
        <path d="M58 76 L62 14" stroke="#0B1220" stroke-width="3" stroke-linecap="round"/>
        <path d="M22 26 Q60 -10 100 22 Q92 18 86 24 Q80 16 72 22 Q66 14 58 20 Q50 14 44 22 Q36 16 30 24 Q26 20 22 26Z" fill="#FACC15" stroke="#0B1220" stroke-width="2.5" stroke-linejoin="round"/>
        <g class="dd-drops" fill="#93C5FD"><path d="M14 40 l-3 7 a3.5 3.5 0 1 0 6 0z"/><path d="M104 36 l-3 7 a3.5 3.5 0 1 0 6 0z"/><path d="M114 60 l-3 7 a3.5 3.5 0 1 0 6 0z"/></g>
      </g>` : '';
    const sun = extra === 'sun' ? `
      <g class="dd-shades"><rect x="93" y="38" width="16" height="9" rx="4" fill="#0B1220"/><path d="M93 42 L86 40" stroke="#0B1220" stroke-width="2.5"/></g>` : '';
    const confetti = extra === 'confetti' ? `
      <g class="dd-confetti">
        <rect x="18" y="14" width="6" height="10" rx="2" fill="#FACC15"/><rect x="110" y="10" width="6" height="10" rx="2" fill="#60A5FA" transform="rotate(30 113 15)"/>
        <circle cx="40" cy="8" r="4" fill="#F472B6"/><circle cx="124" cy="34" r="3.5" fill="#FACC15"/><rect x="6" y="44" width="5" height="9" rx="2" fill="#34D399" transform="rotate(-25 8 48)"/>
      </g>` : '';
    return `<svg class="dodo dodo-${pose}" viewBox="0 0 140 140" ${label ? `role="img" aria-label="${label}"` : 'aria-hidden="true"'}>
      <ellipse class="dd-shadow" cx="66" cy="132" rx="34" ry="5" fill="#0B1220" opacity=".15"/>
      ${confetti}
      <g class="dd-all">
        <g class="dd-leg dd-leg-l"><path d="M54 106 L51 127 M51 127 L43 129 M51 127 L57 130" stroke="#F59E0B" stroke-width="5" stroke-linecap="round" fill="none"/></g>
        <g class="dd-leg dd-leg-r"><path d="M74 106 L76 127 M76 127 L68 129 M76 127 L83 130" stroke="#D97706" stroke-width="5" stroke-linecap="round" fill="none"/></g>
        <g class="dd-body">
          <path class="dd-tail" d="M24 64 C10 54 12 40 22 42 C16 32 30 28 32 40 C32 30 44 34 38 46 Z" fill="#F1F5F9" stroke="#CBD5E1" stroke-width="1.5"/>
          <ellipse cx="62" cy="80" rx="42" ry="34" fill="#8EA0C4"/>
          <ellipse cx="72" cy="90" rx="26" ry="20" fill="#CBD5E8"/>
          <g class="dd-wing"><ellipse cx="52" cy="78" rx="17" ry="11" fill="#6F82AA" transform="rotate(-18 52 78)"/></g>
        </g>
        <g class="dd-head">
          <path d="M84 62 C86 52 88 46 92 42 L102 52 C98 58 96 64 92 70 Z" fill="#8EA0C4"/>
          <circle cx="96" cy="44" r="18" fill="#8EA0C4"/>
          <circle cx="90" cy="52" r="4" fill="#FCA5A5" opacity=".7"/>
          <g class="dd-eye"><circle cx="101" cy="40" r="5.5" fill="#fff"/><circle cx="102.5" cy="40.5" r="2.8" fill="#0B1220"/></g>
          <path d="M108 38 C120 33 136 42 135 53 C134 60 128 62 125 57 C121 52 115 52 108 52 Z" fill="#FACC15" stroke="#0B1220" stroke-width="1.5"/>
          <path d="M125 57 C128 62 134 60 135 53 C133 57 129 59 125 57 Z" fill="#0B1220"/>
          <path d="M110 45 C116 44 122 45 126 47" stroke="#0B1220" stroke-width="1.2" fill="none" opacity=".5"/>
          ${sun}
        </g>
      </g>
      ${umbrella}
    </svg>`;
  }

  function fill(root) {
    (root || document).querySelectorAll('[data-dodo]').forEach(el => {
      if (el.dataset.dodoDone === el.dataset.dodo + (el.dataset.dodoExtra || '')) return;
      el.innerHTML = svg(el.dataset.dodo, el.dataset.dodoExtra, el.dataset.dodoLabel);
      el.dataset.dodoDone = el.dataset.dodo + (el.dataset.dodoExtra || '');
    });
  }

  return { svg, fill };
})();
