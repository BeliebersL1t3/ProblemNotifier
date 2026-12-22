/**
 * Telunas Private Island (TPI) & Telunas Beach Resort (TBR) Location Constants
 * Source: Denah Tata Ruang dan Pengembangan Pulau Telunas (PT Island Connections International)
 */

export const TPI_MASTERPLAN_ZONES = [
    {
        num: 1,
        id: 'jetty_arrival',
        name: 'Jetty Kedatangan',
        enName: 'Arrival Dock',
        x: 6.95,
        y: 24.19,
        keywords: ['jetty kedatangan', 'dermaga kedatangan', 'arrival dock', 'arrival jetty', 'dermaga utama', 'boat arrival', 'dock kedatangan'],
    },
    {
        num: 2,
        id: 'restaurant_office',
        name: 'Restoran & Kantor',
        enName: 'Restaurant & Office',
        x: 14.39,
        y: 36.36,
        keywords: ['restoran', 'restaurant', 'kantor', 'office', 'dining room', 'reception', 'lobby', 'front office', 'kasir', 'bar', 'dapur utama', 'kitchen'],
    },
    {
        num: 3,
        id: 'meeting_room',
        name: 'Ruang Pertemuan',
        enName: 'Meeting Room',
        x: 18.07,
        y: 32.37,
        keywords: ['ruang pertemuan', 'meeting room', 'meeting', 'ruang rapat', 'conference', 'serbaguna'],
    },
    {
        num: 4,
        id: 'pool',
        name: 'Kolam Renang',
        enName: 'Swimming Pool',
        x: 12.91,
        y: 24.42,
        keywords: ['kolam renang', 'swimming pool', 'pool', 'kolam', 'deck pool'],
    },
    {
        num: 5,
        id: 'manager_house',
        name: 'Rumah Manager',
        enName: 'Manager Residence',
        x: 6.49,
        y: 36.22,
        keywords: ['rumah manager', 'manager residence', 'villa manager', 'gm house', 'manager'],
    },
    {
        num: 6,
        id: 'spa',
        name: 'Spa Pavillion',
        enName: 'Spa',
        x: 3.04,
        y: 45.20,
        keywords: ['spa', 'massage', 'spa pavillion', 'balai spa', 'pijat'],
    },
    {
        num: 7,
        id: 'villas_overwater',
        name: 'Akomodasi Tamu (Vila Terapung 1–15)',
        enName: 'Overwater Villas 1-15',
        x: 29.27,
        y: 8.85,
        keywords: ['villa', 'overwater', 'vila terapung', 'kamar', 'bungalow', 'water villa', 'unit'],
    },
    {
        num: 8,
        id: 'boardwalk',
        name: 'Pelantar (Boardwalk)',
        enName: 'Overwater Boardwalk',
        x: 34.28,
        y: 22.60,
        keywords: ['pelantar', 'boardwalk', 'jembatan kayu', 'dermaga kayu penghubung', 'titian', 'pier walk'],
    },
    {
        num: 9,
        id: 'gudang_hk',
        name: 'Gudang HK / Linen',
        enName: 'Housekeeping & Linen Storage',
        x: 33.57,
        y: 31.47,
        keywords: ['gudang hk', 'gudang hk / linen', 'housekeeping', 'linen', 'laundry', 'store hk', 'gudang housekeeping'],
    },
    {
        num: 10,
        id: 'asrama_staff',
        name: 'Asrama Karyawan',
        enName: 'Staff Dormitory',
        x: 35.67,
        y: 41.64,
        keywords: ['asrama karyawan', 'mes karyawan', 'staff dorm', 'asrama umum', 'mess staf'],
    },
    {
        num: 11,
        id: 'gudang_bokasi',
        name: 'Gudang Bokasi',
        enName: 'Bokashi Compost Storage',
        x: 53.60,
        y: 47.68,
        keywords: ['gudang bokasi', 'bokasi', 'bokashi', 'kompos', 'compost', 'organik', 'bengkel kayu'],
    },
    {
        num: 12,
        id: 'asrama_pria',
        name: 'Asrama Karyawan Pria',
        enName: 'Male Staff Dorm',
        x: 49.38,
        y: 49.85,
        keywords: ['asrama pria', 'asrama karyawan pria', 'mes pria', 'male dorm', 'mess cowok', 'asrama laki'],
    },
    {
        num: 13,
        id: 'asrama_wanita',
        name: 'Asrama Karyawan Wanita',
        enName: 'Female Staff Dorm',
        x: 47.16,
        y: 47.95,
        keywords: ['asrama wanita', 'asrama karyawan wanita', 'mes wanita', 'female dorm', 'mess cewek', 'asrama perempuan'],
    },
    {
        num: 14,
        id: 'rumah_karyawan',
        name: 'Rumah Karyawan',
        enName: 'Staff House',
        x: 47.74,
        y: 63.18,
        keywords: ['rumah karyawan', 'staff house', 'perumahan staf', 'rumah tinggal karyawan'],
    },
    {
        num: 15,
        id: 'genset_warehouse',
        name: 'Gudang / Genset',
        enName: 'Genset & Powerhouse',
        x: 53.60,
        y: 59.19,
        keywords: ['genset', 'powerhouse', 'gudang genset', 'panel listrik', 'mesin genset', 'utilitas', 'power plant', 'kelistrikan'],
    },
    {
        num: 16,
        id: 'recreation_area',
        name: 'Area Rekreasi',
        enName: 'Recreation Area',
        x: 63.56,
        y: 56.02,
        keywords: ['area rekreasi', 'lapangan', 'recreation', 'games', 'sport', 'lapangan voli', 'taman bermain'],
    },
    {
        num: 17,
        id: 'conservation_education',
        name: 'Area Konservasi & Edukasi',
        enName: 'Conservation & Trail',
        x: 84.46,
        y: 60.80,
        keywords: ['konservasi', 'edukasi', 'conservation', 'jalur treking', 'treking', 'hutan', 'bukit edukasi', 'mangrove', 'bakau'],
    },
    {
        num: 18,
        id: 'jetty_logistics',
        name: 'Jetty Logistik',
        enName: 'Logistics Jetty',
        x: 69.93,
        y: 25.29,
        keywords: ['jetty logistik', 'dermaga logistik', 'cargo jetty', 'supply dock', 'dermaga barang', 'dermaga boat barang'],
    },
    {
        num: 19,
        id: 'boat_workshop',
        name: 'Bengkel Kapal',
        enName: 'Boat Workshop',
        x: 66.64,
        y: 11.33,
        keywords: ['bengkel kapal', 'boat workshop', 'dock boat', 'speed boat', 'perahu', 'slipway', 'mesin kapal'],
    },
    {
        num: 20,
        id: 'water_reservoir',
        name: 'Reservoir Air',
        enName: 'Water Reservoir',
        x: 29.82,
        y: 52.06,
        keywords: ['reservoir air', 'tangki air', 'water tank', 'tandon air', 'pompa air utama', 'toren air', 'penampungan air'],
    },
    {
        num: 21,
        id: 'villas_ridge',
        name: 'Vila Bukit Telunas',
        enName: 'Ridge Guest Villas',
        x: 15.93,
        y: 54.70,
        keywords: ['vila bukit', 'villa bukit', 'hill villa', 'bukit telunas', 'ridge villa', 'villa bukit telunas'],
    },
    {
        num: 22,
        id: 'villas_planned',
        name: 'Akomodasi Tamu (Rencana)',
        enName: 'Planned South Units',
        x: 59.04,
        y: 82.42,
        keywords: ['rencana', 'akomodasi rencana', 'pantai selatan', 'vila rencana'],
    },
    {
        num: 23,
        id: 'elevated_ramp',
        name: 'Elevated Ramp',
        enName: 'Elevated Ramp',
        x: 16.4,
        y: 46.5,
        keywords: ['elevated ramp', 'ramp', 'jembatan bukit', 'akses bukit', 'jalan layang', 'tanjakan'],
    },
    {
        num: 24,
        id: 'solar_farm',
        name: 'Solar Farm',
        enName: 'Solar Farm',
        x: 56.8,
        y: 58.0,
        keywords: ['solar farm', 'solar', 'panel surya', 'surya', 'plts', 'solar panel'],
    },
    {
        num: 25,
        id: 'battery_room',
        name: 'Battery Room',
        enName: 'Battery Room',
        x: 55.6,
        y: 53.5,
        keywords: ['battery room', 'baterai', 'battery', 'ruang baterai', 'inverter', 'aki', 'accu'],
    },
    {
        num: 26,
        id: 'fuel_tank',
        name: 'Fuel Tank / Gudang BBM',
        enName: 'Fuel Tank / Fuel Storage',
        x: 68.5,
        y: 42.5,
        keywords: ['fuel tank', 'gudang bbm', 'bbm', 'bensin', 'tangki bahan bakar', 'fuel', 'bahan bakar'],
    },
    {
        num: 27,
        id: 'ridge_pavilion',
        name: 'Ridge Pavilion',
        enName: 'Ridge Pavilion',
        x: 20.8,
        y: 55.5,
        keywords: ['ridge pavilion', 'pavilion', 'pendopo bukit', 'balai bukit', 'puncak bukit', 'ridge'],
    },
];

