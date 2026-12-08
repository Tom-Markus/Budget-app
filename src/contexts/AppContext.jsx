/**
 * src/contexts/AppContext.jsx — version Bloc G
 * ----------------------------------------------------------------------------
 * Identique au Bloc F-bis + une action `reordonner` (drag & drop) avec
 * mise à jour optimiste de l'ordre et rollback en cas d'échec serveur.
 * ----------------------------------------------------------------------------
 */
import { useState, useEffect, useMemo, useCallback, useRef } from 'react'
import { supabase } from '../lib/supabase'
import { AppContext } from '../hooks/useApp'
import { useAuth } from '../hooks/useAuth'
import { useToast } from '../hooks/useToast'
import {
  calculerSoldes, calculerARepartir, simulerAnnulationSure, descendantsIds,
} from '../lib/calculs'
import { formatEuros } from '../lib/formatters'
import * as mutations from '../lib/mutations'
import { sauverCache, lireCache } from '../lib/cacheHorsLigne'

const LIMITE_ENVELOPPES = 100

// Tolérance flottante pour les comparaisons de montants (les montants sont
// des numeric(12,2) mais transitent en float côté JS : 0.1 + 0.2 ≠ 0.3).
const EPSILON = 0.005

// Au-delà, un chargement est considéré comme échoué (réseau « fantôme » :
// connecté au wifi mais sans internet) → bascule en lecture seule.
const DELAI_CHARGEMENT_MS = 12_000
// Fréquence des nouvelles tentatives quand on est hors connexion
const INTERVALLE_RETENTE_MS = 30_000

export const MESSAGE_LECTURE_SEULE =
  'Hors connexion : l’app est en lecture seule. Réessaie quand tu auras du réseau.'

function appliquerDelta(prev, payload) {
  switch (payload.eventType) {
    case 'INSERT':
      if (prev.some(x => x.id === payload.new.id)) return prev
      return [...prev, payload.new]
    case 'UPDATE':
      return prev.map(x => (x.id === payload.new.id ? payload.new : x))
    case 'DELETE':
      return prev.filter(x => x.id !== payload.old.id)
    default:
      return prev
  }
}

