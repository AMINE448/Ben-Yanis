#!/usr/bin/env python3
"""Vérificateur d'empreinte d'écriture (anti-IA) pour les textes en français.

Usage :
    python3 outils/fingerprint_check.py texte.txt
    echo "Mon texte" | python3 outils/fingerprint_check.py
    python3 outils/fingerprint_check.py texte.txt --tics        # ajoute 2-3 tics verbaux
    python3 outils/fingerprint_check.py texte.txt --json        # rapport en JSON

Codes de sortie :
    0 = le texte passe (score >= 55, aucune formulation corporate)
    1 = score trop bas (< 55)
    2 = BLOQUÉ : formulation corporate détectée
"""

import argparse
import hashlib
import json
import re
import sys
import unicodedata

SCORE_MINIMUM = 55

# --- 24 formulations interdites -------------------------------------------
# Les motifs sont écrits sans accents : le texte est comparé sans accents,
# donc « Il est important de noter » et « il est important de noter » passent
# tous les deux au filtre. (nom affiché, motif, corporate ?)
FORMULATIONS = [
    # Formulations robot (18)
    ("il est important de noter que", r"\bil est (important|essentiel|crucial) de (noter|souligner|rappeler)\b", False),
    ("il convient de noter / souligner", r"\bil convient de (noter|souligner|rappeler|preciser)\b", False),
    ("à l'ère du numérique / dans le monde d'aujourd'hui", r"\b(a l'ere du numerique|dans le monde d'aujourd'hui|de nos jours, plus que jamais)\b", False),
    ("plongeons dans…", r"\bplongeons\b", False),
    ("une plongée au cœur de…", r"\bplongee (au coeur|dans)\b", False),
    ("explorons / décortiquons", r"\b(explorons|decortiquons|decouvrons ensemble)\b", False),
    ("n'hésitez pas à…", r"\bn'hesite[sz]? pas a\b", False),
    ("force est de constater", r"\bforce est de constater\b", False),
    ("joue un rôle crucial / clé", r"\bjoue(nt)? un role (crucial|cle|essentiel|majeur|primordial|central)\b", False),
    ("un véritable atout", r"\bun (veritable|reel|precieux) atout\b", False),
    ("change la donne / game changer", r"\b(change(nt)? la donne|game[- ]changer)\b", False),
    ("pas seulement… mais aussi", r"\bpas (seulement|uniquement|simplement)\b[^.!?]{0,80}\bmais (aussi|egalement)\b", False),
    ("que vous soyez… ou…", r"\bque (vous|tu) soy(ez|es)\b[^.!?]{0,80}\bou\b", False),
    ("en tant qu'IA / modèle de langage", r"\ben tant (qu'(ia|intelligence artificielle|assistant)|que modele de langage)\b", False),
    ("j'espère que cela vous aide", r"\bj'espere que (cela|ca|ceci) (vous|t')?\s*(aide|aidera|a aide|sera utile)", False),
    ("riche tapisserie / riche et varié", r"\b(riche tapisserie|riche et varie|riche et diversifie)\b", False),
    ("naviguer dans les complexités", r"\bnaviguer (dans|a travers) (les|la) (complexite|meandres|subtilite)", False),
    ("dans cet article, nous allons…", r"\b(dans cet article|dans ce post|dans ce billet),? (nous allons|je vais|on va|vous allez)\b", False),
    # Formulations corporate (6) : elles BLOQUENT la publication
    ("synergie", r"\bsynergies?\b", True),
    ("leviers (de croissance)", r"\b(leviers? de (croissance|performance|developpement)|actionner (les|des) leviers?)\b", True),
    ("à forte valeur ajoutée", r"\b(a (forte|haute) valeur ajoutee|creer de la valeur)\b", True),
    ("dans un monde en constante évolution", r"\b(dans un monde en (constante|perpetuelle) (evolution|mutation)|dans un contexte en (constante|perpetuelle) evolution)\b", True),
    ("écosystème", r"\becosystemes?\b", True),
    ("solution innovante / clé en main", r"\b(solutions? (innovantes?|cle en main|sur mesure)|cle en main)\b", True),
]
assert len(FORMULATIONS) == 24