/**
 * Telunas Beach Resort (TBR) Architectural Masterplan Overwater Zones
 * Source: Architectural site layout & overwater aerial facility diagram
 */
export const TBR_MASTERPLAN_ZONES = [
    {
        num: 1,
        id: 'tbr_dining',
        name: 'Dining Room',
        enName: 'Dining Room',
        x: 29.0,
        y: 90.5,
        keywords: ['dining room', 'restoran', 'dining', 'meja makan', 'makan', 'lodge overwater dining', 'restoran lama'],
    },
    {
        num: 2,
        id: 'tbr_new_dining',
        name: 'New Dining Room',
        enName: 'New Dining Room',
        x: 23.2,
        y: 86.0,
        keywords: ['new dining room', 'new dining', 'restoran baru', 'dining baru', 'paviliun makan baru'],
    },
    {
        num: 3,
        id: 'tbr_lounge',
        name: 'Lounge',
        enName: 'Lounge',
        x: 28.5,
        y: 84.5,
        keywords: ['lounge', 'lounge deck', 'balkon santai', 'deck tengah', 'ruang santai'],
    },
    {
        num: 4,
        id: 'tbr_bungalow_inner',
        name: 'Overwater Bungalow',
        enName: 'Overwater Bungalow',
        x: 19.5,
        y: 66.5,
        keywords: ['overwater bungalow', 'overwater bungalow tengah', 'bungalow tengah', 'inner bungalow', 'chalet tengah'],
    },
    {
        num: 5,
        id: 'tbr_bungalow_balcony',
        name: 'Overwater Bungalow with Balcony',
        enName: 'Overwater Bungalow with Balcony',
        x: 14.2,
        y: 74.5,
        keywords: ['overwater bungalow with balcony', 'overwater bungalow', 'bungalow with balcony', 'chalet balkon', 'villa balkon', 'chalet timur'],
    },
    {
        num: 6,
        id: 'tbr_bungalow_3br',
        name: 'Overwater 3 Bedroom Bungalow with Loft & Balcony',
        enName: 'Overwater 3 Bedroom Bungalow with Loft & Balcony',
        x: 14.0,
        y: 52.5,
        keywords: ['3 bedroom', '3-bedroom', 'bungalow loft', '3 br', 'villa 3 kamar', 'family bungalow', 'loft & balcony', 'villa selatan'],
    },
    {
        num: 7,
        id: 'tbr_rooms',
        name: 'Overwater Room',
        enName: 'Overwater Room',
        x: 28.0,
        y: 53.5,
        keywords: ['overwater room', 'kamar overwater', 'room 1', 'room 2', 'room 3', 'room 4', 'kamar barat', 'kamar titian'],
    },
    {
        num: 8,
        id: 'tbr_dorm',
        name: 'Dorm Room',
        enName: 'Dorm Room',
        x: 28.0,
        y: 68.5,
        keywords: ['dorm room', 'dorm', 'dormitory', 'kamar dorm', 'asrama', 'mes', 'kamar staf titian'],
    },
    {
        num: 9,
        id: 'tbr_meeting',
        name: 'Meeting Room',
        enName: 'Meeting Room',
        x: 28.0,
        y: 44.0,
        keywords: ['meeting room', 'ruang pertemuan', 'ruang rapat', 'meeting', 'briefing room', 'serbaguna tbr'],
    },
    {
        num: 10,
        id: 'tbr_swimming',
        name: 'Swimming Area',
        enName: 'Swimming Area',
        x: 51.5,
        y: 78.0,
        keywords: ['swimming area', 'area berenang', 'kolam laut', 'laut renang', 'swimming', 'lagoon'],
    },
    {
        num: 11,
        id: 'tbr_beach_front',
        name: 'Area Pantai & Resepsionis',
        enName: 'Beachfront & Reception',
        x: 45.0,
        y: 18.5,
        keywords: ['beach', 'pantai', 'resepsionis', 'reception', 'dapur', 'kitchen', 'genset', 'kantor tbr', 'mes staf tbr', 'dermaga boat tbr', 'kids club'],
    },
];

