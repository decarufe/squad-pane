import { describe, expect, test } from 'claude-code/testing'

import type { ExecAgent } from '../types'
import {
  CONSO_VIDE, analyserEquipe, analyserFocus, emojiLarge, analyserJournal, analyserProjet, arbre, barre, base64,
  formaterTokens, identifierLancement, sparkline, sparklineSvg, sparklineTexte,
} from '../hooks/squad'

const TEAM = `# Squad Team

> GestionFrigo

## Coordinator

| Name  | Role        | Notes                                              |
| ----- | ----------- | -------------------------------------------------- |
| Squad | Coordinator | Routes work, enforces handoffs and reviewer gates. |

## Members

| Name         | Role                 | Charter                               | Status      |
| ------------ | -------------------- | ------------------------------------- | ----------- |
| Dallas       | Lead                 | .squad/agents/dallas/charter.md       | 🏗️ Active   |
| Parker       | Backend Dev          | .squad/agents/parker/charter.md       | 🔧 Active   |
| Fact Checker | Fact Checker         | .squad/agents/fact-checker/charter.md | 🔍 Verifier |

## Coding Agent

| Name     | Role         | Charter | Status          |
| -------- | ------------ | ------- | --------------- |
| @copilot | Coding Agent | —       | 🤖 Coding Agent |

## Project Context

- **Project:** GestionFrigo
- **Casting universe:** Alien
`

describe('lecture de .squad/', () => {
  test('team.md donne le coordinateur puis les membres, avec leur emoji', async () => {
    const equipe = analyserEquipe(TEAM)
    expect(equipe.map(m => m.nom)).toEqual(['Squad', 'Dallas', 'Parker', 'Fact Checker'])
    // 🏗️ (présentation textuelle par défaut) est remplacé par un emoji toujours large.
    expect(equipe[1]).toMatchObject({ role: 'Lead', emoji: '🧱', statut: 'Active' })
    expect(equipe[2]).toMatchObject({ emoji: '🔧' })
    // Icônes d'une colonne par défaut, selon le rôle.
    expect(equipe.map(m => m.symbole)).toEqual(['◈', '◆', '◨', '✓'])
    expect(equipe[3]).toMatchObject({ emoji: '🔍', statut: 'Verifier' })
  })

  test('projet, univers, focus et journal', async () => {
    expect(analyserProjet(TEAM)).toEqual({ projet: 'GestionFrigo', univers: 'Alien' })
    expect(analyserFocus('---\nfocus_area: Lots multiples\n---')).toBe('Lots multiples')
    const j = analyserJournal('2026-09-20T14-05-00Z-brett.md',
      '- **Agent:** Brett (Intégration Matériel)\n- **Outcome:** Success. Recommended niimblue.')
    expect(j).toEqual({ quand: '2026-09-20 14:05', agent: 'Brett', resume: 'Success. Recommended niimblue.' })
  })
})

describe('attribution des sous-agents', () => {
  const equipe = analyserEquipe(TEAM)

  test('par la description « emoji Nom: tâche »', async () => {
    const r = identifierLancement(equipe, undefined, '🔧 Parker: Refactoring auth module')
    expect(r.membre?.nom).toBe('Parker')
    expect(r.tache).toBe('Refactoring auth module')
  })

  test('par le nom de distribution en minuscules', async () => {
    expect(identifierLancement(equipe, 'fact-checker', 'Vérifier les sources').membre?.nom).toBe('Fact Checker')
  })

  test('sans membre : la description reste la tâche', async () => {
    const r = identifierLancement(equipe, undefined, 'Find usages: of foo')
    expect(r.membre).toBeUndefined()
    expect(r.tache).toBe('Find usages: of foo')
  })

  test('arbre : les enfants suivent leur parent', async () => {
    const a = (id: string, debut: number, parentId?: string): ExecAgent => ({
      id, parentId, debut, emoji: '🤖', tache: id, type: 'general-purpose', statut: 'en-cours', outils: 0, conso: CONSO_VIDE,
    })
    const ordre = arbre([a('b', 2), a('a', 1), a('a1', 3, 'a'), a('orphelin', 4, 'disparu')])
    expect(ordre.map(x => `${x.agent.id}:${x.profondeur}`)).toEqual(['a:0', 'a1:1', 'b:0', 'orphelin:0'])
  })
})

describe('mise en forme', () => {
  test('tokens et barres', async () => {
    expect(formaterTokens(950)).toBe('950')
    expect(formaterTokens(1234)).toBe('1.2k')
    expect(formaterTokens(2_500_000)).toBe('2.50M')
    expect(barre(50, 100, 4)).toBe('██')
    expect(barre(100, 100, 2)).toBe('██')
  })

  test('emojis : toujours en présentation large', async () => {
    const vs16 = String.fromCodePoint(0xfe0f)
    expect(emojiLarge('⚛' + vs16)).toBe('💠')
    expect(emojiLarge('🛡' + vs16)).toBe('🔰')
    expect(emojiLarge('🧪')).toBe('🧪')
    expect(emojiLarge('🔍' + vs16)).toBe('🔍')
    expect(emojiLarge('♟' + vs16)).toBe('🔹')
    expect(emojiLarge(undefined)).toBeUndefined()
  })

  test('base64 conforme', async () => {
    expect(base64(new TextEncoder().encode('Squad!'))).toBe('U3F1YWQh')
    expect(base64(new TextEncoder().encode('ab'))).toBe('YWI=')
  })

  test('sparkline : 12 octets par cellule', async () => {
    const cellules = sparkline([0, 5, 10], 4, 2)
    expect(cellules.length).toBe(Math.ceil((4 * 2 * 12) / 3) * 4)
  })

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
    expect(rects[0]).toContain('x="4"')
    expect(rects[0]).toContain('height="1"')
    expect(rects[1]).toContain('x="12"')
    expect(rects[1]).toContain('height="47"')
    expect(rects[1]).toContain('fill="#ed8796"')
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
})
