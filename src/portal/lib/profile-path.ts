type PersonAddress = { id?: string | null; staff_number?: string | number | null };

export function profilePath(person?: PersonAddress | null, tab?: string, own = false) {
  const address = person?.staff_number || (own ? "me" : person?.id) || "me";
  return `/employee/${encodeURIComponent(address)}${tab ? `?tab=${encodeURIComponent(tab)}` : ""}`;
}

export function profileTabs({ own, admin, hasPay, stars, administrator }: {
  own: boolean; admin: boolean; hasPay: boolean; stars: boolean; administrator: boolean;
}) {
  return [
    ...(own || admin ? [{ id: "details", label: "Personal details" }] : []),
    { id: "events", label: "Events" },
    { id: "media", label: "Photos and video" },
    { id: "achievements", label: "Achievements" },
    ...(own ? [
      { id: "security", label: "Security" },
      { id: "privacy", label: "Privacy" },
      ...(!admin ? [{ id: "ratings", label: "My rating" }] : []),
      ...(stars ? [{ id: "stars", label: "Stars" }] : []),
      ...(hasPay ? [{ id: "payout", label: "Payout method" }] : []),
      ...(admin ? [{ id: "notifications", label: "Notifications" }] : []),
      ...(!administrator ? [{ id: "documents", label: "Identity documents" }] : []),
    ] : []),
  ];
}

export function profileTab(tabs: ReturnType<typeof profileTabs>, requested?: string | null) {
  return tabs.find(({ id }) => id === requested)?.id ?? tabs[0].id;
}

export function legacyProfileTab(hash: string) {
  return ["#stars", "#ratings", "#payout"].includes(hash) ? hash.slice(1) : undefined;
}
