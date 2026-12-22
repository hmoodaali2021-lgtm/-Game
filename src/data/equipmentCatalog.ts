import tankImg from '../assets/images/weapon_tank_1797680502883.jpg';
import armorImg from '../assets/images/weapon_armor_1797680518010.jpg';
import artilleryImg from '../assets/images/weapon_artillery_1797680504264.jpg';
import airDefenseImg from '../assets/images/weapon_air_defense_1797680502812.jpg';
import fighterImg from '../assets/images/weapon_fighter_1797680502726.jpg';
import helicopterImg from '../assets/images/weapon_helicopter_1797680503968.jpg';
import droneImg from '../assets/images/weapon_drone_1797680517063.jpg';
import frigateImg from '../assets/images/weapon_frigate_1797680503574.jpg';
import submarineImg from '../assets/images/weapon_submarine_1797680516922.jpg';
import carrierImg from '../assets/images/weapon_carrier_1797680517066.jpg';

export interface CatalogEquipment {
  id: string;
  branch: 'land' | 'air' | 'naval';
  category: string;
  categoryAr: string;
  name: string;
  manufacturerCountry: string;
  introYear: number;
  unitCostM: number; // approximate indicative cost (USD millions)
  monthlyOpCostM: number;
  combatPower: number;
  leadMonths?: number; // realistic delivery lead time
}

export const WEAPON_IMAGES = {
  tank: tankImg,
  armor: armorImg,
  artillery: artilleryImg,
  airDefense: airDefenseImg,
  fighter: fighterImg,
  helicopter: helicopterImg,
  drone: droneImg,
  frigate: frigateImg,
  submarine: submarineImg,
  carrier: carrierImg,
} as const;

export function getWeaponImageUrl(category: string, branch: 'land' | 'air' | 'naval', name = ''): string {
  const key = `${category} ${name}`.toLowerCase();
  if (key.includes('carrier') || key.includes('stobar') || key.includes('catobar') || key.includes('lhd') || key.includes('mistral') || key.includes('type 075')) return WEAPON_IMAGES.carrier;
  if (key.includes('submarine') || key.includes('type 209') || key.includes('type 214') || key.includes('kilo') || key.includes('virginia') || key.includes('scorpene')) return WEAPON_IMAGES.submarine;
  if (branch === 'naval' || key.includes('frigate') || key.includes('destroyer') || key.includes('corvette') || key.includes('patrol') || key.includes('supply') || key.includes('opv') || key.includes('replenishment') || key.includes('mogami') || key.includes('visby')) {
    return WEAPON_IMAGES.frigate;
  }
  if (key.includes('drone') || key.includes('ucav') || key.includes('bayraktar') || key.includes('wing loong') || key.includes('tb2') || key.includes('akinci') || key.includes('mq-9') || key.includes('reaper')) {
    return WEAPON_IMAGES.drone;
  }
  if (key.includes('helicopter') || key.includes('apache') || key.includes('ah-64') || key.includes('chinook') || key.includes('ch-47') || key.includes('ka-52') || key.includes('black hawk') || key.includes('uh-60')) {
    return WEAPON_IMAGES.helicopter;
  }
  if (branch === 'air' || key.includes('fighter') || key.includes('f-16') || key.includes('f-15') || key.includes('f-35') || key.includes('rafale') || key.includes('typhoon') || key.includes('su-30') || key.includes('su-35') || key.includes('su-57') || key.includes('j-20') || key.includes('j-10') || key.includes('jf-17') || key.includes('gripen') || key.includes('kf-21') || key.includes('tejas') || key.includes('c-130') || key.includes('c-17') || key.includes('awacs') || key.includes('globaleye') || key.includes('recon') || key.includes('king air')) {
    return WEAPON_IMAGES.fighter;
  }
  if (key.includes('air defense') || key.includes('patriot') || key.includes('s-400') || key.includes('hq-9') || key.includes('triumf') || key.includes('pantsir') || key.includes('aster') || key.includes('samp-t') || key.includes('barak') || key.includes('nasams') || key.includes('thaad')) {
    return WEAPON_IMAGES.airDefense;
  }
  if (key.includes('artillery') || key.includes('mlrs') || key.includes('himars') || key.includes('k9') || key.includes('thunder') || key.includes('archer') || key.includes('caesar') || key.includes('iskander') || key.includes('atacms') || key.includes('pzh')) {
    return WEAPON_IMAGES.artillery;
  }
  if (key.includes('tank') || key.includes('mbt') || key.includes('abrams') || key.includes('m1a2') || key.includes('t-90') || key.includes('ztz-99') || key.includes('type 99') || key.includes('k2') || key.includes('leopard') || key.includes('merkava') || key.includes('challenger') || key.includes('leclerc') || key.includes('type 10')) {
    return WEAPON_IMAGES.tank;
  }
  return WEAPON_IMAGES.armor;
}

