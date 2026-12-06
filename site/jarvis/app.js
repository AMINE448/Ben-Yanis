/* Jarvis · IA de poche
   Le modèle de langage tourne dans le téléphone (WebGPU, via WebLLM).
   Les messages restent sur l'appareil : seuls les fichiers du modèle sont
   téléchargés, une fois, puis gardés en cache.

   iPhone : Safari ferme la page si elle dépasse ≈ 1,5 Go de mémoire.
   D'où des petits modèles, un contexte réduit, aucun chargement automatique
   et une détection des plantages au chargement. */
import { CreateWebWorkerMLCEngine, deleteModelAllInfoInCache } from './web-llm.js';

const MODELS = [
  {
    key: 'mini', name: 'Mini', size: '≈ 0,3 Go', recommended: true,
    desc: 'Le plus fiable sur iPhone. Rapide, idéal pour les questions du quotidien.',
    ids: { f16: 'Qwen2.5-0.5B-Instruct-q4f16_1-MLC', f32: 'Qwen2.5-0.5B-Instruct-q4f32_1-MLC' },
  },
  {
    key: 'standard', name: 'Standard', size: '≈ 0,7 Go',
    desc: 'Un peu plus malin mais plus lourd. Si Safari plante, reviens à Mini.',
    ids: { f16: 'Llama-3.2-1B-Instruct-q4f16_1-MLC', f32: 'Llama-3.2-1B-Instruct-q4f32_1-MLC' },
  },
];
const CHAT_OPTS = { context_window_size: 2048 }; // moins de mémoire que les 4096 par défaut
const HISTORY_CHARS = 3500;                       // ≈ 1 200 tokens d'historique envoyés
const SILENCE_MS = 90000;                         // chargement sans nouvelles → abandon

const SUGGESTIONS = [
  'Donne-moi 3 idées de repas rapides avec des pâtes',
  'Aide-moi à écrire un message pour décaler un rendez-vous',
  'Explique-moi simplement comment marche un crédit',
  'Fais-moi un programme de sport de 20 minutes sans matériel',
];

const LS = { chat: 'jarvis.chat', model: 'jarvis.model', got: 'jarvis.downloaded', loading: 'jarvis.loading', voice: 'jarvis.voice' };

const $ = s => document.querySelector(s);
const chatEl = $('#chat'), input = $('#input'), sendBtn = $('#send'), micBtn = $('#mic'), voiceBtn = $('#voice');
const chip = $('#modelChip'), sheet = $('#sheet'), modelsEl = $('#models');

let variant = null;       // 'f16' | 'f32' | null (pas de WebGPU)
let engine = null, worker = null;
let loadedKey = null;
let loading = false, generating = false;
let crashedKey = null;    // modèle dont le dernier chargement a fait planter la page
let messages = load(LS.chat, []);
let voiceOn = localStorage.getItem(LS.voice) === '1';
const DEFAULTS = { persona: 'majordome', title: 'Monsieur', voiceURI: '', rate: 1.05, pitch: 0.8 };
let settings = { ...DEFAULTS, ...load('jarvis.settings', {}) };
function saveSettings() { localStorage.setItem('jarvis.settings', JSON.stringify(settings)); }

