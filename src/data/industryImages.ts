import heavySteelImg from '../assets/images/factory_heavy_steel_1797770504591.jpg';
import petrochemImg from '../assets/images/factory_petrochem_refinery_1797770503877.jpg';
import energyPowerImg from '../assets/images/factory_energy_power_1797770505440.jpg';
import techSemiImg from '../assets/images/factory_tech_semiconductor_1797770505919.jpg';
import agroFoodImg from '../assets/images/factory_agro_food_1797770504949.jpg';
import consumerAutoImg from '../assets/images/factory_consumer_auto_1797770506401.jpg';
import type { FactorySector } from '../types/game';

export const INDUSTRY_IMAGES = {
  heavy: heavySteelImg,
  petrochem: petrochemImg,
  energy: energyPowerImg,
  tech: techSemiImg,
  agro: agroFoodImg,
  consumer: consumerAutoImg,
  defense: heavySteelImg,
} as const;

export function getFactoryImageUrl(category: FactorySector['category'], name = ''): string {
  const n = name.toLowerCase();
  if (n.includes('refinery') || n.includes('petro') || n.includes('تكرير') || n.includes('بترو') || n.includes('oil') || n.includes('نفط')) {
    return INDUSTRY_IMAGES.petrochem;
  }
  if (n.includes('solar') || n.includes('lng') || n.includes('gas') || n.includes('power') || n.includes('nuclear') || n.includes('طاقة') || n.includes('غاز') || n.includes('شمس') || n.includes('نووي')) {
    return INDUSTRY_IMAGES.energy;
  }
  if (n.includes('battery') || n.includes('chip') || n.includes('semi') || n.includes('tech') || n.includes('electr') || n.includes('ليثيوم') || n.includes('تقن') || n.includes('بطار')) {
    return INDUSTRY_IMAGES.tech;
  }
  if (n.includes('agro') || n.includes('grain') || n.includes('food') || n.includes('fert') || n.includes('phosphate') || n.includes('غذائ') || n.includes('أسمد') || n.includes('مطاحن')) {
    return INDUSTRY_IMAGES.agro;
  }
  if (n.includes('auto') || n.includes('vehicle') || n.includes('textile') || n.includes('paper') || n.includes('timber') || n.includes('consumer') || n.includes('water') || n.includes('سيار') || n.includes('أخشاب') || n.includes('استهلاك') || n.includes('مياه')) {
    return INDUSTRY_IMAGES.consumer;
  }
  if (n.includes('steel') || n.includes('iron') || n.includes('copper') || n.includes('gold') || n.includes('coal') || n.includes('حديد') || n.includes('صلب') || n.includes('نحاس') || n.includes('ذهب')) {
    return INDUSTRY_IMAGES.heavy;
  }
  return INDUSTRY_IMAGES[category] ?? INDUSTRY_IMAGES.heavy;
}

export function getSectorCategoryLabel(category: FactorySector['category'], lang: 'ar' | 'en'): string {
  const map: Record<FactorySector['category'], { ar: string; en: string }> = {
    heavy: { ar: 'صناعات ثقيلة ومعادن', en: 'Heavy Industry & Metals' },
    consumer: { ar: 'شركات استهلاكية وتجميع', en: 'Consumer & Assembly Corp' },
    energy: { ar: 'شركات الطاقة والكهرباء', en: 'Power & Energy Utility' },
    petrochem: { ar: 'تكرير وبتروكيماويات', en: 'Refining & Petrochemicals' },
    tech: { ar: 'التقنية وأشباه الموصلات', en: 'Tech & Gigafactory' },
    agro: { ar: 'شركات الغذاء والزراعة', en: 'Agribusiness & Food Corp' },
    defense: { ar: 'مجمع الصناعات الدفاعية', en: 'Defense Industrial Corp' },
  };
  return map[category]?.[lang] ?? map.heavy[lang];
}

export function getCompanyArchetype(category: FactorySector['category'], countryName: string, lang: 'ar' | 'en'): string {
  if (lang === 'ar') {
    const ar: Record<FactorySector['category'], string> = {
      heavy: `الهيئة الوطنية للحديد والمعادن — ${countryName}`,
      consumer: `مجموعة ${countryName} الصناعية للتجميع والسلع`,
      energy: `شركة ${countryName} للطاقة والشبكات الوطنية`,
      petrochem: `مؤسسة ${countryName} للتكرير والبتروكيماويات`,
      tech: `مجمع ${countryName} للإلكترونيات والتقنية المتقدمة`,
      agro: `الشركة الوطنية للصناعات الغذائية — ${countryName}`,
      defense: `الهيئة القومية للتصنيع الدفاعي — ${countryName}`,
    };
    return ar[category] ?? ar.heavy;
  }
  const en: Record<FactorySector['category'], string> = {
    heavy: `${countryName} National Steel & Metals Corp`,
    consumer: `${countryName} Industrial Assembly Group`,
    energy: `${countryName} National Power & Energy Co.`,
    petrochem: `${countryName} Refining & Petrochem Corp`,
    tech: `${countryName} Advanced Electronics & Tech Hub`,
    agro: `${countryName} National Agribusiness Co.`,
    defense: `${countryName} Defense Industrial Authority`,
  };
  return en[category] ?? en.heavy;
}
