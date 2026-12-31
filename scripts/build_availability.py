"""Extract the last NBA availability report 1–48 hours before each tip.

Inputs are schedule.parquet (NBA Stats schedule master) and reportsYYYY.parquet
from the hoopR injury_report archive, by ending year. Keep game IDs and player
status. Do not use participation, actual minutes, or injury descriptions.
"""
from pathlib import Path
import json
import sys

import pandas as pd

root = Path(__file__).resolve().parents[1]
source = Path(sys.argv[1])
teams = {info['id']: code for code, info in json.loads((root/'data/teams.json').read_text()).items()}
schedule = pd.read_parquet(source/'schedule.parquet')
schedule = schedule[(schedule.season >= 2019) & (schedule.game_status == 3)
                    & (schedule.game_date_est.str[:10] <= '2026-12-29')
                    & schedule.game_id.str.startswith('002')].copy()
schedule['tip'] = (pd.to_datetime(schedule.game_date_time_utc, utc=True)
                   .dt.tz_convert('America/New_York').dt.tz_localize(None))
tips = schedule.set_index('game_id').tip
assert len(tips) == 10009 and tips.index.is_unique and tips.notna().all()
result = {}
for year in range(2019, 2028):
    cols = ['game_id','team_id','report_datetime','person_id','current_status']
    raw = pd.read_parquet(source/f'reports{year}.parquet', columns=cols)
    dt = raw.game_id.map(tips) - raw.report_datetime
    rows = raw[dt.between(pd.Timedelta(hours=1), pd.Timedelta(hours=48))].copy()
    latest = rows.groupby(['game_id','team_id']).report_datetime.transform('max')
    rows = rows[(rows.report_datetime == latest) & rows.current_status.notna()]
    for (game, team), group in rows.groupby(['game_id','team_id']):
        stamp = group.report_datetime.iloc[0]
        assert stamp < tips[game] and game[3:5] == str(year - 1)[-2:]
        entries = {int(pid): status for pid, status in zip(group.person_id,group.current_status)
                   if pd.notna(pid) and status in ('Out','Doubtful','Questionable','Probable')}
        result.setdefault(game, {})[teams[int(team)]] = {
            'at': stamp.isoformat(timespec='minutes'),
            'entries': [{'id': pid, 'status': status} for pid, status in entries.items()]}
    print(year, 'both teams submitted', (rows.groupby('game_id').team_id.nunique()==2).sum())
out = root/'data'/'pregame-reports.json'
out.write_text(json.dumps(result, separators=(',',':'), sort_keys=True)+'\n')
print('Reports from both teams', sum(len(r)==2 for r in result.values()))
