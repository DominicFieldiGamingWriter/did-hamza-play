import { getSupabaseAdmin } from "./supabase";
import {
  getEvent,
  getFixtureIncidents,
  getFixturePlayerStats,
  getLineups,
  getPlayer,
  getTeamById,
  getTeamFixtures
} from "./bsd";
import { extractConfirmedStartingXI, hasVerifiedConfirmedTeamSheet } from "./confirmed-starting-xi";
import { isCancelledFixture, isFinalFixture, isLiveFixture } from "./fixture-lifecycle";
import { applyTroyFixtureOverride } from "./troy-fixture-overrides";
import { maybePublishTroyFacebookMatchResult } from "./troy-facebook";
import { withBsdUsageContext, trackBsdRefreshRun } from "./bsd-usage";
import { TROY_PROPLINE_TARGET, refreshStoredPlayerOdds, sameStoredJson, selectOddsClubFixture } from "./propline-odds";

const TROY_PLAYER_ID = 5487;
const TROY_PLAYER_NAME = "Troy Parrott";
const TROY_CLUB_ID = 56;
const TROY_NATIONAL_TEAM_ID = 729;
const DEFINITIVE_LINEUP_STATUSES = new Set([
  "confirmed_start",
  "confirmed_bench",
  "confirmed_not_in_squad"
]);

function fixtureId(fixture: any): number {
  const value = Number(fixture?.id ?? fixture?.event_id);
  return Number.isSafeInteger(value) && value > 0 ? value : 0;
}

function fixtureKickoff(fixture: any): string | null {
  const value = fixture?.time?.kickoff_at ?? fixture?.time?.start_time ??
    fixture?.kickoff_at ?? fixture?.kickoff ?? fixture?.event_date ??
    fixture?.date ?? fixture?.start_time;
  if (typeof value !== "string" || !value.trim() || !Number.isFinite(Date.parse(value))) return null;
  return new Date(value).toISOString();
}

function fixtureTime(fixture: any): number {
  const value = fixtureKickoff(fixture);
  return value ? Date.parse(value) : 0;
}

function tagFixture(fixture: any, teamType: "club" | "national", teamName: string, teamId: number) {
  if (!fixture || typeof fixture !== "object") return null;
  return {
    ...fixture,
    tracked_team_type: teamType,
    tracked_team_name: teamName,
    tracked_team_id: teamId
  };
}

function findPlayerStatsRecord(value: any, playerId: number, depth = 0, keyHint = ""): any | null {
  if (!value || depth > 7) return null;
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findPlayerStatsRecord(item, playerId, depth + 1);
      if (found) return found;
    }
    return null;
  }
  if (typeof value !== "object") return null;
  const candidateId = value.player_id ?? value.player?.id ?? value.player?.player_id ??
    value.athlete_id ?? value.participant?.id ?? value.athlete?.id ??
    ((value.rating !== undefined || value.minutes !== undefined) ? value.id : null);
  if (Number(candidateId) === playerId || keyHint === String(playerId)) return value;
  for (const [key, child] of Object.entries(value)) {
    const found = findPlayerStatsRecord(child, playerId, depth + 1, key);
    if (found) return found;
  }
  return null;
}

function playerMinutes(stats: any): number | null {
  const candidates = [
    stats?.minutes, stats?.minutes_played, stats?.played_minutes, stats?.min,
    stats?.games?.minutes, stats?.stats?.minutes, stats?.statistics?.minutes,
    stats?.statistics?.[0]?.minutes
  ];
  for (const value of candidates) {
    const n = Number(value);
    if (Number.isFinite(n) && n > 0 && n <= 130) return n;
  }
  return null;
}

function incidentType(incident: any): string {
  return String(incident?.type ?? incident?.event_type ?? incident?.incident_type ??
    incident?.action_type ?? incident?.kind ?? "").trim().toLowerCase();
}

