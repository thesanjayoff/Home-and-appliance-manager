import type { BrandContact, ChecklistItem } from '../types';

export interface ChoreTemplate {
  id: string;
  title: string;
  titleTa: string;
  kind: 'chore' | 'safety' | 'service' | 'amc';
  prompt: string;
  promptTa: string;
  /** Always empty or placeholder — never invent intervals presented as facts. */
  defaultRuleSource: string;
}

export const CHORE_TEMPLATES: ChoreTemplate[] = [
  { id: 'ro_filter', title: 'RO & water purifier filter check', titleTa: 'RO நீர் சுத்திகரிப்பி வடிகட்டி சரிபார்ப்பு', kind: 'chore', prompt: 'Check your manual for sediment/carbon/RO membrane interval', promptTa: 'உங்கள் கையேட்டில் வடிகட்டி மாற்றும் இடைவெளியைச் சரிபார்க்கவும்', defaultRuleSource: 'Check your manual' },
  { id: 'ac_filter', title: 'AC filter cleaning & servicing', titleTa: 'ஏசி வடிகட்டி சுத்தம் & சேவை', kind: 'service', prompt: 'Set dust filter and seasonal service interval from manual', promptTa: 'கையேட்டின் படி ஏசி சேவை இடைவெளியை உள்ளிடவும்', defaultRuleSource: 'Check your manual' },
  { id: 'fridge_wash', title: 'Refrigerator & washing machine cleaning', titleTa: 'குளிர்சாதனப்பெட்டி & வாஷிங் மெஷின் சுத்தம்', kind: 'chore', prompt: 'Gasket, tub clean, and lint filter — check your manual', promptTa: 'டப் கிளீன் மற்றும் வடிகட்டி — கையேட்டைச் சரிபார்க்கவும்', defaultRuleSource: 'Check your manual' },
  { id: 'water_tank', title: 'Overhead water tank cleaning', titleTa: 'மேல்நிலை நீர்த்தொட்டி சுத்தம்', kind: 'chore', prompt: 'Set interval based on household water quality', promptTa: 'உங்கள் வீட்டு நீரின் தரத்திற்கேற்ப இடைவெளியை அமைக்கவும்', defaultRuleSource: 'User-entered' },
  { id: 'sump_borewell', title: 'Sump & borewell inspection', titleTa: 'சம்ப் மற்றும் ஆழ்துளை கிணறு சரிபார்ப்பு', kind: 'chore', prompt: 'Check motor, foot valve, and sump cleanliness', promptTa: 'மோட்டார் மற்றும் சம்ப் சுத்தத்தைச் சரிபார்க்கவும்', defaultRuleSource: 'User-entered' },
  { id: 'pest_control', title: 'Pest control service', titleTa: 'பூச்சிக் கட்டுப்பாட்டு சேவை', kind: 'chore', prompt: 'Record vendor service schedule', promptTa: 'சேவை நிறுவனத்தின் அட்டவணையைப் பதிவு செய்யவும்', defaultRuleSource: 'User-entered' },
  { id: 'chimney', title: 'Kitchen chimney & exhaust cleaning', titleTa: 'சமையலறை சிம்னி & வெளியேற்றி சுத்தம்', kind: 'chore', prompt: 'Baffle/filter cleaning — check your manual', promptTa: 'வடிகட்டி சுத்தம் — கையேட்டைச் சரிபார்க்கவும்', defaultRuleSource: 'Check your manual' },
  { id: 'inverter', title: 'Inverter & battery water check', titleTa: 'இன்வெர்ட்டர் & பேட்டரி நீர் சரிபார்ப்பு', kind: 'safety', prompt: 'Check distilled water level per battery maker manual', promptTa: 'பேட்டரி கையேட்டின் படி நீர் அளவைச் சரிபார்க்கவும்', defaultRuleSource: 'Check your manual' },
  { id: 'geyser', title: 'Geyser inspection & descaling', titleTa: 'கீசர் சரிபார்ப்பு', kind: 'safety', prompt: 'Check safety valve and anode rod per manual', promptTa: 'பாதுகாப்பு வால்வு — கையேட்டைச் சரிபார்க்கவும்', defaultRuleSource: 'Check your manual' },
  { id: 'gas_safety', title: 'Smoke & LPG gas leak safety check', titleTa: 'புகை & எரிவாயு கசிவு பாதுகாப்புச் சரிபார்ப்பு', kind: 'safety', prompt: 'Check hose expiry date printed on the LPG pipe', promptTa: 'எரிவாயு குழாயில் அச்சிடப்பட்ட காலாவதித் தேதியைச் சரிபார்க்கவும்', defaultRuleSource: 'Check hose stamp & manual' },
  { id: 'lift_gen_amc', title: 'Lift & generator AMC check', titleTa: 'லிஃப்ட் மற்றும் ஜெனரேட்டர் AMC சரிபார்ப்பு', kind: 'amc', prompt: 'Check society/contract visit schedule', promptTa: 'ஒப்பந்த வருகை அட்டவணையைச் சரிபார்க்கவும்', defaultRuleSource: 'Check your AMC contract' },
  { id: 'fire_ext', title: 'Fire extinguisher expiry check', titleTa: 'தீயணைப்பான் காலாவதிச் சரிபார்ப்பு', kind: 'safety', prompt: 'Verify pressure gauge & label expiry date', promptTa: 'அழுத்தமானி & லேபிள் தேதியைச் சரிபார்க்கவும்', defaultRuleSource: 'Check cylinder label' },
  { id: 'plants', title: 'Plant watering & terrace check', titleTa: 'செடிகளுக்கு நீர் & மொட்டைமாடி சரிபார்ப்பு', kind: 'chore', prompt: 'Set your own watering schedule', promptTa: 'உங்கள் அட்டவணையை அமைக்கவும்', defaultRuleSource: 'User-entered' },
  { id: 'pre_monsoon', title: 'Pre-monsoon home check', titleTa: 'மழைக்காலத்திற்கு முந்தைய வீட்டுச் சரிபார்ப்பு', kind: 'chore', prompt: 'Terrace drains, waterproofing, earthing, emergency kit', promptTa: 'நீர் வடிகால், மின் பாதுகாப்பு, அவசரத் தொகுப்பு', defaultRuleSource: 'User-entered seasonal' },
  { id: 'pre_summer', title: 'Pre-summer home check', titleTa: 'கோடைக்காலத்திற்கு முந்தைய வீட்டுச் சரிபார்ப்பு', kind: 'chore', prompt: 'AC cleaning, cooler pads, inverter backup check', promptTa: 'ஏசி சுத்தம், இன்வெர்ட்டர் சரிபார்ப்பு', defaultRuleSource: 'User-entered seasonal' },
];

