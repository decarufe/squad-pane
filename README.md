# squad-pane

Panneau en direct pour [Claude Code](https://claude.com/claude-code) qui montre l'état d'une équipe
d'agents [Squad](https://github.com/bradygaster/squad) : qui fait quoi, les sous-agents en cours
d'exécution (et sous quel agent ils tournent) et leur consommation de tokens.

```
╭──────────────────────────────────────────────────────────────╮
│ ◈ GestionFrigo                                univers Alien │
│ Focus Lots multiples  ◆ 5 décisions en attente              │
│ ⠹ 2 agents actifs  ·  1.2M tokens  ↑310k ↓42k ⟲71% cache    │
╰──────────────────────────────────────────────────────────────╯
━━ Débit ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ 48k/5 s max · 10 min
            ▂▃▅▇█▆▄▃▂▁   ▁▂▄▆▇▅▃
━━ Équipe ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ 9 membres
◈ Squad         Coordinateur   ⠹ orchestre              410k ██████▌
◆ Dallas        Lead           · active                    0
◨ Parker        Backend Dev    ⠹ Refactor auth › Edit   380k ██████
◉ Lambert       Testeur        ⠹ Tests lots › Bash      120k █▉
━━ Sous-agents en cours ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ 3
 ⠹ ◨ Parker   Refactor auth › Edit   opus-5-5 · 2m13 · 14 outils · 380k
   └⠹ ◨ Parker  Find usages › Grep    haiku-5-5 · 20s · 6 outils · 35k
 ⠹ ◉ Lambert  Tests lots › Bash      sonnet-5-5 · 1m02 · 9 outils · 120k
```

## Installation

Dans une session Claude Code (terminal) :

```
/plugin install squad-pane --marketplace decarufe/squad-pane
```

Répondre `y` pour ajouter la marketplace, puis choisir la portée (utilisateur en premier). Le
panneau s'ouvre au démarrage de chaque session ; `/squad` le rouvre.

## Ce que montre le panneau

- **En-tête** : projet et univers de distribution, focus (`.squad/identity/now.md`), décisions en
  attente (`.squad/decisions/inbox/`), agents actifs et tokens consommés (entrée, sortie, part
  servie par le cache, requêtes).
- **Débit** : histogramme de 10 minutes, un point toutes les 5 s. Une sparkline dans le terminal,
  un graphique SVG dans VS Code, Claude Code Desktop et l'application mobile.
- **Équipe** : chaque membre de `.squad/team.md` avec son icône, son rôle, sa tâche et son outil
  en cours, ses tokens et une barre proportionnelle. Le coordinateur porte la boucle principale.
- **Sous-agents en cours** : arbre parent → enfants, modèle, durée, appels d'outils, tokens.
- **Terminés récemment** et **journal d'orchestration** (`.squad/orchestration-log/`).

Les sous-agents sont rattachés à leur membre selon la convention de Squad : `name` égal au nom de
distribution (`parker`) ou description `🔧 Parker: tâche`. Un sous-agent lancé par un membre lui est
attribué.

## Commandes

- `/squad` : ouvre le panneau.
- `/squad reset` : remet les compteurs à zéro.

## Option

`icones` (menu `/config`) : `symboles` par défaut, des icônes d'une colonne colorées selon le rôle
(◆ lead, ◧ frontend, ◨ backend, ◉ tests…), sûres dans tous les terminaux ; `emoji` reprend ceux de
`team.md`, au risque de décaler le cadre dans Windows Terminal ou VS Code.

## Limites

- Consommation en tokens, sans conversion en dollars.
- Seuls les agents de la session Claude Code courante sont suivis.
- Le mod observe sans jamais bloquer un appel d'outil ni un lancement d'agent.
- Dans VS Code, le graphique est une image : pas d'infobulle au survol.

## Développement

```
claude plugin validate .
claude plugin test .
claude --plugin-dir .
```

## Licence

MIT
