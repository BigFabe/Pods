# Missing Android data sources

The tracked Android source tree is incomplete. `app/src/main/java/com/podcastclient/data/`
contains only `repository/EpisodeSyncWorker.kt`, while tracked code imports classes from:

- `data/local` and `data/local/dao` (Room database and DAO classes)
- `data/remote` and `data/remote/api` (network interceptor and API services)
- `data/repository` (repository implementations, settings repositories, sync services,
  `SyncManager`, and related settings models)

These classes are referenced by the dependency-injection modules, application, playback,
settings, setup, and home code. They are not present in `git ls-files` and are not generated
by the Gradle configuration. Consequently a clean Android compilation cannot resolve those
imports. The architecture is intentionally not recreated here; the original source files
must be recovered and added to version control.