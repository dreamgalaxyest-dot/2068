export type AwardKey =
  | 'world_championship_cup'
  | 'world_championship_ring'
  | 'world_championship_mvp'
  | 'rookie_of_the_year'
  | 'silver_nova_plaque'
  | 'supernova_gold_plaque'

export type AwardSection = 'championship' | 'milestone'

export type AwardDef = {
  key: AwardKey
  section: AwardSection
  name: string
  blurb: string
  criteria: string
  /** Verified wins that unlock the award automatically. Awards without it are granted by staff. */
  autoWins?: number
  /** Text engraved on plaques, with the winner's gamertag filled in. */
  engraving?: (gamertag: string) => string
}

export const AWARDS: readonly AwardDef[] = [
  {
    key: 'world_championship_cup',
    section: 'championship',
    name: 'World Championship Cup',
    blurb: 'The Dream Galaxy World Championship cup in brushed silver and cosmic gold, with a galaxy core in the bowl.',
    criteria: 'Win the Dream Galaxy World Championship.',
  },
  {
    key: 'world_championship_ring',
    section: 'championship',
    name: 'Dream Galaxy World Championship Ring',
    blurb: 'Diamond-encrusted cosmic gold and purple ring with the circular DG galaxy emblem.',
    criteria: 'Win the Dream Galaxy World Championship final.',
  },
  {
    key: 'world_championship_mvp',
    section: 'championship',
    name: 'World Championship MVP Trophy',
    blurb: 'Futuristic 24k gold and obsidian sculpture awarded to the Finals MVP.',
    criteria: 'Be named Finals MVP at the World Championship.',
  },
  {
    key: 'rookie_of_the_year',
    section: 'championship',
    name: 'Rookie of the Year Trophy',
    blurb: 'Crystal and brushed-silver cosmic star for the season\u2019s breakout competitor.',
    criteria: 'Be voted the season\u2019s top first-year competitor.',
  },
  {
    key: 'silver_nova_plaque',
    section: 'milestone',
    name: 'Silver Nova Plaque',
    blurb: 'Tier 1 milestone. Mirror-polished silver badge with an embossed BR crest and DG galaxy seal. Physical plaque mailed to the winner.',
    criteria: 'Earn 300 verified match wins.',
    autoWins: 300,
    engraving: (tag) => `Presented to ${tag} \u2022 Silver Nova Award \u2022 Dream Galaxy EST`,
  },
  {
    key: 'supernova_gold_plaque',
    section: 'milestone',
    name: 'Supernova Gold Plaque',
    blurb: 'Tier 2 elite milestone. Mirror-polished 24k gold badge with an embossed BR crest and DG galaxy seal. Physical plaque mailed to the winner.',
    criteria: 'Earn 500 verified match wins.',
    autoWins: 500,
    engraving: (tag) => `Presented to ${tag} \u2022 Supernova Gold Award \u2022 Dream Galaxy EST`,
  },
]

export const AWARD_BY_KEY = Object.fromEntries(AWARDS.map((a) => [a.key, a])) as Record<AwardKey, AwardDef>

export type EarnedAward = { key: AwardKey; awardedAt: string }
