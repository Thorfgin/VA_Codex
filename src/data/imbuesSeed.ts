import { CUSTOM_IMBUE_INSCRIPTIONS, IMBUE_INSCRIPTIONS } from './larpData.js';
import type { ImbueInscription } from '../types.js';
import { buildImbueCode } from '../utils/imbues.js';

export const IMBUES_VERSION = 'V06';
export const IMBUES_SECTION_REF = 'Imbues & Inscripties V06';
export const IMBUES_CATEGORY_SLUG = 'Ambacht & Imbues';

export interface StandaloneImbueSeed {
  id: string;
  code: string;
  name: string;
  nameEn: string;
  imbueType: ImbueInscription['type'];
  costText: string;
  effectNl: string;
  effectEn: string;
  requirementsNl: string;
  requirementsEn: string;
  isCustom: boolean;
  categorySlug: string;
  version: string;
  sectionRef: string;
  status: 'Published';
  sortOrder: number;
  tags: string[];
}

export function buildImbueItemId(name: string, isCustom = false): string {
  const slug = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return isCustom ? `imb-cust-${slug || 'custom'}` : `imb-${slug || 'item'}`;
}

export function buildImbueSeeds(): StandaloneImbueSeed[] {
  const standard = IMBUE_INSCRIPTIONS.map((ins, idx) => ({
    id: ins.itemId || buildImbueItemId(ins.name, false),
    code: ins.code || buildImbueCode(ins.name),
    name: ins.name,
    nameEn: ins.nameEn ?? ins.name,
    imbueType: ins.type,
    costText: ins.costText,
    effectNl: ins.effectNl,
    effectEn: ins.effectEn,
    requirementsNl: ins.requirementsNl,
    requirementsEn: ins.requirementsEn,
    isCustom: false,
    categorySlug: IMBUES_CATEGORY_SLUG,
    version: IMBUES_VERSION,
    sectionRef: IMBUES_SECTION_REF,
    status: 'Published' as const,
    sortOrder: idx + 1,
    tags: Array.from(
      new Set([ins.name, 'Imbue', ins.type, IMBUES_CATEGORY_SLUG])
    ),
  }));

  const custom = CUSTOM_IMBUE_INSCRIPTIONS.map((ins, idx) => ({
    id: ins.itemId || buildImbueItemId(ins.name, true),
    code: ins.code || buildImbueCode(ins.name, { isCustom: true }),
    name: ins.name,
    nameEn: ins.nameEn ?? ins.name,
    imbueType: ins.type,
    costText: ins.costText,
    effectNl: ins.effectNl,
    effectEn: ins.effectEn,
    requirementsNl: ins.requirementsNl,
    requirementsEn: ins.requirementsEn,
    isCustom: true,
    categorySlug: IMBUES_CATEGORY_SLUG,
    version: IMBUES_VERSION,
    sectionRef: 'Custom Imbue Inscriptions',
    status: 'Published' as const,
    sortOrder: standard.length + idx + 1,
    tags: Array.from(
      new Set([
        ins.name,
        'Custom Imbue',
        'Custom Imbue Inscriptions',
        ins.type,
        IMBUES_CATEGORY_SLUG,
      ])
    ),
  }));

  return [...standard, ...custom];
}
