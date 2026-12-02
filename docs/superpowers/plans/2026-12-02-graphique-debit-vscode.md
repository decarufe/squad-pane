# Graphique de débit dans Claude Code pour VS Code — plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Afficher le graphique « Débit » (tokens consommés par seau de 5 s sur 10 min) dans le panneau Squad quand Claude Code tourne dans l'extension VS Code, et sur les autres surfaces graphiques (Claude Code Desktop, mobile).

**Architecture:** Le panneau dessine aujourd'hui le débit avec `Raster`, un élément qui n'existe que sur la surface `terminal`. Sur `vscode` il retombe sur `sparklineTexte` dans un `Text` : une chaîne vide tant que la série est vide, des espaces quand le débit est nul, et des blocs Unicode mal alignés dans la police proportionnelle du webview. On ajoute une fonction pure `sparklineSvg` qui produit un document SVG (histogramme coloré + ligne de base), et le rendu choisit `Raster` → `Svg` → texte selon la table d'éléments de la surface. Le repli texte est corrigé pour rester visible.

**Tech Stack:** Mod Claude Code (hooks module TSX, `claude-code` API, `claude-code/testing`), TypeScript, `claude plugin validate` / `claude plugin test`.

**Spec:** Pas de document de spec. Demande de l'utilisateur : « je veux que ce plugin soit compatible avec la version embedded de Claude Code dans VS Code. Il fonctionne globalement mais on ne voit pas le graphique de consommation des tokens par plage de temps. » Faits tirés des types de l'API (`plugin-authoring/types/claude-code.d.ts`) :
- `Elements['vscode']` = Box, Text, Button, Input, Select, **Svg**, Link, Code, Markdown, Progress. Pas de `Raster`, pas de `Image`.
- `Elements['desktop']` et `Elements['mobile']` ont aussi `Svg`, et pas `Raster`.
- `SvgProps` = `{ source: string /* <svg …>…</svg>, ≤ 131072 caractères */; alt: string /* requis */; width?: number /* px CSS */; height?: number /* px CSS */; isInteractive?: boolean }`. Sans `width`, la boîte prend la largeur du balisage, plafonnée à celle de l'emplacement. L'éditeur dessine toujours le SVG comme une image : pas de script, pas de survol.

## Global Constraints

- Tous les textes visibles, noms d'identifiants et commentaires restent en français, comme le reste du code (`sparklineSvg`, `debit`, etc.).
- Le terminal garde exactement son rendu actuel : `Raster` avec la clé `debit` sur la surface `terminal`.
- Le SVG n'utilise que des couleurs hexadécimales littérales (les jetons de thème comme `success` n'existent pas dans un SVG). On reprend le dégradé de `degrade()` (vert `#a6da95` → jaune `#eed49f` → rouge `#ed8796`) et le gris `#494d64` de la ligne de base, déjà utilisés par `sparkline()`.
- `source` ≤ 131072 caractères ; `alt` toujours non vide.
- Aucun nouvel atom, aucune nouvelle dépendance ; `types/index.d.ts` ne change pas.
- La version passe de `0.2.0` à `0.3.0` dans `.claude-plugin/plugin.json`.

## Review Focus

1. **Série vide (panneau tout juste ouvert, `serie = []`)** : le graphique est déjà visible (ligne de base seule), et l'`alt` dit qu'aucun token n'a été consommé. C'est le premier écran que voit l'utilisateur, et le symptôme actuel. Testé dans la tâche 1 (`sparklineSvg([])`) et la tâche 2 (montage `vscode` sans données).
2. **Session au repos (que des zéros)** : aucune division par zéro, aucun `NaN` dans le SVG, aucun `<rect>`, la ligne de base reste là. Tâche 1.
3. **Un pic énorme à côté de petites valeurs** : toute valeur > 0 garde au moins 1 px de hauteur, pour que l'activité faible reste visible. Tâche 1.
4. **Valeurs non finies ou négatives dans la série** (atom ancien ou corrompu restauré au rechargement) : traitées comme 0, et la chaîne ne contient jamais `NaN` ni `Infinity`. Tâche 1.
5. **Série plus longue que `POINTS` (120)** : seules les 120 dernières valeurs sont dessinées, alignées à droite, et la source reste sous 131072 caractères. Tâche 1.

---

### Task 1: `sparklineSvg` et repli texte visible

**Files:**
- Modify: `hooks/squad.ts` (section `// ── Raster ──`, après `sparkline`, et `sparklineTexte` aux lignes 260-265)
- Test: `tests/squad.test.ts` (bloc `describe('mise en forme', …)`, import ligne 4-7)

**Interfaces:**
- Consumes: `degrade(t: number): number` (privée, même fichier), `formaterTokens(n: number): string`.
- Produces:
  - `export function sparklineSvg(valeurs: number[], points: number, hauteur: number): { source: string; alt: string }`
  - `export function sparklineTexte(valeurs: number[], colonnes: number): string` : même signature, nouveau comportement (toujours `colonnes` caractères).

