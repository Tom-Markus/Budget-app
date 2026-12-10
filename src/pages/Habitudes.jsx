/**
 * src/pages/Habitudes.jsx — Routine > Habitudes
 * Page d'attente : la fonctionnalité viendra plus tard.
 */
import { Repeat } from 'lucide-react'
import PageBientot from '../components/PageBientot'

export default function Habitudes() {
  return (
    <PageBientot
      categorie="Routine"
      titre="Habitudes"
      description="Ici, tu suivras tes habitudes au quotidien et tes séries."
      icon={Repeat}
    />
  )
}
