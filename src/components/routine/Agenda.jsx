/**
 * src/components/routine/Agenda.jsx — grille de l'agenda (Programme du jour)
 * ----------------------------------------------------------------------------
 * Grille heures × jours façon Google Agenda :
 *   - en-tête des jours COLLANT (reste sous la capsule des sous-onglets
 *     pendant le défilement), jour du jour en pastille or, avancement
 *     « 3/9 » des jours passés et du jour même ;
 *   - lignes d'heure + demi-heure plus discrète ; heure actuelle en rouge
 *     (ligne + étiquette dans la gouttière) ;
 *   - blocs : fond teinté de leur couleur, liseré à gauche, titre en haut
 *     (coupé par « … » si trop long), horaire dès 45 min, note dès 2 h,
 *     avancement ou coche ✓ en haut à droite ;
 *   - blocs qui se chevauchent : en cascade (le suivant recouvre en partie
 *     le précédent, liseré clair entre les deux), comme Google Agenda.
 *
 * Mise en page : la hauteur d'une heure est une variable CSS (--h), plus
 * grande sur PC ; tout le placement se fait en calc(var(--h) * …).
 * Couleurs : jetons --bloc-* et --agenda-* (tokens.css), clair et sombre.
 *
 * Ordre d'empilement (sous la capsule des sous-onglets, z-10) :
 *   blocs 1–4 < bloc survolé 5 < ligne « maintenant » 6 < en-tête 7.
 * ----------------------------------------------------------------------------
 */
import { useMemo, useRef } from 'react'
import { Check } from 'lucide-react'
import {
  MINUTES_JOUR, blocEnCours, couleurBloc, dateDepuisISO, disposerPlages, heureDepuisMinutes,
  minutesDepuisHeure,
} from '../../lib/routine'

const h = (minutes) => heureDepuisMinutes(minutes).replace(':', 'h')
const finTexte = (fin) => (fin >= MINUTES_JOUR ? '24h00' : h(fin))

// En-tête collant : juste sous la capsule des sous-onglets (collée à
// 10 px du haut + pt-4 / md:pt-6 + 52 px de capsule), + 6 px d'air.
const HAUT_ENTETE = 'top-[calc(env(safe-area-inset-top,0px)+84px)] md:top-[calc(env(safe-area-inset-top,0px)+92px)]'

/**
 * @param {object}   props
 * @param {Array}    props.colonnes       [{ type, date, court, long }]
 * @param {object}   props.programme      typeJour → blocs[]
 * @param {object}   props.plagesParType  typeJour → plages (voir plagesBlocs)
 * @param {{debut:number, fin:number}} props.heures  heures affichées
 * @param {string}   props.aujourdhui     « AAAA-MM-JJ »
 * @param {number}   props.maintenant     minutes depuis minuit
 * @param {Map}      props.coches         jour → Set<idItem>
 * @param {Function} props.onOuvrir       (type, date, blocId)
 * @param {Function} props.onCreneau      (type, minutes) — clic sur un créneau vide
 * @param {Function} [props.onGlisser]    (+1 | -1) — glisser du doigt (téléphone)
 */
