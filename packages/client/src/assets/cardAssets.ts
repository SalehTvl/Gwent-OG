import type { CardAbility, CombatRow, FactionId, WeatherEffect } from '@gwent/shared';

/** Maps every CardDefinition.id in @gwent/shared to its exact Witcher 3 filename (without .jpg) */
export const CARD_ART_MAP: Record<string, string> = {
  // Specials & Weather
  weather_frost: 'weather_frost',
  weather_fog: 'weather_fog',
  weather_rain: 'weather_rain',
  weather_clear: 'weather_clear',
  weather_storm: 'weather_storm',
  special_horn: 'special_horn',
  special_decoy: 'special_decoy',
  special_scorch: 'special_scorch',
  special_mardroeme: 'special_mardroeme',

  // Neutrals
  neutral_geralt: 'neutral_geralt',
  neutral_ciri: 'neutral_ciri',
  neutral_yennefer: 'neutral_yennefer',
  neutral_triss: 'neutral_triss',
  neutral_mysterious_elf: 'neutral_mysterious_elf',
  neutral_villen: 'neutral_villen',
  neutral_vesemir: 'neutral_vesemir',
  neutral_olgierd: 'neutral_olgierd',
  neutral_zoltan: 'neutral_zoltan',
  neutral_emiel: 'neutral_emiel',
  neutral_dandelion: 'neutral_dandelion',
  neutral_gaunter: 'neutral_gaunter_odimm',
  neutral_gaunter_darkness: 'neutral_gaunter_odimm_darkness',
  neutral_cow: 'neutral_cow',
  token_chort: 'neutral_chort',

  // Northern Realms
  nr_vernon_roche: 'realms_vernon',
  nr_john_natalis: 'realms_natalis',
  nr_esterad_thyssen: 'realms_esterad',
  nr_philippa: 'realms_philippa',
  nr_catapult: 'realms_catapult_1',
  nr_trebuchet: 'realms_trebuchet',
  nr_ballista: 'realms_ballista',
  nr_siege_tower: 'realms_siege_tower',
  nr_dethmold: 'realms_dethmold',
  nr_crinfrid: 'realms_crinfrid',
  nr_dun_banner_medic: 'realms_banner_nurse',
  nr_ves: 'realms_ves',
  nr_siegfried: 'realms_siegfried',
  nr_keira: 'realms_keira',
  nr_sile: 'realms_sheala',
  nr_stennis: 'realms_stennis',
  nr_dijkstra: 'realms_dijkstra',
  nr_blue_stripes: 'realms_blue_stripes',
  nr_sheldon: 'realms_sheldon',
  nr_yarpen: 'realms_yarpen',
  nr_thaler: 'realms_thaler',
  nr_kaedweni_siege: 'realms_kaedwen_siege',
  nr_poor_infantry: 'realms_poor_infantry',
  nr_redanian: 'realms_redania',

  // Nilfgaardian Empire
  ng_letho: 'nilfgaard_letho',
  ng_menno: 'nilfgaard_menno',
  ng_morvran: 'nilfgaard_moorvran',
  ng_tibor: 'nilfgaard_tibor',
  ng_black_archer: 'nilfgaard_black_archer',
  ng_heavy_fire_scorpion: 'nilfgaard_heavy_zerri',
  ng_stefan_skellen: 'nilfgaard_stefan',
  ng_shilard: 'nilfgaard_shilard',
  ng_assire: 'nilfgaard_assire',
  ng_fringilla: 'nilfgaard_fringilla',
  ng_cahir: 'nilfgaard_cahir',
  ng_siege_engineer: 'nilfgaard_siege_engineer',
  ng_young_emissary: 'nilfgaard_young_emissary',
  ng_fire_scorpion: 'nilfgaard_zerri',
  ng_vattier: 'nilfgaard_vattier',
  ng_cynthia: 'nilfgaard_cynthia',
  ng_impera_brigade: 'nilfgaard_imperal_brigade',
  ng_nauzicaa: 'nilfgaard_nauzicaa_2',
  ng_etolian_archer: 'nilfgaard_archer_support',
  ng_siege_technician: 'nilfgaard_siege_support',

  // Monsters
  mo_draug: 'monsters_draug',
  mo_imlerith: 'monsters_imlerith',
  mo_leshen: 'monsters_leshen',
  mo_kayran: 'monsters_kayran',
  mo_toad: 'monsters_toad',
  mo_fiend: 'monsters_fiend',
  mo_fire_elemental: 'monsters_fire_elemental',
  mo_earth_elemental: 'monsters_earth_elemental',
  mo_crone_brewess: 'monsters_witch_velen',
  mo_crone_weavess: 'monsters_witch_velen_1',
  mo_crone_whispess: 'monsters_witch_velen_2',
  mo_arachas_behemoth: 'monsters_arachas_behemoth',
  mo_arachas: 'monsters_arachas',
  mo_vampire_katakan: 'monsters_katakan',
  mo_vampire_bruxa: 'monsters_bruxa',
  mo_vampire_ekimmara: 'monsters_ekkima',
  mo_vampire_fleder: 'monsters_fleder',
  mo_vampire_garkain: 'monsters_garkain',
  mo_ice_giant: 'monsters_frost_giant',
  mo_grave_hag: 'monsters_gravehag',
  mo_gryffin: 'monsters_gryffin',
  mo_werewolf: 'monsters_werewolf',
  mo_nekker: 'monsters_nekker',
  mo_ghoul: 'monsters_ghoul',
  mo_celaeno_harpy: 'monsters_celaeno_harpy',

  // Scoia'tael
  st_eithne: 'scoiatael_eithne',
  st_iorveth: 'scoiatael_iorveth',
  st_isengrim: 'scoiatael_isengrim',
  st_saesenthessis: 'scoiatael_saskia',
  st_milva: 'scoiatael_milva',
  st_schirru: 'scoiatael_schirru',
  st_barclay: 'scoiatael_barclay',
  st_dennis: 'scoiatael_dennis',
  st_dol_scout: 'scoiatael_dol_infantry',
  st_filavandrel: 'scoiatael_filavandrel',
  st_ida: 'scoiatael_ida',
  st_yaevinn: 'scoiatael_yaevinn',
  st_vrihedd_veteran: 'scoiatael_vrihedd_brigade',
  st_mahakam_defender: 'scoiatael_mahakam',
  st_havekar_smuggler: 'scoiatael_havekar_support',
  st_dol_archer: 'scoiatael_dol_archer',
  st_dwarven_skirmisher: 'scoiatael_dwarf',
  st_elven_skirmisher: 'scoiatael_elf_skirmisher',
  st_havekar_healer: 'scoiatael_havekar_nurse',

  // Skellige
  sk_cerys: 'skellige_cerys',
  sk_hjalmar: 'skellige_hjalmar',
  sk_ermion: 'skellige_ermion',
  sk_olaf: 'skellige_olaf',
  sk_war_longship: 'skellige_war_longship',
  sk_an_craite_warrior: 'skellige_craite_warrior',
  sk_blueboy_lugos: 'skellige_blueboy',
  sk_madman_lugos: 'skellige_madmad_lugos',
  sk_dimun_pirate: 'skellige_dimun_pirate',
  sk_shield_maiden: 'skellige_shield_maiden',
  sk_light_longship: 'skellige_light_longship',
  sk_berserker: 'skellige_berserker',
  sk_young_berserker: 'skellige_young_berserker',
  token_vidkaarl: 'skellige_vildkaarl',
  token_young_vidkaarl: 'skellige_young_vildkaarl',
  sk_birna_bran: 'skellige_birna',
  sk_draig_bon_dhu: 'skellige_draig',
  sk_holger: 'skellige_holger',
  sk_donar: 'skellige_donar',
  sk_kambi: 'skellige_kambi',
  token_hemdall: 'skellige_hemdall',
};

