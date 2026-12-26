export type AlexFacebookMatch = {
  canonical_key?: string | null;
  category?: string | null;
  state?: string | null;
  tournament_name?: string | null;
  round_name?: string | null;
  played_at?: string | null;
  scheduled_at?: string | null;
  opponent_name?: string | null;
  eala_won?: boolean | null;
  score?: string | null;
  reason_code?: string | null;
  reason?: string | null;
  raw_status?: string | null;
  raw_result?: string | null;
};

export type AlexFacebookPostKind =
  | "win_straight_sets"
  | "win_three_sets"
  | "loss_straight_sets"
  | "loss_three_sets"
  | "opponent_retired"
  | "alex_retired"
  | "win_walkover"
  | "loss_walkover"
  | "tournament_champion"
  | "win_default"
  | "loss_default";

export type AlexFacebookPost = {
  kind: AlexFacebookPostKind;
  message: string;
  imageUrl: string;
};

const WEBSITE_URL = "https://didalexwin.com";
const HAPPY_IMAGE_URL = `${WEBSITE_URL}/happy-alex.png`;
const SAD_IMAGE_URL = `${WEBSITE_URL}/sad-alex.png`;

function clean(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function allResultText(match: AlexFacebookMatch): string {
  return [
    match.reason_code,
    match.reason,
    match.raw_status,
    match.raw_result,
    match.score
  ].map(clean).filter(Boolean).join(" ").toLowerCase();
}

function isRetirement(match: AlexFacebookMatch): boolean {
  return clean(match.reason_code).toUpperCase() === "R" || /retir(?:e|ed|ement)/i.test(allResultText(match));
}

function isWalkover(match: AlexFacebookMatch): boolean {
  return /walk[\s-]?over|\bw\s*\/?\s*o\b/i.test(allResultText(match));
}

function isDefaultOrDisqualification(match: AlexFacebookMatch): boolean {
  return /default(?:ed)?|disqualif(?:ied|ication)/i.test(allResultText(match)) ||
    (clean(match.reason_code).toUpperCase() === "D" && match.state === "completed");
}

function orientedScore(value: string | null | undefined, ealaWon: boolean): string {
  const raw = clean(value);
  if (!raw) return "";

  const sets = raw.split(/\s+/).map((set) => {
    const [first = "", secondRaw = ""] = set.split("-");
    const second = secondRaw.replace(/\(.*/, "");
    return { first, second, a: Number(first), b: Number(second) };
  });
  const aWins = sets.filter((set) => Number.isFinite(set.a) && Number.isFinite(set.b) && set.a > set.b).length;
  const bWins = sets.filter((set) => Number.isFinite(set.a) && Number.isFinite(set.b) && set.b > set.a).length;
  const ealaIsFirst = ealaWon ? aWins >= bWins : aWins < bWins;
  return sets.map((set) => ealaIsFirst ? `${set.first}-${set.second}` : `${set.second}-${set.first}`).join(" ");
}

function parseSetScores(value: string): Array<[number, number]> {
  return value.split(/\s+/).map((set) => {
    const match = set.match(/^(\d+)-(\d+)(?:\(\d+\))?$/);
    return match ? [Number(match[1]), Number(match[2])] as [number, number] : null;
  }).filter((set): set is [number, number] => set !== null);
}

function roundLabel(value: string): string {
  const round = value.trim().toUpperCase();
  const labels: Record<string, string> = {
    F: "final",
    S: "semifinal",
    SF: "semifinal",
    Q: "quarter-final",
    QF: "quarter-final",
    R16: "round of 16",
    R32: "round of 32",
    R64: "round of 64",
    R128: "round of 128",
    RR: "round-robin match"
  };
  if (labels[round]) return labels[round];
  if (/round|final|qualifying/i.test(value)) return value.trim().toLowerCase();
  return value.trim() || "match";
}

function finalScore(match: AlexFacebookMatch): string {
  return orientedScore(match.score, match.eala_won === true);
}

function createPost(kind: AlexFacebookPostKind, message: string, won: boolean): AlexFacebookPost {
  return {
    kind,
    message: `${message}\n\n${WEBSITE_URL}`,
    imageUrl: won ? HAPPY_IMAGE_URL : SAD_IMAGE_URL
  };
}

export function buildAlexFacebookPost(match: AlexFacebookMatch): AlexFacebookPost | null {
  if (
    match.category !== "singles" ||
    match.state !== "completed" ||
    typeof match.eala_won !== "boolean"
  ) return null;

  const opponent = clean(match.opponent_name);
  const tournament = clean(match.tournament_name);
  if (!opponent || !tournament) return null;

  const round = roundLabel(clean(match.round_name));
  const location = `in the ${round} at ${tournament}`;
  const score = finalScore(match);
  const scoreLine = score ? `\n\nFinal score: ${score}` : "";
  const won = match.eala_won;

  if (isRetirement(match)) {
    if (!score) return null;
    const message = won
      ? `Alex Eala advances at ${tournament}!\n\nAlex has been awarded the win after ${opponent} retired during their match ${location}.\n\nScore at retirement: ${score}`
      : `Alex Eala retires from her match at ${tournament}.\n\nAlex's match against ${opponent} ended in retirement, with ${opponent} awarded the win.\n\nScore at retirement: ${score}`;
    return createPost(won ? "opponent_retired" : "alex_retired", message, won);
  }

  if (isWalkover(match)) {
    const message = won
      ? `Alex Eala advances by walkover!\n\nAlex has advanced to the ${round} at ${tournament} after ${opponent} did not play their scheduled match.`
      : `Alex Eala's match at ${tournament} will not take place.\n\n${opponent} has been awarded a walkover and advances to the ${round}.`;
    return createPost(won ? "win_walkover" : "loss_walkover", message, won);
  }

  if (isDefaultOrDisqualification(match)) {
    const resultLabel = /disqualif/i.test(allResultText(match)) ? "disqualified" : "defaulted";
    const officialResult = score || resultLabel[0].toUpperCase() + resultLabel.slice(1);
    const message = won
      ? `Alex Eala awarded the win at ${tournament}!\n\nAlex has been awarded the victory after ${opponent} was ${resultLabel} in their match ${location}.\n\nOfficial result: ${officialResult}`
      : `Alex Eala defaulted at ${tournament}.\n\nAlex's match against ${opponent} ended in a default, with ${opponent} awarded the victory.\n\nOfficial result: ${officialResult}`;
    return createPost(won ? "win_default" : "loss_default", message, won);
  }

  if (!score) return null;
  const sets = parseSetScores(score);
  if (sets.length < 2) return null;

  const alexSets = sets.filter(([alex, rival]) => alex > rival).length;
  const opponentSets = sets.filter(([alex, rival]) => rival > alex).length;
  const matchScore = `${alexSets}-${opponentSets}`;

  if (round === "final" && won) {
    const message = `ALEX EALA IS CHAMPION!\n\nAlex has won ${tournament}, defeating ${opponent} ${matchScore} in the final.${scoreLine}`;
    return createPost("tournament_champion", message, true);
  }

  const straightSets = sets.length === 2;
  let kind: AlexFacebookPostKind;
  let headline: string;
  let sentence: string;

  if (won && straightSets) {
    kind = "win_straight_sets";
    headline = "Alex Eala gets the win!";
    sentence = `Alex has defeated ${opponent} ${matchScore} ${location}.`;
  } else if (won) {
    kind = "win_three_sets";
    headline = "Alex Eala wins a three-set battle!";
    sentence = `Alex has defeated ${opponent} ${matchScore} ${location}.`;
  } else if (straightSets) {
    kind = "loss_straight_sets";
    headline = `Alex Eala defeated at ${tournament}.`;
    sentence = `Alex has lost to ${opponent} ${matchScore} ${location}.`;
  } else {
    kind = "loss_three_sets";
    headline = "Alex Eala falls in a three-set match.";
    sentence = `Alex has lost to ${opponent} ${matchScore} ${location}.`;
  }

  return createPost(kind, `${headline}\n\n${sentence}${scoreLine}`, won);
}

export function isWalkoverResult(match: AlexFacebookMatch): boolean {
  return isWalkover(match);
}
