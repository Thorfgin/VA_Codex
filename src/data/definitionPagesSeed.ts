import { RuleCategory } from '../types.js';
import type { SpellDefinitionGroup } from './spellTypes.js';

export interface DefinitionPageEntry {
  slug: string;
  definitionGroup: SpellDefinitionGroup;
  categorySlug: RuleCategory;
  titleNl: string;
  titleEn: string;
  subtitleNl: string;
  subtitleEn: string;
  codePrefix: string;
  sortOrder: number;
}

export const INITIAL_DEFINITION_PAGES: DefinitionPageEntry[] = [
  {
    slug: 'general-definitions',
    definitionGroup: 'general_definition',
    categorySlug: 'Spelregels',
    titleNl: 'Algemene Definities',
    titleEn: 'General Definitions',
    subtitleNl: 'Algemene kernbegrippen en definities die door het hele regelboek worden gebruikt.',
    subtitleEn: 'Core general terms and definitions referenced throughout the ruleset.',
    codePrefix: 'VA-GENDEF',
    sortOrder: 1,
  },
  {
    slug: 'skills-definitions',
    definitionGroup: 'skill_definition',
    categorySlug: 'Vaardigheden',
    titleNl: 'Vaardigheid Definities',
    titleEn: 'Skill Definitions',
    subtitleNl: 'Specifieke definities en toelichtingen voor vaardigheden en vereisten.',
    subtitleEn: 'Definitions and shared terminology used across skills and prerequisites.',
    codePrefix: 'VA-SKDEF',
    sortOrder: 2,
  },
  {
    slug: 'spells-definitions',
    definitionGroup: 'spell_definition',
    categorySlug: 'Spreuken & Technieken',
    titleNl: 'Spreuk & Techniek Definities',
    titleEn: 'Spell & Technique Definitions',
    subtitleNl: 'Definities van spreuktypes, bereiken en duren voor spreuken en technieken.',
    subtitleEn: 'Definitions for spell types, ranges, and durations across spells and techniques.',
    codePrefix: 'VA-DEF',
    sortOrder: 3,
  },
  {
    slug: 'spells-types',
    definitionGroup: 'spell_casting',
    categorySlug: 'Spreuken & Technieken',
    titleNl: 'Spreuken Casten',
    titleEn: 'Spell Casting',
    subtitleNl: 'Algemene regels voor het uitspreken, onderbreken en combineren van spreuken.',
    subtitleEn: 'General rules for casting, interrupting, and combining spells.',
    codePrefix: 'VA-SPT',
    sortOrder: 4,
  },
];

export function definitionGroupToPageSlug(group?: string | null): string {
  switch (group) {
    case 'general_definition':
      return 'general-definitions';
    case 'skill_definition':
      return 'skills-definitions';
    case 'spell_casting':
      return 'spells-types';
    case 'spell_definition':
      return 'spells-definitions';
    default: {
      const clean = (group ?? '')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, '-')
        .replace(/^-+|-+$/g, '');
      return clean || 'spells-definitions';
    }
  }
}

export function pageSlugToDefinitionGroup(slug?: string | null): SpellDefinitionGroup {
  switch ((slug ?? '').trim().toLowerCase()) {
    case 'general-definitions':
      return 'general_definition';
    case 'skills-definitions':
      return 'skill_definition';
    case 'spells-types':
      return 'spell_casting';
    case 'spells-definitions':
      return 'spell_definition';
    default: {
      const clean = (slug ?? '')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_]+/g, '_')
        .replace(/^_+|_+$/g, '');
      return (clean || 'spell_definition') as SpellDefinitionGroup;
    }
  }
}

export function resolveDefinitionCategorySlug(group?: string | null): RuleCategory {
  if (group === 'general_definition' || group === 'general-definitions') return 'Spelregels';
  if (group === 'skill_definition' || group === 'skills-definitions') return 'Vaardigheden';
  return 'Spreuken & Technieken';
}

export function inferDefinitionPageSlug(
  code?: string,
  sectionRef?: string,
  definitionGroup?: string | null
): string {
  if (definitionGroup) {
    return definitionGroupToPageSlug(definitionGroup);
  }
  const upper = (code ?? '').trim().toUpperCase();
  if (upper.startsWith('VA-SPT-')) return 'spells-types';
  if (upper.startsWith('VA-GENDEF-')) return 'general-definitions';
  if (upper.startsWith('VA-SKDEF-')) return 'skills-definitions';
  if (upper.startsWith('VA-DEF-')) return 'spells-definitions';

  const book = (sectionRef ?? '').toLowerCase();
  if (book.includes('spell casting')) return 'spells-types';
  if (book.includes('general definition')) return 'general-definitions';
  if (book.includes('skill definition')) return 'skills-definitions';
  return 'spells-definitions';
}
