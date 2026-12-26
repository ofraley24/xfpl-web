import { useSyncExternalStore } from "react";

const query = window.matchMedia("(max-width: 600px)");
const subscribe = (f: () => void) => { query.addEventListener("change", f); return () => query.removeEventListener("change", f); };
/** True on a phone-width screen (the same 600px as styles.css): charts draw a smaller canvas so their text stays readable. */
export const usePhone = () => useSyncExternalStore(subscribe, () => query.matches);
