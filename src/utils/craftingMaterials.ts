import { CraftingMaterial, RulesetItem } from '../types';
import { CRAFTING_MATERIALS } from '../data/larpData';

export const UNIVERSAL_CRAFT_SKILL = 'Elke crafting vaardigheid';

export const CRAFT_SKILL_OPTIONS = [
  'Meestersmid',
  'Houtbewerker',
  'Kleermaker',
  'Boekbinder',
  'Leerbewerker',
  'Juwelier',
  'Steenzetter',
] as const;

export const CRAFT_BOOK_EN_MAP: Record<string, string> = {
  Meestersmid: 'Master Smith',
  Houtbewerker: 'Woodworker',
  Kleermaker: 'Tailor',
  Boekbinder: 'Bookbinder',
  Leerbewerker: 'Leatherworker',
  Juwelier: 'Jeweler',
  Steenzetter: 'Gemsetter',
  'Elke crafting vaardigheid': 'Any crafting skill',
};

export function parseCraftBook(requiredSkill: string): string {
  const match = requiredSkill.match(/^([A-Za-zÀ-ÿ\s]+?)\s+[ABC](?:\s*\/\s*[ABC])*$/);
  return match ? match[1].trim() : requiredSkill;
}

export function parseCraftTier(requiredSkill: string): string {
  const match = requiredSkill.match(/\b([ABC](?:\s*\/\s*[ABC])*)$/);
  return match ? match[1].replace(/\s+/g, '') : '—';
}

export function getCraftSkillEn(requiredSkill: string): string {
  const book = parseCraftBook(requiredSkill);
  const tier = parseCraftTier(requiredSkill);
  const bookEn = CRAFT_BOOK_EN_MAP[book] ?? book;
  return tier !== '—' ? `${bookEn} ${tier}` : bookEn;
}

export function recipeUsesMaterial(cost: string, materialName: string): boolean {
  let cleaned = cost.toLowerCase();
  const target = materialName.toLowerCase();
  for (const other of CRAFTING_MATERIALS) {
    const otherLower = other.name.toLowerCase();
    if (otherLower !== target && otherLower.includes(target)) {
      const otherEscaped = otherLower.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      cleaned = cleaned.replace(new RegExp(`\\b${otherEscaped}s?\\b`, 'g'), '');
    }
  }
  const escaped = target.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`\\b${escaped}s?\\b`).test(cleaned);
}

export interface LinkedMaterialMatch {
  material: CraftingMaterial;
  matchType: 'cost' | 'skill';
}

export function findLinkedMaterialsForRecipe(
  cost: string,
  requiredSkill: string
): LinkedMaterialMatch[] {
  const matches: LinkedMaterialMatch[] = [];
  const seen = new Set<string>();
  const normalizedSkill = requiredSkill.trim().toLowerCase();

  for (const mat of CRAFTING_MATERIALS) {
    if (recipeUsesMaterial(cost, mat.name)) {
      seen.add(mat.name);
      matches.push({ material: mat, matchType: 'cost' });
    }
  }

  for (const mat of CRAFTING_MATERIALS) {
    if (!seen.has(mat.name) && mat.requiredSkill.toLowerCase() === normalizedSkill) {
      seen.add(mat.name);
      matches.push({ material: mat, matchType: 'skill' });
    }
  }

  return matches;
}

export function isMundaneItemProposal(item: RulesetItem): boolean {
  const codeUpper = item.code.toUpperCase();
  return (
    codeUpper.startsWith('VA-MCR-') ||
    item.tags.some((t) => t.toLowerCase() === 'mundane item crafting')
  );
}

