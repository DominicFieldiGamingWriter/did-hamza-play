import { unstable_cache } from "next/cache";
import { isClubFriendlyMatch } from "./match-record";
import { getSupabaseAdmin } from "./supabase";

export const getCachedHamzaPlayerPage = unstable_cache(
  async () => {
    const { data, error } =
      await getSupabaseAdmin()
        .from("player_page")
        .select("*")
        .eq("id", 1)
        .maybeSingle();

    if (error) {
      throw error;
    }

    return data;
  },
  ["hamza-player-page"],
  {
    revalidate: 60,
    tags: ["hamza-player-page"]
  }
);

export function hamzaLastFixture(data: any) {
  return data?.last_fixture && !isClubFriendlyMatch(data.last_fixture)
    ? data.last_fixture
    : null;
}

export function hamzaLatestStatus(data: any) {
  const lastFixture = hamzaLastFixture(data);
  return lastFixture?.player_status ?? data?.player_status?.latest_match ?? null;
}

export function hamzaLatestPlayedFromData(data: any): boolean {
  return hamzaLatestStatus(data)?.played === true;
}

export async function getHamzaLatestPlayed(): Promise<boolean | null> {
  try {
    const data = await getCachedHamzaPlayerPage();
    if (!data) return null;
    return hamzaLatestPlayedFromData(data);
  } catch (error) {
    console.error("Hamza latest status lookup failed:", error);
    return null;
  }
}
