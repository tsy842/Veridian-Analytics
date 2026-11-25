import { CleanTransactionRow } from '../types/analytics';

export type DatasetDomain = 'commerce' | 'education' | 'automotive';

export interface DomainMetricsSummary {
  domain: DatasetDomain;
  domainLabel: string;
  entitySingular: string;
  entityPlural: string;
  unitPlural: string;
  revenueLabel: string;
  offeringLabel: string;
  entityCount: number;
  repeatEntityCount: number;
  repeatRatePct: number;
  totalOrders: number;
  totalUnits: number;
  avgUnitsPerEntity: number;
  totalRevenue: number;
  totalProfit: number;
  avgRevenuePerEntity: number;
  topOffering: { name: string; revenue: number; units: number };
  topEntity: { id: string; name: string; orders: number; units: number; revenue: number } | null;
}

const EDUCATION_KEYWORDS = [
  'student',
  'admission',
  'tuition',
  'fee',
  'fees',
  'college',
  'university',
  'semester',
  'course',
  'btech',
  'mba',
  'bba',
  'bca',
  'mca',
  'degree',
  'campus',
  'hostel',
  'scholarship',
  'enrollment',
];

const AUTOMOTIVE_KEYWORDS = [
  'car',
  'cars',
  'vehicle',
  'auto',
  'automotive',
  'dealership',
  'showroom',
  'suv',
  'sedan',
  'hatchback',
  'ev',
  'motor',
  'motors',
  'creta',
  'nexon',
  'swift',
  'fortuner',
  'city',
  'civic',
  'thar',
  'scorpio',
  'onroad',
  'vin',
];

export function detectDatasetDomain(
  rows: CleanTransactionRow[],
  sourceName: string
): DatasetDomain {
  const sampleText = [
    sourceName,
    ...rows.slice(0, 60).flatMap((r) => [r.product, r.category, r.salesChannel]),
  ]
    .join(' ')
    .toLowerCase();

  let eduScore = 0;
  let autoScore = 0;

  for (const kw of EDUCATION_KEYWORDS) {
    if (sampleText.includes(kw)) eduScore++;
  }
  for (const kw of AUTOMOTIVE_KEYWORDS) {
    if (sampleText.includes(kw)) autoScore++;
  }

  if (eduScore >= 2 && eduScore >= autoScore) return 'education';
  if (autoScore >= 2 && autoScore > eduScore) return 'automotive';
  return 'commerce';
}

export function resolveEntityKey(r: CleanTransactionRow): { id: string; name: string } {
  if (r.customerId || r.customerName) {
    const id =
      r.customerId ||
      `CUST-${r.customerName!.toUpperCase().replace(/[^A-Z0-9]+/g, '-').slice(0, 18)}`;
    return { id, name: r.customerName || r.customerId || id };
  }
  if (r.city && r.salesRep && (r.city !== 'Mumbai' || r.salesRep !== 'Unassigned')) {
    return {
      id: `ACCT-${r.city.toUpperCase().slice(0, 4)}-${r.salesRep.toUpperCase().replace(/[^A-Z0-9]+/g, '').slice(0, 8)}`,
      name: `${r.city} · ${r.salesRep}`,
    };
  }
  return { id: `BUYER-${r.orderId}`, name: `Account ${r.orderId}` };
}