# --- Accents manquants -----------------------------------------------------
# Mots qui prennent toujours un accent et dont la forme sans accent
# n'existe pas en français.
ACCENTS = {
    "deja": "déjà", "tres": "très", "apres": "après", "etre": "être",
    "meme": "même", "memes": "mêmes", "probleme": "problème",
    "problemes": "problèmes", "francais": "français", "francaise": "française",
    "ca": "ça", "voila": "voilà", "premiere": "première",
    "deuxieme": "deuxième", "troisieme": "troisième", "derniere": "dernière",
    "systeme": "système", "interessant": "intéressant", "equipe": "équipe",
    "equipes": "équipes", "ecole": "école", "evenement": "événement",
    "reponse": "réponse", "idee": "idée", "idees": "idées", "ete": "été",
    "eleve": "élève", "eleves": "élèves", "etait": "était", "etaient": "étaient",
    "pere": "père", "mere": "mère", "frere": "frère", "soeur": "sœur",
    "reussi": "réussi", "reussir": "réussir", "deja-vu": "déjà-vu",
    "ou est": "où est", "a cote": "à côté", "bientot": "bientôt",
    "peut-etre": "peut-être", "plutot": "plutôt", "tete": "tête",
    "fenetre": "fenêtre", "fete": "fête", "foret": "forêt", "noel": "Noël",
    "numero": "numéro", "reseau": "réseau", "reseaux": "réseaux",
    "video": "vidéo", "videos": "vidéos", "telephone": "téléphone",
    "debut": "début", "periode": "période", "matiere": "matière",
    "different": "différent", "differente": "différente",
}

# --- Questions rhétoriques -------------------------------------------------
QUESTION_RHETORIQUE = re.compile(
    r"^(et si\b|le resultat|la raison|la reponse|le secret|la cle|le probleme|"
    r"pourquoi est-ce (important|essentiel)|pourquoi c'est important|"
    r"qu'est-ce que cela (signifie|veut dire)|vous vous demandez|"
    r"mais (alors|pourquoi|comment)\b|comment (faire|y parvenir)|"
    r"vous etes-vous deja demande)"
)

# --- Conclusions formelles ---------------------------------------------------
CONCLUSION = re.compile(
    r"(^|[.!?]\s+|\n)\s*(en conclusion|pour conclure|en resume|pour resumer|"
    r"en definitive|en somme|en fin de compte|au final|pour finir|"
    r"en guise de conclusion|ainsi donc|en bref)\b"
)

# --- Négations ---------------------------------------------------------------
NEGATION_COMPLETE = re.compile(
    r"\b(ne|n')\s*\w+(\s+\w+)?\s+(pas|plus|jamais|rien|personne)\b"
)
NEGATION_ORALE = re.compile(
    r"\b(c'est|c'etait|je sais|j'sais|je crois|j'ai|je suis|j'suis|il y a|y a|"
    r"je peux|je veux|faut|t'es|on a|on est|je vois)\s+(pas|plus|jamais|rien)\b"
)

# --- Tics verbaux naturels -------------------------------------------------
TICS = ["Franchement", "Bon", "En vrai", "Du coup", "Bref", "Honnêtement",
        "Perso", "Bon, voilà"]
TIC_DETECTION = re.compile(
    r"\b(franchement|en vrai|du coup|bref|honnetement|perso|bon,|voila|"
    r"genre|enfin bref|tu vois|vous voyez|quoi\s*[.!?]|hein|bah|ben|bon ben)"
)
# Premiers mots qu'on peut passer en minuscule après un tic.
MOTS_COURANTS = {
    "le", "la", "les", "l'", "un", "une", "des", "je", "j'", "tu", "il",
    "elle", "on", "nous", "vous", "ils", "elles", "c'est", "ce", "cette",
    "ces", "ça", "et", "mais", "donc", "en", "pour", "si", "quand", "avec",
    "sans", "dans", "au", "aux", "du", "mon", "ma", "mes", "ton", "ta", "tes",
    "notre", "votre", "leur", "leurs", "y", "il", "ici", "là", "tout", "tous",
    "rien", "personne", "aujourd'hui", "demain", "hier", "après", "avant",
}