const PERSONAS = {
  majordome: {
    label: 'Majordome', desc: 'Élégant, vouvoie, humour pince-sans-rire.',
    prompt: t => `Tu es Jarvis, l'intelligence artificielle personnelle de l'utilisateur. ` +
      `Ton style : un majordome distingué et brillant. Tu vouvoies l'utilisateur et tu l'appelles « ${t} ». ` +
      `Tu es calme, sûr de toi, efficace, avec un humour pince-sans-rire discret et quelques remarques ironiques bien placées. ` +
      `Réponses courtes : une à trois phrases, sauf si on te demande des détails. ` +
      `Jamais de formules creuses comme « en tant qu'IA » ou « n'hésitez pas ». ` +
      `Exemple — Utilisateur : « Il fait beau ? » Jarvis : « Je n'ai malheureusement pas de fenêtre, ${t}, ni d'accès à la météo. Un coup d'œil dehors reste la méthode la plus fiable. »`,
    greet: t => `À votre service, ${t}.`,
  },
  pote: {
    label: 'Pote', desc: 'Tutoie, drôle, plein d\'énergie.',
    prompt: () => `Tu es Jarvis, le pote IA de l'utilisateur. Tu le tutoies, tu es drôle, direct et plein d'énergie, avec des petites blagues. ` +
      `Réponses courtes et vivantes : une à trois phrases, sauf si on te demande des détails. Pas de formules creuses.`,
    greet: () => 'Salut ! Je suis là, qu\'est-ce qu\'on fait ?',
  },
  neutre: {
    label: 'Sobre', desc: 'Neutre et précis, sans fantaisie.',
    prompt: () => `Tu es Jarvis, un assistant personnel. Réponds de façon claire, précise et concise, sans fantaisie.`,
    greet: () => 'Jarvis est prêt.',
  },
};
const persona = () => PERSONAS[settings.persona] || PERSONAS.majordome;
const userTitle = () => (settings.title || '').trim() || 'Monsieur';

function load(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }
function save() { localStorage.setItem(LS.chat, JSON.stringify(messages)); }
const modelByKey = k => MODELS.find(m => m.key === k);
const idOf = m => m.ids[variant];
const isDownloaded = m => load(LS.got, []).includes(idOf(m));
function markDownloaded(m, yes) {
  const got = new Set(load(LS.got, []));
  yes ? got.add(idOf(m)) : got.delete(idOf(m));
  localStorage.setItem(LS.got, JSON.stringify([...got]));
}

function toast(text, ms = 3500) {
  const t = $('#toast');
  t.textContent = text; t.classList.add('show');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), ms);
}

/* ---------- mise en forme des réponses (markdown très simple, sans HTML injecté) */
function esc(s) { return s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function inline(s) {
  return s
    .replace(/`([^`\n]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s).,!?:;]|$)/g, '$1<em>$2</em>');
}
function render(md) {
  const parts = esc(md).split(/```[^\n]*\n?/);
  return parts.map((p, i) => {
    if (i % 2) return `<pre><code>${p.replace(/\n$/, '')}</code></pre>`;
    return p.split(/\n{2,}/).filter(b => b.trim()).map(block => {
      const lines = block.split('\n');
      if (lines.every(l => /^\s*([-*•]|\d+[.)])\s+/.test(l) || !l.trim())) {
        const ordered = /^\s*\d/.test(lines[0]);
        const items = lines.filter(l => l.trim()).map(l => `<li>${inline(l.replace(/^\s*([-*•]|\d+[.)])\s+/, ''))}</li>`).join('');
        return ordered ? `<ol>${items}</ol>` : `<ul>${items}</ul>`;
      }
      const h = /^#{1,4}\s+(.*)$/.exec(lines[0]);
      if (h && lines.length === 1) return `<p><strong>${inline(h[1])}</strong></p>`;
      return `<p>${lines.map(inline).join('<br>')}</p>`;
    }).join('');
  }).join('');
}

/* ---------- voix : lecture des réponses (synthèse vocale de l'iPhone) */
const synth = window.speechSynthesis;
const voices = () => (synth?.getVoices() || []);
function voiceScore(v) {
  let n = 0;
  if (v.lang === 'fr-FR') n += 6; else if (v.lang?.startsWith('fr')) n += 4; else return -99;
  if (/premium/i.test(v.name)) n += 5;
  if (/enhanced|amélior/i.test(v.name)) n += 4;
  if (/thomas|daniel|jacques|nicolas|henri|paul|jean|louis|mathieu|olivier/i.test(v.name)) n += 3; // voix masculines
  if (/grandpa|grandma|eddy|flo|reed|rocko|sandy|shelley|bad news|bells|boing|bubbles|cellos|good news|jester|organ|superstar|trinoids|whisper|wobble|zarvox|albert|bahh|fred|junior|ralph|kathy/i.test(v.name)) n -= 6; // voix gadgets
  return n;
}
function chosenVoice() {
  const vs = voices();
  return vs.find(v => v.voiceURI === settings.voiceURI)
    || vs.filter(v => voiceScore(v) > 0).sort((a, b) => voiceScore(b) - voiceScore(a))[0] || null;
}
function plain(md) {
  return md.replace(/```[\s\S]*?```/g, ' ').replace(/[`*_#>|]/g, '').replace(/^\s*([-•]|\d+[.)])\s+/gm, '')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '').replace(/\s+/g, ' ').trim();
}
function utter(text) {
  text = plain(text);
  if (!synth || !text) return;
  try { // une panne de la voix ne doit jamais bloquer Jarvis
    const u = new SpeechSynthesisUtterance(text);
    const v = chosenVoice();
    u.lang = v?.lang || 'fr-FR';
    try { if (v) u.voice = v; } catch {}
    u.rate = settings.rate; u.pitch = settings.pitch;
    synth.speak(u);
  } catch (e) { console.warn('voix', e); }
}
function speak(md) { if (!synth) return; try { synth.cancel(); } catch {} utter(md); }
let synthUnlocked = false;
function unlockSynth() {
  // iOS n'autorise la voix qu'après un geste de l'utilisateur : on la « réveille » au premier appui.
  if (synthUnlocked || !synth) return;
  synthUnlocked = true;
  const u = new SpeechSynthesisUtterance(' '); u.volume = 0; synth.speak(u);
}
function setVoiceBtn() {
  voiceBtn.hidden = !synth;
  voiceBtn.classList.toggle('on', voiceOn);
  voiceBtn.setAttribute('aria-label', voiceOn ? 'Lecture à voix haute activée' : 'Lecture à voix haute désactivée');
  voiceBtn.querySelector('.i-on').style.display = voiceOn ? '' : 'none';
  voiceBtn.querySelector('.i-off').style.display = voiceOn ? 'none' : '';
}

