/* Foot Provence – raccourcis vers les championnats du District de Provence.
   Aucune donnée n'est récupérée : chaque bouton ouvre la page officielle
   sur epreuves.fff.fr. Les favoris sont enregistrés sur le téléphone. */
(() => {
  'use strict';

  const app = document.getElementById('app');
  const FFF = 'https://epreuves.fff.fr/competition/engagement/';
  const FAV_KEY = 'fp-championnats';
  const TEAM_KEY = 'fp-equipes';
  const ORDER = ['Seniors', 'Vétérans & Loisir', 'Jeunes', 'Féminines', 'Futsal'];

  let data = null;

  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const read = k => { try { return JSON.parse(localStorage.getItem(k)) || []; } catch { return []; } };
  const write = (k, v) => localStorage.setItem(k, JSON.stringify(v));

  function toast(msg) {
    const t = document.getElementById('toast');
    t.textContent = msg;
    t.classList.add('on');
    clearTimeout(toast.t);
    toast.t = setTimeout(() => t.classList.remove('on'), 2200);
  }

  // ------------------------------------------------------------ rendu
  const STAR = on => `<svg viewBox="0 0 24 24" width="20" height="20"><path d="M12 3.5l2.6 5.3 5.9.9-4.2 4.1 1 5.8L12 16.9l-5.3 2.7 1-5.8-4.2-4.1 5.9-.9z" fill="${on ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>`;

  function compRow(c, favs) {
    const on = favs.includes(c.cp);
    return `<div class="row comp">
      <div class="grow"><div class="title">${esc(c.name)}</div>
        <div class="links">
          <a class="btn" href="${FFF + c.path}/classement" target="_blank" rel="noopener">Classement</a>
          <a class="btn" href="${FFF + c.path}" target="_blank" rel="noopener">Résultats</a>
        </div>
      </div>
      <button class="fav-btn ${on ? 'on' : ''}" data-fav="${esc(c.cp)}" aria-label="${on ? 'Retirer des favoris' : 'Ajouter aux favoris'}">${STAR(on)}</button>
    </div>`;
  }

  function render() {
    const favs = read(FAV_KEY);
    const teams = read(TEAM_KEY);
    const q = norm(document.getElementById('q')?.value).trim();
    const comps = data.competitions;

    let body = '';
    if (q.length >= 2) {
      const hits = comps.filter(c => norm(c.name).includes(q));
      body = hits.length
        ? `<h2>Résultats de recherche</h2><div class="card list">${hits.map(c => compRow(c, favs)).join('')}</div>`
        : `<p class="empty">Aucun championnat trouvé.</p>`;
    } else {
      const fc = comps.filter(c => favs.includes(c.cp));
      body += `<h2>Mes championnats</h2>` + (fc.length
        ? `<div class="card list">${fc.map(c => compRow(c, favs)).join('')}</div>`
        : `<div class="hint">Touche l'étoile ☆ à côté d'un championnat pour le retrouver ici.</div>`);

      body += `<h2>Mes équipes</h2>`;
      if (teams.length) {
        body += `<div class="card list">${teams.map((t, i) => `<div class="row">
          <a class="grow team-link" href="${esc(t.url)}" target="_blank" rel="noopener"><div class="title">${esc(t.name)}</div><div class="meta">Matchs et résultats de l'équipe ↗</div></a>
          <button class="del" data-del="${i}" aria-label="Supprimer ${esc(t.name)}">✕</button></div>`).join('')}</div>`;
      }
      body += `<details class="card add" ${teams.length ? '' : 'open'}>
        <summary>+ Ajouter une équipe</summary>
        <ol>
          <li>Ouvre un classement ci-dessous et touche le nom de ton équipe.</li>
          <li>Sur la page de l'équipe, touche Partager puis <b>Copier</b>.</li>
          <li>Reviens ici et colle le lien.</li>
        </ol>
        <form id="add-team">
          <input name="name" placeholder="Nom (ex. AS Rognac seniors)" required maxlength="60" autocomplete="off">
          <input name="url" type="url" placeholder="Lien de la page de l'équipe" required inputmode="url" autocomplete="off">
          <button type="submit">Ajouter</button>
        </form>
      </details>`;

      const cats = ORDER.filter(cat => comps.some(c => c.cat === cat));
      for (const cat of cats) {
        body += `<h2>${esc(cat)}</h2><div class="card list">${comps.filter(c => c.cat === cat).map(c => compRow(c, favs)).join('')}</div>`;
      }
    }
    document.getElementById('body').innerHTML = body;
  }

  function shell() {
    app.innerHTML = `
      <h1>${esc(data.district)}</h1>
      <p class="sub">Saison ${esc(data.season)} · ${data.competitions.length} championnats · résultats officiels FFF</p>
      ${installHint()}
      <label class="search">
        <svg viewBox="0 0 24 24" width="18" height="18"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="2"/><path d="M20 20l-4-4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
        <input id="q" type="search" placeholder="Rechercher un championnat (ex. U15, D2…)" autocomplete="off">
      </label>
      <div id="body"></div>
      <a class="ext" href="${esc(data.search)}" target="_blank" rel="noopener">Tous les championnats sur epreuves.fff.fr ↗</a>`;
    document.getElementById('q').addEventListener('input', render);
    render();
  }

  // Bandeau d'aide à l'installation, uniquement sur iPhone/iPad dans Safari
  function installHint() {
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    if (!ios || navigator.standalone || localStorage.getItem('fp-install-ok')) return '';
    return `<div class="install" id="install">
      <div><b>Installer l'appli sur ton iPhone</b><br>
      Dans Safari, touche <svg viewBox="0 0 24 24" width="16" height="16" aria-label="Partager"><path d="M12 3v12M7 8l5-5 5 5M5 13v6a2 2 0 002 2h10a2 2 0 002-2v-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
      puis <b>« Sur l'écran d'accueil »</b>.</div>
      <button aria-label="Fermer" data-close-install>✕</button>
    </div>`;
  }

  // ------------------------------------------------------------ actions
  app.addEventListener('click', e => {
    const fav = e.target.closest('[data-fav]');
    if (fav) {
      const cp = fav.dataset.fav;
      let list = read(FAV_KEY);
      const on = !list.includes(cp);
      list = on ? [...list, cp] : list.filter(x => x !== cp);
      write(FAV_KEY, list);
      render();
      toast(on ? 'Ajouté à « Mes championnats »' : 'Retiré des favoris');
      return;
    }
    const del = e.target.closest('[data-del]');
    if (del) {
      const list = read(TEAM_KEY);
      const [t] = list.splice(+del.dataset.del, 1);
      if (t && confirm(`Supprimer « ${t.name} » ?`)) { write(TEAM_KEY, list); render(); }
      return;
    }
    if (e.target.closest('[data-close-install]')) {
      localStorage.setItem('fp-install-ok', '1');
      document.getElementById('install')?.remove();
    }
  });

  app.addEventListener('submit', e => {
    if (e.target.id !== 'add-team') return;
    e.preventDefault();
    const f = new FormData(e.target);
    const name = String(f.get('name')).trim();
    const raw = String(f.get('url')).trim();
    const m = raw.match(/https:\/\/epreuves\.fff\.fr\/\S+/);
    if (!m) { toast('Colle un lien qui commence par https://epreuves.fff.fr/'); return; }
    write(TEAM_KEY, [...read(TEAM_KEY), { name, url: m[0] }]);
    render();
    toast('Équipe ajoutée');
  });

  document.getElementById('share').onclick = async () => {
    const url = location.href.split('#')[0];
    try {
      if (navigator.share) await navigator.share({ title: 'Foot Provence', text: 'Les championnats du District de Provence', url });
      else { await navigator.clipboard.writeText(url); toast('Lien copié'); }
    } catch (err) {
      if (err.name !== 'AbortError') toast('Copie impossible');
    }
  };

  fetch('competitions.json', { cache: 'no-cache' })
    .then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(d => { data = d; shell(); })
    .catch(() => { app.innerHTML = `<p class="empty">Impossible de charger la liste. Vérifie ta connexion.</p>`; });
})();
