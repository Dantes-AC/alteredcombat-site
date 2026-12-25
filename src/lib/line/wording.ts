/** The name on the board and in the browser tab. */
export const QUEUE_TITLE = "Game Queue";

/** When the first text goes out, on the screen after joining: "We'll text (555) 555-5555 when you're on deck." */
export const FIRST_TEXT_WHEN = "when you're on deck";

// Text consent wording for the join-the-line screen. It has to match what's submitted to Twilio,
// so change CONSENT_VERSION whenever these words change. The version is part of every consent record.
export const CONSENT_VERSION = "2026-12-24.2";
export const CONSENT_LEAD = "Text me about my place in line, game updates, and schedule or safety changes at this event.";
export const CONSENT_FINE_PRINT =
  "I agree to receive recurring automated texts from Altered Combat, at the mobile number provided, about this event only. Message frequency varies. Message and data rates may apply. Reply HELP for help or STOP to opt out. Consent is not required to play.";
