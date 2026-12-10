/**
 * src/pages/ProgrammeDuJour.jsx — Routine > Programme du jour
 * Page d'attente : la fonctionnalité viendra plus tard.
 */
import { CalendarClock } from 'lucide-react'
import PageBientot from '../components/PageBientot'

export default function ProgrammeDuJour() {
  return (
    <PageBientot
      categorie="Routine"
      titre="Programme du jour"
      description="Ici, tu retrouveras le plan de ta journée, heure par heure."
      icon={CalendarClock}
    />
  )
}
