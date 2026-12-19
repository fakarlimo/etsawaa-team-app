import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { rpc } from "./api";

/**
 * Same as the website's useTeamLabel (ec066eb): some screens get only the Arabic team name;
 * in English this looks up the team's English name (team_names RPC) and falls back to the given name.
 */
export function useTeamLabel() {
  const { i18n } = useTranslation();
  const english = i18n.language === "en";
  const names = useQuery({
    queryKey: ["team-names"],
    queryFn: () => rpc<{ name: string; name_en: string | null }[]>("team_names", {}),
    enabled: english,
    staleTime: 10 * 60_000,
    retry: false,
  });
  return (name?: string | null) => {
    if (!name) return name || "";
    if (!english) return name;
    return names.data?.find((t) => t.name === name)?.name_en || name;
  };
}
