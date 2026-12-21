---
title: Does form actually matter in FPL?
description: Players who scored last week score again more often, but mostly because they are better players. Against their own usual level, form adds about 4%.
date: 2026-12-21
image: /blog/does-form-matter/form-effect.png
kicker: Deep dive
draft: true
---

After the [finishing post](/blog/xg-overperformance-finishing) a few people asked about form, so I had a go at that too, for players and then for teams. Fair warning, the answer isn't very exciting, but I found it interesting to dig into. I've left penalties out of everything, since a pen is more about who's on them than about form.

The question was simple: if a player scored last week, or got a lot of xG, is he more likely to score (a non-penalty goal) this week than you'd expect anyway?

At first glance, yes, quite a lot. Midfielders and forwards who scored in their last match scored again 22% of the time. The ones who didn't score last time only scored 14% of the time.

But that comparison is a bit unfair, because the players who scored last week are mostly just better attackers. Haaland scores so often that he'll be in the "scored last week" group a lot whatever his form is. So I compared each player against his own usual level instead (his xG per 90 over the previous year or so, not counting last week's match).

![Actual against expected scoring rate next match, by goals and xG in the last match](/blog/does-form-matter/form-effect.png)

Once you do that, most of the gap disappears:

- Scored last week: 22% actually scored, 21% expected from their usual xG
- Didn't score: 14% actually scored, 14% expected
- Scored in each of the last 3 matches: 33% actually scored, 30% expected (only 291 cases, so a lot of noise)

Same story with last week's xG. Players with 1+ xG last time scored 30% of the time, and their usual level said 29%.

There is a small leftover effect, about 4% on top of what you'd expect, and it's only just clear of noise. The odd thing is that last week's xG seems to carry that bit of information better than the goal itself: once I know how many chances a player got last week, whether he actually scored one adds nothing. So if there's any real form in there, it's in getting chances, not in finishing them, and it's small.

The one result I'd flag is the 0 xG group. Players who had no shots worth anything last time scored a bit less than expected (10% v 11%). I'd guess that's less about "cold form" and more about something having changed, like playing out wide or in a different system, but I haven't checked.

**What about team form?**

I then wondered whether the player effect was really just the team being on a good run, so I did the same thing for teams. For each team I worked out its usual level from its xG for and against over the previous year or so (leaving out the last five matches), then compared that with what actually happened next.

![Team goals for and against next match, actual against expected, by points from the last five](/blog/does-form-matter/form-team.png)

Teams do show a bit more of a form effect than players. Sides with 11+ points from their last five scored 1.61 non-penalty goals a game against 1.52 expected, and conceded 1.00 against 1.11. Sides with 4 or fewer points scored a bit less and conceded a bit more than their xG said they should.

But a lot of that turned out to be something else. Some teams beat their xG pretty much every season, usually because they have very good finishers. Once I allowed for each team's long-run goals minus xG, the form effect roughly halved. What's left is something like 13 points from the last five v 3 points being worth about 9% more goals. That's not nothing, but it's a lot less than "they're flying, so bump them up a fixture difficulty".

And it doesn't explain the player effect. When I put team form into the player model alongside "scored last week", the player bit didn't shrink (if anything it got a touch bigger). Among players whose team scored last week, the one who got the goal scored a bit more than expected the next week, and his team-mates who didn't score came in a bit under. So whatever is going on, it seems to be about the player (role, being first choice, getting chances), not the team.

**How I did it, for anyone interested:** Premier League 2016-17 up to this week, Understat xG (FPL-Core-Insights for the last few weeks, since Understat has been down), with penalties left out of both goals and xG. Own goals are left out of the team numbers too. I only used midfielders and forwards who played 60+ minutes in both matches, with no more than 3 weeks between them. That's 32,397 appearances by 877 players. The "expected" numbers come from a simple logistic model using the player's usual non-penalty xG per 90 (pulled towards the positional average when he hasn't played much), home/away and team strength. The team side uses 7,427 Premier League team-matches from 2015-16 on, with expected goals from a simple Poisson model of each team's usual attack against the opponent's usual defence, plus home advantage.

**Things it doesn't cover:**
- Minutes. Form might well matter for whether a player gets picked, and I only looked at players who played.
- How the player looked beyond xG. Getting in good positions and missing is already in xG; anything else isn't.

So for transfers: I'd treat a goal last week as a small extra bit of information about the player, not as a reason on its own to buy. If his underlying numbers were already good, he was probably a decent pick before the goal anyway. Same with teams: a good run is worth a few percent, but whether they usually beat their xG matters more.

This was a side thing that came out of a model I run ([quantfpl.com](https://quantfpl.com)). Happy to answer questions or try a different cut of the data if anyone has ideas.
