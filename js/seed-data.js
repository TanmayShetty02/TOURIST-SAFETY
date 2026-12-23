/**
 * YatraGuard — Verified Mysuru Pilot Data & Multi-City Schema
 *
 * Stored in Firestore under:
 *   cities/{cityId}
 *   cities/{cityId}/places/{placeId}
 *   zones/{zoneId}
 *
 * ACCURACY POLICY:
 * - Only verified coordinates & phone numbers supplied for the Mysuru pilot are included.
 * - Where a phone number is not yet verified, `phone: null` and `verifiedPhone: false` so UI shows "Call 112".
 * - Sample geo-fence zones are explicitly flagged `isSample: true` for Admin ground-survey verification.
 */

export const SEED_CITIES = [
  {
    id: 'mysuru',
    name: 'Mysuru',
    displayName: 'Mysuru (Mysore)',
    state: 'Karnataka',
    country: 'India',
    center: { lat: 12.3052, lng: 76.6552 },
    defaultZoom: 12,
    status: 'pilot',
    description: 'Active YatraGuard pilot city with verified heritage, hill, lake, and garden destinations.'
  },
  {
    id: 'coorg',
    name: 'Coorg (Kodagu)',
    displayName: 'Coorg (Kodagu)',
    state: 'Karnataka',
    country: 'India',
    center: { lat: 12.4244, lng: 75.7382 },
    defaultZoom: 11,
    status: 'planned',
    description: 'Planned next region. Add verified places & ground-surveyed zone boundaries via Admin.'
  }
];

/**
 * Exact 6 seeded places for "Explore Mysuru"
 */