/**
 * Quick selectable presets for TPI in report / edit issue forms
 */
export const TPI_PRESET_LOCATIONS = [
    'Vila Terapung 01', 'Vila Terapung 02', 'Vila Terapung 03', 'Vila Terapung 04', 'Vila Terapung 05',
    'Vila Terapung 06', 'Vila Terapung 07', 'Vila Terapung 08', 'Vila Terapung 09', 'Vila Terapung 10',
    'Vila Terapung 11', 'Vila Terapung 12', 'Vila Terapung 13', 'Vila Terapung 14', 'Vila Terapung 15',
    'Restoran & Kantor', 'Kolam Renang', 'Jetty Kedatangan', 'Ruang Pertemuan', 'Spa Pavillion',
    'Pelantar (Boardwalk)', 'Vila Bukit Telunas', 'Ridge Pavilion', 'Elevated Ramp',
    'Gudang HK / Linen', 'Asrama Karyawan', 'Gudang Bokasi', 'Asrama Karyawan Pria',
    'Asrama Karyawan Wanita', 'Rumah Karyawan', 'Gudang / Genset', 'Solar Farm', 'Battery Room',
    'Fuel Tank / Gudang BBM', 'Area Rekreasi', 'Area Konservasi & Edukasi', 'Jetty Logistik',
    'Bengkel Kapal', 'Reservoir Air', 'Rumah Manager', 'Akomodasi Tamu (Rencana)',
    'Jalur Treking', 'Area Bakau / Mangrove',
];

/**
 * Quick selectable presets for TBR (Telunas Beach Resort)
 */
export const TBR_PRESET_LOCATIONS = [
    'Dining Room',
    'New Dining Room',
    'Lounge',
    'Meeting Room',
    'Overwater Room',
    'Dorm Room',
    'Overwater Bungalow',
    'Overwater Bungalow with Balcony',
    'Overwater 3 Bedroom Bungalow with Loft & Balcony',
    'Swimming Area',
    'Area Pantai & Resepsionis',
    'Restoran & Dapur Pantai',
    'Dermaga Boat TBR',
    'Genset & Utilitas TBR',
    'Mes Staf TBR',
    'Kids Club TBR',
];

