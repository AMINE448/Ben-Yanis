/* Jarvis · IA de poche
   Le modèle de langage tourne dans le téléphone (WebGPU, via WebLLM).
   Les messages restent sur l'appareil : seuls les fichiers du modèle sont
   téléchargés, une fois, puis gardés en cache. */
import {
  CreateWebWorkerMLCEngine,
  hasModelInCache,
  deleteModelAllInfoInCache,
} from './web-llm.js';

const MODELS = [
  {
    key: 'leger', name: 'Léger', size: '≈ 0,7 Go',
    desc: 'Rapide, pour les questions simples. Convient à la plupart des iPhone récents.',
    ids: { f16: 'Llama-3.2-1B-Instruct-q4f16_1-MLC', f32: 'Llama-3.2-1B-Instruct-q4f32_1-MLC' },
  },
  {
    key: 'equilibre', name: 'Équilibré', size: '≈ 0,9 Go', recommended: true,
    desc: 'Le meilleur compromis, bon en français. iPhone 13 ou plus récent.',
    ids: { f16: 'Qwen2.5-1.5B-Instruct-q4f16_1-MLC', f32: 'Qwen2.5-1.5B-Instruct-q4f32_1-MLC' },
  },
  {
    key: 'avance', name: 'Avancé', size: '≈ 1,7 Go',
    desc: 'Plus intelligent mais plus lent. iPhone 15 Pro ou plus récent (8 Go de mémoire).',
    ids: { f16: 'Qwen2.5-3B-Instruct-q4f16_1-MLC', f32: 'Qwen2.5-3B-Instruct-q4f32_1-MLC' },
  },
];

const SUGGESTIONS = [
  'Donne-moi 3 idées de repas rapides avec des pâtes',
  'Aide-moi à écrire un message pour décaler un rendez-vous',
  'Explique-moi simplement comment marche un crédit',
  'Fais-moi un programme de sport de 20 minutes sans matériel',
];

const LS_CHAT = 'jarvis.chat';
const LS_MODEL = 'jarvis.model';
const HISTORY_CHARS = 7000; // ≈ 2 500 tokens d'historique envoyés au modèle

const $ = s => document.querySelector(s);
const chatEl = $('#chat'), input = $('#input'), sendBtn = $('#send');
const chip = $('#modelChip'), sheet = $('#sheet'), modelsEl = $('#models');

let variant = null;       // 'f16' | 'f32' | null (pas de WebGPU)
let engine = null;
let loadedKey = null;
let loading = false;
let generating = false;
let messages = load(LS_CHAT, []);

function load(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }
function save() { localStorage.setItem(LS_CHAT, JSON.stringify(messages)); }
const modelByKey = k => MODELS.find(m => m.key === k);
const idOf = m => m.ids[variant];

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

/* ---------- affichage */
function bubble(role, text) {
  const div = document.createElement('div');
  div.className = `msg ${role}`;
  if (role === 'user') div.textContent = text; else div.innerHTML = render(text);
  chatEl.append(div);
  return div;
}
function scrollDown() { window.scrollTo({ top: document.body.scrollHeight }); }

function renderChat() {
  chatEl.innerHTML = '';
  if (!variant) return renderNoGpu();
  if (!messages.length) {
    const w = document.createElement('section');
    w.className = 'welcome';
    w.innerHTML = `
      <img src="icon.svg" alt="" width="64" height="64">
      <h1>Bonjour, je suis Jarvis</h1>
      <p>Une IA qui tourne <strong>dans ton iPhone</strong> : pas de compte, pas d'abonnement, et tes messages ne sont envoyés nulle part.</p>
      ${loadedKey ? '' : '<button class="primary" id="pick">Choisir et télécharger un modèle</button>'}
      <div class="sugg">${SUGGESTIONS.map(s => `<button type="button">${esc(s)}</button>`).join('')}</div>`;
    chatEl.append(w);
    w.querySelector('#pick')?.addEventListener('click', openSheet);
    w.querySelectorAll('.sugg button').forEach(b => b.addEventListener('click', () => {
      if (!loadedKey) return openSheet();
      input.value = b.textContent; send();
    }));
  }
  for (const m of messages) bubble(m.role, m.content);
  scrollDown();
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
  else chip.textContent = loadedKey ? `Modèle : ${modelByKey(loadedKey).name}` : 'Choisir un modèle';
}

