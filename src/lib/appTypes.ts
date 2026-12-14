import type { ScanResult } from '../services/v7Result';

export type Screen = "home" | "upload" | "processing" | "results" | "login" | "signup" | "dashboard" | "reset-password" | "privacy" | "terms" | "admin" | "pay" | "payment-return" | "payment-cancelled";

/** The screens that need a signed-in student. */
export const SIGNED_IN_SCREENS: Screen[] = ["dashboard", "upload", "processing", "results", "admin", "pay", "payment-return", "payment-cancelled"];
/** The checkout screens: their id (the session) is kept in scanId by readRoute. */
export const PAYMENT_SCREENS: Screen[] = ["pay", "payment-return", "payment-cancelled"];

export type DisplayScan = ScanResult & { template_toc?: string[] };
