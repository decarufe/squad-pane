// Logique pure : analyse des fichiers .squad/, rattachement des agents, mise en forme.
import type { Conso, ExecAgent, MembreSquad, StatutExec } from '../types'

export const PALETTE = [
  '#f5a97f', '#8aadf4', '#a6da95', '#eed49f', '#c6a0f6',
  '#91d7e3', '#ed8796', '#f0c6c6', '#7dc4e4', '#b7bdf8',
]

export const CONSO_VIDE: Conso = { entree: 0, sortie: 0, cacheLu: 0, cacheEcrit: 0, requetes: 0 }

const EMOJI_PAR_DEFAUT = '🤖'

// Emojis dont la présentation par défaut est textuelle (⚛️, 🏗️, 🛡️…) : le terminal les dessine
// sur deux colonnes alors que la mise en page en compte une, ce qui décale tout le cadre.
// On les remplace par un équivalent toujours large, sinon par un losange neutre.
const EQUIVALENTS: Record<string, string> = {
  '🏗': '🧱', '⚛': '💠', '🛡': '🔰', '⚙': '🔧', '🖥': '💻', '✏': '📝', '☁': '⛅',
  '✍': '📝', '⚖': '📐', '🕵': '🔎', '🗂': '📁', '🛠': '🔧', '🗄': '📦', '☎': '📞', '✈': '🚀',
}

/** Un emoji sûr pour le terminal : présentation emoji par défaut, sans sélecteur de variante. */
export function emojiLarge(emoji: string | undefined): string | undefined {
  if (!emoji) return undefined
  const base = emoji.replace(/[\uFE0E\uFE0F]/g, '')
  if (/^\p{Emoji_Presentation}(?:\u200D\p{Emoji_Presentation})*$/u.test(base)) return base
  const premier = [...base][0] ?? ''
  return EQUIVALENTS[premier] ?? '🔹'
}

/**
 * Icône d'une colonne selon le rôle : les emojis, même « larges », décalent le cadre dans
 * certains terminaux (Windows Terminal, terminal de VS Code). Coloré par membre au dessin.
 */
export function symboleRole(role: string): string {
  const r = role.toLowerCase()
  if (/coord/.test(r)) return '◈'
  if (/lead|archi/.test(r)) return '◆'
  if (/front|ui|design/.test(r)) return '◧'
  if (/back|api|data/.test(r)) return '◨'
  if (/mat[ée]riel|hardware|device|int[ée]gration/.test(r)) return '▣'
  if (/test|qa/.test(r)) return '◉'
  if (/scribe|doc/.test(r)) return '≡'
  if (/monitor|watch/.test(r)) return '◎'
  if (/fact|v[ée]rif/.test(r)) return '✓'
  if (/rai|review|revue|s[ée]cu/.test(r)) return '◇'
  return '●'
}

/** Icône d'un sous-agent qui n'appartient à aucun membre. */
export const symboleAgent = (type: string) => (type === 'Explore' ? '○' : '◌')

/** Premier « graphème » emoji d'un texte (avec sélecteur de variante et ZWJ éventuels). */
export function premierEmoji(texte: string): string | undefined {
  const m = texte.match(/\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic}\uFE0F?)*/u)
  return m?.[0]
}

/** Lignes d'un tableau Markdown sous un titre `## <titre>`. */
function lignesTableau(md: string, titre: string): string[][] {
  const debut = md.search(new RegExp(`^##\\s+${titre}\\s*$`, 'm'))
  if (debut < 0) return []
  const suite = md.slice(debut).split('\n').slice(1)
  const lignes: string[][] = []
  let dansTableau = false
  for (const ligne of suite) {
    if (/^##\s/.test(ligne)) break
    if (!ligne.trim().startsWith('|')) {
      if (dansTableau) break
      continue
    }
    dansTableau = true
    const cellules = ligne.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim())
    if (cellules.every(c => /^:?-+:?$/.test(c))) continue
    lignes.push(cellules)
  }
  return lignes.slice(1) // sans l'en-tête
}

export function analyserEquipe(md: string): MembreSquad[] {
  const membres: MembreSquad[] = [
    { nom: 'Squad', role: 'Coordinateur', emoji: '🛸', symbole: '◈', statut: 'Coordinator', couleur: '#cad3f5' },
  ]
  for (const [nom, role, , statut = ''] of lignesTableau(md, 'Members')) {
    if (!nom) continue
    membres.push({
      nom,
      role: role ?? '',
      emoji: emojiLarge(premierEmoji(statut)) ?? EMOJI_PAR_DEFAUT,
      symbole: symboleRole(role ?? ''),
      statut: statut.replace(/\p{Extended_Pictographic}\uFE0F?/gu, '').trim(),
      couleur: PALETTE[(membres.length - 1) % PALETTE.length] ?? '#cad3f5',
    })
  }
  return membres
}