function appearanceSummary(input: {
  played: boolean | null;
  started: boolean;
  notInSquad: boolean;
  subbedOnMinute: number | null;
  subbedOffMinute: number | null;
  minutes: number | null;
}): string {
  if (input.played === false && input.notInSquad) return "Not in squad.";
  if (input.played === false) return "Did not start. Did not come on.";
  if (input.played === null) return "Appearance not confirmed by the available match data.";
  if (input.subbedOnMinute !== null) return `Came on as a substitute after ${input.subbedOnMinute} mins.`;
  if (input.started && input.subbedOffMinute !== null) return `Started. Substituted off after ${input.subbedOffMinute} mins.`;
  if (input.started && input.minutes !== null) return `Started. Played ${input.minutes} mins.`;
  if (input.started) return "Started.";
  if (input.minutes !== null) return `Played ${input.minutes} mins.`;
  return "Played.";
}

async function buildPlayerAppearance(fixture: any) {
  const id = fixtureId(fixture);
  if (!id) return null;

  const [lineupResult, statsResult, incidentsResult] = await Promise.allSettled([
    fixture?.lineup_data && typeof fixture.lineup_data === "object"
      ? Promise.resolve(fixture.lineup_data)
      : getLineups(id),
    getFixturePlayerStats(id),
    Array.isArray(fixture?.incidents)
      ? Promise.resolve(fixture.incidents)
      : getFixtureIncidents(id)
  ]);

  let lineupData: any = null;
  if (lineupResult.status === "fulfilled") {
    const value: any = lineupResult.value;
    lineupData = value?.lineup_data ?? value ?? null;
  }

  const statsPayload = statsResult.status === "fulfilled" ? statsResult.value : [];
  const incidents = incidentsResult.status === "fulfilled" && Array.isArray(incidentsResult.value)
    ? incidentsResult.value
    : [];
  const stats = findPlayerStatsRecord(statsPayload, TROY_PLAYER_ID);
  const minutes = playerMinutes(stats);
  const kickoff = fixtureKickoff(fixture);
  const verifiedLineup = Boolean(lineupData && hasVerifiedConfirmedTeamSheet(lineupData, kickoff));
  const confirmedXI = verifiedLineup
    ? extractConfirmedStartingXI(lineupData, fixture, TROY_PLAYER_ID, TROY_PLAYER_NAME)
    : null;

  const subbedOn = incidents.find((item: any) =>
    incidentType(item) === "substitution" && Number(item?.player_in_id ?? item?.player_in?.id) === TROY_PLAYER_ID
  ) ?? null;
  const subbedOff = incidents.find((item: any) =>
    incidentType(item) === "substitution" && Number(item?.player_out_id ?? item?.player_out?.id) === TROY_PLAYER_ID
  ) ?? null;
  const playerGoals = incidents.filter((item: any) =>
    incidentType(item) === "goal" &&
    Number(item?.player_id ?? item?.player?.id) === TROY_PLAYER_ID &&
    item?.is_own_goal !== true && item?.goal_type !== "own_goal"
  );
  const playerAssists = incidents.filter((item: any) =>
    incidentType(item) === "goal" &&
    Number(item?.assist_id ?? item?.assistant_id ?? item?.assist?.id) === TROY_PLAYER_ID
  );
  const redCard = incidents.find((item: any) =>
    Number(item?.player_id ?? item?.player?.id) === TROY_PLAYER_ID &&
    /red|dismiss|sent.?off/i.test(String(item?.card_type ?? item?.type ?? item?.description ?? ""))
  ) ?? null;

  const role = confirmedXI?.playerRole ?? null;
  const started = role === "starting";
  const notInSquad = role === "not_in_squad";
  let played: boolean | null = null;

  if (started || subbedOn || subbedOff || redCard || (minutes ?? 0) > 0 ||
      playerGoals.length > 0 || playerAssists.length > 0) {
    played = true;
  } else if (verifiedLineup && (role === "substitute" || notInSquad)) {
    played = false;
  }

  const subbedOnMinute = subbedOn ? Number(subbedOn.minute) || null : null;
  const subbedOffMinute = subbedOff ? Number(subbedOff.minute) || null : null;
  const summary = appearanceSummary({
    played, started, notInSquad, subbedOnMinute, subbedOffMinute, minutes
  });

  const status = {
    type: played === true ? "played" : played === false ? "unused_substitute" : "unknown",
    label: played === true ? "Played" : played === false ? "Did not play" : "Appearance unconfirmed",
    played,
    appearance: {
      bench: role === "substitute",
      minutes,
      started,
      summary,
      came_on_for: null,
      went_off_for: null,
      came_on_for_id: null,
      went_off_for_id: null,
      subbed_on_minute: subbedOnMinute,
      subbed_off_minute: subbedOffMinute,
      goals: playerGoals.length,
      assists: playerAssists.length
    }
  };

  return {
    status,
    lineupData,
    incidents,
    currentStatus: subbedOff ? "subbed_off" : subbedOn ? "subbed_on" : started ? "started" :
      played === false ? "not_playing" : "unknown"
  };
}

