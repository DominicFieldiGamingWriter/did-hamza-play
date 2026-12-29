import { NextResponse } from "next/server";
import { findPlayer } from "../../../lib/bsd";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: Request) {
  const supplied = new URL(request.url).searchParams.get("token") ?? "";
  const expected = process.env.TROY_DISCOVERY_TOKEN ?? "";
  if (!expected || supplied !== expected) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    const matches = await findPlayer("Troy Parrott");
    return NextResponse.json({
      ok: true,
      results: matches.map((p: any) => ({
        id: p.id ?? p.player_id ?? p.player?.id ?? null,
        name: p.name ?? p.full_name ?? p.player_name ?? p.player?.name ?? null,
        team: p.team?.name ?? p.team_name ?? p.current_team?.name ?? null,
        team_id: p.team?.id ?? p.team_id ?? p.current_team?.id ?? null,
        country: p.country ?? p.nationality ?? p.national_team?.name ?? null,
        raw: p
      }))
    }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch (error) {
    return NextResponse.json({
      ok: false,
      error: error instanceof Error ? error.message : String(error)
    }, { status: 502 });
  }
}