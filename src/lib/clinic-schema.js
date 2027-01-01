// schema.org opening hours for a clinic from data/booking.js (hour keys follow JS getDay()).
const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export const openingHours = (clinic) =>
  Object.entries(clinic.hours).flatMap(([day, ranges]) =>
    ranges.map(([opens, closes]) => ({
      '@type': 'OpeningHoursSpecification', dayOfWeek: `https://schema.org/${DAY_NAMES[Number(day)]}`, opens, closes,
    })));
