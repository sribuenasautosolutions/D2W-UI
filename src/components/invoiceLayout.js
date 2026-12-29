// The invoice layout of a store: theme, page, sections and item columns. Saved per store in the backend,
// which checks the same keys and values (com.util.InvoiceLayout).
import { DEFAULT_PRINT_SETTINGS, INVOICE_THEMES, readPrintSettings } from "./InvoiceThemeSwitch";

const CHOICES = {
  themeKey: INVOICE_THEMES.map((theme) => theme.key),
  paperSize: ["A4", "A5"],
  orientation: ["portrait", "landscape"],
  textSize: ["small", "medium", "large"],
};

// The footer note belongs to vendor bills and has no switch.
const LAYOUT_KEYS = Object.keys(DEFAULT_PRINT_SETTINGS).filter((key) => key !== "showFooterNote");

export const DEFAULT_LAYOUT = Object.fromEntries(LAYOUT_KEYS.map((key) => [key, DEFAULT_PRINT_SETTINGS[key]]));

const isAllowed = (key, value) => {
  if (CHOICES[key]) return CHOICES[key].includes(value);
  if (key === "accentColor") return value === "" || /^#[0-9a-f]{6}$/i.test(value);
  return typeof value === "boolean";
};

/** All layout settings. A missing or damaged value counts as the default. */
export const cleanLayout = (saved) =>
  Object.fromEntries(LAYOUT_KEYS.map((key) => [key, isAllowed(key, saved?.[key]) ? saved[key] : DEFAULT_LAYOUT[key]]));

// Before V58 the layout was kept in the browser for all stores together. A store that has not saved its own
// layout still shows that one. It is copied once, before the first save, so saving one store never changes another.
const OLD_LAYOUT_KEY = "invoiceLayoutBeforeStores";

export function oldBrowserLayout() {
  try {
    const kept = localStorage.getItem(OLD_LAYOUT_KEY);
    return cleanLayout(kept ? JSON.parse(kept) : readPrintSettings());
  } catch {
    return DEFAULT_LAYOUT;
  }
}

/** Call before the browser settings are changed. */
export function keepOldBrowserLayout() {
  try {
    if (!localStorage.getItem(OLD_LAYOUT_KEY)) localStorage.setItem(OLD_LAYOUT_KEY, JSON.stringify(oldBrowserLayout()));
  } catch {
    /* storage unavailable */
  }
}

/** The layout of an invoice or proforma. `saved` is the invoiceLayout sent with it: the one of its own store. */
export const documentLayout = (saved) => (saved ? cleanLayout(saved) : oldBrowserLayout());