export const DEFAULT_AWAY_CHECKLIST: Omit<ChecklistItem, 'id' | 'updatedAt'>[] = [
  { category: 'away', label: 'Turn off LPG cylinder regulator & stove knobs', labelTa: 'எரிவாயு சிலிண்டர் ரெகுலேட்டரை மூடு', done: false },
  { category: 'away', label: 'Close main water valve / overhead tank outlet', labelTa: 'பிரதான நீர் வால்வை மூடு', done: false },
  { category: 'away', label: 'Unplug non-essential appliances (keep fridge if needed)', labelTa: 'தேவையற்ற சாதனங்களின் பிளக்கை அகற்று', done: false },
  { category: 'away', label: 'Lock balcony doors, grills, and terrace access', labelTa: 'பால்கனி மற்றும் மொட்டைமாடி கதவுகளைப் பூட்டு', done: false },
  { category: 'away', label: 'Pause newspaper / milk / delivery subscriptions', labelTa: 'பால் / செய்தித்தாள் விநியோகத்தை நிறுத்து', done: false },
  { category: 'away', label: 'Leave spare key only with a trusted contact', labelTa: 'நம்பகமானவரிடம் மட்டுமே மாற்றுச் சாவியைக் கொடு', done: false },
];

export const DEFAULT_VISITOR_CHECKLIST: Omit<ChecklistItem, 'id' | 'updatedAt'>[] = [
  { category: 'visitor', label: 'Water balcony & indoor plants', labelTa: 'செடிகளுக்குத் தண்ணீர் ஊற்றவும்', done: false },
  { category: 'visitor', label: 'Collect mail/parcels from security gate', labelTa: 'பாதுகாப்பு வாயிலில் இருந்து பார்சல்களைப் பெறவும்', done: false },
  { category: 'visitor', label: 'Check inverter/fridge power indicator', labelTa: 'இன்வெர்ட்டர்/ஃபிரிட்ஜ் மின் விளக்கைச் சரிபார்க்கவும்', done: false },
  { category: 'visitor', label: 'Close utility window before evening rain', labelTa: 'மாலைக்குள் சமையலறை பால்கனி சன்னலை மூடவும்', done: false },
];