export function AppProvider({ children }) {
  const { user } = useAuth()
  const { showToast } = useToast()
  const uid = user?.id ?? null

  const [envelopes, setEnvelopes] = useState([])
  const [mouvements, setMouvements] = useState([])
  const [loading, setLoading] = useState(!!uid)
  const [error, setError] = useState(null)
  const [syncingIds, setSyncingIds] = useState(() => new Set())

  // ----- Mode lecture seule hors connexion -----
  // horsLigne : true dès que le réseau manque OU que le dernier chargement
  // a échoué. Toutes les actions sont alors refusées (voir wrap). Il ne
  // repasse à false qu'après un rechargement COMPLET réussi depuis le
  // serveur — jamais sur la seule foi de l'événement « online ».
  const [horsLigne, setHorsLigne] = useState(
    () => typeof navigator !== 'undefined' && navigator.onLine === false
  )
  const horsLigneRef = useRef(horsLigne)
  useEffect(() => { horsLigneRef.current = horsLigne }, [horsLigne])
  // Date des données affichées (dernière synchro réussie avec le serveur)
  const [derniereSync, setDerniereSync] = useState(null)
  // Incrémenté pour relancer un chargement complet (retour du réseau…)
  const [tentative, setTentative] = useState(0)
  // Les données en mémoire viennent-elles du serveur ? (seules celles-là
  // sont copiées dans le cache local)
  const donneesServeurRef = useRef(false)

  // Reset synchrone quand l'utilisateur change (login/logout) — fait pendant
  // le rendu (pattern React « adjusting state during render ») plutôt que
  // dans un effet, pour éviter un rendu intermédiaire avec les données de
  // l'ancien utilisateur.
  const [prevUid, setPrevUid] = useState(uid)
  if (prevUid !== uid) {
    setPrevUid(uid)
    setEnvelopes([])
    setMouvements([])
    setError(null)
    setLoading(!!uid)
    setDerniereSync(null)
  }
  // (donneesServeurRef est remis à false au début de l'effet de chargement,
  // quand l'utilisateur change — un ref ne se modifie pas pendant le rendu.)
  const uidChargeRef = useRef(null)

  // Fetch initial + Realtime
  useEffect(() => {
    if (!uid) return
    let mounted = true
    if (uidChargeRef.current !== uid) {
      uidChargeRef.current = uid
      donneesServeurRef.current = false
    }

    ;(async () => {
      let minuteur
      try {
        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
          throw new Error('Hors connexion')
        }
        const delai = new Promise((_, rej) => {
          minuteur = setTimeout(() => rej(new Error('Délai de chargement dépassé')), DELAI_CHARGEMENT_MS)
        })
        const [envRes, mvRes] = await Promise.race([
          Promise.all([
            supabase.from('envelopes').select('*')
              .eq('user_id', uid)
              .order('position', { ascending: true }),
            supabase.from('movements').select('*')
              .order('created_at', { ascending: true }),
          ]),
          delai,
        ])
        if (!mounted) return
        if (envRes.error) throw envRes.error
        if (mvRes.error) throw mvRes.error
        const envs = envRes.data ?? []
        const mvs = mvRes.data ?? []
        // Données fraîches et complètes : remplacent tout (y compris les
        // événements temps réel manqués pendant une coupure)
        donneesServeurRef.current = true
        setEnvelopes(envs)
        setMouvements(mvs)
        setError(null)
        setDerniereSync(new Date().toISOString())
        sauverCache(uid, envs, mvs)
        horsLigneRef.current = false
        setHorsLigne(false)

        // Rattrapage des versements automatiques d'épargne échus.
        // Best-effort : un échec ici ne doit pas bloquer le chargement.
        try {
          const epargnesAvecRecurrence = (envRes.data ?? [])
            .filter(e => e.type === 'savings' && Number(e.recurring_amount) > 0)
          if (epargnesAvecRecurrence.length > 0) {
            await mutations.executerRecurrencesDues(epargnesAvecRecurrence)
          }
        } catch (errRec) {
          console.error('Rattrapage récurrences épargne :', errRec)
        }
      } catch (err) {
        if (!mounted) return
        console.error('Chargement :', err)
        horsLigneRef.current = true
        setHorsLigne(true)
        if (donneesServeurRef.current) {
          // Coupure en cours de session : on garde les données déjà en
          // mémoire (les plus récentes), en lecture seule.
        } else {
          // Ouverture de l'app sans réseau : copie locale si elle existe
          const cache = lireCache(uid)
          if (cache) {
            setEnvelopes(cache.envelopes)
            setMouvements(cache.mouvements)
            setDerniereSync(cache.savedAt)
            setError(null)
          } else {
            setError(
              typeof navigator !== 'undefined' && navigator.onLine === false
                ? 'Pas de connexion, et aucune donnée n’est encore enregistrée sur cet appareil.'
                : (err.message || 'Erreur de chargement')
            )
          }
        }
      } finally {
        clearTimeout(minuteur)
        if (mounted) setLoading(false)
      }
    })()

    // PAS de filtre `user_id=` ici : Supabase ne délivre aucun événement
    // DELETE sur un canal filtré, ce qui empêchait les suppressions
    // d'apparaître en direct. Les payloads DELETE ne contiennent que l'id
    // (appliquerDelta ne retire que ce qu'on a déjà) et la RLS filtre
    // INSERT/UPDATE : aucune donnée d'un autre compte n'arrive jusqu'ici.
    const envCh = supabase.channel(`envelopes-${uid}`)
      .on('postgres_changes',
        { event: '*', schema: 'public', table: 'envelopes' },
        (payload) => mounted && setEnvelopes(prev => appliquerDelta(prev, payload)))
      .subscribe()
    const mvCh = supabase.channel(`movements-${uid}`)
      .on('postgres_changes',
        { event: '*', schema: 'public', table: 'movements' },
        (payload) => mounted && setMouvements(prev => appliquerDelta(prev, payload)))
      .subscribe()

    return () => {
      mounted = false
      supabase.removeChannel(envCh)
      supabase.removeChannel(mvCh)
    }
  }, [uid, tentative])

  // Copie locale tenue à jour (temps réel compris) tant qu'on est en ligne
  useEffect(() => {
    if (!uid || horsLigne || !donneesServeurRef.current) return
    const t = setTimeout(() => {
      sauverCache(uid, envelopes, mouvements)
      setDerniereSync(new Date().toISOString())
    }, 1000)
    return () => clearTimeout(t)
  }, [uid, horsLigne, envelopes, mouvements])

  // Détection des coupures / retours du réseau
  useEffect(() => {
    if (!uid) return
    const onOffline = () => { horsLigneRef.current = true; setHorsLigne(true) }
    // Retour du réseau → rechargement complet (le temps réel a pu manquer
    // des changements pendant la coupure)
    const onOnline = () => setTentative(t => t + 1)
    const onVisible = () => {
      if (document.visibilityState === 'visible' && horsLigneRef.current) setTentative(t => t + 1)
    }
    window.addEventListener('offline', onOffline)
    window.addEventListener('online', onOnline)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.removeEventListener('offline', onOffline)
      window.removeEventListener('online', onOnline)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [uid])

  // Hors connexion : nouvelle tentative régulière
  useEffect(() => {
    if (!uid || !horsLigne) return
    const id = setInterval(() => {
      if (typeof navigator === 'undefined' || navigator.onLine !== false) setTentative(t => t + 1)
    }, INTERVALLE_RETENTE_MS)
    return () => clearInterval(id)
  }, [uid, horsLigne])

  // Calculs dérivés
  const soldes = useMemo(() => calculerSoldes(envelopes, mouvements), [envelopes, mouvements])
  const aRepartir = useMemo(() => calculerARepartir(envelopes, mouvements), [envelopes, mouvements])
  const patrimoine = useMemo(() => envelopes.find(e => e.type === 'total') ?? null, [envelopes])
  const racines = useMemo(
    () => envelopes.filter(e => e.type === 'normal' && !e.parent_id && !e.archived_at).sort((a, b) => a.position - b.position),
    [envelopes]
  )
  const creances = useMemo(
    () => envelopes.filter(e => e.type === 'creance').sort((a, b) => a.position - b.position),
    [envelopes]
  )
  const epargnes = useMemo(
    () => envelopes.filter(e => e.type === 'savings').sort((a, b) => a.position - b.position),
    [envelopes]
  )

  const soldeDe = useCallback((id) => soldes.get(id) ?? 0, [soldes])
  const enfantsDe = useCallback(
    (id) => envelopes.filter(e => e.parent_id === id && !e.archived_at).sort((a, b) => a.position - b.position),
    [envelopes]
  )
  const aDesEnfants = useCallback((id) => envelopes.some(e => e.parent_id === id && !e.archived_at), [envelopes])

  const marquerSync = useCallback((id, on) => {
    setSyncingIds(prev => {
      const next = new Set(prev)
      if (on) next.add(id); else next.delete(id)
      return next
    })
  }, [])
  const estSyncing = useCallback((id) => syncingIds.has(id), [syncingIds])

  const wrap = useCallback(async (envIdForSync, fn) => {
    // Lecture seule hors connexion : AUCUNE écriture, et aucune vérification
    // faite sur des données potentiellement périmées.
    if (horsLigneRef.current) {
      showToast({ message: MESSAGE_LECTURE_SEULE, type: 'erreur', duration: 3500 })
      return
    }
    if (envIdForSync) marquerSync(envIdForSync, true)
    try {
      await fn()
    } catch (err) {
      console.error('Action échouée :', err)
      showToast({ message: err.message || 'Action impossible', type: 'erreur', duration: 3000 })
    } finally {
      if (envIdForSync) marquerSync(envIdForSync, false)
    }
  }, [marquerSync, showToast])

  const actions = useMemo(() => ({
    ajouterIncome: (montant, note) =>
      wrap(patrimoine?.id, () => mutations.ajouterIncome(patrimoine.id, montant, note)),

    allouer: (envId, montant, note) =>
      wrap(envId, async () => {
        if (montant > aRepartir + EPSILON) {
          throw new Error(`Montant trop élevé : il ne reste que ${formatEuros(aRepartir)} à répartir.`)
        }
        await mutations.allouer(envId, montant, note)
      }),

    depenser: (envId, montant, note) =>
      wrap(envId, async () => {
        // Une enveloppe peut passer en négatif, mais pas le Patrimoine :
        // impossible de dépenser plus que tout ce qu'on possède.
        const patrimoineDispo = patrimoine ? soldeDe(patrimoine.id) : 0
        if (montant > patrimoineDispo + EPSILON) {
          throw new Error(`Montant trop élevé : ton patrimoine total n'est que de ${formatEuros(patrimoineDispo)}.`)
        }
        await mutations.depenser(envId, montant, note)
      }),

    desallouer: (envId, montant, note) =>
      wrap(envId, async () => {
        const solde = soldeDe(envId)
        if (montant > solde + EPSILON) {
          throw new Error(`Montant trop élevé : il ne reste que ${formatEuros(solde)} dans cette enveloppe.`)
        }
        await mutations.desallouer(envId, montant, note)
      }),

    ajouterCreance: (envId, montant, note) =>
      wrap(envId, () => mutations.ajouterCreance(envId, montant, note)),

    rembourserCreance: (envId, montant, note) =>
      wrap(envId, async () => {
        const solde = soldeDe(envId)
        if (montant > solde + EPSILON) {
          throw new Error(`Montant trop élevé : la dette n'est que de ${formatEuros(solde)}.`)
        }
        await mutations.rembourserCreance(envId, patrimoine.id, montant, note)
      }),

    annulerDernier: (envId) =>
      wrap(envId, async () => {
        const sim = simulerAnnulationSure(envId, envelopes, mouvements)
        if (!sim.ok) throw new Error(sim.raison)
        await mutations.annulerDernier(envId)
        showToast({ message: 'Annulé', type: 'info', duration: 2000 })
      }),

    creerEnveloppeRacine: ({ title, description }) =>
      wrap(null, async () => {
        if (envelopes.filter(e => !e.archived_at).length >= LIMITE_ENVELOPPES) {
          throw new Error('Limite atteinte, contactez le développeur.')
        }
        await mutations.creerEnveloppeRacine(user.id, { title, description })
        showToast({ message: `« ${title.trim()} » créée`, type: 'succes' })
      }),
    creerSousEnveloppe: (parentId, { title, description }) =>
      wrap(parentId, async () => {
        if (envelopes.filter(e => !e.archived_at).length >= LIMITE_ENVELOPPES) {
          throw new Error('Limite atteinte, contactez le développeur.')
        }
        const soldeParente = soldeDe(parentId)
        if (soldeParente < -EPSILON) {
          throw new Error(`Renfloue d'abord cette enveloppe (${formatEuros(soldeParente)}) avant d'y créer une sous-catégorie.`)
        }
        await mutations.creerSousEnveloppe(user.id, parentId, soldeParente, { title, description })
        showToast({ message: `Sous-catégorie « ${title.trim()} » créée`, type: 'succes' })
      }),
    creerCreance: ({ title }) =>
      wrap(null, async () => {
        if (envelopes.filter(e => !e.archived_at).length >= LIMITE_ENVELOPPES) {
          throw new Error('Limite atteinte, contactez le développeur.')
        }
        await mutations.creerCreance(user.id, { title })
        showToast({ message: `Créance « ${title.trim()} » créée`, type: 'succes' })
      }),

    // --- Comptes épargne (indépendants du Patrimoine) ---
    creerEpargne: ({ title }) =>
      wrap(null, async () => {
        if (envelopes.filter(e => !e.archived_at).length >= LIMITE_ENVELOPPES) {
          throw new Error('Limite atteinte, contactez le développeur.')
        }
        await mutations.creerEpargne(user.id, { title })
        showToast({ message: `Compte épargne « ${title.trim()} » créé`, type: 'succes' })
      }),

    ajouterEpargne: (envId, montant, note) =>
      wrap(envId, () => mutations.ajouterEpargne(envId, montant, note)),

    retirerEpargne: (envId, montant, note) =>
      wrap(envId, async () => {
        const solde = soldeDe(envId)
        if (montant > solde + EPSILON) {
          throw new Error(`Montant trop élevé : il ne reste que ${formatEuros(solde)} sur ce compte.`)
        }
        await mutations.retirerEpargne(envId, montant, note)
      }),

    definirRecurrenceEpargne: (envId, montant, interval) =>
      wrap(envId, async () => {
        await mutations.definirRecurrenceEpargne(envId, montant, interval)
        const active = montant != null && montant !== '' && Number(montant) > 0
        showToast({
          message: active ? 'Versement automatique activé' : 'Versement automatique désactivé',
          type: 'succes',
        })
      }),

    modifierEnveloppe: (envId, patch) =>
      wrap(envId, async () => {
        const snapshot = envelopes
        setEnvelopes(prev => prev.map(e => e.id === envId ? { ...e, ...patch } : e))
        try {
          await mutations.modifierEnveloppe(envId, patch)
        } catch (err) {
          setEnvelopes(snapshot)
          throw err
        }
      }),

    modifierNoteMouvement: (mouvementId, note) =>
      wrap(null, async () => {
        const snapshot = mouvements
        setMouvements(prev => prev.map(m => m.id === mouvementId ? { ...m, note: note?.trim() || null } : m))
        try {
          await mutations.modifierNoteMouvement(mouvementId, note)
        } catch (err) {
          setMouvements(snapshot)
          throw err
        }
      }),

    supprimerEnveloppe: (envId, modeAvecEnfants = 'cascade') =>
      wrap(envId, async () => {
        const env = envelopes.find(e => e.id === envId)
        if (!env) throw new Error('Enveloppe introuvable.')
        const solde = soldeDe(envId)
        const aEnfants = aDesEnfants(envId)
        // Une enveloppe en négatif ne peut pas être supprimée : ses dépenses
        // partiraient avec elle (cascade) et le découvert « réapparaîtrait »
        // comme de l'argent dans le Patrimoine.
        const concernees = env.type === 'normal'
          ? (aEnfants && modeAvecEnfants === 'promote' ? [] : [envId, ...descendantsIds(envId, envelopes)])
          : []
        const enNegatif = concernees
          .map(id => envelopes.find(e => e.id === id))
          .find(e => e && !e.archived_at && !aDesEnfants(e.id) && soldeDe(e.id) < 0)
        if (enNegatif) {
          throw new Error(`« ${enNegatif.title} » est en négatif (${formatEuros(soldeDe(enNegatif.id))}) : renfloue-la avant de la supprimer.`)
        }
        // Enveloppe normale avec un historique → ARCHIVAGE (pas d'effacement) :
        // ses dépenses doivent rester déduites du Patrimoine.
        const promote = aEnfants && modeAvecEnfants === 'promote'
        const arbre = env.type === 'normal'
          ? (promote ? [envId] : [envId, ...descendantsIds(envId, envelopes)])
          : []
        const arbreSet = new Set(arbre)
        const aUnHistorique = mouvements.some(m => arbreSet.has(m.envelope_id))
        if (env.type === 'normal' && aUnHistorique) {
          const aRendre = promote ? [] : arbre
            .map(id => envelopes.find(e => e.id === id))
            .filter(e => e && !e.archived_at && !aDesEnfants(e.id) && soldeDe(e.id) > 0)
            .map(e => ({ id: e.id, montant: soldeDe(e.id) }))
          await mutations.archiverEnveloppes({
            aRendre,
            ids: arbre,
            promouvoir: promote ? { de: envId, vers: env.parent_id } : null,
          })
          const maintenant = new Date().toISOString()
          setEnvelopes(prev => prev.map(e => {
            if (arbreSet.has(e.id)) return { ...e, archived_at: e.archived_at ?? maintenant }
            if (promote && e.parent_id === envId && !e.archived_at) return { ...e, parent_id: env.parent_id }
            return e
          }))
          showToast({ message: `« ${env.title} » supprimée`, type: 'succes' })
          return
        }

        await mutations.supprimerEnveloppe(env, solde, aEnfants, patrimoine?.id, modeAvecEnfants)

        // Mise à jour locale immédiate (ne dépend pas du temps réel) :
        // cascade → l'enveloppe, ses descendants et leurs mouvements disparaissent ;
        // promote → l'enveloppe disparaît et ses enfants remontent d'un niveau.
        if (aEnfants && modeAvecEnfants === 'promote') {
          setEnvelopes(prev => prev
            .filter(e => e.id !== envId)
            .map(e => e.parent_id === envId ? { ...e, parent_id: env.parent_id } : e))
          setMouvements(prev => prev.filter(m => m.envelope_id !== envId))
        } else {
          const retires = new Set([envId, ...descendantsIds(envId, envelopes)])
          setEnvelopes(prev => prev.filter(e => !retires.has(e.id)))
          setMouvements(prev => prev.filter(m => !retires.has(m.envelope_id)))
        }
        showToast({ message: `« ${env.title} » supprimée`, type: 'succes' })
      }),

    // --- Réorganisation (drag & drop) ---
    // Optimistic : on applique le nouvel ordre tout de suite (UI fluide),
    // puis on persiste. En cas d'échec serveur, on restaure l'ordre précédent.
    reordonner: (idsOrdonnes) =>
      wrap(null, async () => {
        const updates = idsOrdonnes.map((id, index) => ({ id, position: index }))
        const snapshot = envelopes
        setEnvelopes(prev => prev.map(e => {
          const u = updates.find(x => x.id === e.id)
          return u ? { ...e, position: u.position } : e
        }))
        try {
          await mutations.reordonnerPositions(updates)
        } catch (err) {
          setEnvelopes(snapshot)
          throw err
        }
      }),
  }), [
    wrap, patrimoine, envelopes, mouvements, soldeDe, aDesEnfants,
    aRepartir, user, showToast,
  ])

  const value = {
    envelopes, mouvements, loading, error,
    patrimoine, racines, creances, epargnes,
    soldes, soldeDe, aRepartir,
    horsLigne, derniereSync,
    enfantsDe, aDesEnfants,
    marquerSync, estSyncing,
    actions,
  }
  return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}
