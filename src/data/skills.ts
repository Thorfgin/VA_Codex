import type { SpellTypeEntry } from './spellTypes.js';

export type SkillCategoryType = 'basic' | 'extra';
export type SkillLevel = 'A' | 'B' | 'C' | 'D';

export const SKILL_LEVELS: SkillLevel[] = ['A', 'B', 'C', 'D'];
export const BASIC_SKILL_LEVELS: SkillLevel[] = ['A', 'B'];
export const EXTRA_SKILL_LEVELS: SkillLevel[] = ['A', 'B', 'C', 'D'];

export function getAllowedSkillLevels(category: SkillCategoryType): SkillLevel[] {
  return category === 'basic' ? BASIC_SKILL_LEVELS : EXTRA_SKILL_LEVELS;
}

export function composeSkillName(
  baseName: string,
  skillLevel?: SkillLevel | '',
  suffix?: string
): string {
  const cleanBase = baseName.trim();
  const cleanLevel = skillLevel ? skillLevel.trim() : '';
  const cleanSuffix = suffix ? suffix.trim().replace(/^-\s*/, '') : '';
  const main = cleanLevel ? `${cleanBase} ${cleanLevel}` : cleanBase;
  return cleanSuffix ? `${main} - ${cleanSuffix}` : main;
}

export function splitSkillName(name: string): {
  baseName: string;
  skillLevel?: SkillLevel;
  suffix: string;
} {
  const trimmed = name.trim();
  if (!trimmed) {
    return { baseName: '', suffix: '' };
  }
  const dashIdx = trimmed.indexOf(' - ');
  const mainPart = dashIdx >= 0 ? trimmed.slice(0, dashIdx).trim() : trimmed;
  const suffix = dashIdx >= 0 ? trimmed.slice(dashIdx + 3).trim() : '';

  const levelMatch = mainPart.match(/^(.*?)\s+([ABCD])$/i);
  if (levelMatch && levelMatch[1].trim()) {
    return {
      baseName: levelMatch[1].trim(),
      skillLevel: levelMatch[2].toUpperCase() as SkillLevel,
      suffix,
    };
  }

  return {
    baseName: mainPart,
    suffix,
  };
}

export interface SkillDomainCategory {
  id: string;
  nl: string;
  en: string;
}

export const SKILL_DOMAIN_CATEGORIES: SkillDomainCategory[] = [
  { id: 'combat', nl: 'Gevechtsvaardigheden', en: 'Combat' },
  { id: 'tactics', nl: 'Tactiek & Leiderschap', en: 'Tactics & Leadership' },
  { id: 'magic', nl: 'Magische Vaardigheden', en: 'Magic' },
  { id: 'healing', nl: 'Heelkunde', en: 'Healing' },
  { id: 'crafting', nl: 'Ambacht & Alchemie', en: 'Crafting & Alchemy' },
  { id: 'stealth', nl: 'Schaduw & Steelsheid', en: 'Stealth & Subterfuge' },
  { id: 'general', nl: 'Kennis & Algemeen', en: 'Knowledge & General' },
];

export interface SkillEntry {
  itemId?: string;
  code?: string;
  status?: 'Draft' | 'Under Review' | 'Approved' | 'Published' | 'Archived';
  id: string;
  category: SkillCategoryType;
  skillCategoryNl: string;
  skillCategoryEn: string;
  baseNameNl?: string;
  baseNameEn?: string;
  skillLevel?: SkillLevel;
  nameSuffixNl?: string;
  nameSuffixEn?: string;
  nameNl: string;
  nameEn: string;
  costPoints: number;
  prerequisiteSkillIds?: string[];
  requirementsNl: string;
  requirementsEn: string;
  descriptionNl: string;
  descriptionEn: string;
}

