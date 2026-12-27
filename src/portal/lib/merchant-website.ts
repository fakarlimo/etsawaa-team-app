import type { Row } from "./domain";

/** Social pages, marketplaces, maps and directories: a page there is not the merchant's own website. */
const NOT_OWN_SITE = ["facebook.com", "fb.com", "fb.me", "instagram.com", "tiktok.com", "youtube.com", "youtu.be", "twitter.com", "x.com",
  "t.me", "telegram.me", "wa.me", "whatsapp.com", "linkedin.com", "snapchat.com", "pinterest.com", "threads.net", "linktr.ee",
  "google.com", "goo.gl", "share.google", "yellowpages.com.eg", "tripadvisor.com", "wikipedia.org", "shazam.com", "olx.com.eg", "dubizzle.com.eg",
  "etsawaa.com"];

/**
 * True when a saved link opens the merchant's own website. The address decides, because some websites were saved
 * in the social page field and some Facebook pages in the website field.
 */
export function isOwnWebsite(link: Row): boolean {
  if (link.kind !== "website" && link.kind !== "social") return false;
  const address = String(link.url).trim();
  if (!/^https?:\/\//i.test(address) || !URL.canParse(address)) return false;
  const host = new URL(address).hostname.toLowerCase();
  return /\.[a-z][a-z0-9-]+$/.test(host) && !NOT_OWN_SITE.some((site) => host === site || host.endsWith("." + site));
}

export const merchantsWithWebsite = (links: Row[]) => new Set<string>(links.filter(isOwnWebsite).map((link) => link.business_id));
