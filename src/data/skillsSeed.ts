import {
  buildSkillCode,
  MOCK_SKILLS,
  type SkillCategoryType,
  type SkillEntry,
  type SkillLevel,
} from './skills.js';

export const SKILLS_VERSION = 'V06';
export const SKILLS_SECTION_REF = 'Vaardigheden Referentie V06';
export const SKILLS_CATEGORY_SLUG = 'Vaardigheden';

export interface StandaloneSkillSeed {
  id: string;
  code: string;
  skillType: SkillCategoryType;
  skillCategoryNl: string;
  skillCategoryEn: string;
  baseNameNl: string;
  baseNameEn: string;
  skillLevel: SkillLevel | null;
  nameSuffixNl: string;
  nameSuffixEn: string;
  nameNl: string;
  nameEn: string;
  costPoints: number;
  prerequisiteSkillIds: string[];
  requirementsNl: string;
  requirementsEn: string;
  descriptionNl: string;
  descriptionEn: string;
  categorySlug: string;
  version: string;
  sectionRef: string;
  status: 'Published';
  sortOrder: number;
  tags: string[];
}

export function buildSkillItemId(idOrName: string): string {
  const clean = idOrName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return clean.startsWith('skill-') || clean.startsWith('mock-') ? clean : `skill-${clean || 'item'}`;
}

export function buildSkillSeeds(): StandaloneSkillSeed[] {
  return MOCK_SKILLS.map((skill: SkillEntry, idx: number) => ({
    id: skill.id,
    code: skill.code || buildSkillCode(skill.nameNl),
    skillType: skill.category,
    skillCategoryNl: skill.skillCategoryNl,
    skillCategoryEn: skill.skillCategoryEn,
    baseNameNl: skill.baseNameNl ?? skill.nameNl,
    baseNameEn: skill.baseNameEn ?? skill.nameEn,
    skillLevel: skill.skillLevel ?? null,
    nameSuffixNl: skill.nameSuffixNl ?? '',
    nameSuffixEn: skill.nameSuffixEn ?? '',
    nameNl: skill.nameNl,
    nameEn: skill.nameEn,
    costPoints: skill.costPoints,
    prerequisiteSkillIds: [...(skill.prerequisiteSkillIds ?? [])],
    requirementsNl: skill.requirementsNl,
    requirementsEn: skill.requirementsEn,
    descriptionNl: skill.descriptionNl,
    descriptionEn: skill.descriptionEn,
    categorySlug: SKILLS_CATEGORY_SLUG,
    version: SKILLS_VERSION,
    sectionRef: SKILLS_SECTION_REF,
    status: 'Published',
    sortOrder: idx + 1,
    tags: Array.from(
      new Set([
        skill.nameNl,
        skill.category === 'basic' ? 'Basic Skills' : 'Extra Skills',
        skill.skillCategoryNl,
        SKILLS_CATEGORY_SLUG,
      ])
    ),
  }));
}
