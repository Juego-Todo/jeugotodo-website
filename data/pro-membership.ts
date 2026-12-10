/** Juego Todo Membership (internally "Pro"): the ₱1,999/yr fan membership paid online. Separate from JT1 Local Membership. */

export const PRO_PLAN = "pro" as const;
export type ProPlan = typeof PRO_PLAN;

export const PRO_MEMBERSHIP_STATUSES = [
  "inactive",
  "active",
  "expired",
  "cancelled",
  "past_due",
  "pending",
] as const;
export type ProMembershipStatus = (typeof PRO_MEMBERSHIP_STATUSES)[number];

export const PRO_PAYMENT_STATUSES = [
  "unpaid",
  "pending",
  "paid",
  "failed",
  "refunded",
  "comped",
] as const;
export type ProPaymentStatus = (typeof PRO_PAYMENT_STATUSES)[number];

/** Annual Pro price in Philippine pesos. */
export const PRO_ANNUAL_PRICE_PHP = 1999;

/** Membership duration in months after activation. */
export const PRO_DURATION_MONTHS = 12;

/** Days before expiry to surface renewal reminders. */
export const PRO_REMINDER_DAYS = [30, 14, 7] as const;

export const PRO_CHECKOUT_TYPE = "juegotodo_pro" as const;

export const PRO_PRODUCT_NAME = "Juego Todo Membership";
export const PRO_PRODUCT_DESCRIPTION =
  "Annual Juego Todo Membership: 10% shop discount, free entry to selected events, food discounts and License Center access.";

export const PRO_BENEFITS = [
  {
    title: "10% discount",
    description: "10% off Juego Todo shop orders, applied automatically at checkout while your membership is active.",
  },
  {
    title: "Free event entry",
    description: "Free entry to selected Juego Todo events.",
  },
  {
    title: "20% off food",
    description: "20% off food at participating Juego Todo events and venues.",
  },
  {
    title: "Victory membership discounts",
    description: "Member pricing with Victory partners.",
  },
  {
    title: "Refresher course invites",
    description: "Invites to refresher courses that are normally paid.",
  },
  {
    title: "License Center access",
    description: "Apply for fighter, technical official, coach and council credentials.",
  },
] as const;

/** Programs and certifications shown alongside the membership. Paid via the usual application flow. */
export const JT_PROGRAMS = [
  {
    key: "master_class",
    title: "Master Class",
    price: "₱10,000",
    period: "2 days · accommodation & food included",
    points: [
      "Hotel and food included",
      "Written and practical exam leading to a certificate",
      "Seminar weekly program with Grandmasters",
      "Runs weekly or monthly",
    ],
  },
  {
    key: "technical_official",
    title: "Technical Official",
    price: "₱4,000",
    period: "per year · certification",
    points: ["Written and practical exam", "1 free retake allowed"],
  },
  {
    key: "fighter_license",
    title: "Fighter License",
    price: "₱1,499",
    period: "per year · subject to approval",
    points: [
      "1 fight fee waived",
      "FREE yearly Juego Todo Membership",
      "Medical examination clearance required",
      "Practical exam for evaluation",
      "Succeeding fights: minimum ₱500 fighter registration per event",
      "No refunds if not approved",
    ],
  },
] as const;

export const JT_PARTNER_TYPES = ["Promoters", "Directors", "Grand Masters"] as const;

export const PRO_PAGE_PATH = "/pro";
export const PRO_REDIRECT_HINT = { redirectTo: PRO_PAGE_PATH } as const;
