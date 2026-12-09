/* Foot Provence – raccourcis vers les championnats régionaux (Ligue
   Méditerranée) et du District de Provence. Aucune donnée n'est récupérée :
   chaque bouton ouvre la page officielle sur epreuves.fff.fr. Les favoris
   sont enregistrés sur le téléphone. */
(() => {
  'use strict';

  const app = document.getElementById('app');
  const FFF = 'https://epreuves.fff.fr/competition/engagement/';
  const FAV_KEY = 'fp-championnats';
  const TEAM_KEY = 'fp-equipes';
  const CATS = [
    { id: 'National', label: 'National', sub: 'Ligue 3 · N1 · N2' },
    { id: 'Régional', label: 'Régional', sub: 'Ligue Méditerranée' },
    { id: 'Seniors', label: 'Seniors', sub: 'District de Provence' },
    { id: 'Vétérans & Loisir', label: 'Vétérans', sub: 'Vétérans & Loisir' },
    { id: 'Jeunes', label: 'Jeunes', sub: 'U10 à U19' },
    { id: 'Féminines', label: 'Féminines', sub: 'Seniors et jeunes' },
    { id: 'Futsal', label: 'Futsal', sub: 'Seniors et U15' },
  ];

  let data = null;
  let filter = sessionStorage.getItem('fp-filtre') || 'all';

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

  // Badge façon numéro de maillot : R1, D2, U15, FUT…
  function badge(c) {
    const n = c.name;
    let m;
    if ((m = n.match(/^R[ée]gional (\d)/i))) return { big: 'R' + m[1], small: '' };
    if ((m = n.match(/^Ligue (\d)/i))) return { big: 'L' + m[1], small: '' };
    if ((m = n.match(/^National (\d)/i))) return { big: 'N' + m[1], small: '' };
    if ((m = n.match(/^U(\d+)F?-?U?(\d+)?F/i)) && /F\b|F-/.test(n)) return { big: 'U' + m[1], small: 'FÉM' };
    if ((m = n.match(/^U(\d+)/i))) {
      const lvl = n.match(/D[ée]partemental (\d)|Niveau (\d)|R[ée]gional ?(\d)?|Crit[ée]rium|F[ée]minines|Futsal/i);
      let small = '';
      if (lvl) small = lvl[1] ? 'D' + lvl[1] : lvl[2] ? 'N' + lvl[2] : /^r/i.test(lvl[0]) ? 'R' + (lvl[3] || '') : /crit/i.test(lvl[0]) ? 'CRIT' : /fut/i.test(lvl[0]) ? 'FUT' : 'FÉM';
      return { big: 'U' + m[1], small };
    }
    if ((m = n.match(/^Futsal D[ée]partemental (\d)/i))) return { big: 'D' + m[1], small: 'FUT' };
    if ((m = n.match(/^D[ée]partemental (\d)/i))) return { big: 'D' + m[1], small: '' };
    if (/v[ée]t[ée]ran/i.test(n)) return { big: n.match(/(\d+)/)[1], small: 'VÉT' };
    if (/loisir/i.test(n)) return { big: 'L', small: 'LOISIR' };
    if (/inter-district/i.test(n)) return { big: 'ID', small: 'FÉM' };
    if (/seniors/i.test(n)) return { big: 'S', small: 'FÉM' };
    return { big: n.slice(0, 2).toUpperCase(), small: '' };
  }

  // ------------------------------------------------------------ rendu
  const STAR = on => `<svg viewBox="0 0 24 24" width="22" height="22"><path d="M12 3.5l2.6 5.3 5.9.9-4.2 4.1 1 5.8L12 16.9l-5.3 2.7 1-5.8-4.2-4.1 5.9-.9z" fill="${on ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>`;
  const ICON_TABLE = '<svg viewBox="0 0 24 24" width="16" height="16"><path d="M4 6h16M4 12h16M4 18h16" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>';
  const ICON_BALL = '<svg viewBox="0 0 24 24" width="16" height="16"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 7.5l3.8 2.8-1.5 4.4H9.7l-1.5-4.4z" fill="currentColor"/></svg>';

  function compRow(c, favs) {
    const on = favs.includes(c.cp);
    const b = badge(c);
    return `<div class="comp cat-${slug(c.cat)}">
      <div class="jersey"><b>${esc(b.big)}</b>${b.small ? `<small>${esc(b.small)}</small>` : ''}</div>
      <div class="grow">
        <div class="title">${esc(c.name)}</div>
        <div class="links">
          <a class="btn btn-main" href="${FFF + c.path}/classement" target="_blank" rel="noopener">${ICON_TABLE}Classement</a>
          <a class="btn" href="${FFF + c.path}" target="_blank" rel="noopener">${ICON_BALL}Résultats</a>
        </div>
      </div>
      <button class="fav-btn ${on ? 'on' : ''}" data-fav="${esc(c.cp)}" aria-label="${on ? 'Retirer des favoris' : 'Ajouter aux favoris'}">${STAR(on)}</button>
    </div>`;
  }

  const slug = s => norm(s).replace(/[^a-z]+/g, '-').replace(/^-|-$/g, '');

  function section(title, sub, inner) {
    return `<section class="sec"><div class="sec-head"><h2>${esc(title)}</h2>${sub ? `<span>${esc(sub)}</span>` : ''}</div>${inner}</section>`;
  }

  function render() {
    const favs = read(FAV_KEY);
    const teams = read(TEAM_KEY);
    const q = norm(document.getElementById('q')?.value).trim();
    const comps = data.competitions;

    document.querySelectorAll('.chip').forEach(ch => ch.classList.toggle('on', ch.dataset.filter === filter));

    let body = '';
    if (q.length >= 2) {
      const hits = comps.filter(c => norm(c.name + ' ' + c.cat).includes(q) || norm(badge(c).big) === q);
      body = hits.length
        ? section('Recherche', `${hits.length} championnat${hits.length > 1 ? 's' : ''}`, `<div class="list">${hits.map(c => compRow(c, favs)).join('')}</div>`)
        : `<p class="empty">Aucun championnat trouvé.</p>`;
    } else if (filter === 'mine') {
      const fc = comps.filter(c => favs.includes(c.cp));
      body += section('Mes championnats', '', fc.length
        ? `<div class="list">${fc.map(c => compRow(c, favs)).join('')}</div>`
        : `<div class="hint">Touche l'étoile ☆ à côté d'un championnat pour le retrouver ici.</div>`);

      let teamsHtml = '';
      if (teams.length) {
        teamsHtml += `<div class="list">${teams.map((t, i) => `<div class="team">
          <a class="grow" href="${esc(t.url)}" target="_blank" rel="noopener"><div class="title">${esc(t.name)}</div><div class="meta">Matchs et résultats de l'équipe ↗</div></a>
          <button class="del" data-del="${i}" aria-label="Supprimer ${esc(t.name)}">✕</button></div>`).join('')}</div>`;
      }
      teamsHtml += `<details class="add" ${teams.length ? '' : 'open'}>
        <summary>+ Ajouter une équipe</summary>
        <ol>
          <li>Ouvre un classement et touche le nom de ton équipe.</li>
          <li>Sur la page de l'équipe, touche Partager puis <b>Copier</b>.</li>
          <li>Reviens ici et colle le lien.</li>
        </ol>
        <form id="add-team">
          <input name="name" placeholder="Nom (ex. AS Rognac seniors)" required maxlength="60" autocomplete="off">
          <input name="url" type="url" placeholder="Lien de la page de l'équipe" required inputmode="url" autocomplete="off">
          <button type="submit">Ajouter</button>
        </form>
      </details>`;
      body += section('Mes équipes', '', teamsHtml);
    } else {
      for (const cat of CATS) {
        if (filter !== 'all' && filter !== cat.id) continue;
        const list = comps.filter(c => c.cat === cat.id);
        if (list.length) body += section(cat.label, cat.sub, `<div class="list">${list.map(c => compRow(c, favs)).join('')}</div>`);
      }
    }
    document.getElementById('body').innerHTML = body;
  }

  function shell() {
    const favCount = read(FAV_KEY).length + read(TEAM_KEY).length;
    if (filter === 'all' && favCount) filter = 'mine';
    app.innerHTML = `
      <section class="hero">
        <div class="pitch" aria-hidden="true"></div>
        <p class="kicker">Saison ${esc(data.season)}</p>
        <h1>Le foot en <em>Provence</em></h1>
        <p class="hero-sub">L3 · N1 · N2 · R1 · R2 · R3 et les ${data.competitions.filter(c => !['Régional', 'National'].includes(c.cat)).length} championnats du district. Classements et résultats officiels en un geste.</p>
        <label class="search">
          <svg viewBox="0 0 24 24" width="18" height="18"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M20 20l-4-4" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>
          <input id="q" type="search" placeholder="R1, D2, U15, futsal…" autocomplete="off">
        </label>
      </section>
      ${installHint()}
      <nav class="chips" aria-label="Catégories">
        <button class="chip" data-filter="mine">★ Mes favoris</button>
        <button class="chip" data-filter="all">Tout</button>
        ${CATS.map(c => `<button class="chip" data-filter="${esc(c.id)}">${esc(c.label)}</button>`).join('')}
      </nav>
      <div id="body"></div>
      <a class="ext" href="${esc(data.search)}" target="_blank" rel="noopener">Tous les championnats du district sur epreuves.fff.fr ↗</a>`;
    document.getElementById('q').addEventListener('input', render);
    render();
  }

  // Bandeau d'aide à l'installation, uniquement sur iPhone/iPad dans Safari
  function installHint() {
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    if (!ios || navigator.standalone || localStorage.getItem('fp-install-ok')) return '';
    return `<div class="install" id="install">
      <div><b>Installe l'appli sur ton iPhone</b><br>
      Dans Safari, touche <svg viewBox="0 0 24 24" width="16" height="16" aria-label="Partager"><path d="M12 3v12M7 8l5-5 5 5M5 13v6a2 2 0 002 2h10a2 2 0 002-2v-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
      puis <b>« Sur l'écran d'accueil »</b>.</div>
      <button aria-label="Fermer" data-close-install>✕</button>
    </div>`;
  }

  // ------------------------------------------------------------ actions
  app.addEventListener('click', e => {
    const chip = e.target.closest('[data-filter]');
    if (chip) {
      filter = chip.dataset.filter;
      sessionStorage.setItem('fp-filtre', filter);
      const q = document.getElementById('q');
      if (q.value) q.value = '';
      render();
      chip.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
      return;
    }
    const fav = e.target.closest('[data-fav]');
    if (fav) {
      const cp = fav.dataset.fav;
      let list = read(FAV_KEY);
      const on = !list.includes(cp);
      list = on ? [...list, cp] : list.filter(x => x !== cp);
      write(FAV_KEY, list);
      render();
      toast(on ? 'Ajouté à « Mes favoris »' : 'Retiré des favoris');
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
      if (navigator.share) await navigator.share({ title: 'Foot Provence 360', text: 'Classements et résultats R1, R2, R3 et District de Provence', url });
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
