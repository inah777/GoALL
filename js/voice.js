/* ==========================================================
   voice.js – voice-controlled mode
   Tap the mic (or keep hands-free mode on) and say e.g.
     "Go to Port Louis" · "From Curepipe to Rose Hill"
     "When is my bus?" · "Next stop" · "Read alerts"
     "Weather" · "Choose option 1" · "Repeat" · "Help"
   Works in English, French and (basic) Kreol Morisien.
   ========================================================== */

const Voice = (function () {
  let actions = {};
  let rec = null;
  let lastReply = '';
  let handsFree = false;

  /* [intent, regex] – checked in order, all languages at once */
  const COMMANDS = [
    ['stop',     /(stop listening|goodbye|arr[eê]te|aret ekout|aret koute)/i],
    ['help',     /(help|what can i say|aide|qu.est-ce que je peux dire|ed mwa|kouma pou servi)/i],
    ['repeat',   /(repeat|say (that )?again|r[ée]p[eè]te|repete)/i],
    ['fromTo',   /(?:from|de|du|depi)\s+(.+?)\s+(?:to|à|a|jusqu.?à|ziska|al)\s+(.+)/i],
    ['goTo',     /(?:go to|take me to|travel to|plan (?:a trip )?to|trip to|aller à|aller a|emm[eè]ne-moi à|je veux aller à|mo le al|amenn mwa|al)\s+(.+)/i],
    ['choose',   /(?:choose|select|take|pick|choisir|choisis|prends|swazir|pran)\s+(?:the\s+|l.option\s+|option\s+|nimero\s+)?(\w+)/i],
    ['when',     /(when.*(bus|train|metro|tram)|next (bus|departure)|quand.*(bus|m[ée]tro)|prochain (bus|d[ée]part)|kan.*(bis|metro))/i],
    ['nextStop', /(next stop|where am i|prochain arr[eê]t|o[uù] suis.je|prosenn aret|kot mo ete)/i],
    ['alerts',   /(alert|delay|disruption|problem|alerte|retard|perturbation|reta|problem)/i],
    ['weather',  /(weather|rain|cyclone|m[ée]t[ée]o|pluie|letan|lapli|siklonn)/i],
    ['nearby',   /(near me|nearby|closest stop|pr[eè]s de moi|arr[eê]t le plus proche|pre kot mwa)/i],
    ['trips',    /(my trips|tickets|mes trajets|billets|mo bann vwayaz|tiket)/i],
    ['home',     /^(home|go home|accueil|lakaz)$/i],
    ['options',  /(read (the )?(routes|options)|lis (les )?options|lir bann opsion)/i]
  ];

  const NUM = { one: 1, first: 1, '1': 1, un: 1, premier: 1, premiere: 1, enn: 1, two: 2, second: 2, '2': 2, deux: 2, deuxieme: 2, de: 2, three: 3, third: 3, '3': 3, trois: 3, trwa: 3, fastest: 'fastest', accessible: 'accessible' };

  function init(a) { actions = a; }

  function reply(text) {
    lastReply = text;
    A11y.speak(text, true);
    A11y.toast(text);
  }

  function parse(transcripts) {
    for (const raw of transcripts) {
      const text = raw.trim().replace(/[.?!]$/, '');
      for (const [intent, re] of COMMANDS) {
        const m = text.match(re);
        if (m) return { intent, m, text };
      }
    }
    return { intent: 'unknown', text: transcripts[0] || '' };
  }

  async function handle(transcripts) {
    const { intent, m, text } = parse(transcripts);
    let out = '';
    switch (intent) {
      case 'stop': handsFree = false; out = t('vBye'); break;
      case 'help': out = t('vHelp'); break;
      case 'repeat': out = lastReply || t('vNothing'); break;
      case 'goTo': out = await actions.plan(null, m[1]); break;
      case 'fromTo': out = await actions.plan(m[1], m[2]); break;
      case 'choose': {
        const k = (m[1] || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
        out = actions.choose(NUM[k] || parseInt(k, 10) || 1);
        break;
      }
      case 'when': out = actions.when(); break;
      case 'nextStop': out = actions.nextStop(); break;
      case 'alerts': out = actions.alerts(); break;
      case 'weather': out = await actions.weather(); break;
      case 'nearby': out = await actions.nearby(); break;
      case 'trips': out = actions.go('tickets'); break;
      case 'home': out = actions.go('home'); break;
      case 'options': out = actions.readOptions(); break;
      default: out = t('vNotUnderstood', { text });
    }
    reply(out);
    return out;
  }

  function listen() {
    if (rec) { try { rec.stop(); } catch (e) { /* ignore */ } rec = null; return; }
    const fab = document.getElementById('voiceFab');
    const mic = document.getElementById('homeMic');
    const setActive = on => [fab, mic].forEach(b => b && b.classList.toggle('listening', on));
    let ended = false;
    window.speechSynthesis && window.speechSynthesis.cancel();
    rec = A11y.listen(async results => {
      await handle(results);
      if (handsFree && A11y.settings.voiceMode) {
        // listen again once speaking has finished
        const wait = () => (window.speechSynthesis && window.speechSynthesis.speaking) ? setTimeout(wait, 300) : listen();
        setTimeout(wait, 400);
      }
    }, err => {
      if (ended) return; ended = true;
      rec = null; setActive(false);
      if (err === 'not-allowed') reply(t('vMicBlocked'));
    });
    if (!rec) { reply(t('vUnsupported')); return; }
    setActive(true);
    A11y.vibrate('confirm');
  }

  function setHandsFree(on) { handsFree = on; }

  return { init, listen, handle, parse, setHandsFree, reply };
})();