/**
 * Quick selectable presets for Kantor (Batam & Office Operational Areas)
 */
export const KANTOR_PRESET_LOCATIONS = [
    'Kantor Operasional Batam',
    'Kantor HR & General Affair',
    'Kantor Admin & Keuangan',
    'Gudang Purchasing Sekupang',
    'Ruang Server IT & Jaringan Komunikasi',
    'Dermaga Logistik Telunas',
    'Dapur Sentral Logistik',
    'Workshop Teknik & Fabrikasi',
    'Ruang Rapat Kantor',
    'Resepsionis / Front Office',
];

const TPI_VILLA_AREA_OPTIONS = Array.from({ length: 15 }, (_, idx) => {
    const num = String(idx + 1).padStart(2, '0');
    const shortNum = String(idx + 1);
    const label = `Vila Terapung ${num}`;
    return {
        name: label,
        enName: `Overwater Villa ${num}`,
        keywords: ['villa', 'vila', 'overwater', 'terapung', 'kamar', 'unit', `villa ${num}`, `villa ${shortNum}`, `vila ${num}`, `vila ${shortNum}`, `kamar ${num}`, `unit ${num}`],
        mapPin: {
            resort: 'TPI',
            x: Number((18.4 + idx * 1.67).toFixed(2)),
            y: 13.0,
            label,
        },
    };
});

const TPI_EXTRA_AREA_OPTIONS = [
    {
        name: 'Jalur Treking',
        enName: 'Trekking Trail',
        keywords: ['jalur treking', 'treking', 'trekking', 'hiking', 'trail', 'jogging track', 'jalan setapak'],
        mapPin: { resort: 'TPI', x: 42.0, y: 38.0, label: 'Jalur Treking' },
    },
    {
        name: 'Area Bakau / Mangrove',
        enName: 'Mangrove Area',
        keywords: ['bakau', 'mangrove', 'hutan bakau', 'area bakau', 'mangrove area'],
        mapPin: { resort: 'TPI', x: 55.0, y: 31.5, label: 'Area Bakau / Mangrove' },
    },
];

