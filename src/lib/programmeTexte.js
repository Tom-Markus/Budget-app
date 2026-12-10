/**
 * src/lib/programmeTexte.js — Programme du jour ⇄ texte
 * ----------------------------------------------------------------------------
 * Pour remplir (ou recopier) tout un programme d'un coup, en collant du texte.
 *
 *   ## Lundi · Papa             ← un jour (et sa semaine : Papa / Maman)
 *   07:15-08:00 🌅 Morning #or  ← un bloc : début-fin, emoji, titre, couleur
 *   - Douche froide (10 min)    ← lignes sous un bloc = sa note
 *
 *   ## Samedi                   ← sans mode : le même jour chez Papa ET Maman
 *   ## Vacances                 ← le programme Vacances (pas de mode)
 *
 * Souple : « 07h15 → 08h00 », « 7h », « Lundi (Papa) », « 🔵 Lundi : »…
 * Fin facultative (sinon jusqu'au bloc suivant), « 24:00 » = minuit.
 * Couleurs : #or #bleu #vert #bordeaux #violet #gris (sans : or).
 * Lignes « > … » ou « // … » : commentaires, ignorés.
 *
 * Rien n'est enregistré ici : lireProgrammeTexte rend les programmes lus et
 * ce qui a été ignoré ; la page décide quoi remplacer.
 * ----------------------------------------------------------------------------
 */
import {
  COULEURS_BLOC, LIMITES, MODES_SEMAINE, TYPES_JOUR, blocsDuMode, minutesDepuisHeure,
  nouvelId, separerEmoji,
} from './routine.js'

const sansAccents = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
const p2 = (n) => String(n).padStart(2, '0')

// « Bleu » → « nuit »… (id en base ; voir COULEURS_BLOC)
const COULEUR_PAR_MOT = Object.fromEntries(COULEURS_BLOC.flatMap((c) => [
  [sansAccents(c.label), c.id], [c.id, c.id],
]))
const motCouleur = (id) => sansAccents(COULEURS_BLOC.find((c) => c.id === id)?.label ?? 'or')

const JOURS = TYPES_JOUR.map((t) => t.id).join('|')
const MODES = MODES_SEMAINE.map((m) => m.id).join('|')
// Après nettoyage : « lundi », « lundi papa », « lundi · chez maman »…
const RE_ENTETE = new RegExp(`^(${JOURS})(?:\\s*[·•\\-–—:,/|(]?\\s*(?:chez\\s+)?(${MODES})\\)?)?$`)

const HEURE = String.raw`(\d{1,2})\s*[:hH]\s*(\d{2})?`
const RE_BLOC = new RegExp(`^${HEURE}(?:\\s*(?:-|–|—|→|->|>|à)\\s*${HEURE})?(?:\\s+|$)(.*)$`, 'u')
const RE_PUCE = /^(?:[-*•–—·▪●○◦]|\[[ xX]?\]|[☐☑✔])\s*/u
const RE_COULEUR = /\s#(\p{L}+)\s*$/u

/** « 7 », « 15 » → « 07:15 » ; null si l'heure n'existe pas. 24:00 = minuit. */
function heure(h, m) {
  const hh = Number(h)
  const mm = Number(m ?? 0)
  if (hh === 24 && mm === 0) return '00:00'
  if (hh > 23 || mm > 59) return null
  return `${p2(hh)}:${p2(mm)}`
}

/** « ## 🔵 Lundi · Papa : » → { type: 'lundi', mode: 'papa' } ; sinon null. */
function lireEntete(ligne) {
  const s = sansAccents(ligne)
    .replace(/^[^a-z]+/, '') // #, [, emoji…
    .replace(/[\s\]:.]+$/, '')
    .replace(/^jour\s+(?:de\s+)?/, '') // « Jour Vacances »
    .trim()
  const m = RE_ENTETE.exec(s)
  return m ? { type: m[1], mode: m[2] ?? null } : null
}

const labelType = (id) => TYPES_JOUR.find((t) => t.id === id)?.label ?? id
const labelMode = (id) => MODES_SEMAINE.find((m) => m.id === id)?.label ?? id

/** « Lundi · Papa », « Vacances ». */
export function labelProgramme(type, mode) {
  return mode ? `${labelType(type)} · ${labelMode(mode)}` : labelType(type)
}