export function analyserProjet(md: string): { projet: string; univers: string } {
  const projet = md.match(/\*\*Project:\*\*\s*(.+)/)?.[1]?.trim() ?? md.match(/^>\s*(.+)$/m)?.[1]?.trim() ?? ''
  const univers = md.match(/\*\*Casting universe:\*\*\s*(.+)/)?.[1]?.trim() ?? ''
  return { projet, univers }
}

export function analyserFocus(md: string): string {
  return md.match(/^focus_area:\s*(.+)$/m)?.[1]?.trim() ?? ''
}

/** Une entrée de `.squad/orchestration-log/` : nom `<horodatage>-<agent>[-suffixe].md`. */
export function analyserJournal(nomFichier: string, md: string) {
  const quand = nomFichier.match(/^(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})/)
  const agent = md.match(/\*\*Agent:\*\*\s*([^(\n]+)/)?.[1]?.trim()
    ?? nomFichier.replace(/^[\dT:Z-]+-/, '').replace(/\.md$/, '')
  const resume = (md.match(/\*\*Outcome:\*\*\s*(.+)/)?.[1] ?? md.match(/\*\*Reason routed:\*\*\s*(.+)/)?.[1] ?? '').trim()
  return { quand: quand ? `${quand[1]} ${quand[2]}:${quand[3]}` : '', agent, resume }
}

const normaliser = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[\s_-]+/g, '')

/**
 * Retrouve le membre Squad d'un lancement : `name` (nom de distribution en minuscules)
 * ou description `"🔧 Parker: tâche"`, selon la convention de squad.agent.md.
 */
export function identifierLancement(
  equipe: MembreSquad[],
  nom: string | undefined,
  description: string,
): { membre?: MembreSquad; tache: string } {
  const m = description.match(/^\s*(?:\p{Extended_Pictographic}\uFE0F?\s*)*([^:]{1,40}):\s*(.+)$/u)
  const candidats = [nom, m?.[1]].filter((c): c is string => !!c).map(normaliser)
  const membre = equipe.find(x => candidats.includes(normaliser(x.nom)))
  return { membre, tache: (membre && m?.[2] ? m[2] : description).trim() }
}

export function statutDepuisListe(s: string): StatutExec {
  switch (s) {
    case 'pending':
    case 'running': return 'en-cours'
    case 'waiting':
    case 'idle': return 'attente'
    case 'completed': return 'termine'
    case 'failed': return 'echec'
    default: return 'arrete'
  }
}

export function ajouter(a: Conso, u: { input_tokens: number; output_tokens: number; cache_read_input_tokens: number; cache_creation_input_tokens: number }): Conso {
  return {
    entree: a.entree + u.input_tokens,
    sortie: a.sortie + u.output_tokens,
    cacheLu: a.cacheLu + u.cache_read_input_tokens,
    cacheEcrit: a.cacheEcrit + u.cache_creation_input_tokens,
    requetes: a.requetes + 1,
  }
}

export const totalTokens = (c: Conso) => c.entree + c.sortie + c.cacheLu + c.cacheEcrit

export function additionner(...cs: Conso[]): Conso {
  return cs.reduce((a, c) => ({
    entree: a.entree + c.entree,
    sortie: a.sortie + c.sortie,
    cacheLu: a.cacheLu + c.cacheLu,
    cacheEcrit: a.cacheEcrit + c.cacheEcrit,
    requetes: a.requetes + c.requetes,
  }), CONSO_VIDE)
}

export function formaterTokens(n: number): string {
  if (n < 1000) return String(n)
  if (n < 1_000_000) return `${(n / 1000).toFixed(n < 10_000 ? 1 : 0)}k`
  return `${(n / 1_000_000).toFixed(2)}M`
}

export function formaterDuree(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000))
  if (s < 60) return `${s}s`
  const m = Math.floor(s / 60)
  if (m < 60) return `${m}m${String(s % 60).padStart(2, '0')}`
  return `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}`
}

/** Barre horizontale à huitièmes de bloc. */
export function barre(valeur: number, max: number, largeur: number): string {
  if (max <= 0 || largeur <= 0) return ''
  const huitiemes = Math.round((Math.min(valeur, max) / max) * largeur * 8)
  const pleins = Math.floor(huitiemes / 8)
  const reste = huitiemes % 8
  return '█'.repeat(pleins) + (reste ? '▏▎▍▌▋▊▉'[reste - 1] : '')
}

/** Ordre d'affichage en arbre : chaque agent suivi de ses descendants, avec sa profondeur. */
export function arbre(agents: ExecAgent[]): { agent: ExecAgent; profondeur: number; dernier: boolean }[] {
  const ids = new Set(agents.map(a => a.id))
  const enfants = new Map<string | undefined, ExecAgent[]>()
  for (const a of agents) {
    const parent = a.parentId && ids.has(a.parentId) ? a.parentId : undefined
    enfants.set(parent, [...(enfants.get(parent) ?? []), a])
  }
  const sortie: { agent: ExecAgent; profondeur: number; dernier: boolean }[] = []
  const visiter = (parent: string | undefined, profondeur: number) => {
    const liste = (enfants.get(parent) ?? []).sort((x, y) => x.debut - y.debut)
    liste.forEach((agent, i) => {
      sortie.push({ agent, profondeur, dernier: i === liste.length - 1 })
      visiter(agent.id, profondeur + 1)
    })
  }
  visiter(undefined, 0)
  return sortie
}