export const MOCK_SKILLS: SkillEntry[] = [
  {
    id: 'mock-basic-1',
    category: 'basic',
    skillCategoryNl: 'Magische Vaardigheden',
    skillCategoryEn: 'Magic',
    baseNameNl: 'Magiërsspreuken',
    baseNameEn: 'MAGE SPELLS',
    skillLevel: 'A',
    nameSuffixNl: 'Wit',
    nameSuffixEn: 'WHITE',
    nameNl: 'Magiërsspreuken A - Wit',
    nameEn: 'MAGE SPELLS A - WHITE',
    costPoints: 4,
    requirementsNl: 'Geen vereisten',
    requirementsEn: 'No requirements',
    descriptionNl:
      'Geeft toegang tot Witte Magiërsspreuken van niveau 1 (1 mana). Basisvaardigheden kunnen maximaal niveau B bereiken; niveau C en D vallen altijd onder Extra Vaardigheden.',
    descriptionEn:
      'Grants access to Level 1 White Mage Spells (1 mana). Basic skills can reach up to Level B; Levels C and D are always Extra Skills.',
  },
  {
    id: 'mock-basic-4',
    category: 'basic',
    skillCategoryNl: 'Magische Vaardigheden',
    skillCategoryEn: 'Magic',
    baseNameNl: 'Magiërsspreuken',
    baseNameEn: 'MAGE SPELLS',
    skillLevel: 'B',
    nameSuffixNl: 'Wit',
    nameSuffixEn: 'WHITE',
    nameNl: 'Magiërsspreuken B - Wit',
    nameEn: 'MAGE SPELLS B - WHITE',
    costPoints: 4,
    requirementsNl: 'Geen vereisten',
    requirementsEn: 'No requirements',
    descriptionNl:
      'Geeft toegang tot Witte Magiërsspreuken van niveau 2 (2 mana). Vereist de bijbehorende A-vaardigheid in de karakteropbouw.',
    descriptionEn:
      'Grants access to Level 2 White Mage Spells (2 mana). Follows the corresponding Level A skill during character creation.',
  },
  {
    id: 'mock-basic-2',
    category: 'basic',
    skillCategoryNl: 'Gevechtsvaardigheden',
    skillCategoryEn: 'Combat',
    baseNameNl: 'Berserker',
    baseNameEn: 'BERSERKER',
    skillLevel: 'A',
    nameNl: 'Berserker A',
    nameEn: 'BERSERKER A',
    costPoints: 4,
    requirementsNl: 'Geen vereisten',
    requirementsEn: 'No requirements',
    descriptionNl:
      'Basis gevechtsvaardigheid op niveau A. Geeft toegang tot bijbehorende basistechnieken van niveau 1 (1 mana).',
    descriptionEn:
      'Basic combat skill at Level A. Grants access to corresponding Level 1 basic techniques (1 mana).',
  },
  {
    id: 'mock-basic-3',
    category: 'basic',
    skillCategoryNl: 'Heelkunde',
    skillCategoryEn: 'Healing',
    baseNameNl: 'Genezer van Geest',
    baseNameEn: 'HEALER OF SPIRIT',
    nameNl: 'Genezer van Geest',
    nameEn: 'HEALER OF SPIRIT',
    costPoints: 3,
    requirementsNl: 'Geen vereisten',
    requirementsEn: 'No requirements',
    descriptionNl:
      'Voorbeeld van een basisvaardigheid zonder niveau-aanduiding of achtervoegsel. Hier komt de volledige regeltekst uit de Vaardigheden-PDF te staan.',
    descriptionEn:
      'Example of a basic skill without a level letter or suffix. The full English rules text from the Skills PDF will appear here.',
  },
  {
    id: 'mock-extra-1',
    category: 'extra',
    skillCategoryNl: 'Magische Vaardigheden',
    skillCategoryEn: 'Magic',
    baseNameNl: 'Magiërsspreuken',
    baseNameEn: 'MAGE SPELLS',
    skillLevel: 'C',
    nameSuffixNl: 'Wit',
    nameSuffixEn: 'WHITE',
    nameNl: 'Magiërsspreuken C - Wit',
    nameEn: 'MAGE SPELLS C - WHITE',
    costPoints: 5,
    prerequisiteSkillIds: ['mock-basic-4'],
    requirementsNl: 'Magiërsspreuken B - Wit',
    requirementsEn: 'Mage Spells B - White',
    descriptionNl:
      'Niveau C is altijd een Extra Vaardigheid. Geeft toegang tot Witte Magiërsspreuken van niveau 3 (3 mana).',
    descriptionEn:
      'Level C is always an Extra Skill. Grants access to Level 3 White Mage Spells (3 mana).',
  },
  {
    id: 'mock-extra-2',
    category: 'extra',
    skillCategoryNl: 'Magische Vaardigheden',
    skillCategoryEn: 'Magic',
    baseNameNl: 'Magiërsspreuken',
    baseNameEn: 'MAGE SPELLS',
    skillLevel: 'D',
    nameSuffixNl: 'Wit',
    nameSuffixEn: 'WHITE',
    nameNl: 'Magiërsspreuken D - Wit',
    nameEn: 'MAGE SPELLS D - WHITE',
    costPoints: 6,
    prerequisiteSkillIds: ['mock-extra-1'],
    requirementsNl: 'Magiërsspreuken C - Wit',
    requirementsEn: 'Mage Spells C - White',
    descriptionNl:
      'Niveau D is het hoogste vaardigheidsniveau en is altijd een Extra Vaardigheid. Geeft toegang tot niveau 4 spreuken met wisselende manakosten (bijv. 3, 5 of 10 mana) zoals bepaald door de commissie.',
    descriptionEn:
      'Level D is the maximum skill level and is always an Extra Skill. Grants access to Level 4 spells with variable mana costs (e.g. 3, 5, or 10 mana) balanced by the committee.',
  },
  {
    id: 'mock-extra-3',
    category: 'extra',
    skillCategoryNl: 'Gevechtsvaardigheden',
    skillCategoryEn: 'Combat',
    baseNameNl: 'Berserker',
    baseNameEn: 'BERSERKER',
    skillLevel: 'C',
    nameNl: 'Berserker C',
    nameEn: 'BERSERKER C',
    costPoints: 5,
    prerequisiteSkillIds: ['mock-basic-2'],
    requirementsNl: 'Berserker A',
    requirementsEn: 'Berserker A',
    descriptionNl:
      'Extra gevechtsvaardigheid op niveau C. Geeft toegang tot geavanceerde technieken van niveau 3 (3 mana).',
    descriptionEn:
      'Extra combat skill at Level C. Grants access to advanced Level 3 techniques (3 mana).',
  },
];

