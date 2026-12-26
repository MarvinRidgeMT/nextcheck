import type { CauseId } from 'engine'

interface Check {
  /** What to do, for the screen that asks for it. */
  title: string
  /** Short, for lists: what has been tried, the page for the doctor and the family's answers. */
  name: string
  how: string
}

// The same titles and instructions as the paper version in cases/, so the role-play compares the search and not the words.
export const CHECKS: Record<CauseId, Check> = {
  ear: { title: 'Check their ears', name: 'Ears', how: 'Look at and gently touch each ear.' },
  teeth: { title: 'Check their mouth and teeth', name: 'Teeth and mouth', how: 'Look inside with a light. Is anything stuck or sore?' },
  constipation: { title: 'Check their tummy', name: 'Tummy and constipation', how: 'Feel the tummy. When was the last poop? Try the toilet.' },
  reflux: { title: 'Check for food or acid coming up', name: 'Food or acid coming back up', how: 'Sit them upright. Has anything come up?' },
  injury: { title: 'Look for an injury', name: 'Hurt somewhere', how: 'Look all over, from head to toe, with shoes and socks off.' },
  fever: { title: 'Take their temperature', name: 'Fever or feeling ill', how: 'Do they feel hot, or seem ill?' },
  urinary: { title: 'Check if peeing hurts', name: 'Pain when peeing', how: 'Do they seem upset when they pee?' },
  hunger: { title: 'Offer food and a drink', name: 'Hungry or thirsty', how: 'They may be hungry or thirsty.' },
  toilet: { title: 'Try the toilet, or a change', name: 'Needs the toilet, or is wet', how: 'Offer the toilet. Check for wet clothes.' },
  tired: { title: 'Offer a rest', name: 'Tired', how: 'Find a quiet place to lie down.' },
  wants: { title: 'Find out what they want', name: 'Wants something', how: 'Show pictures or things.' },
  temperature: { title: 'Check heat, cold and clothes', name: 'Too hot, too cold, or clothing', how: 'Feel their skin. Check layers, tags and seams.' },
  noise: { title: 'Move somewhere quiet and dim', name: 'Too loud or too bright', how: 'It may be too loud or too bright here.' },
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