/**
 * Lit un programme collé.
 *
 * @param {string} texte
 * @returns {{
 *   programmes: Array<{ type: string, mode: string|null, label: string, blocs: object[] }>,
 *   avertissements: Array<{ ligne: number, message: string }>,
 * }}
 *   programmes : dans l'ordre Papa (lundi → dimanche), Maman, Vacances ;
 *   chaque bloc est prêt à enregistrer (id neuf, trié par heure).
 */
export function lireProgrammeTexte(texte) {
  const avertissements = []
  const avertir = (ligne, message) => avertissements.push({ ligne, message })
  const sections = [] // { types: [{type, mode}], blocs, ligne }
  let section = null
  let bloc = null

  const lignes = String(texte ?? '').split(/\r?\n/)
  lignes.forEach((brute, i) => {
    const n = i + 1
    const ligne = brute.trim()
    if (!ligne || ligne.startsWith('>') || ligne.startsWith('//')) return

    // Puce : toujours une ligne de note (jamais un bloc ni un jour)
    const puce = RE_PUCE.exec(ligne)
    if (!puce) {
      const entete = lireEntete(ligne)
      if (entete) {
        let { mode } = entete
        if (entete.type === 'vacances' && mode) {
          avertir(n, 'Vacances n’a pas de semaine Papa / Maman : mode ignoré.')
          mode = null
        }
        const modes = entete.type === 'vacances' ? [null] : mode ? [mode] : MODES_SEMAINE.map((m) => m.id)
        section = { cles: modes.map((m) => ({ type: entete.type, mode: m })), blocs: [], ligne: n }
        sections.push(section)
        bloc = null
        return
      }

      const m = RE_BLOC.exec(ligne)
      if (m) {
        if (!section) {
          avertir(n, 'Ligne ignorée : écris d’abord le jour au-dessus (ex. « Lundi · Papa »).')
          return
        }
        const debut = Number(m[1]) === 24 ? null : heure(m[1], m[2]) // 24:00 : fin seulement
        const fin = m[3] === undefined ? '' : heure(m[3], m[4])
        if (debut === null || fin === null) {
          avertir(n, 'Ligne ignorée : heure impossible.')
          bloc = null
          return
        }
        let reste = m[5].trim()
        let couleur = 'or'
        const c = RE_COULEUR.exec(` ${reste}`)
        if (c) {
          const id = COULEUR_PAR_MOT[sansAccents(c[1])]
          if (id) couleur = id
          else avertir(n, `Couleur « ${c[1]} » inconnue : or utilisé.`)
          reste = ` ${reste}`.slice(0, c.index).trim()
        }
        const { emoji, texte: titreBrut } = separerEmoji(reste)
        const titre = titreBrut.trim()
        if (!titre) {
          avertir(n, 'Ligne ignorée : il manque le titre du bloc.')
          bloc = null
          return
        }
        if (titre.length > LIMITES.titre) avertir(n, `Titre coupé à ${LIMITES.titre} caractères.`)
        bloc = {
          titre: titre.slice(0, LIMITES.titre).trim(),
          emoji: emoji.slice(0, LIMITES.emoji),
          heure: debut,
          fin: fin === debut ? '' : fin,
          couleur,
          lignesNote: [],
          ligne: n,
        }
        section.blocs.push(bloc)
        return
      }
    }

    // Ligne de note
    const note = puce ? ligne.slice(puce[0].length).trim() : ligne
    if (!note) return
    if (!bloc) {
      avertir(n, section
        ? 'Ligne ignorée : aucun bloc au-dessus pour la note.'
        : 'Ligne ignorée : écris d’abord le jour au-dessus (ex. « Lundi · Papa »).')
      return
    }
    bloc.lignesNote.push(note)
  })

  // Sections → programmes (la dernière version d'un même jour l'emporte)
  const parCle = new Map()
  for (const s of sections) {
    if (s.blocs.length === 0) {
      avertir(s.ligne, `${s.cles.map((k) => labelProgramme(k.type, k.mode)).join(' et ')} : aucun bloc, rien ne change.`)
      continue
    }
    if (s.blocs.length > LIMITES.blocs) {
      avertir(s.ligne, `Maximum ${LIMITES.blocs} blocs par jour : les suivants sont ignorés.`)
    }
    const blocs = s.blocs.slice(0, LIMITES.blocs).map((b) => {
      let note = b.lignesNote.join('\n')
      if (note.length > LIMITES.note) {
        avertir(b.ligne, `Note de « ${b.titre} » coupée à ${LIMITES.note} caractères.`)
        note = note.slice(0, LIMITES.note).trim()
      }
      return { titre: b.titre, emoji: b.emoji, heure: b.heure, fin: b.fin, couleur: b.couleur, note }
    })
    for (const { type, mode } of s.cles) {
      const cle = `${type}:${mode ?? ''}`
      if (parCle.has(cle)) {
        avertir(s.ligne, `${labelProgramme(type, mode)} apparaît deux fois : la dernière version est gardée.`)
      }
      parCle.set(cle, {
        type,
        mode,
        label: labelProgramme(type, mode),
        // id neufs : Papa et Maman ne partagent jamais un bloc
        blocs: trier(blocs.map((b) => ({ id: nouvelId(), ...b, items: [] }))),
      })
    }
  }

  const rang = (p) => {
    const iMode = p.mode ? MODES_SEMAINE.findIndex((m) => m.id === p.mode) : MODES_SEMAINE.length
    return iMode * TYPES_JOUR.length + TYPES_JOUR.findIndex((t) => t.id === p.type)
  }
  const programmes = [...parCle.values()].sort((a, b) => rang(a) - rang(b))
  avertissements.sort((a, b) => a.ligne - b.ligne)
  return { programmes, avertissements }
}