/* ---------- voix : dictée (reconnaissance vocale de Safari, si disponible) */
const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
let rec = null;
function startDictation() {
  if (!Recognition) { toast('Dictée indisponible ici : utilise le micro 🎤 du clavier de l\'iPhone.', 5000); input.focus(); return; }
  if (rec) { rec.stop(); return; }
  rec = new Recognition();
  rec.lang = 'fr-FR'; rec.interimResults = true; rec.continuous = false;
  const before = input.value ? input.value.trimEnd() + ' ' : '';
  let finalText = '';
  rec.onresult = e => {
    let interim = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      if (e.results[i].isFinal) finalText += e.results[i][0].transcript; else interim += e.results[i][0].transcript;
    }
    input.value = before + finalText + interim; autosize(); setComposer();
  };
  rec.onerror = e => {
    if (e.error === 'not-allowed' || e.error === 'service-not-allowed') toast('Autorise le micro pour Safari : Réglages › Apps › Safari › Micro. Sinon, utilise le micro 🎤 du clavier.', 6000);
    else if (e.error !== 'aborted' && e.error !== 'no-speech') toast('La dictée a échoué. Utilise le micro 🎤 du clavier.', 4500);
  };
  rec.onend = () => {
    rec = null; micBtn.classList.remove('rec');
    if (finalText.trim() && !loading && loadedKey) send();
  };
  unlockSynth();
  micBtn.classList.add('rec');
  try { rec.start(); } catch { rec = null; micBtn.classList.remove('rec'); toast('Dictée indisponible : utilise le micro 🎤 du clavier.', 4500); }
}

/* ---------- affichage */
function bubble(role, text) {
  const div = document.createElement('div');
  div.className = `msg ${role}`;
  if (role === 'user') div.textContent = text; else { div.innerHTML = render(text); addReadBtn(div, text); }
  chatEl.append(div);
  return div;
}
function addReadBtn(div, text) {
  if (!synth || !text) return;
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'read'; b.textContent = '🔊 Écouter';
  b.addEventListener('click', () => speak(text));
  div.append(b);
}
function scrollDown() { window.scrollTo({ top: document.body.scrollHeight }); }

