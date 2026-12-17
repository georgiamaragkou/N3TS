import { NetMeta, SolidId, SolidMeta } from './types';

export const SOLIDS_CATALOG: SolidMeta[] = [
  {
    id: 'cube',
    name: 'Κύβος',
    shortName: 'Κύβος',
    accentColor: '#2563EB',
    pastelColor: '#93C5FD',
    hint: '6 ίσα τετράγωνα που κλείνουν χωρίς κενά.',
  },
  {
    id: 'rect_prism',
    name: 'Ορθογώνιο Παραλληλεπίπεδο',
    shortName: 'Παραλληλεπίπεδο',
    accentColor: '#059669',
    pastelColor: '#A7F3D0',
    hint: '6 ορθογώνιες έδρες (3 ζευγάρια ίσων απέναντι εδρών).',
  },
  {
    id: 'square_pyramid',
    name: 'Τετραγωνική Πυραμίδα',
    shortName: 'Τετρ. Πυραμίδα',
    accentColor: '#D97706',
    pastelColor: '#FDE68A',
    hint: '1 τετράγωνη βάση και 4 ίσα τρίγωνα που συναντιούνται στην κορυφή.',
  },
  {
    id: 'triangular_pyramid',
    name: 'Τριγωνική Πυραμίδα',
    shortName: 'Τριγ. Πυραμίδα',
    accentColor: '#7C3AED',
    pastelColor: '#DDD6FE',
    hint: '4 ίσα ισόπλευρα τρίγωνα που σχηματίζουν κλειστή πυραμίδα.',
  },
  {
    id: 'cylinder',
    name: 'Κύλινδρος',
    shortName: 'Κύλινδρος',
    accentColor: '#DB2777',
    pastelColor: '#FBCFE8',
    hint: '1 ορθογώνιο που τυλίγεται και 2 ίσοι κύκλοι στις απέναντι πλευρές.',
  },
  {
    id: 'cone',
    name: 'Κώνος',
    shortName: 'Κώνος',
    accentColor: '#EA580C',
    pastelColor: '#FED7AA',
    hint: '1 κυκλικός τομέας και 1 κυκλική βάση ενωμένη στο καμπύλο τόξο.',
  },
];

// Bright classroom pastel palette (high contrast with dark #1E293B outlines in AR & VR)
export const PASTEL_FACE_COLORS = [
  0x93c5fd, // Sky Blue
  0xa7f3d0, // Mint Green
  0xfde68a, // Soft Butter Yellow
  0xfbcfe8, // Pastel Pink
  0xddd6fe, // Soft Lavender
  0xfed7aa, // Warm Peach
];