export const AREA_OPTIONS_BY_LOCATION = {
    TPI: [
        ...TPI_VILLA_AREA_OPTIONS,
        ...TPI_MASTERPLAN_ZONES
            .filter((z) => z.id !== 'villas_overwater')
            .map((z) => ({
                name: z.name,
                enName: z.enName,
                keywords: Array.isArray(z.keywords) ? z.keywords : [],
                mapPin: { resort: 'TPI', x: z.x, y: z.y, label: z.name },
            })),
        ...TPI_EXTRA_AREA_OPTIONS,
    ],
    TBR: [
        {
            name: 'Dining Room',
            enName: 'Main Dining Pavilion',
            aliases: ['Dining Room (Overwater)', 'Main Dining Pavilion'],
            keywords: ['dining room', 'restoran', 'dining', 'meja makan', 'makan', 'lodge overwater dining', 'restoran lama'],
            mapPin: { resort: 'TBR', x: 29.0, y: 90.5, label: 'Dining Room' },
        },
        {
            name: 'New Dining Room',
            enName: 'New Dining Room',
            aliases: ['New Dining'],
            keywords: ['new dining room', 'new dining', 'restoran baru', 'dining baru', 'paviliun makan baru'],
            mapPin: { resort: 'TBR', x: 23.2, y: 86.0, label: 'New Dining Room' },
        },
        {
            name: 'Lounge',
            enName: 'Lounge Deck',
            aliases: ['Lounge Deck'],
            keywords: ['lounge', 'lounge deck', 'balkon santai', 'deck tengah', 'ruang santai'],
            mapPin: { resort: 'TBR', x: 28.5, y: 84.5, label: 'Lounge' },
        },
        {
            name: 'Meeting Room',
            enName: 'Meeting Room',
            keywords: ['meeting room', 'ruang pertemuan', 'ruang rapat', 'meeting', 'briefing room', 'serbaguna tbr'],
            mapPin: { resort: 'TBR', x: 28.0, y: 44.0, label: 'Meeting Room' },
        },
        {
            name: 'Overwater Room',
            enName: 'Overwater Rooms (West)',
            aliases: ['Overwater Rooms', 'Overwater Rooms (Kamar Titian)', 'Overwater Rooms (West)'],
            keywords: ['overwater room', 'overwater rooms', 'kamar overwater', 'room 1', 'room 2', 'room 3', 'room 4', 'kamar barat', 'kamar titian'],
            mapPin: { resort: 'TBR', x: 28.0, y: 53.5, label: 'Overwater Room' },
        },
        {
            name: 'Dorm Room',
            enName: 'Dormitory Rooms',
            aliases: ['Dormitory Rooms'],
            keywords: ['dorm room', 'dorm', 'dormitory', 'kamar dorm', 'asrama', 'mes', 'kamar staf titian'],
            mapPin: { resort: 'TBR', x: 28.0, y: 68.5, label: 'Dorm Room' },
        },
        {
            name: 'Overwater Bungalow',
            enName: 'Inner Overwater Bungalow',
            aliases: ['Overwater Bungalow (Tengah)', 'Inner Overwater Bungalow'],
            keywords: ['overwater bungalow', 'overwater bungalow tengah', 'bungalow tengah', 'inner bungalow', 'chalet tengah'],
            mapPin: { resort: 'TBR', x: 19.5, y: 66.5, label: 'Overwater Bungalow' },
        },
        {
            name: 'Overwater Bungalow with Balcony',
            enName: 'Overwater Bungalow with Balcony',
            keywords: ['overwater bungalow with balcony', 'overwater bungalow', 'bungalow with balcony', 'chalet balkon', 'villa balkon', 'chalet timur'],
            mapPin: { resort: 'TBR', x: 14.2, y: 74.5, label: 'Overwater Bungalow with Balcony' },
        },
        {
            name: 'Overwater 3 Bedroom Bungalow with Loft & Balcony',
            enName: '3-Bedroom Bungalow with Loft & Balcony',
            aliases: [
                'Overwater 3-Bedroom Bungalow (Loft)',
                'Overwater 3-Bedroom Bungalow (Loft & Balcony)',
                '3-Bedroom Bungalow with Loft',
            ],
            keywords: ['3 bedroom', '3-bedroom', 'bungalow loft', '3 br', 'villa 3 kamar', 'family bungalow', 'loft & balcony', 'villa selatan'],
            mapPin: { resort: 'TBR', x: 14.0, y: 52.5, label: 'Overwater 3 Bedroom Bungalow with Loft & Balcony' },
        },
        {
            name: 'Swimming Area',
            enName: 'Designated Swimming Area',
            aliases: ['Swimming Area (Laut)', 'Designated Swimming Area'],
            keywords: ['swimming area', 'area berenang', 'kolam laut', 'laut renang', 'swimming', 'lagoon'],
            mapPin: { resort: 'TBR', x: 51.5, y: 78.0, label: 'Swimming Area' },
        },
        {
            name: 'Area Pantai & Resepsionis',
            enName: 'Beachfront & Reception',
            keywords: ['beach', 'pantai', 'resepsionis', 'reception', 'lobby'],
            mapPin: { resort: 'TBR', x: 45.0, y: 18.5, label: 'Area Pantai & Resepsionis' },
        },
        {
            name: 'Restoran & Dapur Pantai',
            enName: 'Beach Restaurant & Kitchen',
            keywords: ['restoran pantai', 'dapur', 'kitchen', 'bar', 'f&b', 'cooking', 'masak'],
            mapPin: { resort: 'TBR', x: 45.0, y: 18.5, label: 'Restoran & Dapur Pantai' },
        },
        {
            name: 'Dermaga Boat TBR',
            enName: 'TBR Boat Jetty',
            keywords: ['dermaga', 'jetty', 'boat', 'dock', 'kapal', 'kedatangan'],
            mapPin: { resort: 'TBR', x: 45.0, y: 18.5, label: 'Dermaga Boat TBR' },
        },
        {
            name: 'Genset & Utilitas TBR',
            enName: 'TBR Genset & Utilities',
            keywords: ['genset', 'utilitas', 'listrik', 'powerhouse', 'panel', 'pompa', 'ro', 'air'],
            mapPin: { resort: 'TBR', x: 45.0, y: 18.5, label: 'Genset & Utilitas TBR' },
        },
        {
            name: 'Mes Staf TBR',
            enName: 'TBR Staff Dormitory',
            keywords: ['mes staf', 'mess staf', 'mess', 'asrama staf', 'kamar staf'],
            mapPin: { resort: 'TBR', x: 45.0, y: 18.5, label: 'Mes Staf TBR' },
        },
        {
            name: 'Kids Club TBR',
            enName: 'Kids Club TBR',
            keywords: ['kids club', 'anak', 'playground', 'bermain'],
            mapPin: { resort: 'TBR', x: 45.0, y: 18.5, label: 'Kids Club TBR' },
        },
    ],
    Kantor: [
        {
            name: 'Kantor Operasional Batam',
            enName: 'Batam Operational Office',
            keywords: ['batam', 'operasional', 'kantor', 'office', 'main office'],
        },
        {
            name: 'Kantor HR & General Affair',
            enName: 'HR & General Affairs Office',
            keywords: ['hr', 'hrd', 'ga', 'general affair', 'personalia', 'sdm'],
        },
        {
            name: 'Kantor Admin & Keuangan',
            enName: 'Admin & Finance Office',
            keywords: ['admin', 'keuangan', 'finance', 'accounting', 'akunting', 'kasir'],
        },
        {
            name: 'Gudang Purchasing Sekupang',
            enName: 'Sekupang Purchasing Warehouse',
            keywords: ['gudang', 'purchasing', 'sekupang', 'warehouse', 'logistik', 'store'],
        },
        {
            name: 'Ruang Server IT & Jaringan Komunikasi',
            enName: 'IT Server & Network Room',
            keywords: ['it', 'server', 'jaringan', 'network', 'wifi', 'internet', 'komputer'],
        },
        {
            name: 'Dermaga Logistik Telunas',
            enName: 'Telunas Logistics Jetty',
            keywords: ['dermaga', 'jetty', 'logistik', 'pelabuhan', 'boat', 'kargo'],
        },
        {
            name: 'Dapur Sentral Logistik',
            enName: 'Central Logistics Kitchen',
            keywords: ['dapur', 'sentral', 'kitchen', 'logistik', 'dry storage', 'chiller'],
        },
        {
            name: 'Workshop Teknik & Fabrikasi',
            enName: 'Engineering & Fabrication Workshop',
            keywords: ['workshop', 'teknik', 'engineer', 'fabrikasi', 'bengkel', 'maintenance', 'spare part'],
        },
        {
            name: 'Ruang Rapat Kantor',
            enName: 'Office Meeting Room',
            keywords: ['ruang rapat', 'meeting room', 'meeting', 'ruang pertemuan'],
        },
        {
            name: 'Resepsionis / Front Office',
            enName: 'Reception / Front Office',
            keywords: ['resepsionis', 'reception', 'front office', 'lobby', 'tamu', 'gr'],
        },
    ],
};

