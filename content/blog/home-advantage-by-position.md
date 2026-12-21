---
title: Home advantage in FPL: who gains, and why
description: Everyone scores more at home, but not equally: defenders gain most relative to their usual score, premium mids most in raw points, keepers barely at all.
date: 2026-12-21
image: /blog/home-advantage-by-position/home-away-position.png
kicker: Deep dive
draft: true
---

It's obviously well-known that home fixtures are generally good, so confirming that by statistical analysis won't shock anyone, but the breakdown by position and price band turned out more interesting than expected, and the more I dug, the more it made sense.

**TL;DR:** Everyone scores more at home, about +0.4 points per 60-minute appearance overall. Defenders gain most relative to their usual score (+20%), at every price, because home teams keep about 7 percentage points more clean sheets whatever their quality. Premium mids (£8.1m+) gain the most in raw points (+0.91), because strong teams score a lot more at home and premium mids take a bigger share of those goals. Forwards gain about the same at every price (about +0.45), because a starting forward is his team's main goal threat whatever he costs. Keepers barely gain, because they make fewer saves at home. Nobody is a "home player": individual home/away splits are noise. And finishing doesn't improve at home either; home sides just get more chances.

![Home minus away FPL points per 60-minute appearance, by position](/blog/home-advantage-by-position/home-away-position.png)

Data: every FPL appearance of 60+ minutes from 2016-17 to now (about 82,300).

## Where the gain comes from

![The home gain split into goals, assists, clean sheets, bonus, saves and defensive contributions, by position](/blog/home-advantage-by-position/home-away-sources.png)

This chart splits the home gain into its sources. It uses today's scoring, so defensive contributions are included. They only exist since 2025-26, but FPL also published tackles, clearances and recoveries for 2016-19, so I applied the current threshold to those five seasons.

A couple things to note at this stage:

- **Keepers:** A significant boost in clean sheet potential, but they make fewer saves at home (2.7 a game v 3.2), and save points and bonus drop with them.
- **Defenders:** Similar to goalkeepers, we have a clean sheet boost which is countered by defensive contributions going the other way. Away defenders are busier, so they hit the threshold in about 30% of games v 23% at home.
- **Forwards and mids:** it's goals, then assists, then bonus. Forwards score 0.38 goals a game at home v 0.32 away. Mids score 0.16 v 0.13 and assist 0.16 v 0.14.

## By price

![Home minus away FPL points per appearance, by position and price band](/blog/home-advantage-by-position/home-away-price.png)

Pooled within each position group we have distinct types of FPL player which it would be useful to separate (attacking vs defensive mids, CB vs full backs etc). There are many different criteria we could use to further classify players, I thought the most simple yet effective one for this analysis would be price range since it naturally pools player types together within each band.

Let's go through the findings I found interesting:

**1. Defenders gain a lot at every price.** They get +0.62 at £4.5m or less, +0.54 at £4.6–5.5m and +0.54 at £5.6m+. The reason is that the clean-sheet boost is about the same size for every team. I split teams into thirds by how many goals they concede:

| Defence | Clean sheets away | Clean sheets at home |
|---|---|---|
| Best third | 33% | 40% |
| Middle third | 22% | 28% |
| Worst third | 14% | 21% |

That's about +7 percentage points everywhere.

**2. Premium mids jump at home, premium forwards don't.** An attacker's home gain is roughly *his team's extra goals at home × his share of those goals × points per goal*. Pricier players tend to be at better teams, and better teams gain more goals at home (about +0.25 a game for the cheap bands, +0.37 to +0.43 for the premium ones). The difference between mids and forwards is in the share:

| | Share of team goals | Team's extra goals at home | Predicted goals + assists gain | Actual |
|---|---|---|---|---|
| Mids £5.0m or less | 5% | +0.24 | +0.11 | +0.13 |
| Mids £5.1–6.5m | 10% | +0.26 | +0.21 | +0.18 |
| Mids £6.6–8.0m | 15% | +0.33 | +0.37 | +0.17 |
| Mids £8.1m+ | 19% | +0.43 | +0.61 | +0.65 |
| Forwards £6.0m or less | 23% | +0.25 | +0.30 | +0.30 |
| Forwards £6.1–8.0m | 25% | +0.26 | +0.35 | +0.33 |
| Forwards £8.1m+ | 29% | +0.37 | +0.55 | +0.45 |

For mids, both parts rise with price: a cheap mid takes 5% of his team's goals, a premium one 19%. The two multiply, so the gain stays small through the cheaper bands and then jumps. For forwards the share barely moves (23% to 29%), because a starting forward is his team's main goal threat whatever he costs. Only the team effect is left, so the gain rises gently at best.

The premium mids' lead is bigger than the table alone suggests. Their goals are worth 5 points v 4 for a forward, they also pick up the clean-sheet point, and their scoring rises more in relative terms at home: 0.32 to 0.42 goals a game (+33%), while premium forwards go from 0.50 to 0.58 (+16%). Bonus follows the goals too (+0.18 for premium mids v +0.03 for premium forwards).

Two bands don't fit neatly. £6.6–8.0m mids fall well short of their prediction, and premium forwards a bit short of theirs. Both have wide intervals (±0.23 and ±0.40), so I wouldn't read much into either.

## Is anyone a "home player"?

I also checked whether some players or teams have their own home/away pattern beyond the general effect. As far as I can tell, they don't:

- A player's home-minus-away points split in one half of the data doesn't predict it in the other half (correlation about 0.00). For comparison, overall points per game repeats strongly (0.75).
- A team's home/away split in one season doesn't predict the next (−0.10).
- Among current players with 30+ starts at each venue, the spread of home/away splits is about what luck alone would produce.

So if someone has done much better at home (Haaland +1.5, Semenyo +1.5, Palmer +1.3 points per game over their PL careers) or away (Gabriel and Kulusevski about −1), I'd treat that as noise. Give them the average home bump for their position and price, and nothing extra.

## Why I looked at this

I run a projections model ([quantfpl.com](https://quantfpl.com)), and it already builds home advantage into every fixture. This was mostly a sanity check on what that's worth in actual FPL points, and a chance to see where it comes from.

I hope you found this somewhat interesting, and please let me know if you have any questions :)
