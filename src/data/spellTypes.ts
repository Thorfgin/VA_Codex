export type SpellDefinitionGroup =
  | 'spell_casting'
  | 'spell_definition'
  | 'general_definition'
  | 'skill_definition'
  | 'imbue_definition'
  | (string & {});

export interface SpellTypeEntry {
  itemId?: string;
  code?: string;
  status?: 'Draft' | 'Under Review' | 'Approved' | 'Published' | 'Archived';
  definitionGroup?: SpellDefinitionGroup;
  pageSlug?: string;
  id: string;
  name: string;
  nameEn?: string;
  ruleCategory: string;
  summaryNl: string;
  summaryEn: string;
  descriptionNl: string;
  descriptionEn: string;
}

export function buildSpellTypeCode(
  name: string,
  isDeletion = false,
  _ruleCategory?: string
): string {
  const slug = name.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 16);
  return `VA-SPT-${slug}${isDeletion ? '-DEL' : ''}`;
}

export function buildSpellDefinitionCode(
  name: string,
  isDeletion = false,
  ruleCategory?: string
): string {
  const slug = name.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 16);
  const categorySuffix =
    ruleCategory &&
    ruleCategory !== 'Spell Type' &&
    ruleCategory !== 'Spell Range'
      ? `-${ruleCategory.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 6)}`
      : '';
  return `VA-DEF-${slug}${categorySuffix}${isDeletion ? '-DEL' : ''}`;
}

export function buildGeneralDefinitionCode(
  name: string,
  isDeletion = false,
  _ruleCategory?: string
): string {
  const slug = name.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 16);
  return `VA-GENDEF-${slug}${isDeletion ? '-DEL' : ''}`;
}

export function buildImbueDefinitionCode(
  name: string,
  isDeletion = false,
  _ruleCategory?: string
): string {
  const slug = name.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 16);
  return `VA-IMBDEF-${slug}${isDeletion ? '-DEL' : ''}`;
}

export const GENERAL_DEFINITIONS: SpellTypeEntry[] = [];
export const IMBUE_DEFINITIONS: SpellTypeEntry[] = [
  {
    id: 'imbdef-impairment',
    name: 'Impairment*',
    nameEn: 'Impairment*',
    ruleCategory: 'Imbue Category Group',
    summaryNl: 'Omvat: Confuse, Mute, Sleep.',
    summaryEn: 'Includes: Confuse, Mute, Sleep.',
    descriptionNl:
      'Imbue-categoriegroep voor beperkende effecten. Bevat de volgende calls/effecten: Confuse, Mute, Sleep.',
    descriptionEn:
      'Imbue category group for impairment effects. Includes the following calls/effects: Confuse, Mute, Sleep.',
  },
  {
    id: 'imbdef-mind-affecting',
    name: 'Mind affecting*',
    nameEn: 'Mind affecting*',
    ruleCategory: 'Imbue Category Group',
    summaryNl:
      'Omvat: Command, Confuse, Fascinate, Fear, Incite Aggression, Sleep, Force Truth.',
    summaryEn:
      'Includes: Command, Confuse, Fascinate, Fear, Incite Aggression, Sleep, Force Truth.',
    descriptionNl:
      'Imbue-categoriegroep voor geestbeïnvloedende effecten. Bevat de volgende calls/effecten: Command, Confuse, Fascinate, Fear, Incite Aggression, Sleep, Force Truth.',
    descriptionEn:
      'Imbue category group for mind-affecting effects. Includes the following calls/effects: Command, Confuse, Fascinate, Fear, Incite Aggression, Sleep, Force Truth.',
  },
  {
    id: 'imbdef-harden',
    name: 'Harden*',
    nameEn: 'Harden*',
    ruleCategory: 'Imbue Category Group',
    summaryNl: 'Omvat: Shatter, Paralyze, Freeze.',
    summaryEn: 'Includes: Shatter, Paralyze, Freeze.',
    descriptionNl:
      'Imbue-categoriegroep voor verhardings- en breekweerstanden. Bevat de volgende calls/effecten: Shatter, Paralyze, Freeze.',
    descriptionEn:
      'Imbue category group for hardening and break resistances. Includes the following calls/effects: Shatter, Paralyze, Freeze.',
  },
  {
    id: 'imbdef-freedom-of-movement',
    name: 'Freedom of movement*',
    nameEn: 'Freedom of movement*',
    ruleCategory: 'Imbue Category Group',
    summaryNl: 'Omvat: Paralyze, Slow, Freeze, Strike.',
    summaryEn: 'Includes: Paralyze, Slow, Freeze, Strike.',
    descriptionNl:
      'Imbue-categoriegroep voor bewegingsvrijheid. Bevat de volgende calls/effecten: Paralyze, Slow, Freeze, Strike.',
    descriptionEn:
      'Imbue category group for freedom of movement. Includes the following calls/effects: Paralyze, Slow, Freeze, Strike.',
  },
];

