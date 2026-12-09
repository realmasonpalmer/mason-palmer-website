// Booking software catalog. Prices are integer USD cents.
// A catalog entry alone does not make a service publicly bookable.
export const MASSAGE_CATALOG = Object.freeze({
  currency: "USD",
  services: {
    massage_60: {
      name: "60-minute massage", durationMinutes: 60, publicBooking: false,
      offers: [
        { sessions: 1, upfrontCents: 17500 },
        { sessions: 6, upfrontCents: 95000, installments: { count: 3, interval: "month", amountCents: 35000, totalCents: 105000 } },
      ],
    },
    massage_90: {
      name: "90-minute massage", durationMinutes: 90, publicBooking: true,
      offers: [
        { sessions: 1, upfrontCents: 25000 },
        { sessions: 6, upfrontCents: 135000, installments: { count: 3, interval: "month", amountCents: 50000, totalCents: 150000 } },
        { sessions: 12, upfrontCents: 240000, installments: { count: 3, interval: "month", amountCents: 100000, totalCents: 300000 } },
      ],
    },
  },
  promotions: {
    friendsAndFamily: {
      code: "FRIENDSANDFAM", firstVisitOnly: true, singleVisitOnly: true, stackable: false,
      discountCentsByService: { massage_60: 2500, massage_90: 5000 },
    },
  },
});