export type AlchemyTrackName =
  | 'Genezende Dranken'
  | 'Kruiden Elixers'
  | 'Magische Elixers'
  | 'Hallucinerende Elixers'
  | 'Giffen';

export type AlchemyTier = 'A' | 'B' | 'C';

interface AlchemyTrackConfig {
  trackNl: AlchemyTrackName;
  trackEn: string;
  slug: string;
  coreHerb: string;
  summaryNl: string;
  summaryEn: string;
}

const ALCHEMY_TRACK_CONFIGS: AlchemyTrackConfig[] = [
  {
    trackNl: 'Genezende Dranken',
    trackEn: 'HEALING POTIONS',
    slug: 'hd',
    coreHerb: 'Catnip',
    summaryNl: 'genezende dranken en herstel-elixers',
    summaryEn: 'healing potions and restorative brews',
  },
  {
    trackNl: 'Kruiden Elixers',
    trackEn: 'HERBAL ELIXIRS',
    slug: 'ke',
    coreHerb: 'Bobost',
    summaryNl: 'lichaams- en wilskrachtversterkende kruidenelixers',
    summaryEn: 'body- and willpower-fortifying herbal elixirs',
  },
  {
    trackNl: 'Magische Elixers',
    trackEn: 'MAGICAL ELIXIRS',
    slug: 'me',
    coreHerb: "Allysa's bane",
    summaryNl: 'mana- en spreukondersteunende magische elixers',
    summaryEn: 'mana- and spell-enhancing magical elixirs',
  },
  {
    trackNl: 'Hallucinerende Elixers',
    trackEn: 'HALLUCINOGENIC ELIXIRS',
    slug: 'he',
    coreHerb: "Noden's veil",
    summaryNl: 'geestverruimende elixers voor rituele visioenen en spirit-trances',
    summaryEn: 'mind-expanding elixirs for ritual visions and spirit trances',
  },
  {
    trackNl: 'Giffen',
    trackEn: 'POISONS',
    slug: 'gf',
    coreHerb: 'Spiderleaf',
    summaryNl: 'wapenoliën, wapenvenoms en voedselgiffen',
    summaryEn: 'weapon oils, weapon venoms, and ingested poisons',
  },
];

export function getAlchemySkillId(
  track: AlchemyTrackName,
  tier: AlchemyTier
): string {
  const cfg = ALCHEMY_TRACK_CONFIGS.find((c) => c.trackNl === track);
  const slug = cfg?.slug ?? 'alc';
  return `skill-alc-${slug}-${tier.toLowerCase()}`;
}

