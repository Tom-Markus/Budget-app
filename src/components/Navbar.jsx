/**
 * Navbar.jsx
 * ----------------------------------------------------------------------------
 * Navigation principale de l'app, générée depuis src/lib/navigation.js.
 *
 *   PC (md+)    : barre du haut bleu nuit + liseré signature :
 *                 logo · Accueil / Money / Routine / Health / News and markets ·
 *                 date · indicateur de connexion · engrenage (Réglages).
 *                 Le wordmark apparaît à partir de lg, la date courte à partir
 *                 de lg et la date longue à partir de xl : la barre ne déborde
 *                 jamais, même à 768 px.
 *   Mobile (<md): barre du haut minimaliste (monomark + nom de la catégorie,
 *                 date, connexion, engrenage) + barre du bas fixe à 5 entrées.
 *
 * Un clic sur une catégorie ouvre son dernier sous-onglet consulté.
 * Les sous-onglets eux-mêmes sont rendus par SousOnglets.jsx (via Layout).
 *
 * Props :
 *   groupeActif — groupe de navigation.js correspondant à l'URL (ou null)
 *   pageActive  — page de ce groupe correspondant à l'URL (ou null)
 *   isOnline    — bool (défaut : true)
 *   currentDate — Date (défaut : maintenant)
 *
 * Stack : Tailwind + Framer Motion + Lucide
 * ----------------------------------------------------------------------------
 */
import { motion } from 'framer-motion';
import { Link } from 'react-router-dom';
import {
  GROUPES_PRINCIPAUX,
  GROUPE_REGLAGES,
  cheminDuGroupe,
} from '../lib/navigation';

const TRANSITION_INDICATEUR = { duration: 0.3, ease: [0.32, 0.72, 0, 1] };

function formatDateLongue(date) {
  return new Intl.DateTimeFormat('fr-BE', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
    .format(date)
    .replace(/^\w/, (c) => c.toUpperCase());
}

function formatDateCourte(date) {
  return new Intl.DateTimeFormat('fr-BE', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  })
    .format(date)
    .replace(/^\w/, (c) => c.toUpperCase());
}

function formatDateMobile(date) {
  return new Intl.DateTimeFormat('fr-BE', {
    day: '2-digit',
    month: '2-digit',
  }).format(date);
}

