/** Accepts only paths on this site, so sign-in links cannot redirect elsewhere. */
export const safeNext = (v: unknown) => (typeof v === "string" && /^\/(?![/\\])[\w\-./?=&%:]*$/.test(v) ? v : "");
