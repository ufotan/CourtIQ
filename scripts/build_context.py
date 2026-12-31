"""Freeze NBA regular-season ratings, team totals and past starts for offline use.

python3 scripts/build_context.py <directory containing hoopR parquet files>
Pass --fetch to download the source files first. Existing snapshots stay in place.
"""
from pathlib import Path
import argparse
import gzip
import json
import urllib.request
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / 'data'
CODES = {v['id']: k for k, v in json.loads((DATA/'teams.json').read_text()).items()}
URL = "https://raw.githubusercontent.com/sportsdataverse/hoopR-nba-stats-data/main/nba_stats"


def read(name, year):
    filename = f"{name}_{year + 1}.parquet"
    path = args.cache / filename
    if args.fetch and not path.exists():
        with urllib.request.urlopen(f"{URL}/{name}/parquet/{filename}") as response:
            path.write_bytes(response.read())
    return pd.read_parquet(path)


def season(name, year, measure='advanced'):
    df = read(name + '_season_stats', year)
    return df[(df.season_type == 'regular-season') & (df.measure_type == measure)
              & (df.per_mode == 'totals')].set_index(name + '_id', verify_integrity=True)


def ratings(year, logs):
    rows = season('player', year)
    players = {int(pid): [int(r.gp), r.off_rating, r.def_rating, r.net_rating]
               for pid, r in rows.iterrows()}
    teams = {}
    advanced = season('team', year)
    for tid, b in season('team', year, 'base').iterrows():
        a = advanced.loc[tid]
        games = logs[logs.team_id == tid].sort_values("game_date")
        assert len(games) == b.gp == a.gp and games.pts.sum() == b.pts
        teams[CODES[tid]] = {
            **{k: int(b[k]) for k in ('w', 'l', 'gp', 'pts', 'reb', 'ast', 'tov', 'stl',
                                     'blk', 'fgm', 'fga', 'ftm', 'fta', 'oreb')},
            'tpm': int(b.fg3m), 'tpa': int(b.fg3a), 'allowed': int(b.pts - b.plus_minus),
            'off': a.off_rating, 'def': a.def_rating, 'net': a.net_rating, 'pace': a.pace,
            'form': ''.join(games.wl.tail(5)),
        }
    assert len(teams) == 30
    return {'players': players, 'teams': teams}


def rotations(year, logs):
    boxes = read('player_boxscores', year)
    # Keep final scores, starters and minutes for postgame updates only.
    season_games = {}
    for r in logs.itertuples():
        season_games.setdefault(r.game_id, {})[r.team_abbreviation] = [
            int(getattr(r, k)) for k in ('fgm','fga','fg3m','fg3a','fta','oreb','dreb','tov','pts')
        ] + [[]]
    for p in boxes.itertuples():
        if p.game_id not in season_games or not p.minutes:
            continue
        minutes, seconds = map(float, p.minutes.split(':')[:2])
        starter = p.position in ('F', 'G', 'C')
        season_games[p.game_id][CODES[p.team_id]][-1].append(
            [int(p.person_id), round(10*(minutes + seconds/60)), int(starter)])
    for sides in season_games.values():
        assert len(sides) == 2
        for stats in sides.values():
            assert sum(v[-1] for v in stats[-1]) == 5
    return season_games


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('cache', type=Path)
    parser.add_argument('--fetch', action='store_true')
    args = parser.parse_args()
    args.cache.mkdir(exist_ok=True, parents=True)
    extra, context = {}, {}
    for year in range(2018, 2027):
        logs = read('team_game_logs', year)
        logs = logs[logs.season_type == 'regular-season']
        if year >= 2022:
            extra[year] = ratings(year, logs)
        context.update(rotations(year, logs))
    encode = lambda value: json.dumps(value, separators=(',', ':'), allow_nan=False, sort_keys=True).encode()
    (DATA/'advanced.json').write_bytes(encode(extra))
    (DATA/'rotations.json.gz').write_bytes(gzip.compress(encode(context), mtime=0))
