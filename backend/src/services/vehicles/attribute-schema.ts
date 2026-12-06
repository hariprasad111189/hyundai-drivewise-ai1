export const VEHICLE_CATEGORIES = [
  'engine',
  'transmission',
  'fuel_efficiency',
  'dimensions',
  'seating',
  'safety',
  'comfort',
  'interior',
  'infotainment',
  'technology',
  'exterior',
] as const;

export type VehicleCategory = (typeof VEHICLE_CATEGORIES)[number];

export type CategoryDefinition = {
  key: VehicleCategory;
  label: string;
  attributes: string[];
  extractFeatureList: boolean;
  queryHint: string;
};

/**
 * Attribute NAMES only — never hardcode vehicle specification VALUES.
 * All values come strictly from retrieved brochure chunks.
 */
export const CATEGORY_SCHEMA: Record<VehicleCategory, CategoryDefinition> = {
  engine: {
    key: 'engine',
    label: 'Engine',
    attributes: [
      'Fuel type',
      'Displacement',
      'Cylinders',
      'Max power',
      'Max torque',
      'Turbo',
    ],
    extractFeatureList: false,
    queryHint: 'engine fuel type displacement cylinders max power max torque turbo petrol diesel',
  },
  transmission: {
    key: 'transmission',
    label: 'Transmission',
    attributes: ['Transmission types', 'Gears'],
    extractFeatureList: false,
    queryHint: 'transmission manual automatic DCT iMT IVT CVT gears speed',
  },
  fuel_efficiency: {
    key: 'fuel_efficiency',
    label: 'Fuel Efficiency',
    attributes: ['Mileage', 'Tank capacity'],
    extractFeatureList: false,
    queryHint: 'mileage fuel efficiency kmpl fuel tank capacity litres',
  },
  dimensions: {
    key: 'dimensions',
    label: 'Dimensions',
    attributes: [
      'Length',
      'Width',
      'Height',
      'Wheelbase',
      'Ground clearance',
      'Boot space',
    ],
    extractFeatureList: false,
    queryHint: 'dimensions length width height wheelbase ground clearance boot space mm litres',
  },
  seating: {
    key: 'seating',
    label: 'Seating',
    attributes: ['Seating capacity', 'Seating configurations'],
    extractFeatureList: false,
    queryHint: 'seating capacity 5 seater 6 seater 7 seater captain seats bench',
  },
  safety: {
    key: 'safety',
    label: 'Safety',
    attributes: [
      'Airbags',
      'ABS',
      'ESC',
      'ADAS',
      'Parking sensors / camera',
      'Tyre pressure monitoring',
      'ISOFIX',
    ],
    extractFeatureList: true,
    queryHint: 'safety airbags ABS ESC VSM ADAS parking sensors camera TPMS ISOFIX hill assist',
  },
  comfort: {
    key: 'comfort',
    label: 'Comfort',
    attributes: [
      'Climate control',
      'Ventilated seats',
      'Cruise control',
      'Rear AC vents',
      'Power seats',
    ],
    extractFeatureList: true,
    queryHint: 'comfort climate control AC ventilated seats cruise control armrest keyless push button',
  },
  interior: {
    key: 'interior',
    label: 'Interior',
    attributes: [
      'Upholstery',
      'Ambient lighting',
      'Instrument cluster',
      'Steering wheel',
    ],
    extractFeatureList: true,
    queryHint: 'interior cabin upholstery leatherette ambient lighting digital cluster steering',
  },
  infotainment: {
    key: 'infotainment',
    label: 'Infotainment',
    attributes: ['Screen size', 'Connectivity', 'Speakers'],
    extractFeatureList: true,
    queryHint: 'infotainment touchscreen display Apple CarPlay Android Auto Bose speakers audio',
  },
  technology: {
    key: 'technology',
    label: 'Technology',
    attributes: [
      'Connected car tech',
      'Wireless charger',
      'Drive modes',
      '360 camera',
    ],
    extractFeatureList: true,
    queryHint: 'technology Bluelink wireless charger drive modes traction 360 camera digital key OTA',
  },
  exterior: {
    key: 'exterior',
    label: 'Exterior',
    attributes: ['Lighting', 'Wheels / alloys', 'Sunroof'],
    extractFeatureList: true,
    queryHint: 'exterior LED headlamps DRL alloy wheels sunroof panoramic roof rails',
  },
};

export function normalizeFeatureKey(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ');
}