export function computeDomainMetrics(
  rows: CleanTransactionRow[],
  sourceName: string,
  overrideDomain?: DatasetDomain | 'auto'
): DomainMetricsSummary {
  const detected = detectDatasetDomain(rows, sourceName);
  const domain = overrideDomain && overrideDomain !== 'auto' ? overrideDomain : detected;

  const entities = new Map<
    string,
    { id: string; name: string; orders: Set<string>; units: number; revenue: number }
  >();
  const offerings = new Map<string, { revenue: number; units: number }>();
  const orderIds = new Set<string>();

  let totalUnits = 0;
  let totalRevenue = 0;
  let totalProfit = 0;

  for (const r of rows) {
    const rev = Number.isFinite(r.revenue) ? r.revenue : 0;
    const prof = Number.isFinite(r.profit) ? r.profit : 0;
    const qty = Number.isFinite(r.quantity) ? r.quantity : 0;

    orderIds.add(r.orderId);
    totalUnits += qty;
    totalRevenue += rev;
    totalProfit += prof;

    const { id, name } = resolveEntityKey(r);
    const e = entities.get(id) ?? {
      id,
      name,
      orders: new Set<string>(),
      units: 0,
      revenue: 0,
    };
    e.orders.add(r.orderId);
    e.units += qty;
    e.revenue += rev;
    entities.set(id, e);

    const o = offerings.get(r.product) ?? { revenue: 0, units: 0 };
    o.revenue += rev;
    o.units += qty;
    offerings.set(r.product, o);
  }

  const entityList = Array.from(entities.values());
  const entityCount = entityList.length;
  const repeatEntityCount = entityList.filter((e) => e.orders.size >= 2).length;
  const repeatRatePct = entityCount > 0 ? (repeatEntityCount / entityCount) * 100 : 0;

  const topEntityRaw = [...entityList].sort((a, b) => b.revenue - a.revenue)[0] ?? null;
  const topEntity = topEntityRaw
    ? {
        id: topEntityRaw.id,
        name: topEntityRaw.name,
        orders: topEntityRaw.orders.size,
        units: topEntityRaw.units,
        revenue: topEntityRaw.revenue,
      }
    : null;

  const topOfferingEntry =
    Array.from(offerings.entries()).sort((a, b) => b[1].revenue - a[1].revenue)[0] ?? null;

  const labelsByDomain: Record<
    DatasetDomain,
    {
      domainLabel: string;
      entitySingular: string;
      entityPlural: string;
      unitPlural: string;
      revenueLabel: string;
      offeringLabel: string;
    }
  > = {
    education: {
      domainLabel: 'College & Admissions',
      entitySingular: 'Student',
      entityPlural: 'Students Admitted',
      unitPlural: 'Enrollments',
      revenueLabel: 'Total Admission Fees Collected',
      offeringLabel: 'Top Course / Program',
    },
    automotive: {
      domainLabel: 'Automotive Dealership',
      entitySingular: 'Customer',
      entityPlural: 'Car Buyers',
      unitPlural: 'Cars Sold',
      revenueLabel: 'Total Vehicle Sales Revenue',
      offeringLabel: 'Top Selling Car Model',
    },
    commerce: {
      domainLabel: 'Retail & Multi-Domain',
      entitySingular: 'Customer',
      entityPlural: 'Unique Customers',
      unitPlural: 'Units Sold',
      revenueLabel: 'Total Revenue Collected',
      offeringLabel: 'Top Product / Offering',
    },
  };

  return {
    domain,
    ...labelsByDomain[domain],
    entityCount,
    repeatEntityCount,
    repeatRatePct,
    totalOrders: orderIds.size,
    totalUnits,
    avgUnitsPerEntity: entityCount > 0 ? totalUnits / entityCount : 0,
    totalRevenue,
    totalProfit,
    avgRevenuePerEntity: entityCount > 0 ? totalRevenue / entityCount : 0,
    topOffering: topOfferingEntry
      ? {
          name: topOfferingEntry[0],
          revenue: topOfferingEntry[1].revenue,
          units: topOfferingEntry[1].units,
        }
      : { name: '—', revenue: 0, units: 0 },
    topEntity,
  };
}

export function buildSampleCollegeCsv(): string {
  return [
    'Student ID,Student Name,Admission Date,Order Time,Course,Department,Campus,City,Admission Channel,Counselor,Quantity,Admission Fee,Scholarship %,Total Cost,Surplus,Age Band',
    'STU-101,Tarun Yadav,2025-07-04,10:15,B.Tech Computer Science,Engineering,North Campus,Delhi,Online Portal,Dr. Mehta,1,145000,0.10,98000,47000,18-25',
    'STU-102,Ananya Verma,2025-07-08,11:20,MBA Business Analytics,Management,Main Campus,Mumbai,Counseling Desk,Prof. Nair,1,210000,0.05,135000,75000,18-25',
    'STU-103,Rohan Kulkarni,2025-07-12,14:05,B.Tech AI & Data Science,Engineering,Main Campus,Pune,Online Portal,Dr. Mehta,1,160000,0.00,104000,56000,18-25',
    'STU-104,Sneha Iyer,2025-07-18,09:45,BBA FinTech,Management,South Campus,Bengaluru,Direct Walk-in,Prof. Rao,1,95000,0.10,64000,31000,18-25',
    'STU-105,Kabir Sharma,2025-08-05,15:30,B.Tech Computer Science,Engineering,North Campus,Delhi,Online Portal,Dr. Mehta,1,145000,0.00,98000,47000,18-25',
    'STU-106,Meera Krishnan,2025-08-14,12:10,MCA Cloud Systems,Computer Apps,South Campus,Chennai,Online Portal,Prof. Iyer,1,125000,0.08,82000,43000,18-25',
    'STU-107,Arjun Deshmukh,2025-09-03,16:40,MBA Business Analytics,Management,Main Campus,Mumbai,Counseling Desk,Prof. Nair,1,210000,0.00,135000,75000,26-35',
    'STU-101,Tarun Yadav,2026-01-10,10:45,B.Tech Computer Science Sem 2,Engineering,North Campus,Delhi,Online Portal,Dr. Mehta,1,138000,0.05,92000,46000,18-25',
    'STU-102,Ananya Verma,2026-01-12,11:50,MBA Business Analytics Sem 2,Management,Main Campus,Mumbai,Online Portal,Prof. Nair,1,195000,0.00,126000,69000,18-25',
    'STU-108,Priya Nair,2026-02-07,13:25,B.Sc Data Analytics,Science,South Campus,Kochi,Direct Walk-in,Prof. Rao,1,88000,0.12,59000,29000,18-25',
    'STU-109,Vikram Joshi,2026-03-14,10:05,B.Tech AI & Data Science,Engineering,West Campus,Ahmedabad,Online Portal,Dr. Mehta,1,160000,0.00,104000,56000,18-25',
    'STU-103,Rohan Kulkarni,2026-04-02,14:20,B.Tech AI & Data Science Sem 2,Engineering,Main Campus,Pune,Online Portal,Dr. Mehta,1,152000,0.00,99000,53000,18-25',
    'STU-110,Diya Malhotra,2026-05-19,11:15,Executive MBA,Management,North Campus,Gurugram,Corporate Tie-up,Prof. Nair,1,280000,0.00,175000,105000,26-35',
    'STU-111,Siddharth Jain,2026-06-11,15:00,BBA FinTech,Management,Central Campus,Jaipur,Direct Walk-in,Prof. Rao,1,95000,0.05,64000,31000,18-25',
  ].join('\n');
}