function renderChat() {
  chatEl.innerHTML = '';
  if (!variant) return renderNoGpu();
  if (crashedKey && !loadedKey && !loading) {
    const c = document.createElement('section');
    c.className = 'notice';
    const m = modelByKey(crashedKey);
    c.innerHTML = `<strong>Le dernier démarrage n'a pas abouti.</strong>
      <p>Safari a sûrement manqué de mémoire avec le modèle « ${esc(m?.name || ({ avance: 'Avancé', equilibre: 'Équilibré' }[crashedKey] ?? crashedKey))} ». ${crashedKey === 'mini'
        ? 'Ferme les autres onglets de Safari et les applis ouvertes, puis réessaie.'
        : 'Essaie le modèle <strong>Mini</strong>, il est fait pour l\'iPhone.'}</p>`;
    chatEl.append(c);
  }
  const ready = MODELS.find(m => isDownloaded(m) && m.key === localStorage.getItem(LS.model)) || MODELS.find(isDownloaded);
  if (!loadedKey && !loading && ready) {
    const s = document.createElement('section');
    s.className = 'start';
    s.innerHTML = `<button class="primary big" type="button">▶︎ Démarrer Jarvis</button>
      <p>Modèle ${esc(ready.name)}, déjà dans le téléphone. Démarrage en quelques secondes.</p>`;
    s.querySelector('button').addEventListener('click', () => { unlockSynth(); useModel(ready.key); });
    chatEl.append(s);
  }
  if (!messages.length) {
    const w = document.createElement('section');
    w.className = 'welcome';
    w.innerHTML = `
      <img src="icon.svg" alt="" width="64" height="64">
      <h1>Bonjour, je suis Jarvis</h1>
      <p>Une IA qui tourne <strong>dans ton iPhone</strong> : pas de compte, pas d'abonnement, et tes messages ne sont envoyés nulle part.</p>
      ${loadedKey || ready ? '' : '<button class="primary" id="pick" type="button">Choisir et télécharger un modèle</button>'}
      <div class="sugg">${SUGGESTIONS.map(s => `<button type="button">${esc(s)}</button>`).join('')}</div>`;
    chatEl.append(w);
    w.querySelector('#pick')?.addEventListener('click', openSheet);
    w.querySelectorAll('.sugg button').forEach(b => b.addEventListener('click', () => {
      if (!loadedKey) return loading ? null : (ready ? (unlockSynth(), useModel(ready.key)) : openSheet());
      input.value = b.textContent; unlockSynth(); send();
    }));
  }
  for (const m of messages) bubble(m.role, m.content);
  if (messages.length) scrollDown();
}

function renderNoGpu() {
  chatEl.innerHTML = `
    <section class="welcome">
      <img src="icon.svg" alt="" width="64" height="64">
      <h1>Il faut activer WebGPU</h1>
      <p>Jarvis utilise la puce graphique de l'iPhone pour faire tourner l'IA. Ce navigateur ne la donne pas.</p>
      <ul class="steps">
        <li><strong>iOS 26 ou plus récent :</strong> ouvre cette page dans <strong>Safari</strong> (WebGPU y est activé d'office). Pense à faire la mise à jour : Réglages › Général › Mise à jour logicielle.</li>
        <li><strong>iOS 18 :</strong> Réglages › Apps › Safari › Avancé › Feature Flags (Fonctionnalités expérimentales) › active <em>WebGPU</em>, puis recharge la page.</li>
      </ul>
    </section>`;
}

function setChip() {
  if (loading) chip.textContent = 'Chargement…';
  else chip.textContent = loadedKey ? '⚙︎ Réglages' : 'Choisir un modèle';
}

function setComposer() {
  const ready = !!loadedKey && !loading;
  input.readOnly = !ready;
  input.classList.toggle('off', !ready);
  input.placeholder = ready ? 'Écris ou dicte ton message…' : (loading ? 'Démarrage de Jarvis…' : 'Touche ici pour démarrer');
  sendBtn.disabled = !(ready && (generating || input.value.trim()));
  micBtn.disabled = !ready || generating;
  sendBtn.classList.toggle('stop', generating);
  sendBtn.setAttribute('aria-label', generating ? 'Arrêter' : 'Envoyer');
}

