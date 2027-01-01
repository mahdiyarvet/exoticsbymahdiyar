// Neighbourhood landing pages (/exotic-vet-<slug>/), one per clinic in booking.js.
// Hours, prices and addresses always come from booking.js; only add facts here that are verified.

const mapSearch = (query, placeId) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}${placeId ? `&query_place_id=${placeId}` : ''}`;

export const CLINIC_AREAS = [
  {
    clinicId: 'miracle',
    slug: 'tehranpars',
    area: 'تهرانپارس',
    nearby: 'اگر در شرق تهران (تهرانپارس، نارمک، حکیمیه یا رسالت) هستید، این مرکز معمولاً نزدیک‌ترین گزینه است.',
    mapUrl: mapSearch('تهران، تهرانپارس، خیابان زفرقندی، پلاک ۹۰'), // the clinic has no Google Maps listing yet
  },
  {
    clinicId: 'roma',
    slug: 'niavaran',
    area: 'نیاوران',
    nearby: 'اگر در شمال تهران (نیاوران، کاشانک، دارآباد، اقدسیه یا تجریش) هستید، این مرکز معمولاً نزدیک‌ترین گزینه است.',
    mapUrl: mapSearch('کلینیک دامپزشکی روما', 'ChIJW_uqjC0Fjj8R2sI63nAWpSw'),
  },
  {
    clinicId: 'manook',
    slug: 'mollasadra',
    area: 'ملاصدرا',
    nearby: 'اگر در مرکز یا غرب تهران (ملاصدرا، ونک، یوسف‌آباد یا گیشا) هستید، این مرکز معمولاً نزدیک‌ترین گزینه است.',
    mapUrl: mapSearch('بیمارستان دامپزشکی مانوک', 'ChIJ6-EjJgAHjj8RNxvglh-qH94'),
  },
];

export const areaPath = (area) => `/exotic-vet-${area.slug}/`;
export const areaFor = (clinicId) => CLINIC_AREAS.find((a) => a.clinicId === clinicId);