function setComposer() {
  const ready = !!loadedKey && !loading;
  input.disabled = !ready;
  input.placeholder = ready ? 'Écris ton message…' : (loading ? 'Chargement du modèle…' : 'Choisis d\'abord un modèle');
  sendBtn.disabled = !(ready && (generating || input.value.trim()));
  sendBtn.classList.toggle('stop', generating);
  sendBtn.setAttribute('aria-label', generating ? 'Arrêter' : 'Envoyer');
}

/* ---------- choix du modèle */
async function openSheet() {
  if (!variant) return;
  sheet.showModal();
  await renderModels();
}

async function renderModels() {
  const cached = await Promise.all(MODELS.map(m => hasModelInCache(idOf(m)).catch(() => false)));
  modelsEl.innerHTML = MODELS.map((m, i) => `
    <div class="model ${m.key === loadedKey ? 'active' : ''}">
      <div class="model-top">
        <strong>${m.name}</strong>
        ${m.recommended ? '<span class="tag">conseillé</span>' : ''}
        <span class="size">${cached[i] ? '✓ dans le téléphone' : m.size}</span>
      </div>
      <p>${m.desc}</p>
      <div class="model-actions">
        ${m.key === loadedKey
          ? '<span class="ok">En service</span>'
          : `<button type="button" class="primary small" data-use="${m.key}" ${loading ? 'disabled' : ''}>${cached[i] ? 'Utiliser' : 'Télécharger'}</button>`}
        ${cached[i] ? `<button type="button" class="link" data-del="${m.key}" ${loading ? 'disabled' : ''}>Supprimer</button>` : ''}
      </div>
    </div>`).join('');
  modelsEl.querySelectorAll('[data-use]').forEach(b => b.addEventListener('click', () => { sheet.close(); useModel(b.dataset.use); }));
  modelsEl.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', () => removeModel(b.dataset.del)));
}

async function removeModel(key) {
  const m = modelByKey(key);
  if (!confirm(`Supprimer le modèle « ${m.name} » du téléphone ? Il faudra le retélécharger pour l'utiliser.`)) return;
  if (key === loadedKey) {
    await engine?.unload().catch(() => {});
    loadedKey = null; localStorage.removeItem(LS_MODEL);
  }
  await deleteModelAllInfoInCache(idOf(m)).catch(() => {});
  toast('Modèle supprimé, place libérée.');
  setChip(); setComposer(); renderChat(); renderModels();
}

function progressBox() {
  let box = $('#progress');
  if (!box) {
    box = document.createElement('section');
    box.id = 'progress'; box.className = 'progress';
    box.innerHTML = '<p class="ptitle"></p><div class="bar"><span></span></div><p class="pdetail"></p>';
    chatEl.prepend(box);
  }
  return box;
}

function frenchStatus(text) {
  if (/fetch|download/i.test(text)) return 'Téléchargement du modèle';
  if (/shader|compil/i.test(text)) return 'Préparation de la puce graphique';
  if (/cache|load/i.test(text)) return 'Chargement depuis le téléphone';
  return 'Préparation';
}

