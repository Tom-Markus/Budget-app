/**
 * src/contexts/AuthContext.jsx
 * ----------------------------------------------------------------------------
 * Contexte d'authentification.
 *
 * Gère l'état de session de l'utilisateur, écoute les changements d'auth
 * (login, logout, refresh token), et expose les actions login/logout.
 *
 * États possibles :
 *   - loading: true              → au démarrage, on vérifie la session existante
 *   - loading: false, user: null → pas de session, on affichera EcranConnexion
 *   - loading: false, user: {…}  → connecté, on affichera l'app
 *
 * Hors connexion : si la session a expiré (> 1 h), Supabase ne peut pas la
 * renouveler sans réseau et répond « pas de session » — alors qu'elle est
 * toujours stockée sur l'appareil. On réutilise alors cette session stockée
 * (uniquement pour identifier l'utilisateur et afficher sa copie locale en
 * lecture seule) et on retente le vrai renouvellement dès le retour du réseau.
 * ----------------------------------------------------------------------------
 */
import { useEffect, useState, useCallback } from 'react'
import { isAuthRetryableFetchError } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'
import { viderCaches } from '../lib/cacheHorsLigne'

const estErreurReseau = (error) =>
  !!error && (isAuthRetryableFetchError(error) ||
    (typeof navigator !== 'undefined' && navigator.onLine === false))

/** Session encore stockée sur l'appareil (lue sans appel réseau). */
function sessionStockee() {
  try {
    const brut = localStorage.getItem(supabase.auth.storageKey)
    if (!brut) return null
    const data = JSON.parse(brut)
    const s = data?.currentSession ?? data
    return s?.user?.id ? s : null
  } catch {
    return null
  }
}
import { AuthContext } from '../hooks/useAuth'

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null)
  const [loading, setLoading] = useState(true)
  const [loginLoading, setLoginLoading] = useState(false)
  const [loginError, setLoginError] = useState(null)

  // Au montage : récupère la session existante (si l'utilisateur revient sur
  // l'app après avoir fermé son navigateur) ET installe un écouteur global
  // qui se déclenche à chaque changement d'auth (login, logout, refresh).
  useEffect(() => {
    let mounted = true

    // Une session « hors-ligne » a-t-elle été utilisée ? (→ re-vérifier au retour du réseau)
    let sessionHorsLigne = false

    // Sans réseau, getSession() peut rester bloqué très longtemps (Supabase
    // réessaie de renouveler la session). Passé ce délai — immédiat si le
    // navigateur se sait hors ligne — on ouvre avec la session stockée ; le
    // vrai résultat de getSession() sera appliqué s'il arrive plus tard.
    const delaiRepli = typeof navigator !== 'undefined' && navigator.onLine === false ? 0 : 5000
    const repli = setTimeout(() => {
      if (!mounted) return
      const s = sessionStockee()
      if (s) {
        sessionHorsLigne = true
        setSession(prev => prev ?? s)
      }
      setLoading(false)
    }, delaiRepli)

    const verifierSession = () => supabase.auth.getSession().then(({ data, error }) => {
      clearTimeout(repli)
      if (!mounted) return
      if (error) console.error('Erreur récupération session :', error)
      let s = data.session ?? null
      if (!s && estErreurReseau(error)) {
        // Pas de réseau : on garde la session stockée (si elle existe)
        s = sessionStockee()
        sessionHorsLigne = !!s
        setSession(s)
      } else {
        sessionHorsLigne = false
        setSession(s)
      }
      setLoading(false)
    })
    verifierSession()

    const onOnline = () => { if (sessionHorsLigne) verifierSession() }
    window.addEventListener('online', onOnline)

    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (event, newSession) => {
        if (!mounted) return
        // INITIAL_SESSION est déjà traité par verifierSession() (qui sait
        // gérer le hors-ligne) : on l'ignore ici pour ne pas l'écraser.
        if (event === 'INITIAL_SESSION') return
        if (newSession) sessionHorsLigne = false
        setSession(newSession)
        if (newSession) setLoginError(null)
      }
    )

    return () => {
      mounted = false
      clearTimeout(repli)
      window.removeEventListener('online', onOnline)
      subscription.unsubscribe()
    }
  }, [])

  /**
   * Lance le flow OAuth Google.
   * Supabase redirige vers Google, Google revient à Supabase, Supabase
   * revient à `redirectTo`. L'écouteur onAuthStateChange ci-dessus se
   * déclenchera tout seul quand on rentrera au bercail avec la session.
   */
  const login = useCallback(async () => {
    setLoginLoading(true)
    setLoginError(null)
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          // window.location.origin = l'URL actuelle de l'app, sans le path.
          // Marche aussi bien en Codespaces qu'en prod sur Vercel.
          redirectTo: window.location.origin + '/',
        },
      })
      if (error) throw error
      // Si on arrive ici, la redirection vers Google est en cours.
      // Le composant va se démonter, pas la peine de toucher au loading.
    } catch (err) {
      console.error('Erreur login :', err)
      setLoginError(err.message || 'Connexion impossible. Réessaye.')
      setLoginLoading(false)
    }
  }, [])

  /**
   * Déconnexion. Vide la session côté Supabase et le localStorage.
   * onAuthStateChange remettra session à null → AuthGate renverra à EcranConnexion.
   */
  const logout = useCallback(async () => {
    // Efface la copie locale du budget (lecture hors-ligne) de cet appareil
    viderCaches()
    const { error } = await supabase.auth.signOut()
    if (error) {
      console.error('Erreur logout :', error)
      throw error
    }
  }, [])

  const value = {
    user: session?.user ?? null,
    session,
    loading,
    loginLoading,
    loginError,
    login,
    logout,
  }

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  )
}