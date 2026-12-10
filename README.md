# Foot Provence 360

Petite appli pour iPhone (et Android) qui donne un accès rapide aux classements
et résultats de la **R1, R2, R3 (Ligue Méditerranée)** et des 44 championnats du **District de Provence**, à partager entre amis.

**Adresse : https://amine448.github.io/Ben-Yanis/**

L'appli ne copie aucune donnée : chaque bouton ouvre la page officielle sur
[epreuves.fff.fr](https://epreuves.fff.fr/competition/engagement/rechercher?parent.cgNo=71&cgNo=74&type=championnat).
Application personnelle et non officielle.

## Fonctions

- R1, R2, R3 et les 44 championnats du district, rangés par catégorie (Régional, Seniors, Vétérans & Loisir, Jeunes, Féminines, Futsal), avec des filtres en haut, avec un bouton **Classement** et un bouton **Résultats** pour chacun.
- Recherche (ex. « U15 », « D2 »).
- ☆ **Mes championnats** : les favoris s'affichent en haut.
- **Mes équipes** : on colle le lien de la page FFF d'une équipe pour l'avoir en raccourci.
- Bouton partager pour envoyer l'appli aux amis.
- Favoris et équipes sont enregistrés sur chaque téléphone.

## Installer sur iPhone

Ouvrir l'adresse dans **Safari** → bouton **Partager** → **« Sur l'écran d'accueil »** → **Ajouter**.
Sur Android : Chrome → menu ⋮ → « Ajouter à l'écran d'accueil ».

## Fonctionnement

- `site/` : l'appli (HTML/CSS/JS, sans dépendance).
- `site/competitions.json` : la liste des championnats et leurs liens FFF.
- `.github/workflows/publier.yml` : publie `site/` sur la branche `gh-pages` (GitHub Pages) à chaque modification de `master`.

## Vérificateur anti-IA

`outils/fingerprint_check.py` vérifie qu'un texte en français ne « fait pas IA »
avant de le publier : 24 formulations interdites, accents manquants, questions
rhétoriques, conclusions formelles, négations trop scolaires, tics verbaux.
Score sur 100, minimum 55 ; une formulation corporate bloque le texte.

```bash
python3 outils/fingerprint_check.py texte.txt          # vérifier
python3 outils/fingerprint_check.py texte.txt --tics   # ajouter 2-3 tics verbaux
```

Le skill `.claude/skills/verif-anti-ia` le fait lancer par Claude avant chaque texte à publier.

## Nouvelle saison

Les numéros des championnats changent chaque saison : il faudra alors mettre à
jour `site/competitions.json` avec les nouveaux liens de la page de recherche FFF.
