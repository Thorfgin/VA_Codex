import { ImbueInscription } from '../types';

export type ImbueTypeOption = ImbueInscription['type'];

export function slugifyImbueName(name: string): string {
  const parenMatch = name.match(/^(.+?)\s*\(([^)]+)\)\s*$/);
  if (parenMatch) {
    const mainSlug = parenMatch[1]
      .replace(/[^A-Za-z0-9]/g, '')
      .toUpperCase()
      .slice(0, 12);
    const detailSlug = parenMatch[2]
      .replace(/[^A-Za-z0-9]/g, '')
      .toUpperCase()
      .slice(0, 10);
    return `${mainSlug || 'IMBUE'}-${detailSlug || 'VAR'}`;
  }
  return name.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 16) || 'CUSTOM';
}

export function buildImbueCode(
  name: string,
  options: { isCustom?: boolean; isNew?: boolean } = {}
): string {
  const slug = slugifyImbueName(name);
  if (options.isCustom) {
    return `VA-IMB-CUST-${slug}`;
  }
  if (options.isNew) {
    return `VA-IMB-NEW-${slug}`;
  }
  return `VA-IMB-${slug}`;
}

export function formatImbueProposalContent(params: {
  name: string;
  nameEn?: string;
  type: ImbueTypeOption;
  costText: string;
  effectNl: string;
  effectEn: string;
  requirementsNl: string;
  requirementsEn: string;
  isCustom?: boolean;
  callLabel?: string | null;
  categoryGroupLabel?: string | null;
}): { contentNl: string; contentEn: string } {
  const {
    name,
    nameEn,
    type,
    costText,
    effectNl,
    effectEn,
    requirementsNl,
    requirementsEn,
    isCustom,
    callLabel,
    categoryGroupLabel,
  } = params;

  const headerNl = [
    `${isCustom ? 'Custom Inscriptie' : 'Inscriptie'}: ${name}`,
    `Type: ${type}`,
    `Imbue-kosten: ${costText}`,
    ...(callLabel ? [`Call: ${callLabel}`] : []),
    ...(categoryGroupLabel ? [`Categoriegroep: ${categoryGroupLabel}`] : []),
  ].join('\n');

  const headerEn = [
    `${isCustom ? 'Custom Inscription' : 'Inscription'}: ${nameEn?.trim() || name}`,
    `Type: ${type}`,
    `Imbue cost: ${costText}`,
    ...(callLabel ? [`Call: ${callLabel}`] : []),
    ...(categoryGroupLabel ? [`Category Group: ${categoryGroupLabel}`] : []),
  ].join('\n');

  const contentNl = `${headerNl}\n\nEffect:\n${effectNl.trim()}\n\nVereisten:\n${
    requirementsNl.trim() || 'Geen specifieke vereisten opgegeven.'
  }`;

  const contentEn = `${headerEn}\n\nEffect:\n${
    effectEn.trim() || effectNl.trim()
  }\n\nRequirements:\n${
    requirementsEn.trim() || requirementsNl.trim() || 'No specific requirements listed.'
  }`;

  return { contentNl, contentEn };
}
