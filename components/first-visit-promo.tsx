"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { FIRST_VISIT_OFFER } from "@/lib/first-visit-offer";

const STORAGE_KEY = "aurelle:first-visit-offer:seen:v1";

export function FirstVisitPromo() {
  const dialog = useRef<HTMLDialogElement>(null);
  const openedManually = useRef(false);

  useEffect(() => {
    const modal = dialog.current;
    if (!modal) return;
    try {
      if (window.sessionStorage.getItem(STORAGE_KEY)) return;
    } catch {
      // The manual offer button still works if browser storage is unavailable.
      return;
    }
    const timeout = window.setTimeout(() => {
      if (!openedManually.current && !modal.open && !document.querySelector("dialog[open]")) {
        modal.showModal();
        try { window.sessionStorage.setItem(STORAGE_KEY, "1"); } catch { /* optional */ }
      }
    }, 1500);
    return () => window.clearTimeout(timeout);
  }, []);

  function openOffer() {
    if (dialog.current && !dialog.current.open) {
      openedManually.current = true;
      dialog.current.showModal();
      try { window.sessionStorage.setItem(STORAGE_KEY, "1"); } catch { /* optional */ }
    }
  }

  return (
    <>
      <button type="button" className="first-visit-trigger" onClick={openOffer} aria-haspopup="dialog">
        New here? Take {FIRST_VISIT_OFFER.discount} off your first visit
      </button>
      <dialog ref={dialog} className="first-visit-dialog" aria-labelledby="first-visit-title" aria-describedby="first-visit-terms">
        <div className="first-visit-visual" aria-hidden="true" />
        <div className="first-visit-content">
          <button type="button" className="first-visit-close" aria-label="Close first-visit offer" onClick={() => dialog.current?.close()}>
            <span aria-hidden="true">×</span>
          </button>
          <p className="eyebrow first-visit-brand">Aurelle Nail Lounge</p>
          <p className="eyebrow first-visit-kicker">A welcome for new clients</p>
          <h2 id="first-visit-title">{FIRST_VISIT_OFFER.discount} off<br/><em>your first visit.</em></h2>
          <p>Make a little time for yourself. We’ll confirm your offer when we confirm your appointment.</p>
          <Link href={`/booking?offer=${FIRST_VISIT_OFFER.code}`} className="button" onClick={() => dialog.current?.close()}>
            Book my first visit
          </Link>
          <p id="first-visit-terms" className="first-visit-terms">{FIRST_VISIT_OFFER.terms}</p>
        </div>
      </dialog>
    </>
  );
}