function trier(blocs) {
  const cle = (b) => minutesDepuisHeure(b.heure) ?? 24 * 60
  return [...blocs].sort((a, b) => cle(a) - cle(b))
}

/** Un bloc en texte : « 07:15-08:00 🌅 Morning #or », puis « - ligne de note ». */
function texteBloc(b) {
  const tete = [
    b.fin ? `${b.heure}-${b.fin}` : b.heure,
    b.emoji,
    b.titre,
    `#${motCouleur(b.couleur)}`,
  ].filter(Boolean).join(' ')
  const note = (b.note ?? '').split('\n').map((l) => l.trim()).filter(Boolean).map((l) => `- ${l}`)
  return [tete, ...note]
}

// Deux listes de blocs identiques (hors id / mode) ?
const empreinte = (blocs) => JSON.stringify(trier(blocs).map((b) => [b.heure, b.fin, b.emoji, b.titre, b.couleur, b.note]))

/**
 * Programme enregistré → texte qu'on peut relire avec lireProgrammeTexte.
 * Un jour identique chez Papa et Maman n'est écrit qu'une fois (sans mode).
 * Les blocs sans heure de début (invisibles dans l'agenda) sont laissés de côté.
 *
 * @param {Record<string, object[]>} programme  type de jour → blocs (tous modes)
 */
export function texteDepuisProgramme(programme) {
  const avecHeure = (blocs) => (blocs ?? []).filter((b) => minutesDepuisHeure(b.heure) !== null)
  const jours = TYPES_JOUR.filter((t) => t.id !== 'vacances')
  const communs = new Set(jours.filter((t) => {
    const [a, b] = MODES_SEMAINE.map((m) => avecHeure(blocsDuMode(programme[t.id], m.id)))
    return a.length > 0 && empreinte(a) === empreinte(b)
  }).map((t) => t.id))

  const parties = []
  const section = (titre, blocs) => {
    if (blocs.length === 0) return
    parties.push([`## ${titre}`, ...trier(blocs).flatMap(texteBloc)].join('\n'))
  }
  for (const m of MODES_SEMAINE) {
    for (const t of jours) {
      if (!communs.has(t.id)) section(labelProgramme(t.id, m.id), avecHeure(blocsDuMode(programme[t.id], m.id)))
    }
  }
  for (const t of jours) {
    if (communs.has(t.id)) section(t.label, avecHeure(blocsDuMode(programme[t.id], MODES_SEMAINE[0].id)))
  }
  section('Vacances', avecHeure(programme.vacances))
  return parties.join('\n\n')
}