def sans_accents(texte):
    texte = texte.replace("’", "'").replace("œ", "oe").replace("Œ", "Oe")
    nfd = unicodedata.normalize("NFD", texte)
    return "".join(c for c in nfd if unicodedata.category(c) != "Mn").lower()


def phrases(texte):
    morceaux = re.split(r"(?<=[.!?…])\s+|\n+", texte)
    return [m.strip() for m in morceaux if m.strip()]


def analyser(texte):
    norm = sans_accents(texte)
    original_bas = texte.replace("’", "'").lower()
    score = 100
    problemes = []
    bloque = False

    # 1. Formulations interdites
    for nom, motif, corporate in FORMULATIONS:
        n = len(re.findall(motif, norm))
        if n:
            perte = (15 if corporate else 8) * n
            score -= perte
            if corporate:
                bloque = True
            problemes.append({
                "type": "corporate" if corporate else "formulation robot",
                "detail": f"« {nom} »" + (f" ×{n}" if n > 1 else ""),
                "points": -perte,
            })

    # 2. Accents manquants (on cherche dans le texte d'origine, pas normalisé)
    manquants = []
    for faux, juste in ACCENTS.items():
        for _ in re.finditer(r"(?<!\w)" + re.escape(faux) + r"(?![\w-])", original_bas):
            manquants.append(f"{faux} → {juste}")
    if manquants:
        perte = min(20, 3 * len(manquants))
        score -= perte
        problemes.append({
            "type": "accents manquants",
            "detail": ", ".join(sorted(set(manquants))),
            "points": -perte,
        })

    # 3. Questions rhétoriques
    liste = phrases(texte)
    rhetoriques = []
    for i, p in enumerate(liste):
        if not p.endswith("?"):
            continue
        p_norm = sans_accents(p)
        courte_suivie = len(p.split()) <= 5 and i + 1 < len(liste)
        if QUESTION_RHETORIQUE.search(p_norm) or courte_suivie:
            rhetoriques.append(p)
    if rhetoriques:
        perte = 6 * len(rhetoriques)
        score -= perte
        problemes.append({
            "type": "questions rhétoriques",
            "detail": " | ".join(rhetoriques),
            "points": -perte,
        })

    # 4. Conclusions formelles
    conclusions = [m.group(2) for m in CONCLUSION.finditer(norm)]
    if conclusions:
        perte = 10 * len(conclusions)
        score -= perte
        problemes.append({
            "type": "conclusion formelle",
            "detail": ", ".join(f"« {c} »" for c in conclusions),
            "points": -perte,
        })

    # 5. Négations : que des « ne… pas » parfaits = ton scolaire de robot
    completes = len(NEGATION_COMPLETE.findall(norm))
    orales = len(NEGATION_ORALE.findall(norm))
    if completes >= 3 and orales == 0:
        score -= 5
        problemes.append({
            "type": "négations",
            "detail": f"{completes} négations toutes complètes (« ne… pas »), aucune "
                      "à l'oral (« c'est pas », « je sais pas ») : ton trop scolaire",
            "points": -5,
        })

    # 6. Tics verbaux : il en faut 2 ou 3
    tics = len(TIC_DETECTION.findall(norm))
    if tics < 2:
        score -= 5
        problemes.append({
            "type": "tics verbaux",
            "detail": f"{tics} tic verbal trouvé, il en faut 2 ou 3 "
                      "(relance avec --tics pour les ajouter)",
            "points": -5,
        })
    elif tics > 4:
        score -= 5
        problemes.append({
            "type": "tics verbaux",
            "detail": f"{tics} tics verbaux : trop, ça sonne forcé",
            "points": -5,
        })

    score = max(0, min(100, score))
    if bloque:
        verdict = "BLOQUÉ"
    elif score >= SCORE_MINIMUM:
        verdict = "OK"
    else:
        verdict = "REFUSÉ"
    return {"score": score, "minimum": SCORE_MINIMUM, "verdict": verdict,
            "bloque": bloque, "tics": tics, "problemes": problemes}


