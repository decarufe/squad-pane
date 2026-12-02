import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { ContexteSquad, ExecAgent, MembreSquad, StatutExec } from '../types'
import {
  CONSO_VIDE, additionner, ajouter, analyserEquipe, analyserFocus, analyserJournal, analyserProjet,
  arbre, barre, formaterDuree, symboleAgent, formaterTokens, identifierLancement, sparkline, sparklineSvg, sparklineTexte,
  statutDepuisListe,
  totalTokens,
} from './squad'

const PANNEAU = 'squad'
const TITRE = 'Squad'
const SEAU_MS = 5000 // un point de sparkline toutes les 5 s
const POINTS = 120 // 10 minutes d'historique
const HAUTEUR_SVG = 48 // px du graphique de débit hors terminal
const SPINNER = '⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏'

const CONTEXTE_VIDE: ContexteSquad = {
  projet: '', univers: '', focus: '', decisionsEnAttente: 0, journal: [], trouve: false,
}

const equipe = atom({ plugin: 'squad-pane', key: 'equipe' } as const, [] as MembreSquad[])
const contexte = atom({ plugin: 'squad-pane', key: 'contexte' } as const, CONTEXTE_VIDE)
const agents = atom({ plugin: 'squad-pane', key: 'agents' } as const, {} as Record<string, ExecAgent>)
const principal = atom({ plugin: 'squad-pane', key: 'principal' } as const, CONSO_VIDE)
const serie = atom({ plugin: 'squad-pane', key: 'serie' } as const, [] as number[])
const tic = atom({ plugin: 'squad-pane', key: 'tic' } as const, 0)
const occupe = atom({ plugin: 'squad-pane', key: 'occupe' } as const, false)

// Tokens du seau courant de la sparkline : jamais dessiné, une variable de module suffit.
let seau = 0

const actif = (s: StatutExec) => s === 'en-cours' || s === 'attente'

async function lireTexte($: EngineInterface, chemin: string): Promise<string | undefined> {
  try {
    return await $.fs.read(chemin)
  } catch {
    return undefined
  }
}

async function rafraichirSquad($: EngineInterface) {
  const racine = `${await $.session.root()}/.squad`
  const team = await lireTexte($, `${racine}/team.md`)
  if (team === undefined) {
    await update($, contexte, () => CONTEXTE_VIDE)
    return
  }
  const membres = analyserEquipe(team)
  await update($, equipe, () => membres)

  const focus = analyserFocus((await lireTexte($, `${racine}/identity/now.md`)) ?? '')
  let decisionsEnAttente = 0
  try {
    decisionsEnAttente = (await $.fs.list(`${racine}/decisions/inbox`)).filter(f => f.name.endsWith('.md')).length
  } catch { /* dossier absent */ }

  let journal: ContexteSquad['journal'] = []
  try {
    const fichiers = (await $.fs.list(`${racine}/orchestration-log`))
      .filter(f => f.name.endsWith('.md'))
      .sort((a, b) => b.name.localeCompare(a.name) || b.mtimeMs - a.mtimeMs)
      .slice(0, 4)
    journal = await Promise.all(fichiers.map(async f =>
      analyserJournal(f.name, (await lireTexte($, `${racine}/orchestration-log/${f.name}`)) ?? '')))
  } catch { /* dossier absent */ }

  await update($, contexte, () => ({ ...analyserProjet(team), focus, decisionsEnAttente, journal, trouve: true }))
}

