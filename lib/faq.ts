export const FAQ_ITEMS = [
  {
    question: "Did Hamza Choudhury play today?",
    answer:
      "The homepage shows whether Hamza played in his latest completed match, including whether he started, came on as a substitute, or missed the game. After a match finishes, the same result is saved on a permanent match page."
  },
  {
    question: "Where can I find Hamza Choudhury's minutes and stats?",
    answer:
      "Each completed match page lists minutes played, whether he started, and goals, assists or cards when the match data includes them. The season stats page totals those appearances for club and Bangladesh."
  },
  {
    question: "Does Did Hamza Play cover Bangladesh matches as well as club games?",
    answer:
      "Yes. The tracker follows Hamza Choudhury for his club side and for Bangladesh. Match pages say whether the fixture was a club or national-team game."
  },
  {
    question: "How often is the site updated?",
    answer:
      "Live and post-match checks run around kick-off and full time. Completed matches are then kept as permanent pages so older results stay available after the homepage moves on to the next fixture."
  },
  {
    question: "Where does the match data come from?",
    answer:
      "Appearance and fixture information comes from the BSD football API and is cached for this site. If a provider has not published a complete team sheet or player statistics, the match page is omitted until that data is available."
  }
] as const;