// ── Raster ────────────────────────────────────────────────────────────────

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'

export function base64(octets: Uint8Array): string {
  let s = ''
  for (let i = 0; i < octets.length; i += 3) {
    const a = octets[i] ?? 0, b = octets[i + 1], c = octets[i + 2]
    const n = (a << 16) | ((b ?? 0) << 8) | (c ?? 0)
    s += B64.charAt((n >> 18) & 63) + B64.charAt((n >> 12) & 63)
    s += b === undefined ? '=' : B64.charAt((n >> 6) & 63)
    s += c === undefined ? '=' : B64.charAt(n & 63)
  }
  return s
}

const DEFAUT = 0x01000000

function degrade(t: number): number {
  // vert → jaune → rouge
  const [r, g, b] = t < 0.5
    ? [0xa6 + (0xee - 0xa6) * t * 2, 0xda + (0xd4 - 0xda) * t * 2, 0x95 + (0x9f - 0x95) * t * 2]
    : [0xee + (0xed - 0xee) * (t - 0.5) * 2, 0xd4 + (0x87 - 0xd4) * (t - 0.5) * 2, 0x9f + (0x96 - 0x9f) * (t - 0.5) * 2]
  return (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(b)
}

/** Sparkline sur `rangees` lignes : cellules d'un Raster (u32 LE [code, avant-plan, fond]). */
export function sparkline(valeurs: number[], colonnes: number, rangees: number): string {
  const niveaux = ' ▁▂▃▄▅▆▇█'
  const vue = valeurs.slice(-colonnes)
  const decalage = colonnes - vue.length
  const max = Math.max(1, ...vue)
  const octets = new Uint8Array(colonnes * rangees * 12)
  const vueDonnees = new DataView(octets.buffer)
  for (let r = 0; r < rangees; r++) {
    for (let c = 0; c < colonnes; c++) {
      const v = c < decalage ? 0 : (vue[c - decalage] ?? 0)
      const hauteur = Math.round((v / max) * rangees * 8)
      const niveau = Math.max(0, Math.min(8, hauteur - (rangees - 1 - r) * 8))
      const car = niveau === 0 && r === rangees - 1 ? '▁' : niveaux.charAt(niveau)
      const i = (r * colonnes + c) * 12
      vueDonnees.setUint32(i, car.codePointAt(0)!, true)
      vueDonnees.setUint32(i + 4, v > 0 ? degrade(v / max) : 0x494d64, true)
      vueDonnees.setUint32(i + 8, DEFAUT, true)
    }
  }
  return base64(octets)
}

const PAS_SVG = 4 // px par seau : barre de 3 px, 1 px d'écart
const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`
const valide = (v: number) => (Number.isFinite(v) && v > 0 ? v : 0)

/** Sparkline en SVG (surfaces sans Raster : VS Code, desktop, mobile) : histogramme et ligne de base. */
export function sparklineSvg(valeurs: number[], points: number, hauteur: number): { source: string; alt: string } {
  const vue = valeurs.slice(-points).map(valide)
  const decalage = points - vue.length
  const max = Math.max(1, ...vue)
  const largeur = points * PAS_SVG
  const barres = vue.map((v, i) => {
    if (v === 0) return ''
    const h = Math.max(1, Math.round((v / max) * (hauteur - 1)))
    return `<rect x="${(decalage + i) * PAS_SVG}" y="${hauteur - 1 - h}" width="3" height="${h}" fill="${hex(degrade(v / max))}"/>`
  }).join('')
  const source = `<svg xmlns="http://www.w3.org/2000/svg" width="${largeur}" height="${hauteur}" viewBox="0 0 ${largeur} ${hauteur}" preserveAspectRatio="none">`
    + barres
    + `<line x1="0" y1="${hauteur - 0.5}" x2="${largeur}" y2="${hauteur - 0.5}" stroke="#494d64" stroke-width="1"/>`
    + '</svg>'
  const alt = vue.some(v => v > 0)
    ? `Débit des tokens sur 10 min : maximum ${formaterTokens(max)} par 5 s`
    : 'Débit des tokens sur 10 min : aucun token consommé'
  return { source, alt }
}

/** Repli sans Raster ni Svg : une ligne de blocs, ligne de base visible même sans activité. */
export function sparklineTexte(valeurs: number[], colonnes: number): string {
  const vue = valeurs.slice(-colonnes).map(valide)
  const max = Math.max(1, ...vue)
  const blocs = vue.map(v => (v > 0 ? '▁▂▃▄▅▆▇█'.charAt(Math.min(7, Math.floor((v / max) * 8))) : '▁')).join('')
  return '▁'.repeat(colonnes - vue.length) + blocs
}
