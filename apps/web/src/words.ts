import type { CauseId } from 'engine'

// The same wording as the paper version in cases/, so the role-play compares the search and not the words.
export const CHECKS: Record<CauseId, { name: string; how: string }> = {
  ear: { name: 'Ears', how: 'Look at and gently touch each ear.' },
  teeth: { name: 'Teeth and mouth', how: 'Look inside with a light. Is anything stuck or sore?' },
  constipation: { name: 'Tummy and constipation', how: 'When was the last poop? Feel the tummy. Try the toilet.' },
  reflux: { name: 'Food or acid coming back up', how: 'Sit them upright. Has anything come up?' },
  injury: { name: 'Hurt somewhere', how: 'Look all over, from head to toe, with shoes and socks off.' },
  fever: { name: 'Fever or feeling ill', how: 'Take their temperature. Do they seem ill?' },
  urinary: { name: 'Pain when peeing', how: 'Does peeing seem to hurt?' },
  hunger: { name: 'Hungry or thirsty', how: 'Offer food and a drink.' },
  toilet: { name: 'Needs the toilet, or is wet', how: 'Offer the toilet. Check for wet clothes.' },
  tired: { name: 'Tired', how: 'Offer a quiet place to rest.' },
  wants: { name: 'Wants something', how: 'Show pictures or things.' },
  temperature: { name: 'Too hot, too cold, or clothing', how: 'Feel their skin. Check layers, tags and seams.' },
  noise: { name: 'Too loud or too bright', how: 'Move somewhere quiet and dim.' },
}

export const SIGNS_SOURCE = 'https://medlineplus.gov/ency/patientinstructions/000594.htm'

export interface Sign {
  /** Saved in the shared record, so never change one. */
  id: string
  /** 'call' = call 911 now. 'go' = go to the emergency room, or call 911. */
  action: 'call' | 'go'
  text: string
}

/** Every emergency sign on the MedlinePlus page above, in our own words. That page is about children only. */
export const SIGNS: Sign[] = [
  { id: 'choking', action: 'call', text: 'Choking' },
  { id: 'notBreathing', action: 'call', text: 'Not breathing, or turning blue' },
  { id: 'poison', action: 'call', text: 'May have swallowed or touched poison' },
  { id: 'headInjury', action: 'call', text: 'Hit their head, then blacked out, threw up or is acting oddly' },
  { id: 'neckOrBack', action: 'call', text: 'Hurt neck or back' },
  { id: 'severeBurn', action: 'call', text: 'Very bad burn' },
  { id: 'seizure', action: 'call', text: 'Seizure lasting 3 minutes or more' },
  { id: 'bleedingWontStop', action: 'call', text: 'Bleeding you can’t stop' },
  { id: 'hardToBreathe', action: 'go', text: 'Hard to breathe' },
  { id: 'fainted', action: 'go', text: 'Fainted or blacked out' },
  { id: 'allergic', action: 'go', text: 'Bad allergic reaction: hives, swelling or trouble breathing' },
  { id: 'feverStiffNeck', action: 'go', text: 'High fever with a stiff neck and headache' },
  { id: 'feverWontDrop', action: 'go', text: 'High fever that medicine hasn’t brought down' },
  { id: 'hardToWake', action: 'go', text: 'Suddenly confused, very sleepy or hard to wake' },
  { id: 'suddenlyCant', action: 'go', text: 'Suddenly can’t see, walk, move, or make their usual sounds or signs' },
  { id: 'heavyBleeding', action: 'go', text: 'Heavy bleeding' },
  { id: 'deepCut', action: 'go', text: 'Deep cut' },
  { id: 'seriousBurn', action: 'go', text: 'Serious burn' },
  { id: 'blood', action: 'go', text: 'Blood in vomit or when coughing' },
  { id: 'brokenBone', action: 'go', text: 'Maybe a broken bone: can’t move it, or bone is showing' },
  { id: 'nearBone', action: 'go', text: 'Near a hurt bone: skin is cold, pale, numb, tingling or weak' },
  { id: 'headacheOrChest', action: 'go', text: 'Chest pain, or a very bad or unusual headache' },
  { id: 'heartRacing', action: 'go', text: 'Racing heart that won’t slow down' },
  { id: 'vomitingWontStop', action: 'go', text: 'Vomiting or diarrhea that won’t stop' },
  {
    id: 'dryingOut', action: 'go',
    text: 'Drying out: dry mouth, no tears, no pee in 18 hours, or a sunken soft spot on a baby’s head',
  },
]
