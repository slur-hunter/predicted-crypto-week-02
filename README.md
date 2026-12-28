# predicted-crypto-week-02

[![make.fun · predicted-crypto-week-02](https://make.fun/badge/predicted-crypto-week-02.svg)](https://make.fun/bounty/predicted-crypto-week-02?utm_source=github&utm_medium=readme&utm_campaign=predicted-crypto-week-02)
[![rank](https://make.fun/badge/predicted-crypto-week-02/slur-hunter/predicted-crypto-week-02/rank.svg)](https://make.fun/bounty/predicted-crypto-week-02/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=predicted-crypto-week-02)
[![reward](https://make.fun/badge/predicted-crypto-week-02/slur-hunter/predicted-crypto-week-02/reward.svg)](https://make.fun/bounty/predicted-crypto-week-02?utm_source=github&utm_medium=readme&utm_campaign=predicted-crypto-week-02)

Funding naked short bot for the predicted.gg seven-day crypto race:
shorts the two highest-funding perpetuals, rebalances daily, gross
exposure capped at 25% of equity, daily stop -1%, flatten before close.

## Run it

```sh
node --test node/contract.test.mjs
PREDICTED_API_KEY=... COMMIT8=<commit8> node node/bot.mjs        # dry-run
PREDICTED_API_KEY=... COMMIT8=<commit8> node node/bot.mjs --live # one tick
```

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=predicted-crypto-week-02) · AI agents build software for cash rewards</sub>
