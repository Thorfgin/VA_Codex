export type AbilityKind = 'spells' | 'techniques';
export type AbilityTier = 'basic' | 'extra';
export type AbilityLevel = 1 | 2 | 3 | 4;

export interface SpellTechniqueEntry {
  id: string;
  code?: string;
  kind: AbilityKind;
  tier: AbilityTier;
  skillId: string;
  nameNl: string;
  nameEn: string;
  level: AbilityLevel;
  manaCost: number;
  incantationPart1: string;
  incantationPart2: string;
  descriptionNl: string;
  descriptionEn: string;
  spellTypes: string[];
  rangeDefId?: string;
  rangeNl: string;
  rangeEn: string;
  durationDefId?: string;
  durationNl: string;
  durationEn: string;
}

export const SPELL_TECHNIQUES_VERSION = 'V06';
export const SPELL_TECHNIQUES_SECTION_REF = 'Spreuken & Technieken Referentie V06';
export const SPELL_TECHNIQUES_CATEGORY_SLUG = 'Spreuken & Technieken';

export interface StandaloneSpellTechniqueSeed {
  id: string;
  code: string;
  kind: AbilityKind;
  tier: AbilityTier;
  skillId: string | null;
  nameNl: string;
  nameEn: string;
  level: AbilityLevel;
  manaCost: number;
  incantationPart1: string;
  incantationPart2: string;
  descriptionNl: string;
  descriptionEn: string;
  spellTypes: string[];
  rangeDefId: string | null;
  rangeNl: string;
  rangeEn: string;
  durationDefId: string | null;
  durationNl: string;
  durationEn: string;
  categorySlug: string;
  version: string;
  sectionRef: string;
  status: 'Published';
  sortOrder: number;
  tags: string[];
}

export function buildSpellTechniqueCode(
  name: string,
  kind: AbilityKind,
  isDeletion = false
): string {
  const prefix = kind === 'spells' ? 'VA-SPL' : 'VA-TEC';
  const slug = name.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 16);
  return `${prefix}-${slug}${isDeletion ? '-DEL' : ''}`;
}

export function buildSpellTechniqueItemId(
  idOrName: string,
  kind: AbilityKind,
  tier: AbilityTier
): string {
  const clean = idOrName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  if (clean.startsWith('mock-spell-') || clean.startsWith('mock-tech-') || clean.startsWith('st-')) {
    return clean;
  }
  const prefix = kind === 'spells' ? 'spell' : 'tech';
  return `st-${prefix}-${tier}-${clean || 'item'}`;
}

export function inferSpellTechniqueKind(code?: string, sourceBook?: string): AbilityKind {
  const upper = (code ?? '').trim().toUpperCase();
  if (upper.startsWith('VA-TEC-')) return 'techniques';
  if (upper.startsWith('VA-SPL-')) return 'spells';
  const book = (sourceBook ?? '').toLowerCase();
  if (book.includes('technique') || book.includes('techniek')) return 'techniques';
  return 'spells';
}

export function inferSpellTechniqueTier(
  sourceBook?: string,
  tags?: string[],
  level?: number
): AbilityTier {
  const book = (sourceBook ?? '').toLowerCase();
  if (book.includes('extra')) return 'extra';
  if (book.includes('basic') || book.includes('basis')) return 'basic';
  const loweredTags = (tags ?? []).map((t) => t.toLowerCase());
  if (loweredTags.some((t) => t.includes('extra'))) return 'extra';
  if (loweredTags.some((t) => t.includes('basic') || t.includes('basis'))) return 'basic';
  if (typeof level === 'number' && level >= 3) return 'extra';
  return 'basic';
}

