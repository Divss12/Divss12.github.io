# We built a poker bot in 48 hours. The hard part was knowing if it was any good.

On the second day of the MAC poker hackathon, our bot was up 616 chips over its first five practice games against other teams. That looked fine until I split the games by who was sitting at the table.

Three of them included a bot that made a huge raise on nearly every hand, whatever its cards. Once I adjusted for lucky cards, our winnings against that one opponent accounted for all of our profit. In the two games without it, we had finished fifth out of six. Both times.

## The setup

Four of us had a weekend to write a Python bot for no-limit Texas hold'em. Games were 100 hands long, and the bot had 30 seconds of thinking time per game plus a tenth of a second per hand. It couldn't use the network or call an AI model while playing. Opponents were anonymous, and the bot forgot everything between games, so it had 100 hands to work out who it was up against.

Scoring went by finishing position in each game. Winning by one chip was worth the same as winning by five hundred.

We used Claude Code to help write the code, which meant we could build ideas quickly. We ended up with more of them than we knew how to judge.

## Four bots, one seat

My teammates and I each went a different way. My branch was rule-based: estimate the chance of winning, compare it with the price of calling, and adjust to each opponent's habits. One teammate trained a small neural network by replaying the same hand once for every possible action. Another built a Q-table, then an engine that picks the action with the highest expected value. The fourth built replicas of the bots on the leaderboard so we had something realistic to practise against.

The network looked like the winner. Playing the same cards against opponents it had never seen, it outscored our early rule-based bot in 32 of 36 rounds. It also wanted to play almost half its starting hands, a habit that a good opponent would punish, so it needed a guard to rein it in.

Then I tested the guarded version against my newer rules, using opponents neither had been tuned on. The rules finished 82% of the way from last to first on average, and the network 77%. Adding the network on top of my rules didn't help, and retraining it made things worse.

It did teach me something, though. It had been beating my bot by bluffing small and betting big only with strong hands, while I folded to the small bets and paid off the big ones. I fixed that in the rules.

## Looking at real games

Next I went through the replays of our practice games. What stood out was how much other bots cared about price:

| Bet size | How often they folded |
|---|---|
| Under a third of the pot | 27% |
| A third to three quarters | 48% |
| Three quarters to 1.5x | 70% |
| Over 1.5x | 75% |

My bot had assumed a much flatter curve. In practice it was bluffing too small and betting its good hands too big, which is backwards. The fix was a handful of constants.

In the first test, the new numbers gained 0.31 points per game, give or take 0.29. On fresh cards the gain was 0.18, give or take 0.27. It was probably an improvement, but I couldn't call it proven. Most of our changes ended up somewhere like that.

## What we entered

The final bot was a mix. The rules decided which hands to play, the network could adjust how to play them, and a teammate's expected-value engine took over once the first shared cards were dealt. For the last 30 hands of a game the rules and network played the whole hand, because my rules tracked the standings, and by then protecting a position can matter more than winning chips.

We also wrote a solver for the last betting round, based on published poker research. It made no measurable difference, so the final bot never uses it.

We finished 7th. We took an early lead and won our first few tables, but once we met the best bots we started losing.

## What I'd do differently

I'd build the testing setup first. Poker is noisy enough that a worse bot can win for hours, and we wrote a lot of clever code before we could tell whether it helped. The most useful thing I did all weekend was split five games into two piles and look at the smaller one.