async function useModel(key) {
  const m = modelByKey(key);
  if (loading || generating) return;
  loading = true; setChip(); setComposer();
  navigator.storage?.persist?.().catch(() => {});
  const wasCached = await hasModelInCache(idOf(m)).catch(() => false);
  const box = progressBox();
  box.querySelector('.ptitle').textContent = `${wasCached ? 'Chargement' : 'Téléchargement'} du modèle ${m.name}…`;
  box.querySelector('.pdetail').textContent = wasCached ? 'Quelques secondes.' : `${m.size}. Garde l'appli ouverte et l'écran allumé.`;
  scrollTo({ top: 0 });
  const onProgress = r => {
    const box = progressBox();
    const pct = Math.round((r.progress || 0) * 100);
    box.querySelector('.bar span').style.width = pct + '%';
    box.querySelector('.ptitle').textContent = `${frenchStatus(r.text || '')} ${m.name} · ${pct} %`;
  };
  try {
    if (!engine) {
      const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
      engine = await CreateWebWorkerMLCEngine(worker, idOf(m), { initProgressCallback: onProgress });
    } else {
      engine.setInitProgressCallback(onProgress);
      await engine.reload(idOf(m));
    }
    loadedKey = key;
    localStorage.setItem(LS_MODEL, key);
    toast(`Jarvis est prêt (${m.name}). Il marche maintenant hors ligne.`);
  } catch (err) {
    console.error(err);
    const msg = String(err?.message || err);
    if (/quota|storage/i.test(msg)) toast('Plus assez de place sur l\'iPhone pour ce modèle. Libère de l\'espace ou choisis « Léger ».', 7000);
    else if (/memory|device|lost|buffer|OOM/i.test(msg)) toast('Pas assez de mémoire pour ce modèle sur cet iPhone. Essaie un modèle plus petit.', 7000);
    else if (/network|fetch|Failed to fetch/i.test(msg)) toast('Le téléchargement a été coupé. Vérifie la connexion et réessaie : il reprendra où il en était.', 7000);
    else toast('Le modèle n\'a pas pu démarrer : ' + msg.slice(0, 140), 8000);
    loadedKey = null;
  } finally {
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
    content: `Tu es Jarvis, un assistant personnel bienveillant qui fonctionne entièrement hors ligne sur l'iPhone de l'utilisateur. ` +
      `Nous sommes le ${today}. Réponds en français, de façon claire et concise, sauf si on te demande une autre langue. ` +
      `Tu n'as pas accès à Internet ni à l'actualité récente : dis-le si une question l'exige, et dis-le aussi quand tu n'es pas sûr.`,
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
  if (!messages.length) chatEl.innerHTML = '';
  messages.push({ role: 'user', content: text });
  save();
  bubble('user', text);
  input.value = ''; autosize();
  const out = bubble('assistant', '');
  out.classList.add('typing');
  scrollDown();
  generating = true; setComposer();
  let reply = '';
  let frame = 0;
  try {
    const stream = await engine.chat.completions.create({
      messages: contextFor(messages), stream: true, temperature: 0.7, max_tokens: 1024,
    });
    for await (const chunk of stream) {
      reply += chunk.choices[0]?.delta?.content || '';
      if (!frame) frame = requestAnimationFrame(() => {
        frame = 0; out.innerHTML = render(reply);
        if (innerHeight + scrollY > document.body.scrollHeight - 160) scrollDown();
      });
    }
  } catch (err) {
    console.error(err);
    if (!reply) reply = '⚠️ Je n\'ai pas pu répondre. Si ça se répète, ferme et rouvre l\'appli, ou choisis un modèle plus petit.';
  } finally {
    cancelAnimationFrame(frame);
    out.classList.remove('typing');
    reply = reply.trim() || '…';
    out.innerHTML = render(reply);
    messages.push({ role: 'assistant', content: reply });
    save();
    generating = false; setComposer(); scrollDown();
  }
}

function autosize() {
  input.style.height = 'auto';
  input.style.height = Math.min(input.scrollHeight, 160) + 'px';
}

/* ---------- événements */
$('#composer').addEventListener('submit', e => {
  e.preventDefault();
  if (generating) engine?.interruptGenerate(); else send();
});
input.addEventListener('input', () => { autosize(); setComposer(); });
input.addEventListener('keydown', e => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); }
});
chip.addEventListener('click', openSheet);
$('#newChat').addEventListener('click', () => {
  if (generating) return;
  if (messages.length && !confirm('Effacer cette conversation et en commencer une nouvelle ?')) return;
  messages = []; save(); renderChat();
});
sheet.addEventListener('click', e => { if (e.target === sheet) sheet.close(); });

/* ---------- démarrage */
async function detectGpu() {
  try {
    if (!navigator.gpu) return null;
    const adapter = await navigator.gpu.requestAdapter();
    if (!adapter) return null;
    return adapter.features.has('shader-f16') ? 'f16' : 'f32';
  } catch { return null; }
}

(async () => {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js', { scope: './' }).catch(() => {});
  variant = await detectGpu();
  setChip(); setComposer(); renderChat();
  if (!variant) { chip.disabled = true; return; }
  const saved = modelByKey(localStorage.getItem(LS_MODEL));
  if (saved && await hasModelInCache(idOf(saved)).catch(() => false)) useModel(saved.key);
})();
