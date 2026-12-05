# Foot Provence · Résultats

Petite application web pour suivre les championnats du **District de Provence**
(classements, résultats, prochains matchs) et la partager entre amis.

Les données viennent du site public de la FFF :
<https://epreuves.fff.fr/competition/engagement/rechercher?parent.cgNo=71&cgNo=74&type=championnat>.
Application personnelle et non officielle : les résultats officiels font foi sur ce site.

## Ce que fait l'appli

- Liste des 44 championnats du district, rangés par catégorie (Seniors, Vétérans & Loisir, Jeunes, Féminines, Futsal).
- Pour chaque poule : classement complet (points, G/N/P, buts, forme) et matchs journée par journée.
- Page équipe : rang, bilan, résultats et prochain match.
- « Mes équipes » : touche ★ Suivre sur une équipe pour la retrouver sur l'accueil (enregistré sur ton téléphone).
- Recherche d'un championnat ou d'une équipe.
- Bouton partager : chaque page a son propre lien (ex. le classement de D2 poule A).
- S'installe sur l'iPhone comme une vraie appli (icône, plein écran, fonctionne hors connexion avec les dernières données) :
  ouvrir le lien dans **Safari** → bouton **Partager** → **« Sur l'écran d'accueil »**.
  Sur Android : Chrome → menu ⋮ → « Ajouter à l'écran d'accueil ».

## Comment ça marche

```
scripts/fetch_fff.py   lit les pages publiques epreuves.fff.fr (données JSON intégrées)
        │               et écrit site/data/index.json + site/data/g/<compétition>_<phase>_<poule>.json
        ▼
site/                  appli statique (HTML/CSS/JS, sans dépendance) qui lit ces fichiers
        ▼
GitHub Actions         lance le script toutes les heures le week-end et 2 fois par jour en semaine,
                       enregistre les données et publie le site sur GitHub Pages
```

Chaque page FFF ne montre que la semaine en cours : les résultats sont donc
conservés d'un passage à l'autre et l'historique de la saison se complète au fil
des semaines.

## Mise en ligne (une seule fois)

1. Fusionner cette branche dans `master`.
2. Sur GitHub : **Settings → Pages → Build and deployment → Source : GitHub Actions**.
3. **Actions → Résultats District de Provence → Run workflow** pour la première récupération (3 à 5 minutes).
4. L'appli est alors en ligne sur `https://amine448.github.io/Ben-Yanis/` : il suffit d'envoyer ce lien aux amis.

## Lancer en local

```bash
python3 scripts/fetch_fff.py                 # tout le district (≈ 3-5 min)
python3 scripts/fetch_fff.py --only 457237   # une seule compétition (ici D2)
cd site && python3 -m http.server 8000       # puis ouvrir http://localhost:8000
```

Aucune dépendance : Python 3.9+ suffit.
