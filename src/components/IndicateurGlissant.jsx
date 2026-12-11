/**
 * src/components/IndicateurGlissant.jsx
 * ----------------------------------------------------------------------------
 * Indicateur qui glisse vers l'élément actif d'une barre : pastille de verre
 * (PastilleVerre), trait doré des barres de navigation (Navbar)…
 *
 * À rendre DANS la barre (son parent direct, en position relative). Il
 * cherche dans la barre l'élément actif (sélecteur `cible`), le mesure PAR
 * RAPPORT À LA BARRE (offsetLeft / offsetTop : la barre doit être l'ancêtre
 * positionné le plus proche de cet élément) et anime x, y, largeur, hauteur.
 * `placer(boite, cible)` permet d'en tirer une autre forme (un trait fin sous
 * le texte, par exemple).
 *
 * Pourquoi pas un layoutId Framer Motion : il mesure les positions sur la
 * PAGE. Barre collée en haut ou fixe + retour en haut de page au changement
 * d'onglet = l'indicateur « venait du bas » (bug réel). Ici, il ne connaît
 * que sa barre. Voir docs/verre-liquide.md, règle 5.
 *
 * Il glisse quand `actif` change ; à la première apparition il se place
 * directement. Si la barre change de taille (rotation, polices chargées,
 * barre de défilement), il se replace en gardant le mode en cours.
 * « Réduire les animations » : jamais de glissement.
 * ----------------------------------------------------------------------------
 */
import { useLayoutEffect, useRef, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'

const TRANSITION_PAR_DEFAUT = { type: 'spring', bounce: 0.22, duration: 0.5 }
const SANS_ANIMATION = { duration: 0 }

const placerTel = (boite) => boite

const memeBoite = (a, b) =>
  !!a && !!b && a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height

export default function IndicateurGlissant({
  actif,
  className = '',
  cible = ':scope > [data-pastille="actif"]',
  placer = placerTel,
  transition = TRANSITION_PAR_DEFAUT,
}) {
  const ref = useRef(null)
  const actifPrecedent = useRef(actif)
  // { x, y, width, height, glisser } ; null tant que rien n'est mesuré
  const [boite, setBoite] = useState(null)
  const reduit = useReducedMotion()

  useLayoutEffect(() => {
    // La barre = le parent direct. Notre propre ref est déjà posée ici
    // (celle du parent ne l'est pas encore au premier rendu).
    const barre = ref.current?.parentElement
    if (!barre) return undefined

    // glisser : true = l'actif vient de changer, false = simple remesure
    // (taille de la barre). Une remesure garde le mode en cours : si la
    // barre se décale pendant un glissement (barre de défilement qui
    // apparaît au changement de page sur PC), il continue vers la bonne
    // place au lieu de sauter.
    const mesurer = (glisser) => {
      const element = barre.querySelector(cible)
      if (!element) { setBoite(null); return }
      const nouvelle = placer({
        x: element.offsetLeft, y: element.offsetTop,
        width: element.offsetWidth, height: element.offsetHeight,
      }, element)
      setBoite((ancienne) => (memeBoite(ancienne, nouvelle)
        ? ancienne
        : { ...nouvelle, glisser: glisser ?? ancienne?.glisser ?? false }))
    }

    const aChange = actifPrecedent.current !== actif
    actifPrecedent.current = actif
    mesurer(aChange)

    if (typeof ResizeObserver === 'undefined') return undefined
    const observateur = new ResizeObserver(() => mesurer(null))
    observateur.observe(barre)
    const element = barre.querySelector(cible)
    if (element) observateur.observe(element)
    return () => observateur.disconnect()
    // placer et cible sont des constantes chez les appelants
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [actif])

  const { glisser = false, ...position } = boite ?? {}
  return (
    <motion.span
      ref={ref}
      aria-hidden="true"
      className={`absolute left-0 top-0 pointer-events-none ${className}`}
      style={{ visibility: boite ? 'visible' : 'hidden' }}
      initial={false}
      animate={position}
      transition={glisser && !reduit ? transition : SANS_ANIMATION}
    />
  )
}