export default function Agenda({
  colonnes, programme, plagesParType, heures, aujourdhui, maintenant, coches, onOuvrir, onCreneau,
  onGlisser = null,
}) {
  const nbHeures = heures.fin - heures.debut
  const depart = useRef(null)
  const gabarit = { gridTemplateColumns: `var(--gouttiere) repeat(${colonnes.length}, minmax(0, 1fr))` }
  const sansHeure = colonnes.map((c) => (programme[c.type] ?? []).filter((b) => minutesDepuisHeure(b.heure) === null))
  const aSansHeure = sansHeure.some((l) => l.length > 0)

  // Heure actuelle : seulement si le jour même est affiché (pas en Vacances)
  const aujourdhuiVisible = colonnes.some((c) => c.date === aujourdhui && c.type !== 'vacances')
  const maintenantVisible = aujourdhuiVisible
    && maintenant >= heures.debut * 60 && maintenant < heures.fin * 60

  function surCreneau(e, type) {
    if (e.target !== e.currentTarget) return // clic sur un bloc
    const r = e.currentTarget.getBoundingClientRect()
    const minutes = heures.debut * 60 + ((e.clientY - r.top) / r.height) * nbHeures * 60
    onCreneau(type, Math.max(0, Math.floor(minutes / 30) * 30))
  }

  // Glisser du doigt (téléphone) : à gauche = jour suivant, à droite = jour
  // précédent. Geste franchement horizontal seulement, pour ne pas gêner
  // le défilement vertical ; un glissé ne déclenche pas de clic.
  const glisser = onGlisser && {
    onTouchStart: (e) => {
      const t = e.touches[0]
      depart.current = e.touches.length === 1 ? { x: t.clientX, y: t.clientY } : null
    },
    onTouchEnd: (e) => {
      const d = depart.current
      depart.current = null
      if (!d) return
      const t = e.changedTouches[0]
      const dx = t.clientX - d.x
      const dy = t.clientY - d.y
      if (Math.abs(dx) > 60 && Math.abs(dx) > 2 * Math.abs(dy)) onGlisser(dx < 0 ? 1 : -1)
    },
  }

  return (
    <section
      className="surface-velin [--h:48px] md:[--h:56px] [--gouttiere:2.75rem] md:[--gouttiere:3.5rem]"
      aria-label="Agenda"
      {...glisser}
    >
      {/* ── En-tête des jours (collant) ── */}
      <div
        className={`sticky ${HAUT_ENTETE} z-[7] grid bg-velin-clair rounded-t-[var(--radius-lg)] border-b border-solid border-[color:var(--agenda-ligne-heure)] px-1.5 md:px-3`}
        style={gabarit}
      >
        <span aria-hidden="true" />
        {colonnes.map((c) => (
          <EnteteJour
            key={c.date}
            colonne={c}
            aujourdhui={aujourdhui}
            blocs={programme[c.type] ?? []}
            coches={coches.get(c.date)}
          />
        ))}
      </div>

      <div className="px-1.5 md:px-3 pb-2 md:pb-3">
        {/* Blocs sans heure (anciens blocs) */}
        {aSansHeure && (
          <div className="grid border-b border-solid border-[color:var(--agenda-ligne-heure)] py-1" style={gabarit}>
            <span className="t-meta text-[10px] self-center text-right pr-2" aria-hidden="true">—</span>
            {colonnes.map((c, i) => (
              <ul key={c.date} className="min-w-0 space-y-0.5 px-px" aria-label={`${c.long} — blocs sans heure`}>
                {sansHeure[i].map((b) => (
                  <li key={b.id}>
                    <button
                      type="button"
                      onClick={() => onOuvrir(c.type, c.date, b.id)}
                      className="w-full min-h-[28px] px-1.5 rounded-md text-left text-[11px] md:text-xs font-medium text-encre truncate"
                      style={{ background: `color-mix(in srgb, ${couleurBloc(b.couleur)} var(--agenda-fond-bloc), var(--velin-clair))` }}
                    >
                      {b.emoji} {b.titre}
                    </button>
                  </li>
                ))}
              </ul>
            ))}
          </div>
        )}

        {/* ── Corps : gouttière des heures + colonnes ── */}
        <div className="grid pt-2" style={gabarit}>
          <Gouttiere heures={heures} maintenant={maintenantVisible ? maintenant : null} />
          {colonnes.map((c) => (
            <Colonne
              key={c.date}
              colonne={c}
              plages={plagesParType[c.type]}
              heures={heures}
              aujourdhui={aujourdhui}
              maintenant={maintenant}
              coches={coches.get(c.date)}
              onOuvrir={(blocId) => onOuvrir(c.type, c.date, blocId)}
              onClic={(e) => surCreneau(e, c.type)}
            />
          ))}
        </div>
      </div>
    </section>
  )
}

/** Nom court du jour, date (pastille or le jour même), avancement « 3/9 ». */
function EnteteJour({ colonne, aujourdhui, blocs, coches }) {
  const vacances = colonne.type === 'vacances'
  const estAujourdhui = !vacances && colonne.date === aujourdhui
  const passe = !vacances && colonne.date < aujourdhui
  const total = blocs.reduce((n, b) => n + b.items.length, 0)
  const faits = blocs.reduce((n, b) => n + b.items.filter((it) => coches?.has(it.id)).length, 0)
  const avancement = !vacances && total > 0 && colonne.date <= aujourdhui
  const complet = avancement && faits === total

  return (
    <div className="flex flex-col items-center gap-1 py-2.5 md:py-3 min-w-0" aria-hidden="true">
      <span
        className={`text-[10px] md:text-[11px] uppercase tracking-[0.12em] font-medium
          ${estAujourdhui ? 'text-encre font-semibold' : passe ? 'text-encre-tertiaire' : 'text-encre-secondaire'}`}
      >
        {colonne.court}
      </span>
      {!vacances && (
        <span
          className={`grid place-items-center w-8 h-8 md:w-9 md:h-9 rounded-full text-[15px] md:text-[17px] font-medium tabular-nums leading-none
            ${estAujourdhui ? 'bg-or text-velin-clair shadow-sm' : passe ? 'text-encre-tertiaire' : 'text-encre'}`}
        >
          {dateDepuisISO(colonne.date).getDate()}
        </span>
      )}
      {/* Hauteur réservée même sans avancement : les en-têtes restent alignés */}
      <span className="h-3.5 inline-flex items-center gap-0.5 text-[10px] leading-none tabular-nums text-encre-tertiaire">
        {avancement && (complet
          ? <><Check size={11} strokeWidth={3} className="text-or" />{total}/{total}</>
          : `${faits}/${total}`)}
      </span>
    </div>
  )
}

