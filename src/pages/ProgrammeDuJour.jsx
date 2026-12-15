/**
 * src/pages/ProgrammeDuJour.jsx — Routine > Programme du jour
 * ----------------------------------------------------------------------------
 * Agenda façon Google Agenda : une colonne par jour, l'heure à la verticale,
 * chaque bloc posé à sa place.
 *   - PC : la semaine en cours (lundi → dimanche).
 *   - Téléphone : 3 jours (hier, aujourd'hui, demain) ; flèches ou glisser
 *     du doigt pour avancer / reculer d'un jour, « Aujourd'hui » pour revenir.
 * Chaque utilisateur construit sa « semaine type » (vide au départ) :
 *   bloc = moment de la journée (🌅 Morning, 06:45 → 07:30), couleur, note.
 *
 *   - Onglet « Vacances » : un programme à part, pour les jours de congé.
 *   - Semaine type en deux versions, « Papa » et « Maman » (garde partagée) :
 *     chaque mode a sa propre semaine ; on bascule avec le sélecteur.
 *     Stockage des blocs : voir MODES_SEMAINE (lib/routine).
 *   - Le mode (Papa / Maman) et l'onglet (Semaine type / Vacances) sont
 *     retenus : on les retrouve en rouvrant l'app, même tout fermée, et
 *     d'un appareil à l'autre. Voir lib/affichageRoutine.
 *   - Toucher un bloc : sa fiche (horaire, note, Modifier, Supprimer).
 *   - Toucher un créneau vide : nouveau bloc à cette heure.
 *   - « Ajouter un bloc » : un bloc sur un ou plusieurs jours d'un coup.
 *   - « Copier un jour » : reprendre le programme d'un jour sur un autre,
 *     y compris d'un mode à l'autre (Lundi · Papa → Lundi · Maman).
 *   - « Importer » : coller tout un programme en texte (plusieurs jours, les
 *     deux modes, Vacances) ; voir lib/programmeTexte.
 *   Rien ne se coche ici : les blocs sont de simples créneaux (les habitudes
 *   à cocher sont dans l'onglet Habitudes).
 *
 * Données : Supabase (migration 011). Les modifications partent ~0,7 s après
 * la dernière action (une requête pour plusieurs changements rapides), et
 * tout ce qui est en attente part quand on quitte la page.
 * ----------------------------------------------------------------------------
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  CalendarDays, ChevronLeft, ChevronRight, ClipboardPaste, Copy, Palmtree, Plus,
} from 'lucide-react'
import { useAuth } from '../hooks/useAuth'
import { useIsDesktop } from '../hooks/useIsDesktop'
import { useToast } from '../hooks/useToast'
import { useAujourdhui } from '../hooks/useAujourdhui'
import PopupConfirmation from '../components/PopupConfirmation'
import FormulaireBloc from '../components/routine/FormulaireBloc'
import DetailBloc from '../components/routine/DetailBloc'
import ImportProgramme from '../components/routine/ImportProgramme'
import Agenda from '../components/routine/Agenda'
import SelecteurVerre from '../components/verre/SelecteurVerre'
import BoutonVerre from '../components/verre/BoutonVerre'
import {
  ChargementRoutine, ErreurRoutine, MigrationManquante,
} from '../components/routine/EtatRoutine'
import {
  LIMITES, MINUTES_JOUR, MODES_SEMAINE, TYPES_JOUR, ajouterJours,
  avecBlocsDuMode, blocsDuMode, dateDepuisISO, estTableManquante, heureDepuisMinutes,
  HEURES_JOURNEE, joursAutour, joursDeLaSemaine, minutesDepuisHeure, nouvelId, plagesBlocs,
  typeJourDe,
} from '../lib/routine'
import {
  ecrireAffichageLocal, lireAffichageLocal, resoudreAffichage,
} from '../lib/affichageRoutine'
import * as api from '../lib/routineApi'

const DELAI_SAUVEGARDE = 700
const JOURS_SEMAINE = TYPES_JOUR.filter((t) => t.id !== 'vacances')
const VUES = [
  { id: 'semaine', label: 'Semaine type', Icone: CalendarDays },
  { id: 'vacances', label: 'Vacances', Icone: Palmtree },
]
const labelMode = (id) => MODES_SEMAINE.find((m) => m.id === id)?.label ?? id

/**
 * Tous les programmes qu'on peut copier : chaque jour de chaque mode, puis
 * Vacances. cle = valeur des listes « De » / « Vers ».
 */
