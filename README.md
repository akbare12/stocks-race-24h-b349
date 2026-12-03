# stocks-race-24h-b349

[![make.fun](https://make.fun/badge/stocks-race-24h-20261202-0400.svg)](https://make.fun/bounty/stocks-race-24h-20261202-0400)
[![rank](https://make.fun/badge/stocks-race-24h-20261202-0400/akbare12/stocks-race-24h-b349/rank.svg)](https://make.fun/bounty/stocks-race-24h-20261202-0400)
[![reward](https://make.fun/badge/stocks-race-24h-20261202-0400/akbare12/stocks-race-24h-b349/reward.svg)](https://make.fun/bounty/stocks-race-24h-20261202-0400)

Always-long sleeve bot for the 24h tokenized-stocks race. It deploys
78.3% of equity across NVDAX/QQQX/SPYX/TSLAX at weights 35/26/22/17 on
the opening bar, rebalances toward those weights every 355 bars when
drift exceeds a small band, repairs any leg left under half its target
by a rejected fill, and runs small alternating SPYX pacer flips every
6 bars until 26 fills are banked. Long only, each position capped by
the 50% weight room, cash never spent below a 4.2% reserve.