/**
 * Return structured area options for the selected main location ('TBR' | 'TPI' | 'Kantor').
 */
export function getAreaOptionsForMainLocation(mainLoc) {
    return AREA_OPTIONS_BY_LOCATION[mainLoc] || [];
}

/**
 * Filter area options by substring query against Indonesian name, English name, and keywords.
 */
export function filterAreaOptions(mainLoc, query = '') {
    const options = getAreaOptionsForMainLocation(mainLoc);
    const trimmed = String(query || '').trim().toLowerCase();
    if (!trimmed) {
        return options;
    }

    return options.filter((opt) => {
        if (opt.name.toLowerCase().includes(trimmed)) return true;
        if (opt.enName && opt.enName.toLowerCase().includes(trimmed)) return true;
        if (Array.isArray(opt.keywords) && opt.keywords.some((kw) => String(kw).toLowerCase().includes(trimmed))) {
            return true;
        }
        return false;
    });
}

/**
 * Resolve an exact official Area name (case-insensitive against Indonesian/English label), or null.
 */
export function findMatchingAreaOption(mainLoc, text) {
    const cleaned = String(text || '').trim().toLowerCase();
    if (!cleaned) return null;
    const options = getAreaOptionsForMainLocation(mainLoc);
    const found = options.find((opt) => {
        if (opt.name.toLowerCase() === cleaned) return true;
        if (opt.enName && opt.enName.toLowerCase() === cleaned) return true;
        if (Array.isArray(opt.aliases) && opt.aliases.some((alias) => String(alias).toLowerCase() === cleaned)) {
            return true;
        }
        return false;
    });
    return found ? found.name : null;
}

/**
 * Compose canonical location string ("TPI - Kolam Renang - Tangga Dek") using ' - ' separators.
 */
export function composeLocationString(mainLoc, area, specific = '') {
    const parts = [String(mainLoc || '').trim(), String(area || '').trim(), String(specific || '').trim()].filter(Boolean);
    return parts.join(' - ');
}

/**
 * Parse a persisted issue location string back into { main, area, specific }.
 */
export function parseLocationParts(rawLoc) {
    const raw = String(rawLoc || '').trim();
    const mainOptions = ['TBR', 'TPI', 'Kantor'];
    let main = 'TBR';
    let remainder = raw;

    for (const prefix of mainOptions) {
        if (raw === prefix) {
            return { main: prefix, area: '', specific: '' };
        }
        if (raw.startsWith(`${prefix} - `)) {
            main = prefix;
            remainder = raw.slice(prefix.length + 3).trim();
            break;
        }
    }

    if (!remainder) {
        return { main, area: '', specific: '', isManualArea: false };
    }

    const segments = remainder.split(' - ').map((s) => s.trim()).filter(Boolean);
    if (segments.length > 0) {
        const matchedArea = findMatchingAreaOption(main, segments[0]);
        if (matchedArea) {
            return {
                main,
                area: matchedArea,
                specific: segments.slice(1).join(' - '),
                isManualArea: false,
            };
        }

        // Outside listed areas (manual input): preserve first segment as manual Area and remainder as Specific
        return {
            main,
            area: segments[0],
            specific: segments.slice(1).join(' - '),
            isManualArea: true,
        };
    }

    return { main, area: '', specific: remainder, isManualArea: false };
}

/**
 * Resolve automatic map pin coordinates { resort, x, y, label } for an official Area, or null.
 */
export function getAreaMapPin(mainLoc, areaName) {
    const canonical = findMatchingAreaOption(mainLoc, areaName);
    if (!canonical) return null;
    const options = getAreaOptionsForMainLocation(mainLoc);
    const found = options.find((opt) => opt.name === canonical);
    if (!found || !found.mapPin) return null;
    return { ...found.mapPin };
}

const MAP_IMAGE_ASPECT_RATIOS = {
    TPI: 3759 / 1579,
    TBR: 1024 / 1012,
};

const EXACT_PIN_VISUAL_DIST = 2.2;
const NEARBY_PIN_VISUAL_DIST = 14.0;

/**
 * Compute visual Euclidean distance on a resort masterplan adjusted for its native image aspect ratio.
 */