/**
 * General Spell Casting rules (Spell Casting subcategory).
 */
export const SPELL_TYPES: SpellTypeEntry[] = [
  {
    id: 'spell-casting-same-effect-highest',
    name: 'Zelfde effect = alleen de grootste telt',
    nameEn: 'Same effect = only the highest counts',
    ruleCategory: 'General',
    summaryNl: 'Bij meerdere gelijke effecten telt alleen de sterkste; verschillende effecten werken tegelijk.',
    summaryEn: 'When multiple identical effects apply, only the strongest counts; distinct effects work simultaneously.',
    descriptionNl:
      'Voor alle spreuken en effecten geldt dat als er meerdere spreuken of effecten zijn die hetzelfde effect hebben dan alleen de grootste telt.\n\nDus als je +1 hitpoint van een item krijgt en er wordt een +3 hitpoint spreuk op je gedaan dan telt alleen de +3 hitpoints. Zodra de duratie van het +3 hitpoints effect is verlopen dan geldt de +1 hitpoint weer.\n\nAls je bijvoorbeeld een spreuk krijgt die +1 hitpoint geeft en een spreuk die +1 armour geeft dan werken beide spreuken tegelijk, omdat zij iets anders beïnvloeden.\n\nLet op: Hitpoints is een OC term. Als je wilt voorkomen dat je een spreuk cast op iemand die al een sterker effect heeft kun je dit IC vragen op bijvoorbeeld de volgende manier: “Wordt je lichaam al magisch beschermd?” of “Is je pantser al magisch versterkt?”. Een antwoord in de trant van “Jawel, maar zwakjes dus als je een krachtigere spreuk hebt dan graag.” is een volledig acceptabel antwoord.',
    descriptionEn:
      'For all spells and effects, when multiple spells or effects provide the same effect, only the largest one counts.\n\nFor example, if you receive +1 hitpoint from an item and a +3 hitpoint spell is cast on you, only the +3 hitpoints applies. Once the duration of the +3 hitpoint effect expires, the +1 hitpoint applies again.\n\nIf, for example, you receive a spell granting +1 hitpoint and a spell granting +1 armour, both spells work simultaneously because they affect different stats.\n\nNote: Hitpoints is an OC term. If you want to avoid casting a spell on someone who already has a stronger effect, you can ask IC in a way such as: “Is your body already magically protected?” or “Is your armour already magically reinforced?”. A reply along the lines of “Yes, though only weakly, so if you have a stronger spell I would gladly take it.” is completely acceptable.',
  },
  {
    id: 'spell-casting-rule-and-exception',
    name: 'Regel en Uitzondering',
    nameEn: 'Rule and Exception',
    ruleCategory: 'General',
    summaryNl: 'Specifieke spreuktekst overtreft algemene regels; incantaties hoor je IC, calls zijn OOC.',
    summaryEn: 'Specific spell text overrides general rules; incantations are heard IC, calls are OOC.',
    descriptionNl:
      'Voor alle spreuken (en effecten) geldt: Als er een algemene regel is waar staat dat iets wel of niet mogelijk is en bij de spreuk staat dat het juist niet of juist wel mogelijk is, dan overtreft de tekst bij de spreuk voor dat specifieke geval de algemene regel.\n\nSpreuken hoor je, calls niet. Alle calls die worden geroepen voor een spreuk/effect (zoals PARALYZE, STRIKE en FATAL) zijn Tijd-Uit calls en hoor je binnen het spel niet. De incantaties van spreuken hoor je binnen het spel wel.',
    descriptionEn:
      'For all spells (and effects): If a general rule states that something is or is not possible, and the specific spell states the opposite, then the spell’s text overrides the general rule for that specific case.\n\nYou hear spells, not calls. All calls shouted for a spell/effect (such as PARALYZE, STRIKE, and FATAL) are Time-Out calls and are not heard in-character. Spell incantations, however, are heard in-character.',
  },
  {
    id: 'spell-casting-two-hands',
    name: 'Twee handen voor spreuken',
    nameEn: 'Two hands for spells',
    ruleCategory: 'General',
    summaryNl: 'Casten vereist beide handen (tenzij Ambidextrie); wapens en schilden zijn geen focus.',
    summaryEn: 'Casting requires both hands (unless Ambidexterity); weapons and shields cannot be foci.',
    descriptionNl:
      'Wanneer een spreuk gedaan wordt dienen beide handen gebruikt te worden om de spreuk te casten, tenzij de spreukgebruiker de vaardigheid AMBIDEXTRIE heeft; zie voor verdere uitleg het VAARDIGHEDENBOEKJE. Dit mag gedaan worden met 2 vrije handen of met bijvoorbeeld een focus object in een hand (een wand, heilig symbool, boek, etc). Wapens en schilden mogen geen focus object zijn.',
    descriptionEn:
      'When casting a spell, both hands must be used unless the spellcaster has the AMBIDEXTERITY skill; see the Skills Booklet for further details. This may be done with two free hands or with a focus object in one hand (such as a wand, holy symbol, book, etc.). Weapons and shields may not be used as focus objects.',
  },
  {
    id: 'spell-casting-spells-and-armour',
    name: 'Spreuken en pantser',
    nameEn: 'Spells and armour',
    ruleCategory: 'General',
    summaryNl: 'Spreuken uit vaardigheden vallen onder de pantserregels van Spreuken in bepantsering.',
    summaryEn: 'Spells gained from skills follow the armour limits under Spells in Armour.',
    descriptionNl:
      'Spreuken die je verkrijgt uit vaardigheden (niet die uit scrolls of imbues) zijn onderhevig aan de regels genoemd bij de vaardigheid “Spreuken in bepantsering”. Zie die vaardigheid voor meer details over welke spreuken je kunt gebruiken als je pantser draagt.',
    descriptionEn:
      'Spells gained from skills (not those from scrolls or imbues) are subject to the rules listed under the “Spells in Armour” skill. See that skill for more details on which spells you can cast while wearing armour.',
  },
  {
    id: 'spell-casting-healing-extra-hp-ap',
    name: 'Genezing van Extra Hitpoints en reparatie van Extra Armourpoints',
    nameEn: 'Healing Extra Hitpoints and repairing Extra Armourpoints',
    ruleCategory: 'General',
    summaryNl: 'Normale HP/AP worden eerst hersteld; reparatie of genezing verlengt nooit de duur.',
    summaryEn: 'Normal HP/AP are restored first; healing or repair never extends the spell duration.',
    descriptionNl:
      'Zowel schade op normale hitpoints als extra hitpoints zijn te genezen tenzij anders vermeld. Als eerste wordt altijd schade op de normale hitpoints genezen. Daarna pas schade op eventuele extra hitpoints. Bij armourpoints werkt dit hetzelfde.\n\nVan extra hitpoints of armourpoints wordt bij genezing of reparatie tijdsduur niet verlengd. Extra hitpoints en armourpoints verdwijnen zodra de spreuk of het effect dat deze veroorzaakt afloopt.\n\nSommige spreuken en effecten die extra hitpoints of armourpoints geven vermelden dat deze niet genezen of gerepareerd kunnen worden. Deze extra punten verdwijnen dan direct zodra ze er af geslagen zijn.',
    descriptionEn:
      'Damage to both normal hitpoints and extra hitpoints can be healed unless stated otherwise. Damage to normal hitpoints is always healed first, followed by damage to any extra hitpoints. Armourpoints work the same way.\n\nHealing or repairing extra hitpoints or armourpoints does not extend their duration. Extra hitpoints and armourpoints disappear as soon as the spell or effect granting them expires.\n\nSome spells and effects that grant extra hitpoints or armourpoints state that they cannot be healed or repaired. In those cases, the extra points disappear immediately once knocked off.',
  },
  {
    id: 'spell-casting-interrupting-incantations',
    name: 'Onderbreken van Incantaties',
    nameEn: 'Interrupting Incantations',
    ruleCategory: 'General',
    summaryNl: 'Een krachtige klap tijdens het casten onderbreekt de spreuk en verbruikt de mana.',
    summaryEn: 'A forceful hit while casting interrupts the spell and consumes the mana.',
    descriptionNl:
      'Let op! Een spreuk wordt onderbroken op het moment dat de spreukengebruiker met kracht geraakt wordt terwijl die de incantatie nog aan het uitspreken is! Als een spreuk onderbroken wordt, wordt de mana verbruikt! Ook als de spreukengebruiker immuun is voor de betreffende schade, wordt de spreuk onderbroken.',
    descriptionEn:
      'Note! A spell is interrupted the moment the spellcaster is struck forcefully while still reciting the incantation! When a spell is interrupted, the mana is consumed! Even if the spellcaster is immune to the damage in question, the spell is still interrupted.',
  },
  {
    id: 'spell-casting-willing-recipients',
    name: 'Gewillige ontvangers',
    nameEn: 'Willing recipients',
    ruleCategory: 'General',
    summaryNl: 'Alleen effectief als het doelwit toestemt; ongedwongen gewillig sluit dwang uit.',
    summaryEn: 'Only works if the target consents; unforced willing excludes coercion.',
    descriptionNl:
      'Sommige spreuken werken alleen op gewillige ontvangers. Dit betekent dat de spreuk niks doet en genegeerd mag worden als deze gecast wordt op een personage dat wilt dat deze spreuk niks doet.\n\nJe kunt een personage bijvoorbeeld met command, dominate of door te dreigen met iets echter wel “overhalen” om gewillig te zijn, maar je kunt niet liegen over het effect van de spreuk want dat heeft het ontvangende personage door en dan kan deze alsnog kiezen om de spreuk tegen te gaan.\n\nAls er staat dat een spreuk alleen werkt op “ongedwongen gewillige” personages dan werken dat soort methodes niet.',
    descriptionEn:
      'Some spells only work on willing recipients. This means the spell does nothing and may be ignored if cast on a character who does not want the spell to take effect.\n\nYou can, however, “convince” a character to be willing using effects such as command, dominate, or threats—though you cannot lie about the spell’s effect, as the recipient senses it and may still choose to resist the spell.\n\nIf a spell states that it only works on “unforced willing” characters, those methods do not work.',
  },
  {
    id: 'spell-casting-incantation',
    name: 'Incantatie',
    nameEn: 'Incantation',
    ruleCategory: 'General',
    summaryNl: 'Elke spreuk/techniek heeft een duidelijke IC incantatie; aanpassen kan in overleg met spelleiding.',
    summaryEn: 'Every spell/technique has a clear IC incantation; personalizing requires referee approval.',
    descriptionNl:
      'Elke spreuk en techniek heeft een “incantatie”. Enkele woorden die je personage IC zegt om de energie op te wekken en uit te geven. Deze incantatie horen andere personages ook IC en moet luid, duidelijk en volledig uitgesproken worden. De priesterspreuken hebben een “In the name of…” gedeelte van de incantatie. Dit verwijst naar de spirituele entiteit die je de energie schenkt om deze spreuk te casten. Je mag zelf beslissen welke naam je hier gebruikt. Het is mogelijk om sommige incantaties te personificeren in overleg met spelleiding. Spelleiding is eerder geneigd om je persoonlijke incantatie goed te keuren als deze voldoet aan de volgende richtlijnen:\n\n- Alleen het eerste gedeelte van de incantatie verandert (het gedeelte voor de komma). Hier zijn uitzonderingen in overleg met spelleiding.\n- Het moet uit het begin van je incantatie nog steeds duidelijk zijn dat je begint met een spreuk casten.\n- De incantatie moet evenveel of meer lettergrepen zijn dan het origineel.\n- Het mag niet de suggestie wekken dat een elementaire spreuk iets spiritueels is en andersom, tenzij het een Necromantie, Demonologie, of Druïde spreuk is. Hiervan mag expliciet wel die suggestie gewekt worden. Dus deze spreuken mogen ook gecast worden met “In the name of…”.',
    descriptionEn:
      'Every spell and technique has an “incantation”—a few words your character speaks IC to gather and release energy. Other characters also hear this incantation IC, and it must be spoken loudly, clearly, and in full. Priest spells include an “In the name of…” portion referring to the spiritual entity granting you the energy to cast the spell; you may choose which name to use here. It is possible to personalize certain incantations in consultation with the referees. Referees are more likely to approve a personal incantation if it meets the following guidelines:\n\n- Only the first part of the incantation changes (the part before the comma). Exceptions may be made in consultation with the referees.\n- It must still be clear from the beginning of your incantation that you are starting to cast a spell.\n- The incantation must contain at least as many syllables as the original.\n- It must not suggest that an elemental spell is spiritual or vice versa, unless it is a Necromancy, Demonology, or Druid spell. Those spells may explicitly suggest a spiritual source and may therefore also be cast using “In the name of…”.',
  },
  {
    id: 'spell-casting-level-mana-cost',
    name: 'Level/Mana kosten',
    nameEn: 'Level/Mana cost',
    ruleCategory: 'General',
    summaryNl: 'Het level van een spreuk is gelijk aan de bestede mana (maximaal 5 mana per keer).',
    summaryEn: 'A spell’s level equals the mana spent on it (maximum 5 mana per cast).',
    descriptionNl:
      'Voor alle spreuken geldt dat het level van een spreuk gelijk is aan de hoeveelheid mana die eraan gespendeerd wordt. Bij een dergelijke spreuk kan er maximaal 5 mana per keer door de spreukgebruiker gespendeerd worden. Dit betekent ook dat als een spreukengebruiker 3 mana aan een dergelijke spreuk spendeert, dat deze spreuk in dit geval een level 3 spreuk betreft.',
    descriptionEn:
      'For all spells, the level of a spell equals the amount of mana spent on it. Up to a maximum of 5 mana may be spent per cast by the spellcaster. This also means that if a spellcaster spends 3 mana on such a spell, that casting counts as a level 3 spell.',
  },
  {
    id: 'spell-casting-longer-incantation-time',
    name: 'Spreuken met een Langere Incantatie Tijd',
    nameEn: 'Spells with a Longer Incantation Time',
    ruleCategory: 'General',
    summaryNl: 'Bij langere incantatietijd blijft de caster herhalen of ceremonieel casten en geconcentreerd.',
    summaryEn: 'Extended cast times require repeating the incantation or a ceremony while staying focused.',
    descriptionNl:
      'Alle spreuken hebben een incantatie. In de meeste gevallen duurt het even lang om een spreuk uit te voeren als het duurt om de incantatie uit te spreken. Er zijn echter uitzonderingen – deze spreuken hebben dan een langere incantatietijd, waardoor het langer duurt voor deze spreuken voltooid zijn en het bijbehorende effect optreedt. Deze afwijkende incantatietijd wordt in dat geval onder aan de spreuk genoemd. Voor deze spreuken geldt dat de incantatie herhaald moet worden tijdens deze incantatietijd of dat er een kleine ceremonie uitgevoerd moet worden die begint en eindigt met deze incantatie. Als een aanrakingspreuk een incantatietijd heeft dan moet de ontvanger gedurende de gehele incantatietijd aangeraakt worden en moet de caster blijven concentreren op de spreuk (en dan dus geen andere handelingen of spreuken doen naast de ceremonie die nodig is voor de spreuk).',
    descriptionEn:
      'All spells have an incantation. In most cases, a spell takes as long to cast as it takes to speak its incantation. However, there are exceptions—these spells have a longer incantation time, meaning they take longer to complete before the effect occurs. When this applies, the extended incantation time is listed at the bottom of the spell. For these spells, the incantation must be repeated throughout the incantation time, or a brief ceremony must be performed that begins and ends with the incantation. If a touch spell has an extended incantation time, the recipient must be touched for the entire duration of the incantation time and the caster must remain concentrated on the spell (performing no other actions or spells aside from the ceremony required for the spell).',
  },
];

