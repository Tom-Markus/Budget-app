/**
 * src/lib/affichageRoutine.js
 * ----------------------------------------------------------------------------
 * Mémoire de l'affichage du Programme du jour : semaine « Papa » ou « Maman »,
 * onglet « Semaine type » ou « Vacances ». En rouvrant l'app, on retrouve ce
 * qu'on avait laissé, même après avoir tout fermé.
 *
 * Deux copies, horodatées (maj = Date.now() du dernier choix) :
 *   - localStorage de l'appareil : lu tout de suite, au premier affichage ;
 *   - Supabase, dans user_metadata.routine_affichage (comme les favoris de
 *     News) : survit à un stockage vidé et suit d'un appareil à l'autre.
 * Au chargement, la copie la plus RÉCENTE gagne.
 *
 * Logique pure (testée dans tests/affichageRoutine.test.js) ; les appels
 * réseau sont dans lib/routineApi.
 * ----------------------------------------------------------------------------
 */
import { MODES_SEMAINE, MODE_PAR_DEFAUT } from './routine.js'

// Clés déjà utilisées avant la synchronisation : un choix fait avant cette
// mise à jour est repris tel quel (horodaté 0, donc « le plus ancien »).
export const CLE_MODE = 'tc:routine:mode'
export const CLE_VUE = 'tc:routine:vacances' // « 1 » = onglet Vacances
export const CLE_MAJ = 'tc:routine:affichage:maj'

/** Nom de la clé dans user_metadata (Supabase). */
export const CLE_DISTANTE = 'routine_affichage'

export const VUES_ROUTINE = ['semaine', 'vacances']
export const VUE_PAR_DEFAUT = 'semaine'

const modeValide = (m) => MODES_SEMAINE.some((x) => x.id === m)
const majValide = (n) => (Number.isFinite(n) && n > 0 ? n : 0)

/**
 * Affichage propre à partir de n'importe quoi (données venues de la base ou
 * du stockage : jamais de confiance aveugle). null si ce n'est pas un objet.
 */
export function normaliserAffichage(brut) {
  if (!brut || typeof brut !== 'object' || Array.isArray(brut)) return null
  return {
    mode: modeValide(brut.mode) ? brut.mode : MODE_PAR_DEFAUT,
    vue: VUES_ROUTINE.includes(brut.vue) ? brut.vue : VUE_PAR_DEFAUT,
    maj: majValide(Number(brut.maj)),
  }
}

/**
 * Affichage gardé sur l'appareil. `existe` = un choix a déjà été fait ici
 * (sinon ce ne sont que les valeurs par défaut, qui ne doivent pas écraser
 * le choix fait sur un autre appareil).
 */
export function lireAffichageLocal(stockage = globalThis.localStorage) {
  try {
    const mode = stockage?.getItem(CLE_MODE) ?? null
    const vue = stockage?.getItem(CLE_VUE) ?? null
    return {
      mode: modeValide(mode) ? mode : MODE_PAR_DEFAUT,
      vue: vue === '1' ? 'vacances' : VUE_PAR_DEFAUT,
      maj: majValide(Number(stockage?.getItem(CLE_MAJ))),
      existe: mode !== null || vue !== null,
    }
  } catch {
    return { mode: MODE_PAR_DEFAUT, vue: VUE_PAR_DEFAUT, maj: 0, existe: false }
  }
}

export function ecrireAffichageLocal(affichage, stockage = globalThis.localStorage) {
  const a = normaliserAffichage(affichage)
  if (!a) return
  try {
    stockage?.setItem(CLE_MODE, a.mode)
    stockage?.setItem(CLE_VUE, a.vue === 'vacances' ? '1' : '0')
    stockage?.setItem(CLE_MAJ, String(a.maj))
  } catch { /* stockage indisponible */ }
}

/**
 * Compare la copie de l'appareil et celle de Supabase.
 *   - appliquer : la copie distante est à afficher (et à garder sur l'appareil) ;
 *   - envoyer   : la copie de l'appareil est à envoyer à Supabase.
 * Un appareil où l'on n'a encore rien choisi prend toujours la copie distante.
 * À égalité, rien ne bouge (pas d'aller-retour entre deux appareils).
 */
export function resoudreAffichage(local, distantBrut) {
  const distant = normaliserAffichage(distantBrut)
  if (distant && (!local.existe || distant.maj > local.maj)) {
    return { affichage: distant, appliquer: true, envoyer: false }
  }
  const envoyer = local.existe && (!distant || local.maj > distant.maj)
  return { affichage: local, appliquer: false, envoyer }
}