export function computeVisualMapDistance(resort, x1, y1, x2, y2) {
    const aspect = MAP_IMAGE_ASPECT_RATIOS[resort] || 1;
    const dx = Number(x1) - Number(x2);
    const dy = (Number(y1) - Number(y2)) / aspect;
    return Math.hypot(dx, dy);
}

/**
 * Resolve nearest official Area and 3-tier proximity ('exact' | 'nearby' | 'far') for a clicked map coordinate.
 */
export function findNearestMapArea(resort, x, y) {
    const numX = Number(x);
    const numY = Number(y);
    if ((resort !== 'TPI' && resort !== 'TBR') || !Number.isFinite(numX) || !Number.isFinite(numY)) {
        return { tier: 'far', areaName: null, enAreaName: null, distance: Infinity, coLocatedAreas: [] };
    }

    const options = getAreaOptionsForMainLocation(resort).filter((opt) => opt?.mapPin);
    let bestOpt = null;
    let bestDist = Infinity;

    for (const opt of options) {
        const dist = computeVisualMapDistance(resort, numX, numY, opt.mapPin.x, opt.mapPin.y);
        if (dist < bestDist) {
            bestDist = dist;
            bestOpt = opt;
        }
    }

    if (!bestOpt) {
        return { tier: 'far', areaName: null, enAreaName: null, distance: Infinity, coLocatedAreas: [] };
    }

    const tier =
        bestDist <= EXACT_PIN_VISUAL_DIST
            ? 'exact'
            : bestDist <= NEARBY_PIN_VISUAL_DIST
            ? 'nearby'
            : 'far';

    const coLocatedAreas =
        tier === 'far'
            ? []
            : options
                  .filter(
                      (opt) =>
                          Math.hypot(
                              Number(opt.mapPin.x) - Number(bestOpt.mapPin.x),
                              Number(opt.mapPin.y) - Number(bestOpt.mapPin.y)
                          ) <= 0.05
                  )
                  .map((opt) => opt.name);

    return {
        tier,
        areaName: tier === 'far' ? null : bestOpt.name,
        enAreaName: tier === 'far' ? null : (bestOpt.enName || bestOpt.name),
        distance: Number(bestDist.toFixed(2)),
        coLocatedAreas,
    };
}

/**
 * Format concise map pin bubble label based on proximity tier.
 */
export function buildProximityPinLabel(areaName, tier, isEn = false) {
    if (!areaName || tier === 'far') {
        return isEn ? 'Manual Pin' : 'Titik Manual';
    }
    if (tier === 'exact') {
        return areaName;
    }
    return isEn ? `Near ${areaName}` : `Dekat ${areaName}`;
}

/**
 * Format default 'Spesifik' prefix when pinning nearby an official area.
 */
export function buildProximitySpecificPrefix(areaName, isEn = false) {
    if (!areaName) return '';
    return isEn ? `Near ${areaName} area` : `Dekat area ${areaName}`;
}

/**
 * Resolve high-level dashboard location bucket ('TPI' | 'TBR' | 'Kantor' | null) for an issue.
 */
export function resolveIssueMainLocation(issue) {
    if (!issue) return null;
    const rawLoc = String(issue.location || '').trim();
    const loc = rawLoc.toLowerCase();

    if (loc === 'tbr' || loc.startsWith('tbr -') || loc.startsWith('tbr ')) return 'TBR';
    if (loc === 'tpi' || loc.startsWith('tpi -') || loc.startsWith('tpi ')) return 'TPI';
    if (
        loc === 'kantor' ||
        loc.startsWith('kantor -') ||
        loc.startsWith('kantor ') ||
        loc === 'office' ||
        loc.startsWith('office -') ||
        loc.startsWith('office ')
    ) {
        return 'Kantor';
    }

    if (issue.map_resort === 'TBR' || issue.map_resort === 'TPI') {
        return issue.map_resort;
    }

    const resolved = resolveIssueResortAndZone(issue);
    if (resolved.isOffice) return 'Kantor';
    if (resolved.resort === 'TBR' || resolved.resort === 'TPI') return resolved.resort;

    const title = String(issue.title || '').toLowerCase();
    const full = `${loc} ${title}`;
    if (
        full.includes('kantor') ||
        full.includes('office') ||
        full.includes('batam') ||
        full.includes('sekupang') ||
        full.includes('purchasing') ||
        full.includes('hr & general affair') ||
        full.includes('admin & keuangan') ||
        full.includes('ruang server')
    ) {
        return 'Kantor';
    }
    if (loc.includes('tbr') || loc.includes('beach resort') || title.includes('tbr')) return 'TBR';
    if (loc.includes('tpi') || loc.includes('private island') || title.includes('tpi')) return 'TPI';

    return null;
}

/**
 * Resolves an issue to its corresponding Resort ('TPI', 'TBR', or 'OFFICE')
 * and matching spatial masterplan zone.
 */
