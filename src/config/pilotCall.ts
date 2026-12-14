// Javier's 30-minute Cal.com booking page.
export const CAL_BOOKING_URL = "https://cal.com/javier-creatives-takeover/30min";

// Where "Book a pilot call" and the other call buttons go on /enterprise and
// /enterprise/applicant-acquisition: straight to Javier's calendar, in a new tab
// (Javier, 2026-12-11). The contact forms also open the calendar after they send.
export const PILOT_CALL_URL = CAL_BOOKING_URL;

// The qualifying quiz (program type, cohort size, timing, needs, sign-off).
// Since 2026-12-13 every "Book a pilot call" on /enterprise/cohort-tracking
// (navbar, hero, pilot card) and the contact panel's quiz link open it over the
// page, and submitting it sends the visitor to the calendar (src/lib/pilotQuiz.ts).
// The href stays the hosted form, for new-tab clicks and as the fallback.
export const PILOT_QUIZ_FORM_ID = "EPRRkJNV";
export const PILOT_QUIZ_URL = `https://form.typeform.com/to/${PILOT_QUIZ_FORM_ID}`;
