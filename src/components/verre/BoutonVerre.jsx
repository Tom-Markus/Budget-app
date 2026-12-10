/**
 * src/components/verre/BoutonVerre.jsx
 * ----------------------------------------------------------------------------
 * Bouton secondaire en verre liquide : une capsule .verre-liquide cliquable,
 * pour les actions posées sur le fond doré (Importer, Copier, Modifier,
 * Actualiser…). L'action PRINCIPALE d'un écran reste un bouton plein
 * (bordeaux) : le verre est fait pour s'effacer derrière elle.
 *
 *   <BoutonVerre onClick={ouvrir} aria-label="Importer un programme">
 *     <ClipboardPaste size={15} aria-hidden="true" />
 *     Importer
 *   </BoutonVerre>
 *
 * 44 px de haut, focus visible dessiné à l'intérieur, léger enfoncement au
 * toucher (coupé si « réduire les animations »). Toutes les props sont
 * transmises au <button> ; className complète les classes de base
 * (marges, padding propre…). Règles anti-bug : docs/verre-liquide.md.
 * ----------------------------------------------------------------------------
 */
export default function BoutonVerre({ className = '', children, type = 'button', ...props }) {
  return (
    <button
      type={type}
      {...props}
      className={`
        verre-liquide verre-bouton
        inline-flex items-center justify-center gap-1.5 whitespace-nowrap
        min-h-[44px] px-4 rounded-full text-sm font-medium
        text-encre-secondaire hover:text-encre
        transition-[color,transform] duration-300 ease-noble
        focus-visible:outline-offset-[-2px]
        disabled:opacity-50 disabled:cursor-not-allowed
        ${className}
      `}
    >
      {children}
    </button>
  )
}
