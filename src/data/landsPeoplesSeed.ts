import { INITIAL_LANDS, INITIAL_PEOPLES } from './larpData.js';

export const LANDS_PEOPLES_VERSION = 'V06';
export const LANDS_SECTION_REF = 'Landerijen Referentie V06';
export const PEOPLES_SECTION_REF = 'Volkeren Referentie V06';
export const LANDS_PEOPLES_CATEGORY_SLUG = 'Landerijen & Legers';

export function buildLandCode(name: string, isDeletion = false): string {
  const lettersOnly = name.replace(/[^A-Za-z]/g, '').toUpperCase().slice(0, 14);
  const slug = lettersOnly || 'LAND';
  return `VA-LND-${slug}${isDeletion ? '-DEL' : ''}`;
}

export function buildPeopleCode(name: string, isDeletion = false): string {
  const lettersOnly = name.replace(/[^A-Za-z]/g, '').toUpperCase().slice(0, 14);
  const slug = lettersOnly || 'PEOPLE';
  return `VA-PPL-${slug}${isDeletion ? '-DEL' : ''}`;
}

export function buildLandItemId(nameOrId: string): string {
  const clean = nameOrId
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return clean.startsWith('land-') ? clean : `land-${clean || 'item'}`;
}

export function buildPeopleItemId(nameOrId: string): string {
  const clean = nameOrId
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return clean.startsWith('ppl-') ? clean : `ppl-${clean || 'item'}`;
}

export interface StandaloneLandSeed {
  id: string;
  code: string;
  name: string;
  realm: string;
  rulerTitle: string;
  ownerBenefit: string;
  repBenefit: string;
  produces: string[];
  armyStrength: string;
  specialNotes: string;
  categorySlug: string;
  version: string;
  sectionRef: string;
  status: 'Published';
  sortOrder: number;
  tags: string[];
}

export interface StandalonePeopleSeed {
  id: string;
  code: string;
  name: string;
  homeland: string;
  primaryProduce: string;
  traits: string;
  categorySlug: string;
  version: string;
  sectionRef: string;
  status: 'Published';
  sortOrder: number;
  tags: string[];
}

export function buildLandSeeds(): StandaloneLandSeed[] {
  return INITIAL_LANDS.map((land, idx) => ({
    id: land.id,
    code: land.code || buildLandCode(land.name),
    name: land.name,
    realm: land.realm,
    rulerTitle: land.rulerTitle,
    ownerBenefit: land.ownerBenefit,
    repBenefit: land.repBenefit,
    produces: [...land.produces],
    armyStrength: land.armyStrength,
    specialNotes: land.specialNotes,
    categorySlug: LANDS_PEOPLES_CATEGORY_SLUG,
    version: LANDS_PEOPLES_VERSION,
    sectionRef: LANDS_SECTION_REF,
    status: 'Published',
    sortOrder: idx + 1,
    tags: Array.from(new Set([land.name, land.realm, 'Lands', LANDS_PEOPLES_CATEGORY_SLUG])),
  }));
}

export function buildPeopleSeeds(): StandalonePeopleSeed[] {
  return INITIAL_PEOPLES.map((person, idx) => ({
    id: person.id,
    code: person.code || buildPeopleCode(person.name),
    name: person.name,
    homeland: person.homeland,
    primaryProduce: person.primaryProduce,
    traits: person.traits,
    categorySlug: LANDS_PEOPLES_CATEGORY_SLUG,
    version: LANDS_PEOPLES_VERSION,
    sectionRef: PEOPLES_SECTION_REF,
    status: 'Published',
    sortOrder: idx + 1,
    tags: Array.from(
      new Set([person.name, person.homeland, 'Peoples', LANDS_PEOPLES_CATEGORY_SLUG])
    ),
  }));
}