function availabilityStatus(player: any) {
  const availability = String(player?.availability ?? "").trim().toLowerCase();
  const injury = String(player?.injury_type ?? "").trim();
  const unavailable = /injur|suspend|unavailable|doubt|not.?available/.test(availability) || Boolean(injury);
  if (unavailable) {
    return {
      status: "definitely_out",
      type: injury ? "injured" : availability,
      phase: "availability",
      tone: "negative",
      label: "Likely unavailable",
      pillLabel: "Likely unavailable",
      reason: injury ? `The player feed lists: ${injury}.` : "The player feed currently marks Troy unavailable."
    };
  }
  if (/available|fit|ready/.test(availability)) {
    return {
      status: "likely_available",
      type: "likely_available",
      phase: "availability",
      tone: "positive",
      label: "Troy is likely available",
      pillLabel: "Troy is likely available",
      reason: "No current injury, doubt or suspension is listed in the player feed."
    };
  }
  return {
    status: "availability_unknown",
    type: "availability_unknown",
    phase: "availability",
    tone: "warning",
    label: "Availability not confirmed",
    pillLabel: "Availability not confirmed",
    reason: "The player feed has not provided a clear availability status."
  };
}

function keepConfirmedNextStatus(previous: any, nextFixture: any) {
  const id = fixtureId(nextFixture);
  const kickoff = fixtureKickoff(nextFixture);
  return Boolean(
    previous &&
    DEFINITIVE_LINEUP_STATUSES.has(String(previous.status ?? previous.type ?? "")) &&
    Number(previous.lineup_fixture_id) === id &&
    previous.fixture_kickoff === kickoff
  );
}