/** Aligne les statuts sur `$.agent.list()` et reprend les agents lancés avant le chargement du mod. */
async function synchroniserAgents($: EngineInterface) {
  const liste = await $.agent.list()
  const membres = await read($, equipe)
  const maintenant = await $.clock.now()
  await update($, agents, courant => {
    const suivant = { ...courant }
    for (const info of liste) {
      const statut = statutDepuisListe(info.status)
      const connu = suivant[info.id]
      if (connu) {
        if (connu.statut !== statut) {
          suivant[info.id] = { ...connu, statut, fin: actif(statut) ? undefined : (connu.fin ?? maintenant) }
        }
        continue
      }
      const parent = info.parentId ? suivant[info.parentId] : undefined
      const { membre, tache } = identifierLancement(membres, info.name, info.description)
      suivant[info.id] = {
        id: info.id,
        parentId: info.parentId,
        membre: membre?.nom ?? parent?.membre,
        emoji: membre?.emoji ?? '🤖',
        tache,
        type: info.type,
        statut,
        debut: maintenant,
        fin: actif(statut) ? undefined : maintenant,
        outils: 0,
        conso: CONSO_VIDE,
      }
    }
    return suivant
  })
}

export const register: Register = (on, options) => {
  const modeEmoji = options.icones === 'emoji'
  const largeurIcone = modeEmoji ? 3 : 2
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'squad',
      description: 'Ouvre le panneau Squad (équipe, sous-agents en cours, consommation) ; « /squad reset » remet les compteurs à zéro',
    })
    void rafraichirSquad($)
    void $.ui.open({ id: PANNEAU, title: TITRE })

    $.clock.every(10_000, () => void rafraichirSquad($))
    $.clock.every(2_000, () => void synchroniserAgents($))
    $.clock.every(SEAU_MS, () => {
      const valeur = seau
      seau = 0
      void update($, serie, s => [...s, valeur].slice(-POINTS))
    })
    // Anime les indicateurs seulement quand quelque chose tourne.
    $.clock.every(250, () => void (async () => {
      const [tous, principalOccupe] = await Promise.all([read($, agents), read($, occupe)])
      if (principalOccupe || Object.values(tous).some(a => a.statut === 'en-cours')) {
        await update($, tic, t => (t + 1) % 1_000_000)
      }
    })())

    return next(e)
  })

  on('command.run', { command: 'squad' }, async ($, e) => {
    if (/\breset\b/i.test(String(e.args ?? ''))) {
      await update($, agents, tous => Object.fromEntries(Object.entries(tous).filter(([, a]) => actif(a.statut))))
      await update($, principal, () => CONSO_VIDE)
      await update($, serie, () => [])
      await rafraichirSquad($)
      return { text: 'Compteurs Squad remis à zéro.' }
    }
    await rafraichirSquad($)
    await $.ui.open({ id: PANNEAU, title: TITRE })
    return { text: 'Panneau Squad ouvert.' }
  })

  // Chaque sous-agent lancé : rattaché à son membre Squad, ou à celui de son parent.
  on('agent.spawn', async ($, e, next) => {
    const lance = await next(e)
    if (!lance.agentId) return lance
    const membres = await read($, equipe)
    const maintenant = await $.clock.now()
    const { membre, tache } = identifierLancement(membres, e.name, e.description)
    const id = lance.agentId
    await update($, agents, tous => {
      const parent = e.parentAgentId ? tous[e.parentAgentId] : undefined
      return {
        ...tous,
        [id]: {
          id,
          parentId: e.parentAgentId,
          membre: membre?.nom ?? parent?.membre,
          emoji: membre?.emoji ?? (e.subagentType === 'Explore' ? '🔭' : e.fork ? '🍴' : '🤖'),
          tache,
          type: e.subagentType,
          modele: lance.model,
          statut: 'en-cours' as const,
          debut: maintenant,
          outils: 0,
          conso: tous[id]?.conso ?? CONSO_VIDE,
        },
      }
    })
    return lance
  }).catch(($, e, next) => next(e)) // simple observateur : ne bloque jamais un lancement

  // Consommation de chaque requête au modèle, boucle principale ou sous-agent.
  on('turn.step', async function* ($, e, next) {
    const reponse = yield* next(e)
    const u = reponse.usage
    if (u) {
      seau += u.input_tokens + u.output_tokens + u.cache_read_input_tokens + u.cache_creation_input_tokens
      const id = e.agentId
      if (id === undefined) {
        await update($, principal, c => ajouter(c, u))
      } else {
        await update($, agents, tous => tous[id]
          ? { ...tous, [id]: { ...tous[id], conso: ajouter(tous[id].conso, u), modele: u.model } }
          : tous)
      }
    }
    return reponse
  })

  on('tool.call', async ($, e, next) => {
    const id = e.agentId
    if (id !== undefined) {
      await update($, agents, tous => tous[id]
        ? { ...tous, [id]: { ...tous[id], outil: String(e.tool), outils: tous[id].outils + 1 } }
        : tous)
    }
    return next(e)
  }).catch(($, e, next) => next(e)) // simple observateur : ne bloque jamais un outil

  on('turn.start', async ($, e, next) => {
    await update($, occupe, () => true)
    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    const id = e.agentId
    if (id === undefined) await update($, occupe, () => false)
    if (id !== undefined) {
      const statut: StatutExec = e.reason === 'answer' ? 'termine' : e.reason === 'aborted' ? 'arrete' : 'echec'
      const maintenant = await $.clock.now()
      await update($, agents, tous => tous[id]
        ? { ...tous, [id]: { ...tous[id], statut, fin: maintenant, outil: undefined } }
        : tous)
    }
    return next(e)
  })

  // ── Dessin ──────────────────────────────────────────────────────────────

  on('ui.render', { component: 'Pane', requestId: PANNEAU }, async ($, e) => {
    const elements = $.ui.resolve(e)
    const { Box, Text } = elements
    // Choisi par la surface, pas par la table : à l'exécution elle porte aussi les éléments que la surface
    // ne dessine pas (un Raster sur VS Code y devient une Box vide).
    const Raster = e.surface === 'terminal' && 'Raster' in elements ? elements.Raster : undefined
    const Svg = (e.surface === 'vscode' || e.surface === 'desktop' || e.surface === 'mobile') && 'Svg' in elements
      ? elements.Svg
      : undefined
    const largeur = Math.max(30, e.props.bodyColumns)
    const [membres, ctx, tous, conso, points, t, principalOccupe] = await Promise.all([
      read($, equipe), read($, contexte), read($, agents), read($, principal), read($, serie), read($, tic),
      read($, occupe),
    ])
    const maintenant = await $.clock.now()
    const spin = SPINNER[t % SPINNER.length]

    if (!ctx.trouve) {
      return (
        <Box flexDirection="column" paddingX={1}>
          <Text bold color="warning">! Aucune Squad ici</Text>
          <Text dimColor>Le panneau lit .squad/team.md à la racine du projet.</Text>
        </Box>
      )
    }

    const liste = Object.values(tous)
    const parMembre = (nom: string) => liste.filter(a => a.membre === nom)
    const consoMembre = (m: MembreSquad) =>
      m.nom === 'Squad'
        ? additionner(conso, ...liste.filter(a => !a.membre).map(a => a.conso))
        : additionner(...parMembre(m.nom).map(a => a.conso))
    const consos = new Map(membres.map(m => [m.nom, consoMembre(m)]))
    const maxMembre = Math.max(1, ...[...consos.values()].map(totalTokens))
    const couleurDe = (nom?: string) => membres.find(m => m.nom === nom)?.couleur ?? 'subtle'
    const iconeMembre = (m: MembreSquad) => (modeEmoji ? m.emoji : m.symbole)
    const iconeAgent = (a: ExecAgent) => {
      const m = membres.find(x => x.nom === a.membre)
      return m ? iconeMembre(m) : modeEmoji ? a.emoji : symboleAgent(a.type)
    }

    const total = additionner(conso, ...liste.map(a => a.conso))
    const enCours = liste.filter(a => actif(a.statut))
    const recents = liste
      .filter(a => !actif(a.statut))
      .sort((a, b) => (b.fin ?? 0) - (a.fin ?? 0))
      .slice(0, 5)
    const partCache = total.cacheLu / Math.max(1, total.entree + total.cacheLu + total.cacheEcrit)

    const colNom = 14
    const colRole = largeur >= 70 ? 22 : 0
    const colBarre = Math.max(6, Math.min(16, Math.floor(largeur / 6)))
    const colTok = 7
    // Largeur utile : le corps moins le paddingX du conteneur.
    const utile = largeur - 2
    const colTache = Math.max(8, utile - largeurIcone - colNom - colRole - colTok - (colBarre + 1) - 1)
    const colsSpark = Math.max(10, Math.min(POINTS, largeur - 2))

    // Un titre de section tient sur une seule ligne : filet calculé pour remplir exactement la largeur.
    const titre = (texte: string, droite?: string) => {
      const gauche = `━━ ${texte} `
      const fin = droite ? ` ${droite}` : ''
      const filet = '━'.repeat(Math.max(2, utile - gauche.length - fin.length))
      return (
        <Box marginTop={1}>
          <Text wrap="truncate-end">
            <Text bold color="claude">{gauche}</Text>
            <Text dimColor>{filet}{fin}</Text>
          </Text>
        </Box>
      )
    }

    const pastille = (s: StatutExec) =>
      s === 'en-cours' ? <Text color="warning">{spin}</Text>
        : s === 'attente' ? <Text color="suggestion">◌</Text>
          : s === 'termine' ? <Text color="success">✓</Text>
            : s === 'echec' ? <Text color="error">✗</Text>
              : <Text dimColor>■</Text>

    return (
      <Box flexDirection="column" paddingX={1}>
        {/* En-tête */}
        <Box borderStyle="round" borderColor="claude" paddingX={1} flexDirection="column">
          <Box flexDirection="row" justifyContent="space-between">
            <Text bold>{modeEmoji ? '🛸 ' : '◈ '}{ctx.projet || 'Squad'}</Text>
            <Text dimColor>{ctx.univers ? `univers ${ctx.univers}` : ''}</Text>
          </Box>
          <Text wrap="truncate-end">
            <Text dimColor>Focus </Text>{ctx.focus || '—'}
            {ctx.decisionsEnAttente > 0
              ? <Text color="warning">{`  ◆ ${ctx.decisionsEnAttente} décision${ctx.decisionsEnAttente > 1 ? 's' : ''} en attente`}</Text>
              : null}
          </Text>
          <Text wrap="truncate-end">
            {enCours.length > 0
              ? <Text color="warning">{`${spin} ${enCours.length} agent${enCours.length > 1 ? 's' : ''} actif${enCours.length > 1 ? 's' : ''}`}</Text>
              : <Text color="success">● au repos</Text>}
            <Text dimColor>{'  ·  '}</Text>
            <Text bold>{formaterTokens(totalTokens(total))}</Text>
            <Text dimColor>{` tokens  ↑${formaterTokens(total.entree + total.cacheEcrit)} ↓${formaterTokens(total.sortie)} ⟲${Math.round(partCache * 100)}% cache  ${total.requetes} req.`}</Text>
          </Text>
        </Box>

        {/* Débit */}
        {titre("Débit", `${formaterTokens(Math.max(0, ...points))}/5 s max · 10 min`)}
        {/* Terminal : cellules ; VS Code, desktop, mobile : SVG en pixels, toujours les 120 points ; sinon texte. */}
        {Raster
          ? <Raster key="debit" columns={colsSpark} rows={3} cells={sparkline(points, colsSpark, 3)} />
          : Svg
            ? <Svg {...sparklineSvg(points, POINTS, HAUTEUR_SVG)} height={HAUTEUR_SVG} />
            : <Text color="success">{sparklineTexte(points, colsSpark)}</Text>}

        {/* Équipe */}
        {titre("Équipe", `${membres.length - 1} membres`)}
        {membres.map(m => {
          const sesAgents = m.nom === 'Squad' ? [] : parMembre(m.nom)
          const actuel = sesAgents.filter(a => actif(a.statut)).sort((a, b) => b.debut - a.debut)[0]
          const c = consos.get(m.nom) ?? CONSO_VIDE
          const occupe = m.nom === 'Squad' ? principalOccupe : !!actuel
          return (
            <Box key={`m-${m.nom}`} flexDirection="row">
              <Box width={largeurIcone}><Text color={m.couleur}>{iconeMembre(m)}</Text></Box>
              <Box width={colNom}>
                <Text bold={occupe} color={m.couleur} wrap="truncate-end">{m.nom}</Text>
              </Box>
              {colRole > 0
                ? <Box width={colRole}><Text dimColor wrap="truncate-end">{m.role}</Text></Box>
                : null}
              <Box width={colTache}>
                {actuel
                  ? <Text wrap="truncate-end">{pastille(actuel.statut)} {actuel.tache}{actuel.outil ? <Text dimColor>{` · ${actuel.outil}`}</Text> : null}</Text>
                  : <Text dimColor wrap="truncate-end">{m.nom === 'Squad' ? (occupe ? `${spin} orchestre` : '· en veille') : `· ${m.statut.toLowerCase() || 'inactif'}`}</Text>}
              </Box>
              <Box width={colTok} justifyContent="flex-end">
                <Text dimColor={totalTokens(c) === 0}>{formaterTokens(totalTokens(c))}</Text>
              </Box>
              <Box width={colBarre + 1} paddingLeft={1}>
                <Text color={m.couleur}>{barre(totalTokens(c), maxMembre, colBarre)}</Text>
              </Box>
            </Box>
          )
        })}

        {/* Sous-agents en cours, en arbre */}
        {titre("Sous-agents en cours", String(enCours.length))}
        {enCours.length === 0
          ? <Text dimColor>  Aucun sous-agent ne tourne.</Text>
          : arbre(enCours).map(({ agent: a, profondeur, dernier }) => (
            <Box key={`a-${a.id}`} flexDirection="row">
              <Text dimColor>{profondeur === 0 ? ' ' : `${'  '.repeat(profondeur)}${dernier ? '└' : '├'}`}</Text>
              <Text>{pastille(a.statut)} <Text color={couleurDe(a.membre)}>{iconeAgent(a)}</Text> </Text>
              <Box width={Math.min(12, colNom)}>
                <Text bold color={couleurDe(a.membre)} wrap="truncate-end">{a.membre ?? a.type}</Text>
              </Box>
              <Box flexGrow={1}>
                <Text wrap="truncate-end">{a.tache}{a.outil ? <Text dimColor>{` › ${a.outil}`}</Text> : null}</Text>
              </Box>
              <Text dimColor>{` ${a.modele ? a.modele.replace(/^claude-/, '') + ' · ' : ''}${formaterDuree(maintenant - a.debut)} · ${a.outils} outils · `}</Text>
              <Text bold>{formaterTokens(totalTokens(a.conso))}</Text>
            </Box>
          ))}

        {/* Terminés */}
        {recents.length > 0 ? titre('Terminés récemment') : null}
        {recents.map(a => (
          <Box key={`r-${a.id}`} flexDirection="row">
            <Text> {pastille(a.statut)} <Text color={couleurDe(a.membre)}>{iconeAgent(a)}</Text> </Text>
            <Box width={Math.min(12, colNom)}>
              <Text color={couleurDe(a.membre)} wrap="truncate-end">{a.membre ?? a.type}</Text>
            </Box>
            <Box flexGrow={1}><Text dimColor wrap="truncate-end">{a.tache}</Text></Box>
            <Text dimColor>{` ${formaterDuree((a.fin ?? maintenant) - a.debut)} · ${formaterTokens(totalTokens(a.conso))}`}</Text>
          </Box>
        ))}

        {/* Journal d'orchestration */}
        {ctx.journal.length > 0 ? titre("Journal d'orchestration") : null}
        {ctx.journal.map((j, i) => (
          <Text key={`j-${i}`} wrap="truncate-end">
            <Text dimColor>{` ${j.quand} `}</Text>
            <Text color={couleurDe(j.agent.split(' ')[0])}>{j.agent.split(' ')[0]}</Text>
            <Text dimColor>{` ${j.resume}`}</Text>
          </Text>
        ))}
      </Box>
    )
  })
}