/** Maps every LeaderDefinition.id in @gwent/shared to its exact Witcher 3 filename */
export const LEADER_ART_MAP: Record<string, string> = {
  // Northern Realms
  foltest_siege_master: 'realms_foltest_silver',
  foltest_lord_commander: 'realms_foltest_bronze',
  foltest_king_of_temeria: 'realms_foltest_copper',
  foltest_steel_forged: 'realms_foltest_gold',

  // Nilfgaardian Empire
  emhyr_imperial_majesty: 'nilfgaard_emhyr_copper',
  emhyr_white_flame: 'nilfgaard_emhyr_silver',
  emhyr_relentless: 'nilfgaard_emhyr_gold',
  emhyr_emperor: 'nilfgaard_emhyr_bronze',

  // Monsters
  eredin_bringer_of_death: 'monsters_eredin_silver',
  eredin_king_of_wild_hunt: 'monsters_eredin_bronze',
  eredin_commander_red_riders: 'monsters_eredin_copper',

  // Scoia'tael
  francesca_beautiful: 'scoiatael_francesca_gold',
  francesca_pureblood: 'scoiatael_francesca_bronze',
  francesca_queen: 'scoiatael_francesca_silver',
  francesca_daisy: 'scoiatael_francesca_copper',

  // Skellige
  crach_an_craite: 'skellige_crach_an_craite',
  king_bran: 'skellige_king_bran',
};

