#!/usr/bin/env python3
"""Récupère les championnats du District de Provence depuis epreuves.fff.fr.

Les pages publiques du site embarquent leurs données au format JSON
(balise <script id="ng-state">). Ce script lit ces pages, en extrait
les classements et les matchs, et écrit des fichiers JSON compacts dans
site/data/ pour l'application.

Les résultats déjà connus sont conservés d'une exécution à l'autre : comme
chaque page ne montre que la semaine en cours, l'historique complet de la
saison se reconstruit au fil des passages.

Usage :
    python3 scripts/fetch_fff.py                 # tout le district
    python3 scripts/fetch_fff.py --only 457237   # une seule compétition
    python3 scripts/fetch_fff.py --html page.html  # test hors ligne
"""
from __future__ import annotations

import argparse
import json
import re
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

BASE = "https://epreuves.fff.fr"
SEARCH_URL = BASE + "/competition/engagement/rechercher?parent.cgNo=71&cgNo=74&type=championnat"
LOGO_URL = "https://cdn-transverse.azureedge.net/phlogos/BC{}.jpg"
UA = "Mozilla/5.0 (compatible; resultats-provence/1.0; usage personnel)"
DELAY = 1.5  # secondes entre deux requêtes, pour rester discret

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "site" / "data"
FALLBACK = Path(__file__).resolve().parent / "competitions.json"

LINK_RE = re.compile(r"/competition/engagement/(\d+)-([a-z0-9-]+)/phase/(\d+)/(\d+)")
STATE_RE = re.compile(r'<script id="ng-state" type="application/json">(.*?)</script>', re.S)


# ---------------------------------------------------------------- réseau

def get(url: str, tries: int = 3) -> str:
    last = None
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept-Language": "fr-FR,fr"})
            with urllib.request.urlopen(req, timeout=60) as r:
                return r.read().decode("utf-8", "replace")
        except (urllib.error.URLError, TimeoutError) as e:
            last = e
            time.sleep(5 * (i + 1))
    raise RuntimeError(f"échec {url}: {last}")


def state_of(html: str) -> dict:
    m = STATE_RE.search(html)
    if not m:
        raise ValueError("pas de bloc ng-state dans la page")
    return json.loads(m.group(1))


def body(state: dict, prefix: str) -> list[tuple[str, dict]]:
    """Corps des réponses mises en cache dont la clé commence par prefix."""
    out = []
    for k, v in state.items():
        if k.startswith("analog_GET|" + prefix) and isinstance(v, dict) and v.get("status") == 200:
            out.append((k, v.get("body") or {}))
    return out


# ---------------------------------------------------------------- découverte

def discover() -> list[dict]:
    """Liste des compétitions de la page de recherche (avec repli local)."""
    comps: dict[str, dict] = {}
    try:
        html = get(SEARCH_URL)
        for cp, slug, ph, gp in LINK_RE.findall(html):
            comps.setdefault(cp, {"cpNo": cp, "slug": f"{cp}-{slug}", "ph": ph, "gp": gp})
    except Exception as e:  # noqa: BLE001
        print("découverte impossible :", e, file=sys.stderr)
    if not comps:
        print("repli sur scripts/competitions.json", file=sys.stderr)
        return json.loads(FALLBACK.read_text())
    found = list(comps.values())
    FALLBACK.write_text(json.dumps(found, ensure_ascii=False, indent=1) + "\n")
    return found


# ---------------------------------------------------------------- extraction

def team(side: dict) -> dict:
    club = side.get("club") or {}
    eq = side.get("equipe") or {}
    cod = club.get("clCod") or ""
    return {
        "n": club.get("nomAbr") or club.get("nom") or "?",
        "c": cod,
        "e": eq.get("id") or "",
        "b": side.get("buts"),
        "r": side.get("resu") or "",
        "t": side.get("tirBut") or 0,
        "f": bool(side.get("forfaitGene")),
    }


def match(m: dict) -> dict:
    d = m.get("donneesFormatees") or m
    j = d.get("journee") or {}
    return {
        "id": str(d.get("maNo") or m.get("id")),
        "j": int(j.get("pjNo") or 0),
        "d": d.get("date") or "",
        "s": d.get("maStatut") or "",
        "sl": d.get("maStatutLib") or "",
        "p": bool(d.get("joue")),
        "hc": d.get("heureCommuniquee", True),
        "tab": bool(d.get("tirsAuBut")),
        "slug": d.get("slug") or "",
        "h": team(d.get("recevant") or {}),
        "a": team(d.get("visiteur") or {}),
    }


def ranking(state: dict) -> tuple[int, list[dict]]:
    best_j, rows = 0, []
    for _, b in body(state, "/api/data/classement_journees"):
        for item in b.get("hydra:member", []):
            try:
                jn = int(str(item.get("id", "")).rsplit("_", 1)[-1])
            except ValueError:
                jn = 0
            if jn >= best_j and item.get("donneesFormatees"):
                best_j, rows = jn, item["donneesFormatees"]

    def i(x):
        try:
            return int(x)
        except (TypeError, ValueError):
            return 0

    out = []
    for r in rows:
        out.append({
            "pl": i(r.get("placeAffichage") or r.get("classement")),
            "n": r.get("nomEquipe") or r.get("nomEquipeAbr") or "?",
            "c": r.get("clCod") or "",
            "e": r.get("idEquipe") or "",
            "pts": i(r.get("points")), "j": i(r.get("nbMatch")),
            "g": i(r.get("nbMatchGagne")), "nu": i(r.get("nbMatchNul")),
            "pe": i(r.get("nbMatchPe")), "fo": i(r.get("nbMatchFo")),
            "bp": i(r.get("nbButPour")), "bc": i(r.get("nbButContre")),
            "pen": i(r.get("nbPointPenalite")), "diff": i(r.get("diffBut")),
            "serie": [s for s in (r.get("serieEnCours") or []) if s],
        })
    out.sort(key=lambda r: r["pl"] or 999)
    return best_j, out


