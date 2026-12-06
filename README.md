# Foot Provence

Petite appli pour iPhone (et Android) qui donne un accès rapide aux classements
et résultats des 44 championnats du **District de Provence**, à partager entre amis.

**Adresse : https://amine448.github.io/Ben-Yanis/**

L'appli ne copie aucune donnée : chaque bouton ouvre la page officielle sur
[epreuves.fff.fr](https://epreuves.fff.fr/competition/engagement/rechercher?parent.cgNo=71&cgNo=74&type=championnat).
Application personnelle et non officielle.

## Fonctions

- Les 44 championnats rangés par catégorie (Seniors, Vétérans & Loisir, Jeunes, Féminines, Futsal), avec un bouton **Classement** et un bouton **Résultats** pour chacun.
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

## Nouvelle saison

Les numéros des championnats changent chaque saison : il faudra alors mettre à
jour `site/competitions.json` avec les nouveaux liens de la page de recherche FFF.

---

# Jarvis · IA de poche

Assistant IA qui tourne **entièrement dans l'iPhone** (WebGPU), sans compte ni
serveur : les messages ne quittent pas le téléphone.

**Adresse : https://amine448.github.io/Ben-Yanis/jarvis/**

- Il faut **iOS 26** (ou iOS 18 avec WebGPU activé dans Réglages › Apps › Safari › Avancé › Feature Flags) et Safari.
- Au premier lancement, on choisit un modèle (Mini ≈ 0,3 Go, conseillé, ou Standard ≈ 0,7 Go) qui est téléchargé une seule fois ; ensuite l'appli marche hors ligne. Safari sur iPhone ferme les pages qui dépassent ≈ 1,5 Go de mémoire : d'où ces petits modèles.
- Voix : bouton micro pour dicter, bouton haut-parleur pour que Jarvis lise ses réponses.
- Installation : Safari → **Partager** → **« Sur l'écran d'accueil »**.
- `site/jarvis/` : l'appli. `web-llm.js` est la bibliothèque [WebLLM](https://github.com/mlc-ai/web-llm) 0.2.89 (licence Apache 2.0, voir `web-llm-LICENSE.txt`) ; les modèles viennent de Hugging Face (`mlc-ai`).