export async function runTroyRefresh() {
  const startedAt = Date.now();
  const startedIso = new Date(startedAt).toISOString();

  return withBsdUsageContext({ job_type: "troy_full_refresh", site: "troy" }, async () => {
    try {
      const supabase = getSupabaseAdmin();
      const { data: previous, error: previousError } = await supabase
        .from("troy_player_page")
        .select("player_status,last_fixture,next_fixtures")
        .eq("id", 1)
        .maybeSingle();
      if (previousError) throw previousError;

      const [playerResult, teamResult, clubResult, nationalResult] = await Promise.all([
        getPlayer(TROY_PLAYER_ID),
        getTeamById(TROY_CLUB_ID),
        getTeamFixtures(TROY_CLUB_ID, { upcomingLimit: 40, upcomingHorizonDays: 180 }),
        getTeamFixtures(TROY_NATIONAL_TEAM_ID, { upcomingLimit: 20, upcomingHorizonDays: 180 })
      ]);

      const clubName = String(playerResult?.current_team?.name ?? playerResult?.team?.name ??
        playerResult?.team_name ?? teamResult?.name ?? "Real Betis");
      const nationalName = String(playerResult?.national_team?.name ?? "Ireland");
      const clubLive = tagFixture(clubResult?.live, "club", clubName, TROY_CLUB_ID);
      const nationalLive = tagFixture(nationalResult?.live, "national", nationalName, TROY_NATIONAL_TEAM_ID);
      const liveFixture = [clubLive, nationalLive].filter(Boolean).sort((a: any, b: any) => fixtureTime(b) - fixtureTime(a))[0] ?? null;

      const clubLast = tagFixture(clubResult?.last, "club", clubName, TROY_CLUB_ID);
      const nationalLast = tagFixture(nationalResult?.last, "national", nationalName, TROY_NATIONAL_TEAM_ID);
      let lastFixture = [clubLast, nationalLast].filter(Boolean).sort((a: any, b: any) => fixtureTime(b) - fixtureTime(a))[0] ?? null;

      const nextMap = new Map<number, any>();
      const nowMs = Date.now();
      const threeMonthsMs = nowMs + 92 * 24 * 60 * 60 * 1000;
      const collectUpcoming = (fixtures: any[], teamType: "club" | "national", teamName: string, teamId: number) => {
        for (const fixture of fixtures) {
          const tagged = applyTroyFixtureOverride(tagFixture(fixture, teamType, teamName, teamId));
          const id = fixtureId(tagged);
          const status = String(tagged?.status ?? tagged?.time?.status ?? "").trim().toLowerCase();
          const postponedOrAbandoned = status === "postponed" || status === "abandoned";
          if (id && (fixtureTime(tagged) > nowMs || postponedOrAbandoned)) nextMap.set(id, tagged);
        }
      };
      collectUpcoming(Array.isArray(clubResult?.next) ? clubResult.next : [], "club", clubName, TROY_CLUB_ID);
      collectUpcoming(Array.isArray(nationalResult?.next) ? nationalResult.next : [], "national", nationalName, TROY_NATIONAL_TEAM_ID);
      const discovered = Array.from(nextMap.values()).sort((a, b) => fixtureTime(a) - fixtureTime(b));
      const lastNationalMs = discovered
        .filter((fixture) => fixture?.tracked_team_type === "national")
        .reduce((latest, fixture) => Math.max(latest, fixtureTime(fixture)), 0);
      const horizonMs = Math.max(threeMonthsMs, lastNationalMs > 0 ? lastNationalMs + 3 * 24 * 60 * 60 * 1000 : 0);
      const nextFixtures = discovered.filter((fixture) => {
        const kickoff = fixtureTime(fixture);
        const status = String(fixture?.status ?? "").trim().toLowerCase();
        return kickoff <= horizonMs || status === "postponed" || status === "abandoned" || fixture?.tracked_team_type === "national";
      });

      let latestStatus = lastFixture ? await buildPlayerAppearance(lastFixture) : null;
      if (lastFixture && latestStatus) {
        lastFixture = {
          ...lastFixture,
          lineup_data: latestStatus.lineupData ?? lastFixture.lineup_data ?? null,
          incidents: latestStatus.incidents.length ? latestStatus.incidents : lastFixture.incidents ?? [],
          player_status: latestStatus.status
        };
      }

      let liveStatus: any = null;
      let storedLiveFixture = liveFixture;
      if (liveFixture) {
        liveStatus = await buildPlayerAppearance(liveFixture);
        if (liveStatus) {
          storedLiveFixture = {
            ...liveFixture,
            lineup_data: liveStatus.lineupData ?? liveFixture.lineup_data ?? null,
            incidents: liveStatus.incidents.length ? liveStatus.incidents : liveFixture.incidents ?? [],
            player_status: {
              ...liveStatus.status,
              current_status: liveStatus.currentStatus
            }
          };
        }
      }

      const oldPlayerStatus = previous?.player_status && typeof previous.player_status === "object"
        ? previous.player_status
        : {};
      const baseAvailability = availabilityStatus(playerResult);
      const nextFixture = nextFixtures[0] ?? null;
      const nextStatus = keepConfirmedNextStatus(oldPlayerStatus.next_match, nextFixture)
        ? oldPlayerStatus.next_match
        : baseAvailability;

      const nextClubFixture = selectOddsClubFixture(nextFixtures);
      const playerOddsResult = await refreshStoredPlayerOdds({
        target: TROY_PROPLINE_TARGET,
        previous: oldPlayerStatus.player_odds ?? null,
        previousRefresh: oldPlayerStatus.player_odds_refresh ?? null,
        preferredFixture: nextClubFixture,
        storedFixtures: previous?.next_fixtures ?? null,
        fixtureListOk: Array.isArray(clubResult?.next)
      });
      const playerOdds = sameStoredJson(playerOddsResult.odds, oldPlayerStatus.player_odds)
        ? oldPlayerStatus.player_odds ?? null
        : playerOddsResult.odds;
      const playerOddsRefresh = sameStoredJson(playerOddsResult.refresh, oldPlayerStatus.player_odds_refresh)
        ? oldPlayerStatus.player_odds_refresh ?? playerOddsResult.refresh
        : playerOddsResult.refresh;

      const playerStatus = {
        ...oldPlayerStatus,
        latest_match: latestStatus?.status ?? null,
        next_match: nextStatus,
        live_match: liveStatus?.status ?? null,
        player_odds: playerOdds,
        player_odds_refresh: playerOddsRefresh,
        refreshed_at: new Date().toISOString()
      };

      const update = {
        player_id: TROY_PLAYER_ID,
        player_name: TROY_PLAYER_NAME,
        team_id: Number(playerResult?.current_team_id ?? teamResult?.id ?? TROY_CLUB_ID),
        team_name: clubName,
        team_logo: teamResult?.logo_url ?? teamResult?.logo ?? teamResult?.image_url ?? null,
        player_photo: playerResult?.photo_url ?? playerResult?.photo ?? playerResult?.image_url ?? null,
        last_fixture: lastFixture,
        next_fixtures: nextFixtures,
        live_fixture: storedLiveFixture,
        player_status: playerStatus,
        updated_at: new Date().toISOString(),
        last_full_refresh_at: new Date().toISOString(),
        last_fixture_discovery_at: new Date().toISOString()
      };

      const { error } = await supabase.from("troy_player_page").update(update).eq("id", 1);
      if (error) throw error;

      try {
        const facebookResult = await maybePublishTroyFacebookMatchResult(previous?.last_fixture ?? null, lastFixture);
        if (!["published", "already_claimed", "not_new", "disabled"].includes(facebookResult.status)) {
          console.error("TROY_FACEBOOK_AUTO_POST_NOT_PUBLISHED", {
            fixture_id: fixtureId(lastFixture),
            status: facebookResult.status
          });
        }
      } catch (facebookError) {
        console.error("TROY_FACEBOOK_AUTO_POST_FAILED", facebookError);
      }

      const finishedAt = Date.now();
      trackBsdRefreshRun({
        started_at: startedIso,
        finished_at: new Date(finishedAt).toISOString(),
        result: "success",
        duration_ms: finishedAt - startedAt,
        provider_code: null
      });

      return {
        ok: true,
        player_id: TROY_PLAYER_ID,
        player_name: TROY_PLAYER_NAME,
        club: clubName,
        latest_fixture_id: fixtureId(lastFixture),
        live_fixture_id: fixtureId(storedLiveFixture),
        next_fixture_count: nextFixtures.length,
        updated_at: update.updated_at
      };
    } catch (error) {
      const finishedAt = Date.now();
      trackBsdRefreshRun({
        started_at: startedIso,
        finished_at: new Date(finishedAt).toISOString(),
        result: "error",
        duration_ms: finishedAt - startedAt,
        provider_code: null
      });
      throw error;
    }
  });
}

