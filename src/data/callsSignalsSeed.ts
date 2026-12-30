import { COMBAT_CALLS, GAME_SIGNALS } from './larpData.js';
import type { CombatCall } from '../types.js';

export const CALLS_SIGNALS_VERSION = 'V06';
export const CALLS_SIGNALS_SECTION_REF = 'Calls & Signals Reference V06';

export function slugifyTagId(name: string): string {
  const slug = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return slug || 'tag';
}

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

export function buildCombatCallCode(name: string): string {
  return `VA-CALL-${codeToken(name)}`;
}

export function buildGameSignalCode(name: string): string {
  return `VA-SIG-${codeToken(name)}`;
}

export function buildCombatCallItemId(name: string): string {
  return `call-${slugifyName(name)}`;
}

export function buildGameSignalItemId(name: string): string {
  return `sig-${slugifyName(name)}`;
}

export interface StandaloneCombatCallSeed {
  id: string;
  code: string;
  name: string;
  callType: CombatCall['type'];
  damageOrDurationNl: string;
  damageOrDurationEn: string;
  mindAffecting: boolean;
  descriptionNl: string;
  descriptionEn: string;
  categorySlug: string;
  version: string;
  sectionRef: string;
  status: 'Published';
  sortOrder: number;
  tags: string[];
}

export interface StandaloneGameSignalSeed {
  id: string;
  code: string;
  name: string;
  whoCanCall: string;
  descriptionNl: string;
  descriptionEn: string;
  categorySlug: string;
  version: string;
  sectionRef: string;
  status: 'Published';
  sortOrder: number;
  tags: string[];
}

export function buildCombatCallSeeds(): StandaloneCombatCallSeed[] {
  return COMBAT_CALLS.map((call, idx) => {
    const tags = [call.name, 'Combat Calls', call.type, 'Spelregels'];
    if (call.mindAffecting) tags.push('Mind-affecting');
    return {
      id: buildCombatCallItemId(call.name),
      code: buildCombatCallCode(call.name),
      name: call.name,
      callType: call.type,
      damageOrDurationNl: call.damageOrDuration,
      damageOrDurationEn: call.damageOrDurationEn,
      mindAffecting: call.mindAffecting,
      descriptionNl: call.descriptionNl,
      descriptionEn: call.descriptionEn,
      categorySlug: 'Spelregels',
      version: CALLS_SIGNALS_VERSION,
      sectionRef: CALLS_SIGNALS_SECTION_REF,
      status: 'Published',
      sortOrder: idx + 1,
      tags,
    };
  });
}

export function buildGameSignalSeeds(): StandaloneGameSignalSeed[] {
  return GAME_SIGNALS.map((sig, idx) => ({
    id: buildGameSignalItemId(sig.name),
    code: buildGameSignalCode(sig.name),
    name: sig.name,
    whoCanCall: sig.whoCanCall,
    descriptionNl: sig.descriptionNl,
    descriptionEn: sig.descriptionEn,
    categorySlug: 'Spelregels',
    version: CALLS_SIGNALS_VERSION,
    sectionRef: CALLS_SIGNALS_SECTION_REF,
    status: 'Published',
    sortOrder: idx + 1,
    tags: [sig.name, 'Safety Signals', 'Game Signals', 'Spelregels'],
  }));
}

export function inferEntityType(
  code: string,
  explicitKind?: string | null
):
  | 'rule'
  | 'skill'
  | 'combat_call'
  | 'game_signal'
  | 'spell_definition'
  | 'spell_technique'
  | 'content_block'
  | 'herb'
  | 'alchemy_recipe'
  | 'crafting_material'
  | 'crafting_recipe'
  | 'imbue'
  | 'land'
  | 'people' {
  if (explicitKind === 'skill') return 'skill';
  if (explicitKind === 'combat_call') return 'combat_call';
  if (explicitKind === 'game_signal') return 'game_signal';
  if (explicitKind === 'spell_definition') return 'spell_definition';
  if (explicitKind === 'spell_technique') return 'spell_technique';
  if (explicitKind === 'content_block') return 'content_block';
  if (explicitKind === 'herb') return 'herb';
  if (explicitKind === 'alchemy_recipe') return 'alchemy_recipe';
  if (explicitKind === 'crafting_material') return 'crafting_material';
  if (explicitKind === 'crafting_recipe') return 'crafting_recipe';
  if (explicitKind === 'imbue') return 'imbue';
  if (explicitKind === 'land') return 'land';
  if (explicitKind === 'people') return 'people';
  const upper = code.trim().toUpperCase();
  if (upper.startsWith('VA-SKILL-') && !upper.endsWith('-DEL')) return 'skill';
  if (upper.startsWith('VA-CALL-') && !upper.endsWith('-DEL')) return 'combat_call';
  if (upper.startsWith('VA-SIG-') && !upper.endsWith('-DEL')) return 'game_signal';
  if (
    (upper.startsWith('VA-SPT-') ||
      upper.startsWith('VA-DEF-') ||
      upper.startsWith('VA-GENDEF-') ||
      upper.startsWith('VA-SKDEF-') ||
      upper.startsWith('VA-IMBDEF-')) &&
    !upper.endsWith('-DEL')
  ) {
    return 'spell_definition';
  }
  // Keep canonical numeric spell rules (e.g. VA-SPL-01, VA-SPL-02) in rules
  if (
    upper.startsWith('VA-SPL-') &&
    !upper.endsWith('-DEL') &&
    !/^VA-SPL-\d+$/.test(upper)
  ) {
    return 'spell_technique';
  }
  if (upper.startsWith('VA-TEC-') && !upper.endsWith('-DEL')) {
    return 'spell_technique';
  }
  if (
    !upper.endsWith('-DEL') &&
    !upper.includes('-EDIT-') &&
    !upper.includes('-REORDER-') &&
    (upper.startsWith('VA-SKPT-HDR-') ||
      upper.startsWith('VA-SKPT-PAR-') ||
      upper.startsWith('VA-IMB-DOC-') ||
      upper.startsWith('VA-BLK-') ||
      upper.startsWith('VA-DOC-'))
  ) {
    return 'content_block';
  }
  if (upper.startsWith('VA-HERB-') && !upper.endsWith('-DEL')) return 'herb';
  if (upper.startsWith('VA-MAT-') && !upper.endsWith('-DEL')) return 'crafting_material';
  if (upper.startsWith('VA-MCR-') && !upper.endsWith('-DEL')) return 'crafting_recipe';
  if (upper.startsWith('VA-IMB-') && !upper.endsWith('-DEL')) return 'imbue';
  // Keep canonical numeric land/people rules (e.g. VA-LND-01, VA-PPL-01) in rules
  if (
    upper.startsWith('VA-LND-') &&
    !upper.endsWith('-DEL') &&
    !/^VA-LND-\d+$/.test(upper)
  ) {
    return 'land';
  }
  if (
    upper.startsWith('VA-PPL-') &&
    !upper.endsWith('-DEL') &&
    !/^VA-PPL-\d+$/.test(upper)
  ) {
    return 'people';
  }
  // Keep canonical alchemy rule items (VA-ALC-01, VA-ALC-02, etc.) in rules
  if (
    upper.startsWith('VA-ALC-') &&
    !upper.endsWith('-DEL') &&
    !/^VA-ALC-\d+$/.test(upper)
  ) {
    return 'alchemy_recipe';
  }
  return 'rule';
}