export const ALCHEMY_SKILLS: SkillEntry[] = ALCHEMY_TRACK_CONFIGS.flatMap(
  (cfg) => {
    const idA = `skill-alc-${cfg.slug}-a`;
    const idB = `skill-alc-${cfg.slug}-b`;
    const idC = `skill-alc-${cfg.slug}-c`;
    const nameNlA = composeSkillName(cfg.trackNl, 'A');
    const nameEnA = composeSkillName(cfg.trackEn, 'A');
    const nameNlB = composeSkillName(cfg.trackNl, 'B');
    const nameEnB = composeSkillName(cfg.trackEn, 'B');
    const nameNlC = composeSkillName(cfg.trackNl, 'C');
    const nameEnC = composeSkillName(cfg.trackEn, 'C');
    const titleCaseTrackEn = cfg.trackEn
      .toLowerCase()
      .replace(/\b\w/g, (ch) => ch.toUpperCase());

    return [
      {
        id: idA,
        category: 'basic' as const,
        skillCategoryNl: 'Ambacht & Alchemie',
        skillCategoryEn: 'Crafting & Alchemy',
        baseNameNl: cfg.trackNl,
        baseNameEn: cfg.trackEn,
        skillLevel: 'A' as const,
        nameNl: nameNlA,
        nameEn: nameEnA,
        costPoints: 3,
        requirementsNl: 'Geen vereisten',
        requirementsEn: 'No requirements',
        descriptionNl: `Basis alchemievaardigheid op niveau A voor ${cfg.summaryNl}. Verleent toegang tot alle Tier A recepten van ${cfg.trackNl} (kernkruid: ${cfg.coreHerb}).`,
        descriptionEn: `Basic Level A alchemy skill for ${cfg.summaryEn}. Grants access to all Tier A recipes in ${cfg.trackEn.toLowerCase()} (core herb: ${cfg.coreHerb}).`,
      },
      {
        id: idB,
        category: 'basic' as const,
        skillCategoryNl: 'Ambacht & Alchemie',
        skillCategoryEn: 'Crafting & Alchemy',
        baseNameNl: cfg.trackNl,
        baseNameEn: cfg.trackEn,
        skillLevel: 'B' as const,
        nameNl: nameNlB,
        nameEn: nameEnB,
        costPoints: 4,
        requirementsNl: 'Geen vereisten',
        requirementsEn: 'No requirements',
        descriptionNl: `Basis alchemievaardigheid op niveau B voor ${cfg.summaryNl}. Verleent toegang tot alle Tier B recepten van ${cfg.trackNl} en volgt op ${nameNlA}.`,
        descriptionEn: `Basic Level B alchemy skill for ${cfg.summaryEn}. Grants access to all Tier B recipes in ${cfg.trackEn.toLowerCase()}, following ${nameNlA}.`,
      },
      {
        id: idC,
        category: 'extra' as const,
        skillCategoryNl: 'Ambacht & Alchemie',
        skillCategoryEn: 'Crafting & Alchemy',
        baseNameNl: cfg.trackNl,
        baseNameEn: cfg.trackEn,
        skillLevel: 'C' as const,
        nameNl: nameNlC,
        nameEn: nameEnC,
        costPoints: 5,
        prerequisiteSkillIds: [idB],
        requirementsNl: nameNlB,
        requirementsEn: `${titleCaseTrackEn} B`,
        descriptionNl: `Extra alchemievaardigheid op niveau C voor ${cfg.summaryNl}. Verleent toegang tot alle geavanceerde Tier C recepten van ${cfg.trackNl}.`,
        descriptionEn: `Extra Level C alchemy skill for ${cfg.summaryEn}. Grants access to all advanced Tier C recipes in ${cfg.trackEn.toLowerCase()}.`,
      },
    ];
  }
);

MOCK_SKILLS.push(...ALCHEMY_SKILLS);

export type CraftTrackName =
  | 'Meestersmid'
  | 'Houtbewerker'
  | 'Kleermaker'
  | 'Boekbinder'
  | 'Leerbewerker'
  | 'Juwelier'
  | 'Steenzetter';

export type CraftTier = 'A' | 'B' | 'C';

interface CraftTrackConfig {
  trackNl: CraftTrackName;
  trackEn: string;
  slug: string;
  summaryNl: string;
  summaryEn: string;
}

