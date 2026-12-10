---
name: verif-anti-ia
description: À utiliser AVANT de livrer tout texte en français destiné à être publié (post réseaux sociaux, annonce, message pour un groupe, description, article, compte rendu de match…), ou quand l'utilisateur demande de vérifier si un texte « fait IA ». Lance outils/fingerprint_check.py, corrige le texte jusqu'à ce qu'il passe, puis seulement le livre.
---

# Vérificateur anti-IA avant publication

Tout texte en français destiné à être publié passe par `outils/fingerprint_check.py`
avant d'être donné à l'utilisateur. Pas d'exception.

## Étapes

1. Écrire le texte dans un fichier temporaire (dans le scratchpad).
2. Lancer :
   ```bash
   python3 outils/fingerprint_check.py <fichier> --tics --sortie <fichier>
   ```
   `--tics` ajoute 2 ou 3 tics verbaux naturels (« franchement », « du coup »…)
   s'il en manque, et réécrit le fichier.
3. Lire le code de sortie :
   - `0` : le texte passe (score ≥ 55). Relire le fichier : les tics sont placés
     automatiquement, déplacer ou changer ceux qui tombent mal.
   - `1` : score trop bas. Corriger les problèmes listés, relancer.
   - `2` : **BLOQUÉ**, formulation corporate (synergie, écosystème, levier,
     valeur ajoutée…). Réécrire ces passages, relancer. Ne jamais livrer un
     texte bloqué.
4. Livrer le texte final avec une ligne : `Vérif anti-IA : score X/100 ✅`.

## Ce que le script vérifie

- 24 formulations interdites (18 « robot », 6 « corporate » qui bloquent)
- accents manquants (« tres », « deja », « l'equipe »…)
- questions rhétoriques (« Le résultat ? », « Et si… ? »)
- conclusions formelles (« En conclusion », « En résumé », « Au final »…)
- négations toutes complètes (« ne… pas » partout = ton scolaire)
- 2 ou 3 tics verbaux naturels par texte