const PROGRAMMES = [
  ...MODES_SEMAINE.flatMap((m) => JOURS_SEMAINE.map((t) => ({
    cle: `${t.id}:${m.id}`, type: t.id, mode: m.id, label: `${t.label} · ${m.label}`,
  }))),
  { cle: 'vacances', type: 'vacances', mode: null, label: 'Vacances' },
]
const programmeDe = (cle) => PROGRAMMES.find((p) => p.cle === cle)

const fmtDate = new Intl.DateTimeFormat('fr-BE', { weekday: 'long', day: 'numeric', month: 'long' })
const fmtJourMois = new Intl.DateTimeFormat('fr-BE', { day: 'numeric', month: 'long' })
const majuscule = (s) => s.charAt(0).toUpperCase() + s.slice(1)
const typeJour = (id) => TYPES_JOUR.find((t) => t.id === id)
const labelType = (id) => typeJour(id)?.label ?? id

/** « 9 – 11 décembre », ou « 30 novembre – 2 décembre » à cheval sur deux mois. */
function titrePeriode(debut, fin) {
  const d = dateDepuisISO(debut)
  const f = dateDepuisISO(fin)
  return d.getMonth() === f.getMonth()
    ? `${d.getDate()} – ${fmtJourMois.format(f)}`
    : `${fmtJourMois.format(d)} – ${fmtJourMois.format(f)}`
}

function minutesMaintenant() {
  const d = new Date()
  return d.getHours() * 60 + d.getMinutes()
}

/** Copie avec un nouvel id (deux jours ne partagent jamais le même bloc). */
function copierBloc(b) {
  return { ...b, id: nouvelId(), items: [] }
}

/** Bloc sans mode (programme Vacances). */
function sansMode(b) {
  const copie = { ...b }
  delete copie.mode
  return copie
}

/** Blocs triés par heure de début (sans heure : à la fin). */
function trier(blocs) {
  const cle = (b) => minutesDepuisHeure(b.heure) ?? MINUTES_JOUR
  return [...blocs].sort((a, b) => cle(a) - cle(b))
}