def competition(state: dict, cp: str) -> dict | None:
    for _, b in body(state, f"/api/data/competitions/{cp}"):
        if b.get("donneesFormatees"):
            return b["donneesFormatees"]
    return None


def matches(state: dict) -> list[dict]:
    out = []
    for _, b in body(state, "/api/data/matches"):
        out.extend(match(m) for m in b.get("hydra:member", []))
    return out


# ---------------------------------------------------------------- écriture

CATS = [
    ("Futsal", re.compile(r"futsal", re.I)),
    ("Féminines", re.compile(r"f[ée]minin|U1\dF|U\d+F", re.I)),
    ("Jeunes", re.compile(r"\bU\d{2}\b", re.I)),
    ("Vétérans & Loisir", re.compile(r"v[ée]t[ée]ran|loisir", re.I)),
    ("Seniors", re.compile(r".")),
]


def category(name: str) -> str:
    return next(c for c, rx in CATS if rx.search(name))


def load(path: Path) -> dict:
    try:
        return json.loads(path.read_text())
    except (OSError, ValueError):
        return {}


def merge(old: list[dict], new: list[dict]) -> list[dict]:
    by_id = {m["id"]: m for m in old}
    for m in new:
        by_id[m["id"]] = m
    return sorted(by_id.values(), key=lambda m: (m["j"], m["d"], m["id"]))


def write_group(cp: str, name: str, ph: str, gp: str, gname: str, journees: list, state: dict) -> dict:
    path = DATA / "g" / f"{cp}_{ph}_{gp}.json"
    old = load(path)
    jr, table = ranking(state)
    all_matches = merge(old.get("matches", []), matches(state))
    if not table and old.get("table"):
        jr, table = old.get("jr", 0), old["table"]
    doc = {
        "cp": cp, "ph": ph, "gp": gp, "name": name, "group": gname,
        "jr": jr,
        "journees": [{"n": int(j.get("pjNo") or 0), "d": (j.get("date") or "")[:10]} for j in journees],
        "table": table,
        "matches": all_matches,
    }
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(doc, ensure_ascii=False, separators=(",", ":")))
    return {"ph": ph, "gp": gp, "name": gname, "teams": len(table), "matches": len(all_matches)}


def process(comp: dict, offline_html: str | None = None) -> dict | None:
    cp, slug = comp["cpNo"], comp["slug"]
    url = f"{BASE}/competition/engagement/{slug}/phase/{comp['ph']}/{comp['gp']}/classement"
    html = offline_html or get(url)
    st = state_of(html)
    info = competition(st, cp)
    if not info:
        print(f"  {slug}: pas d'informations", file=sys.stderr)
        return None
    name = info.get("nom") or slug
    groups = []
    for phase in info.get("phases", []):
        ph = str(phase.get("phNo"))
        for g in phase.get("groupes", []):
            gp = str(g.get("gpNo"))
            if (ph, gp) == (comp["ph"], comp["gp"]):
                gst = st
            elif offline_html:
                continue
            else:
                time.sleep(DELAY)
                try:
                    gst = state_of(get(f"{BASE}/competition/engagement/{slug}/phase/{ph}/{gp}/classement"))
                except Exception as e:  # noqa: BLE001
                    print(f"  {slug} {ph}/{gp}: {e}", file=sys.stderr)
                    continue
            entry = write_group(cp, name, ph, gp, g.get("nom") or f"Poule {gp}", g.get("journees") or [], gst)
            entry["phase"] = phase.get("nom") or ph
            groups.append(entry)
            print(f"  {name} – {entry['name']}: {entry['teams']} équipes, {entry['matches']} matchs")
    return {
        "cp": cp, "slug": slug, "name": name, "cat": category(name),
        "level": info.get("lcLib") or "", "season": info.get("saison") or "",
        "groups": groups,
    }


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", nargs="*", help="numéros de compétition à traiter")
    ap.add_argument("--html", help="page HTML locale (test hors ligne)")
    args = ap.parse_args()

    DATA.mkdir(parents=True, exist_ok=True)
    index_path = DATA / "index.json"
    index = load(index_path)
    known = {c["cp"]: c for c in index.get("competitions", [])}

    if args.html:
        html = Path(args.html).read_text()
        st = state_of(html)
        cp = next(k.split("/")[-1] for k in st if re.match(r"analog_GET\|/api/data/competitions/\d+$", k))
        info = competition(st, cp)
        comps = [{"cpNo": cp, "slug": info["slug"], "ph": "1", "gp": "1"}]
    else:
        comps = discover()
        if args.only:
            comps = [c for c in comps if c["cpNo"] in args.only]

    errors = 0
    for i, c in enumerate(comps):
        print(f"[{i + 1}/{len(comps)}] {c['slug']}")
        try:
            res = process(c, html if args.html else None)
            if res:
                known[c["cpNo"]] = res
        except Exception as e:  # noqa: BLE001
            errors += 1
            print(f"  erreur : {e}", file=sys.stderr)
        if not args.html:
            time.sleep(DELAY)

    order = [c["cpNo"] for c in comps]
    ordered = sorted(known.values(), key=lambda c: order.index(c["cp"]) if c["cp"] in order else 999)
    index_path.write_text(json.dumps({
        "district": "District de Provence",
        "updated": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "competitions": ordered,
    }, ensure_ascii=False, indent=1) + "\n")
    print(f"terminé : {len(ordered)} compétitions, {errors} erreur(s)")
    return 1 if errors and errors == len(comps) else 0


if __name__ == "__main__":
    sys.exit(main())
