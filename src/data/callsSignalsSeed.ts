import { COMBAT_CALLS, GAME_SIGNALS } from './larpData.js';
import type {
  CombatCall,
  GameSignal,
  RuleStatus,
  RulesetItem,
} from '../types.js';

export const CALLS_SIGNALS_VERSION = 'V06';
export const CALLS_SIGNALS_SOURCE_BOOK = 'Calls & Signals Reference V06';

function slugifyName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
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

export interface CombatCallSeedEntry {
  item: Omit<RulesetItem, 'votedBy'> & { votedBy: Record<string, 'for' | 'against' | 'abstain'> };
  detail: {
    itemId: string;
    name: string;
    damageOrDuration: string;
    damageOrDurationEn: string;
    callType: CombatCall['type'];
    mindAffecting: boolean;
    sortOrder: number;
  };
}

export interface GameSignalSeedEntry {
  item: Omit<RulesetItem, 'votedBy'> & { votedBy: Record<string, 'for' | 'against' | 'abstain'> };
  detail: {
    itemId: string;
    name: string;
    whoCanCall: string;
    sortOrder: number;
  };
}

const DEFAULT_STATUS: RuleStatus = 'Published';
const DEFAULT_UPDATED_AT = '2025-02-01';
const DEFAULT_UPDATED_BY = 'Codex Canon';

export function buildCombatCallSeedEntries(): CombatCallSeedEntry[] {
  return COMBAT_CALLS.map((call, idx) => {
    const id = buildCombatCallItemId(call.name);
    const code = buildCombatCallCode(call.name);
    const tags = [call.name, 'Combat Calls', call.type, 'Spelregels'];
    if (call.mindAffecting) tags.push('Mind-affecting');

    return {
      item: {
        id,
        code,
        titleNl: call.name,
        titleEn: call.name,
        category: 'Spelregels',
        itemKind: 'combat_call',
        sourceBook: CALLS_SIGNALS_SOURCE_BOOK,
        version: CALLS_SIGNALS_VERSION,
        status: DEFAULT_STATUS,
        contentNl: call.descriptionNl,
        contentEn: call.descriptionEn,
        tags,
        updatedAt: DEFAULT_UPDATED_AT,
        updatedBy: DEFAULT_UPDATED_BY,
        votesFor: 0,
        votesAgainst: 0,
        votesAbstain: 0,
        votedBy: {},
      },
      detail: {
        itemId: id,
        name: call.name,
        damageOrDuration: call.damageOrDuration,
        damageOrDurationEn: call.damageOrDurationEn,
        callType: call.type,
        mindAffecting: call.mindAffecting,
        sortOrder: idx + 1,
      },
    };
  });
}

export function buildGameSignalSeedEntries(): GameSignalSeedEntry[] {
  return GAME_SIGNALS.map((sig, idx) => {
    const id = buildGameSignalItemId(sig.name);
    const code = buildGameSignalCode(sig.name);

    return {
      item: {
        id,
        code,
        titleNl: sig.name,
        titleEn: sig.name,
        category: 'Spelregels',
        itemKind: 'game_signal',
        sourceBook: CALLS_SIGNALS_SOURCE_BOOK,
        version: CALLS_SIGNALS_VERSION,
        status: DEFAULT_STATUS,
        contentNl: sig.descriptionNl,
        contentEn: sig.descriptionEn,
        tags: [sig.name, 'Safety Signals', 'Game Signals', 'Spelregels'],
        updatedAt: DEFAULT_UPDATED_AT,
        updatedBy: DEFAULT_UPDATED_BY,
        votesFor: 0,
        votesAgainst: 0,
        votesAbstain: 0,
        votedBy: {},
      },
      detail: {
        itemId: id,
        name: sig.name,
        whoCanCall: sig.whoCanCall,
        sortOrder: idx + 1,
      },
    };
  });
}

export function mapCallsFromDetails(
  details: Array<{
    itemId: string;
    name: string;
    damageOrDuration: string;
    damageOrDurationEn: string;
    callType: CombatCall['type'];
    mindAffecting: boolean;
    sortOrder: number;
  }>,
  itemsById: Map<string, RulesetItem>
): CombatCall[] {
  return details
    .filter((d) => itemsById.has(d.itemId))
    .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name))
    .map((d) => {
      const item = itemsById.get(d.itemId)!;
      return {
        itemId: item.id,
        code: item.code,
        status: item.status,
        name: item.titleNl || d.name,
        damageOrDuration: d.damageOrDuration,
        damageOrDurationEn: d.damageOrDurationEn,
        type: d.callType,
        mindAffecting: d.mindAffecting,
        descriptionNl: item.contentNl,
        descriptionEn: item.contentEn,
      };
    });
}

export function mapSignalsFromDetails(
  details: Array<{
    itemId: string;
    name: string;
    whoCanCall: string;
    sortOrder: number;
  }>,
  itemsById: Map<string, RulesetItem>
): GameSignal[] {
  return details
    .filter((d) => itemsById.has(d.itemId))
    .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name))
    .map((d) => {
      const item = itemsById.get(d.itemId)!;
      return {
        itemId: item.id,
        code: item.code,
        status: item.status,
        name: item.titleNl || d.name,
        whoCanCall: d.whoCanCall,
        descriptionNl: item.contentNl,
        descriptionEn: item.contentEn,
      };
    });
}
