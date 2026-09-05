# Projektprüfung – 5. September 2026

## Umfang und Ergebnis

Geprüft wurden der aktuelle Server- und Webcode, die Android-Datenschicht und Wiedergabe-Anbindung, SQLite-Migrationen, Feed-/Medienverarbeitung, Sync-Protokoll, npm- und aufgelöste Android-Laufzeitabhängigkeiten, Dockerimage und CI. Ausgangspunkt: Commit `bab2bee`.

Die Instanz `https://podcasts.example.com/` liegt laut Betreiber hinter Tailscale. Die Erreichbarkeit aus der Prüfungsumgebung ist **kein Beleg für öffentlichen Zugriff**. Die anfängliche Einstufung als öffentlich ungeschützt wird damit korrigiert. Authentifizierung wurde auf ausdrücklichen Wunsch nicht implementiert. Auf der Instanz wurden ausschließlich lesende HTTP-Anfragen durchgeführt, keine Schreib-/Exploitversuche, keine KI-Verarbeitung und kein Deployment.

Die Änderungen sind lokal. Dieser Bericht ist keine Garantie, dass keine weiteren Fehler oder Sicherheitslücken existieren. Scannerbefunde werden von tatsächlich nachgewiesenen Fehlern und von noch offenen Architekturfragen getrennt.

## Behobene Befunde

### Sicherheit und externe Daten

| Befund | Änderung / Nachweis |
|---|---|
| Ungefiltertes Feed-HTML in Player und Episodenmodal; gespeichertes XSS über Eventhandler oder aktive Inhalte möglich | Gemeinsame `Description`-Komponente verwendet `react-markdown`, `rehype-raw` und anschließend `rehype-sanitize`. Bereits gespeicherte Beschreibungen werden beim Anzeigen geschützt. Tests prüfen Skripte, Eventhandler, SVG, Iframes und `javascript:`-Links sowie den Erhalt normalen Inhalts. |
| RSS- und Kapitelabrufe umgingen den vorhandenen SSRF-Schutz | Beide laufen jetzt durch `safeRemoteFetch`. Nur HTTP(S), keine URL-Zugangsdaten, keine privaten/speziellen IP-Ziele. Größenlimits: 20 MiB Feed, 1 MiB Kapitel-JSON. |
| DNS-Prüfung und eigentlicher Verbindungsaufbau verwendeten getrennte Auflösungen | Prüfung im Lookup des Undici-Connectors: Die geprüften Adressen sind die Socket-Ziele. IP-Literale und jedes Redirect-Ziel werden ebenfalls geprüft. IPv4-mapped IPv6 und weitere Sonderbereiche werden über `ipaddr.js` normalisiert. |
| Globaler DNS-Monkeypatch mit fest eingestellten öffentlichen Resolvern | Entfernt. Er konnte Split-DNS/Tailscale umgehen, IPv6-only-Ziele beeinträchtigen und führte einen zweiten, unbegrenzten DNS-Cache. Der Systemresolver bleibt erhalten. |
| Redirects konnten Zugangsdaten an andere Origins weiterreichen; abgelehnte Antwortkörper belegten weiter Ressourcen | Originwechsel entfernt Authorization-/Cookie-Header. Redirect- und zu große Antwortkörper werden abgebrochen. Tests decken diese Fälle ab. |
| Unbeschränkte Bilddekodierung trotz komprimiertem Größenlimit | `sharp` aktualisiert; maximal 40 Millionen Eingangspixel. Domainanpassungen für Apple/imgix prüfen echte Domain-Grenzen statt Teilstrings. |
| Jingle-Upload überschrieb die gültige Datei bereits vor erfolgreicher Prüfung | Eindeutige temporäre Dateien, Protokoll-Whitelist für ffmpeg, Dauerprüfung, atomare Veröffentlichung. Fehler lassen die vorherige Datei stehen. Maximal 30 Sekunden Jingle; Uploadlimit bleibt 25 MiB. Regressionstest mit echtem ffmpeg. |
| Fehlender Schutz vor fehlerhaften Fortschrittswerten und unbegrenzten SQLite-Limits | Positive IDs, endliche nichtnegative Zeiten, begrenzte Identifikatoren und gültige Zeitstempel; unbekannte Episoden werden abgelehnt. Negative Limits werden nicht mehr zu `LIMIT -1` (alle Zeilen). |
| Teilweise gespeicherte Wiedergabeeinstellungen bei ungültigem zweitem Feld | Validierung und Speicherung erfolgen in einer SQLite-Transaktion. Ungültige Abschluss-Prozentwerte werden abgelehnt statt still geklemmt. |

