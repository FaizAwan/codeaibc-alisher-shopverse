/**
 * PWA installation handling.
 * - Registers the service worker.
 * - Captures the browser's native install prompt (beforeinstallprompt).
 * - Shows/hides the "Install App" button and reports installation status.
 */
import { toast } from "./ui.js";

let deferredPrompt = null;   // native prompt captured from the browser
let installButton = null;    // the header button element

function isStandalone() {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    window.navigator.standalone === true
  );
}

function isInstalled() {
  try {
    return localStorage.getItem("rsms_installed") === "1" || isStandalone();
  } catch {
    return isStandalone();
  }
}

function updateButton() {
  if (!installButton) return;
  const show = deferredPrompt && !isInstalled();
  installButton.hidden = !show;
}

/**
 * Wire the install button (call once the app shell exists).
 * @param {string|HTMLElement} button The #install-btn element or a selector.
 */
export function initInstallButton(button) {
  installButton = typeof button === "string" ? document.querySelector(button) : button;
  if (!installButton) return;
  updateButton();

  installButton.addEventListener("click", async () => {
    if (!deferredPrompt) {
      // Fallback message for browsers without direct installation support.
      toast(
        "Installation is not supported in this browser. Use your browser menu: “Install app” or “Add to Home screen”.",
        "info"
      );
      return;
    }
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === "accepted") {
      try { localStorage.setItem("rsms_installed", "1"); } catch {}
      toast("Installing RSMS… It will open in its own window.", "success");
    }
    deferredPrompt = null;
    updateButton();
  });
}

/**
 * Register the service worker and listen for install events.
 * Call once on app startup.
 */
export function initPWA() {
  // Service worker registration (relative path so it works in sub-folders).
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js").catch((err) => {
        console.warn("Service worker registration failed:", err);
      });
    });
  }

  // Capture the native install prompt when the browser fires it.
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredPrompt = e;
    updateButton();
  });

  // The app was installed (or the prompt resolved as installed).
  window.addEventListener("appinstalled", () => {
    try { localStorage.setItem("rsms_installed", "1"); } catch {}
    deferredPrompt = null;
    updateButton();
    toast("RSMS installed! Launch it from your home screen or Start menu.", "success");
  });

  // React if the user leaves/enters standalone display mode.
  window.matchMedia("(display-mode: standalone)").addEventListener("change", updateButton);
}