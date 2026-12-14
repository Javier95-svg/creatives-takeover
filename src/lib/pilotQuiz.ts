import type { MouseEvent } from "react";
import { toast } from "sonner";
import { CAL_BOOKING_URL, PILOT_QUIZ_FORM_ID, PILOT_QUIZ_URL } from "@/config/pilotCall";
import { captureEvent } from "@/lib/analytics";
import { ENTERPRISE_EXPERIMENT } from "@/config/enterpriseOffers";

/**
 * "Book a pilot call" on /enterprise/cohort-tracking (Javier, 2026-12-13): the
 * qualifying Typeform opens over the page, and the moment it is submitted
 * Javier's 30-minute Cal page opens in a new tab, leaving this page where it was.
 * That filters serious programs from the curious before a call lands in the
 * calendar.
 *
 * The redirect lives here, not in Typeform's settings: the form's thank-you
 * screen only shows the Cal link as text. The embed is loaded on first click,
 * so the page itself carries no Typeform code.
 */

type Popup = { open: () => void; close: () => void };
let popup: Popup | null = null;
let loading: Promise<Popup> | null = null;

const loadPopup = () => {
  if (popup) return Promise.resolve(popup);
  loading ??= Promise.all([import("@typeform/embed"), import("@typeform/embed/build/css/popup.css")]).then(([{ createPopup }]) => {
    popup = createPopup(PILOT_QUIZ_FORM_ID, {
      size: 90,
      onSubmit: ({ responseId }) => {
        captureEvent("enterprise_pilot_quiz_submitted", { experiment: ENTERPRISE_EXPERIMENT, offer: "cohort_tracking", response_id: responseId });
        openCalendar();
        popup?.close();
      },
    });
    return popup;
  });
  return loading;
};

/**
 * The Submit click inside the quiz counts as the visitor's gesture, so most
 * browsers allow this tab. If one blocks it, a notice offers the calendar link,
 * which opens a new tab from the visitor's own click.
 */
const openCalendar = () => {
  const tab = window.open(CAL_BOOKING_URL, "_blank");
  if (tab) {
    tab.opener = null;
    return;
  }
  toast("Thanks for your answers. Now pick a time for your pilot call.", {
    duration: Infinity,
    action: { label: "Pick a time", onClick: () => window.open(CAL_BOOKING_URL, "_blank", "noopener,noreferrer") },
  });
};

/**
 * Click handler for a link whose href is PILOT_QUIZ_URL. A plain click opens the
 * quiz over the page; a modified click (new tab, new window) keeps the browser's
 * default and opens the hosted form. If the embed cannot load, the hosted form
 * opens in this tab instead.
 */
export const openPilotQuiz = (event: MouseEvent<HTMLAnchorElement>, placement: string) => {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  captureEvent("enterprise_pilot_quiz_opened", { experiment: ENTERPRISE_EXPERIMENT, offer: "cohort_tracking", placement });
  loadPopup()
    .then((quiz) => quiz.open())
    .catch(() => {
      loading = null;
      window.location.assign(PILOT_QUIZ_URL);
    });
};