// 4 nets per solid: 2 VALID + 2 INVALID (24 nets total)
export const NETS_BY_SOLID: Record<SolidId, NetMeta[]> = {
  cube: [
    {
      id: 'cube-0',
      solidId: 'cube',
      index: 0,
      label: 'Ανάπτυγμα 1',
      isValid: true,
      reasonGreek: 'Σταυρός: όλες οι 6 τετράγωνες έδρες κλείνουν τέλεια!',
    },
    {
      id: 'cube-1',
      solidId: 'cube',
      index: 1,
      label: 'Ανάπτυγμα 2',
      isValid: true,
      reasonGreek: 'Σκαλοπάτι: παρότι δεν μοιάζει με σταυρό, διπλώνει σε τέλειο κύβο!',
    },
    {
      id: 'cube-2',
      solidId: 'cube',
      index: 2,
      label: 'Ανάπτυγμα 3',
      isValid: false,
      reasonGreek: 'Δύο έδρες πέφτουν η μία πάνω στην άλλη και η κορυφή μένει ανοιχτή!',
    },
    {
      id: 'cube-3',
      solidId: 'cube',
      index: 3,
      label: 'Ανάπτυγμα 4',
      isValid: false,
      reasonGreek: '5 τετράγωνα στη σειρά: δύο έδρες επικαλύπτονται και μία πλευρά λείπει!',
    },
  ],
  rect_prism: [
    {
      id: 'rect_prism-0',
      solidId: 'rect_prism',
      index: 0,
      label: 'Ανάπτυγμα 1',
      isValid: true,
      reasonGreek: 'Οι απέναντι έδρες είναι ίσες και όλες οι ακμές ταιριάζουν ακριβώς!',
    },
    {
      id: 'rect_prism-1',
      solidId: 'rect_prism',
      index: 1,
      label: 'Ανάπτυγμα 2',
      isValid: true,
      reasonGreek: 'Εναλλακτικό ανάπτυγμα: τα πλαϊνά κλείνουν σωστά από την επάνω έδρα!',
    },
    {
      id: 'rect_prism-2',
      solidId: 'rect_prism',
      index: 2,
      label: 'Ανάπτυγμα 3',
      isValid: false,
      reasonGreek: 'Οι διαστάσεις δεν ταιριάζουν: τα πλαϊνά προεξέχουν και μένει κενό επάνω!',
    },
    {
      id: 'rect_prism-3',
      solidId: 'rect_prism',
      index: 3,
      label: 'Ανάπτυγμα 4',
      isValid: false,
      reasonGreek: 'Και τα δύο πλαϊνά είναι στην ίδια πλευρά — επικαλύπτονται και η άλλη μένει ανοιχτή!',
    },
  ],
  square_pyramid: [
    {
      id: 'square_pyramid-0',
      solidId: 'square_pyramid',
      index: 0,
      label: 'Ανάπτυγμα 1',
      isValid: true,
      reasonGreek: 'Σχήμα αστεριού: τα 4 τρίγωνα ενώνονται ακριβώς στην κορυφή!',
    },
    {
      id: 'square_pyramid-1',
      solidId: 'square_pyramid',
      index: 1,
      label: 'Ανάπτυγμα 2',
      isValid: true,
      reasonGreek: 'Ανάπτυγμα χωρίς αστέρι: το πλαϊνό τρίγωνο διπλώνει σωστά από την πλάγια ακμή!',
    },
    {
      id: 'square_pyramid-2',
      solidId: 'square_pyramid',
      index: 2,
      label: 'Ανάπτυγμα 3',
      isValid: false,
      reasonGreek: 'Δύο τρίγωνα επικαλύπτονται στην ίδια πλευρά και μία πλευρά μένει ανοιχτή!',
    },
    {
      id: 'square_pyramid-3',
      solidId: 'square_pyramid',
      index: 3,
      label: 'Ανάπτυγμα 4',
      isValid: false,
      reasonGreek: 'Η βάση δεν είναι τετράγωνο: τα τρίγωνα δεν συναντιούνται στην κορυφή!',
    },
  ],
  triangular_pyramid: [
    {
      id: 'triangular_pyramid-0',
      solidId: 'triangular_pyramid',
      index: 0,
      label: 'Ανάπτυγμα 1',
      isValid: true,
      reasonGreek: 'Κεντρική τριγωνική βάση με 3 ίσα τρίγωνα που κλείνουν στην κορυφή!',
    },
    {
      id: 'triangular_pyramid-1',
      solidId: 'triangular_pyramid',
      index: 1,
      label: 'Ανάπτυγμα 2',
      isValid: true,
      reasonGreek: 'Λωρίδα 4 τριγώνων: κάθε τρίγωνο καλύπτει διαφορετική έδρα της πυραμίδας!',
    },
    {
      id: 'triangular_pyramid-2',
      solidId: 'triangular_pyramid',
      index: 2,
      label: 'Ανάπτυγμα 3',
      isValid: false,
      reasonGreek: 'Δύο τρίγωνα διπλώνουν στην ίδια πλευρά και μία έδρα μένει ανοιχτή!',
    },
    {
      id: 'triangular_pyramid-3',
      solidId: 'triangular_pyramid',
      index: 3,
      label: 'Ανάπτυγμα 4',
      isValid: false,
      reasonGreek: 'Το τέταρτο τρίγωνο πέφτει πάνω στη βάση και αφήνει ανοιχτή πλευρά!',
    },
  ],
  cylinder: [
    {
      id: 'cylinder-0',
      solidId: 'cylinder',
      index: 0,
      label: 'Ανάπτυγμα 1',
      isValid: true,
      reasonGreek: 'Οι δύο κύκλοι βρίσκονται στις απέναντι πλευρές και κλείνουν τον κύλινδρο!',
    },
    {
      id: 'cylinder-1',
      solidId: 'cylinder',
      index: 1,
      label: 'Ανάπτυγμα 2',
      isValid: true,
      reasonGreek: 'Ακόμα κι αν οι κύκλοι είναι μετατοπισμένοι, τυλίγονται τέλεια στις βάσεις!',
    },
    {
      id: 'cylinder-2',
      solidId: 'cylinder',
      index: 2,
      label: 'Ανάπτυγμα 3',
      isValid: false,
      reasonGreek: 'Και οι δύο κύκλοι είναι στην ίδια πλευρά — πέφτουν ο ένας πάνω στον άλλον!',
    },
    {
      id: 'cylinder-3',
      solidId: 'cylinder',
      index: 3,
      label: 'Ανάπτυγμα 4',
      isValid: false,
      reasonGreek: 'Το ορθογώνιο είναι πολύ κοντό και δεν φτάνει να τυλίξει όλη την περίμετρο!',
    },
  ],
  cone: [
    {
      id: 'cone-0',
      solidId: 'cone',
      index: 0,
      label: 'Ανάπτυγμα 1',
      isValid: true,
      reasonGreek: 'Το τόξο του τομέα έχει ίσο μήκος με την περίμετρο του κύκλου!',
    },
    {
      id: 'cone-1',
      solidId: 'cone',
      index: 1,
      label: 'Ανάπτυγμα 2',
      isValid: true,
      reasonGreek: 'Η βάση είναι σε άλλο σημείο του τόξου, αλλά πάλι κλείνει τέλεια τον κώνο!',
    },
    {
      id: 'cone-2',
      solidId: 'cone',
      index: 2,
      label: 'Ανάπτυγμα 3',
      isValid: false,
      reasonGreek: 'Ο κύκλος είναι κολλημένος στην ευθεία πλευρά αντί στο τόξο — η βάση μένει ανοιχτή!',
    },
    {
      id: 'cone-3',
      solidId: 'cone',
      index: 3,
      label: 'Ανάπτυγμα 4',
      isValid: false,
      reasonGreek: 'Η γωνία του τομέα είναι πολύ μικρή και μένει μεγάλο άνοιγμα στο πλάι!',
    },
  ],
};

export function getSolidMeta(id: SolidId): SolidMeta {
  return SOLIDS_CATALOG.find((s) => s.id === id) ?? SOLIDS_CATALOG[0];
}

export function getTotalNetCount(): number {
  return Object.values(NETS_BY_SOLID).reduce((sum, list) => sum + list.length, 0);
}