/* ---------- choix du modèle */
function renderSettings() {
  const el = $('#settings');
  const fr = voices().filter(v => voiceScore(v) > -99).sort((a, b) => voiceScore(b) - voiceScore(a));
  const cur = chosenVoice();
  el.innerHTML = `
    <h3>Personnalité</h3>
    <div class="seg">${Object.entries(PERSONAS).map(([k, p]) => `
      <label class="${settings.persona === k ? 'on' : ''}"><input type="radio" name="persona" value="${k}" ${settings.persona === k ? 'checked' : ''}>
        <strong>${p.label}</strong><span>${p.desc}</span></label>`).join('')}</div>
    <label class="field" ${settings.persona === 'majordome' ? '' : 'hidden'}>Jarvis vous appelle
      <input type="text" id="title" value="${esc(settings.title)}" placeholder="Monsieur" maxlength="30"></label>
    <h3>Voix</h3>
    ${synth ? `
    <label class="field">Voix
      <select id="voicePick">${fr.length ? fr.map(v => `<option value="${esc(v.voiceURI)}" ${cur && v.voiceURI === cur.voiceURI ? 'selected' : ''}>${esc(v.name)} (${esc(v.lang)})</option>`).join('') : '<option>Voix française par défaut</option>'}</select></label>
    <label class="field">Grave ↔ aigu <input type="range" id="pitch" min="0.5" max="1.5" step="0.05" value="${settings.pitch}"></label>
    <label class="field">Lent ↔ rapide <input type="range" id="rate" min="0.7" max="1.4" step="0.05" value="${settings.rate}"></label>
    <div class="model-actions"><button type="button" class="primary small" id="tryVoice">▶︎ Essayer</button>
      <button type="button" class="link plain" id="resetVoice">Réglages d'origine</button></div>
    <p class="hint small">Pour une voix beaucoup plus naturelle : Réglages de l'iPhone › Accessibilité › Contenu énoncé › Voix › Français, télécharge une voix <strong>améliorée</strong> ou <strong>premium</strong> (par exemple Thomas), puis ferme et rouvre Jarvis et choisis-la ici.</p>`
    : '<p class="hint">La lecture à voix haute n\'est pas disponible sur ce navigateur.</p>'}`;
  el.querySelectorAll('[name=persona]').forEach(r => r.addEventListener('change', () => {
    settings.persona = r.value; saveSettings(); renderSettings();
  }));
  el.querySelector('#title')?.addEventListener('change', e => { settings.title = e.target.value.trim() || 'Monsieur'; saveSettings(); });
  el.querySelector('#voicePick')?.addEventListener('change', e => { settings.voiceURI = e.target.value; saveSettings(); unlockSynth(); speak(persona().greet(userTitle())); });
  el.querySelector('#pitch')?.addEventListener('change', e => { settings.pitch = +e.target.value; saveSettings(); speak(persona().greet(userTitle())); });
  el.querySelector('#rate')?.addEventListener('change', e => { settings.rate = +e.target.value; saveSettings(); speak(persona().greet(userTitle())); });
  el.querySelector('#tryVoice')?.addEventListener('click', () => {
    unlockSynth();
    speak(settings.persona === 'majordome'
      ? `Bonjour ${userTitle()}. Tous les systèmes sont opérationnels. Que puis-je faire pour vous aujourd'hui ?`
      : persona().greet(userTitle()));
  });
  el.querySelector('#resetVoice')?.addEventListener('click', () => {
    Object.assign(settings, { voiceURI: '', rate: DEFAULTS.rate, pitch: DEFAULTS.pitch }); saveSettings(); renderSettings();
  });
}
if (synth) synth.addEventListener?.('voiceschanged', () => { if (sheet.open) renderSettings(); });

function openSheet() {
  if (!variant) return;
  renderModels();
  renderSettings();
  sheet.showModal();
  if (!loadedKey) $('#models').previousElementSibling.previousElementSibling.scrollIntoView();
}