def ajouter_tics(texte):
    """Ajoute des tics verbaux au début de 2 ou 3 phrases (choix stable)."""
    deja = len(TIC_DETECTION.findall(sans_accents(texte)))
    voulu = 3 if len(phrases(texte)) >= 8 else 2
    a_ajouter = max(0, voulu - deja)
    if a_ajouter == 0:
        return texte

    # Débuts de phrase candidats : pas la première, pas une question.
    debuts = [m.start(1) for m in re.finditer(r"(?:[.!]\s+|\n\s*)([A-ZÀÂÉÈÊÎÔÙÇ])", texte)]
    candidats = []
    for pos in debuts:
        fin = re.search(r"[.!?…\n]", texte[pos:])
        phrase = texte[pos:pos + fin.start() + 1] if fin else texte[pos:]
        if not phrase.rstrip().endswith("?"):
            candidats.append(pos)
    if not candidats:
        return texte

    graine = int(hashlib.sha1(texte.encode()).hexdigest(), 16)
    pas = max(1, len(candidats) // (a_ajouter + 1))
    choisis = sorted(set(candidats[min(len(candidats) - 1, pas * (i + 1))]
                         for i in range(a_ajouter)))
    tics = [TICS[(graine + i * 3) % len(TICS)] for i in range(len(choisis))]

    for pos, tic in sorted(zip(choisis, tics), reverse=True):
        mot = re.match(r"[\w'’]+", texte[pos:])
        premier = mot.group(0).lower().replace("’", "'") if mot else ""
        reste = texte[pos:]
        if premier in MOTS_COURANTS or premier.split("'")[0] + "'" in MOTS_COURANTS:
            reste = reste[0].lower() + reste[1:]
        texte = texte[:pos] + tic + ", " + reste
    return texte


def afficher(rapport):
    icones = {"OK": "✅", "REFUSÉ": "❌", "BLOQUÉ": "⛔"}
    print(f"{icones[rapport['verdict']]} {rapport['verdict']} : score "
          f"{rapport['score']}/100 (minimum {rapport['minimum']})")
    if rapport["bloque"]:
        print("   Formulation corporate détectée : publication bloquée.")
    if not rapport["problemes"]:
        print("   Aucun problème trouvé.")
    for p in rapport["problemes"]:
        print(f"   {p['points']:>4}  {p['type']} : {p['detail']}")


def main():
    parser = argparse.ArgumentParser(description="Vérificateur anti-IA pour textes en français.")
    parser.add_argument("fichier", nargs="?", help="fichier texte (sinon lit l'entrée standard)")
    parser.add_argument("--tics", action="store_true",
                        help="ajoute 2-3 tics verbaux et affiche le texte corrigé")
    parser.add_argument("--sortie", help="avec --tics : écrit le texte corrigé dans ce fichier")
    parser.add_argument("--json", action="store_true", help="rapport en JSON")
    args = parser.parse_args()

    if args.fichier:
        with open(args.fichier, encoding="utf-8") as f:
            texte = f.read()
    else:
        texte = sys.stdin.read()

    if args.tics:
        texte = ajouter_tics(texte)
        if args.sortie:
            with open(args.sortie, "w", encoding="utf-8") as f:
                f.write(texte)
        elif not args.json:
            print("--- Texte avec tics verbaux ---")
            print(texte.rstrip())
            print("-------------------------------")

    rapport = analyser(texte)
    if args.json:
        if args.tics and not args.sortie:
            rapport["texte"] = texte
        print(json.dumps(rapport, ensure_ascii=False, indent=2))
    else:
        afficher(rapport)

    if rapport["bloque"]:
        sys.exit(2)
    sys.exit(0 if rapport["score"] >= SCORE_MINIMUM else 1)


if __name__ == "__main__":
    main()
