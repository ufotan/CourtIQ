// Bundled for browser and offline use. No executable code is fetched at runtime.
import { parquetReadObjects, parquetMetadata } from 'hyparquet';
import { decompress } from 'fzstd';
const columns = {
  schedule: [
    'game_id',
    'game_date_est',
    'game_date_time_utc',
    'game_status',
    'game_status_text',
    'home_team_tricode',
    'away_team_tricode',
    'home_team_score',
    'away_team_score',
    'arena_name',
    'is_neutral',
  ],
  roster: ['team_id', 'player_id'],
  starts: ['game_id', 'team_tricode', 'person_id', 'minutes', 'position'],
  teamLogs: [
    'game_id',
    'team_abbreviation',
    'fgm',
    'fga',
    'fg3m',
    'fg3a',
    'fta',
    'oreb',
    'dreb',
    'tov',
    'pts',
  ],
  logs: [
    'game_id',
    'team_abbreviation',
    'player_id',
    'pts',
    'fgm',
    'fga',
    'ftm',
    'fta',
    'reb',
    'ast',
    'stl',
    'blk',
    'tov',
    'min',
  ],
  injuries: [
    'game_id',
    'team_id',
    'person_id',
    'report_datetime',
    'report_player_name',
    'current_status',
    'reason',
  ],
};
globalThis.CourtRead = async function (file, kind) {
  const metadata = parquetMetadata(file);
  const n = Number(metadata.num_rows);
  if (!columns[kind] || !n || n > 3_000_000) throw Error('Invalid feed');
  const rowStart = kind === 'injuries' ? Math.max(0, n - 18000) : 0;
  return parquetReadObjects({
    file,
    metadata,
    columns: columns[kind],
    rowStart,
    compressors: {
      ZSTD: (bytes, size) => {
        if (size > 64 * 1024 * 1024) throw Error('Oversized page');
        return decompress(bytes, new Uint8Array(size));
      },
    },
  });
};