const CRAFT_TRACK_CONFIGS: CraftTrackConfig[] = [
  {
    trackNl: 'Meestersmid',
    trackEn: 'MASTER SMITH',
    slug: 'ms',
    summaryNl: 'smeden met Metal, Steel en Mithril en het maken van wetstenen',
    summaryEn: 'smithing with Metal, Steel, and Mithril and crafting whetstones',
  },
  {
    trackNl: 'Houtbewerker',
    trackEn: 'WOODWORKER',
    slug: 'hb',
    summaryNl: 'houtbewerking met Wood, Ebony en Worldtree sapling en het snijden van totems',
    summaryEn: 'woodworking with Wood, Ebony, and Worldtree sapling and carving totems',
  },
  {
    trackNl: 'Kleermaker',
    trackEn: 'TAILOR',
    slug: 'km',
    summaryNl: 'textielbewerking met Cloth, Velvet en Spidersilk en verbanden/banieren',
    summaryEn: 'tailoring with Cloth, Velvet, and Spidersilk and crafting bandages/banners',
  },
  {
    trackNl: 'Boekbinder',
    trackEn: 'BOOKBINDER',
    slug: 'bb',
    summaryNl: 'boekbinden met Paper, Vellum en Griffinskin Vellum voor scrolls en boeken',
    summaryEn: 'bookbinding with Paper, Vellum, and Griffinskin Vellum for scrolls and tomes',
  },
  {
    trackNl: 'Leerbewerker',
    trackEn: 'LEATHERWORKER',
    slug: 'lb',
    summaryNl: 'leerbewerking met Leather, Scale en Dragonscale voor pantsersets en versterkingen',
    summaryEn: 'leatherworking with Leather, Scale, and Dragonscale for armour kits and reinforcements',
  },
  {
    trackNl: 'Juwelier',
    trackEn: 'JEWELER',
    slug: 'jw',
    summaryNl: 'edelsmeden met Copper, Silver en Gold voor bijzondere juwelen',
    summaryEn: 'jewelsmithing with Copper, Silver, and Gold for bound jewelry',
  },
  {
    trackNl: 'Steenzetter',
    trackEn: 'GEMSETTER',
    slug: 'sz',
    summaryNl: 'edelstenen zetten met Quartz, Gem en Flawless Gem voor sieraden',
    summaryEn: 'gemsetting with Quartz, Gem, and Flawless Gem for sellable jewelry',
  },
];

export function getCraftingSkillId(requiredSkill: string): string | null {
  const match = requiredSkill
    .trim()
    .match(/^([A-Za-zÀ-ÿ\s]+?)\s+([ABC])$/i);
  if (!match) return null;
  const trackName = match[1].trim().toLowerCase();
  const tier = match[2].toLowerCase();
  const cfg = CRAFT_TRACK_CONFIGS.find(
    (c) => c.trackNl.toLowerCase() === trackName
  );
  if (!cfg) return null;
  return `skill-craft-${cfg.slug}-${tier}`;
}