export async function runTroyLineupWorker() {
  return withBsdUsageContext({ job_type: "troy_lineup", site: "troy" }, async () => {
    const supabase = getSupabaseAdmin();
    const { data: page, error: pageError } = await supabase
      .from("troy_player_page")
      .select("next_fixtures,player_status")
      .eq("id", 1)
      .maybeSingle();
    if (pageError) throw pageError;

    const nextFixture = (Array.isArray(page?.next_fixtures) ? page.next_fixtures : [])
      .filter((fixture: any) => fixture && fixtureId(fixture) > 0 && fixtureKickoff(fixture))
      .sort((a: any, b: any) => fixtureTime(a) - fixtureTime(b))[0] ?? null;
    if (!nextFixture) return { ok: true, skipped: true, reason: "no_upcoming_fixture" };

    const eventId = fixtureId(nextFixture);
    const kickoff = fixtureKickoff(nextFixture)!;
    const minutesUntilKickoff = (Date.parse(kickoff) - Date.now()) / 60000;
    if (minutesUntilKickoff > 65 || minutesUntilKickoff < -105) {
      return { ok: true, skipped: true, reason: "outside_lineup_window", event_id: eventId };
    }

    const { data: saved, error: savedError } = await supabase
      .from("troy_player_lineup_status")
      .select("status")
      .eq("id", 1)
      .maybeSingle();
    if (savedError) throw savedError;
    const previous = saved?.status ?? {};
    if (keepConfirmedNextStatus(previous, nextFixture)) {
      return { ok: true, skipped: true, reason: "already_confirmed", event_id: eventId };
    }
    const previousCheckedAt = typeof previous.lineup_checked_at === "string"
      ? Date.parse(previous.lineup_checked_at)
      : NaN;
    if (Number.isFinite(previousCheckedAt) && Date.now() - previousCheckedAt < 105_000 &&
        Number(previous.lineup_fixture_id) === eventId) {
      return { ok: true, skipped: true, reason: "recently_checked", event_id: eventId };
    }

    const rawLineups = await getLineups(eventId);
    const lineupData = rawLineups && typeof rawLineups === "object"
      ? { ...rawLineups, status: rawLineups.status ?? "unavailable" }
      : null;
    const official = Boolean(lineupData && hasVerifiedConfirmedTeamSheet(lineupData, kickoff));
    const xi = official
      ? extractConfirmedStartingXI(lineupData, nextFixture, TROY_PLAYER_ID, TROY_PLAYER_NAME)
      : null;
    const now = new Date().toISOString();

    let status: any;
    if (!xi) {
      status = {
        status: "lineup_pending",
        type: "lineup_pending",
        phase: "team_news",
        tone: "warning",
        label: "Waiting for official team sheet",
        pillLabel: "Awaiting line-up",
        reason: "The official team sheet has not been confirmed by the provider yet.",
        lineup_fixture_id: eventId,
        fixture_kickoff: kickoff,
        lineup_checked_at: now,
        lineup_data: official ? lineupData : null
      };
    } else {
      const roleStatus = xi.playerRole === "starting"
        ? "confirmed_start"
        : xi.playerRole === "substitute"
          ? "confirmed_bench"
          : "confirmed_not_in_squad";
      const label = xi.playerRole === "starting"
        ? "Troy is named in the starting XI"
        : xi.playerRole === "substitute"
          ? "Troy is named among the substitutes"
          : "Troy is not named in the confirmed squad";
      status = {
        status: roleStatus,
        type: roleStatus,
        phase: "team_sheet",
        tone: xi.playerRole === "starting" ? "positive" : xi.playerRole === "substitute" ? "warning" : "negative",
        label,
        pillLabel: label,
        reason: label + ".",
        lineup_fixture_id: eventId,
        fixture_kickoff: kickoff,
        lineup_checked_at: now,
        lineup_data: lineupData
      };
    }

    const { error: lineupWriteError } = await supabase
      .from("troy_player_lineup_status")
      .upsert({ id: 1, status, updated_at: now }, { onConflict: "id" });
    if (lineupWriteError) throw lineupWriteError;

    const oldStatus = page?.player_status && typeof page.player_status === "object" ? page.player_status : {};
    const { error: pageWriteError } = await supabase
      .from("troy_player_page")
      .update({
        player_status: { ...oldStatus, next_match: status },
        updated_at: now
      })
      .eq("id", 1);
    if (pageWriteError) throw pageWriteError;

    return { ok: true, event_id: eventId, status: status.status, lineup_checked_at: now };
  });
}


