import { addDays, dateOnly } from '@veedu/reminder-engine';
import { STORAGE_KEYS } from '../config';
import type {
  AdminRenewal,
  AmcContract,
  AppReminderRecord,
  BrandContact,
  ChecklistItem,
  DocumentAttachment,
  FamilyMember,
  GasCylinderLog,
  Item,
  ItemCategory,
  LocationNode,
  MovingBox,
  RentalHandover,
  ServiceLog,
  Warranty,
} from '../types';
import { computeHandoverHash } from '../lib/handover';
import { buildQrPayload } from '../lib/qr';
import { DEFAULT_AWAY_CHECKLIST, DEFAULT_VISITOR_CHECKLIST, STARTER_BRAND_DIRECTORY } from '../lib/templates';
import { encryptText, randomId } from './crypto';
import { db, DEFAULT_EMERGENCY_CARD } from './db';

const DEMO_SPECS: Array<[string, string, ItemCategory, string, string, string, number, number?, number?, number?]> = [
  // [name, nameTa, category, locationId, brand, model, price, powerWatts?, dailyHours?, lifetimeYrs?]
  ['LG 260L Frost-Free Fridge', 'LG 260L குளிர்சாதனப்பெட்டி', 'kitchen', 'loc_kitchen', 'LG', 'GL-S292RPZX', 26990, 180, 10, 10],
  ['Kent Grand+ RO Purifier', 'Kent RO நீர் சுத்திகரிப்பி', 'kitchen', 'loc_kitchen', 'Kent RO', 'Grand+ UV', 17500, 60, 2, 7],
  ['Preethi Zodiac Mixer Grinder', 'Preethi Zodiac மிக்சி', 'kitchen', 'loc_kitchen_counter', 'Preethi', 'MG-218', 8490, 750, 0.5, 8],
  ['Elgi Ultra Grind+ Wet Grinder', 'Ultra கிரைண்டர்', 'kitchen', 'loc_kitchen_counter', 'Ultra', 'Grind+ Gold', 9200, 150, 0.5, 10],
  ['Prestige 3-Burner Glass Hob', 'Prestige 3 பர்னர் அடுப்பு', 'kitchen', 'loc_kitchen_counter', 'Prestige', 'GTL 03', 11200, 0, 0, 10],
  ['Faber 90cm Kitchen Chimney', 'Faber சிம்னி', 'kitchen', 'loc_kitchen', 'Faber', 'Hood Mercury', 16800, 220, 1.5, 8],
  ['IFB 25L Convection Microwave', 'IFB மைக்ரோவேவ்', 'kitchen', 'loc_kitchen_upper', 'IFB', '25SC4', 13900, 1400, 0.4, 8],
  ['Hawkins 5L Pressure Cooker', 'Hawkins குக்கர்', 'kitchen', 'loc_kitchen_upper', 'Hawkins', 'Contura 5L', 2450, 0, 0, 12],
  ['Butterfly 3L Pressure Cooker', 'Butterfly குக்கர்', 'kitchen', 'loc_kitchen_upper', 'Butterfly', 'Blue Line 3L', 1850, 0, 0, 10],
  ['Bajaj Electric Kettle 1.5L', 'Bajaj மின் கெட்டில்', 'kitchen', 'loc_kitchen_counter', 'Bajaj', 'KTX 1.5L', 1299, 1500, 0.25, 5],
  ['Philips Pop-Up Toaster', 'Philips டோஸ்டர்', 'kitchen', 'loc_kitchen_upper', 'Philips', 'HD2582', 2199, 830, 0.15, 5],
  ['Morphy Richards OTG 28L', 'OTG அவன்', 'kitchen', 'loc_kitchen_upper', 'Morphy Richards', '28RSS', 7490, 1600, 0.3, 8],
  ['Prestige Induction Cooktop', 'Prestige இண்டக்ஷன்', 'kitchen', 'loc_kitchen_counter', 'Prestige', 'PIC 20', 3199, 1600, 0.5, 6],
  ['Panasonic 1.8L Rice Cooker', 'Panasonic சாதம் சமைப்பான்', 'kitchen', 'loc_kitchen_upper', 'Panasonic', 'SR-WA18', 2950, 660, 0.5, 7],
  ['Cello Steel Masala Box Set', 'மசாலா பெட்டி', 'kitchen', 'loc_kitchen_upper', 'Cello', 'Classic', 950],
  ['Milton 2L Thermosteel Flask', 'Milton பிளாஸ்க்', 'kitchen', 'loc_kitchen_upper', 'Milton', 'Flip Lid', 1350],
  ['Voltas 1.5T Inverter Split AC (Master)', 'Voltas 1.5T ஏசி (முதன்மை)', 'cooling_heating', 'loc_master_bed', 'Voltas', '183V Vectra', 38500, 1500, 6, 10],
  ['LG 1.5T Dual Inverter AC (Kids)', 'LG 1.5T ஏசி (குழந்தைகள்)', 'cooling_heating', 'loc_kids_bed', 'LG', 'US-Q18JNXE', 43990, 1460, 5, 10],
  ['AO Smith 15L Storage Geyser', 'AO Smith கீசர் 15L', 'cooling_heating', 'loc_bath_main', 'AO Smith', 'HSE-VAS-15', 10800, 2000, 0.75, 8],
  ['Racold 10L Instant Geyser', 'Racold கீசர் 10L', 'cooling_heating', 'loc_bath_guest', 'Racold', 'Pronto Stylo', 6400, 3000, 0.3, 7],
  ['Atomberg BLDC Ceiling Fan (Hall)', 'Atomberg மின்விசிறி', 'cooling_heating', 'loc_living', 'Atomberg', 'Renesa 1200mm', 3699, 28, 12, 10],
  ['Crompton Ceiling Fan (Master)', 'Crompton மின்விசிறி', 'cooling_heating', 'loc_master_bed', 'Crompton', 'Energion HS', 3200, 32, 10, 10],
  ['Havells Ceiling Fan (Dining)', 'Havells மின்விசிறி', 'cooling_heating', 'loc_dining', 'Havells', 'Stealth Air', 4100, 52, 8, 10],
  ['Usha Mist Air Pedestal Fan', 'Usha ஸ்டாண்ட் ஃபேன்', 'cooling_heating', 'loc_living', 'Usha', 'Mist Air Icy', 2890, 55, 3, 7],
  ['Symphony Desert Air Cooler', 'Symphony கூலர்', 'cooling_heating', 'loc_living', 'Symphony', 'Diet 35T', 8990, 170, 4, 7],
  ['Bosch 7kg Front-Load Washing Machine', 'Bosch வாஷிங் மெஷின்', 'cooling_heating', 'loc_utility', 'Bosch', 'WAJ2416SIN', 32990, 1800, 1, 9],
  ['Luminous Zelio+ 1100VA Inverter', 'Luminous இன்வெர்ட்டர்', 'electronics', 'loc_utility', 'Luminous', 'Zelio+ 1100', 8400, 80, 24, 8],
  ['Exide 150Ah Tubular Battery', 'Exide பேட்டரி', 'electronics', 'loc_utility', 'Exide', 'InvaMaster 150', 14200, 0, 0, 5],
  ['Sony Bravia 55" 4K Google TV', 'Sony 55" டிவி', 'electronics', 'loc_living', 'Sony', 'KD-55X74K', 61990, 145, 4, 8],
  ['JBL Cinema SB270 Soundbar', 'JBL சவுண்ட்பார்', 'electronics', 'loc_living', 'JBL', 'SB270', 12999, 40, 2, 7],
  ['TP-Link Archer AX23 Wi-Fi 6 Router', 'Wi-Fi ரவுட்டர்', 'electronics', 'loc_living', 'TP-Link', 'AX23', 4299, 12, 24, 5],
  ['MacBook Air M2 Laptop', 'MacBook Air மடிக்கணினி', 'electronics', 'loc_study', 'Apple', 'M2 13"', 94900, 35, 6, 6],
  ['HP DeskJet 4178 Printer', 'HP பிரிண்டர்', 'electronics', 'loc_study', 'HP', '4178 AiO', 6490, 18, 0.2, 5],
  ['Dell 27" IPS Monitor', 'Dell மானிட்டர்', 'electronics', 'loc_study', 'Dell', 'S2722DC', 24500, 28, 7, 7],
  ['APC 600VA UPS (Study)', 'APC UPS', 'electronics', 'loc_study', 'APC', 'BX600C-IN', 3499, 15, 24, 4],
  ['OnePlus 12R Smartphone', 'OnePlus 12R போன்', 'electronics', 'loc_master_bed', 'OnePlus', 'CPH2585', 39999, 10, 2, 4],
  ['Samsung Galaxy Tab S9 FE', 'Samsung டேப்லெட்', 'electronics', 'loc_kids_bed', 'Samsung', 'SM-X510', 34999, 10, 2, 5],
  ['Philips Steam Iron', 'Philips அயர்ன் பாக்ஸ்', 'electronics', 'loc_utility', 'Philips', 'GC1905', 1999, 1440, 0.2, 6],
  ['Eureka Forbes Vacuum Cleaner', 'வாக்யூம் கிளீனர்', 'electronics', 'loc_utility', 'Eureka Forbes', 'Quick Clean DX', 4290, 1200, 0.25, 7],
  ['Sony WH-1000XM4 Headphones', 'Sony ஹெட்போன்', 'electronics', 'loc_study', 'Sony', 'XM4', 22990, 5, 2, 5],
  ['Kindle Paperwhite 11th Gen', 'Kindle வாசிப்பான்', 'electronics', 'loc_master_bed', 'Amazon', 'PW11', 14999, 3, 1, 6],
  ['V-Guard Voltage Stabilizer (TV)', 'V-Guard ஸ்டேபிலைசர்', 'electronics', 'loc_living', 'V-Guard', 'Crystal Plus', 2650, 10, 24, 8],
  ['V-Guard AC Stabilizer (Master)', 'V-Guard ஏசி ஸ்டேபிலைசர்', 'electronics', 'loc_master_bed', 'V-Guard', 'VGMW 400', 4150, 10, 6, 8],
  ['Teakwood 3+1+1 Sofa Set', 'தேக்கு சோபா செட்', 'furniture', 'loc_living', 'Local Carpenter', 'Custom Teak', 68000, 0, 0, 20],
  ['King Size Teak Cot', 'கிங் சைஸ் கட்டில்', 'furniture', 'loc_master_bed', 'Urban Ladder', 'Malabar Teak', 42000, 0, 0, 20],
  ['Wakefit Orthopedic Mattress (King)', 'Wakefit மெத்தை', 'furniture', 'loc_master_bed', 'Wakefit', 'Ortho 8"', 16500, 0, 0, 10],
  ['6-Seater Dining Table Set', 'சாப்பாட்டு மேசை', 'furniture', 'loc_dining', 'Pepperfry', 'Solid Wood 6S', 34000, 0, 0, 15],
  ['Godrej Interio 3-Door Almirah', 'Godrej பீரோ', 'furniture', 'loc_master_bed', 'Godrej', 'Slimline 3D', 26500, 0, 0, 20],
  ['Nilkamal Study Desk', 'படிப்பு மேசை', 'furniture', 'loc_study', 'Nilkamal', 'Neo 120', 8900, 0, 0, 10],
  ['Ergonomic Mesh Office Chair', 'அலுவலக நாற்காலி', 'furniture', 'loc_study', 'Green Soul', 'Zodiac Lite', 11400, 0, 0, 7],
  ['Bunk Bed (Kids Room)', 'குழந்தைகள் கட்டில்', 'furniture', 'loc_kids_bed', 'Royaloak', 'Wood Bunk', 29000, 0, 0, 12],
  ['Sheesham Shoe Rack', 'செருப்பு அலமாரி', 'furniture', 'loc_living', 'Urban Ladder', 'Rattan 3T', 7800, 0, 0, 10],
  ['Pooja Mandapam Unit', 'பூஜை மண்டபம்', 'furniture', 'loc_living', 'Madurai Crafts', 'Teak Wall Unit', 18500, 0, 0, 25],
  ['Bosch Impact Drill Kit (13mm)', 'Bosch துளையிடும் கருவி', 'tools', 'loc_box_tools', 'Bosch', 'GSB 501', 4299, 550, 0.05, 10],
  ['Stanley 46-pc Socket Wrench Set', 'Stanley கருவிப் பெட்டி', 'tools', 'loc_box_tools', 'Stanley', 'STMT74101', 2950],
  ['Bathla 6-Step Aluminium Ladder', 'ஏணி (6 படி)', 'tools', 'loc_utility', 'Bathla', 'Advance 6', 4490],
  ['Taparia Insulated Screwdriver Set', 'ஸ்க்ரூடிரைவர் தொகுப்பு', 'tools', 'loc_box_tools', 'Taparia', '814 Set', 650],
  ['Digital Clamp Multimeter', 'மல்டிமீட்டர்', 'tools', 'loc_box_tools', 'Meco', '27-Auto', 1890],
  ['Black+Decker Cordless Driver', 'கார்ட்லெஸ் டிரைவர்', 'tools', 'loc_box_tools', 'Black+Decker', 'BD40K4', 2199],
  ['Steelbird Air Helmet', 'ஹெல்மெட்', 'vehicle_accessories', 'loc_utility', 'Steelbird', 'SBA-7', 1950],
  ['Michelin Portable Tyre Inflator', 'டயர் காற்றுப் பம்ப்', 'vehicle_accessories', 'loc_box_tools', 'Michelin', '12266', 3200],
  ['70mai Dash Cam Pro Plus', 'டேஷ் கேமரா', 'vehicle_accessories', 'loc_study', '70mai', 'A500S', 11999],
  ['Heavy-Duty Bike Lock Chain', 'வாகனப் பூட்டு', 'vehicle_accessories', 'loc_utility', 'Godrej', 'MotoLock', 1450],
  ['22K Gold Thali Chain (48g)', '22K தங்கத் தாலி சங்கிலி', 'jewellery_valuables', 'loc_safe', 'GRT Jewellers', 'BIS 916', 345000],
  ['22K Gold Bangles (Pair, 24g)', 'தங்க வளையல் இணை', 'jewellery_valuables', 'loc_safe', 'Tanishq', 'BIS 916', 178000],
  ['Silver Pooja Lamp Set (850g)', 'வெள்ளி குத்துவிளக்கு', 'jewellery_valuables', 'loc_safe', 'Lalithaa', '925 Silver', 78000],
  ['Diamond Nose Pin & Studs', 'வைரத் தோடு', 'jewellery_valuables', 'loc_safe', 'Tanishq', 'IGI Cert', 46000],
  ['Original Sale Deed (Chennai Home)', 'வீட்டுப் பத்திரம்', 'documents', 'loc_safe', 'TN Reg Dept', 'Doc #4412/2018', 0],
  ['Passports & Birth Certificates Folder', 'கடவுச்சீட்டு கோப்பு', 'documents', 'loc_safe', 'Govt of India', 'Family Folder', 0],
  ['Home Insurance Policy Paper', 'வீட்டுக் காப்பீட்டு ஆவணம்', 'documents', 'loc_safe', 'HDFC Ergo', 'POL-2026-8841', 0],
  ['Vehicle RC & Insurance Originals', 'வாகன RC கோப்பு', 'documents', 'loc_safe', 'RTO Chennai', 'TN-09', 0],
  ['RO Spare Sediment Cartridges (Pack 3)', 'RO உதிரி வடிகட்டிகள்', 'consumables', 'loc_utility', 'Kent RO', 'Sediment 10"', 950],
  ['ABC Fire Extinguisher 2kg', 'தீயணைப்பான் 2kg', 'consumables', 'loc_kitchen', 'Ceasefire', 'ABC-2KG', 1850],
  ['LPG Gas Leak Detector Alarm', 'எரிவாயு கசிவு அலாரம்', 'consumables', 'loc_kitchen', 'Honeywell', 'GLD-10', 2400],
  ['First Aid Kit Box (Complete)', 'முதலுதவிப் பெட்டி', 'consumables', 'loc_kitchen_upper', 'Apollo', 'Home Care', 799],
  ['Parents Home: Whirlpool 240L Fridge', 'பெற்றோர் வீடு ஃபிரிட்ஜ்', 'kitchen', 'loc_parents', 'Whirlpool', 'NeoFresh 240', 21500, 160, 10, 10],
  ['Parents Home: Carrier 1.5T AC', 'பெற்றோர் வீடு ஏசி', 'cooling_heating', 'loc_parents', 'Carrier', 'Ester Cxi', 36000, 1480, 4, 10],
  ['Parents Home: Prestige Wet Grinder', 'பெற்றோர் வீடு கிரைண்டர்', 'kitchen', 'loc_parents', 'Prestige', 'PWG 07', 6500, 150, 0.5, 10],
  ['Rental 3B: Havells 15L Geyser', 'வாடகை வீடு கீசர்', 'cooling_heating', 'loc_rental', 'Havells', 'Monza EC 15L', 8990, 2000, 0.5, 8],
  ['Rental 3B: Crompton 3 Ceiling Fans', 'வாடகை வீடு மின்விசிறிகள்', 'cooling_heating', 'loc_rental', 'Crompton', 'Surebreeze x3', 6600, 75, 8, 10],
];