export const SEED_MYSURU_PLACES = [
  {
    id: 'mysuru-palace',
    cityId: 'mysuru',
    name: 'Mysuru Palace',
    shortName: 'Mysuru Palace',
    lat: 12.3052,
    lng: 76.6552,
    category: 'Heritage',
    description: 'Iconic Indo-Saracenic royal palace in the heart of Mysuru, illuminated on Sunday evenings and major festivals.',
    safetyTips: [
      'Stay with your group during evening illumination crowds near the gates.',
      'Keep valuables zipped and carry water during midday visits.',
      'Note the nearest exit gate and police help desk upon entry.'
    ],
    police: {
      name: 'New Devaraja Police Station',
      lat: 12.3079,
      lng: 76.6471,
      phone: null,
      verified: true,
      phoneVerified: false
    },
    hospital: {
      name: 'K R Hospital, Irwin Road',
      lat: 12.3140,
      lng: 76.6507,
      phone: null,
      verified: true,
      phoneVerified: false
    }
  },
  {
    id: 'chamundeshwari-temple',
    cityId: 'mysuru',
    name: 'Chamundeshwari Temple, Chamundi Hill',
    shortName: 'Chamundi Hill',
    lat: 12.2725,
    lng: 76.6707,
    category: 'Hill & Temple',
    description: 'Sacred hilltop temple overlooking Mysuru, reachable by road or the famous stone steps ascent.',
    safetyTips: [
      'Watch footing on steep and wet stone steps; wear sturdy footwear.',
      'Do not feed or provoke bonnet macaques near the steps and parking.',
      'Start descending before dusk if walking the steps; carry a flashlight and water.'
    ],
    police: {
      name: 'Chamundi Hill Police Station',
      lat: 12.2745,
      lng: 76.6705,
      phone: null,
      verified: true,
      phoneVerified: false
    },
    hospital: {
      name: 'Nirmala Multispecialty Hospital',
      lat: 12.2906,
      lng: 76.7051,
      phone: '+91 821 401 4800',
      verified: true,
      phoneVerified: true
    }
  },
  {
    id: 'mysuru-zoo',
    cityId: 'mysuru',
    name: 'Mysuru Zoo',
    shortName: 'Mysuru Zoo',
    lat: 12.3024,
    lng: 76.6638,
    category: 'Wildlife Park',
    description: 'Sri Chamarajendra Zoological Gardens — one of India’s oldest and best-maintained zoos on a shaded walking circuit.',
    safetyTips: [
      'Stay strictly behind safety railings and never lean into enclosures.',
      'Stay hydrated and use shaded rest stops on the 3+ km walking loop.',
      'Keep children close near entrance plazas and battery-buggy lanes.'
    ],
    police: {
      name: 'Krishnaraja Police Station',
      lat: 12.2979,
      lng: 76.6506,
      phone: '+91 821 241 8119',
      verified: true,
      phoneVerified: true
    },
    hospital: {
      name: 'Gopala Gowda Shanthaveri Memorial Hospital',
      lat: 12.3085,
      lng: 76.6678,
      phone: '+91 821 400 1600',
      verified: true,
      phoneVerified: true
    }
  },
  {
    id: 'karanji-lake',
    cityId: 'mysuru',
    name: 'Karanji Lake',
    shortName: 'Karanji Lake',
    lat: 12.3039,
    lng: 76.6727,
    category: 'Lake & Nature',
    description: 'Peaceful urban lake and nature park with a shaded walking path, butterfly park, and walk-through aviary.',
    safetyTips: [
      'Stay on designated shoreline walkways; avoid stepping onto soft muddy banks.',
      'Check closing hours before starting a full perimeter walk.',
      'Wear mosquito repellent near dusk and carry drinking water.'
    ],
    police: {
      name: 'Krishnaraja Police Station',
      lat: 12.2979,
      lng: 76.6506,
      phone: '+91 821 241 8119',
      verified: true,
      phoneVerified: true
    },
    hospital: {
      name: 'Gopala Gowda Shanthaveri Memorial Hospital',
      lat: 12.3085,
      lng: 76.6678,
      phone: '+91 821 400 1600',
      verified: true,
      phoneVerified: true
    }
  },
  {
    id: 'st-philomenas-cathedral',
    cityId: 'mysuru',
    name: "St. Philomena's Cathedral",
    shortName: "St. Philomena's",
    lat: 12.3210,
    lng: 76.6581,
    category: 'Heritage',
    description: 'Neo-Gothic Catholic cathedral inspired by Cologne Cathedral, featuring tall twin spires and stained-glass windows.',
    safetyTips: [
      'Use marked pedestrian crossings on the busy approach roads.',
      'Maintain quiet respect inside the cathedral and follow visitor signage.',
      'Keep bags secure and park only in authorised bays.'
    ],
    police: {
      name: 'Mandi Police Station',
      lat: 12.3163,
      lng: 76.6541,
      phone: '+91 821 241 8313',
      verified: true,
      phoneVerified: true
    },
    hospital: {
      name: 'K R Hospital, Irwin Road',
      lat: 12.3140,
      lng: 76.6507,
      phone: null,
      verified: true,
      phoneVerified: false
    }
  },
  {
    id: 'brindavan-gardens',
    cityId: 'mysuru',
    name: 'Brindavan Gardens, KRS, Mandya district',
    shortName: 'Brindavan Gardens',
    lat: 12.4233,
    lng: 76.5745,
    category: 'Garden & Dam',
    description: 'Terraced ornamental gardens below the Krishna Raja Sagara (KRS) dam, known for evening musical fountains.',
    safetyTips: [
      'Stay clear of dam spillway gates and restricted water-edge embankments.',
      'Watch footing on wet garden steps and poorly lit return paths after the fountain show.',
      'Mobile traffic congestion is common in evenings—pre-arrange your pickup point.'
    ],
    police: {
      name: 'Not yet verified — Call 112',
      lat: null,
      lng: null,
      phone: null,
      verified: false,
      phoneVerified: false
    },
    hospital: {
      name: 'Government Hospital, KRS',
      lat: 12.4073,
      lng: 76.5718,
      phone: null,
      verified: true,
      phoneVerified: false
    }
  }
];

/**
 * Mysuru trails / walking routes (replaces old Coorg trails)
 */