export async function runTroyLivePoll() {
  return withBsdUsageContext({ job_type: "troy_live_poll", site: "troy" }, async () => {
    const supabase = getSupabaseAdmin();
    const { data: page, error } = await supabase
      .from("troy_player_page")
      .select("last_fixture,live_fixture,next_fixtures,player_status")
      .eq("id", 1)
      .maybeSingle();
    if (error) throw error;

    const now = Date.now();
    const existingLive = page?.live_fixture && fixtureId(page.live_fixture) > 0
      ? page.live_fixture
      : null;
    const candidates = (Array.isArray(page?.next_fixtures) ? page.next_fixtures : [])
      .filter((fixture: any) => {
        const kickoff = fixtureTime(fixture);
        return fixtureId(fixture) > 0 && kickoff > 0 &&
          kickoff >= now - 105 * 60_000 && kickoff <= now + 65 * 60_000;
      })
      .sort((a: any, b: any) => fixtureTime(a) - fixtureTime(b));
    const candidate = existingLive ?? candidates[0] ?? null;
    if (!candidate) {
      return { ok: true, skipped: true, reason: "no_live_or_near_kickoff_fixture" };
    }

    const eventId = fixtureId(candidate);
    const event = await getEvent(eventId);
    if (!event) {
      return { ok: true, skipped: true, reason: "provider_event_unavailable", event_id: eventId };
    }

    const merged = {
      ...candidate,
      ...event,
      id: fixtureId(event) || eventId,
      tracked_team_type: event?.tracked_team_type ?? candidate?.tracked_team_type ?? "club",
      tracked_team_name: event?.tracked_team_name ?? candidate?.tracked_team_name ?? "Real Betis",
      tracked_team_id: Number(event?.tracked_team_id ?? candidate?.tracked_team_id ?? TROY_CLUB_ID)
    };

    const final = isFinalFixture(merged, eventId);
    const cancelled = isCancelledFixture(merged);
    const live = isLiveFixture(merged);
    if (!final && !cancelled && !live) {
      return {
        ok: true,
        skipped: true,
        reason: "provider_event_not_live",
        event_id: eventId,
        provider_status: merged.status ?? merged.time?.status ?? null
      };
    }

    const appearance = await buildPlayerAppearance(merged);
    const nowIso = new Date().toISOString();
    const updatedFixture = {
      ...merged,
      lineup_data: appearance?.lineupData ?? merged.lineup_data ?? null,
      incidents: appearance?.incidents?.length ? appearance.incidents : merged.incidents ?? [],
      player_status: appearance
        ? { ...appearance.status, current_status: appearance.currentStatus }
        : merged.player_status ?? null
    };

    const oldStatus = page?.player_status && typeof page.player_status === "object"
      ? page.player_status
      : {};
    const finalFixture = {
      ...updatedFixture,
      player_status: appearance?.status ?? updatedFixture.player_status
    };

    if (final) {
      const { error: updateError } = await supabase
        .from("troy_player_page")
        .update({
          last_fixture: finalFixture,
          live_fixture: null,
          player_status: {
            ...oldStatus,
            latest_match: appearance?.status ?? oldStatus.latest_match ?? null,
            live_match: null,
            refreshed_at: nowIso
          },
          updated_at: nowIso
        })
        .eq("id", 1);
      if (updateError) throw updateError;
      try {
        const facebookResult = await maybePublishTroyFacebookMatchResult(page?.last_fixture ?? null, finalFixture);
        if (!["published", "already_claimed", "not_new", "disabled"].includes(facebookResult.status)) {
          console.error("TROY_FACEBOOK_AUTO_POST_NOT_PUBLISHED", {
            fixture_id: eventId,
            status: facebookResult.status
          });
        }
      } catch (facebookError) {
        console.error("TROY_FACEBOOK_AUTO_POST_FAILED", facebookError);
      }
      return { ok: true, event_id: eventId, state: "finished", updated_at: nowIso };
    }

    if (cancelled) {
      const remainingFixtures = (Array.isArray(page?.next_fixtures) ? page.next_fixtures : [])
        .filter((fixture: any) => fixtureId(fixture) !== eventId);
      const { error: updateError } = await supabase
        .from("troy_player_page")
        .update({
          live_fixture: null,
          next_fixtures: remainingFixtures,
          player_status: { ...oldStatus, live_match: null, refreshed_at: nowIso },
          updated_at: nowIso
        })
        .eq("id", 1);
      if (updateError) throw updateError;
      return { ok: true, event_id: eventId, state: "cancelled", updated_at: nowIso };
    }

    const { error: updateError } = await supabase
      .from("troy_player_page")
      .update({
        live_fixture: updatedFixture,
        player_status: {
          ...oldStatus,
          live_match: updatedFixture.player_status,
          refreshed_at: nowIso
        },
        updated_at: nowIso
      })
      .eq("id", 1);
    if (updateError) throw updateError;

    return {
      ok: true,
      event_id: eventId,
      state: "live",
      current_status: appearance?.currentStatus ?? "unknown",
      updated_at: nowIso
    };
  });
}