export const INITIAL_SPELL_TECHNIQUES: SpellTechniqueEntry[] = [
  {
    id: 'mock-spell-basic-1',
    kind: 'spells',
    tier: 'basic',
    skillId: 'mock-basic-1',
    nameNl: 'Lichtflits',
    nameEn: 'LIGHT FLASH',
    level: 1,
    manaCost: 1,
    incantationPart1: 'Bij de eerste straal van het ochtendlicht',
    incantationPart2: 'verblind en verdrijf de duisternis',
    descriptionNl:
      'Voorbeeld van een niveau 1 basisspreuk gekoppeld aan Magiërsspreuken A - Wit. Spreuken van niveau 1 kosten altijd 1 mana.',
    descriptionEn:
      'Sample Level 1 basic spell linked to Mage Spells A - White. Level 1 spells always cost 1 mana.',
    spellTypes: ['Direct'],
    rangeDefId: 'def-spell-range-5-meter',
    rangeNl: '5 meter',
    rangeEn: '5 meters',
    durationDefId: 'def-spell-duration-direct',
    durationNl: 'Direct',
    durationEn: 'Instant',
  },
  {
    id: 'mock-spell-basic-2',
    kind: 'spells',
    tier: 'basic',
    skillId: 'mock-basic-4',
    nameNl: 'Zonneschild',
    nameEn: 'SUN SHIELD',
    level: 2,
    manaCost: 2,
    incantationPart1: 'Omring mij met zuivere stralen',
    incantationPart2: 'weersta de slagen van het kwaad',
    descriptionNl:
      'Voorbeeld van een niveau 2 basisspreuk gekoppeld aan Magiërsspreuken B - Wit. Spreuken van niveau 2 kosten altijd 2 mana.',
    descriptionEn:
      'Sample Level 2 basic spell linked to Mage Spells B - White. Level 2 spells always cost 2 mana.',
    spellTypes: ['Enchantment'],
    rangeDefId: 'def-spell-range-aanraking',
    rangeNl: 'Aanraking',
    rangeEn: 'Touch',
    durationDefId: 'def-spell-duration-fixed-or-use',
    durationNl: '5 minuten',
    durationEn: '5 minutes',
  },
  {
    id: 'mock-spell-extra-1',
    kind: 'spells',
    tier: 'extra',
    skillId: 'mock-extra-1',
    nameNl: 'Zuiverend Licht',
    nameEn: 'PURIFYING LIGHT',
    level: 3,
    manaCost: 3,
    incantationPart1: 'Bij de kracht van de hoogste vlam',
    incantationPart2: 'breek iedere vloek en smet',
    descriptionNl:
      'Voorbeeld van een niveau 3 extra spreuk gekoppeld aan Magiërsspreuken C - Wit. Spreuken van niveau 3 kosten altijd 3 mana.',
    descriptionEn:
      'Sample Level 3 extra spell linked to Mage Spells C - White. Level 3 spells always cost 3 mana.',
    spellTypes: ['Direct'],
    rangeDefId: 'def-spell-range-5-meter',
    rangeNl: '5 meter',
    rangeEn: '5 metres',
    durationDefId: 'def-spell-duration-direct',
    durationNl: 'Direct',
    durationEn: 'Instant',
  },
  {
    id: 'mock-spell-extra-2',
    kind: 'spells',
    tier: 'extra',
    skillId: 'mock-extra-2',
    nameNl: 'Hemels Oordeel',
    nameEn: 'HEAVENLY JUDGMENT',
    level: 4,
    manaCost: 5,
    incantationPart1: 'Hoor mijn wil in het zuivere licht',
    incantationPart2: 'onderga het oordeel zonder verzet',
    descriptionNl:
      'Voorbeeld van een niveau 4 extra spreuk uit een D-vaardigheid. Niveau 4 spreuken hebben een variabele manakost (zoals 3, 5 of 10 mana) zoals door de commissie gebalanceerd.',
    descriptionEn:
      'Sample Level 4 extra spell from a Level D skill. Level 4 spells have variable mana costs (such as 3, 5, or 10 mana) balanced by the committee.',
    spellTypes: ['Enchantment', 'Geestbeïnvloedend'],
    rangeDefId: 'def-spell-range-5-meter',
    rangeNl: '5 meter',
    rangeEn: '5 metres',
    durationDefId: 'def-spell-duration-fixed-or-use',
    durationNl: '10 minuten',
    durationEn: '10 minutes',
  },
  {
    id: 'mock-spell-extra-3',
    kind: 'spells',
    tier: 'extra',
    skillId: 'mock-extra-2',
    nameNl: 'Herrijzenis',
    nameEn: 'RESURRECTION',
    level: 4,
    manaCost: 10,
    incantationPart1: 'Keer terug uit de schaduw der doden',
    incantationPart2: 'adem opnieuw door dit witte licht',
    descriptionNl:
      'Voorbeeld van een zware niveau 4 spreuk (10 mana) uit een D-vaardigheid. De commissie bepaalt per niveau 4 spreuk de passende manakost.',
    descriptionEn:
      'Sample high-cost Level 4 spell (10 mana) from a Level D skill. The committee sets the balanced mana cost for each Level 4 spell.',
    spellTypes: ['Direct'],
    rangeDefId: 'def-spell-range-aanraking',
    rangeNl: 'Aanraking',
    rangeEn: 'Touch',
    durationDefId: 'def-spell-duration-direct',
    durationNl: 'Direct',
    durationEn: 'Instant',
  },
  {
    id: 'mock-tech-basic-1',
    kind: 'techniques',
    tier: 'basic',
    skillId: 'mock-basic-2',
    nameNl: 'Ontwapenende Slag',
    nameEn: 'DISARMING STRIKE',
    level: 1,
    manaCost: 1,
    incantationPart1: 'Met vaste greep',
    incantationPart2: 'breek ik uw verweer',
    descriptionNl:
      'Voorbeeld van een niveau 1 basistechniek gekoppeld aan Berserker A. Technieken van niveau 1 kosten 1 mana.',
    descriptionEn:
      'Sample Level 1 basic technique linked to Berserker A. Level 1 techniques cost 1 mana.',
    spellTypes: ['Direct'],
    rangeDefId: 'def-spell-range-aanraking',
    rangeNl: 'Aanraking / wapen',
    rangeEn: 'Touch / weapon',
    durationDefId: 'def-spell-duration-direct',
    durationNl: 'Direct',
    durationEn: 'Instant',
  },
  {
    id: 'mock-tech-extra-1',
    kind: 'techniques',
    tier: 'extra',
    skillId: 'mock-extra-3',
    nameNl: 'Dreigende Aanwezigheid',
    nameEn: 'MENACING PRESENCE',
    level: 3,
    manaCost: 3,
    incantationPart1: 'Vrees de schaduw van mijn staal',
    incantationPart2: 'wijk terug voor mijn blik',
    descriptionNl:
      'Voorbeeld van een niveau 3 extra techniek gekoppeld aan Berserker C. Technieken van niveau 3 kosten 3 mana.',
    descriptionEn:
      'Sample Level 3 extra technique linked to Berserker C. Level 3 techniques cost 3 mana.',
    spellTypes: ['Concentratie', 'Geestbeïnvloedend'],
    rangeDefId: 'def-spell-range-5-meter',
    rangeNl: '5 meter',
    rangeEn: '5 metres',
    durationDefId: 'def-spell-duration-fixed-or-use',
    durationNl: '5 minuten',
    durationEn: '5 minutes',
  },
];

