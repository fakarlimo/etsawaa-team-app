type PersonAddress = { id?: string | null; staff_number?: string | number | null };

export function profilePath(person?: PersonAddress | null, tab?: string, own = false) {
  const address = person?.staff_number || (own ? "me" : person?.id) || "me";
  return `/employee/${encodeURIComponent(address)}${tab ? `?tab=${encodeURIComponent(tab)}` : ""}`;
}

/**
 * The profile has 4 tabs: Posts, About, My work (own, only when it has something) and Settings (own).
 * A colleague's profile shows only Posts and About.
 */
export function profileTabs({ own, admin, hasPay, stars, administrator }: {
  own: boolean; admin: boolean; hasPay: boolean; stars: boolean; administrator: boolean;
}) {
  // Website 8908b1c: the "Rating" tab (ratings and stars) is for non-administrators; payout methods live in Settings.
  const work = own && !administrator && (!admin || stars);
  void hasPay;
  return [
    { id: "posts", label: "Posts" },
    { id: "about", label: "About" },
    ...(work ? [{ id: "work", label: "Rating" }] : []),
    ...(own ? [{ id: "settings", label: "Settings" }] : []),
  ];
}

/** Old tab names (links, notifications, hashes) open the tab that now holds them. */
export function newProfileTab(old?: string | null) {
  const map: Record<string, string> = {
    events: "posts", media: "posts", achievements: "posts", posts: "posts",
    details: "about", documents: "about", about: "about",
    ratings: "work", stars: "work", payout: "settings", work: "work",
    security: "settings", privacy: "settings", notifications: "settings", settings: "settings",
  };
  return old ? map[old.replace(/^#/, "")] : undefined;
}

export function profileTab(tabs: ReturnType<typeof profileTabs>, requested?: string | null) {
  return tabs.find(({ id }) => id === requested)?.id ?? tabs[0].id;
}

export function legacyProfileTab(hash: string) {
  return ["#stars", "#ratings", "#payout"].includes(hash) ? hash.slice(1) : undefined;
}