export function buildSampleCarCompanyCsv(): string {
  return [
    'Sale ID,Sale Date,Sale Time,Customer ID,Customer Name,Car Model,Vehicle Segment,Dealership Region,City,Sales Channel,Sales Executive,Cars Sold,Sale Price,Discount %,Total Cost,Dealer Profit,Age Band',
    'CAR-2001,2025-05-12,11:30,AUTO-01,Tarun Yadav,Veridian Apex SUV,SUV,North,Delhi,Showroom,Rajesh Khanna,1,1650000,0.03,1420000,230000,26-35',
    'CAR-2002,2025-06-18,15:45,AUTO-02,Aarav Mehta,Veridian Swift EV,Electric,West,Mumbai,Online Booking,Sneha Patel,1,1280000,0.02,1105000,175000,26-35',
    'CAR-2003,2025-07-22,12:15,AUTO-03,Kiran Deshmukh,Veridian Crest Sedan,Sedan,West,Pune,Showroom,Sneha Patel,1,1420000,0.04,1230000,190000,36-45',
    'CAR-2004,2025-08-09,17:10,AUTO-04,Neha Kapoor,Veridian Metro Hatch,Hatchback,North,Noida,Showroom,Rajesh Khanna,1,780000,0.05,685000,95000,18-25',
    'CAR-2005,2025-09-14,14:20,AUTO-01,Tarun Yadav,Veridian Metro Hatch,Hatchback,North,Delhi,Showroom,Rajesh Khanna,1,790000,0.04,690000,100000,26-35',
    'CAR-2006,2025-10-28,16:05,AUTO-05,Ritesh Agarwal,Veridian Apex SUV,SUV,South,Bengaluru,Corporate Fleet,Vikram Rao,2,3300000,0.05,2810000,490000,36-45',
    'CAR-2007,2025-11-19,13:40,AUTO-02,Aarav Mehta,Veridian Crest Sedan,Sedan,West,Mumbai,Showroom,Sneha Patel,1,1450000,0.02,1245000,205000,26-35',
    'CAR-2008,2025-12-06,18:15,AUTO-06,Pooja Nair,Veridian Swift EV,Electric,South,Kochi,Online Booking,Vikram Rao,1,1290000,0.00,1100000,190000,26-35',
    'CAR-2009,2026-01-21,11:55,AUTO-05,Ritesh Agarwal,Veridian Swift EV,Electric,South,Bengaluru,Corporate Fleet,Vikram Rao,2,2560000,0.04,2180000,380000,36-45',
    'CAR-2010,2026-02-15,15:10,AUTO-07,Suresh Bansal,Veridian Apex SUV,SUV,Central,Jaipur,Showroom,Anil Verma,1,1680000,0.02,1435000,245000,46+',
    'CAR-2011,2026-03-27,12:30,AUTO-03,Kiran Deshmukh,Veridian Swift EV,Electric,West,Pune,Showroom,Sneha Patel,1,1300000,0.03,1115000,185000,36-45',
    'CAR-2012,2026-04-11,16:45,AUTO-08,Manish Tiwari,Veridian Crest Sedan,Sedan,East,Kolkata,Showroom,Debasis Roy,1,1440000,0.03,1240000,200000,36-45',
    'CAR-2013,2026-05-08,14:05,AUTO-01,Tarun Yadav,Veridian Swift EV,Electric,North,Delhi,Online Booking,Rajesh Khanna,1,1310000,0.02,1120000,190000,26-35',
    'CAR-2014,2026-06-19,17:30,AUTO-09,Divya Menon,Veridian Apex SUV,SUV,South,Chennai,Showroom,Vikram Rao,1,1690000,0.01,1440000,250000,36-45',
  ].join('\n');
}
