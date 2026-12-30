import {
  buildGeneralDefinitionCode,
  buildImbueDefinitionCode,
  buildSpellDefinitionCode,
  buildSpellTypeCode,
  GENERAL_DEFINITIONS,
  IMBUE_DEFINITIONS,
  SPELL_DEFINITIONS,
  SPELL_TYPES,
  type SpellDefinitionGroup,
  type SpellTypeEntry,
} from './spellTypes.js';
import { buildSkillDefinitionCode, SKILL_DEFINITIONS } from './skills.js';
import {
  definitionGroupToPageSlug,
  resolveDefinitionCategorySlug,
} from './definitionPagesSeed.js';

export const SPELL_DEFINITIONS_VERSION = 'V06';
export const SPELL_DEFINITIONS_SECTION_REF = 'Spreuken & Definities Referentie V06';
export const SPELL_DEFINITIONS_CATEGORY_SLUG = 'Spreuken & Technieken';

export interface StandaloneSpellDefinitionSeed {
  id: string;
  code: string;
  pageSlug: string;
  definitionGroup: SpellDefinitionGroup;
  name: string;
  nameEn: string;
  ruleCategory: string;
  summaryNl: string;
  summaryEn: string;
  descriptionNl: string;
  descriptionEn: string;
  categorySlug: string;
  version: string;
  sectionRef: string;
  status: 'Published';
  sortOrder: number;
  tags: string[];
}

export function inferSpellDefinitionGroup(
  code?: string,
  sourceBook?: string
): SpellDefinitionGroup {
  const upper = (code ?? '').trim().toUpperCase();
  if (upper.startsWith('VA-SPT-')) return 'spell_casting';
  if (upper.startsWith('VA-GENDEF-')) return 'general_definition';
  if (upper.startsWith('VA-SKDEF-')) return 'skill_definition';
  if (upper.startsWith('VA-IMBDEF-')) return 'imbue_definition';
  if (upper.startsWith('VA-DEF-')) return 'spell_definition';

  const book = (sourceBook ?? '').toLowerCase();
  if (book.includes('spell casting')) return 'spell_casting';
  if (book.includes('general definition')) return 'general_definition';
  if (book.includes('skill definition')) return 'skill_definition';
  if (book.includes('imbue definition')) return 'imbue_definition';
  return 'spell_definition';
}

export function buildSpellDefinitionItemId(idOrName: string, group?: SpellDefinitionGroup): string {
  const clean = idOrName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  if (
    clean.startsWith('spell-casting-') ||
    clean.startsWith('def-spell-') ||
    clean.startsWith('spdef-') ||
    clean.startsWith('imbdef-')
  ) {
    return clean;
  }
  const prefix =
    group === 'spell_casting'
      ? 'spdef-cast-'
      : group === 'general_definition'
      ? 'spdef-gen-'
      : group === 'skill_definition'
      ? 'spdef-skill-'
      : group === 'imbue_definition'
      ? 'imbdef-'
      : 'spdef-';
  return `${prefix}${clean || 'item'}`;
}

export function buildSpellDefinitionSeeds(): StandaloneSpellDefinitionSeed[] {
  const rows: { entry: SpellTypeEntry; group: SpellDefinitionGroup; code: string; sectionRef: string }[] = [
    ...SPELL_TYPES.map((entry) => ({
      entry,
      group: 'spell_casting' as const,
      code: entry.code || buildSpellTypeCode(entry.name),
      sectionRef: 'Spell Casting',
    })),
    ...SPELL_DEFINITIONS.map((entry) => ({
      entry,
      group: 'spell_definition' as const,
      code: entry.code || buildSpellDefinitionCode(entry.name, false, entry.ruleCategory),
      sectionRef: 'Spell Definitions',
    })),
    ...GENERAL_DEFINITIONS.map((entry) => ({
      entry,
      group: 'general_definition' as const,
      code: entry.code || buildGeneralDefinitionCode(entry.name),
      sectionRef: 'General Definitions',
    })),
    ...SKILL_DEFINITIONS.map((entry) => ({
      entry,
      group: 'skill_definition' as const,
      code: entry.code || buildSkillDefinitionCode(entry.name),
      sectionRef: 'Skill Definitions',
    })),
    ...IMBUE_DEFINITIONS.map((entry) => ({
      entry,
      group: 'imbue_definition' as const,
      code: entry.code || buildImbueDefinitionCode(entry.name),
      sectionRef: 'Imbue Definitions',
    })),
  ];

  return rows.map(({ entry, group, code, sectionRef }, idx) => {
    const categorySlug = resolveDefinitionCategorySlug(group);
    const pageSlug = entry.pageSlug || definitionGroupToPageSlug(group);
    return {
      id: entry.id || buildSpellDefinitionItemId(entry.name, group),
      code,
      pageSlug,
      definitionGroup: group,
      name: entry.name,
      nameEn: entry.nameEn ?? entry.name,
      ruleCategory: entry.ruleCategory,
      summaryNl: entry.summaryNl,
      summaryEn: entry.summaryEn,
      descriptionNl: entry.descriptionNl,
      descriptionEn: entry.descriptionEn,
      categorySlug,
      version: SPELL_DEFINITIONS_VERSION,
      sectionRef,
      status: 'Published',
      sortOrder: idx + 1,
      tags: Array.from(
        new Set([
          entry.name,
          entry.ruleCategory,
          group === 'spell_casting'
            ? 'Spell Casting'
            : group === 'general_definition'
            ? 'General Definitions'
            : group === 'skill_definition'
            ? 'Skill Definitions'
            : group === 'imbue_definition'
            ? 'Imbue Definitions'
            : 'Spell Definitions',
          categorySlug,
          `page:${pageSlug}`,
        ])
      ),
    };
  });
}
