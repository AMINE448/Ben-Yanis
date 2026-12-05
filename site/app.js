/* Foot Provence – classements et résultats du District de Provence.
   Application statique : lit les fichiers JSON de data/ produits par
   scripts/fetch_fff.py. Navigation par l'ancre de l'URL (#/...), ce qui
   rend chaque page partageable telle quelle. */
(() => {
  'use strict';

  const app = document.getElementById('app');
  const backBtn = document.getElementById('back');
  const TZ = 'Europe/Paris';
  const FAV_KEY = 'fp-favoris';
  const LOGO = c => `https://cdn-transverse.azureedge.net/phlogos/BC${c}.jpg`;
  const MATCH_URL = slug => `https://epreuves.fff.fr/competition/match/${slug}`;

  let index = null;
  const groups = new Map();

  // ------------------------------------------------------------ utilitaires
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const gid = (cp, ph, gp) => `${cp}_${ph}_${gp}`;

  const fmt = (o) => new Intl.DateTimeFormat('fr-FR', { timeZone: TZ, ...o });
  const fDay = fmt({ weekday: 'long', day: 'numeric', month: 'long' });
  const fShort = fmt({ weekday: 'short', day: 'numeric', month: 'short' });
  const fTime = fmt({ hour: '2-digit', minute: '2-digit' });
  const fStamp = fmt({ weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  const dayKey = d => fmt({ year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);

  function logo(code, name, cls = '') {
    const initials = esc(String(name || '?').replace(/[^A-Za-zÀ-ÿ ]/g, ' ').trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase());
    if (!code) return `<span class="logo ph ${cls}">${initials}</span>`;
    return `<img class="logo ${cls}" loading="lazy" alt="" src="${LOGO(esc(code))}" onerror="this.outerHTML='<span class=&quot;logo ph ${cls}&quot;>${initials}</span>'">`;
  }

  function toast(msg) {
    const t = document.getElementById('toast');
    t.textContent = msg;
    t.classList.add('on');
    clearTimeout(toast.t);
    toast.t = setTimeout(() => t.classList.remove('on'), 2200);
  }

  async function getJSON(url) {
    const r = await fetch(url, { cache: 'no-cache' });
    if (!r.ok) throw new Error(`${r.status} ${url}`);
    return r.json();
  }

  async function loadIndex() {
    if (!index) {
      index = await getJSON('data/index.json');
      const u = document.getElementById('updated');
      if (index.updated) u.textContent = `Mis à jour ${fStamp.format(new Date(index.updated))}`;
    }
    return index;
  }

  async function loadGroup(cp, ph, gp) {
    const id = gid(cp, ph, gp);
    if (!groups.has(id)) groups.set(id, getJSON(`data/g/${id}.json`).catch(e => { groups.delete(id); throw e; }));
    return groups.get(id);
  }

  // ------------------------------------------------------------ favoris
  const favs = () => { try { return JSON.parse(localStorage.getItem(FAV_KEY)) || []; } catch { return []; } };
  const isFav = e => favs().some(f => f.e === e);
  function toggleFav(t) {
    let list = favs();
    if (list.some(f => f.e === t.e)) list = list.filter(f => f.e !== t.e);
    else list.push(t);
    localStorage.setItem(FAV_KEY, JSON.stringify(list));
    return list.some(f => f.e === t.e);
  }

  // ------------------------------------------------------------ matchs
  // Résultat du point de vue d'une équipe : V, N, D (ou '' si non joué)
  function outcome(m, e) {
    const me = m.h.e === e ? m.h : m.a;
    const op = m.h.e === e ? m.a : m.h;
    const code = { GA: 'V', PE: 'D', NU: 'N', NL: 'N' }[me.r];
    if (code) return code;
    if (!m.p || me.b == null || op.b == null) return '';
    if (me.b !== op.b) return me.b > op.b ? 'V' : 'D';
    if (m.tab && me.t !== op.t) return me.t > op.t ? 'V' : 'D';
    return 'N';
  }

  function scoreBox(m) {
    const d = new Date(m.d);
    if (m.p && m.h.b != null && m.a.b != null) {
      const tab = m.tab && (m.h.t || m.a.t) ? `<small>t.a.b ${m.h.t}-${m.a.t}</small>` : '';
      return `<div class="score">${m.h.b} - ${m.a.b}${tab}</div>`;
    }
    const lib = (m.sl || '').trim();
    if (lib && !/^(à jouer|a jouer|prévu|programm)/i.test(lib) && (m.s !== 'A' || !m.p) && d < new Date()) {
      return `<div class="score st">${esc(lib)}</div>`;
    }
    return `<div class="score up">${m.hc === false ? '—' : fTime.format(d)}</div>`;
  }

  function matchRow(m, hi = new Set()) {
    const ho = outcome(m, m.h.e), ao = outcome(m, m.a.e);
    const cls = o => o === 'V' ? 'win' : o === 'D' ? 'lose' : '';
    const fav = hi.has(m.h.e) || hi.has(m.a.e) ? ' fav' : '';
    return `<a class="match${fav}" href="${MATCH_URL(esc(m.slug))}" target="_blank" rel="noopener">
      <div class="side h ${cls(ho)}"><span>${esc(m.h.n)}</span>${logo(m.h.c, m.h.n)}</div>
      ${scoreBox(m)}
      <div class="side a ${cls(ao)}">${logo(m.a.c, m.a.n)}<span>${esc(m.a.n)}</span></div>
    </a>`;
  }

  function matchList(list, hi) {
    if (!list.length) return '';
    let out = '', last = '';
    for (const m of [...list].sort((a, b) => a.d.localeCompare(b.d))) {
      const d = new Date(m.d);
      const k = dayKey(d);
      if (k !== last) { out += `<div class="day">${fDay.format(d)}</div>`; last = k; }
      out += matchRow(m, hi);
    }
    return `<div class="card">${out}</div>`;
  }

  function form(serie) {
    if (!serie || !serie.length) return '';
    return `<span class="form">${serie.slice(-5).map(s => `<i class="${esc(s)}">${esc(s)}</i>`).join('')}</span>`;
  }

  // ------------------------------------------------------------ pages
  async function home() {
    const idx = await loadIndex();
    setBack(false);
    document.title = 'Foot Provence · Résultats';
    const cats = new Map();
    for (const c of idx.competitions) {
      if (!cats.has(c.cat)) cats.set(c.cat, []);
      cats.get(c.cat).push(c);
    }
    const order = ['Seniors', 'Vétérans & Loisir', 'Jeunes', 'Féminines', 'Futsal'];
    const sorted = [...cats.keys()].sort((a, b) => order.indexOf(a) - order.indexOf(b));

    app.innerHTML = `
      <h1>${esc(idx.district || 'District de Provence')}</h1>
      <p class="sub">Saison ${esc(season(idx))} · ${idx.competitions.length} championnats</p>
      <label class="search">
        <svg viewBox="0 0 24 24" width="18" height="18"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="2"/><path d="M20 20l-4-4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
        <input id="q" type="search" placeholder="Rechercher un championnat ou une équipe" autocomplete="off">
      </label>
      ${installHint()}
      <div id="results"></div>
      <div id="home-body">
        <h2>Mes équipes</h2>
        <div id="favs" class="favs"></div>
        ${sorted.map(cat => `
          <h2>${esc(cat)}</h2>
          <div class="card list">${cats.get(cat).map(compLink).join('')}</div>`).join('')}
      </div>`;

    renderFavs();
    const q = document.getElementById('q');
    q.addEventListener('input', () => search(q.value));
  }

  // Bandeau d'aide à l'installation, uniquement sur iPhone/iPad dans Safari
  function installHint() {
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    if (!ios || navigator.standalone || localStorage.getItem('fp-install-ok')) return '';
    return `<div class="install" id="install">
      <div><b>Installer l'appli sur ton iPhone</b><br>
      Dans Safari, touche <svg viewBox="0 0 24 24" width="16" height="16" aria-label="Partager"><path d="M12 3v12M7 8l5-5 5 5M5 13v6a2 2 0 002 2h10a2 2 0 002-2v-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
      puis <b>« Sur l'écran d'accueil »</b>.</div>
      <button aria-label="Fermer" onclick="localStorage.setItem('fp-install-ok','1');this.parentNode.remove()">✕</button>
    </div>`;
  }

  function season(idx) {
    const s = idx.competitions.find(c => c.season)?.season;
    return s ? `${s}-${+s + 1}` : '';
  }

  function compLink(c) {
    const g = c.groups[0];
    if (!g) return '';
    const nb = c.groups.length > 1 ? `<span class="badge">${c.groups.length} poules</span>` : '';
    return `<a href="#/c/${c.cp}/${g.ph}/${g.gp}">
      <div class="grow"><div class="title">${esc(c.name)}</div></div>${nb}
      <svg class="chev" viewBox="0 0 24 24" width="18" height="18"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
    </a>`;
  }

  async function renderFavs() {
    const box = document.getElementById('favs');
    const list = favs();
    if (!list.length) {
      box.innerHTML = `<div class="hint">Ouvre un classement, touche une équipe puis ★ <b>Suivre</b> : ses derniers résultats et son prochain match s'afficheront ici.</div>`;
      return;
    }
    box.innerHTML = list.map(f => `<a class="card fav-card" data-e="${esc(f.e)}" href="#/e/${f.cp}/${f.ph}/${f.gp}/${encodeURIComponent(f.e)}">
      <div class="name">${logo(f.c, f.n)}<span>${esc(f.n)}</span><small>${esc(f.comp || '')}</small></div>
      <div class="line">Chargement…</div></a>`).join('');
    for (const f of list) {
      const el = box.querySelector(`[data-e="${CSS.escape(f.e)}"]`);
      try {
        const g = await loadGroup(f.cp, f.ph, f.gp);
        const row = g.table.find(r => r.e === f.e);
        const mine = g.matches.filter(m => m.h.e === f.e || m.a.e === f.e);
        const now = Date.now();
        const last = mine.filter(m => m.p).sort((a, b) => b.d.localeCompare(a.d))[0];
        const next = mine.filter(m => !m.p && new Date(m.d) > now - 3 * 3600e3).sort((a, b) => a.d.localeCompare(b.d))[0];
        const vs = m => esc(m.h.e === f.e ? m.a.n : m.h.n);
        const where = m => (m.h.e === f.e ? 'dom.' : 'ext.');
        let html = '';
        if (row) html += `<div class="line"><b>${row.pl}${row.pl === 1 ? 'er' : 'e'}</b> · ${row.pts} pts · ${row.j} matchs ${form(row.serie)}</div>`;
        if (last) {
          const o = outcome(last, f.e);
          html += `<div class="line">${o ? `<span class="res ${o}">${o}</span>` : ''}<b>${last.h.b}-${last.a.b}</b> contre ${vs(last)} (${where(last)})</div>`;
        }
        if (next) html += `<div class="line">Prochain : <b>${vs(next)}</b> · ${fShort.format(new Date(next.d))}${next.hc === false ? '' : ' ' + fTime.format(new Date(next.d))}</div>`;
        el.querySelector('.line').outerHTML = html || '<div class="line">Pas encore de données.</div>';
      } catch {
        el.querySelector('.line').textContent = 'Données indisponibles.';
      }
    }
  }

  let searchToken = 0;
  async function search(q) {
    const res = document.getElementById('results');
    const body = document.getElementById('home-body');
    const n = norm(q).trim();
    if (n.length < 2) { res.innerHTML = ''; body.hidden = false; return; }
    body.hidden = true;
    const token = ++searchToken;
    const comps = index.competitions.filter(c => norm(c.name).includes(n));
    let html = comps.length ? `<h2>Championnats</h2><div class="card list">${comps.map(compLink).join('')}</div>` : '';
    res.innerHTML = html + `<h2>Équipes</h2><p class="empty">Recherche…</p>`;

    // charge toutes les poules (une seule fois) pour chercher les équipes
    const all = [];
    for (const c of index.competitions) for (const g of c.groups) all.push([c, g]);
    const loaded = await Promise.all(all.map(([c, g]) => loadGroup(c.cp, g.ph, g.gp).then(d => [c, g, d]).catch(() => null)));
    if (token !== searchToken) return;
    const teams = [];
    for (const item of loaded) {
      if (!item) continue;
      const [c, g, d] = item;
      for (const r of d.table) if (norm(r.n).includes(n)) teams.push({ c, g, r });
    }
    html += `<h2>Équipes</h2>` + (teams.length
      ? `<div class="card list">${teams.slice(0, 60).map(({ c, g, r }) => `<a href="#/e/${c.cp}/${g.ph}/${g.gp}/${encodeURIComponent(r.e)}">
          ${logo(r.c, r.n)}<div class="grow"><div class="title">${esc(r.n)}</div><div class="meta">${esc(c.name)} · ${esc(g.name)}</div></div>
          <span class="badge">${r.pl}${r.pl === 1 ? 'er' : 'e'}</span></a>`).join('')}</div>`
      : `<p class="empty">Aucune équipe trouvée.</p>`);
    res.innerHTML = html;
  }

  const groupEntry = (comp, ph, gp) => comp.groups.find(x => x.ph === ph && x.gp === gp) || { ph, gp, name: '' };

  function compHeader(comp, g, ph, gp, tab) {
    const chips = comp.groups.length > 1
      ? `<div class="chips">${comp.groups.map(x => `<a class="chip ${x.ph === ph && x.gp === gp ? 'on' : ''}" href="#/c/${comp.cp}/${x.ph}/${x.gp}/${tab}">${esc(groupLabel(comp, x))}</a>`).join('')}</div>`
      : '';
    const base = `#/c/${comp.cp}/${ph}/${gp}`;
    return `<h1>${esc(comp.name)}</h1>
      <p class="sub">${esc(groupLabel(comp, groupEntry(comp, ph, gp)))}${g.jr ? ` · après ${g.jr}${g.jr === 1 ? 're' : 'e'} journée` : ''}</p>
      ${chips}
      <nav class="tabs"><a class="${tab === 'classement' ? 'on' : ''}" href="${base}/classement">Classement</a><a class="${tab === 'matchs' ? 'on' : ''}" href="${base}/matchs">Matchs</a></nav>`;
  }

  function groupLabel(comp, x) {
    const phases = new Set(comp.groups.map(g => g.ph));
    const name = (x.name || '').replace(/^poule/i, 'Poule');
    return phases.size > 1 ? `Phase ${x.phase || x.ph} · ${name}` : name;
  }

  async function competition(cp, ph, gp, tab = 'classement', j) {
    const idx = await loadIndex();
    const comp = idx.competitions.find(c => c.cp === cp);
    if (!comp) return notFound();
    const g = await loadGroup(cp, ph, gp);
    setBack(true);
    document.title = `${comp.name} · Foot Provence`;
    const hi = new Set(favs().map(f => f.e));
    let html = compHeader(comp, g, ph, gp, tab);

    if (tab === 'classement') {
      html += g.table.length ? tableHtml(g, comp, hi) : `<p class="empty">Pas de classement pour cette poule.</p>`;
    } else {
      const js = journeeList(g);
      const cur = j ? +j : defaultJournee(g, js);
      const pos = js.findIndex(x => x.n === cur);
      const list = g.matches.filter(m => m.j === cur);
      const base = `#/c/${cp}/${ph}/${gp}/matchs`;
      html += `<div class="jnav">
          <button ${pos <= 0 ? 'disabled' : ''} data-go="${pos > 0 ? js[pos - 1].n : ''}" aria-label="Journée précédente">‹</button>
          <select id="jsel" aria-label="Journée">${js.map(x => `<option value="${x.n}" ${x.n === cur ? 'selected' : ''}>${x.n}${x.n === 1 ? 're' : 'e'} journée${x.d ? ' · ' + fShort.format(new Date(x.d + 'T12:00:00')) : ''}</option>`).join('')}</select>
          <button ${pos < 0 || pos >= js.length - 1 ? 'disabled' : ''} data-go="${pos >= 0 && pos < js.length - 1 ? js[pos + 1].n : ''}" aria-label="Journée suivante">›</button>
        </div>`;
      html += list.length ? matchList(list, hi)
        : `<p class="empty">Les matchs de cette journée s'afficheront ici dès qu'ils seront publiés.</p>`;
      app.innerHTML = html;
      document.getElementById('jsel').onchange = e => go(`${base}/${e.target.value}`);
      app.querySelectorAll('[data-go]').forEach(b => b.onclick = () => b.dataset.go && go(`${base}/${b.dataset.go}`));
      return;
    }
    app.innerHTML = html;
    const t = document.getElementById('toggle');
    if (t) t.onclick = () => { const w = document.getElementById('tw'); w.classList.toggle('full'); t.textContent = w.classList.contains('full') ? 'Moins de colonnes' : 'Toutes les colonnes'; };
  }

  function journeeList(g) {
    const map = new Map(g.journees.map(x => [x.n, x]));
    for (const m of g.matches) if (!map.has(m.j)) map.set(m.j, { n: m.j, d: m.d.slice(0, 10) });
    return [...map.values()].filter(x => x.n).sort((a, b) => a.n - b.n);
  }

  function defaultJournee(g, js) {
    const withMatches = new Set(g.matches.map(m => m.j));
    const soon = new Date(Date.now() + 2 * 864e5).toISOString().slice(0, 10);
    const past = js.filter(x => withMatches.has(x.n) && (!x.d || x.d <= soon));
    if (past.length) return past[past.length - 1].n;
    return (js.find(x => withMatches.has(x.n)) || js[0] || { n: 1 }).n;
  }

  function tableHtml(g, comp, hi) {
    const rows = g.table.map(r => `<tr class="${hi.has(r.e) ? 'fav' : ''}">
      <td class="pl">${r.pl}</td>
      <td class="team"><a href="#/e/${comp.cp}/${g.ph}/${g.gp}/${encodeURIComponent(r.e)}">${logo(r.c, r.n)}<span>${esc(r.n)}</span></a></td>
      <td class="pts">${r.pts}</td><td>${r.j}</td>
      <td class="opt">${r.g}</td><td class="opt">${r.nu}</td><td class="opt">${r.pe}</td>
      <td class="opt">${r.bp}</td><td class="opt">${r.bc}</td>
      <td>${r.diff > 0 ? '+' : ''}${r.diff}</td>
      <td class="opt">${form(r.serie)}</td>
    </tr>`).join('');
    const pen = g.table.some(r => r.pen) ? `<p class="sub" style="padding:0 14px 12px">Pénalités : ${g.table.filter(r => r.pen).map(r => `${esc(r.n)} (−${r.pen})`).join(', ')}</p>` : '';
    return `<div class="card"><div class="table-wrap" id="tw"><table>
      <thead><tr><th></th><th class="team">Équipe</th><th>Pts</th><th>J</th><th class="opt">G</th><th class="opt">N</th><th class="opt">P</th><th class="opt">BP</th><th class="opt">BC</th><th>Diff</th><th class="opt">Forme</th></tr></thead>
      <tbody>${rows}</tbody></table></div>
      <button class="toggle" id="toggle">Toutes les colonnes</button>${pen}</div>
      <p class="sub" style="margin-top:10px">Classement sous réserve des procédures en cours.</p>`;
  }

  async function teamPage(cp, ph, gp, e) {
    const idx = await loadIndex();
    const comp = idx.competitions.find(c => c.cp === cp);
    if (!comp) return notFound();
    const g = await loadGroup(cp, ph, gp);
    const mine = g.matches.filter(m => m.h.e === e || m.a.e === e);
    const row = g.table.find(r => r.e === e);
    const any = mine[0] ? (mine[0].h.e === e ? mine[0].h : mine[0].a) : null;
    const name = row?.n || any?.n || 'Équipe';
    const code = row?.c || any?.c || '';
    setBack(true);
    document.title = `${name} · Foot Provence`;
    const played = mine.filter(m => m.p).sort((a, b) => b.d.localeCompare(a.d));
    const upcoming = mine.filter(m => !m.p).sort((a, b) => a.d.localeCompare(b.d));
    const on = isFav(e);
    app.innerHTML = `
      <div class="card">
        <div class="team-head">${logo(code, name, 'lg')}
          <div><h1>${esc(name)}</h1><div class="sub" style="margin:2px 0 0"><a href="#/c/${cp}/${ph}/${gp}">${esc(comp.name)} · ${esc(groupLabel(comp, groupEntry(comp, ph, gp)))}</a></div></div>
          <button class="star ${on ? 'on' : ''}" id="star">${on ? '★ Suivie' : '☆ Suivre'}</button>
        </div>
        ${row ? `<div class="stats">
          <div><b>${row.pl}<sup>${row.pl === 1 ? 'er' : 'e'}</sup></b><span>Rang</span></div>
          <div><b>${row.pts}</b><span>Points</span></div>
          <div><b>${row.g}-${row.nu}-${row.pe}</b><span>G-N-P</span></div>
          <div><b>${row.bp}:${row.bc}</b><span>Buts</span></div>
        </div>` : ''}
      </div>
      ${upcoming.length ? `<h2>À venir</h2>${matchList(upcoming.slice(0, 3), new Set([e]))}` : ''}
      <h2>Résultats</h2>
      ${played.length ? `<div class="card">${played.map(m => `<div class="day">${m.j}${m.j === 1 ? 're' : 'e'} journée · ${fDay.format(new Date(m.d))}</div>${matchRow(m, new Set())}`).join('')}</div>`
        : `<p class="empty">Aucun résultat enregistré pour l'instant.</p>`}
      <a class="ext" href="https://epreuves.fff.fr/competition/club/${esc(code)}/equipe/${encodeURIComponent(e)}" target="_blank" rel="noopener">Voir la fiche sur epreuves.fff.fr ↗</a>`;

    document.getElementById('star').onclick = ev => {
      const now = toggleFav({ cp, ph, gp, e, n: name, c: code, comp: comp.name });
      ev.currentTarget.classList.toggle('on', now);
      ev.currentTarget.textContent = now ? '★ Suivie' : '☆ Suivre';
      toast(now ? 'Équipe ajoutée à « Mes équipes »' : 'Équipe retirée');
    };
  }

  function notFound() {
    setBack(true);
    app.innerHTML = `<p class="empty">Page introuvable. <a href="#/">Retour à l'accueil</a></p>`;
  }

  function setBack(show) { backBtn.hidden = !show; }

  // ------------------------------------------------------------ routeur
  async function route() {
    const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
    try {
      if (parts[0] === 'c' && parts.length >= 4) await competition(parts[1], parts[2], parts[3], parts[4] || 'classement', parts[5]);
      else if (parts[0] === 'e' && parts.length >= 5) await teamPage(parts[1], parts[2], parts[3], parts[4]);
      else await home();
    } catch (err) {
      console.error(err);
      app.innerHTML = `<p class="empty">Impossible de charger les données pour l'instant.<br><small>${esc(err.message)}</small></p>`;
    }
  }

  let lastHash = location.hash;
  let depth = 0, replacing = false;
  const go = h => { replacing = true; location.replace(h); };
  window.addEventListener('hashchange', () => {
    if (replacing) replacing = false; else depth++;
    const sameView = lastHash.split('/').slice(0, 5).join('/') === location.hash.split('/').slice(0, 5).join('/');
    lastHash = location.hash;
    route().then(() => { if (!sameView) window.scrollTo(0, 0); });
  });

  backBtn.onclick = () => {
    if (depth > 0) { depth -= 2; history.back(); }
    else location.hash = '#/';
  };

  document.getElementById('share').onclick = async () => {
    const data = { title: document.title, text: 'Résultats du District de Provence', url: location.href };
    try {
      if (navigator.share) await navigator.share(data);
      else { await navigator.clipboard.writeText(location.href); toast('Lien copié'); }
    } catch (e) {
      if (e.name !== 'AbortError') toast('Copie impossible');
    }
  };

  route();
})();
