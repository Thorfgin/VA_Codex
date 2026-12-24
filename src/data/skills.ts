import type { SpellTypeEntry } from './spellTypes';

export type SkillCategoryType = 'basic' | 'extra';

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
  id: string;
  category: SkillCategoryType;
  skillCategoryNl: string;
  skillCategoryEn: string;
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
    skillCategoryNl: 'Gevechtsvaardigheden',
    skillCategoryEn: 'Combat',
    nameNl: 'Wapengebruik I',
    nameEn: 'WEAPON USE I',
    costPoints: 4,
    requirementsNl: 'Geen vereisten',
    requirementsEn: 'No requirements',
    descriptionNl:
      'Voorbeeldomschrijving voor een basisvaardigheid. Hier komt de volledige regeltekst uit de Vaardigheden-PDF te staan, inclusief mechanische werking, eventuele beperkingen en voorbeelden van gebruik tijdens een evenement.',
    descriptionEn:
      'Sample description for a basic skill. The full English translation of the rules text, mechanics, limitations, and event usage examples will appear here.',
  },
  {
    id: 'mock-extra-1',
    category: 'extra',
    skillCategoryNl: 'Tactiek & Leiderschap',
    skillCategoryEn: 'Tactics & Leadership',
    nameNl: 'Meesterlijke Tactiek',
    nameEn: 'MASTERFUL TACTICS',
    costPoints: 6,
    prerequisiteSkillIds: ['mock-basic-1'],
    requirementsNl: 'Wapengebruik I of Leiderschap I',
    requirementsEn: 'Weapon Use I or Leadership I',
    descriptionNl:
      'Voorbeeldomschrijving voor een extra vaardigheid. Extra vaardigheden bouwen doorgaans voort op basisvaardigheden of vereisen een specifieke combinatie om vrijgespeeld te worden tijdens karakteropbouw.',
    descriptionEn:
      'Sample description for an extra skill. Extra skills typically build upon basic skills or require a specific combination to unlock during character creation.',
  },
];

export function buildSkillCode(name: string, isDeletion = false): string {
  const slug = name.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 16);
  return `VA-SKILL-${slug}${isDeletion ? '-DEL' : ''}`;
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
    `Categorie: ${skill.skillCategoryNl}`,
    `Kosten: ${skill.costPoints} ${skill.costPoints === 1 ? 'punt' : 'punten'}`,
    `Vereisten: ${skill.requirementsNl}`,
    `Omschrijving: ${skill.descriptionNl}`,
  ].join('\n');

  const en = [
    `Name: ${skill.nameEn} (${skill.costPoints})`,
    `Category: ${skill.skillCategoryEn}`,
    `Cost: ${skill.costPoints} ${skill.costPoints === 1 ? 'point' : 'points'}`,
    `Requirements: ${skill.requirementsEn}`,
    `Description: ${skill.descriptionEn}`,
  ].join('\n');

  return { nl, en };
}