Géométrie fixée de `sparklineSvg` (le test s'appuie dessus) :
- Pas horizontal `PAS_SVG = 4` px par seau : largeur `L = points * 4`. Chaque barre fait 3 px de large, à `x = i * 4`.
- Balise racine : `<svg xmlns="http://www.w3.org/2000/svg" width="L" height="hauteur" viewBox="0 0 L hauteur" preserveAspectRatio="none">`, pour que l'image s'étire sur la largeur de l'emplacement.
- On garde `valeurs.slice(-points)`, en alignant à droite (le décalage vaut `points - vue.length`). Une valeur non finie ou ≤ 0 compte pour 0.
- `max = Math.max(1, ...vue)`. Pour v > 0 : `h = Math.max(1, Math.round(v / max * (hauteur - 1)))`, `<rect x y="hauteur-1-h" width="3" height="h" fill="#rrggbb"/>`, la couleur valant `degrade(v / max)` en hexadécimal sur 6 chiffres.
- Ligne de base toujours présente : `<line x1="0" y1="hauteur-0.5" x2="L" y2="hauteur-0.5" stroke="#494d64" stroke-width="1"/>`.
- `alt` : `"Débit des tokens sur 10 min : aucun token consommé"` si toutes les valeurs valent 0, sinon `` `Débit des tokens sur 10 min : maximum ${formaterTokens(max)} par 5 s` ``.

- [ ] **Step 1: Écrire les tests qui échouent**

Ajouter `sparklineSvg, sparklineTexte` à l'import, puis dans `describe('mise en forme', …)` :

```ts
test('sparklineSvg : série vide, ligne de base seule', async () => {
  const { source, alt } = sparklineSvg([], 120, 48)
  expect(source.startsWith('<svg ')).toBe(true)
  expect(source).toContain('viewBox="0 0 480 48"')
  expect(source).toContain('<line ')
  expect(source).not.toContain('<rect')
  expect(alt).toBe('Débit des tokens sur 10 min : aucun token consommé')
})

test('sparklineSvg : zéros, négatifs et non finis comptent pour 0', async () => {
  const { source } = sparklineSvg([0, -5, Number.NaN, Number.POSITIVE_INFINITY, 0], 10, 48)
  expect(source).not.toContain('<rect')
  expect(source).not.toMatch(/NaN|Infinity/)
})

test('sparklineSvg : une barre par valeur positive, alignée à droite, au moins 1 px', async () => {
  const { source, alt } = sparklineSvg([1, 0, 1_000_000], 4, 48)
  const rects = source.match(/<rect [^>]*\/>/g) ?? []
  expect(rects).toHaveLength(2)
  expect(rects[0]).toContain('x="4"')          // décalage 1, première valeur à l'index 1
  expect(rects[0]).toContain('height="1"')     // 1 / 1e6 arrondi à 0 → plancher 1 px
  expect(rects[1]).toContain('x="12"')
  expect(rects[1]).toContain('height="47"')
  expect(rects[1]).toContain('fill="#ed8796"') // sommet du dégradé
  expect(alt).toBe('Débit des tokens sur 10 min : maximum 1.00M par 5 s')
})

test('sparklineSvg : ne garde que les derniers points et reste sous la limite', async () => {
  const { source } = sparklineSvg(Array.from({ length: 500 }, (_, i) => i + 1), 120, 48)
  expect((source.match(/<rect /g) ?? []).length).toBe(120)
  expect(source.length).toBeLessThan(131072)
})

test('sparklineTexte : toujours la largeur demandée, ligne de base visible', async () => {
  expect(sparklineTexte([], 5)).toBe('▁▁▁▁▁')
  expect(sparklineTexte([0, 8], 3)).toBe('▁▁█')
})
```

- [ ] **Step 2: Lancer les tests et constater l'échec**

Run: `claude plugin test .`
Expected: FAIL, `sparklineSvg` n'est pas exporté, et `sparklineTexte([], 5)` renvoie `''`.

- [ ] **Step 3: Implémenter `sparklineSvg` et corriger `sparklineTexte` dans `hooks/squad.ts`**

`sparklineSvg` suit la géométrie ci-dessus. Les coordonnées sont des entiers, sauf `y1`/`y2` de la ligne. La couleur s'écrit `'#' + degrade(t).toString(16).padStart(6, '0')`. `sparklineTexte` aligne à droite sur `colonnes` et remplace 0 (ou une position vide) par `▁` au lieu d'une espace. Mettre à jour son commentaire : « Repli sans Raster ni Svg ».

- [ ] **Step 4: Relancer les tests**

Run: `claude plugin test .`
Expected: PASS, 17 tests, 0 fail.

- [ ] **Step 5: Commit**

```bash
git add hooks/squad.ts tests/squad.test.ts
git commit -m "feat : sparkline en SVG pour les surfaces sans Raster"
```

---

### Task 2: Choisir Raster → Svg → texte dans le panneau

**Files:**
- Modify: `hooks/register.tsx` (`ui.render` : lignes 241-243 pour la résolution des éléments, lignes 313-317 pour la section « Débit »)
- Modify: `tests/panneau.test.ts`
- Modify: `.claude-plugin/plugin.json` (version `0.3.0`), `README.md` (sections « Ce que montre le panneau » et « Limites »)

**Interfaces:**
- Consumes: `sparklineSvg(valeurs, points, hauteur): { source; alt }` et `sparklineTexte(valeurs, colonnes)` de la tâche 1 ; `POINTS = 120` (déjà dans `register.tsx`).
- Produces: rien pour d'autres tâches.

Règles de rendu :
- `const Svg = 'Svg' in elements ? elements.Svg : undefined`, sur le même modèle que `Raster`.
- Ordre : `Raster` si présent (inchangé) ; sinon `Svg` → `<Svg key="debit" {...sparklineSvg(points, POINTS, 48)} height={48} />`, sans `width` (l'image s'adapte à l'emplacement) et avec toujours les 120 points, puisqu'on compte en pixels et non en cellules ; sinon le `Text` de `sparklineTexte`.
- Les points vides sont dessinés aussi : pas de condition sur `points.length`.

- [ ] **Step 1: Écrire les tests qui échouent dans `tests/panneau.test.ts`**

Extraire la mise en place du second test (mocks `session.root`, `fs.read`, `fs.list`, `ui.open`, puis `command.run`) dans une fonction locale `preparerSquad(on)`, réutilisée par les deux tests suivants.

```ts
test('le débit est un Raster dans le terminal', async ($, on) => {
  preparerSquad(on)
  await $.command.run({ command: 'squad', args: '' } as never)
  const ui = await $.ui.mount({ plugin: 'squad-pane', surface: 'terminal', ...PANNEAU })
  expect(await ui.find({ type: 'Raster', key: 'debit' })).toBeDefined()
  await ui.unmount()
})

test('le débit est un Svg visible dès l\'ouverture hors du terminal', async ($, on) => {
  preparerSquad(on)
  await $.command.run({ command: 'squad', args: '' } as never)
  for (const surface of ['vscode', 'desktop', 'mobile'] as const) {
    const ui = await $.ui.mount({ plugin: 'squad-pane', surface, ...PANNEAU })
    const svg = await ui.find({ type: 'Svg', key: 'debit' })
    expect(svg).toBeDefined()
    expect(String(svg?.props.source)).toContain('<line ')
    expect(svg?.props.alt).toBe('Débit des tokens sur 10 min : aucun token consommé')
    expect(svg?.props.height).toBe(48)
    expect(await ui.find({ type: 'Text', text: /Dallas/ })).toBeDefined()
    await ui.unmount()
  }
})
```

Le test existant « équipe, sous-agent en cours et sa consommation » garde ses assertions, mais on retire celle sur `Raster` (désormais dans le test terminal) et on étend sa boucle à `['terminal', 'vscode']` : l'équipe, le focus et le sous-agent doivent apparaître sur les deux surfaces.

- [ ] **Step 2: Lancer les tests et constater l'échec**

Run: `claude plugin test .`
Expected: FAIL sur le test `Svg` (`svg` vaut `undefined` : la surface reçoit un `Text`).

- [ ] **Step 3: Brancher `Svg` dans `hooks/register.tsx`**

Importer `sparklineSvg`, résoudre `Svg` à côté de `Raster`, puis remplacer le ternaire de la section « Débit » par le choix à trois branches décrit ci-dessus.

- [ ] **Step 4: Relancer tests, validation et vérification de types**

Run: `claude plugin test .` puis `claude plugin validate .` puis `tsc -p .`
Expected: tous les tests PASS ; `validate` ne signale aucune erreur ; `tsc` ne sort rien (code 0). Si le dossier n'a pas encore de `.claude-plugin/types/`, lancer `tsc` avec le `tsconfig.json` d'en-tête de `claude-code.d.ts`, comme l'indique le skill plugin-authoring.

- [ ] **Step 5: Version et README**

`.claude-plugin/plugin.json` : `"version": "0.3.0"`. Dans `README.md`, remplacer la puce **Débit** par : « **Débit** : histogramme de 10 minutes, un point toutes les 5 s. Une sparkline dans le terminal, un graphique SVG dans VS Code, Claude Code Desktop et l'application mobile. » Dans « Limites », ajouter : « Dans VS Code, le graphique est une image : pas d'infobulle au survol. »

- [ ] **Step 6: Vérification manuelle dans VS Code**

Lancer `claude --plugin-dir .` depuis l'extension Claude Code de VS Code (ou installer la version locale), ouvrir un projet qui a `.squad/team.md`, puis taper `/squad`.
Expected: sous le titre « Débit », une ligne de base grise est visible tout de suite. Après une requête, des barres vertes à rouges apparaissent à droite dans les 5 s, et le titre affiche `…/5 s max · 10 min`. Vérifier la lisibilité en thème clair et en thème sombre.

- [ ] **Step 7: Commit**

```bash
git add hooks/register.tsx tests/panneau.test.ts .claude-plugin/plugin.json README.md
git commit -m "feat : graphique de débit visible dans Claude Code pour VS Code"
```