export const FACTION_ASSETS: Record<
  FactionId,
  { shield: string; back: string; banner: string; notif: string }
> = {
  northern_realms: {
    shield: '/img/icons/deck_shield_realms.png',
    back: '/img/icons/deck_back_realms.jpg',
    banner: '/img/lg/faction_realms.jpg',
    notif: '/img/icons/notif_north.png',
  },
  nilfgaard: {
    shield: '/img/icons/deck_shield_nilfgaard.png',
    back: '/img/icons/deck_back_nilfgaard.jpg',
    banner: '/img/lg/faction_nilfgaard.jpg',
    notif: '/img/icons/notif_me_coin.png',
  },
  monsters: {
    shield: '/img/icons/deck_shield_monsters.png',
    back: '/img/icons/deck_back_monsters.jpg',
    banner: '/img/lg/faction_monsters.jpg',
    notif: '/img/icons/notif_monsters.png',
  },
  scoiatael: {
    shield: '/img/icons/deck_shield_scoiatael.png',
    back: '/img/icons/deck_back_scoiatael.jpg',
    banner: '/img/lg/faction_scoiatael.jpg',
    notif: '/img/icons/notif_scoiatael.png',
  },
  skellige: {
    shield: '/img/icons/deck_shield_skellige.png',
    back: '/img/icons/deck_back_skellige.jpg',
    banner: '/img/lg/faction_skellige.jpg',
    notif: '/img/icons/notif_skellige.png',
  },
};

export function getCardLgSrc(cardId: string): string {
  const key = CARD_ART_MAP[cardId] ?? 'neutral_geralt';
  return `/img/lg/${key}.jpg`;
}

export function getCardSmSrc(cardId: string): string {
  const key = CARD_ART_MAP[cardId] ?? 'neutral_geralt';
  return `/img/sm/${key}.jpg`;
}

export function getLeaderLgSrc(leaderId: string): string {
  const key = LEADER_ART_MAP[leaderId] ?? 'realms_foltest_silver';
  return `/img/lg/${key}.jpg`;
}

export function getLeaderSmSrc(leaderId: string): string {
  const key = LEADER_ART_MAP[leaderId] ?? 'realms_foltest_silver';
  return `/img/sm/${key}.jpg`;
}

export function getRowIconSrc(rows: CombatRow[]): string | null {
  if (rows.length === 0) return null;
  if (rows.length > 1) return '/img/icons/card_row_agile.png';
  if (rows[0] === 'melee') return '/img/icons/card_row_close.png';
  if (rows[0] === 'ranged') return '/img/icons/card_row_ranged.png';
  return '/img/icons/card_row_siege.png';
}

export function getAbilityIconSrc(ability?: CardAbility): string | null {
  switch (ability) {
    case 'spy':
      return '/img/icons/card_ability_spy.png';
    case 'medic':
      return '/img/icons/card_ability_medic.png';
    case 'tight_bond':
      return '/img/icons/card_ability_bond.png';
    case 'morale_boost':
      return '/img/icons/card_ability_morale.png';
    case 'muster':
      return '/img/icons/card_ability_muster.png';
    case 'scorch_row':
    case 'scorch_board':
      return '/img/icons/card_ability_scorch.png';
    case 'commanders_horn':
      return '/img/icons/card_ability_horn.png';
    case 'decoy':
      return '/img/icons/card_ability_decoy.png';
    case 'mardroeme':
      return '/img/icons/card_ability_mardroeme.png';
    case 'berserker':
      return '/img/icons/card_ability_berserker.png';
    case 'avenger':
      return '/img/icons/card_ability_avenger.png';
    default:
      return null;
  }
}

export function getPowerBadgeSrc(
  type: 'unit' | 'special' | 'weather',
  isHero: boolean,
  ability?: CardAbility,
  weather?: WeatherEffect,
): string {
  if (type === 'unit') {
    return isHero ? '/img/icons/power_hero.png' : '/img/icons/power_normal.png';
  }
  if (type === 'weather') {
    if (weather === 'frost') return '/img/icons/power_frost.png';
    if (weather === 'fog') return '/img/icons/power_fog.png';
    if (weather === 'rain') return '/img/icons/power_rain.png';
    if (weather === 'storm') return '/img/icons/power_storm.png';
    return '/img/icons/power_clear.png';
  }
  if (ability === 'commanders_horn') return '/img/icons/power_horn.png';
  if (ability === 'decoy') return '/img/icons/power_decoy.png';
  if (ability === 'scorch_board') return '/img/icons/power_scorch.png';
  if (ability === 'mardroeme') return '/img/icons/power_mardroeme.png';
  return '/img/icons/power_normal.png';
}
