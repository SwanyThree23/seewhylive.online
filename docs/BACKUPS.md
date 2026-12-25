# Database backups

The main database (`/opt/seewhy/data/seewhy.db`, SQLite) holds payment records, PPV unlocks, subscriptions, replay sales, referrals, rooms and more. Until now it had no backups: a failed disk would have lost it. (`server/lib/dbBackup.js`.)

## What runs

Every `BACKUP_INTERVAL_HOURS` (default 6), and 5 minutes after the server starts:

1. **Copy:** SQLite's online backup API makes a consistent copy while the server keeps running.
2. **Check:** the copy must pass `PRAGMA integrity_check`, or it is thrown away and the failure is shown on the admin checklist.
3. **Store on the server:** it is gzipped to `/opt/seewhy/data/backups/seewhy-<UTC time>.db.gz` (mode 600). The newest `BACKUP_KEEP` (default 4) are kept.
4. **Copy off the server:** with a storage bucket set up (`S3_BUCKET`, see `docs/REPLAY_STORAGE.md`), it is also uploaded to `seewhy/backups/` in the bucket. Add a lifecycle rule there to delete backups older than, say, 30 days.

Admin → Server setup shows when the last backup ran, its size, and whether it reached the bucket.

| Variable | Default | Meaning |
| --- | --- | --- |
| `BACKUP_INTERVAL_HOURS` | `6` | `0` turns backups off |
| `BACKUP_KEEP` | `4` | Backups kept on the server's disk |

## Restoring

```
pm2 stop seewhy-server
cd /opt/seewhy/data
mv seewhy.db seewhy.db.broken-$(date +%F); rm -f seewhy.db-wal seewhy.db-shm
gunzip -c backups/seewhy-20261225T143000Z.db.gz > seewhy.db     # or download it from the bucket first
sqlite3 seewhy.db 'PRAGMA integrity_check;'                      # should print: ok
pm2 start seewhy-server
```

## Why not Postgres yet

The app makes about 935 synchronous queries over 125 SQLite tables. Moving them to Postgres means rewriting each one as asynchronous code, payments included. That's only needed when the app runs on more than one server, and is best done then, one group of tables at a time. On one server SQLite is fast and safe, as long as it's backed up.