/** Starter user-editable brand directory. No scraping; users verify directly on official sites. */
export const STARTER_BRAND_DIRECTORY: Omit<BrandContact, 'id' | 'createdAt' | 'updatedAt'>[] = [
  { brand: 'LG', category: 'cooling_heating', customerCarePhone: '1800 315 9999', website: 'https://www.lg.com/in/support', lastVerifiedDate: '2026-12-01', notes: 'Confirm latest support number on LG India official site.' },
  { brand: 'Samsung', category: 'electronics', customerCarePhone: '1800 407 267864', website: 'https://www.samsung.com/in/support/', lastVerifiedDate: '2026-12-01', notes: 'Confirm latest support number on Samsung India official site.' },
  { brand: 'Whirlpool', category: 'kitchen', customerCarePhone: '1800 208 1800', website: 'https://www.whirlpoolindia.com/support', lastVerifiedDate: '2026-12-01', notes: 'Confirm on Whirlpool India official site.' },
  { brand: 'Voltas', category: 'cooling_heating', customerCarePhone: '1860 599 4555', website: 'https://www.voltas.com/pages/contact-us', lastVerifiedDate: '2026-12-01', notes: 'Confirm on Voltas official site.' },
  { brand: 'Kent RO', category: 'kitchen', customerCarePhone: '92789 12345', website: 'https://www.kent.co.in/support', lastVerifiedDate: '2026-12-01', notes: 'Confirm on Kent RO official site.' },
  { brand: 'Bosch', category: 'kitchen', customerCarePhone: '1800 266 1880', website: 'https://www.bosch-home.in/service', lastVerifiedDate: '2026-12-01', notes: 'Confirm on Bosch Home India official site.' },
  { brand: 'IFB', category: 'kitchen', customerCarePhone: '1800 3000 5678', website: 'https://www.ifbappliances.com/support', lastVerifiedDate: '2026-12-01', notes: 'Confirm on IFB official site.' },
];

export const RESALE_CHECKLIST_LABELS: Array<{ key: 'factoryReset' | 'accountsRemoved' | 'simMemoryRemoved' | 'personalDataErased' | 'locksRemoved'; en: string; ta: string }> = [
  { key: 'factoryReset', en: 'Factory reset completed', ta: 'தொழிற்சாலை மீட்டமைப்பு செய்யப்பட்டது' },
  { key: 'accountsRemoved', en: 'Signed out of all accounts (Google, Apple, brand apps)', ta: 'அனைத்து கணக்குகளிலிருந்தும் வெளியேறப்பட்டது' },
  { key: 'simMemoryRemoved', en: 'SIM card & memory cards removed', ta: 'SIM மற்றும் மெமரி கார்டுகள் அகற்றப்பட்டன' },
  { key: 'personalDataErased', en: 'Personal photos, Wi-Fi passwords & contacts erased', ta: 'தனிப்பட்ட புகைப்படங்கள் மற்றும் கடவுச்சொற்கள் நீக்கப்பட்டன' },
  { key: 'locksRemoved', en: 'Activation lock / Find My / PIN lock disabled', ta: 'சாதன பூட்டு / Find My நீக்கப்பட்டது' },
];
