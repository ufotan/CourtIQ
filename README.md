# <img src="dist/assets/ball.svg" width="42" alt=""> CourtIQ

**[Live Demo](https://ufotan.github.io/CourtIQ/)** · [League map](https://ufotan.github.io/CourtIQ/#league) · [Last-game shot replay](https://ufotan.github.io/CourtIQ/#replay/last) · [Forecast results](https://ufotan.github.io/CourtIQ/#backtest)

An interactive NBA dashboard for comparing players, scouting matchups and exploring shot locations. Pick a season, place two players on a league-wide scatterplot and drill into the games behind their numbers. The browser runs the charts, 3D replay and pregame predictions locally.

**Five regular seasons** · **946 players** · **30 teams** · **1,720 out-of-sample forecasts**

- Explore 28 stats in per-game, total and per-36 views. Compare both players with qualified league averages and inspect their teams below.
- Filter the league map and zoom into a cluster to identify comparable players. Change ranking weights and export a matchup as CSV or PNG.
- Rotate the court, filter shot zones and replay recorded makes from a season, recent games or a head-to-head.
- Inspect pregame model probabilities alongside projected lineups and availability. See how the models performed when tested on future seasons.

The interface uses JavaScript, SVG and Canvas. Node.js handles historical replays and tests. Python, scikit-learn and XGBoost train the optional models offline.

## Run locally

Clone the repository and open **dist/index.html** in a modern browser. Code, fonts and data are included. Player headshots and team logos load from the NBA CDN. Stats and charts work offline. The app needs no package installation, account, backend, or API key.

For automatic schedule, roster and injury checks and consistent storage across sessions, serve the directory on a local port. From the project root, run the command below with Python 3 and open [the local app](http://127.0.0.1:8000).

```sh
python3 -m http.server 8000 --bind 127.0.0.1 --directory dist
```

On Windows, use `py -m http.server 8000 --bind 127.0.0.1 --directory dist` if Python is installed through the Windows launcher. Press Ctrl+C to stop the server. Saved matchups, the last comparison, and the theme remain in your browser. File URLs and different ports can use separate storage.

## Explore upcoming games

1. **Matches** opens to the upcoming schedule in Eastern Time. Select a date, use the calendar, or filter by team to find its next game. The bundled board runs from December 30, 2026 through April 11, 2027. The snapshot includes 740 games still to play and 490 completed games for team ratings.
2. Open a game to compare records, the last five results (newest at right), average scoring margins and back-to-back schedules. **Win probability** explains the model. A completed game shows the final score on the board and the pregame estimate in the preview.
3. **Injury report** groups availability by team for that game. Select a featured player on the home page to open their comparison when stats are available. A pending report is different from a player being absent from a submitted report. Neither guarantees that someone will play. Report times are Eastern.
4. Each match preview starts with a leading scorer on each team, giving priority to players without an Out, Doubtful or Questionable designation. **Change player** offers players on that side’s roster with recorded 2026–27 appearances. Injured players remain selectable. The comparison uses full-season stats through December 29, including any earlier teams. Selections for a game remain separate from the **Players** tab.

When served over HTTP or HTTPS, the app requests the schedule, team rosters and injury reports from [hoopR NBA Stats](https://github.com/sportsdataverse/hoopR-nba-stats-data) on the first visit to Matches. Use the refresh button for later updates. These public feeds can lag. The app checks for incomplete feeds and older scores, merges reports by game, team and publication time, and falls back to the most recent usable data in this session. Running from disk starts with the bundled data. The bundled December 30 injury designations were checked against the [11:15 AM ET NBA report](https://ak-static.cms.nba.com/referee/injury/Injury-Report_2026-12-30_11_15AM.pdf). Check the [NBA injury page](https://www.nba.com/players/injury-report) for late changes. The refresh button does not update the player box scores, game logs or shots.

## Pregame win model

The **Include injury reports** switch shows how the pregame estimate changes when both teams have submitted reports and the model has the required game logs. The model uses the latest available pregame reports. If the input is incomplete, the estimate uses team form alone. The schedule shows the adjusted estimate when possible. The switch affects the open preview only. Availability can change close to tip-off.

CourtIQ fits an L2-regularized logistic regression. Its six features are home court (zero at neutral venues), Elo difference divided by 100, season margin difference after adding ten zero-margin games per team divided by ten, back-to-back status difference (away minus home), opponent-adjusted strength difference divided by ten, and estimated lost production (away minus home) divided by 20. The home probability is the logistic function of the weighted sum. The displayed away probability is 100 minus the rounded home percentage.

Each team starts at 1500 Elo with zero opponent-adjusted strength in 2022–23. The postgame Elo update uses K = 20 and a 52-point home offset except at neutral venues. The strength rating predicts scoring margin using the difference between the two ratings and a 2.3-point non-neutral home advantage. Update both ratings in opposite directions by 5% of the margin residual clipped to ±26 points. Carry 60% of each rating’s difference from its starting value across seasons. Only previously completed games can change these ratings. Unplayed games inform scheduled rest.

Player production is a project-specific estimate per team game. It uses the positive part of PTS + 0.4 FGM − 0.7 FGA − 0.4 (FTA − FTM) + 0.45 REB + STL + 0.7 AST + 0.7 BLK − TOV − 0.22 MIN. The window is the team’s most recent 40 games this season, with a minimum denominator of six and zero for a missed game. Status weights are Out 1, Doubtful 0.8, Questionable 0.45, Probable 0.1 and Available 0. These are assumptions about lost production. Individual player minutes and replacements remain uncertain. A new signing with no appearances on that team has zero modeled impact. The model ignores the user’s player ranking weights.

If the live schedule advances beyond the bundled box scores, CourtIQ also checks the [player game log feed](https://raw.githubusercontent.com/sportsdataverse/hoopR-nba-stats-data/main/nba_stats/player_game_logs/parquet/player_game_logs_2027.parquet). New contributions are used only when the points reconcile with the final scores. This does not update the player comparison snapshot.

### Historical evaluation

We compared feature choices using earlier seasons, then fit on 2022–23 through 2024–25 and evaluated 2025–26 chronologically with frozen coefficients. Each prediction used prior box scores and the most recent report for each team published 1 to 48 hours before tip-off. The script excludes later updates and actual game participation from that prediction. Missing inputs use the team-only estimate. The new model replaces the old last-ten margin feature with opponent-adjusted strength and expected missing production.

| Held-out 2025–26 regular season | Original | Updated |
| --- | ---: | ---: |
| Correct picks out of 1,230 | 840 | 850 |
| Winner accuracy | 68.3% | 69.1% |
| Brier score | 0.20450 | 0.19969 |
| Log loss | 0.59564 | 0.58366 |

Lower Brier scores and log loss indicate better probability estimates. The Brier calculation uses unrounded home probabilities and binary home results. A favorite with a modeled probability between 70% and 80% won 231 of 303 such games. This retrospective comparison covers one test season. The model used in the app was then refit on all four completed seasons. Future performance and earlier forecasts may differ.

### How much history helps?

Open **Matches → Model details → Compare models & training histories**, or use the `#backtest` link. Select a test period to check whether the choice of training history transfers to a more recent season. The live forecasts still use the existing coefficients and starting team ratings.

All five runs use the same six inputs, optimizer, regularization and update rules. For each start date, initialize equal team ratings, replay completed seasons, fit through 2024–25 and score the next 1,230 games. Then include 2025–26 in training and score the first 490 games of 2026–27 through December 29. The model coefficients stay fixed during each test period. Only earlier results update ratings and box-score history. For both periods we take reports available one hour before tip-off, with a 48-hour lookback. In the absence of matched reports or complete recent box scores we use team form. Before 2018–19, only team data are available in this archive.

| Training starts | Training games before 2026–27 | 2025–26 correct | 2026–27 correct | Pooled accuracy | Brier | Log loss |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 2022–23 (current) | 4,920 | 850 | 321 | 68.08% | 0.20550 | 0.59724 |
| 2018–19 | 9,519 | 840 | 322 | 67.56% | 0.20541 | 0.59693 |
| 2014–15 | 14,439 | 844 | 323 | 67.85% | 0.20564 | 0.59739 |
| 2006–07 | 24,038 | 844 | 323 | 67.85% | 0.20633 | 0.59906 |
| 1996–97 | 35,546 | 847 | 325 | 68.14% | 0.20668 | 0.60015 |

Each game contributes once to the pooled metrics. The team with the higher unrounded probability is the pick, with ties assigned to the designated home side. Lower Brier scores and log loss indicate more accurate probabilities. The 2025–26 results were already known for the deployed model. The partial 2026–27 season provides the newer check. These are retrospective reconstructions using the archived pregame reports, so a live forecast posted earlier in the day can differ.

The longest history gained one pick across 1,720 games. It fixed 29 errors and introduced 28. Its accuracy advantage was 0.058 percentage points, with an approximate 95% interval of −0.70 to +0.84 points. To quantify sampling noise, we resampled the 36 calendar weeks with games 10,000 times, drawing the same weeks for both models. This interval is descriptive and does not account for trying several start dates. The 2018–19 start had the lowest combined Brier score but picked nine fewer winners. Its Brier score on the newer games rose from 0.22007 to 0.22040. No extension reliably improved the current forecast.

## Extended prediction models

Select a game, then use **Preview model** to compare four estimates on the same matchup. Choose **Projected lineups & model comparison** for the projected five, days off, game density and approximate travel distance for each side. The selector applies to previews in this session. The schedule uses Standard. If either team lacks recent logs the preview falls back to Standard.

| Model | 2025–26 hits / 1,230 | 2026–27 hits / 490 | Combined accuracy | Brier | Log loss |
| --- | ---: | ---: | ---: | ---: | ---: |
| Standard | 850 | 321 | 68.08% | 0.20550 | 0.59724 |
| Full context | 844 | 330 | 68.26% | 0.20442 | 0.59499 |
| XGBoost | 836 | 323 | 67.38% | 0.20549 | 0.59765 |
| Ensemble | 834 | 329 | 67.62% | 0.20445 | 0.59498 |

The expanded logistic regression improved the pooled count by three picks and reduced probability error in both periods. It corrected 52 errors and introduced 49. A paired bootstrap over 36 calendar weeks gives a 95% interval of −1.18 to +1.53 percentage points for the change in accuracy and −0.00240 to +0.00034 for the change in Brier score. Both intervals include zero. These results are retrospective, with the standard model’s results already known. The next unseen games are the best test of whether the gains persist.

Full context and XGBoost use 8,289 games from 2018–19 through 2024–25 for the first test, then 9,519 through 2025–26 for the second. A season’s coefficients, scales and trees stay fixed during its test. Features are constructed before adding that game’s result, player production, starters or minutes. Missing reports turn off injury adjustments for both sides. A current roster can exclude players who have switched teams in previews. Historical projections infer eligibility from prior team appearances.

- **Rotation** uses the last 24 team games. Prior starts and minutes receive an exponential weight of 0.84 per game. The top five by availability-adjusted recent role are the projected starters. The next five approximate the bench. Impact multiplies recent minutes by production per minute, shrunk toward 0.18 with 120 prior minutes. The feature set includes both total and largest individual production at risk. Projections do not enforce positions or guarantee that a player will start.
- **Fatigue** uses rest capped at three days, games in four and six days, and straight-line kilometers between the previous and current host cities divided by days between games. Neutral sites lack a travel estimate. City centers approximate travel and omit actual flight routes.
- **Matchups** compare scoring per estimated possession, effective FG%, three-point attempt share, free throws per attempt, turnover frequency and offensive rebounds. Each adds an offense difference, defense difference and a centered offense-by-defense interaction, with eight prior games of fixed typical totals. These rolling team features are independent of the season ratings on the comparison page.
- **Models** use 32 inputs. Full context uses standardized L2 logistic regression. XGBoost uses 100 depth-two trees. The ensemble uses 50% full context, 25% XGBoost and 25% standard. The browser evaluates the exported parameters directly. The training run checks every test probability against Python within one millionth.

To reproduce these results, use Node 20+ and Python with the packages in `requirements-model.txt`. The checked-in snapshot includes the historical inputs. No download is needed once dependencies are installed.

```sh
python3 -m pip install -r requirements-model.txt
python3 scripts/challengers.py
node --test
```

The optional data refresh command `python3 scripts/build_context.py path/to/downloads --fetch` reads hoopR player and team season stats for ending years 2023–2027 plus team game logs and player box scores for 2019–2027. It writes `data/advanced.json` and `data/rotations.json.gz`. Skip `--fetch` with archived parquet files. Align the dates with your other input snapshots before rebuilding. Upstream data changes throughout the season. Rebuild season data and repeat the training and tests after changing inputs.

## Try a comparison

1. Open **Players**, choose a season and select **Change player**. Search by name or filter by team. Typing “jokic” also finds Jokić.
2. Use the sliders button beside **Per game** to choose from 28 metrics. Switch to **Per 36 min** to adjust counting stats for minutes played. Rates and percentages keep their season values.
3. Switch to **Table** for absolute differences, or use the radar to see which skills stand out relative to the league. Hover over an axis or focus it with the keyboard to see both numbers.
4. Open **Edit weights**. Try the Playmaker preset, raise the weight on shooting, and see which players move. **Apply weights** updates the entire league.
5. **Save matchup** stores a snapshot, including the season, metrics, chart mode, and weights. **Export CSV** downloads the comparison with factor percentiles and scores.

**League averages** give each qualified player one vote for each defined stat in the selected season and basis. A zero counts, a missing shooting denominator does not. Thin ticks show the average on nonnegative bar charts. ORtg and DRtg are team points scored and allowed per 100 possessions during a player’s minutes. Lineups and opponents can affect both numbers. Lower DRtg is better. Published net ratings can differ by 0.1 from subtracting the two rounded rates.

**Team comparison** follows the player analysis. A match uses the actual away and home clubs. On Players, choose any two clubs or reset to the players’ displayed teams. Overview, Shooting and Possession show the mean across all 30 teams and ranks based on the displayed precision. Each team counts equally regardless of games played. Last-five results run from oldest to newest. Season stats use the same cutoff as the player snapshot.

Rankings support search, team and position filters, and sorting by column. Filtering preserves league ranks. Use the Compare button on a row to choose an opponent.

## Explore the charts

Use **Shot replay** in the comparison toolbar or open the app at `#replay`. The animated half court at the bottom of the comparison shares its period, range and zone filters with Shot charts. Select a player or zone to see the exact attempt share. Size and brightness encode attempt counts on a logarithmic scale within the current selection. Hover over a hexagon to inspect it. Select one with a make to start there. The court uses all recorded attempts within half court. Longer shots are included in the numerical totals only.

Choose **Last game** in Shot charts or Shot distribution, or open `#replay/last`. Each player’s latest recorded appearance in the selected season is shown separately. Check the date and opponent when switching players. An appearance without a shot stays empty. The period and zone filters still apply within that game.

Drag horizontally on the animated court to rotate a full 360° or vertically to tilt the view. The angle stays in place across filters and player switches. Choose **Reset view** after a drag to return to the original angle. On a keyboard, focus the court, use the arrow keys and press Home to reset. The Angle button cycles through four preset views. Corner names refer to the original court orientation.

The playlist cycles through recorded makes, starting with a lateral shot in the most frequently attempted zone with a make. The release height, spin, trajectory and net animation are simulated. Use the timeline, play/pause, next, previous and playback speed to inspect the distribution. The game label opens its box score. Playback stops offscreen and starts paused with reduced motion.

- **Game trends** compares the last 5, 10, or 20 appearances, the full season, or direct meetings. Select a point to open the two game lines and shot maps. On a keyboard, focus the chart and use the arrows, Home, End, and Enter. The latest appearance is on the right. Two points at the same horizontal position can have different dates unless you choose head-to-head. The five-game average uses up to four prior appearances, including games outside the visible window. It pools attempts for shooting rates. The legend always covers the whole selected window.
- **Head-to-head** pairs opposing appearances by NBA game ID. It counts team wins in those games and excludes teammates and games someone missed. It makes no inference about individual defensive assignments.
- **Scoring mix** splits points into 2 × (FGM − 3PM), 3 × 3PM, and FTM. Toggle between share of points and points per game. Displayed percentages round independently.
- **Shot charts** uses six regions. Two-pointers within four feet of the basket count as rim attempts. Other twos within the 16-foot lane up to the free-throw line count as paint. The rest count as mid-range. Corner threes use the reported three-point value with a baseline-side coordinate cutoff of 8.9 feet from the basket and a lateral offset of at least 21.7 feet to allow for tracking precision. Left and right follow the displayed court. All remaining threes, including heaves, count above the break. Color compares each zone with the full league for the same season and period. Small samples can produce extreme percentages. Select a zone for both players or switch to individual shots and open a game. Attempts beyond half court are counted in summaries and omitted from the half-court plot.
- **Game log** filters by player, opponent, home or away, and win or loss. Neutral-site games with two away designations are excluded from home and away filters. Sort by a column, open a row for individual stats, or export the filtered rows to CSV. Shooting columns sort by makes.
- **League map** opens at `#league`. Choose two axes and filter by qualification, conference, displayed team, position, minutes per game and appearances. Pin comparison preserves both selected players across filters. Dashed lines show the qualified league means by default. Switch to group medians to summarize players within the filters who have both values. Use the wheel or + and − to zoom up to 8×, drag to pan, and reset with 0 or the scale button. Select a label or point, use the arrow keys or choose a player from the spotlight menu.
- **Export image** creates a PNG for the season comparison using the current metric list and stat basis. PNG export uses team abbreviations to avoid cross-origin image restrictions. View filters are temporary. Saved matchups preserve the season, pair, comparison settings, and weights.

## Data coverage

The bundled snapshot covers 946 distinct players, 2,768 player-seasons, 5,410 games, 116,054 appearances and 960,206 field goal attempts across 30 teams. The four completed seasons use December 13, 2026 season exports. The partial 2026–27 season includes games through December 29, 2026. Player statistics use a fixed snapshot. Only regular-season games with NBA IDs starting with 002 are included.

| Season | Players | Ranked players |
| --- | ---: | ---: |
| 2022–23 | 539 | 367 |
| 2023–24 | 572 | 359 |
| 2024–25 | 569 | 373 |
| 2025–26 | 582 | 376 |
| 2026–27 through Dec 29 | 506 | 346 |

The season comparison and rankings use season summaries. Trends and logs use player game logs with minutes rounded by the provider. The courts use individual play-by-play attempts. Corrections can reach these feeds at different times. For example, 22 player-game lines in the 2026–27 snapshot differ in makes or attempts between the event feed and game logs. The game details flag these differences. The app preserves each source instead of inserting or moving shots. Missing jersey numbers are left blank.

Each record has a season and stable NBA player ID. Trade stints are combined in a single season line. The displayed team is the last one the player represented on court that season. A player appears in team filters for any team represented, always with the combined statistics. A trade can produce more than 82 games in a season.

## Ranking model

The reference pool is fixed for the season. The completed seasons require 20 games and 500 minutes. For the partial 2026–27 snapshot, the app requires 10 games and 200 minutes. These are project-specific cutoffs. Players below either cutoff can be compared and scored against the same reference group but do not receive a league rank.

| Factor | Input | Balanced weight |
| --- | --- | ---: |
| Scoring | Points per game | 25 |
| Playmaking | Assists per game | 20 |
| Rebounding | Rebounds per game | 10 |
| Defense | Steals plus blocks per game | 10 |
| Efficiency | True shooting percentage | 15 |
| Shooting | Three-pointers made per game | 10 |
| Usage | Usage rate | 5 |
| Ball security | Reversed turnover-rate percentile | 5 |

For each input, sort the qualified values and find both ends of any tied group by binary search. The percentile is 100 times the average zero-based rank divided by the group size minus one. A unique minimum scores 0, a unique maximum scores 100, and a complete tie scores 50. For players outside the reference group, interpolate between adjacent values and clamp the tails to 0 and 100.

The average of available percentiles, weighted by the selected slider values, yields a score from 0 to 100. A factor set to zero has no effect. Undefined values such as a shooting rate with no attempts are omitted and the remaining weights are normalized. An all-zero model cannot be applied. Only players with the same score to one decimal share a rank, using competition ranking (1, 2, 2, 4).

For example, scoring at the 80th percentile and efficiency at the 60th with weights of 3 and 1 produce a score of 75 if all other weights are set to zero.

The first six percentiles form the radar. Changes to the comparison display do not change the season reference pool. The rating is a preference-based summary. Usage reflects offensive workload, and steals plus blocks miss many defensive contributions. It has no validated predictive accuracy.

### Stat definitions

- Per game divides the season total by games played. Per 36 multiplies by 36 and divides by actual season minutes.
- True shooting percentage is 100 × points ÷ [2 × (field-goal attempts + 0.44 × free-throw attempts)].
- Effective field goal percentage is 100 × (field goals made + 0.5 × three-pointers made) ÷ field-goal attempts.
- Rates for usage, assists, rebounds, turnovers, and net rating come from the season source. The other shooting rates use made and attempted shots.
- Each head-to-head row has its own scale, including both players and the magnitude of the league average. Stripes indicate negative values. Table gaps use displayed values and percentage-point differences. The CSV keeps up to four decimal places.

## Project structure

| Path | Purpose |
| --- | --- |
| `dist/index.html` and `dist/court.css` | Browser entry point and responsive dark and light themes |
| `dist/js/matches.js` and `dist/matches.css` | Schedule filters, matchup previews, roster selection and injury reports |
| `dist/js/forecast.js` and `dist/js/model.js` | Shared pregame features and the fitted win model |
| `dist/js/feed.js`, `dist/js/read-feed.js` and `dist/js/match-data.js` | Input validation, browser Parquet reader and bundled schedule, rosters and reports |
| `scripts/backtest.js`, `scripts/fit.js` and `dist/js/backtest-results.js` | Training history comparison, shared logistic regression and generated scores |
| `scripts/build_training.py` and `data/earlier-games.json.gz` | Offline archive of earlier team results and player box scores for model evaluation |
| `scripts/train.js` and `scripts/build-matches.js` | Time-ordered training, evaluation and fixture compilation |
| `dist/js/app.js` | Navigation, player picker, dialogs, filtering, sorting, persistence, and export controls |
| `dist/js/analytics.js` | Pure statistics, tie-aware percentiles, scoring, ranking, and CSV generation |
| `dist/js/views.js` | Accessible SVG radar, stat charts, tables, and player cards |
| `dist/js/flight.js`, `dist/js/court3d.js`, `dist/js/replay.js`, `dist/replay.css` | Shot binning, projection, animation, accessible controls and playback lifecycle |
| `scripts/build_availability.py` and `data/pregame-reports.json` | Pregame availability archive compiler and compact historical inputs |
| `dist/js/teams.js` | Team comparisons, rank bars, records and shooting splits |
| `dist/js/context.js`, `dist/js/lab.js` | Shared pregame features, inference, projected rotations and model comparisons |
| `scripts/challengers.py`, `scripts/context_rows.js`, `scripts/verify_challengers.js` | Chronological experiments, model export and probability checks |
| `dist/js/games.js` | Game joins, shot decoding, zone baselines, scoring mix, rolling windows, and medians |
| `dist/js/explore.js` and `dist/explore.css` | Responsive charts, keyboard and pointer interactions, detail views, and PNG and game exports |
| `dist/js/seasons.js` | Generated offline season totals |
| `dist/js/history/` | Compact game and shot data split by season, loaded as needed |
| `dist/assets/` | App icon and bundled fonts with licenses |
| `data/` | Season CSV snapshots and curated player ID, team, position, and jersey mapping |
| `scripts/build_data.py` | Standard-library Python validation and compilation of the season inputs |
| `scripts/build_games.py` | Validates input Parquet files and packs game history and shots |
| `test/` | Node tests of rankings, assets, exports, history, shot location, season integrity, predictions and feed failures |

Preparing a season with N players and K factors takes O(K N log N) time. Cached player profiles occupy O(K N) space. A weight change recomputes weighted sums in O(K N) and sorts scores in O(N log N) without rebuilding the percentile distributions.

## GitHub Pages

[Publish CourtIQ](.github/workflows/pages.yml) runs the Node.js tests on pushes to `main` that change the app, data, scripts, tests, package manifest or workflow. After the tests pass, GitHub Pages serves the contents of `dist/`. To publish again manually, select **Publish CourtIQ** under **Actions** and run it on `main`.

Deployment uses the committed statistics and model files. To update those snapshots, rebuild them locally and commit the new files in `dist/`.

## Rebuild and test

The snapshot is ready to use. To regenerate it from the CSV files and test the project, use Python 3.9+ and Node.js 20+ from the project root.

```sh
python3 scripts/build_data.py
node --test
```

The builder joins one roster file to each box-score file by the exact name recorded in that season. It checks IDs, teams, points, and attempt counts. The resulting browser data uses IDs for cross-season identity. If refreshing the snapshot, keep the two CSVs aligned, check traded players and changed spellings, update photos, and revise the season counts and tests.

### Optional history rebuild

The ready-to-run files include all five compiled history scripts. Only a history rebuild requires Python with DuckDB and the original Parquet downloads. Download the [player game logs](https://github.com/sportsdataverse/hoopR-nba-stats-data/tree/main/nba_stats/player_game_logs/parquet) and [shot files](https://github.com/sportsdataverse/hoopR-nba-stats-data/tree/main/nba_stats/shots/parquet) for end years 2023 through 2027 into one directory. Retain names like `player_game_logs_2023.parquet` and `shots_2023.parquet`. Upstream updates to unfinished seasons can change test counts. Refresh the corresponding season CSVs and rosters at the same time.

```sh
python3 -m pip install duckdb
python3 scripts/build_games.py path/to/downloads
node --test
```

The compiler builds a chronological schedule, verifies team results against points, and indexes each player's box scores against it. Each shot takes 24 bits before Base64 encoding. X and Y coordinates in tenths of feet use 9 and 10 bits respectively, the period uses 3 bits, and the make flag and three-point flag use 1 bit each. Loading one year avoids parsing unrelated seasons. League zone totals are cached per season, while changing players only decodes their selected shots.

### Reproduce the win model and match snapshot

Run `node scripts/train.js` to repeat the historical evaluation and refit the model using the included history files and pregame report archive. No downloads or package installation are required.

Run `npm run backtest` or `node scripts/backtest.js` to repeat all ten fits and generate `dist/js/backtest-results.js`. This uses only Node and bundled files. The script checks that the four-season fit exactly reproduces the deployed coefficients and opening ratings before writing the comparison. It leaves `dist/js/model.js` untouched. Run `npm test` to verify the archive and outputs.

For an optional archive refresh, install pandas and pyarrow and run `python3 scripts/build_availability.py path/to/downloads`. Supply the [schedule master](https://raw.githubusercontent.com/sportsdataverse/hoopR-nba-stats-data/main/nba_stats/nba_stats_schedule_master.parquet) as `schedule.parquet` and the [hoopR injury files](https://github.com/sportsdataverse/hoopR-nba-stats-data/tree/main/nba_stats/injury_report/parquet) as `reports2019.parquet` through `reports2027.parquet`. The compiler converts the scheduled UTC tip to Eastern time, takes the latest in-window report per side, and keeps only matched player IDs and availability statuses. Both teams submitted reports for 9,326 of 10,009 games, including 4,845 of the current model’s 4,920 training games. These counts describe report coverage. An opening game can have both reports but no prior box scores for the new season.

Rebuild the earlier training input with `python3 scripts/build_training.py path/to/downloads`. Use the same schedule and the [team logs](https://github.com/sportsdataverse/hoopR-nba-stats-data/tree/main/nba_stats/team_game_logs/parquet) for ending years 1997–2018 as `team_game_logsYYYY.parquet`, followed by [player game logs](https://github.com/sportsdataverse/hoopR-nba-stats-data/tree/main/nba_stats/player_game_logs/parquet) for ending years 2019–2022 as `player_game_logsYYYY.parquet`. Keep only regular-season games with final results. Use points from team logs for older games and verify each result against both W/L flags. Where player logs are available, reconcile points against the schedule before accepting a game. The compiler maps teams across relocations, treats overseas sites and the [2020 Orlando restart](https://www.nba.com/news/season-restart-home-court-advantage-no-more) as neutral, and omits the canceled 2013 game without a result. The other five seasons use the existing player history files. The archive is for model evaluation only. The player and shot screens still cover five seasons. The archives may change with corrections. Rerun model training, backtests and tests after regenerating.

To compile a new schedule snapshot, download the [schedule](https://raw.githubusercontent.com/sportsdataverse/hoopR-nba-stats-data/main/nba_stats/nba_stats_schedule_master.parquet), [rosters](https://raw.githubusercontent.com/sportsdataverse/hoopR-nba-stats-data/main/nba_stats/rosters/parquet/rosters_2027.parquet) and [injury reports](https://raw.githubusercontent.com/sportsdataverse/hoopR-nba-stats-data/main/nba_stats/injury_report/parquet/injury_report_2027.parquet) into a directory as `schedule_master.parquet`, `rosters.parquet` and `inj.parquet`. Run `node scripts/build-matches.js path/to/downloads`. The optional second path is for the original December 30 report only. It accepts text extracted using `pdftotext -layout` and checks the 42 names and designations, three pending teams and report edition. Leave it out for newer feeds. The reader uses the most recent 18,000 injury rows. Upstream files change, so review the snapshot-specific test counts when updating.

The prebuilt Parquet reader includes hyparquet and fzstd. Their licenses are in `dist/js`. Only changes to the reader require `npm install` and `npm run reader`.

## Data and asset credits

- Player and team ratings, starts, game logs, shot events, schedules, roster and injury records from [hoopR NBA Stats](https://github.com/sportsdataverse/hoopR-nba-stats-data) by SportsDataverse, retrieved December 25 and 30, 2026 under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). CourtIQ filters regular-season rows, aggregates team scores, encodes locations, classifies regions and computes splits.

- Regular-season statistics from [NBA.com](https://www.nba.com/stats/players/traditional) via [BoxScore Lab](https://boxscorelab.com/downloads/), downloaded December 13 and 30, 2026, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). CourtIQ joins roster metadata, converts field names and units, calculates shooting and display rates, and derives profiles and scores. The raw CSVs are included for reproducibility.
- Identification uses the [nba_api player and team index](https://github.com/swar/nba_api/blob/master/src/nba_api/stats/library/data.py) and [NBA player directory](https://www.nba.com/players). Positions and team stints were cross-checked with Basketball Reference season totals for [2022–23](https://www.basketball-reference.com/leagues/NBA_2023_totals.html), [2023–24](https://www.basketball-reference.com/leagues/NBA_2024_totals.html), [2024–25](https://www.basketball-reference.com/leagues/NBA_2025_totals.html), [2025–26](https://www.basketball-reference.com/leagues/NBA_2026_totals.html), and [2026–27](https://www.basketball-reference.com/leagues/NBA_2027_totals.html).
- Jersey details use NBA rosters and game rosters from [hoopR NBA Stats](https://github.com/sportsdataverse/hoopR-nba-stats-data), supplemented by ESPN records from [hoopR NBA Data](https://github.com/sportsdataverse/hoopR-nba-data) under CC BY 4.0. A single number represents the displayed team for that season.
- The interface references [NBA.com](https://www.nba.com/) player portraits and team logos over HTTPS. Third-party images remain with their respective owners and can change with the current roster. This independent educational project has no NBA affiliation.
- Inter and Barlow Condensed use the SIL Open Font License. License texts accompany the subset fonts in `dist/assets/fonts/`.

Review [NBA terms](https://www.nba.com/termsofuse) and third-party asset permissions before public redistribution.