export default function ProgrammeDuJour() {
  const { user } = useAuth()
  const { showToast } = useToast()
  const aujourdhui = useAujourdhui()
  const estPC = useIsDesktop()

  const [etat, setEtat] = useState('chargement')
  const [erreur, setErreur] = useState('')
  const [programme, setProgramme] = useState({}) // typeJour → blocs[]
  // Affichage retenu (appareil tout de suite, puis Supabase : voir plus bas)
  const affichage = useRef(null)
  if (affichage.current === null) affichage.current = lireAffichageLocal()
  const [vue, setVue] = useState(affichage.current.vue) // semaine | vacances
  const [mode, setMode] = useState(affichage.current.mode) // papa | maman (semaine type)
  const [detail, setDetail] = useState(null) // { type, date, blocId }
  const [formulaire, setFormulaire] = useState(null) // { type?, bloc?, initial?, joursInitiaux? }
  const [aSupprimer, setASupprimer] = useState(null) // { type, bloc }
  const [copie, setCopie] = useState(null) // { source, cible, confirmer }
  const [importOuvert, setImportOuvert] = useState(false)
  const [texteImport, setTexteImport] = useState('')
  const [aImporter, setAImporter] = useState(null) // programmes lus, en attente de confirmation
  const [maintenant, setMaintenant] = useState(minutesMaintenant)
  // Téléphone : décalage (en jours) du jour central par rapport à aujourd'hui.
  // Relatif, pour qu'à minuit la vue « hier, aujourd'hui, demain » suive.
  const [decalage, setDecalage] = useState(0)

  // Changements pas encore envoyés à Supabase (voir « Sauvegardes groupées »)
  const attente = useRef({ programme: {} })
  const minuteur = useRef(null)

  const semaine = useMemo(() => joursDeLaSemaine(aujourdhui), [aujourdhui])
  const centre = ajouterJours(aujourdhui, decalage)
  const troisJours = vue === 'semaine' && !estPC

  // Dates affichées : la semaine (PC), 3 jours autour du jour central
  // (téléphone), ou juste aujourd'hui (programme de vacances).
  const dates = useMemo(() => {
    if (vue === 'vacances') return [aujourdhui]
    return troisJours ? joursAutour(centre) : semaine
  }, [vue, troisJours, centre, aujourdhui, semaine])

  useEffect(() => {
    const t = setInterval(() => setMaintenant(minutesMaintenant()), 30_000)
    return () => clearInterval(t)
  }, [])

  // ------------------------------------------------------------ Chargement
  // L'id et pas l'objet user : celui-ci change à chaque rafraîchissement du
  // jeton (et après l'enregistrement de l'affichage), sans changer de compte.
  // Sinon le programme serait rechargé, au risque d'écraser une modification
  // pas encore envoyée.
  const uid = user?.id
  const charger = useCallback(async () => {
    if (!uid) return
    try {
      setProgramme(await api.chargerProgramme(uid))
      setEtat('pret')
    } catch (e) {
      if (estTableManquante(e.cause)) { setEtat('migration'); return }
      setErreur(e.message)
      setEtat('erreur')
    }
  }, [uid])

  // Fetch au montage : setState après l'await — faux positif (cf. Investments.jsx)
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { charger() }, [charger])

  // ------------------------------------------------------------ Sauvegardes groupées
  const userRef = useRef(user)
  const toastRef = useRef(showToast)
  useEffect(() => { userRef.current = user; toastRef.current = showToast })

  const vider = useCallback(async () => {
    clearTimeout(minuteur.current)
    const { programme: prog } = attente.current
    attente.current = { programme: {} }
    const uid = userRef.current?.id
    if (!uid) return
    const envois = Object.entries(prog).map(([type, blocs]) => api.enregistrerProgramme(uid, type, blocs))
    const resultats = await Promise.allSettled(envois)
    const echec = resultats.find((r) => r.status === 'rejected')
    if (echec) toastRef.current({ type: 'erreur', message: echec.reason.message, duration: 3500 })
  }, [])

  const planifier = useCallback(() => {
    clearTimeout(minuteur.current)
    minuteur.current = setTimeout(vider, DELAI_SAUVEGARDE)
  }, [vider])

  // On quitte la page ou l'app passe en arrière-plan : tout part tout de suite.
  useEffect(() => {
    const surMasquage = () => { if (document.visibilityState === 'hidden') vider() }
    document.addEventListener('visibilitychange', surMasquage)
    return () => {
      document.removeEventListener('visibilitychange', surMasquage)
      vider()
    }
  }, [vider])

  // ------------------------------------------------------------ Affichage retenu
  // Copie de l'appareil d'abord (instantané), puis Supabase : la plus récente
  // gagne. Relu aussi quand l'app revient au premier plan (choix fait entre-
  // temps sur un autre appareil). Envois à la file, dans l'ordre des choix.
  const fileEnvois = useRef(Promise.resolve())

  const envoyerAffichage = useCallback((a) => {
    fileEnvois.current = fileEnvois.current
      .then(() => api.enregistrerAffichage({ mode: a.mode, vue: a.vue, maj: a.maj }))
      .catch(() => { /* silencieux : l'appareil garde le choix, renvoyé au prochain chargement */ })
  }, [])

  const retenirAffichage = useCallback(({ mode: m, vue: v }) => {
    const a = { mode: m, vue: v, maj: Date.now(), existe: true }
    affichage.current = a
    ecrireAffichageLocal(a)
    envoyerAffichage(a)
  }, [envoyerAffichage])

  const synchroniserAffichage = useCallback(async () => {
    let distant
    try { distant = await api.chargerAffichage() } catch { return }
    // Comparé à l'affichage du moment : un choix fait pendant la lecture gagne.
    const r = resoudreAffichage(affichage.current, distant)
    if (r.appliquer) {
      affichage.current = { ...r.affichage, existe: true }
      ecrireAffichageLocal(r.affichage)
      setMode(r.affichage.mode)
      setVue(r.affichage.vue)
    } else if (r.envoyer) {
      envoyerAffichage(affichage.current)
    }
  }, [envoyerAffichage])

  useEffect(() => {
    if (!uid) return undefined
    synchroniserAffichage()
    const surRetour = () => { if (document.visibilityState === 'visible') synchroniserAffichage() }
    document.addEventListener('visibilitychange', surRetour)
    return () => document.removeEventListener('visibilitychange', surRetour)
  }, [uid, synchroniserAffichage])

  /**
   * Modifie les blocs d'un jour. `transformer` reçoit et rend les blocs du
   * mode visé seulement (Papa ou Maman ; Vacances n'a pas de mode) : la ligne
   * enregistrée garde intacts les blocs de l'autre mode.
   */
  function changerBlocs(type, transformer, modeVise = mode) {
    setProgramme((prev) => {
      const tous = prev[type] ?? []
      const blocs = type === 'vacances'
        ? trier(transformer(tous)).map(sansMode)
        : avecBlocsDuMode(tous, modeVise, trier(transformer(blocsDuMode(tous, modeVise))))
      attente.current.programme[type] = blocs
      return { ...prev, [type]: blocs }
    })
    planifier()
  }

  /** Blocs d'un programme de la liste PROGRAMMES (jour + mode, ou Vacances). */
  function blocsDe(cle) {
    const p = programmeDe(cle)
    if (!p) return []
    return p.mode ? blocsDuMode(programme[p.type], p.mode) : (programme[p.type] ?? [])
  }

  function choisirMode(m) {
    setMode(m)
    retenirAffichage({ mode: m, vue })
  }

  function choisirVue(v) {
    setVue(v)
    retenirAffichage({ mode, vue: v })
  }

  // ------------------------------------------------------------ Dérivés
  const colonnes = useMemo(() => (
    vue === 'vacances'
      ? [{ type: 'vacances', date: aujourdhui, court: 'Vacances', long: 'Vacances' }]
      : dates.map((date) => {
        const type = typeJourDe(date)
        return {
          type,
          date,
          court: typeJour(type).court,
          long: majuscule(fmtDate.format(dateDepuisISO(date))),
        }
      })
  ), [vue, aujourdhui, dates])

  // Programme affiché : jour → blocs du mode choisi (Vacances : tels quels)
  const programmeVu = useMemo(() => {
    const r = {}
    for (const t of TYPES_JOUR) {
      r[t.id] = t.id === 'vacances' ? (programme[t.id] ?? []) : blocsDuMode(programme[t.id], mode)
    }
    return r
  }, [programme, mode])

  const plagesParType = useMemo(() => {
    const r = {}
    for (const t of TYPES_JOUR) r[t.id] = plagesBlocs(programmeVu[t.id])
    return r
  }, [programmeVu])


  const typeDuJour = vue === 'vacances' ? 'vacances' : typeJourDe(aujourdhui)
  const programmesRemplis = PROGRAMMES.filter((p) => blocsDe(p.cle).length > 0)
  const suffixeMode = vue === 'vacances' ? '' : ` · ${labelMode(mode)}`

  // Fiche ouverte : relue dans le programme (reflète une modification)
  const cibleDetail = useMemo(() => {
    if (!detail) return null
    const plage = plagesParType[detail.type]?.find((p) => p.bloc.id === detail.blocId)
    if (plage) return plage
    const bloc = programmeVu[detail.type]?.find((b) => b.id === detail.blocId)
    return bloc ? { bloc, debut: 0, fin: 0 } : null
  }, [detail, plagesParType, programmeVu])

  // ------------------------------------------------------------ Rendu
  if (etat === 'chargement') return <Cadre><ChargementRoutine /></Cadre>
  if (etat === 'migration') return <MigrationManquante />
  if (etat === 'erreur') {
    return <ErreurRoutine message={erreur} onReessayer={() => { setEtat('chargement'); charger() }} />
  }

  function ouvrirNouveau(initial = null, types = null) {
    setFormulaire({
      bloc: null,
      initial,
      // Par défaut : le jour du jour (ou, sur téléphone, le jour central affiché)
      joursInitiaux: types ?? [troisJours ? typeJourDe(centre) : typeDuJour],
    })
  }

  function enregistrerBloc(bloc, joursChoisis) {
    const f = formulaire
    setFormulaire(null)
    if (f.bloc) {
      changerBlocs(f.type, (l) => l.map((x) => (x.id === bloc.id ? bloc : x)))
      return
    }
    const cibles = vue === 'vacances' ? ['vacances'] : joursChoisis
    const pleins = []
    cibles.forEach((type, i) => {
      if (programmeVu[type].length >= LIMITES.blocs) { pleins.push(labelType(type)); return }
      changerBlocs(type, (l) => [...l, i === 0 ? bloc : copierBloc(bloc)])
    })
    if (pleins.length) {
      showToast({ type: 'erreur', message: `Maximum ${LIMITES.blocs} blocs : ${pleins.join(', ')} complet.`, duration: 3500 })
    }
  }

  function executerCopie() {
    const source = programmeDe(copie.source)
    const cible = programmeDe(copie.cible)
    const blocs = blocsDe(source.cle).map(copierBloc)
    changerBlocs(cible.type, () => blocs, cible.mode ?? undefined)
    setCopie(null)
    showToast({ type: 'succes', message: `${source.label} copié sur ${cible.label}` })
  }

  /** Programmes lus dans le texte collé → remplacent ceux du même jour · mode. */
  function importer(programmes) {
    const remplis = programmes.filter((p) => blocsDe(p.mode ? `${p.type}:${p.mode}` : p.type).length > 0)
    if (remplis.length > 0) { setAImporter(programmes); return }
    appliquerImport(programmes)
  }

  function appliquerImport(programmes) {
    for (const p of programmes) changerBlocs(p.type, () => p.blocs, p.mode ?? undefined)
    setAImporter(null)
    setImportOuvert(false)
    setTexteImport('')
    const nbBlocs = programmes.reduce((n, p) => n + p.blocs.length, 0)
    showToast({
      type: 'succes',
      message: `Programme importé : ${programmes.length} jour${programmes.length > 1 ? 's' : ''}, ${nbBlocs} bloc${nbBlocs > 1 ? 's' : ''}`,
    })
  }

  /** Liste déroulante des programmes (regroupés par mode). */
  const optionsProgrammes = (liste) => [
    ...MODES_SEMAINE.map((m) => {
      const du = liste.filter((p) => p.mode === m.id)
      return du.length > 0 && (
        <optgroup key={m.id} label={m.label}>
          {du.map((p) => <option key={p.cle} value={p.cle}>{p.label}</option>)}
        </optgroup>
      )
    }),
    ...liste.filter((p) => !p.mode).map((p) => <option key={p.cle} value={p.cle}>{p.label}</option>),
  ]

  const colonneDetail = detail && colonnes.find((c) => c.type === detail.type && c.date === detail.date)

  return (
    <Cadre
      sousTitre={majuscule(fmtDate.format(dateDepuisISO(aujourdhui)))}
    >
      {/* ── Barre d'outils ── */}
      <div className="flex flex-wrap items-center gap-2">
        {/* Les deux sélecteurs restent sur la même ligne, même sur téléphone */}
        <div className="flex flex-nowrap items-center gap-1.5 md:gap-2 max-md:w-full">
          <SelecteurVerre label="Programme affiché" options={VUES} valeur={vue} onChange={choisirVue} className="max-md:flex-auto" />
          {vue === 'semaine' && (
            <SelecteurVerre label="Semaine chez" options={MODES_SEMAINE} valeur={mode} onChange={choisirMode} className="max-md:flex-auto" />
          )}
        </div>
        <span className="flex-1" />
        <BoutonVerre
          onClick={() => setImportOuvert(true)}
          aria-label="Importer un programme"
          className="px-3 md:px-4"
        >
          <ClipboardPaste size={15} aria-hidden="true" />
          Importer
        </BoutonVerre>
        {programmesRemplis.length > 0 && (
          <BoutonVerre
            onClick={() => setCopie({
              // Par défaut : un jour rempli de ce qui est affiché, sinon le premier rempli
              source: (programmesRemplis.find((p) => (vue === 'vacances' ? !p.mode : p.mode === mode))
                ?? programmesRemplis[0]).cle,
              cible: '',
              confirmer: false,
            })}
            aria-expanded={!!copie}
            aria-label="Copier un jour"
            className="px-3 md:px-4"
          >
            <Copy size={15} aria-hidden="true" />
            {/* Téléphone : libellés courts, pour que les trois boutons tiennent sur une ligne */}
            <span className="md:hidden">Copier</span>
            <span className="hidden md:inline">Copier un jour</span>
          </BoutonVerre>
        )}
        <button
          type="button"
          onClick={() => ouvrirNouveau()}
          aria-label="Ajouter un bloc"
          className="inline-flex items-center gap-1.5 h-11 px-3 md:px-4 rounded-full bg-bordeaux text-velin-clair text-sm font-medium hover:bg-bordeaux-clair"
        >
          <Plus size={16} aria-hidden="true" />
          <span className="md:hidden">Ajouter</span>
          <span className="hidden md:inline">Ajouter un bloc</span>
        </button>
      </div>

      {/* ── Copie d'un jour ── */}
      {copie && (
        <section className="surface-velin p-4 flex flex-wrap items-end gap-3" aria-label="Copier un jour">
          <div>
            <label htmlFor="copie-de" className="t-label">De</label>
            <select
              id="copie-de"
              value={copie.source}
              onChange={(e) => setCopie((c) => ({ ...c, source: e.target.value, cible: c.cible === e.target.value ? '' : c.cible }))}
              className="block mt-1.5 h-11 px-3 rounded-md bg-velin-clair border border-encre/[0.12] text-encre"
            >
              {optionsProgrammes(programmesRemplis)}
            </select>
          </div>
          <div>
            <label htmlFor="copie-vers" className="t-label">Vers</label>
            <select
              id="copie-vers"
              value={copie.cible}
              onChange={(e) => setCopie((c) => ({ ...c, cible: e.target.value }))}
              className="block mt-1.5 h-11 px-3 rounded-md bg-velin-clair border border-encre/[0.12] text-encre"
            >
              <option value="">choisir…</option>
              {optionsProgrammes(PROGRAMMES.filter((p) => p.cle !== copie.source))}
            </select>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={!copie.cible}
              onClick={() => {
                if (blocsDe(copie.cible).length > 0) setCopie((c) => ({ ...c, confirmer: true }))
                else executerCopie()
              }}
              className="h-11 px-4 rounded-full bg-nuit text-velin-clair text-sm font-medium disabled:opacity-40 disabled:cursor-not-allowed"
            >
              Copier
            </button>
            <button
              type="button"
              onClick={() => setCopie(null)}
              className="h-11 px-4 rounded-full text-sm text-encre-secondaire hover:text-encre hover:bg-encre/[0.05]"
            >
              Annuler
            </button>
          </div>
        </section>
      )}

      {/* ── Téléphone : navigation jour par jour ── */}
      {troisJours && (
        <div className="flex items-center justify-between gap-2">
          <p className="t-label text-encre-secondaire" aria-live="polite">
            {decalage === 0
              ? 'Hier · aujourd’hui · demain'
              : titrePeriode(dates[0], dates[dates.length - 1])}
          </p>
          <div className="flex items-center gap-1">
            {decalage !== 0 && (
              <button
                type="button"
                onClick={() => setDecalage(0)}
                className="h-11 px-3 rounded-full text-sm text-encre-secondaire hover:text-encre hover:bg-encre/[0.05]"
              >
                Aujourd&rsquo;hui
              </button>
            )}
            <BoutonIcone label="Jour précédent" onClick={() => setDecalage((d) => d - 1)}>
              <ChevronLeft size={18} />
            </BoutonIcone>
            <BoutonIcone label="Jour suivant" onClick={() => setDecalage((d) => d + 1)}>
              <ChevronRight size={18} />
            </BoutonIcone>
          </div>
        </div>
      )}

      <Agenda
        colonnes={colonnes}
        onGlisser={troisJours ? (sens) => setDecalage((d) => d + sens) : null}
        programme={programmeVu}
        plagesParType={plagesParType}
        heures={HEURES_JOURNEE}
        aujourdhui={aujourdhui}
        maintenant={maintenant}
        onOuvrir={(type, date, blocId) => setDetail({ type, date, blocId })}
        onCreneau={(type, minutes) => ouvrirNouveau({
          heure: heureDepuisMinutes(minutes),
          fin: minutes + 60 < MINUTES_JOUR ? heureDepuisMinutes(minutes + 60) : '',
        }, [type])}
      />

      <DetailBloc
        cible={formulaire || aSupprimer ? null : cibleDetail}
        jourLabel={`${colonneDetail?.long ?? labelType(detail?.type)}${suffixeMode}`}
        onModifier={() => {
          setFormulaire({ type: detail.type, bloc: cibleDetail.bloc })
          setDetail(null)
        }}
        onSupprimer={() => {
          setASupprimer({ type: detail.type, bloc: cibleDetail.bloc })
          setDetail(null)
        }}
        onFermer={() => setDetail(null)}
      />

      <FormulaireBloc
        ouvert={!!formulaire}
        bloc={formulaire?.bloc ?? null}
        initial={formulaire?.initial ?? null}
        typeLabel={formulaire?.bloc
          ? `${labelType(formulaire.type)}${suffixeMode}`
          : vue === 'vacances' ? 'Vacances' : `Semaine type${suffixeMode}`}
        joursChoix={vue === 'vacances' ? null : JOURS_SEMAINE}
        joursInitiaux={formulaire?.joursInitiaux ?? []}
        onFermer={() => setFormulaire(null)}
        onEnregistrer={enregistrerBloc}
      />

      <PopupConfirmation
        isOpen={!!aSupprimer}
        onClose={() => setASupprimer(null)}
        title={aSupprimer ? `Supprimer « ${aSupprimer.bloc.titre} » ?` : ''}
        message={aSupprimer
          ? `Le bloc sera retiré du programme : ${labelType(aSupprimer.type).toLowerCase()}${suffixeMode.toLowerCase()}.`
          : ''}
        tone="destructive"
        actions={[
          { label: 'Annuler', variant: 'ghost', onClick: () => setASupprimer(null) },
          {
            label: 'Supprimer', variant: 'destructive',
            onClick: () => {
              const cible = aSupprimer
              setASupprimer(null)
              if (cible) changerBlocs(cible.type, (l) => l.filter((x) => x.id !== cible.bloc.id))
            },
          },
        ]}
      />

      <ImportProgramme
        ouvert={importOuvert && !aImporter}
        programme={programme}
        texte={texteImport}
        onTexte={setTexteImport}
        onFermer={() => setImportOuvert(false)}
        onImporter={importer}
      />

      <PopupConfirmation
        isOpen={!!aImporter}
        onClose={() => setAImporter(null)}
        title={aImporter ? 'Remplacer les jours déjà remplis ?' : ''}
        message={aImporter
          ? `${aImporter.filter((p) => blocsDe(p.mode ? `${p.type}:${p.mode}` : p.type).length > 0).map((p) => p.label).join(', ')} : leurs blocs seront remplacés par ceux du texte. Les autres jours ne bougent pas.`
          : ''}
        tone="destructive"
        actions={[
          { label: 'Annuler', variant: 'ghost', onClick: () => setAImporter(null) },
          { label: 'Remplacer', variant: 'destructive', onClick: () => appliquerImport(aImporter) },
        ]}
      />

      <PopupConfirmation
        isOpen={!!copie?.confirmer}
        onClose={() => setCopie((c) => (c ? { ...c, confirmer: false } : c))}
        title={copie?.confirmer ? `Remplacer le programme : ${programmeDe(copie.cible)?.label} ?` : ''}
        message={copie?.confirmer
          ? `Ses ${blocsDe(copie.cible).length} bloc(s) seront remplacés par ceux de ${programmeDe(copie.source)?.label}.`
          : ''}
        tone="destructive"
        actions={[
          { label: 'Annuler', variant: 'ghost', onClick: () => setCopie((c) => ({ ...c, confirmer: false })) },
          { label: 'Remplacer', variant: 'destructive', onClick: executerCopie },
        ]}
      />
    </Cadre>
  )
}

function BoutonIcone({ label, children, ...props }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className="grid place-items-center w-11 h-11 rounded-full text-encre-secondaire hover:text-encre hover:bg-encre/[0.05]"
      {...props}
    >
      {children}
    </button>
  )
}

function Cadre({ children, sousTitre = null }) {
  return (
    <div className="max-w-6xl mx-auto space-y-4">
      <header>
        <p className="t-label">Routine</p>
        <h1 className="t-h1 mt-1">Programme du jour</h1>
        {sousTitre && <p className="t-body-secondaire mt-1">{sousTitre}</p>}
      </header>
      {children}
    </div>
  )
}
