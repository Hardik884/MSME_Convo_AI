"use client";

import { useEffect, useState } from "react";
import { t } from "@/lib/strings";

/** Thin banner shown while the phone has no connection. */
export function OfflineBanner() {
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    const update = () => setOffline(!navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  if (!offline) return null;
  return (
    <div role="status" className="bg-amber-500/90 px-3 py-1.5 text-center text-xs font-medium text-black">
      {t.offlineBanner}
    </div>
  );
}