export const SEED_MYSURU_TRAILS = [
  {
    id: 'chamundi-steps',
    cityId: 'mysuru',
    name: 'Chamundi Hill Steps & Summit Loop',
    distanceKm: 3.4,
    difficulty: 'Moderate',
    estMinutes: 90,
    start: { lat: 12.2788, lng: 76.6701 },
    end: { lat: 12.2725, lng: 76.6707 },
    waypoints: [
      [12.2788, 76.6701],
      [12.2772, 76.6704],
      [12.2755, 76.6710],
      [12.2740, 76.6706],
      [12.2725, 76.6707]
    ],
    notes: 'Popular stone-step ascent. Start early, avoid dusk descent, stay hydrated.'
  },
  {
    id: 'karanji-lake-walk',
    cityId: 'mysuru',
    name: 'Karanji Lake Nature Walk',
    distanceKm: 2.8,
    difficulty: 'Easy',
    estMinutes: 60,
    start: { lat: 12.3039, lng: 76.6727 },
    end: { lat: 12.3055, lng: 76.6745 },
    waypoints: [
      [12.3039, 76.6727],
      [12.3029, 76.6742],
      [12.3042, 76.6756],
      [12.3055, 76.6745],
      [12.3039, 76.6727]
    ],
    notes: 'Flat shaded lakeside walk. Stay on designated trails and away from wet banks.'
  },
  {
    id: 'heritage-palace-cathedral',
    cityId: 'mysuru',
    name: 'Palace to St. Philomena’s Heritage Walk',
    distanceKm: 2.3,
    difficulty: 'Easy',
    estMinutes: 45,
    start: { lat: 12.3052, lng: 76.6552 },
    end: { lat: 12.3210, lng: 76.6581 },
    waypoints: [
      [12.3052, 76.6552],
      [12.3095, 76.6550],
      [12.3145, 76.6562],
      [12.3182, 76.6570],
      [12.3210, 76.6581]
    ],
    notes: 'Urban heritage walk connecting Mysuru Palace and St. Philomena’s Cathedral.'
  },
  {
    id: 'zoo-karanji-circuit',
    cityId: 'mysuru',
    name: 'Mysuru Zoo & Karanji Lake Circuit',
    distanceKm: 3.1,
    difficulty: 'Easy',
    estMinutes: 75,
    start: { lat: 12.3024, lng: 76.6638 },
    end: { lat: 12.3039, lng: 76.6727 },
    waypoints: [
      [12.3024, 76.6638],
      [12.3020, 76.6672],
      [12.3030, 76.6700],
      [12.3039, 76.6727]
    ],
    notes: 'Family-friendly green corridor with nearby verified police & hospital support.'
  },
  {
    id: 'brindavan-evening-circuit',
    cityId: 'mysuru',
    name: 'Brindavan Gardens Walking Circuit',
    distanceKm: 2.5,
    difficulty: 'Easy',
    estMinutes: 60,
    start: { lat: 12.4233, lng: 76.5745 },
    end: { lat: 12.4233, lng: 76.5745 },
    waypoints: [
      [12.4233, 76.5745],
      [12.4220, 76.5760],
      [12.4208, 76.5742],
      [12.4221, 76.5729],
      [12.4233, 76.5745]
    ],
    notes: 'Avoid spillway gates and poorly lit edges after dark. Police station not yet verified — call 112.'
  }
];

/**
 * Editable SAMPLE geo-fence zones around Mysuru pilot points (replaces old Coorg samples).
 * Marked clearly with `isSample: true` so admins know to verify boundaries on the ground.
 */
export const SEED_MYSURU_ZONES = [
  {
    id: 'zone-chamundi-steep-sample',
    cityId: 'mysuru',
    name: 'Chamundi Hill Steep Slope (SAMPLE)',
    type: 'risk',
    category: 'Cliff / Steep Slope',
    riskLevel: 'high',
    lat: 12.2756,
    lng: 76.6712,
    radiusM: 280,
    isSample: true,
    notes: 'SAMPLE pilot boundary — verify by Admin ground survey. Slippery steps & steep edge caution.'
  },
  {
    id: 'zone-palace-safe-sample',
    cityId: 'mysuru',
    name: 'Mysuru Palace Heritage Core (SAMPLE)',
    type: 'safe',
    category: 'Heritage Safe Zone',
    riskLevel: 'safe',
    lat: 12.3052,
    lng: 76.6552,
    radiusM: 450,
    isSample: true,
    notes: 'SAMPLE pilot safe zone around Mysuru Palace precincts with high footfall & patrol presence.'
  },
  {
    id: 'zone-karanji-shore-sample',
    cityId: 'mysuru',
    name: 'Karanji Lake Shoreline Caution (SAMPLE)',
    type: 'risk',
    category: 'Waterbody / Soft Bank',
    riskLevel: 'moderate',
    lat: 12.3046,
    lng: 76.6749,
    radiusM: 220,
    isSample: true,
    notes: 'SAMPLE pilot zone — verify by Admin ground survey. Stay on fenced walking path.'
  },
  {
    id: 'zone-krs-spillway-sample',
    cityId: 'mysuru',
    name: 'KRS Dam Spillway Vicinity (SAMPLE)',
    type: 'risk',
    category: 'Water / Dam',
    riskLevel: 'high',
    lat: 12.4209,
    lng: 76.5724,
    radiusM: 320,
    isSample: true,
    notes: 'SAMPLE pilot boundary — verify by Admin ground survey. Restricted high-flow dam edge.'
  }
];

