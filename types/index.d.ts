export type MembreSquad = {
  nom: string
  role: string
  emoji: string
  symbole: string
  statut: string
  couleur: string
}

export type ContexteSquad = {
  projet: string
  univers: string
  focus: string
  decisionsEnAttente: number
  journal: { quand: string; agent: string; resume: string }[]
  trouve: boolean
}

export type Conso = {
  entree: number
  sortie: number
  cacheLu: number
  cacheEcrit: number
  requetes: number
}

export type StatutExec = 'en-cours' | 'attente' | 'termine' | 'echec' | 'arrete'

export type ExecAgent = {
  id: string
  parentId?: string
  membre?: string
  emoji: string
  tache: string
  type: string
  modele?: string
  statut: StatutExec
  debut: number
  fin?: number
  outil?: string
  outils: number
  conso: Conso
}

declare module 'claude-code' {
  interface PluginState {
    'squad-pane': {
      equipe: MembreSquad[]
      contexte: ContexteSquad
      agents: Record<string, ExecAgent>
      principal: Conso
      serie: number[]
      tic: number
      occupe: boolean
    }
  }
}
