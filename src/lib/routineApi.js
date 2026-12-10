/**
 * src/lib/routineApi.js
 * ----------------------------------------------------------------------------
 * Lectures / écritures Supabase de Routine (tables de la migration 011).
 * Chaque fonction lève une Error lisible en cas d'échec ; l'erreur d'origine
 * est gardée dans error.cause (sert à repérer « table manquante »).
 * La sécurité est assurée côté base (RLS) : on filtre quand même par
 * user_id pour ne demander que ses propres lignes.
 * ----------------------------------------------------------------------------
 */
import { supabase } from './supabase'
import { normaliserBlocs } from './routine'

function echec(message, error) {
  const e = new Error(`${message} : ${error.message}`)
  e.cause = error
  return e
}

// ----------------------------------------------------------------------------
// Habitudes
// ----------------------------------------------------------------------------

export async function chargerHabitudes(userId) {
  const { data, error } = await supabase
    .from('routine_habitudes')
    .select('id, nom, position')
    .eq('user_id', userId)
    .order('position', { ascending: true })
    .order('created_at', { ascending: true })
  if (error) throw echec('Chargement des habitudes impossible', error)
  return data ?? []
}

/** Coches depuis `depuis` (« AAAA-MM-JJ ») → Map habitudeId → Set de dates. */
export async function chargerCochesHabitudes(userId, depuis) {
  const coches = new Map()
  const PAGE = 1000
  for (let debut = 0; ; debut += PAGE) {
    const { data, error } = await supabase
      .from('routine_habitudes_coches')
      .select('habitude_id, jour')
      .eq('user_id', userId)
      .gte('jour', depuis)
      .order('jour', { ascending: true })
      .range(debut, debut + PAGE - 1)
    if (error) throw echec('Chargement des coches impossible', error)
    for (const { habitude_id: id, jour } of data ?? []) {
      if (!coches.has(id)) coches.set(id, new Set())
      coches.get(id).add(jour)
    }
    if (!data || data.length < PAGE) break
  }
  return coches
}

export async function creerHabitude(userId, nom, position) {
  const { data, error } = await supabase
    .from('routine_habitudes')
    .insert({ user_id: userId, nom, position })
    .select('id, nom, position')
    .single()
  if (error) throw echec('Ajout impossible', error)
  return data
}

export async function renommerHabitude(id, nom) {
  const { error } = await supabase.from('routine_habitudes').update({ nom }).eq('id', id)
  if (error) throw echec('Renommage impossible', error)
}

/** Enregistre l'ordre : positions 0..n-1 dans l'ordre du tableau d'id. */
export async function reordonnerHabitudes(ids) {
  const resultats = await Promise.all(
    ids.map((id, position) =>
      supabase.from('routine_habitudes').update({ position }).eq('id', id)
    )
  )
  const erreur = resultats.find((r) => r.error)?.error
  if (erreur) throw echec('Réorganisation impossible', erreur)
}

export async function supprimerHabitude(id) {
  const { error } = await supabase.from('routine_habitudes').delete().eq('id', id)
  if (error) throw echec('Suppression impossible', error)
}

export async function cocherHabitude(userId, habitudeId, jour, coche) {
  const requete = coche
    ? supabase.from('routine_habitudes_coches')
      .upsert({ user_id: userId, habitude_id: habitudeId, jour }, { onConflict: 'habitude_id,jour', ignoreDuplicates: true })
    : supabase.from('routine_habitudes_coches')
      .delete().eq('habitude_id', habitudeId).eq('jour', jour)
  const { error } = await requete
  if (error) throw echec('Synchro de la coche impossible', error)
}

// ----------------------------------------------------------------------------
// Programme du jour
// ----------------------------------------------------------------------------

/** Tous les types de journée → { [typeJour]: blocs[] } (types absents = vides). */
export async function chargerProgramme(userId) {
  const { data, error } = await supabase
    .from('routine_programme')
    .select('type_jour, blocs')
    .eq('user_id', userId)
  if (error) throw echec('Chargement du programme impossible', error)
  const programme = {}
  for (const ligne of data ?? []) programme[ligne.type_jour] = normaliserBlocs(ligne.blocs)
  return programme
}

export async function enregistrerProgramme(userId, typeJour, blocs) {
  const { error } = await supabase
    .from('routine_programme')
    .upsert({ user_id: userId, type_jour: typeJour, blocs }, { onConflict: 'user_id,type_jour' })
  if (error) throw echec('Enregistrement du programme impossible', error)
}

/** Coches du programme entre deux dates incluses → Map jour → Set<idItem>. */
export async function chargerCochesProgrammePeriode(userId, debut, fin) {
  const { data, error } = await supabase
    .from('routine_programme_coches')
    .select('jour, items')
    .eq('user_id', userId)
    .gte('jour', debut)
    .lte('jour', fin)
  if (error) throw echec('Chargement des coches impossible', error)
  const parJour = new Map()
  for (const ligne of data ?? []) {
    const items = Array.isArray(ligne.items) ? ligne.items.filter((x) => typeof x === 'string') : []
    parJour.set(ligne.jour, new Set(items))
  }
  return parJour
}

export async function enregistrerCochesProgramme(userId, jour, ids) {
  const { error } = await supabase
    .from('routine_programme_coches')
    .upsert({ user_id: userId, jour, items: [...ids] }, { onConflict: 'user_id,jour' })
  if (error) throw echec('Synchro des coches impossible', error)
}
