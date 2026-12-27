import { HERBS_DATA } from './larpData.js';
import type { HerbInfo } from '../types.js';

export const HERBS_VERSION = 'V06';
export const HERBS_SECTION_REF = 'Alchemy Herbs Reference V06';

function slugifyName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
}

function codeToken(name: string): string {
  return name.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 8);
}

export function buildHerbCode(name: string): string {
  return `VA-HERB-${codeToken(name)}`;
}

export function buildHerbItemId(name: string): string {
  return `herb-${slugifyName(name)}`;
}

export interface StandaloneHerbSeed {
  id: string;
  code: string;
  name: string;
  rarity: HerbInfo['rarity'];
  primarySkill: string;
  replacesInspirationAt: number | null;
  loreNl: string;
  loreEn: string;
  categorySlug: string;
  version: string;
  sectionRef: string;
  status: 'Published';
  sortOrder: number;
  tags: string[];
}

export function buildHerbSeeds(): StandaloneHerbSeed[] {
  return HERBS_DATA.map((herb, idx) => ({
    id: buildHerbItemId(herb.name),
    code: buildHerbCode(herb.name),
    name: herb.name,
    rarity: herb.rarity,
    primarySkill: herb.primarySkill,
    replacesInspirationAt: herb.replacesInspirationAt,
    loreNl: herb.loreNl,
    loreEn: herb.loreEn,
    categorySlug: 'Alchemie',
    version: HERBS_VERSION,
    sectionRef: HERBS_SECTION_REF,
    status: 'Published',
    sortOrder: idx + 1,
    tags: [herb.name, 'Herbs', herb.rarity, herb.primarySkill, 'Alchemie'],
  }));
}
