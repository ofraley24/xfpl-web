// What each FPL chip does and when it tends to pay, for the chip page. Shared by the page (views/ChipGuide.tsx) and its
// static summary (vite.config.ts), so search engines read the same words as visitors. Rules as of 2026-27: check each season.
export const CHIP_RULES = "You get two of each chip in 2026-27: one set to use by the gameweek 19 deadline and one for the rest of the season. Unused chips from the first set do not carry over, and only one chip can be played in a gameweek.";

export const CHIP_GUIDE: { name: string; text: string }[] = [
  { name: "Triple Captain", text: "Your captain scores three times instead of twice, so it adds his expected points once more. Play it when your best captain has his best fixture, or two fixtures." },
  { name: "Bench Boost", text: "Your four bench players score too. It adds the most when all 15 of your players are likely to start, often just after a Wildcard." },
  { name: "Free Hit", text: "An unlimited rebuild for one gameweek, after which your old squad returns. It helps most when many of your players have hard fixtures or no match." },
  { name: "Wildcard", text: "Unlimited free transfers that you keep. It helps most when several players need replacing and there is a good run of fixtures to plan for." },
];