export async function seedDemoHousehold(force = false): Promise<boolean> {
  if (!force) {
    try {
      const existingCount = await db.items.count();
      if (existingCount > 0) return false;
    } catch {
      // continue seeding
    }
  } else {
    await Promise.all(db.tables.map((t) => t.clear()));
  }

  const today = dateOnly(new Date());
  const now = new Date().toISOString();

  const locations: LocationNode[] = [
    { id: 'loc_home', name: 'Chennai Home', nameTa: 'சென்னை வீடு', kind: 'property', propertyKind: 'home', parentId: null, address: 'Adyar, Chennai 600020', qrCode: buildQrPayload('location', 'loc_home'), createdAt: now, updatedAt: now },
    { id: 'loc_parents', name: "Parents' Home (Madurai)", nameTa: 'பெற்றோர் வீடு (மதுரை)', kind: 'property', propertyKind: 'parents_home', parentId: null, address: 'KK Nagar, Madurai 625020', qrCode: buildQrPayload('location', 'loc_parents'), createdAt: now, updatedAt: now },
    { id: 'loc_rental', name: 'Rental Flat 3B', nameTa: 'வாடகை வீடு 3B', kind: 'property', propertyKind: 'rental', parentId: null, address: 'Velachery, Chennai 600042', isRentalUnit: true, tenantName: 'Arjun Raman', qrCode: buildQrPayload('location', 'loc_rental'), createdAt: now, updatedAt: now },
    { id: 'loc_kitchen', name: 'Kitchen', nameTa: 'சமையலறை', kind: 'room', parentId: 'loc_home', qrCode: buildQrPayload('location', 'loc_kitchen'), createdAt: now, updatedAt: now },
    { id: 'loc_kitchen_counter', name: 'Granite Counter', nameTa: 'கவுண்டர் மேடை', kind: 'shelf', parentId: 'loc_kitchen', qrCode: buildQrPayload('location', 'loc_kitchen_counter'), createdAt: now, updatedAt: now },
    { id: 'loc_kitchen_upper', name: 'Upper Cabinet', nameTa: 'மேல் அலமாரி', kind: 'shelf', parentId: 'loc_kitchen', qrCode: buildQrPayload('location', 'loc_kitchen_upper'), createdAt: now, updatedAt: now },
    { id: 'loc_living', name: 'Living Room', nameTa: 'வரவேற்பறை', kind: 'room', parentId: 'loc_home', qrCode: buildQrPayload('location', 'loc_living'), createdAt: now, updatedAt: now },
    { id: 'loc_dining', name: 'Dining Hall', nameTa: 'சாப்பாட்டு அறை', kind: 'room', parentId: 'loc_home', qrCode: buildQrPayload('location', 'loc_dining'), createdAt: now, updatedAt: now },
    { id: 'loc_master_bed', name: 'Master Bedroom', nameTa: 'முதன்மை படுக்கையறை', kind: 'room', parentId: 'loc_home', qrCode: buildQrPayload('location', 'loc_master_bed'), createdAt: now, updatedAt: now },
    { id: 'loc_kids_bed', name: 'Kids Bedroom', nameTa: 'குழந்தைகள் அறை', kind: 'room', parentId: 'loc_home', qrCode: buildQrPayload('location', 'loc_kids_bed'), createdAt: now, updatedAt: now },
    { id: 'loc_study', name: 'Home Study', nameTa: 'படிப்பறை', kind: 'room', parentId: 'loc_home', qrCode: buildQrPayload('location', 'loc_study'), createdAt: now, updatedAt: now },
    { id: 'loc_utility', name: 'Utility & Balcony', nameTa: 'பயன்பாட்டு அறை', kind: 'room', parentId: 'loc_home', qrCode: buildQrPayload('location', 'loc_utility'), createdAt: now, updatedAt: now },
    { id: 'loc_bath_main', name: 'Master Bathroom', nameTa: 'முதன்மை குளியலறை', kind: 'room', parentId: 'loc_home', qrCode: buildQrPayload('location', 'loc_bath_main'), createdAt: now, updatedAt: now },
    { id: 'loc_bath_guest', name: 'Guest Bathroom', nameTa: 'விருந்தினர் குளியலறை', kind: 'room', parentId: 'loc_home', qrCode: buildQrPayload('location', 'loc_bath_guest'), createdAt: now, updatedAt: now },
    { id: 'loc_safe', name: 'Bedroom Locker Safe', nameTa: 'பாதுகாப்புப் பெட்டி', kind: 'container', parentId: 'loc_master_bed', qrCode: buildQrPayload('location', 'loc_safe'), createdAt: now, updatedAt: now },
    { id: 'loc_box_tools', name: 'Toolbox Shelf', nameTa: 'கருவிப் பெட்டி', kind: 'container', parentId: 'loc_utility', qrCode: buildQrPayload('location', 'loc_box_tools'), createdAt: now, updatedAt: now },
  ];

  const items: Item[] = await Promise.all(
    DEMO_SPECS.map(async (spec, i) => {
      const [name, nameTa, category, locationId, brand, model, price, powerWatts, dailyUsageHours, lifetime] = spec;
      const id = `demo_item_${String(i + 1).padStart(2, '0')}`;
      const purchaseOffset = -((i * 47 + 60) % 1400);
      const purchaseDate = addDays(today, purchaseOffset);
      const installationDate = category === 'cooling_heating' || name.includes('RO') ? addDays(purchaseDate, 4) : undefined;
      const isLent = name.includes('Bosch Impact Drill');
      const isBoschWm = name.includes('Washing Machine');

      return {
        id,
        name,
        nameTa,
        category,
        locationId,
        brand,
        model,
        serialNumber: await encryptText(`${brand.slice(0, 3).toUpperCase()}-2025-${1000 + i * 17}`),
        purchaseDate,
        installationDate,
        seller: i % 3 === 0 ? 'Reliance Digital' : i % 3 === 1 ? 'Viveks Chennai' : 'Amazon India',
        gstNumber: i % 2 === 0 ? await encryptText('33AABCU9603R1ZM') : undefined,
        invoiceNumber: `INV-2025-${2100 + i}`,
        price,
        gstAmount: price > 0 ? Math.round(price * 0.18 * 100) / 100 : undefined,
        currentEstimatedValue: price > 0 ? Math.round(price * 0.72) : undefined,
        paymentMode: i % 4 === 0 ? 'card' : i % 4 === 1 ? 'upi' : i % 4 === 2 ? 'emi' : 'cash',
        quantity: 1,
        condition: isBoschWm ? 'needs_repair' : i % 7 === 0 ? 'fair' : 'good',
        status: isLent ? 'lent_out' : isBoschWm ? 'in_repair' : 'in_use',
        powerWatts: powerWatts && powerWatts > 0 ? powerWatts : undefined,
        dailyUsageHours: dailyUsageHours && dailyUsageHours > 0 ? dailyUsageHours : undefined,
        expectedLifetimeYears: lifetime,
        ownerMemberId: i % 2 === 0 ? 'member_owner' : 'member_spouse',
        tags: [category === 'jewellery_valuables' ? 'insured' : 'demo', locationId.replace('loc_', '')],
        customFields: (category === 'cooling_heating' ? { 'Star Rating': '5 Star' } : {}) as Record<string, string>,
        photoIds: [],
        qrCode: buildQrPayload('item', id),
        lending: isLent
          ? {
              borrowerName: 'Suresh (Neighbour 2A)',
              borrowerPhone: '9876543210',
              lentDate: addDays(today, -12),
              expectedReturnDate: addDays(today, -2),
              notes: 'Borrowed for curtain rod installation.',
            }
          : undefined,
        notes: await encryptText(`Demo household record (${name}).`),
        isDemo: true,
        createdAt: now,
        updatedAt: now,
      };
    }),
  );

  // Override key items' purchase dates so warranties hit 30/90/365 day buckets clearly
  const itemIdx = (namePart: string) => items.find((it) => it.name.includes(namePart))!;
  const fridge = itemIdx('Frost-Free Fridge');
  const ro = itemIdx('RO Purifier');
  const acMaster = itemIdx('Voltas 1.5T');
  const acKids = itemIdx('LG 1.5T');
  const wm = itemIdx('Washing Machine');
  const tv = itemIdx('Sony Bravia');
  const laptop = itemIdx('MacBook Air');
  const geyser = itemIdx('AO Smith');
  const mattress = itemIdx('Wakefit');

  fridge.purchaseDate = addDays(today, -345);
  acMaster.purchaseDate = addDays(today, -305);
  acMaster.installationDate = addDays(today, -300);
  ro.purchaseDate = addDays(today, -350);
  wm.purchaseDate = addDays(today, -1100);
  tv.purchaseDate = addDays(today, -220);
  laptop.purchaseDate = addDays(today, -140);
  geyser.purchaseDate = addDays(today, -400);

  const warranties: Warranty[] = [
    { id: 'w_fridge_prod', itemId: fridge.id, type: 'product', provider: 'LG India', startRule: 'purchase_date', durationMonths: 12, termsSummary: '1 year comprehensive (confirm exclusions with LG).', sourcePageNote: 'Warranty Card p.1', createdAt: now, updatedAt: now },
    { id: 'w_fridge_comp', itemId: fridge.id, type: 'component', componentName: 'Smart Inverter Compressor', provider: 'LG India', startRule: 'purchase_date', durationMonths: 120, termsSummary: 'Part only; labour/gas extra — check card.', sourcePageNote: 'Warranty Card p.2', createdAt: now, updatedAt: now },
    { id: 'w_ro_prod', itemId: ro.id, type: 'product', provider: 'Kent RO', startRule: 'purchase_date', durationMonths: 12, termsSummary: 'Filters/membrane consumables excluded.', createdAt: now, updatedAt: now },
    { id: 'w_ac_m_prod', itemId: acMaster.id, type: 'product', provider: 'Voltas', startRule: 'installation_date', durationMonths: 12, termsSummary: 'Starts from authorized installation date.', createdAt: now, updatedAt: now },
    { id: 'w_ac_m_comp', itemId: acMaster.id, type: 'component', componentName: 'Compressor', provider: 'Voltas', startRule: 'installation_date', durationMonths: 60, termsSummary: 'Verify annual service condition in booklet.', createdAt: now, updatedAt: now },
    { id: 'w_ac_k_ext', itemId: acKids.id, type: 'extended', provider: 'Croma / Reliance Care', startRule: 'purchase_date', durationMonths: 36, termsSummary: 'Extended protection plan stored locally.', createdAt: now, updatedAt: now },
    { id: 'w_tv_prod', itemId: tv.id, type: 'product', provider: 'Sony India', startRule: 'purchase_date', durationMonths: 12, createdAt: now, updatedAt: now },
    { id: 'w_lap_prod', itemId: laptop.id, type: 'product', provider: 'Apple India', startRule: 'purchase_date', durationMonths: 12, createdAt: now, updatedAt: now },
    { id: 'w_wm_prod', itemId: wm.id, type: 'product', provider: 'Bosch Home', startRule: 'purchase_date', durationMonths: 24, termsSummary: 'Expired product warranty.', createdAt: now, updatedAt: now },
    { id: 'w_mat_prod', itemId: mattress.id, type: 'product', provider: 'Wakefit', startRule: 'purchase_date', durationMonths: 120, createdAt: now, updatedAt: now },
    { id: 'w_geyser_tank', itemId: geyser.id, type: 'component', componentName: 'Inner Tank', provider: 'AO Smith', startRule: 'purchase_date', durationMonths: 84, createdAt: now, updatedAt: now },
  ];

  // AMC with missed visits
  const amcs: AmcContract[] = [
    {
      id: 'amc_ro_1',
      vendorName: 'AquaShield Service (RO)',
      vendorPhone: '98400 11223',
      itemIds: [ro.id],
      startDate: addDays(today, -270),
      endDate: addDays(today, 95),
      fee: 4800,
      paymentDate: addDays(today, -270),
      paymentMode: 'upi',
      visitsPromisedPerYear: 4,
      visits: [{ id: 'v_ro_1', date: addDays(today, -200), technician: 'Ramesh', notes: 'Replaced sediment cartridge.', completed: true }],
      scheduledVisitDates: [addDays(today, 12)],
      leadDays: [30, 7],
      vendorRating: 2,
      privateNotes: 'Technician missed Q2 & Q3 visits; follow up before renewal.',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'amc_ac_1',
      vendorName: 'Chennai CoolCare HVAC',
      vendorPhone: '98400 55667',
      itemIds: [acMaster.id, acKids.id],
      startDate: addDays(today, -120),
      endDate: addDays(today, 245),
      fee: 5400,
      paymentDate: addDays(today, -120),
      paymentMode: 'card',
      visitsPromisedPerYear: 3,
      visits: [{ id: 'v_ac_1', date: addDays(today, -95), technician: 'Prakash', notes: 'Foam jet cleaning done.', completed: true }],
      scheduledVisitDates: [addDays(today, 25)],
      leadDays: [30, 14, 7],
      vendorRating: 4,
      createdAt: now,
      updatedAt: now,
    },
  ];

  // Repeat-repair washing machine case (3 repairs in < 180 days)
  const serviceLogs: ServiceLog[] = [
    { id: 'srv_wm_1', itemId: wm.id, complaintDate: addDays(today, -140), channel: 'app', ticketNumber: 'BSH-88412', serviceCentre: 'Guindy Authorized SC', technician: 'Kumar', visitDates: [addDays(today, -138)], diagnosis: 'Drain pump jammed', partsReplaced: 'Drain pump assembly', costPaid: 2450, wasCharged: true, outcome: 'resolved', photoIds: [], createdAt: now, updatedAt: now },
    { id: 'srv_wm_2', itemId: wm.id, complaintDate: addDays(today, -75), channel: 'phone', ticketNumber: 'BSH-90124', serviceCentre: 'Guindy Authorized SC', technician: 'Kumar', visitDates: [addDays(today, -72)], diagnosis: 'Door latch sensor fault', partsReplaced: 'Interlock switch', costPaid: 1850, wasCharged: true, outcome: 'partially_resolved', photoIds: [], createdAt: now, updatedAt: now },
    { id: 'srv_wm_3', itemId: wm.id, complaintDate: addDays(today, -18), channel: 'website', ticketNumber: 'BSH-93810', serviceCentre: 'Guindy Authorized SC', technician: 'Senthil', visitDates: [addDays(today, -15)], diagnosis: 'Spin vibration / shock absorber wear', partsReplaced: 'Quoted ₹4,900', costPaid: 650, wasCharged: true, outcome: 'pending', followUpNote: 'Compare repair vs replace before approving.', photoIds: [], createdAt: now, updatedAt: now },
    { id: 'srv_ac_1', itemId: acMaster.id, amcId: 'amc_ac_1', complaintDate: addDays(today, -95), channel: 'phone', ticketNumber: 'CC-204', technician: 'Prakash', visitDates: [addDays(today, -95)], diagnosis: 'Routine AMC cleaning', costPaid: 0, wasCharged: false, outcome: 'resolved', photoIds: [], createdAt: now, updatedAt: now },
  ];

  const documents: DocumentAttachment[] = [
    { id: 'doc_fr_inv', itemId: fridge.id, kind: 'invoice', title: 'Reliance Digital GST Invoice — LG Fridge', mimeType: 'application/pdf', sizeBytes: 182400, compressed: false, exifStripped: true, ocrConfirmed: true, ocrText: await encryptText('Reliance Digital GSTIN 33AABCU9603R1ZM LG GL-S292RPZX ₹26,990'), createdAt: now, updatedAt: now },
    { id: 'doc_ac_war', itemId: acMaster.id, kind: 'warranty_card', title: 'Voltas AC Warranty Card (5yr Compressor)', mimeType: 'image/jpeg', sizeBytes: 94000, compressed: true, exifStripped: true, ocrConfirmed: true, ocrText: await encryptText('Voltas 183V Vectra 5 years compressor warranty from installation date'), createdAt: now, updatedAt: now },
    { id: 'doc_wm_srv', itemId: wm.id, kind: 'service_report', title: 'Bosch Ticket BSH-88412 Receipt', mimeType: 'image/jpeg', sizeBytes: 76000, compressed: true, exifStripped: true, isLowContrastThermal: true, ocrConfirmed: true, ocrText: await encryptText('Bosch Drain Pump 2450 paid thermal receipt'), createdAt: now, updatedAt: now },
  ];

  const reminders: AppReminderRecord[] = [
    { id: 'rem_ro', entityType: 'chore', entityId: ro.id, title: 'RO sediment & carbon filter check', titleTa: 'RO வடிகட்டி சரிபார்ப்பு', kind: 'chore', mode: 'both', dueDate: addDays(today, 5), intervalDays: 180, usageUnit: 'litres', currentUsage: 2700, dueUsage: 3000, intervalUsage: 3000, avgDailyUsage: 22, recurring: true, leadDays: [30, 7, 1], important: true, enabled: true, snoozeCount: 0, assignedMemberId: 'member_owner', ruleSource: 'Check your manual', completionHistory: [], createdAt: now, updatedAt: now },
    { id: 'rem_ac', entityType: 'chore', entityId: acMaster.id, title: 'AC dust filter cleaning', titleTa: 'ஏசி வடிகட்டி சுத்தம்', kind: 'service', mode: 'date', dueDate: addDays(today, -2), intervalDays: 30, recurring: true, leadDays: [7, 1], important: false, enabled: true, snoozeCount: 0, assignedMemberId: 'member_spouse', ruleSource: 'Check your manual', completionHistory: [], createdAt: now, updatedAt: now },
    { id: 'rem_amc_ro', entityType: 'amc', entityId: 'amc_ro_1', title: 'Call AquaShield for pending AMC visits', titleTa: 'நிலுவையில் உள்ள AMC வருகைக்கு அழைக்கவும்', kind: 'amc', mode: 'date', dueDate: addDays(today, 1), recurring: false, leadDays: [3, 1], important: true, enabled: true, snoozeCount: 0, assignedMemberId: 'member_owner', ruleSource: 'AMC contract record', completionHistory: [], createdAt: now, updatedAt: now },
    { id: 'rem_tax', entityType: 'renewal', entityId: 'ren_tax', title: 'Property tax half-yearly due — verify on bill', titleTa: 'சொத்து வரி — ரசீதில் சரிபார்க்கவும்', kind: 'renewal', mode: 'date', dueDate: addDays(today, 19), intervalDays: 182, recurring: true, leadDays: [30, 14, 7, 1], important: true, enabled: true, snoozeCount: 0, assignedMemberId: 'member_owner', ruleSource: 'Verify on official portal', completionHistory: [], createdAt: now, updatedAt: now },
    { id: 'rem_fire', entityType: 'chore', entityId: 'demo_item_73', title: 'Fire extinguisher pressure gauge check', titleTa: 'தீயணைப்பான் சரிபார்ப்பு', kind: 'safety', mode: 'date', dueDate: addDays(today, 45), intervalDays: 180, recurring: true, leadDays: [30, 7], important: true, enabled: true, snoozeCount: 0, ruleSource: 'Check cylinder label', completionHistory: [], createdAt: now, updatedAt: now },
    { id: 'rem_lend', entityType: 'lending', entityId: itemIdx('Bosch Impact Drill').id, title: 'Follow up on lent Bosch Drill (Suresh)', titleTa: 'கடன் கொடுத்த Bosch துளையிடும் கருவி', kind: 'lending', mode: 'date', dueDate: addDays(today, -2), recurring: false, leadDays: [1], important: false, enabled: true, snoozeCount: 0, ruleSource: 'User lending log', completionHistory: [], createdAt: now, updatedAt: now },
  ];

  const renewals: AdminRenewal[] = [
    { id: 'ren_tax', title: 'Greater Chennai Property Tax', titleTa: 'சென்னை சொத்து வரி', category: 'property_tax', dueDate: addDays(today, 19), amountEstimate: 4200, officialPortalUrl: 'https://chennaicorporation.gov.in/', intervalDays: 182, propertyId: 'loc_home', notes: 'Verify due date on your official assessment notice.', createdAt: now, updatedAt: now },
    { id: 'ren_ins', title: 'Home Structure & Contents Insurance', titleTa: 'வீட்டுக் காப்பீடு புதுப்பிப்பு', category: 'insurance', dueDate: addDays(today, 78), amountEstimate: 6800, intervalDays: 365, propertyId: 'loc_home', notes: 'Verify policy number & sum insured on schedule.', createdAt: now, updatedAt: now },
    { id: 'ren_soc', title: 'Apartment Maintenance (Adyar)', titleTa: 'அடுக்குமாடி பராமரிப்பு கட்டணம்', category: 'society_maintenance', dueDate: addDays(today, 12), amountEstimate: 3500, intervalDays: 30, propertyId: 'loc_home', createdAt: now, updatedAt: now },
    { id: 'ren_bb', title: 'Fiber Broadband Plan', titleTa: 'இணைய இணைப்பு', category: 'broadband', dueDate: addDays(today, 14), amountEstimate: 1179, intervalDays: 30, propertyId: 'loc_home', createdAt: now, updatedAt: now },
  ];

  const gasLogs: GasCylinderLog[] = [
    { id: 'gas_1', deliveryDate: addDays(today, -126), provider: 'Indane', cost: 910, createdAt: now, updatedAt: now },
    { id: 'gas_2', deliveryDate: addDays(today, -82), provider: 'Indane', cost: 910, createdAt: now, updatedAt: now },
    { id: 'gas_3', deliveryDate: addDays(today, -36), provider: 'Indane', cost: 915, createdAt: now, updatedAt: now },
  ];

  const checklists: ChecklistItem[] = [
    ...DEFAULT_AWAY_CHECKLIST.map((c, i) => ({ ...c, id: `chk_away_${i}`, updatedAt: now })),
    ...DEFAULT_VISITOR_CHECKLIST.map((c, i) => ({ ...c, id: `chk_vis_${i}`, updatedAt: now })),
  ];

  const brands: BrandContact[] = STARTER_BRAND_DIRECTORY.map((b, i) => ({
    ...b,
    id: `brand_${i + 1}`,
    createdAt: now,
    updatedAt: now,
  }));

  const members: FamilyMember[] = [
    { id: 'member_owner', name: 'Karthik (Owner)', role: 'owner', phone: '98400 00001', hiddenCategories: [], createdAt: now, updatedAt: now },
    { id: 'member_spouse', name: 'Priya (Editor)', role: 'editor', phone: '98400 00002', hiddenCategories: [], createdAt: now, updatedAt: now },
    { id: 'member_parent', name: 'Appa (Viewer)', role: 'viewer', phone: '98400 00003', hiddenCategories: ['jewellery_valuables'], createdAt: now, updatedAt: now },
  ];

  const handoverDraft: Omit<RentalHandover, 'sha256Hash'> = {
    id: 'ho_rental_3b',
    propertyId: 'loc_rental',
    kind: 'move_in',
    date: addDays(today, -180),
    landlordName: 'Karthik',
    tenantName: 'Arjun Raman',
    electricityReading: '12450 kWh',
    waterReading: '310 kL',
    gasReading: 'N/A (Cylinder)',
    fixtures: ['Havells 15L Geyser', '3x Crompton Ceiling Fans', 'Curtain rods', '2 sets of main door keys'],
    rows: [
      { id: 'hor_1', room: 'Living Room', itemName: 'Walls & emulsion paint', condition: 'good', notes: 'Freshly painted before handover', timestamp: now },
      { id: 'hor_2', room: 'Kitchen', itemName: 'Granite slab & sink tap', condition: 'good', timestamp: now },
      { id: 'hor_3', room: 'Master Bedroom', itemName: 'Wardrobe lock', condition: 'minor_wear', notes: 'Slightly stiff key', timestamp: now },
    ],
    landlordConfirmedAt: addDays(today, -180) + 'T10:30:00Z',
    tenantConfirmedAt: addDays(today, -180) + 'T10:35:00Z',
    createdAt: now,
    updatedAt: now,
  };
  const handovers: RentalHandover[] = [{ ...handoverDraft, sha256Hash: await computeHandoverHash(handoverDraft) }];

  const movingBoxes: MovingBox[] = [
    { id: 'box_1', label: 'Kitchen Fragile — Dinnerware', qrCode: buildQrPayload('box', 'box_1'), sourceRoom: 'Kitchen', destinationRoom: 'Kitchen', contents: ['Bone china plates (12)', 'Steel tumblers (10)', 'Glass bowls (6)'], fragile: true, unpacked: false, createdAt: now, updatedAt: now },
    { id: 'box_2', label: 'Study — Cables & Chargers', qrCode: buildQrPayload('box', 'box_2'), sourceRoom: 'Home Study', destinationRoom: 'Home Study', contents: ['USB-C hubs', 'Laptop chargers', 'Ethernet cables', 'External SSD'], fragile: false, unpacked: true, createdAt: now, updatedAt: now },
    { id: 'box_3', label: 'Pooja Items & Brass Lamps', qrCode: buildQrPayload('box', 'box_3'), sourceRoom: 'Living Room', destinationRoom: 'Living Room', contents: ['Brass kamakshi lamp', 'Bell', 'Agarbatthi stand'], fragile: true, unpacked: false, createdAt: now, updatedAt: now },
  ];

  await db.transaction('rw', db.tables, async () => {
    await db.locations.bulkPut(locations);
    await db.items.bulkPut(items);
    await db.documents.bulkPut(documents);
    await db.warranties.bulkPut(warranties);
    await db.amcs.bulkPut(amcs);
    await db.serviceLogs.bulkPut(serviceLogs);
    await db.reminders.bulkPut(reminders);
    await db.renewals.bulkPut(renewals);
    await db.gasLogs.bulkPut(gasLogs);
    await db.checklists.bulkPut(checklists);
    await db.brands.bulkPut(brands);
    await db.members.bulkPut(members);
    await db.handovers.bulkPut(handovers);
    await db.movingBoxes.bulkPut(movingBoxes);
    await db.settings.put({ key: 'emergencyCard', value: DEFAULT_EMERGENCY_CARD });
    await db.auditLogs.put({
      id: randomId('aud'),
      timestamp: now,
      actorMemberId: 'member_owner',
      action: 'create',
      entityType: 'system',
      entityId: 'demo',
      summary: `Seeded fictional demo household (${items.length} items across ${locations.length} locations).`,
    });
  });

  try {
    localStorage.setItem(STORAGE_KEYS.seeded, '1');
  } catch {
    // ignore
  }
  return true;
}
