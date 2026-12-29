import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("Troy match-data proxy keeps bearer auth and exposes archive lookups", () => {
  const source = readFileSync(new URL("../app/api/troy-match-data/route.ts", import.meta.url), "utf8");
  assert.match(source, /TROY_DATA_PROXY_TOKEN/);
  assert.match(source, /header === `Bearer \$\{expected\}`/);
  assert.match(source, /include_lineups/);
  assert.match(source, /include_player_stats/);
  assert.match(source, /include_incidents/);
  assert.match(source, /include_player/);
  assert.match(source, /lookup_team/);
  assert.match(source, /finished/);
  assert.match(source, /season_start/);
  assert.match(source, /getFinishedTeamFixtures/);
  assert.match(source, /getFinishedTeamFixturesByName/);
});