/** Heures dans la marge de gauche + étiquette rouge de l'heure actuelle. */
function Gouttiere({ heures, maintenant }) {
  const nbHeures = heures.fin - heures.debut
  const libelles = Array.from({ length: nbHeures - 1 }, (_, i) => heures.debut + 1 + i)
    // l'étiquette rouge remplace l'heure pleine trop proche
    .filter((x) => maintenant === null || Math.abs(x * 60 - maintenant) >= 15)

  return (
    <div className="relative" style={{ height: `calc(var(--h) * ${nbHeures})` }} aria-hidden="true">
      {libelles.map((heure) => (
        <span
          key={heure}
          className="absolute right-2 -translate-y-1/2 text-[10px] md:text-[11px] tabular-nums text-encre-tertiaire"
          style={{ top: `calc(var(--h) * ${heure - heures.debut})` }}
        >
          {heure}h
        </span>
      ))}
      {maintenant !== null && (
        <span
          className="absolute right-1 -translate-y-1/2 px-1 py-px rounded text-[10px] md:text-[11px] font-semibold tabular-nums leading-tight text-white"
          style={{ top: `calc(var(--h) * ${(maintenant / 60) - heures.debut})`, background: 'var(--rouge)' }}
        >
          {heureDepuisMinutes(maintenant)}
        </span>
      )}
    </div>
  )
}

function Colonne({ colonne, plages, heures, aujourdhui, maintenant, coches, onOuvrir, onClic }) {
  const nbHeures = heures.fin - heures.debut
  const vacances = colonne.type === 'vacances'
  const estAujourdhui = colonne.date === aujourdhui
  const enCoursId = estAujourdhui ? blocEnCours(plages, maintenant) : null
  const disposees = useMemo(() => disposerPlages(plages), [plages])
  const cochable = colonne.date <= aujourdhui
  const ligneMaintenant = estAujourdhui && !vacances
    && maintenant >= heures.debut * 60 && maintenant < heures.fin * 60

  return (
    <section
      aria-label={colonne.long}
      onClick={onClic}
      className={`relative min-w-0 border-l border-solid border-[color:var(--agenda-ligne-heure)] cursor-pointer
        ${estAujourdhui && !vacances ? 'bg-or/[0.045]' : ''}`}
      style={{
        height: `calc(var(--h) * ${nbHeures})`,
        // Ligne pleine à chaque heure, plus discrète à la demi-heure
        backgroundImage: 'linear-gradient(to bottom, var(--agenda-ligne-heure) 1px, transparent 1px), linear-gradient(to bottom, var(--agenda-ligne-demi) 1px, transparent 1px)',
        backgroundSize: '100% var(--h), 100% var(--h)',
        backgroundPosition: '0 0, 0 calc(var(--h) / 2)',
      }}
    >
      <ul>
        {disposees.map((plage) => (
          <Bloc
            key={plage.bloc.id}
            plage={plage}
            heures={heures}
            coches={coches}
            cochable={cochable}
            enCours={plage.bloc.id === enCoursId}
            onOuvrir={onOuvrir}
          />
        ))}
      </ul>

      {ligneMaintenant && (
        <span
          className="absolute left-0 right-0 z-[6] h-0.5 pointer-events-none"
          style={{ top: `calc(var(--h) * ${(maintenant / 60) - heures.debut} - 1px)`, background: 'var(--rouge)' }}
          aria-hidden="true"
        >
          <span className="absolute -left-1 -top-[3px] w-2 h-2 rounded-full" style={{ background: 'var(--rouge)' }} />
        </span>
      )}
    </section>
  )
}

