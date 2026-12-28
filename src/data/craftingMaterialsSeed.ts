import { CRAFTING_MATERIALS } from './larpData.js';
import type { CraftingMaterial } from '../types.js';

export const CRAFTING_MATERIALS_VERSION = 'V06';
export const CRAFTING_MATERIALS_SECTION_REF = 'Crafting Materials Reference V06';

function slugifyName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
}

function codeToken(name: string): string {
  return name.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 8) || 'CUSTOM';
}

export function buildCraftingMaterialCode(name: string): string {
  return `VA-MAT-${codeToken(name)}`;
}

export function buildCraftingMaterialItemId(name: string): string {
  return `mat-${slugifyName(name)}`;
}

export interface StandaloneCraftingMaterialSeed {
  id: string;
  code: string;
  name: string;
  rarity: CraftingMaterial['rarity'];
  inspirationCost: number;
  imbueCap: number;
  requiredSkill: string;
  skillId: string | null;
  notesNl: string;
  notesEn: string;
  categorySlug: string;
  version: string;
  sectionRef: string;
  status: 'Published';
  sortOrder: number;
  tags: string[];
}

export function buildCraftingMaterialSeeds(): StandaloneCraftingMaterialSeed[] {
  return CRAFTING_MATERIALS.map((mat, idx) => {
    const rarity = mat.rarity ?? null;
    const tags = [
      mat.name,
      'Crafting Materials',
      ...(rarity ? [rarity] : ['Universal']),
      mat.requiredSkill,
      'Ambacht & Imbues',
    ];
    return {
      id: buildCraftingMaterialItemId(mat.name),
      code: buildCraftingMaterialCode(mat.name),
      name: mat.name,
      rarity,
      inspirationCost: mat.inspirationCost,
      imbueCap: mat.imbueCap,
      requiredSkill: mat.requiredSkill,
      skillId: mat.skillId ?? null,
      notesNl: mat.notesNl ?? '',
      notesEn: mat.notesEn ?? '',
      categorySlug: 'Ambacht & Imbues',
      version: CRAFTING_MATERIALS_VERSION,
      sectionRef: CRAFTING_MATERIALS_SECTION_REF,
      status: 'Published',
      sortOrder: idx + 1,
      tags,
    };
  });
}
