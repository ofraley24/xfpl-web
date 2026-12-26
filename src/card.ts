import { useCallback, useEffect, useRef, useState } from "react";

/** An open player card. It adds a history entry, so the phone's back button or swipe closes the card, not the page. */
export function useCard() {
  const [open, setOpen] = useState<number | null>(null);
  const pushed = useRef(false);
  useEffect(() => {
    const shut = () => { pushed.current = false; setOpen(null); };   // back, or a link to another page
    window.addEventListener("popstate", shut);
    return () => window.removeEventListener("popstate", shut);
  }, []);
  const show = useCallback((id: number) => {
    // a card opened from another card (see drop) reuses that card's entry
    if (!pushed.current && window.history.state?.card === undefined) window.history.pushState({ card: id }, "");
    pushed.current = true;
    setOpen(id);
  }, []);
  const close = useCallback(() => { if (pushed.current) window.history.back(); else setOpen(null); }, []);
  /** Close without going back, because another card is about to take over the history entry. */
  const drop = useCallback(() => { pushed.current = false; setOpen(null); }, []);
  return { open, show, close, drop };
}
