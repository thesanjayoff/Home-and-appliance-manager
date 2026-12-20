import type { ItemCategory } from '../types';

export interface VoiceParsedItem {
  name: string;
  brand?: string;
  price?: number;
  category?: ItemCategory;
  rawTranscript: string;
}

/** Parses short English or Tamil spoken item notes into draft fields. */
export function parseVoiceEntry(transcript: string): VoiceParsedItem {
  const clean = (transcript || '').trim();
  const priceMatch = clean.match(/(?:₹|rs\.?|rupees|ரூபாய்)?\s*([\d,]{3,8})\s*(?:₹|rs\.?|rupees|ரூபாய்)?/i);
  const price = priceMatch ? Number(priceMatch[1].replace(/,/g, '')) : undefined;

  const lower = clean.toLowerCase();
  let category: ItemCategory | undefined;
  if (/fridge|refrigerator|mixer|grinder|ro |purifier|chimney|oven|microwave|சமையல்|ஃபிரிட்ஜ்|மிக்சி|கிரைண்டர்/.test(lower)) category = 'kitchen';
  else if (/ac |air conditioner|fan|geyser|heater|cooler|ஏசி|மின்விசிறி|கீசர்/.test(lower)) category = 'cooling_heating';
  else if (/tv|laptop|phone|tablet|speaker|router|டிவி|மடிக்கணினி|போன்/.test(lower)) category = 'electronics';
  else if (/sofa|bed|table|chair|almari|cupboard|சோபா|கட்டில்|மேசை|நாற்காலி/.test(lower)) category = 'furniture';
  else if (/drill|wrench|ladder|tool|கருவி/.test(lower)) category = 'tools';
  else if (/gold|ring|chain|jewel|நகை|தங்கம்/.test(lower)) category = 'jewellery_valuables';

  const brands = ['LG', 'Samsung', 'Whirlpool', 'Bosch', 'IFB', 'Voltas', 'Daikin', 'Sony', 'Philips', 'Prestige', 'Preethi', 'Butterfly', 'Kent', 'Aquaguard', 'Havells', 'Crompton', 'Bajaj'];
  const brand = brands.find((b) => lower.includes(b.toLowerCase()));

  const name = clean
    .replace(/(?:₹|rs\.?|rupees|ரூபாய்)?\s*[\d,]{3,8}\s*(?:₹|rs\.?|rupees|ரூபாய்)?/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

  return { name: name || clean, brand, price: Number.isFinite(price) ? price : undefined, category, rawTranscript: clean };
}

export function isVoiceSupported(): boolean {
  const w = typeof window !== 'undefined' ? (window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown }) : {};
  return !!(w.SpeechRecognition || w.webkitSpeechRecognition);
}