export const SEED_WEATHER_ALERTS = [
  {
    id: 'alert-mysuru-heat-sample',
    cityId: 'mysuru',
    zoneName: 'Chamundi Hill & Open Heritage Sites',
    severity: 'moderate',
    title: 'Afternoon Heat Advisory (Sample)',
    message: 'Sample advisory: Carry water, wear a cap, and avoid climbing Chamundi Hill steps between 12:00 PM and 3:30 PM.',
    issuedBy: 'YatraGuard Pilot Admin',
    createdAt: Date.now() - 1000 * 60 * 90,
    active: true,
    isSample: true
  }
];

export const SEED_BUDDY_GROUPS = [
  {
    id: 'MYS-4821',
    code: 'MYS-4821',
    name: 'Mysuru Weekend Explorers (Sample)',
    cityId: 'mysuru',
    memberUids: ['sample-buddy-1', 'sample-buddy-2'],
    members: {
      'sample-buddy-1': {
        uid: 'sample-buddy-1',
        name: 'Ananya Rao (Sample)',
        status: 'Exploring',
        lat: 12.3056,
        lng: 76.6559,
        updatedAt: Date.now() - 1000 * 60 * 7
      },
      'sample-buddy-2': {
        uid: 'sample-buddy-2',
        name: 'Rohan Shetty (Sample)',
        status: 'At Karanji Lake',
        lat: 12.3039,
        lng: 76.6725,
        updatedAt: Date.now() - 1000 * 60 * 14
      }
    },
    isSample: true
  }
];

/**
 * Derive deduplicated list of verified emergency help centres from seeded places
 * so SOS & Map always compute nearest police & hospital from the USER's ACTUAL GPS.
 */
export function extractHelpCentres(places) {
  const policeMap = new Map();
  const hospitalMap = new Map();

  for (const p of places) {
    if (p.police && p.police.verified && p.police.lat != null && p.police.lng != null) {
      const key = `${p.police.name}|${p.police.lat.toFixed(4)}|${p.police.lng.toFixed(4)}`;
      if (!policeMap.has(key)) {
        policeMap.set(key, {
          id: `pol-${policeMap.size + 1}`,
          type: 'police',
          name: p.police.name,
          lat: p.police.lat,
          lng: p.police.lng,
          phone: p.police.phone || null,
          phoneVerified: Boolean(p.police.phoneVerified),
          cityId: p.cityId || 'mysuru',
          nearPlace: p.shortName || p.name
        });
      }
    }
    if (p.hospital && p.hospital.verified && p.hospital.lat != null && p.hospital.lng != null) {
      const key = `${p.hospital.name}|${p.hospital.lat.toFixed(4)}|${p.hospital.lng.toFixed(4)}`;
      if (!hospitalMap.has(key)) {
        hospitalMap.set(key, {
          id: `hosp-${hospitalMap.size + 1}`,
          type: 'hospital',
          name: p.hospital.name,
          lat: p.hospital.lat,
          lng: p.hospital.lng,
          phone: p.hospital.phone || null,
          phoneVerified: Boolean(p.hospital.phoneVerified),
          cityId: p.cityId || 'mysuru',
          nearPlace: p.shortName || p.name
        });
      }
    }
  }

  return {
    police: Array.from(policeMap.values()),
    hospitals: Array.from(hospitalMap.values()),
    all: [...policeMap.values(), ...hospitalMap.values()]
  };
}