export function findLinkedMaterialsForRuleItem(item: RulesetItem): CraftingMaterial[] {
  if (!isMundaneItemProposal(item)) return [];

  const matched = new Map<string, CraftingMaterial>();
  const addMat = (mat: CraftingMaterial) => {
    if (!matched.has(mat.name)) matched.set(mat.name, mat);
  };

  // Extract structured lines if present
  const costMatch = item.contentNl.match(/^Kosten:\s*(.+)$/im);
  const skillMatch = item.contentNl.match(/^Vaardigheid:\s*(.+)$/im);
  const linkedLineMatch = item.contentNl.match(/^Gekoppelde materialen:\s*(.+)$/im);

  if (costMatch || skillMatch) {
    const linked = findLinkedMaterialsForRecipe(
      costMatch?.[1]?.trim() ?? '',
      skillMatch?.[1]?.trim() ?? ''
    );
    for (const entry of linked) {
      addMat(entry.material);
    }
  }

  if (linkedLineMatch) {
    const line = linkedLineMatch[1];
    for (const mat of CRAFTING_MATERIALS) {
      if (recipeUsesMaterial(line, mat.name)) {
        addMat(mat);
      }
    }
  }

  for (const mat of CRAFTING_MATERIALS) {
    if (item.tags.some((t) => t.toLowerCase() === mat.name.toLowerCase())) {
      addMat(mat);
    }
  }

  return Array.from(matched.values());
}

export function buildMaterialCode(name: string, isNew = false): string {
  const slug = name.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 8) || 'CUSTOM';
  return isNew ? `VA-MAT-NEW-${slug}` : `VA-MAT-${slug}`;
}

export function buildMundaneCode(name: string, cost: string, isNew = false): string {
  const nameSlug = name.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 8) || 'ITEM';
  const costSlug = cost.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 4) || 'BASE';
  return isNew ? `VA-MCR-NEW-${nameSlug}` : `VA-MCR-${nameSlug}-${costSlug}`;
}

export function formatMaterialProposalContent(params: {
  name: string;
  nameEn?: string;
  requiredSkill: string;
  inspirationCost: number;
  imbueCap: number;
  notesNl?: string;
  notesEn?: string;
}): { contentNl: string; contentEn: string } {
  const { name, nameEn, requiredSkill, inspirationCost, imbueCap, notesNl, notesEn } = params;
  const baseNl = `Materiaal: ${name}\nVaardigheid: ${requiredSkill}\nInspiratie / eenheid: ${inspirationCost}\nImbue Cap / eenheid: +${imbueCap}`;
  const baseEn = `Material: ${nameEn?.trim() || name}\nRequired skill: ${getCraftSkillEn(
    requiredSkill
  )}\nInspiration / unit: ${inspirationCost}\nImbue Cap / unit: +${imbueCap}`;

  return {
    contentNl: notesNl?.trim() ? `${baseNl}\n\n${notesNl.trim()}` : baseNl,
    contentEn: notesEn?.trim() ? `${baseEn}\n\n${notesEn.trim()}` : baseEn,
  };
}

export function formatMundaneProposalContent(params: {
  name: string;
  requiredSkill: string;
  cost: string;
  effectNl: string;
  effectEn: string;
  linkedMaterials?: LinkedMaterialMatch[];
}): { contentNl: string; contentEn: string } {
  const { name, requiredSkill, cost, effectNl, effectEn } = params;
  const linked = params.linkedMaterials ?? findLinkedMaterialsForRecipe(cost, requiredSkill);
  const linkedNl =
    linked.length > 0
      ? linked
          .map(
            ({ material, matchType }) =>
              `${material.name} (${material.requiredSkill}, ${
                matchType === 'cost' ? 'direct in kosten' : 'via vaardigheid'
              })`
          )
          .join('; ')
      : 'Geen bestaand materiaal gekoppeld';
  const linkedEn =
    linked.length > 0
      ? linked
          .map(
            ({ material, matchType }) =>
              `${material.name} (${getCraftSkillEn(material.requiredSkill)}, ${
                matchType === 'cost' ? 'direct in cost' : 'via skill'
              })`
          )
          .join('; ')
      : 'No existing material linked';

  return {
    contentNl: `Voorwerp: ${name}\nVaardigheid: ${requiredSkill}\nKosten: ${cost}\nGekoppelde materialen: ${linkedNl}\n\n${effectNl}`,
    contentEn: `Item: ${name}\nRequired skill: ${getCraftSkillEn(
      requiredSkill
    )}\nCost: ${cost}\nLinked materials: ${linkedEn}\n\n${effectEn}`,
  };
}
