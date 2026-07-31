"use client";

import { useEffect } from "react";

export function ServiceWorkerRegister() {
  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {
        // Installability/offline caching is a progressive enhancement — a
        // failed registration should never block the app itself.
      });
    }
  }, []);

  return null;
}
