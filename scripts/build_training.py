"""Build a compact offline archive for extended backtests. This is not shipped to the browser."""
from pathlib import Path
from collections import defaultdict
import gzip
import json
import sys

import pandas as pd

root = Path(__file__).resolve().parents[1]
source = Path(sys.argv[1])
codes = {info['id']: code for code, info in json.loads((root/'data/teams.json').read_text()).items()}
fixtures = pd.read_parquet(source/'schedule.parquet')
fixtures = fixtures[(fixtures.season <= 2022) & (fixtures.game_status == 3)
                    & fixtures.game_id.str.startswith('002')].sort_values(['game_date_est','game_id'])
assert fixtures.game_id.is_unique
history = {}
neutral_cities = {'Mexico City', 'Mexico City, Mexico', 'Paris', 'London', 'Tokyo, Japan', 'Tokyo'}
stats = ['min', 'fgm', 'fga', 'fg3m', 'fg3a', 'ftm', 'fta', 'reb', 'ast', 'stl', 'blk', 'tov', 'pts']
for end, games in fixtures.groupby('season'):
    full = end >= 2019
    name = 'player_game_logs' if full else 'team_game_logs'
    fields = ['game_id', 'team_id', 'wl'] + (['player_id'] + stats if full else ['pts'])
    logs = pd.read_parquet(source/f'{name}{end}.parquet', columns=fields)
    logs = logs[logs.game_id.str.startswith('002') & logs.wl.isin(['W', 'L'])]
    assert set(logs.game_id) == set(games.game_id)
    assert not logs.isna().any().any()
    team = logs.groupby(['game_id', 'team_id'])
    pts = team.pts.sum().to_dict()
    wins = team.wl.first().to_dict()
    assert len(pts) == 2 * len(games)
    schedule, lookup, players = [], {}, defaultdict(list)
    corrections = 0
    def code(team_id):
        # The 2002 move from Charlotte to New Orleans predates the expansion team.
        return 'NOP' if end <= 2002 and codes[team_id] == 'CHA' else codes[team_id]
    for row in games.itertuples():
        game = row.game_id
        date = row.game_date_est[:10]
        local, visitor = (game, row.home_team_id), (game, row.away_team_id)
        hs, vs = int(pts[local]), int(pts[visitor])
        assert hs != vs and min(hs, vs) > 0
        assert (wins[local], wins[visitor]) == (('W', 'L') if hs > vs else ('L', 'W'))
        corrections += int(hs != row.home_team_score or vs != row.away_team_score)
        neutral = bool(row.is_neutral) or row.arena_city in neutral_cities or (end == 2020 and date >= '2020-07-30')
        lookup[game] = (len(schedule), row.home_team_id)
        schedule.append([game, date, code(row.home_team_id), code(row.away_team_id), hs, vs, neutral])
    if full:
        assert not corrections and not logs.duplicated(['game_id','player_id']).any()
        for game, team_id, _, pid, *line in logs.itertuples(index=False, name=None):
            i, local = lookup[game]
            players[int(pid)].append([i, int(team_id == local), *map(int,line)])
    history[int(end)-1] = {'schedule':schedule, 'players': players}
    print(end, len(schedule), 'games, scores taken from logs differing from schedule:',corrections)
assert len(fixtures) == sum(len(v['schedule']) for v in history.values()) == 30626
data = json.dumps(history, separators=(',',':'), sort_keys=True).encode()
(root/'data/earlier-games.json.gz').write_bytes(gzip.compress(data, compresslevel=6,mtime=0))