/**
 * Spell Type definitions (Definitions subcategory).
 */
export const SPELL_DEFINITIONS: SpellTypeEntry[] = [
  {
    id: 'def-spell-type-enchantment',
    name: 'Enchantment',
    ruleCategory: 'Spell Type',
    summaryNl: 'Spreuk met vaste duur; te beëindigen met Break Enchantment en niet stapelbaar.',
    summaryEn: 'Timed spell ended by Break Enchantment; duplicate casts replace rather than stack.',
    descriptionNl:
      'Dit is een spreuk met een bepaalde duur, die door een BREAK ENCHANTMENT spreuk beëindigd kan worden. Anders blijft de spreuk effect houden totdat de duur, zoals deze bij de spreuk vermeld is, verlopen is. Wanneer dezelfde enchantment op hetzelfde doel wordt uitgevoerd zal het effect van de nieuwe spreuk de oude vervangen. Effecten van enchantments worden bij een tweede spreuk dus niet dubbel geteld.',
    descriptionEn:
      'This is a spell with a set duration that can be ended by a BREAK ENCHANTMENT spell. Otherwise, the spell remains in effect until the duration listed on the spell expires. When the same enchantment is cast on the same target, the effect of the new spell replaces the old one. Effects of enchantments therefore do not stack when cast a second time.',
  },
  {
    id: 'def-spell-type-concentratie',
    name: 'Concentratie',
    nameEn: 'Concentration',
    ruleCategory: 'Spell Type',
    summaryNl: 'Blijft actief zolang de gebruiker geconcentreerd blijft herhalen zonder afleiding.',
    summaryEn: 'Active while continuously concentrating; broken by forceful hits.',
    descriptionNl:
      'De spreukengebruiker moet rustig en op de spreuk geconcentreerd zijn, en het deel van de incantatie blijven herhalen zoals bij de spreuk omschreven staat. Die kan niet rennen, vechten, converseren en mag niet op andere wijze afgeleid zijn. Die mag echter wel een eenvoudige vraag beantwoorden met een simpel, éénwoordig antwoord. Een concentratiespreuk blijft effectief zolang de spreukengebruiker de concentratie duidelijk vast blijft houden. De concentratie kan niet langer vastgehouden worden dan de maximale duur van de spreuk. Indien de spreukengebruiker met kracht geraakt wordt, wordt de concentratie verbroken. Ook als de spreukengebruiker immuun is voor de schade van de klap of spreuk wordt de concentratie verbroken.',
    descriptionEn:
      'The spellcaster must remain calm and focused on the spell, continuously repeating the portion of the incantation specified by the spell. They cannot run, fight, hold a conversation, or be distracted in any other way. However, they may answer a simple question with a brief, one-word reply. A concentration spell remains effective for as long as the caster clearly maintains concentration, up to the maximum duration of the spell. If the caster is struck forcefully, concentration is broken—even if the caster is immune to the damage from the blow or spell.',
  },
  {
    id: 'def-spell-type-direct',
    name: 'Direct',
    ruleCategory: 'Spell Type',
    summaryNl: 'Effect treedt direct in na het voltooien van de incantatie.',
    summaryEn: 'Effect triggers immediately upon finishing the incantation.',
    descriptionNl:
      'Dit is een spreuk waarvan het effect meteen na het voltooien van de incantatie wordt gerealiseerd. Binnen deze groep spreuken is er ook een aantal, vooral genezingsspreuken, dat een verlengde incantatie tijd kent.',
    descriptionEn:
      'This is a spell whose effect takes place immediately upon completing the incantation. Within this group of spells, there are also several—especially healing spells—that have an extended incantation time.',
  },
  {
    id: 'def-spell-type-geestbeinvloedend',
    name: 'Geestbeïnvloedend',
    nameEn: 'Mind-affecting',
    ruleCategory: 'Spell Type',
    summaryNl: 'Beïnvloedt de geest; eindigt wanneer het doelwit schade krijgt van iemand anders.',
    summaryEn: 'Affects the mind; ends when the target takes damage from someone else.',
    descriptionNl:
      'Dit is een spreuk die de geest beïnvloedt. Die zal niet werken tegen personen die immuun zijn voor geestbeïnvloedende spreuken en effecten, bijvoorbeeld omdat zij zichzelf hiertegen beschermd hebben met magie. Geestbeïnvloedende effecten eindigen wanneer de ontvanger door iemand anders schade krijgt.',
    descriptionEn:
      'This is a spell that affects the mind. It will not work against individuals who are immune to mind-affecting spells and effects, for example because they have protected themselves with magic. Mind-affecting effects end when the recipient takes damage from someone else.',
  },
  {
    id: 'def-spell-type-invite',
    name: 'Invite',
    ruleCategory: 'Spell Type',
    summaryNl: 'Laat een andere entiteit tijdelijk het lichaam binnengaan; eindigt door Break Minor Possession.',
    summaryEn: 'Allows another entity into the character’s body; ended by Break Minor Possession.',
    descriptionNl:
      'Dit is een spreuk waarmee een andere entiteit het lichaam van het personage binnen gaat. Deze entiteit zal een zekere invloed hebben op de vaardigheden en persoonlijkheid van het personage. De details hiervan zijn te lezen bij de specifieke spreuk. Het lichaam wordt niet volledig bestuurd door deze entiteit, dus als een entiteit niet perfect geroleplayed wordt volgens de lore dan is dat simpelweg de invloed van het personage dat doorschijnt. Deze spreuken eindigen altijd als iemand een “break minor possession” spreuk cast.',
    descriptionEn:
      'This is a spell that allows another entity to enter the character’s body. This entity will exert a certain influence over the character’s skills and personality, as detailed in the specific spell. The body is not completely controlled by this entity, so if an entity is not roleplayed strictly according to the lore, that is simply the character’s own influence shining through. These spells always end when someone casts a “break minor possession” spell.',
  },
  {
    id: 'def-spell-range-zelf',
    name: 'Zelf',
    nameEn: 'Self',
    ruleCategory: 'Spell Range',
    summaryNl: 'Kan alleen op de spreukengebruiker zelf worden gedaan, niet op anderen.',
    summaryEn: 'Can only be cast on the spellcaster themselves, not on others.',
    descriptionNl:
      'De spreukengebruiker kan de spreuk alleen op zichzelf en niet op anderen doen.',
    descriptionEn:
      'The spellcaster can only cast the spell on themselves and not on others.',
  },
  {
    id: 'def-spell-range-aanraking',
    name: 'Aanraking',
    nameEn: 'Touch',
    ruleCategory: 'Spell Range',
    summaryNl: 'Vereist aanraking met de handen; mag op zichzelf als aan de voorwaarden wordt voldaan.',
    summaryEn: 'Requires touching the target by hand; may target self if requirements are met.',
    descriptionNl:
      'De spreukengebruiker moet het doel waar die de spreuk op wil doen aanraken. Het is mogelijk dat een spreukengebruiker deze spreuk op zichzelf doet; die moet dan wel aan de voorwaarden voldoen van de spreuk. Bijvoorbeeld IMBUE STRIKE kent afstand “Aanraking” maar kan niet op “Zelf” gedaan worden, want de spreukengebruiker is geen wapen. Aanraking gebeurt altijd met de handen.',
    descriptionEn:
      'The spellcaster must touch the target they want to cast the spell on. It is possible for a spellcaster to cast this spell on themselves, provided they meet the spell’s requirements. For example, IMBUE STRIKE has a range of “Touch” but cannot be cast on “Self”, because the spellcaster is not a weapon. Touching is always done with the hands.',
  },
  {
    id: 'def-spell-range-5-meter',
    name: '5 meter',
    nameEn: '5 metres',
    ruleCategory: 'Spell Range',
    summaryNl: 'Doelwit binnen 5 meter en moet incantatie horen; mag op zichzelf indien geldig.',
    summaryEn: 'Target within 5 metres and able to hear the incantation; may target self if valid.',
    descriptionNl:
      'Het doel van de spreuk moet zich binnen 5 meter van de spreukengebruiker bevinden. Zorg ervoor dat de ontvanger van de spreuk de incantatie kan horen. Net als bij “Aanraking” is het mogelijk dat een spreukengebruiker zichzelf kiest als ontvanger van de spreuk, en net als bij “Aanraking” moet dan wel aan de voorwaarden van de spreuk voldaan worden. Een spreukengebruiker kan bijvoorbeeld FEAR op zichzelf doen, want die spreuk werkt op personen. De spreuk SHATTER kan echter niet, want de spreukengebruiker is geen voorwerp.',
    descriptionEn:
      'The target of the spell must be within 5 metres of the spellcaster. Make sure the recipient of the spell can hear the incantation. Just as with “Touch”, a spellcaster may choose themselves as the recipient of the spell, and just as with “Touch”, the spell’s requirements must still be met. For example, a spellcaster can cast FEAR on themselves because that spell works on persons. The spell SHATTER, however, cannot be cast on themselves because the spellcaster is not an object.',
  },
  {
    id: 'def-spell-duration-direct',
    name: 'Direct',
    ruleCategory: 'Spell Duration',
    summaryNl: 'Directe spreuken hebben geen duur, omdat ze direct effect hebben.',
    summaryEn: 'Direct spells have no duration because their effect occurs immediately.',
    descriptionNl:
      'Directe spreuken hebben geen duur, omdat ze direct effect hebben.',
    descriptionEn:
      'Direct spells have no duration, because they take effect immediately.',
  },
  {
    id: 'def-spell-duration-concentratie',
    name: 'Concentratie',
    nameEn: 'Concentration',
    ruleCategory: 'Spell Duration',
    summaryNl: 'Duurt zolang de gebruiker zich concentreert, tot een specifieke maximale duur.',
    summaryEn: 'Lasts while the caster maintains concentration, up to a specific maximum duration.',
    descriptionNl:
      'Concentratiespreuken duren zolang de spreukengebruiker zich concentreert – maar hebben ook een specifieke, maximale duur.',
    descriptionEn:
      'Concentration spells last for as long as the spellcaster maintains concentration—but also have a specific maximum duration.',
  },
  {
    id: 'def-spell-duration-fixed-or-use',
    name: 'Vaste duur of tot gebruik',
    nameEn: 'Fixed duration or until used',
    ruleCategory: 'Spell Duration',
    summaryNl: 'Heeft een vaste tijd of tot een dagmoment; extra voorwaarden eindigen zodra één is bereikt.',
    summaryEn: 'Set duration or until a time of day; extra conditions end as soon as whichever occurs first.',
    descriptionNl:
      'De spreuk heeft een specifieke duur in tijd (seconden/minuten/uren) of tot een moment van de dag (zonsopkomst, zonsondergang).\n\nSommige spreuken hebben ook extra voorwaarden over hun duratie; bijvoorbeeld de eerstvolgende vijf slagen met een wapen. In dergelijk geval duurt de spreuk tot wat het eerste gebeurt; het verstrijken van de tijd of het uitvoeren van alle vijf de slagen.',
    descriptionEn:
      'The spell has a specific duration in time (seconds/minutes/hours) or lasts until a time of day (sunrise, sunset).\n\nSome spells also have additional conditions governing their duration—for example, the next five strikes with a weapon. In such a case, the spell lasts until whichever happens first: the time expires or all five strikes are performed.',
  },
];