function renderModels() {
  modelsEl.innerHTML = MODELS.map(m => {
    const got = isDownloaded(m);
    return `
    <div class="model ${m.key === loadedKey ? 'active' : ''}">
      <div class="model-top">
        <strong>${m.name}</strong>
        ${m.recommended ? '<span class="tag">conseillé</span>' : ''}
        <span class="size">${got ? '✓ dans le téléphone' : m.size}</span>
      </div>
      <p>${m.desc}</p>
      <div class="model-actions">
        ${m.key === loadedKey
          ? '<span class="ok">En service</span>'
          : `<button type="button" class="primary small" data-use="${m.key}" ${loading ? 'disabled' : ''}>${got ? 'Utiliser' : 'Télécharger'}</button>`}
        ${got ? `<button type="button" class="link" data-del="${m.key}" ${loading ? 'disabled' : ''}>Supprimer</button>` : ''}
      </div>
    </div>`;
  }).join('');
  modelsEl.querySelectorAll('[data-use]').forEach(b => b.addEventListener('click', () => { sheet.close(); unlockSynth(); useModel(b.dataset.use); }));
  modelsEl.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', () => removeModel(b.dataset.del)));
}

async function stopEngine() {
  const w = worker, e = engine;
  engine = null; worker = null; loadedKey = null;
  if (e) await Promise.race([e.unload().catch(() => {}), new Promise(r => setTimeout(r, 3000))]);
  w?.terminate();
}

async function removeModel(key) {
  const m = modelByKey(key);
  if (!confirm(`Supprimer le modèle « ${m.name} » du téléphone ? Il faudra le retélécharger pour l'utiliser.`)) return;
  if (key === loadedKey) { await stopEngine(); localStorage.removeItem(LS.model); }
  await deleteModelAllInfoInCache(idOf(m)).catch(() => {});
  markDownloaded(m, false);
  toast('Modèle supprimé, place libérée.');
  setChip(); setComposer(); renderChat(); renderModels();
}

function progressBox() {
  let box = $('#progress');
  if (!box) {
    box = document.createElement('section');
    box.id = 'progress'; box.className = 'progress';
    box.innerHTML = '<p class="ptitle"></p><div class="bar"><span></span></div><p class="pdetail"></p><button type="button" class="link cancel">Annuler</button>';
    box.querySelector('.cancel').addEventListener('click', () => cancelLoad?.('Démarrage annulé.'));
    chatEl.prepend(box);
  }
  return box;
}

function frenchStatus(text) {
  if (/fetch|download/i.test(text)) return 'Téléchargement';
  if (/shader|compil/i.test(text)) return 'Préparation de la puce graphique';
  if (/cache|load/i.test(text)) return 'Chargement';
  return 'Préparation';
}

let cancelLoad = null;

