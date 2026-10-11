import { expect, mock, test } from 'claude-code/testing'

const PANNEAU = {
  component: 'Pane',
  requestId: 'squad',
  // Les props que le kit complète lui-même (view…) sont omises.
  props: { title: 'Squad', isFocused: false, bodyColumns: 100, placement: 'dock', scroll: { offset: 0, bodyRows: 40 } } as never,
} as const

const TEAM = `> GestionFrigo

## Members

| Name   | Role        | Charter | Status    |
| ------ | ----------- | ------- | --------- |
| Dallas | Lead        | x       | 🏗️ Active |
| Parker | Backend Dev | x       | 🔧 Active |

- **Project:** GestionFrigo
- **Casting universe:** Alien
`

test('sans .squad/, le panneau le dit', async ($, on) => {
  mock.clock(on)
  const ui = await $.ui.mount({ plugin: 'squad-pane', surface: 'terminal', ...PANNEAU })
  expect(await ui.find({ type: 'Text', text: /Aucune Squad ici/ })).toBeDefined()
  await ui.unmount()
})

test('équipe, sous-agent en cours et sa consommation', async ($, on) => {
  mock.clock(on)
  on('session.root', () => ({ value: '/projet' }))
  on('fs.read', ($, e) => {
    if (e.path.endsWith('team.md')) return { value: TEAM }
    if (e.path.endsWith('now.md')) return { value: '---\nfocus_area: Lots multiples\n---' }
    throw new Error('absent')
  })
  on('fs.list', ($, e) => ({
    value: e.path.endsWith('inbox') ? [{ name: 'a.md', kind: 'file' as const, size: 1, mtimeMs: 0, isLink: false }] : [],
  }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('agent.spawn', () => ({ model: 'claude-opus-5-5', agentId: 'ag-1' }))

  await $.command.run({ command: 'squad', args: '' } as never)
  await $.agent.spawn({ prompt: 'Refactor', description: '🔧 Parker: Refactor du module auth', name: 'parker' } as never)

  for (const surface of ['terminal'] as const) {
    const ui = await $.ui.mount({ plugin: 'squad-pane', surface, ...PANNEAU })
    expect(await ui.find({ type: 'Text', text: /Lots multiples/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /1 décision en attente/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /Dallas/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /Refactor du module auth/ })).toBeDefined()
    expect(await ui.find({ type: 'Raster', key: 'debit' })).toBeDefined()
    await ui.unmount()
  }
})
