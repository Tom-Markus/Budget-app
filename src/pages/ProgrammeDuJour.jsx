/**
 * src/pages/ProgrammeDuJour.jsx — Routine > Programme du jour
 * ----------------------------------------------------------------------------
 * Agenda façon Google Agenda : une colonne par jour, l'heure à la verticale,
 * chaque bloc posé à sa place.
 *   - PC : la semaine en cours (lundi → dimanche).
 *   - Téléphone : 3 jours (hier, aujourd'hui, demain) ; flèches ou glisser
 *     du doigt pour avancer / reculer d'un jour, « Aujourd'hui » pour revenir.
 * Chaque utilisateur construit sa « semaine type » (vide au départ) :
 *   bloc    = moment de la journée (🌅 Morning, 06:45 → 07:30), couleur, note ;
 *   élément = ce qu'on y fait (Douche froide — 10 min), à cocher.
 *
 *   - Onglet « Vacances » : un programme à part, pour les jours de congé.
 *   - Toucher un bloc : sa fiche (éléments à cocher, Modifier, Supprimer).
 *   - Toucher un créneau vide : nouveau bloc à cette heure.
 *   - « Ajouter un bloc » : un bloc sur un ou plusieurs jours d'un coup.
 *   - « Copier un jour » : reprendre le programme d'un jour sur un autre.
 *   - Les éléments se cochent pour aujourd'hui et les jours passés
 *     (rattrapage), pas pour les jours à venir.
 *
 * Données : Supabase (migration 011). Les modifications partent ~0,7 s après
 * la dernière action (une requête pour plusieurs changements rapides), et
 * tout ce qui est en attente part quand on quitte la page.
 * ----------------------------------------------------------------------------
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  CalendarDays, ChevronLeft, ChevronRight, Copy, Palmtree, Plus,
} from 'lucide-react'
import { useAuth } from '../hooks/useAuth'
import { useIsDesktop } from '../hooks/useIsDesktop'
import { useToast } from '../hooks/useToast'
import { useAujourdhui } from '../hooks/useAujourdhui'
import PopupConfirmation from '../components/PopupConfirmation'
import FormulaireBloc from '../components/routine/FormulaireBloc'
import DetailBloc from '../components/routine/DetailBloc'
import Agenda from '../components/routine/Agenda'
import SelecteurVerre from '../components/verre/SelecteurVerre'
import {
  ChargementRoutine, ErreurRoutine, MigrationManquante,
} from '../components/routine/EtatRoutine'
import {
  LIMITES, MINUTES_JOUR, TYPES_JOUR, ajouterJours, dateDepuisISO, estTableManquante,
  heureDepuisMinutes, heuresAffichees, joursAutour, joursDeLaSemaine, minutesDepuisHeure,
  nouvelId, plagesBlocs, typeJourDe,
} from '../lib/routine'
import * as api from '../lib/routineApi'

// Ancienne clé de l'interrupteur « Je suis en vacances » : « 1 » ouvre
// désormais directement l'onglet Vacances (même sens, rien ne se perd).
const CLE_VUE = 'tc:routine:vacances'
const DELAI_SAUVEGARDE = 700
const JOURS_SEMAINE = TYPES_JOUR.filter((t) => t.id !== 'vacances')
const AUCUNE_COCHE = new Set()
const VUES = [
  { id: 'semaine', label: 'Semaine type', Icone: CalendarDays },
  { id: 'vacances', label: 'Vacances', Icone: Palmtree },
]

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

function lireVue() {
  try { return localStorage.getItem(CLE_VUE) === '1' ? 'vacances' : 'semaine' } catch { return 'semaine' }
}

function minutesMaintenant() {
  const d = new Date()
  return d.getHours() * 60 + d.getMinutes()
}

/** Copie profonde avec de nouveaux id (les coches de deux jours ne se mélangent pas). */
function copierBloc(b) {
  return { ...b, id: nouvelId(), items: b.items.map((it) => ({ ...it, id: nouvelId() })) }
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
  const [coches, setCoches] = useState(() => new Map()) // jour → Set<idItem>
  const [vue, setVue] = useState(lireVue) // semaine | vacances
  const [detail, setDetail] = useState(null) // { type, date, blocId }
  const [formulaire, setFormulaire] = useState(null) // { type?, bloc?, initial?, joursInitiaux? }
  const [aSupprimer, setASupprimer] = useState(null) // { type, bloc }
  const [copie, setCopie] = useState(null) // { source, cible, confirmer }
  const [maintenant, setMaintenant] = useState(minutesMaintenant)
  // Téléphone : décalage (en jours) du jour central par rapport à aujourd'hui.
  // Relatif, pour qu'à minuit la vue « hier, aujourd'hui, demain » suive.
  const [decalage, setDecalage] = useState(0)

  // Changements pas encore envoyés à Supabase (voir « Sauvegardes groupées »)
  const attente = useRef({ programme: {}, coches: {} })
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

  // Coches chargées : la semaine en cours (compteur du jour) + ce qui est
  // affiché (sur téléphone, on peut sortir de la semaine). Dates ISO :
  // l'ordre alphabétique est l'ordre chronologique.
  const debutCoches = dates[0] < semaine[0] ? dates[0] : semaine[0]
  const finCoches = dates[dates.length - 1] > semaine[6] ? dates[dates.length - 1] : semaine[6]

  useEffect(() => {
    const t = setInterval(() => setMaintenant(minutesMaintenant()), 30_000)
    return () => clearInterval(t)
  }, [])

  // ------------------------------------------------------------ Chargement
  const charger = useCallback(async () => {
    if (!user) return
    try {
      setProgramme(await api.chargerProgramme(user.id))
      setEtat('pret')
    } catch (e) {
      if (estTableManquante(e.cause)) { setEtat('migration'); return }
      setErreur(e.message)
      setEtat('erreur')
    }
  }, [user])

  // Fetch au montage : setState après l'await — faux positif (cf. Investments.jsx)
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { charger() }, [charger])

  // Coches de la période (rechargées quand elle change)
  useEffect(() => {
    if (!user) return
    let actif = true
    api.chargerCochesProgrammePeriode(user.id, debutCoches, finCoches)
      .then((parJour) => {
        if (!actif) return
        // Garde ce qui attend encore d'être envoyé (coché pendant le chargement)
        setCoches(() => {
          const next = new Map(parJour)
          for (const [jour, ids] of Object.entries(attente.current.coches)) next.set(jour, ids)
          return next
        })
      })
      .catch((e) => {
        if (actif && !estTableManquante(e.cause)) {
          showToast({ type: 'erreur', message: e.message, duration: 3000 })
        }
      })
    return () => { actif = false }
  }, [user, debutCoches, finCoches, showToast])

  // ------------------------------------------------------------ Sauvegardes groupées
  const userRef = useRef(user)
  const toastRef = useRef(showToast)
  useEffect(() => { userRef.current = user; toastRef.current = showToast })

  const vider = useCallback(async () => {
    clearTimeout(minuteur.current)
    const { programme: prog, coches: ch } = attente.current
    attente.current = { programme: {}, coches: {} }
    const uid = userRef.current?.id
    if (!uid) return
    const envois = [
      ...Object.entries(prog).map(([type, blocs]) => api.enregistrerProgramme(uid, type, blocs)),
      ...Object.entries(ch).map(([jour, ids]) => api.enregistrerCochesProgramme(uid, jour, ids)),
    ]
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

  function changerBlocs(type, transformer) {
    setProgramme((prev) => {
      const blocs = trier(transformer(prev[type] ?? []))
      attente.current.programme[type] = blocs
      return { ...prev, [type]: blocs }
    })
    planifier()
  }

  function basculerItem(jour, id) {
    setCoches((prev) => {
      const next = new Map(prev)
      const ids = new Set(next.get(jour) ?? [])
      if (ids.has(id)) ids.delete(id); else ids.add(id)
      next.set(jour, ids)
      attente.current.coches[jour] = ids
      return next
    })
    planifier()
  }

  function choisirVue(v) {
    setVue(v)
    try { localStorage.setItem(CLE_VUE, v === 'vacances' ? '1' : '0') } catch { /* stockage indisponible */ }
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

  const plagesParType = useMemo(() => {
    const r = {}
    for (const t of TYPES_JOUR) r[t.id] = plagesBlocs(programme[t.id] ?? [])
    return r
  }, [programme])

  const heures = useMemo(
    () => heuresAffichees(colonnes.flatMap((c) => plagesParType[c.type])),
    [colonnes, plagesParType]
  )

  const typeDuJour = vue === 'vacances' ? 'vacances' : typeJourDe(aujourdhui)
  const itemsDuJour = (programme[typeDuJour] ?? []).flatMap((b) => b.items)
  const cochesDuJour = coches.get(aujourdhui) ?? AUCUNE_COCHE
  const faitsDuJour = itemsDuJour.filter((it) => cochesDuJour.has(it.id)).length
  const typesRemplis = TYPES_JOUR.filter((t) => (programme[t.id]?.length ?? 0) > 0)
  const vide = colonnes.every((c) => (programme[c.type]?.length ?? 0) === 0)

  // Fiche ouverte : relue dans le programme (reflète une modification)
  const cibleDetail = useMemo(() => {
    if (!detail) return null
    const plage = plagesParType[detail.type]?.find((p) => p.bloc.id === detail.blocId)
    if (plage) return plage
    const bloc = programme[detail.type]?.find((b) => b.id === detail.blocId)
    return bloc ? { bloc, debut: 0, fin: 0 } : null
  }, [detail, plagesParType, programme])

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
      if ((programme[type]?.length ?? 0) >= LIMITES.blocs) { pleins.push(labelType(type)); return }
      changerBlocs(type, (l) => [...l, i === 0 ? bloc : copierBloc(bloc)])
    })
    if (pleins.length) {
      showToast({ type: 'erreur', message: `Maximum ${LIMITES.blocs} blocs : ${pleins.join(', ')} complet.`, duration: 3500 })
    }
  }

  function executerCopie() {
    const { source, cible } = copie
    changerBlocs(cible, () => (programme[source] ?? []).map(copierBloc))
    setCopie(null)
    showToast({ type: 'succes', message: `${labelType(source)} copié sur ${labelType(cible).toLowerCase()}` })
  }

  const colonneDetail = detail && colonnes.find((c) => c.type === detail.type && c.date === detail.date)
  const dateDetail = detail?.date ?? null
  const cochableDetail = !!dateDetail && dateDetail <= aujourdhui

  return (
    <Cadre
      sousTitre={(
        <>
          {majuscule(fmtDate.format(dateDepuisISO(aujourdhui)))}
          {itemsDuJour.length > 0 && (
            <span className="text-encre-tertiaire">
              {' · '}
              <span className="tabular-nums">{faitsDuJour}/{itemsDuJour.length}</span> fait{faitsDuJour > 1 ? 's' : ''} aujourd&rsquo;hui
            </span>
          )}
        </>
      )}
    >
      {/* ── Barre d'outils ── */}
      <div className="flex flex-wrap items-center gap-2">
        <SelecteurVerre label="Programme affiché" options={VUES} valeur={vue} onChange={choisirVue} />
        <span className="flex-1" />
        {typesRemplis.length > 0 && (
          <button
            type="button"
            onClick={() => setCopie({ source: typesRemplis[0].id, cible: '', confirmer: false })}
            aria-expanded={!!copie}
            className="inline-flex items-center gap-1.5 h-11 px-4 rounded-full border border-solid border-encre/[0.12] text-sm text-encre-secondaire hover:text-encre hover:border-or/50"
          >
            <Copy size={15} aria-hidden="true" />
            Copier un jour
          </button>
        )}
        <button
          type="button"
          onClick={() => ouvrirNouveau()}
          className="inline-flex items-center gap-1.5 h-11 px-4 rounded-full bg-bordeaux text-velin-clair text-sm font-medium hover:bg-bordeaux-clair"
        >
          <Plus size={16} aria-hidden="true" />
          Ajouter un bloc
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
              {typesRemplis.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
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
              {TYPES_JOUR.filter((t) => t.id !== copie.source).map((t) => (
                <option key={t.id} value={t.id}>{t.label}</option>
              ))}
            </select>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={!copie.cible}
              onClick={() => {
                if ((programme[copie.cible]?.length ?? 0) > 0) setCopie((c) => ({ ...c, confirmer: true }))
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

      {vide && (
        <p className="t-body-secondaire">
          {vue === 'vacances'
            ? 'Ton programme de vacances est vide. '
            : 'Ta semaine type est vide. '}
          Touche un créneau de l&rsquo;agenda ou « Ajouter un bloc » pour commencer
          (ex. 🌅 Morning de 06:45 à 07:30).
        </p>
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
        programme={programme}
        plagesParType={plagesParType}
        heures={heures}
        aujourdhui={aujourdhui}
        maintenant={maintenant}
        coches={coches}
        onOuvrir={(type, date, blocId) => setDetail({ type, date, blocId })}
        onCreneau={(type, minutes) => ouvrirNouveau({
          heure: heureDepuisMinutes(minutes),
          fin: minutes + 60 < MINUTES_JOUR ? heureDepuisMinutes(minutes + 60) : '',
        }, [type])}
      />

      <DetailBloc
        cible={formulaire || aSupprimer ? null : cibleDetail}
        jourLabel={colonneDetail?.long ?? labelType(detail?.type)}
        cochable={cochableDetail}
        aideCoches={dateDetail && dateDetail > aujourdhui ? 'Tu pourras cocher ces éléments le jour même.' : ''}
        coches={(dateDetail && coches.get(dateDetail)) || AUCUNE_COCHE}
        onBasculer={(id) => dateDetail && basculerItem(dateDetail, id)}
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
          ? labelType(formulaire.type)
          : vue === 'vacances' ? 'Vacances' : 'Semaine type'}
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
          ? `Le bloc sera retiré du programme : ${labelType(aSupprimer.type).toLowerCase()}.`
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

      <PopupConfirmation
        isOpen={!!copie?.confirmer}
        onClose={() => setCopie((c) => (c ? { ...c, confirmer: false } : c))}
        title={copie ? `Remplacer le programme : ${labelType(copie.cible).toLowerCase()} ?` : ''}
        message={copie
          ? `Ses ${programme[copie.cible]?.length ?? 0} bloc(s) seront remplacés par ceux de ${labelType(copie.source).toLowerCase()}.`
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