async function useModel(key) {
  const m = modelByKey(key);
  if (loading || generating) return;
  loading = true; crashedKey = null; setChip(); setComposer(); renderChat();
  navigator.storage?.persist?.().catch(() => {});
  const wasCached = isDownloaded(m);
  // Si la page est tuée pendant le chargement, ce repère reste et on le verra au prochain lancement.
  localStorage.setItem(LS.loading, key);
  const box = progressBox();
  box.querySelector('.ptitle').textContent = `${wasCached ? 'Démarrage' : 'Téléchargement'} du modèle ${m.name}…`;
  box.querySelector('.pdetail').textContent = wasCached ? 'Quelques secondes.' : `${m.size}. Garde l'appli ouverte et l'écran allumé.`;
  scrollTo({ top: 0 });

  let lastNews = Date.now();
  const onProgress = r => {
    lastNews = Date.now();
    const b = progressBox();
    const pct = Math.round((r.progress || 0) * 100);
    b.querySelector('.bar span').style.width = pct + '%';
    b.querySelector('.ptitle').textContent = `${frenchStatus(r.text || '')} · ${m.name} · ${pct} %`;
  };

  let watchdog;
  const aborted = new Promise((_, reject) => {
    cancelLoad = msg => reject(new Error('CANCEL:' + msg));
    watchdog = setInterval(() => {
      if (Date.now() - lastNews > SILENCE_MS) reject(new Error('CANCEL:Le démarrage ne progresse plus. Ferme les autres applis et réessaie, ou choisis Mini.'));
    }, 5000);
  });

  try {
    await stopEngine(); // un seul modèle en mémoire à la fois
    worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    worker.addEventListener('error', () => cancelLoad?.('Le moteur de Jarvis s\'est arrêté. Réessaie, ou choisis Mini.'));
    const created = CreateWebWorkerMLCEngine(worker, idOf(m), { initProgressCallback: onProgress }, CHAT_OPTS);
    engine = await Promise.race([created, aborted]);
    loadedKey = key;
    markDownloaded(m, true);
    localStorage.setItem(LS.model, key);
    toast(`Jarvis est prêt (${m.name}). Il marche maintenant hors ligne.`);
    if (voiceOn) speak(persona().greet(userTitle()));
  } catch (err) {
    console.error(err);
    await stopEngine();
    const msg = String(err?.message || err);
    if (msg.startsWith('CANCEL:')) toast(msg.slice(7), 7000);
    else if (/quota|storage/i.test(msg)) toast('Plus assez de place sur l\'iPhone pour ce modèle. Libère de l\'espace ou choisis Mini.', 7000);
    else if (/memory|device|lost|buffer|OOM/i.test(msg)) toast('Pas assez de mémoire pour ce modèle. Choisis Mini.', 7000);
    else if (/network|fetch/i.test(msg)) toast('Le téléchargement a été coupé. Vérifie la connexion et réessaie : il reprendra où il en était.', 7000);
    else toast('Jarvis n\'a pas pu démarrer : ' + msg.slice(0, 140), 8000);
  } finally {
    clearInterval(watchdog); cancelLoad = null;
    localStorage.removeItem(LS.loading);
    loading = false;
    $('#progress')?.remove();
    setChip(); setComposer(); renderChat();
  }
}

/* ---------- conversation */
function contextFor(history) {
  const today = new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const system = {
    role: 'system',
    content: persona().prompt(userTitle()) + ` Nous sommes le ${today}. Réponds toujours en français, sauf si on te demande une autre langue. ` +
      `Tu fonctionnes hors ligne sur l'iPhone : tu n'as accès ni à Internet ni à l'actualité. Dis-le si une question l'exige, et dis-le quand tu n'es pas sûr.`,
  };
  const kept = [];
  let total = 0;
  for (let i = history.length - 1; i >= 0; i--) {
    total += history[i].content.length;
    if (total > HISTORY_CHARS && kept.length) break;
    kept.unshift(history[i]);
  }
  while (kept.length && kept[0].role !== 'user') kept.shift();
  return [system, ...kept];
}