/**
 * Real-world defense equipment reference catalog.
 * Note: Unit costs, operating costs, and combat power ratings are indicative
 * simulation parameters inspired by publicly known defense categories.
 */
export const EQUIPMENT_CATALOG: CatalogEquipment[] = [
  // LAND
  { id: 'l_m1a2', branch: 'land', category: 'MBT / Tank', categoryAr: 'دبابة قتال رئيسية', name: 'M1A2 Abrams', manufacturerCountry: 'United States', introYear: 1992, unitCostM: 10.5, monthlyOpCostM: 0.04, combatPower: 95 },
  { id: 'l_t90', branch: 'land', category: 'MBT / Tank', categoryAr: 'دبابة قتال رئيسية', name: 'T-90S / T-90M', manufacturerCountry: 'Russia', introYear: 1992, unitCostM: 4.5, monthlyOpCostM: 0.025, combatPower: 80 },
  { id: 'l_ztz99', branch: 'land', category: 'MBT / Tank', categoryAr: 'دبابة قتال رئيسية', name: 'Type 99A (ZTZ-99A)', manufacturerCountry: 'China', introYear: 2011, unitCostM: 5.0, monthlyOpCostM: 0.026, combatPower: 86 },
  { id: 'l_k2', branch: 'land', category: 'MBT / Tank', categoryAr: 'دبابة قتال رئيسية', name: 'K2 Black Panther', manufacturerCountry: 'South Korea', introYear: 2014, unitCostM: 8.8, monthlyOpCostM: 0.032, combatPower: 96 },
  { id: 'l_leopard2', branch: 'land', category: 'MBT / Tank', categoryAr: 'دبابة قتال رئيسية', name: 'Leopard 2A6', manufacturerCountry: 'Germany', introYear: 2001, unitCostM: 9.2, monthlyOpCostM: 0.035, combatPower: 94 },
  { id: 'l_ifv', branch: 'land', category: 'Armor / IFV', categoryAr: 'مدرعة قتالية', name: 'BMP-3 / Modern IFV', manufacturerCountry: 'Russia', introYear: 1987, unitCostM: 1.8, monthlyOpCostM: 0.012, combatPower: 38 },
  { id: 'l_mrap', branch: 'land', category: 'Armor / APC', categoryAr: 'ناقلة جند مدرعة', name: 'Oshkosh M-ATV', manufacturerCountry: 'United States', introYear: 2009, unitCostM: 0.9, monthlyOpCostM: 0.008, combatPower: 22 },
  { id: 'l_k9', branch: 'land', category: 'Artillery', categoryAr: 'مدفعية ذاتية الحركة', name: 'K9 Thunder 155mm', manufacturerCountry: 'South Korea', introYear: 1999, unitCostM: 3.6, monthlyOpCostM: 0.018, combatPower: 52 },
  { id: 'l_himars', branch: 'land', category: 'Artillery / MLRS', categoryAr: 'راجمة صواريخ دقيقة', name: 'M142 HIMARS', manufacturerCountry: 'United States', introYear: 2010, unitCostM: 5.5, monthlyOpCostM: 0.025, combatPower: 75 },
  { id: 'l_patriot', branch: 'land', category: 'Air Defense', categoryAr: 'دفاع جوي', name: 'MIM-104 Patriot Battery', manufacturerCountry: 'United States', introYear: 1981, unitCostM: 220, monthlyOpCostM: 0.8, combatPower: 260 },
  { id: 'l_s400', branch: 'land', category: 'Air Defense', categoryAr: 'دفاع جوي', name: 'S-400 Triumf Battery', manufacturerCountry: 'Russia', introYear: 2007, unitCostM: 260, monthlyOpCostM: 0.85, combatPower: 280 },
  { id: 'l_hq9', branch: 'land', category: 'Air Defense', categoryAr: 'دفاع جوي', name: 'HQ-9B Battery', manufacturerCountry: 'China', introYear: 2001, unitCostM: 170, monthlyOpCostM: 0.55, combatPower: 220 },
  { id: 'l_infantry', branch: 'land', category: 'Infantry Brigade', categoryAr: 'لواء مشاة', name: 'Standard Mechanized Brigade', manufacturerCountry: 'Domestic', introYear: 2000, unitCostM: 65, monthlyOpCostM: 1.8, combatPower: 140 },
  { id: 'l_sof', branch: 'land', category: 'Special Forces', categoryAr: 'قوات خاصة', name: 'Special Operations Group', manufacturerCountry: 'Domestic', introYear: 2005, unitCostM: 48, monthlyOpCostM: 1.2, combatPower: 135 },
  { id: 'l_eng', branch: 'land', category: 'Engineers & Logistics', categoryAr: 'هندسة وإمداد', name: 'Logistics & Engineer Regiment', manufacturerCountry: 'Domestic', introYear: 2000, unitCostM: 32, monthlyOpCostM: 0.9, combatPower: 45 },

  // AIR
  { id: 'a_f16', branch: 'air', category: 'Fighter', categoryAr: 'مقاتلة متعددة المهام', name: 'F-16 Block 52/70', manufacturerCountry: 'United States', introYear: 1978, unitCostM: 64, monthlyOpCostM: 0.35, combatPower: 170 },
  { id: 'a_f15', branch: 'air', category: 'Fighter', categoryAr: 'مقاتلة تفوق جوي', name: 'F-15EX / F-15SA', manufacturerCountry: 'United States', introYear: 1976, unitCostM: 92, monthlyOpCostM: 0.52, combatPower: 240 },
  { id: 'a_f35', branch: 'air', category: 'Fighter (Stealth)', categoryAr: 'مقاتلة شبحية', name: 'F-35A Lightning II', manufacturerCountry: 'United States', introYear: 2015, unitCostM: 105, monthlyOpCostM: 0.65, combatPower: 310 },
  { id: 'a_rafale', branch: 'air', category: 'Fighter', categoryAr: 'مقاتلة متعددة المهام', name: 'Dassault Rafale F3R/F4', manufacturerCountry: 'France', introYear: 2001, unitCostM: 95, monthlyOpCostM: 0.48, combatPower: 235 },
  { id: 'a_typhoon', branch: 'air', category: 'Fighter', categoryAr: 'مقاتلة متعددة المهام', name: 'Eurofighter Typhoon', manufacturerCountry: 'United Kingdom / EU', introYear: 2003, unitCostM: 102, monthlyOpCostM: 0.5, combatPower: 230 },
  { id: 'a_su30', branch: 'air', category: 'Fighter', categoryAr: 'مقاتلة تفوق جوي', name: 'Su-30MKI / Su-35', manufacturerCountry: 'Russia', introYear: 1996, unitCostM: 58, monthlyOpCostM: 0.38, combatPower: 195 },
  { id: 'a_j20', branch: 'air', category: 'Fighter (Stealth)', categoryAr: 'مقاتلة شبحية', name: 'Chengdu J-20', manufacturerCountry: 'China', introYear: 2017, unitCostM: 110, monthlyOpCostM: 0.6, combatPower: 295 },
  { id: 'a_j10c', branch: 'air', category: 'Fighter', categoryAr: 'مقاتلة متعددة المهام', name: 'Chengdu J-10C', manufacturerCountry: 'China', introYear: 2018, unitCostM: 48, monthlyOpCostM: 0.28, combatPower: 168 },
  { id: 'a_c130', branch: 'air', category: 'Transport', categoryAr: 'طائرة نقل عسكري', name: 'C-130J Super Hercules', manufacturerCountry: 'United States', introYear: 1999, unitCostM: 76, monthlyOpCostM: 0.28, combatPower: 40 },
  { id: 'a_ah64', branch: 'air', category: 'Helicopter', categoryAr: 'مروحية هجومية', name: 'AH-64E Apache', manufacturerCountry: 'United States', introYear: 1986, unitCostM: 42, monthlyOpCostM: 0.22, combatPower: 110 },
  { id: 'a_awacs', branch: 'air', category: 'Early Warning', categoryAr: 'إنذار مبكر', name: 'E-3 / GlobalEye AEW&C', manufacturerCountry: 'United States / Sweden', introYear: 1977, unitCostM: 280, monthlyOpCostM: 1.1, combatPower: 220 },
  { id: 'a_recon', branch: 'air', category: 'Reconnaissance', categoryAr: 'استطلاع جوي', name: 'King Air 350ER ISR', manufacturerCountry: 'United States', introYear: 2008, unitCostM: 32, monthlyOpCostM: 0.14, combatPower: 55 },
  { id: 'a_tb2', branch: 'air', category: 'Drone (UCAV)', categoryAr: 'طائرة مسيرة', name: 'Bayraktar TB2', manufacturerCountry: 'Turkey', introYear: 2014, unitCostM: 5.5, monthlyOpCostM: 0.03, combatPower: 48 },
  { id: 'a_wingloong', branch: 'air', category: 'Drone (UCAV)', categoryAr: 'طائرة مسيرة', name: 'Wing Loong II', manufacturerCountry: 'China', introYear: 2017, unitCostM: 6.5, monthlyOpCostM: 0.035, combatPower: 56 },

  // NAVAL
  { id: 'n_fremm', branch: 'naval', category: 'Frigate', categoryAr: 'فرقاطة', name: 'FREMM Multipurpose Frigate', manufacturerCountry: 'France / Italy', introYear: 2012, unitCostM: 680, monthlyOpCostM: 2.1, combatPower: 420 },
  { id: 'n_type054', branch: 'naval', category: 'Frigate', categoryAr: 'فرقاطة', name: 'Type 054A Frigate', manufacturerCountry: 'China', introYear: 2008, unitCostM: 360, monthlyOpCostM: 1.3, combatPower: 310 },
  { id: 'n_destroyer', branch: 'naval', category: 'Destroyer', categoryAr: 'مدمرة', name: 'Aegis / Type 055 Destroyer', manufacturerCountry: 'United States / China / Japan', introYear: 2000, unitCostM: 1450, monthlyOpCostM: 4.5, combatPower: 780 },
  { id: 'n_corvette', branch: 'naval', category: 'Corvette', categoryAr: 'كورفيت', name: 'Gowind 2500 / Ada Corvette', manufacturerCountry: 'France / Turkey', introYear: 2014, unitCostM: 290, monthlyOpCostM: 0.95, combatPower: 230 },
  { id: 'n_sub209', branch: 'naval', category: 'Submarine', categoryAr: 'غواصة تقليدية', name: 'Type 209 / Type 214 Submarine', manufacturerCountry: 'Germany', introYear: 1971, unitCostM: 480, monthlyOpCostM: 1.6, combatPower: 520 },
  { id: 'n_carrier', branch: 'naval', category: 'Aircraft Carrier', categoryAr: 'حاملة طائرات', name: 'STOBAR / CATOBAR Carrier', manufacturerCountry: 'Domestic / Partner', introYear: 2012, unitCostM: 4800, monthlyOpCostM: 12.0, combatPower: 2200 },
  { id: 'n_patrol', branch: 'naval', category: 'Patrol Ship', categoryAr: 'زورق دورية', name: 'Offshore Patrol Vessel (OPV)', manufacturerCountry: 'Domestic / Partner', introYear: 2010, unitCostM: 85, monthlyOpCostM: 0.35, combatPower: 95 },
  { id: 'n_supply', branch: 'naval', category: 'Supply Vessel', categoryAr: 'سفينة إمداد', name: 'Fleet Replenishment Ship', manufacturerCountry: 'Domestic / Partner', introYear: 2005, unitCostM: 260, monthlyOpCostM: 0.85, combatPower: 80, leadMonths: 8 },

  // EXPANDED MODERN LAND SYSTEMS
  { id: 'l_leopard2a7', branch: 'land', category: 'MBT / Tank', categoryAr: 'دبابة قتال رئيسية', name: 'Leopard 2A7V', manufacturerCountry: 'Germany', introYear: 2019, unitCostM: 12.8, monthlyOpCostM: 0.045, combatPower: 104, leadMonths: 5 },
  { id: 'l_challenger3', branch: 'land', category: 'MBT / Tank', categoryAr: 'دبابة قتال رئيسية', name: 'Challenger 3', manufacturerCountry: 'United Kingdom', introYear: 2025, unitCostM: 11.4, monthlyOpCostM: 0.04, combatPower: 101, leadMonths: 6 },
  { id: 'l_leclerc', branch: 'land', category: 'MBT / Tank', categoryAr: 'دبابة قتال رئيسية', name: 'AMX Leclerc XLR', manufacturerCountry: 'France', introYear: 1992, unitCostM: 10.2, monthlyOpCostM: 0.042, combatPower: 93, leadMonths: 5 },
  { id: 'l_type10', branch: 'land', category: 'MBT / Tank', categoryAr: 'دبابة قتال رئيسية', name: 'Type 10 Hitomaru', manufacturerCountry: 'Japan', introYear: 2012, unitCostM: 11.5, monthlyOpCostM: 0.038, combatPower: 97, leadMonths: 5 },
  { id: 'l_caesar', branch: 'land', category: 'Artillery', categoryAr: 'مدفعية ذاتية الحركة', name: 'CAESAR 155mm', manufacturerCountry: 'France', introYear: 2008, unitCostM: 4.8, monthlyOpCostM: 0.02, combatPower: 64, leadMonths: 3 },
  { id: 'l_archer', branch: 'land', category: 'Artillery', categoryAr: 'مدفعية ذاتية الحركة', name: 'Archer 155mm', manufacturerCountry: 'Sweden', introYear: 2013, unitCostM: 5.4, monthlyOpCostM: 0.022, combatPower: 68, leadMonths: 4 },
  { id: 'l_iskander', branch: 'land', category: 'Artillery / Ballistic', categoryAr: 'منظومة صواريخ باليستية تكتيكية', name: 'Iskander-E / M System', manufacturerCountry: 'Russia', introYear: 2006, unitCostM: 32, monthlyOpCostM: 0.16, combatPower: 185, leadMonths: 5 },
  { id: 'l_sampt', branch: 'land', category: 'Air Defense', categoryAr: 'دفاع جوي متوسط/بعيد المدى', name: 'SAMP/T Aster 30 Battery', manufacturerCountry: 'France / Italy', introYear: 2011, unitCostM: 290, monthlyOpCostM: 0.9, combatPower: 295, leadMonths: 7 },
  { id: 'l_thaad', branch: 'land', category: 'Air Defense', categoryAr: 'دفاع صاروخي باليستي', name: 'THAAD Interceptor Battery', manufacturerCountry: 'United States', introYear: 2008, unitCostM: 760, monthlyOpCostM: 1.9, combatPower: 460, leadMonths: 10 },
  { id: 'l_nasams', branch: 'land', category: 'Air Defense', categoryAr: 'دفاع جوي متوسط المدى', name: 'NASAMS 3 Battery', manufacturerCountry: 'Norway / United States', introYear: 2019, unitCostM: 95, monthlyOpCostM: 0.35, combatPower: 175, leadMonths: 4 },
  { id: 'l_pantsir', branch: 'land', category: 'Air Defense', categoryAr: 'دفاع جوي قصير المدى', name: 'Pantsir-S1 / S2', manufacturerCountry: 'Russia', introYear: 2012, unitCostM: 15, monthlyOpCostM: 0.075, combatPower: 92, leadMonths: 3 },

  // EXPANDED MODERN AIR SYSTEMS
  { id: 'a_su57', branch: 'air', category: 'Fighter (Stealth)', categoryAr: 'مقاتلة شبحية', name: 'Su-57E Felon', manufacturerCountry: 'Russia', introYear: 2020, unitCostM: 82, monthlyOpCostM: 0.55, combatPower: 280, leadMonths: 8 },
  { id: 'a_kf21', branch: 'air', category: 'Fighter', categoryAr: 'مقاتلة جيل 4.5+', name: 'KF-21 Boramae', manufacturerCountry: 'South Korea', introYear: 2026, unitCostM: 78, monthlyOpCostM: 0.42, combatPower: 255, leadMonths: 7 },
  { id: 'a_gripen', branch: 'air', category: 'Fighter', categoryAr: 'مقاتلة خفيفة متعددة المهام', name: 'Saab Gripen E', manufacturerCountry: 'Sweden', introYear: 2019, unitCostM: 85, monthlyOpCostM: 0.24, combatPower: 225, leadMonths: 6 },
  { id: 'a_jf17', branch: 'air', category: 'Fighter', categoryAr: 'مقاتلة اقتصادية متعددة المهام', name: 'JF-17 Thunder Block III', manufacturerCountry: 'China / Pakistan', introYear: 2023, unitCostM: 32, monthlyOpCostM: 0.16, combatPower: 145, leadMonths: 4 },
  { id: 'a_akinci', branch: 'air', category: 'Drone (UCAV)', categoryAr: 'مسيرة هجومية ثقيلة', name: 'Bayraktar Akinci', manufacturerCountry: 'Turkey', introYear: 2021, unitCostM: 18, monthlyOpCostM: 0.08, combatPower: 95, leadMonths: 4 },
  { id: 'a_mq9', branch: 'air', category: 'Drone (UCAV)', categoryAr: 'مسيرة استطلاع وهجوم', name: 'MQ-9B SeaGuardian', manufacturerCountry: 'United States', introYear: 2018, unitCostM: 34, monthlyOpCostM: 0.12, combatPower: 112, leadMonths: 5 },
  { id: 'a_c17', branch: 'air', category: 'Transport', categoryAr: 'طائرة نقل استراتيجي ثقيل', name: 'C-17 Globemaster III', manufacturerCountry: 'United States', introYear: 1995, unitCostM: 220, monthlyOpCostM: 0.78, combatPower: 75, leadMonths: 8 },
  { id: 'a_ch47', branch: 'air', category: 'Helicopter', categoryAr: 'مروحية نقل ثقيل', name: 'CH-47F Chinook', manufacturerCountry: 'United States', introYear: 2007, unitCostM: 38, monthlyOpCostM: 0.22, combatPower: 62, leadMonths: 5 },
  { id: 'a_ka52', branch: 'air', category: 'Helicopter', categoryAr: 'مروحية هجومية واستطلاعية', name: 'Ka-52 Alligator', manufacturerCountry: 'Russia', introYear: 2011, unitCostM: 26, monthlyOpCostM: 0.16, combatPower: 102, leadMonths: 4 },

  // EXPANDED MODERN NAVAL SYSTEMS
  { id: 'n_mogami', branch: 'naval', category: 'Frigate', categoryAr: 'فرقاطة شبحية حديثة', name: 'Mogami-Class Frigate', manufacturerCountry: 'Japan', introYear: 2022, unitCostM: 430, monthlyOpCostM: 1.4, combatPower: 385, leadMonths: 9 },
  { id: 'n_visby', branch: 'naval', category: 'Corvette', categoryAr: 'كورفيت شبحي سريع', name: 'Visby-Class Stealth Corvette', manufacturerCountry: 'Sweden', introYear: 2009, unitCostM: 240, monthlyOpCostM: 0.8, combatPower: 245, leadMonths: 7 },
  { id: 'n_kilo', branch: 'naval', category: 'Submarine', categoryAr: 'غواصة ديزل كهربائية', name: 'Kilo-Class 636.3 Submarine', manufacturerCountry: 'Russia', introYear: 1997, unitCostM: 340, monthlyOpCostM: 1.2, combatPower: 470, leadMonths: 10 },
  { id: 'n_scorpene', branch: 'naval', category: 'Submarine', categoryAr: 'غواصة تقليدية متقدمة', name: 'Scorpène-Class Submarine', manufacturerCountry: 'France', introYear: 2005, unitCostM: 520, monthlyOpCostM: 1.65, combatPower: 550, leadMonths: 11 },
  { id: 'n_mistral', branch: 'naval', category: 'Amphibious LHD', categoryAr: 'حاملة مروحيات وإنزال برمائي', name: 'Mistral-Class LHD', manufacturerCountry: 'France', introYear: 2006, unitCostM: 760, monthlyOpCostM: 2.8, combatPower: 690, leadMonths: 12 },
  { id: 'n_type075', branch: 'naval', category: 'Amphibious LHD', categoryAr: 'حاملة مروحيات ثقيلة', name: 'Type 075 LHD', manufacturerCountry: 'China', introYear: 2021, unitCostM: 880, monthlyOpCostM: 3.1, combatPower: 760, leadMonths: 12 },
];