function Bloc({ plage, heures, coches, cochable, enCours, onOuvrir }) {
  const { bloc, debut, fin, colonne: col, colonnes } = plage
  const couleur = couleurBloc(bloc.couleur)
  const duree = fin - debut
  const nbItems = bloc.items.length
  const faits = bloc.items.filter((it) => coches?.has(it.id)).length
  const termine = cochable && nbItems > 0 && faits === nbItems
  const chevauche = colonnes > 1
  // Bloc en cascade (étroit) : l'heure de début suffit
  const horaire = chevauche ? h(debut) : `${h(debut)} – ${finTexte(fin)}`

  // Cascade : chaque bloc commence à sa part de largeur ; tous sauf le
  // dernier débordent sous le suivant (plus de place pour le titre).
  const part = 100 / colonnes
  const gauche = col * part
  const largeur = !chevauche ? 100 : col === colonnes - 1 ? part : Math.min(part * 1.7, 100 - gauche)
  const z = enCours ? 4 : chevauche ? Math.min(col + 1, 3) : 1

  // Ce qui tient dans la hauteur (heure = 48 px téléphone, 56 px PC)
  const avecHoraire = duree >= 45
  const avecNote = !!bloc.note && duree >= 120 && !chevauche
  const avecAvancement = nbItems > 0 && cochable && !chevauche

  return (
    <li>
      <button
        type="button"
        onClick={() => onOuvrir(bloc.id)}
        aria-label={[
          `${h(debut)} à ${fin >= MINUTES_JOUR ? 'minuit' : h(fin)}`, bloc.titre,
          nbItems ? (cochable ? `${faits} sur ${nbItems} faits` : `${nbItems} éléments`) : '',
          enCours ? 'en cours' : '',
        ].filter(Boolean).join(', ')}
        aria-current={enCours ? 'time' : undefined}
        className={`absolute flex flex-col justify-start text-left overflow-hidden
          rounded-md ${chevauche ? 'px-1' : 'px-1.5'} md:px-2 py-[3px] md:py-1
          transition-shadow duration-200 hover:shadow-md hover:!z-[5] focus-visible:!z-[5]
          ${enCours ? 'ring-2 ring-or ring-offset-1 ring-offset-velin-clair shadow-md' : chevauche ? 'ring-1 ring-velin-clair' : ''}`}
        style={{
          top: `calc(var(--h) * ${(debut / 60) - heures.debut} + 1px)`,
          height: `max(1.25rem, calc(var(--h) * ${duree / 60} - 2px))`,
          left: `calc(${gauche}% + 2px)`,
          width: `calc(${largeur}% - 4px)`,
          zIndex: z,
          // Liseré de couleur à gauche seulement (le reset des boutons met
          // border: none ; on fixe largeur + style ici).
          borderStyle: 'solid',
          borderWidth: '0 0 0 3px',
          borderLeftColor: couleur,
          background: `color-mix(in srgb, ${couleur} var(${termine ? '--agenda-fond-fait' : '--agenda-fond-bloc'}), var(--velin-clair))`,
        }}
      >
        <span className="flex items-start gap-1 w-full min-w-0">
          <span className={`flex-1 min-w-0 truncate text-[11px] md:text-xs font-semibold leading-tight ${termine ? 'text-encre-secondaire' : 'text-encre'}`}>
            {/* Bloc en cascade sur téléphone : pas d'emoji, place au titre */}
            {bloc.emoji && (
              <span className={`mr-1 ${chevauche ? 'hidden md:inline' : ''}`} aria-hidden="true">{bloc.emoji}</span>
            )}
            {bloc.titre}
            {/* Bloc court : l'heure de début sur la même ligne (PC) */}
            {!avecHoraire && (
              <span className="hidden md:inline font-normal tabular-nums text-encre-secondaire" aria-hidden="true">
                {' · '}{h(debut)}
              </span>
            )}
          </span>
          {avecAvancement && (termine ? (
            <span className="grid place-items-center w-3.5 h-3.5 mt-px rounded-full shrink-0" style={{ background: couleur }} aria-hidden="true">
              <Check size={9} strokeWidth={3.5} className="text-velin-clair" />
            </span>
          ) : (
            <span className="shrink-0 text-[10px] md:text-[11px] leading-tight tabular-nums text-encre-secondaire" aria-hidden="true">
              {faits}/{nbItems}
            </span>
          ))}
        </span>
        {avecHoraire && (
          <span className="block w-full truncate text-[10px] md:text-[11px] leading-tight tabular-nums text-encre-secondaire mt-px" aria-hidden="true">
            {horaire}
          </span>
        )}
        {avecNote && (
          <span className="block w-full mt-1 text-[10px] md:text-[11px] leading-snug text-encre-secondaire line-clamp-2" aria-hidden="true">
            {bloc.note}
          </span>
        )}
      </button>
    </li>
  )
}