Lokale, bewusst konfigurierte KI-Endpunkte bleiben erreichbar. Der öffentliche Feed-/Artwork-Fetcher und die vom Betreiber konfigurierten KI-Dienste sind unterschiedliche Vertrauensgrenzen; es wurde keine pauschale Sperre privater KI-Server eingebaut.

### Sync und Datenintegrität

| Befund | Änderung / Nachweis |
|---|---|
| Verspätete Android-Upload-Antwort überschrieb inzwischen weitergehörten Fortschritt und löschte dessen Dirty-Markierung | Transaktionale Abgleichmethode übernimmt eine Antwort nur, wenn die lokale Zeile noch der hochgeladenen Fassung entspricht. Kein nachgeschaltetes bedingungsloses `markSynced` mehr. |
| Android-Server-Deltas überschrieben ungesyncte oder neuere lokale Zeilen | Transaktionale Merge-Methoden schützen Dirty-Zeilen und vergleichen Zeitstempel als Zeitpunkte, einschließlich Zeitzonenoffsets. Ein neuerer Serverstand darf weiterhin bewusst zurückspulen. |
| Zurückgesetzter Fortschritt konnte durch eine ältere Antwort wieder erscheinen | Lokaler Reset-Zeitstempel bleibt als Null-Fortschritt erhalten. Verspätete Antworten werden daran geprüft. Ein während des Reset-Requests neu gestarteter Hörvorgang wird nicht überschrieben. |
| Deabonnieren, „Später hören“, Podcastoptionen und Reset meldeten lokal Erfolg trotz fehlgeschlagener Serveranfrage | Lokale Änderung erst nach erfolgreicher Antwort; vorhandene UI-Fehlerbehandlung erhält den Fehler. ACK-Inhalte werden berücksichtigt. Das ist ausdrücklich **keine neue Offline-Outbox**. |
| Gleichzeitige Listenänderungen und Delta-Sync konnten sich gegenseitig überschreiben | Relevante Podcast-/Listenmutationen werden mit dem vorhandenen Sync-Mutex serialisiert; jede Delta-Seite wird in einer Room-Transaktion angewendet. |
| Verwaiste Android-Fortschritts-/Listenzeilen nach Episoden- oder Podcastlöschung | Abhängige Zeilen werden beim Deabonnieren und bei Server-Löschungen mit entfernt. Dirty-Fortschritt einer tatsächlich gelöschten Episode wird nicht endlos als Uploadkandidat behalten. |
| Offset-Paginierung übersprang Episoden, wenn vorherige Zeilen zwischen Seiten verschwanden oder sich änderten | Optionaler `episodeAfterId`-/`nextAfterId`-Cursor mit stabiler ID-Reihenfolge. Android verwendet ihn mit neuen Servern und fällt bei alten Servern auf Offset zurück. Regressionstest löscht eine bereits gelesene Zeile zwischen zwei Seiten. |
| Eine nach der Snapshot-Erstellung geschriebene Mutation derselben Millisekunde konnte vom nächsten Delta ausgeschlossen werden | Der Episoden-Delta-Snapshot schließt die gerade laufende Millisekunde aus. Ungültige Cursor werden abgelehnt. |
| Weit in der Zukunft liegende Gerätezeit konnte späteren Fortschritt blockieren | Eingehende Client-Zeitstempel werden auf den Empfangszeitpunkt begrenzt. Dies ersetzt keine allgemeine Uhrensynchronisation oder konfliktfreie Mehrgerätehistorie. |
| Gleichzeitige erste Android-Aufrufe konnten unterschiedliche Geräte-IDs erzeugen | Erstellung innerhalb einer atomaren DataStore-Änderung. |
| SQLite-Migration verschluckte Fehler; `ALTER TABLE ... DEFAULT STRFTIME(...)` scheitert bei gefüllten Tabellen | Spaltenbestand wird explizit geprüft, fehlende Zeitstempel zunächst ohne nichtkonstanten Default ergänzt und anschließend befüllt. Test migriert eine befüllte Altdatenbank und wiederholt die Initialisierung. |
| Gleichzeitiges Abonnieren und fehlgeschlagener Episodenimport konnten unvollständige Abonnements hinterlassen | Erneute Duplikatprüfung nach dem Feedabruf; Podcast und Episoden werden gemeinsam transaktional eingefügt. URL-Normalisierung entfernt keine semantisch relevanten abschließenden Slashes. |