export const CRAFTING_SKILLS: SkillEntry[] = CRAFT_TRACK_CONFIGS.flatMap(
  (cfg) => {
    const idA = `skill-craft-${cfg.slug}-a`;
    const idB = `skill-craft-${cfg.slug}-b`;
    const idC = `skill-craft-${cfg.slug}-c`;
    const nameNlA = composeSkillName(cfg.trackNl, 'A');
    const nameEnA = composeSkillName(cfg.trackEn, 'A');
    const nameNlB = composeSkillName(cfg.trackNl, 'B');
    const nameEnB = composeSkillName(cfg.trackEn, 'B');
    const nameNlC = composeSkillName(cfg.trackNl, 'C');
    const nameEnC = composeSkillName(cfg.trackEn, 'C');
    const titleCaseTrackEn = cfg.trackEn
      .toLowerCase()
      .replace(/\b\w/g, (ch) => ch.toUpperCase());

    return [
      {
        id: idA,
        category: 'basic' as const,
        skillCategoryNl: 'Ambacht & Alchemie',
        skillCategoryEn: 'Crafting & Alchemy',
        baseNameNl: cfg.trackNl,
        baseNameEn: cfg.trackEn,
        skillLevel: 'A' as const,
        nameNl: nameNlA,
        nameEn: nameEnA,
        costPoints: 3,
        requirementsNl: 'Geen vereisten',
        requirementsEn: 'No requirements',
        descriptionNl: `Basis ambachtsvaardigheid op niveau A voor ${cfg.summaryNl}. Geeft toegang tot Tier A materialen en voorwerpen van ${cfg.trackNl}.`,
        descriptionEn: `Basic Level A crafting skill for ${cfg.summaryEn}. Grants access to Tier A materials and mundane recipes of ${titleCaseTrackEn}.`,
      },
      {
        id: idB,
        category: 'basic' as const,
        skillCategoryNl: 'Ambacht & Alchemie',
        skillCategoryEn: 'Crafting & Alchemy',
        baseNameNl: cfg.trackNl,
        baseNameEn: cfg.trackEn,
        skillLevel: 'B' as const,
        nameNl: nameNlB,
        nameEn: nameEnB,
        costPoints: 4,
        requirementsNl: 'Geen vereisten',
        requirementsEn: 'No requirements',
        descriptionNl: `Basis ambachtsvaardigheid op niveau B voor ${cfg.summaryNl}. Geeft toegang tot Tier B materialen en voorwerpen van ${cfg.trackNl} en volgt op ${nameNlA}.`,
        descriptionEn: `Basic Level B crafting skill for ${cfg.summaryEn}. Grants access to Tier B materials and mundane recipes of ${titleCaseTrackEn}, following ${nameNlA}.`,
      },
      {
        id: idC,
        category: 'extra' as const,
        skillCategoryNl: 'Ambacht & Alchemie',
        skillCategoryEn: 'Crafting & Alchemy',
        baseNameNl: cfg.trackNl,
        baseNameEn: cfg.trackEn,
        skillLevel: 'C' as const,
        nameNl: nameNlC,
        nameEn: nameEnC,
        costPoints: 5,
        prerequisiteSkillIds: [idB],
        requirementsNl: nameNlB,
        requirementsEn: `${titleCaseTrackEn} B`,
        descriptionNl: `Extra ambachtsvaardigheid op niveau C voor ${cfg.summaryNl}. Geeft toegang tot geavanceerde Tier C materialen en voorwerpen van ${cfg.trackNl}.`,
        descriptionEn: `Extra Level C crafting skill for ${cfg.summaryEn}. Grants access to advanced Tier C materials and mundane recipes of ${titleCaseTrackEn}.`,
      },
    ];
  }
);

MOCK_SKILLS.push(...CRAFTING_SKILLS);

export function buildSkillCode(name: string, isDeletion = false): string {
  const { baseName, skillLevel, suffix } = splitSkillName(name);
  const baseSlug =
    (baseName || name).replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 14) || 'ITEM';
  const suffixSlug = suffix.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 6);
  const parts = ['VA-SKILL', baseSlug];
  if (skillLevel) parts.push(skillLevel);
  if (suffixSlug) parts.push(suffixSlug);
  return `${parts.join('-')}${isDeletion ? '-DEL' : ''}`;
}

export function buildNewSkillCode(name: string): string {
  const slug = name.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 12);
  return slug ? `VA-SKILL-NEW-${slug}` : 'VA-SKILL-NEW-ITEM';
}

export function buildSkillDefinitionCode(
  name: string,
  isDeletion = false,
  _ruleCategory?: string
): string {
  const slug = name.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 16);
  return `VA-SKDEF-${slug}${isDeletion ? '-DEL' : ''}`;
}

export const SKILL_DEFINITIONS: SpellTypeEntry[] = [];

export function formatSkillBaseline(skill: SkillEntry): { nl: string; en: string } {
  const nl = [
    `Naam: ${skill.nameNl} (${skill.costPoints})`,
    `Niveau: ${skill.skillLevel ?? 'Geen'}`,
    `Categorie: ${skill.skillCategoryNl}`,
    `Kosten: ${skill.costPoints} ${skill.costPoints === 1 ? 'punt' : 'punten'}`,
    `Vereisten: ${skill.requirementsNl}`,
    `Omschrijving: ${skill.descriptionNl}`,
  ].join('\n');

  const en = [
    `Name: ${skill.nameEn} (${skill.costPoints})`,
    `Level: ${skill.skillLevel ?? 'None'}`,
    `Category: ${skill.skillCategoryEn}`,
    `Cost: ${skill.costPoints} ${skill.costPoints === 1 ? 'point' : 'points'}`,
    `Requirements: ${skill.requirementsEn}`,
    `Description: ${skill.descriptionEn}`,
  ].join('\n');

  return { nl, en };
}