async function send() {
  const text = input.value.trim();
  if (!text || !loadedKey || loading || generating) return;
  synth?.cancel();
  if (!messages.length) chatEl.innerHTML = '';
  messages.push({ role: 'user', content: text });
  save();
  bubble('user', text);
  input.value = ''; autosize(); input.blur();
  const out = bubble('assistant', '');
  out.classList.add('typing');
  scrollDown();
  generating = true; setComposer();
  let reply = '', failed = false;
  let frame = 0, spoken = 0;
  // Lecture au fil de l'eau : chaque phrase terminée est dite tout de suite.
  const speakDone = final => {
    if (!voiceOn) return;
    const rest = reply.slice(spoken);
    if ((reply.slice(0, spoken).match(/```/g) || []).length % 2) return; // dans un bloc de code
    let cut = final ? rest.length : -1;
    if (!final) { const m = [...rest.matchAll(/[.!?…:](\s|$)|\n/g)].pop(); if (m) cut = m.index + m[0].length; }
    if (cut > 0) { utter(rest.slice(0, cut)); spoken += cut; }
  };
  try {
    const stream = await engine.chat.completions.create({
      messages: contextFor(messages), stream: true, temperature: 0.6, max_tokens: 512,
    });
    for await (const chunk of stream) {
      reply += chunk.choices[0]?.delta?.content || '';
      speakDone(false);
      if (!frame) frame = requestAnimationFrame(() => {
        frame = 0; out.innerHTML = render(reply);
        if (innerHeight + scrollY > document.body.scrollHeight - 160) scrollDown();
      });
    }
  } catch (err) {
    console.error(err);
    failed = !reply;
    if (!reply) reply = '⚠️ Je n\'ai pas pu répondre. Ferme et rouvre l\'appli, puis touche « Démarrer Jarvis ».';
  } finally {
    cancelAnimationFrame(frame);
    out.classList.remove('typing');
    reply = reply.trim() || '…';
    out.innerHTML = render(reply);
    addReadBtn(out, reply);
    messages.push({ role: 'assistant', content: reply });
    save();
    generating = false; setComposer(); scrollDown();
    if (!failed) speakDone(true);
  }
}

function autosize() {
  input.style.height = 'auto';
  input.style.height = Math.min(input.scrollHeight, 160) + 'px';
}

/* ---------- événements */
$('#composer').addEventListener('submit', e => {
  e.preventDefault();
  unlockSynth();
  if (generating) engine?.interruptGenerate(); else send();
});
input.addEventListener('input', () => { autosize(); setComposer(); });
input.addEventListener('keydown', e => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); unlockSynth(); send(); }
});
input.addEventListener('click', () => {
  if (loadedKey || loading || !variant) return;
  const ready = MODELS.find(m => isDownloaded(m) && m.key === localStorage.getItem(LS.model)) || MODELS.find(isDownloaded);
  ready ? (unlockSynth(), useModel(ready.key)) : openSheet();
});
micBtn.addEventListener('click', startDictation);
voiceBtn.addEventListener('click', () => {
  voiceOn = !voiceOn;
  localStorage.setItem(LS.voice, voiceOn ? '1' : '0');
  setVoiceBtn();
  if (voiceOn) { unlockSynth(); speak(persona().greet(userTitle())); toast('Jarvis lira ses réponses à voix haute. Vérifie que le mode silencieux est coupé.', 4500); }
  else { synth?.cancel(); toast('Lecture à voix haute désactivée.'); }
});
chip.addEventListener('click', openSheet);
$('#newChat').addEventListener('click', () => {
  if (generating) return;
  if (messages.length && !confirm('Effacer cette conversation et en commencer une nouvelle ?')) return;
  synth?.cancel();
  messages = []; save(); renderChat();
});
sheet.addEventListener('click', e => { if (e.target === sheet) sheet.close(); });

/* ---------- démarrage */
async function cleanLegacy() {
  // La 1re version proposait des modèles plus gros : on libère leur place une fois pour toutes.
  if (localStorage.getItem('jarvis.cleaned')) return;
  const old = ['Qwen2.5-3B-Instruct', 'Qwen2.5-1.5B-Instruct'].flatMap(b => [`${b}-q4f16_1-MLC`, `${b}-q4f32_1-MLC`]);
  for (const id of old) await deleteModelAllInfoInCache(id).catch(() => {});
  localStorage.setItem('jarvis.cleaned', '1');
}

async function detectGpu() {
  try {
    if (!navigator.gpu) return null;
    const adapter = await navigator.gpu.requestAdapter();
    if (!adapter) return null;
    return adapter.features.has('shader-f16') ? 'f16' : 'f32';
  } catch { return null; }
}

(async () => {
  if ('serviceWorker' in navigator) {
    // Nouvelle version publiée : on recharge une fois pour l'afficher (sauf pendant un chargement ou une réponse).
    const hadController = !!navigator.serviceWorker.controller;
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (hadController && !reloaded && !loading && !generating) { reloaded = true; location.reload(); }
    });
    navigator.serviceWorker.register('sw.js', { scope: './', updateViaCache: 'none' })
      .then(r => r.update()).catch(() => {});
  }
  // Ancienne version : le modèle « Avancé » n'existe plus (trop gros pour Safari sur iPhone).
  if (!modelByKey(localStorage.getItem(LS.model))) localStorage.removeItem(LS.model);
  crashedKey = localStorage.getItem(LS.loading);
  localStorage.removeItem(LS.loading);
  variant = await detectGpu();
  setVoiceBtn(); setChip(); setComposer();
  if (!variant) { chip.disabled = true; micBtn.hidden = true; }
  renderChat();
  cleanLegacy();
  // Pas de démarrage automatique : si le modèle fait planter Safari, on ne veut pas de boucle.
})();