/** AAAA-MM-JJ en heure locale (attribut dateTime de <time>). */
function dateIso(date) {
  const p = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`;
}

/**
 * Monomark : T orné, version compacte du logo.
 * Style : ornement de page de garde de livre ancien — T capital serif avec
 * deux fioritures latérales fines en or.
 */
function Monomark({ size = 28, className = '' }) {
  return (
    <svg
      viewBox="0 0 100 100"
      width={size}
      height={size}
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Fioriture gauche */}
      <path
        d="M 12 50 Q 22 44, 28 50 Q 22 56, 12 50 Z"
        fill="currentColor"
        opacity="0.7"
      />
      {/* Fioriture droite */}
      <path
        d="M 88 50 Q 78 44, 72 50 Q 78 56, 88 50 Z"
        fill="currentColor"
        opacity="0.7"
      />
      {/* T capital serif */}
      <text
        x="50"
        y="74"
        textAnchor="middle"
        fontFamily="EB Garamond, Cormorant Garamond, Georgia, serif"
        fontStyle="italic"
        fontWeight="500"
        fontSize="68"
        fill="currentColor"
      >
        T
      </text>
    </svg>
  );
}

/**
 * Logo wordmark "Tom's Cabinet" — utilisé sur PC.
 */
function Wordmark({ className = '' }) {
  return (
    <span
      className={`font-serif italic text-[1.375rem] font-medium tracking-tight whitespace-nowrap ${className}`}
    >
      Tom&rsquo;s <span className="text-or">Cabinet</span>
    </span>
  );
}

/**
 * Indicateur connexion : point coloré discret (vert = en ligne).
 */
function ConnexionDot({ isOnline }) {
  const label = isOnline ? 'Connecté' : 'Hors ligne';
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className={`h-2 w-2 shrink-0 rounded-full ${isOnline ? 'bg-vert' : 'bg-encre-tertiaire'}`}
      style={{
        boxShadow: isOnline
          ? '0 0 8px color-mix(in srgb, var(--vert) 50%, transparent)'
          : 'none',
      }}
    />
  );
}

/**
 * Engrenage → Réglages (barre du haut, PC et mobile). Zone tactile 44 × 44.
 */
function BoutonReglages({ actif }) {
  const Icon = GROUPE_REGLAGES.icon;
  return (
    <Link
      to={GROUPE_REGLAGES.pages[0].path}
      aria-label={GROUPE_REGLAGES.label}
      aria-current={actif ? 'page' : undefined}
      title={GROUPE_REGLAGES.label}
      className={`
        group grid place-items-center w-11 h-11 shrink-0 rounded-full
        transition-colors duration-300 ease-noble focus-visible:rounded-full
        ${actif
          ? 'text-or bg-velin-clair/10'
          : 'text-velin-clair/75 hover:text-velin-clair hover:bg-velin-clair/10'}
      `}
    >
      <Icon
        size={20}
        strokeWidth={actif ? 2 : 1.5}
        aria-hidden="true"
        className="transition-transform duration-500 ease-noble group-hover:rotate-45"
      />
    </Link>
  );
}

/**
 * URL d'un groupe dans la navigation principale : la page en cours si on est
 * déjà dans ce groupe, sinon son dernier sous-onglet mémorisé.
 */
function lienDuGroupe(groupe, groupeActif, pageActive) {
  if (groupe.id === groupeActif?.id && pageActive) return pageActive.path;
  return cheminDuGroupe(groupe);
}

export default function Navbar({
  groupeActif = null,
  pageActive = null,
  isOnline = true,
  currentDate = new Date(),
}) {
  const reglagesActif = groupeActif?.id === GROUPE_REGLAGES.id;
  const titreMobile = groupeActif?.label ?? 'Tom’s Cabinet';

  return (
    <>
      {/* =========================== TOP NAV =========================== */}
      <header
        className="relative w-full bg-nuit text-velin-clair z-20 shadow-md"
        // iOS (PWA plein écran, barre d'état translucide) : la barre bleu nuit
        // passe sous l'heure et la batterie, le contenu reste en dessous.
        style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
      >
        {/* Dégradé signature : fin liseré sous la barre */}
        <span
          className="absolute bottom-0 left-0 right-0 h-px pointer-events-none"
          style={{ background: 'var(--gradient-signature)' }}
          aria-hidden="true"
        />

        {/* ========== Version desktop (md+) ========== */}
        <div className="hidden md:flex items-center gap-4 lg:gap-6 container-page h-16">
          <Link
            to="/"
            className="flex items-center gap-3 shrink-0 group"
            aria-label="Tom's Cabinet — accueil"
          >
            <Monomark size={28} className="text-or" />
            <Wordmark className="hidden lg:inline text-velin-clair group-hover:text-or transition-colors duration-300 ease-noble" />
          </Link>

          <nav
            className="flex-1 min-w-0 flex items-center justify-center gap-0.5 lg:gap-1"
            aria-label="Navigation principale"
          >
            {GROUPES_PRINCIPAUX.map((groupe) => {
              const actif = groupe.id === groupeActif?.id;
              return (
                <Link
                  key={groupe.id}
                  to={lienDuGroupe(groupe, groupeActif, pageActive)}
                  aria-current={actif ? 'page' : undefined}
                  className={`
                    relative inline-flex items-center min-h-[44px] px-3 lg:px-4
                    t-label-noble text-[1rem] whitespace-nowrap
                    transition-[color,opacity] duration-300 ease-noble
                    ${actif
                      ? 'text-or opacity-100'
                      : 'text-velin-clair opacity-75 hover:opacity-100'}
                  `}
                >
                  {groupe.label}
                  {actif && (
                    <motion.span
                      layoutId="nav-principale-trait"
                      className="absolute left-3 right-3 lg:left-4 lg:right-4 bottom-1.5 h-px bg-or"
                      transition={TRANSITION_INDICATEUR}
                      aria-hidden="true"
                    />
                  )}
                </Link>
              );
            })}
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <time
              dateTime={dateIso(currentDate)}
              className="hidden lg:inline t-label-noble text-velin-clair opacity-70 whitespace-nowrap"
            >
              <span className="xl:hidden">{formatDateCourte(currentDate)}</span>
              <span className="hidden xl:inline">{formatDateLongue(currentDate)}</span>
            </time>
            <ConnexionDot isOnline={isOnline} />
            <BoutonReglages actif={reglagesActif} />
          </div>
        </div>

        {/* ========== Version mobile (<md) ========== */}
        <div className="md:hidden flex items-center justify-between gap-3 h-14 pl-4 pr-1">
          <div className="flex items-center gap-2 min-w-0">
            <Monomark size={24} className="text-or shrink-0" />
            <span className="font-serif italic font-medium text-[1.0625rem] text-velin-clair truncate">
              {titreMobile}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <time
              dateTime={dateIso(currentDate)}
              className="t-meta text-velin-clair opacity-70 tabular-nums mr-1"
            >
              {formatDateMobile(currentDate)}
            </time>
            <ConnexionDot isOnline={isOnline} />
            <BoutonReglages actif={reglagesActif} />
          </div>
        </div>
      </header>

      {/* =========================== BOTTOM NAV (mobile only) =========================== */}
      <nav
        className="md:hidden fixed bottom-0 left-0 right-0 bg-nuit text-velin-clair z-20"
        style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
        aria-label="Navigation principale"
      >
        {/* Dégradé signature en haut de la bottom nav */}
        <span
          className="absolute top-0 left-0 right-0 h-px pointer-events-none"
          style={{ background: 'var(--gradient-signature)' }}
          aria-hidden="true"
        />

        <ul className="flex items-stretch">
          {GROUPES_PRINCIPAUX.map((groupe) => {
            const Icon = groupe.icon;
            const actif = groupe.id === groupeActif?.id;
            return (
              <li key={groupe.id} className="flex-1 min-w-0">
                <Link
                  to={lienDuGroupe(groupe, groupeActif, pageActive)}
                  aria-current={actif ? 'page' : undefined}
                  // Libellé court affiché (« News ») : le nom complet reste
                  // annoncé aux lecteurs d'écran.
                  aria-label={groupe.labelCourt ? groupe.label : undefined}
                  className={`
                    relative flex flex-col items-center justify-center gap-1
                    w-full min-h-[60px] py-2
                    transition-[color,opacity] duration-300 ease-noble
                    focus-visible:outline-offset-[-4px]
                    ${actif ? 'text-or opacity-100' : 'text-velin-clair opacity-70 hover:opacity-100'}
                  `}
                >
                  <Icon size={22} strokeWidth={actif ? 2 : 1.5} aria-hidden="true" />
                  <span className="text-[11px] leading-none uppercase tracking-wider font-medium">
                    {groupe.labelCourt ?? groupe.label}
                  </span>
                  {actif && (
                    <motion.span
                      layoutId="nav-bas-trait"
                      className="absolute top-0 left-4 right-4 h-0.5 rounded-b-full bg-or"
                      transition={TRANSITION_INDICATEUR}
                      aria-hidden="true"
                    />
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </>
  );
}
