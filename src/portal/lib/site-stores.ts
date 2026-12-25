import type { Row } from "./domain";

export type SiteStore = {
  id: string;
  slug: string;
  name_ar: string;
  name_en: string;
  logo_url: string | null;
  phone: string | null;
  status: string;
  /** registration and ID card accepted on the site; needed before "joined". Missing means unknown. */
  accepted?: boolean;
  proof?: string;
  linked_to?: { merchant: string; employee: string };
};

export type StoreChoice = SiteStore | null | undefined;

export const siteStoreUrl = (slug: string) => `https://etsawaa.com/ar/store/${slug}`;

export function legacyStoreSlug(url?: string | null) {
  const slug = url?.match(/\/store\/([^/?#]+)/)?.[1];
  if (!slug) return null;
  try {
    return decodeURIComponent(slug).toLowerCase();
  } catch {
    return slug.toLowerCase();
  }
}

export function hasLinkedStore(record?: Row) {
  return Boolean(record?.site_vendor_id || /^https?:\/\/[^ /]+\/.+/.test(record?.store_url || ""));
}

export function storeChoicePayload(choice: StoreChoice) {
  if (choice === undefined) return {};
  if (!choice) return { site_store: null };
  return { site_store: { id: choice.id, slug: choice.slug, proof: choice.proof } };
}

export function requireLinkedStore(status: string | null | undefined, choice: StoreChoice, record?: Row) {
  if (status === "onboarded" && !(choice === undefined ? hasLinkedStore(record) : choice)) {
    throw new Error("SITE_STORE_REQUIRED");
  }
  // The server has the last word; this only answers sooner when the picked store is known to be waiting.
  if (status === "onboarded" && record?.status !== "onboarded" && choice?.accepted === false) {
    throw new Error("SITE_STORE_NOT_ACCEPTED");
  }
}
