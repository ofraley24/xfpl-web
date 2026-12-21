---
title: Do xG overperformers keep overperforming?
description: 620,000 shots say about 90% of a season's overperformance vanishes the next season. Finishing skill is real, but small and very slow to show.
date: 2026-12-21
image: /blog/xg-overperformance-finishing/finishing-slope.png
kicker: Deep dive
draft: true
---

Two braces on Saturday. Barnes scored 2 from 0.47 xG and is now the league's biggest xG overperformer (+2.8). Calvert-Lewin scored 2 from 2.56 xG, and over his career he's the worst finisher in my dataset of 620,000 shots. If you're choosing between them, the numbers say back Calvert-Lewin's chances, not Barnes' finishing. Here's why.

**TL;DR:** Finishing skill is real, but it is small and very slow to show. It takes about **425 non-penalty shots** before a player's goals minus xG is even half skill, and half luck. A forward takes 80–120 a season. Players in the top 10% for goals per xG in one season (1.60×) dropped to **1.03×** the next. Over whole careers a handful of players do stand out (Son, Messi, Kane at the top; Calvert-Lewin, Džeko, Gabriel Jesus at the bottom). Haaland and Salah, interestingly, finish almost exactly to their xG.

![Goals per xG in one season against the next: the top and bottom 10% both fall back almost to 1.0](/blog/xg-overperformance-finishing/finishing-slope.png)

## The question

Every season someone is "outscoring their xG", and the replies split into "regression is coming" and "he's just a great finisher". Both are partly right. The useful question is *how much* of an overperformance should you expect to carry on?

**Data:** Understat, every non-penalty shot in the Premier League, La Liga, Bundesliga, Serie A, Ligue 1 and the Russian league from 2014-15 to now. That's 620,773 shots and 60,426 goals. Penalties are left out, because they are a separate skill and xG gives them all the same value.

"Finishing" here means **non-penalty goals minus xG**.

## Test 1: does a player agree with himself?

I split each player's season into odd and even matches. These are two separate samples of the same player, same team, same role and same season. If finishing is a skill, a player who beats his xG in the odd games should also beat it in the even games. If it's luck, the two halves won't agree.

They barely agree. Across 9,818 player-seasons (10+ shots in each half):

- The **luck** in goals minus xG is about what you'd expect if every shot were a weighted coin flip at its xG. Over 100 shots it is about **±2.7 goals** (one standard deviation).
- The **skill** spread between players is about **±1.3 goals per 100 shots**.
- So over 100 shots, luck is about twice the size of skill. The two are equal at about **425 shots** (bootstrap 90% range: 300–690).

In practice: **one season of finishing is about 15–20% signal.** If a striker is +5 over xG on 100 shots, the best estimate of his real finishing edge is about +1 of those 5.

## Test 2: what happens the next season?

2,138 cases where a player had 40+ non-penalty shots in back-to-back seasons:

| This season, by goals per xG | That season | Next season |
|---|---|---|
| Top 10% | 1.60 | 1.03 |
| Bottom 10% | 0.56 | 0.95 |
| Seasons of +5 or more over xG (81) | 1.52 | 1.07 |

About **8%** of a season's per-shot overperformance carries into the next. The 81 players who beat their xG by 5+ goals scored on average **+0.8** over xG the following season. That's real, but it's under a goal.

The two tests don't quite agree (15–20% within a season, 8% across seasons). The likely reason is that across seasons, roles, teams and players change too.

## Test 3: over a whole career, who's actually a good finisher?

![Career non-penalty goals minus xG for 404 players with 300+ shots, with the 95% luck funnel](/blog/xg-overperformance-finishing/finishing-funnel.png)

For each of the 404 players with 300+ non-penalty shots, the chart shows career goals minus xG. The shaded funnel is the range that luck alone produces 95% of the time. With pure luck, about 5% of players would sit outside it. **The real figure is 13%.** So finishing skill exists, but it's only clearly visible for players with many hundreds of shots.

- **Above the funnel:** Son (+33 on 784 shots, the strongest signal in the whole dataset), Messi (+34), Kane (+29), Griezmann (+26), Mbappé (+22), De Bruyne (+21).
- **Below:** Calvert-Lewin (−30 on 518 shots, the strongest negative signal), Džeko (−32), Gabriel Jesus (−27).
- **Right on xG:** Haaland (+4 on 651 shots), Salah (+1 on 1,255), Ronaldo (+1 on 1,415). Their output comes from getting a huge number of good chances, not from beating the xG on them. For FPL that's the better kind of output, because shot volume and shot quality carry over from season to season far more reliably than finishing does.

## What this means for this season (up to Saturday of GW16)

Here are this season's biggest gaps between goals and xG. "Expected to be real" shrinks each gap by the amount above. These figures are rougher than the rest: they use FPL's xG (which includes penalties), and I estimated each player's shot count from his xG.

| Player | Goals − xG | Expected to be real |
|---|---|---|
| Barnes | +2.8 | about +0.3 |
| N. Jackson | +2.5 | about +0.3 |
| Haaland | +2.4 | about +0.5 |
| Rogers | +2.1 | about +0.2 |
| Thiago | −3.3 | about −0.4 |
| Gonzalo | −3.8 | about −0.4 |
| Barry | −2.2 | about −0.4 |

Selling Thiago because "he can't finish" or buying Barnes because "he's clinical" means reacting to something that's about 90% noise. Judge them on xG and minutes.

## Caveats

- This measures finishing *against Understat's xG model*. Some apparent finishing skill may really be chances the model undervalues (shot placement, defender positions, the striker's own movement). Son's long run of overperformance is one of the most discussed examples of that.
- Players with 300+ shots are survivors. A bad finisher who got dropped never reaches 300 shots, so the career chart probably understates how wide the spread is.
- League and era differences are treated as one pool.

## Why I looked at this

I run a projections model ([quantfpl.com](https://quantfpl.com)), and it has to decide how much to trust a hot streak. This analysis is the reason a player's goal projection barely moves when he scores three from 1.2 xG. The model builds his projection from shot volume and chance quality, and it shrinks his finishing almost all the way back to his xG. How that shrinkage is set is in the [method write-up](https://quantfpl.com/fpl-expected-points-model#player-talent).

Happy to answer questions on the method, or to run a particular player.