### Werbeschnitt und Statistiken

- **Debug bleibt Vorschau.** Der zwischenzeitlich eingebaute Austausch veröffentlichter Audiodateien durch Debug-Jobs widersprach der README und machte vorhandene Downloads/Hörpositionen ungültig. Debug erzeugt weiterhin abspielbare Ergebnisdateien, ersetzt aber nicht die Folge. Feed-Updates dürfen Debug-Artefakte nicht nachträglich übernehmen.
- Bereits lokal veröffentlichte Medienfelder bleiben beim Refresh erhalten, auch bei Dateien älterer Debug-Implementierungen. Es wurde keine automatische Rückrechnung bereits inkonsistenter Hörpositionen und keine Veränderung der Live-Daten vorgenommen.
- Ein Transkript mit ausschließlich leeren/außerhalb der Laufzeit liegenden Segmenten darf nicht als erfolgreiche „keine Werbung“-Analyse durchlaufen.
- Quelle wird zum Download direkt größenbegrenzt auf Disk gestreamt und auch für den Hash gestreamt, statt 250-MiB-Dateien mehrfach vollständig im Heap zu halten.
- Schnitt, Laufzeitprüfung und Artefakthash verwenden denselben Jingle-Snapshot. Ein parallel ersetzter Hinweiston kann diese Schritte nicht mehr auf unterschiedliche Dateien beziehen.
- KI-JSON-Antworten sind auf 8 MiB begrenzt.
- Werbestatistiken zählen veröffentlichte Schnitte, nicht zusätzlich Debug-Vorschauen derselben Folge.
- Hörstatistiken verwenden vorhandene gemessene Aktivität anstelle des Maximums aus Aktivität und Abspielposition. Springen ans Ende zählt damit nicht mehr automatisch als vollständig gehörte Folge. Ohne Aktivitätsdaten bleibt der bestehende Positions-Fallback für alte Daten erhalten.

### Webplayer und Performance

- Änderung der Abschluss-Schwelle erstellt das Audioelement nicht mehr neu. Der Eventhandler liest den aktuellen Wert aus einer Referenz.
- Wiedergabestatus orientiert sich am Audioereignis; abgelehnte `play()`-Promises werden behandelt. Pausieren verhindert einen noch ausstehenden Episodenstart.
- Episodenwechsel, Pause und Unmount speichern den bisherigen Fortschritt. Nicht endliche/unbekannte Laufzeiten sowie Vorschau-Episoden mit negativen IDs erzeugen keine Save-Anfrage.
- Beschädigte Lautstärke-Werte aus Local Storage werden abgefangen; Playback-Rate-/Volume-Eingaben werden begrenzt.
- Beschreibungsrendering ist memoisiert und nachgeladen. Produktionsbuild: Haupt-JS ungefähr 312 kB / 102 kB gzip; Markdown-Chunk ungefähr 335 kB / 101 kB gzip. Das ist eine Größenmessung, kein allgemeiner Geschwindigkeitsbenchmark.
- Feed-Gesamtrefresh: höchstens vier Podcasts gleichzeitig; Kapitelabrufe: höchstens vier pro Feed. Die vorherige Behauptung im Kommentar, `Promise.allSettled` sei bereits begrenzt, war falsch.
- SQLite-Ausdrucksindizes passen zu den tatsächlich verwendeten `julianday(...)`-Deltaabfragen. Ein Query-Plan-Test prüft ihre Verwendung.
- `sort:listened` liest aktuelle Fortschrittszeitstempel statt veralteter Werte aus dem Suchcache.
- Apple-Suche/Charts haben Zeitlimits. Gestauter SSE-Ausgang wird getrennt, statt unbegrenzt gepuffert. API-Antworten werden standardmäßig nicht gecacht; `X-Powered-By` wird nicht mehr gesendet.

