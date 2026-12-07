import type messages from "./messages";

type Messages = typeof messages;

/** The dictionary for one locale: `{ hero: {...}, pricing: {...}, ... }`. */
export type Dictionary = { [K in keyof Messages]: Messages[K]["ru"] };
