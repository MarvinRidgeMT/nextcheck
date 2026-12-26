import type { CauseId } from 'engine'
import {
  ArrowUpFromLine, Bandage, BedSingle, Droplet, Ear, Flashlight, Hand, Images, Shirt, Thermometer, Toilet, Utensils,
  VolumeX, type LucideIcon,
} from 'lucide-react'

/** Shows what to do or use, always beside the words. */
export const CHECK_ICONS: Record<CauseId, LucideIcon> = {
  ear: Ear, teeth: Flashlight, constipation: Hand, reflux: ArrowUpFromLine, injury: Bandage, fever: Thermometer,
  urinary: Droplet, hunger: Utensils, toilet: Toilet, tired: BedSingle, wants: Images, temperature: Shirt, noise: VolumeX,
}