### Entfernte Altlasten und unnötige Komplexität

- Nicht eingebundene Login-/JWT-Middleware und Registrierungsrouten sowie `bcrypt`, `jsonwebtoken` und zugehörige Typ-Pakete entfernt. Sie schützten die Anwendung nicht und verwiesen auf eine nicht angelegte Nutzertabelle.
- Ungenutzte JWT-Konfiguration und irreführende Deployment-Anleitung entfernt; README-Werbesprache/Emoji-Featureliste und doppelten Projekttitel bereinigt.
- Doppelte Beschreibungspipelines zusammengeführt; unbenutzte Datumsfunktion und API-Default-Export entfernt.
- Ungenutzten Android-N+1-Fortschrittsabruf einschließlich Repositoryvertrag und DAO-Abfrage entfernt.
- Meilisearch-Import über `new Function(...)` und handgeschriebene SDK-Attrappen durch normalen Import und SDK-Typen ersetzt. Server-TypeScript verwendet dafür NodeNext; unbenutzte lokale Symbole werden jetzt im Build beanstandet.
- Rund 35 MB getrackte Gradle-Caches, SDK-lokale Konfiguration und PID-Dateien aus dem Git-Index entfernt. Lokale Dateien bleiben bestehen; die vorhandenen Ignore-Regeln greifen nun. Keine History-Umschreibung.
- Veraltete Behauptung eines unvollständigen Android-Quellbaums und den entsprechenden tolerierten Doppel-CI-Job entfernt. Der separate Android-Workflow baut Release und führt Unit-Tests aus.
- Veraltetes Compose-`version`-Feld entfernt. Meilisearch-Port im lokalen Compose nur an Loopback gebunden.

## Abhängigkeiten und CVE-Prüfung

Die maschinenlesbare Zusammenfassung liegt unter [audit/dependency-checks.json](audit/dependency-checks.json).

| Prüfung | Vorher | Nachher |
|---|---:|---:|
| Server `npm audit`, einschließlich Dev-Abhängigkeiten | 5 betroffene Pakete | 0 Meldungen |
| Webclient `npm audit`, einschließlich Dev-Abhängigkeiten | 13 betroffene Pakete | 0 Meldungen |
| Android-Laufzeitgraph über OSV | Guava 31.1-android: zwei Advisories, 159 Koordinaten geprüft | 160 Koordinaten geprüft, 0 Meldungen |
| Produktionsimage, Trivy-Paketscan | 29 Meldungen, davon 6 High | 0 Meldungen in den erkannten Alpine-/Node-Paketen |

Wesentliche Updates: Axios 1.20, React Router 7.18, Vite 7.3, React-Plugin 5.2, `sharp` 0.35.4/libvips 8.18.6; transitive Updates über Lockfiles. Express bleibt auf 4.x; `qs` wird auf eine reparierte 6.16-Version angehoben, ohne nebenbei Express 5 zu migrieren. Node 20 wurde in Builds, CI und Docker durch Node 24 LTS ersetzt. React 18, TypeScript 5.9 und der zusammengehörige Android-Kotlin-/AGP-/Compose-Stack wurden nicht ohne konkreten Anlass auf neue Hauptversionen gehoben.