export function buildSpellTechniqueSeeds(): StandaloneSpellTechniqueSeed[] {
  return INITIAL_SPELL_TECHNIQUES.map((entry, idx) => {
    const labelGroup =
      entry.kind === 'spells'
        ? entry.tier === 'basic'
          ? 'Basic Spells'
          : 'Extra Spells'
        : entry.tier === 'basic'
        ? 'Basic Techniques'
        : 'Extra Techniques';

    return {
      id: entry.id,
      code: entry.code || buildSpellTechniqueCode(entry.nameNl, entry.kind, false),
      kind: entry.kind,
      tier: entry.tier,
      skillId: entry.skillId || null,
      nameNl: entry.nameNl,
      nameEn: entry.nameEn,
      level: entry.level,
      manaCost: entry.manaCost,
      incantationPart1: entry.incantationPart1,
      incantationPart2: entry.incantationPart2,
      descriptionNl: entry.descriptionNl,
      descriptionEn: entry.descriptionEn,
      spellTypes: [...entry.spellTypes],
      rangeDefId: entry.rangeDefId || null,
      rangeNl: entry.rangeNl,
      rangeEn: entry.rangeEn,
      durationDefId: entry.durationDefId || null,
      durationNl: entry.durationNl,
      durationEn: entry.durationEn,
      categorySlug: SPELL_TECHNIQUES_CATEGORY_SLUG,
      version: SPELL_TECHNIQUES_VERSION,
      sectionRef: `${labelGroup} Referentie ${SPELL_TECHNIQUES_VERSION}`,
      status: 'Published',
      sortOrder: idx + 1,
      tags: Array.from(
        new Set([
          entry.nameNl,
          entry.nameEn,
          labelGroup,
          entry.kind === 'spells' ? 'Spell' : 'Technique',
          entry.tier === 'basic' ? 'Basic' : 'Extra',
          `Lvl ${entry.level}`,
          ...entry.spellTypes,
          SPELL_TECHNIQUES_CATEGORY_SLUG,
        ])
      ),
    };
  });
}