export function resolveIssueResortAndZone(issue) {
    if (!issue) return { resort: null, zoneId: null, zoneName: null, isOffice: false };

    const loc = (issue.location || '').toLowerCase().trim();
    const title = (issue.title || '').toLowerCase().trim();
    const desc = (issue.description || '').toLowerCase().trim();
    const fullText = `${loc} ${title} ${desc}`;

    // Check if Office / Kantor
    const isOffice = (
        loc.startsWith('kantor') || 
        loc.startsWith('office') || 
        (loc.includes('kantor') && !loc.includes('tpi') && !loc.includes('tbr') && !loc.includes('restoran'))
    );

    if (isOffice) {
        return { resort: 'OFFICE', zoneId: null, zoneName: 'Kantor / Office', isOffice: true };
    }

    const isTbr = loc.includes('tbr') || loc.includes('beach resort') || title.includes('tbr');
    const isTpi = loc.includes('tpi') || loc.includes('private island') || title.includes('tpi') || Boolean(loc.match(/#(\d+)/));

    // If neither TPI nor TBR is explicitly specified, it is an unmapped general/operational issue (not on map)
    if (!isTbr && !isTpi) {
        return { resort: null, zoneId: null, zoneName: null, isOffice: false };
    }

    const resort = isTbr ? 'TBR' : 'TPI';

    let matchedKey = null;
    let matchedZone = null;

    // Direct #num match (e.g. from WhatsApp geofence: "TPI - #2 Restoran & Kantor")
    const numMatch = loc.match(/#(\d+)/);
    if (numMatch) {
        const targetNum = parseInt(numMatch[1], 10);
        const candidateList = isTbr ? TBR_MASTERPLAN_ZONES : TPI_MASTERPLAN_ZONES;
        const byNum = candidateList.find(z => z.num === targetNum);
        if (byNum) {
            matchedKey = byNum.id;
            matchedZone = byNum;
            return {
                resort,
                zoneId: matchedKey,
                zoneName: matchedZone.name,
                zone: matchedZone,
                isOffice: false,
            };
        }
    }

    if (isTbr) {
        if (loc.includes('3 bedroom') || loc.includes('3-bedroom') || loc.includes('3 br') || fullText.includes('loft') || fullText.includes('3 bedroom')) {
            matchedKey = 'tbr_bungalow_3br';
        } else if (loc.includes('balcony') || loc.includes('balkon') || fullText.includes('bungalow with balcony') || loc.includes('chalet timur')) {
            matchedKey = 'tbr_bungalow_balcony';
        } else if (loc.includes('overwater bungalow') || loc.includes('bungalow tengah') || loc.includes('inner bungalow') || loc.includes('chalet tengah')) {
            matchedKey = 'tbr_bungalow_inner';
        } else if (loc.includes('new dining') || loc.includes('dining baru') || loc.includes('restoran baru')) {
            matchedKey = 'tbr_new_dining';
        } else if (loc.includes('dining') || loc.includes('restoran') || loc.includes('lodge')) {
            matchedKey = 'tbr_dining';
        } else if (loc.includes('lounge') || loc.includes('deck')) {
            matchedKey = 'tbr_lounge';
        } else if (loc.includes('meeting') || loc.includes('rapat') || loc.includes('serbaguna')) {
            matchedKey = 'tbr_meeting';
        } else if (loc.includes('dorm') || loc.includes('asrama')) {
            matchedKey = 'tbr_dorm';
        } else if (loc.includes('swimming') || loc.includes('renang') || loc.includes('laut') || loc.includes('lagoon')) {
            matchedKey = 'tbr_swimming';
        } else if (loc.includes('chalet') || loc.includes('kamar') || loc.includes('room') || loc.includes('overwater room')) {
            matchedKey = 'tbr_rooms';
        } else {
            for (const zone of TBR_MASTERPLAN_ZONES) {
                const hasKeyword = zone.keywords.some(kw => fullText.includes(kw));
                if (hasKeyword) {
                    matchedKey = zone.id;
                    break;
                }
            }
        }
        matchedZone = matchedKey ? TBR_MASTERPLAN_ZONES.find(z => z.id === matchedKey) : null;
    } else {
        // TPI matching against 27 official masterplan facilities
        if (loc.includes('ridge pavilion') || fullText.includes('ridge pavilion') || fullText.includes('pendopo bukit') || fullText.includes('balai bukit')) {
            matchedKey = 'ridge_pavilion';
        } else if (loc.includes('bukit') || fullText.includes('vila bukit') || fullText.includes('villa bukit') || fullText.includes('ridge')) {
            matchedKey = 'villas_ridge';
        } else if (loc.includes('villa') || loc.includes('vila terapung') || loc.includes('kamar') || loc.includes('overwater')) {
            matchedKey = 'villas_overwater';
        } else {
            for (const zone of TPI_MASTERPLAN_ZONES) {
                if (zone.id === 'villas_overwater' || zone.id === 'villas_ridge') continue;
                const hasKeyword = zone.keywords.some(kw => fullText.includes(kw));
                if (hasKeyword) {
                    matchedKey = zone.id;
                    break;
                }
            }
        }
        matchedZone = matchedKey ? TPI_MASTERPLAN_ZONES.find(z => z.id === matchedKey) : null;
    }

    return {
        resort: matchedZone ? resort : null,
        zoneId: matchedKey,
        zoneName: matchedZone ? matchedZone.name : null,
        zone: matchedZone,
        isOffice: false,
    };
}