Guava wird über einen Gradle-Constraint auf 33.4.8-android angehoben. Betroffene Advisories: [CVE-2020-8908](https://github.com/advisories/GHSA-5mg8-w23w-74h3) und [CVE-2023-2976](https://github.com/advisories/GHSA-7g45-4rm6-3mm3). Die Scannerzuordnung allein beweist nicht die Ausnutzbarkeit auf unterstützten Android-Versionen.

Das finale Image aktualisiert Alpine-Pakete, einschließlich OpenSSL 3.5.8, und enthält weder Entwicklungsabhängigkeiten noch die für den Betrieb unnötigen globalen npm/Corepack/Yarn-Pakete. Mehrere Imagebefunde betrafen ausschließlich deren gebündelte Abhängigkeiten, nicht den App-Lockfile-Graphen.

### Wichtige verbleibende Scannergrenze: OpenSSL in Node

`node:24-alpine` lieferte bei der Prüfung Node **24.20.0**, dessen Binary zusätzlich **OpenSSL 3.5.7 statisch** enthält. `apk upgrade` repariert die separaten Alpine-Bibliotheken, ersetzt aber diese eingebettete Kopie nicht. Der Trivy-Paketscan erfasst diesen Unterschied nicht vollständig. **„0 Meldungen“ bedeutet deshalb nicht „alle eingebetteten Bibliotheken nachweislich CVE-frei“.**

Beispiel: [CVE-2026-14456, Herstelleradvisory](https://openssl-library.org/news/secadv/20260813.txt) betrifft den OpenSSL-QUIC-Server. Trivy verwendete „High“, der Hersteller „Low“. Podsi betreibt keinen QUIC-Listener und verwendet im geprüften Code auch keine CMP-/CMS-, DTLS- oder Raw-Public-Key-Konfiguration. Ein ausnutzbarer Pfad für diese spezifischen Befunde wurde hier nicht nachgewiesen. Die gebündelte OpenSSL-Version muss dennoch bei kommenden Node-24-Updates erneut geprüft werden. Es wurde weder ein eigener Kryptobuild eingeführt noch die Anwendung auf eine ältere Node-Version zurückgestuft, um einen Scanner zufriedenzustellen.

## Verifikation

- **46 Servertests**: Feed-/SSRF-Grenzen, Streamlimits, Migrationen, Cursor, Validierung, Idempotenz, Statistiken, Werbeschnitt/Retry/Veröffentlichung, echte ffmpeg-/ffprobe-Aufrufe und HTTP-Range-Auslieferung.
- **6 Webtests**: HTML-Sanitizing und Player-Regressionsfälle; zusätzlich TypeScript- und Vite-Produktionsbuild.
- **5 Android-Unit-Tests**: Merge-/ACK-/Reset-Regeln der DAO-Transaktionsmethoden, einschließlich Zeitoffsets. Kein Ersatz für echte Room-/Geräte-Instrumentierung; die Room-Generierung wird durch den Releasebuild geprüft.
- `./gradlew assembleRelease testReleaseUnitTest` erfolgreich. APK: `android/app/build/outputs/apk/release/app-release.apk`.
- Docker-Produktionsbuild unter Node 24 erfolgreich; Servertests zusätzlich im Produktionsimage ausgeführt. HTTP-Healthcheck und SPA-Auslieferung innerhalb des Containers: 200.
- Host-Port-Smoke-Test in der lokalen rootless-Docker-Umgebung scheiterte an der Erreichbarkeit des veröffentlichten Loopback-Ports. Containerinterne HTTP-Tests sind erfolgreich; die produktive Proxy-/Netzwerkkette wurde nicht verändert oder als getestet ausgegeben.
- `docker compose config --quiet` für beide Compose-Dateien und `git diff --check` erfolgreich.
- Kein Android-Gerät laut `adb devices` verbunden; deshalb keine Installation.

Reproduzierbare lokale Checks:

```sh
(cd server && npm ci && npm test && npm audit)
(cd client && npm ci && npm test && npm run build && npm audit)
(cd android && ./gradlew assembleRelease testReleaseUnitTest)
docker build --pull -f server/Dockerfile -t podsi-audit:local .
```

## Offen / bewusst nicht automatisch geändert

1. **Authentifizierung:** zurückgestellt wie beauftragt. API-Einstellungen enthalten weiterhin Schlüssel, und Schreibfunktionen vertrauen dem vorgeschalteten Netzschutz. CORS ist kein Zugriffsschutz.
2. **Meilisearch-Architektur:** Der Server hält einen Meilisearch-Index aktuell, beantwortet die eigentliche Episodensuche aber aus einem eigenen In-Memory-Index. Das kostet doppelte Arbeit. Eine Entfernung des Dienstes oder Umstellung der Suchsemantik samt bestehendem Index/Volume ist eine gesonderte Architekturentscheidung. Das separate Meilisearch-1.13-Image wurde nicht aktualisiert oder gescannt; ein Versionssprung benötigt Prüfung des Datenformats/Upgradewegs.
3. **Android-Distribution:** Releases bleiben mit dem bisherigen Debug-Schlüssel signiert. Ein produktiver Schlüsselwechsel erfordert eine abgestimmte Keystore-/Installationsstrategie. Kein ungefragter Schlüsselaustausch.
4. **Android-Grundmodernisierung:** compile/target SDK 34, Kotlin 1.9 und AGP 8.2 sind weiterhin alt. Ein abgestimmtes SDK-/Kotlin-/Compose-/AGP-Upgrade ist nicht durch einen isolierten Versionsaustausch ersetzbar. Der Sicherheitscheck oben umfasst den aufgelösten Laufzeitgraphen, nicht sämtliche Buildtool-Interna.
5. **Vollständiger Offline-Mutationssync:** Hörfortschritt hat weiterhin Dirty-Upload; Reset/Listen-/Abonnementmutationen benötigen eine Verbindung. Die ungenutzte Outbox-Tabelle wurde nicht destruktiv aus vorhandenen Datenbanken entfernt. Web-Fortschrittsfehler werden behandelt, aber nicht dauerhaft für Offline-Replay gespeichert.
6. **Cache-/Speicherpolitik:** Artwork-Caches und behaltene fehlgeschlagene/Debug-KI-Arbeitsverzeichnisse haben keine globale Disk-Quota. Auch Sync-Tombstones und deduplizierte Mutation-ACKs werden nicht altersbasiert gelöscht. Eine Aufräumstrategie muss mit Offline-Dauer und Wiederholbarkeit abgestimmt werden; keine pauschale Datenlöschung.
7. **Historische Statistiken:** Entfernte Feed-Episoden löschen weiterhin zugehörige Aktivitätsdaten. Eine dauerhafte Hörhistorie unabhängig vom Feed benötigt ein anderes Datenmodell. Positions-Fallbacks für alte Statistiken bleiben Schätzungen.
8. **Containerbenutzer:** Der App-Prozess bleibt beim bisherigen Benutzer, um vorhandene Volume-Berechtigungen nicht ungefragt zu brechen. Non-root-Härtung erfordert eine abgestimmte Eigentümermigration.
9. **Nicht geprüft:** produktive Datenmigration auf einer Kopie der echten Datenbank, Geräte-/Bluetooth-/Android-Auto-Verhalten, Browser-Audiowiedergabe mit realen Medien, Werbeerkennungsqualität beim tatsächlichen KI-Anbieter und alle Varianten privater Feeds. Kein vollständiger Penetrationstest oder formaler Sicherheitsnachweis.

## Deployment

Nicht durchgeführt. Vor einem Deployment das gesamte Datenvolume einschließlich Audiodateien sichern. Server und Android sollten gemeinsam aktualisiert werden, damit der neue Cursorpfad verwendet wird. Ältere Android-Clients bleiben kompatibel, nutzen aber weiterhin den alten Offset-Pfad. Die Release-Signatur wurde nicht geändert.

Für `fabisserver:/home/fabi/podsi` sind nach Bestätigung die Compose-Datei, `server/Dockerfile`, Serverquellen/TS-Konfiguration/Package-Dateien sowie Webclientquellen, Public-Dateien und Build-/Package-Konfiguration relevant. Keine lokalen `node_modules`, Datenbanken, Gradle-Caches oder SDK-Konfiguration übertragen.
