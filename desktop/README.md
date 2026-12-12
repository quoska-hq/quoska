# Quoska Desktop

Die Stempeluhr läuft mit Tauri 2, React und TypeScript auf Windows, macOS und Linux.
Beim ersten Verbinden öffnet sie den Standardbrowser. Zwei getrennte Schalter
regeln, ob Quoska bei der Anmeldung am Computer öffnet und ob sie beim
Verbinden und bei einem neuen App-Start einstempelt. Beide sind für neue
Verbindungen vorausgewählt und später in den Einstellungen änderbar.
Vorhandene Verbindungen ohne gespeicherte Wahl fragen einmal nach. Die
Einstellung gilt für die jeweilige Verbindung auf diesem Gerät.

Die automatische Stempelung erfolgt nur nach einer erfolgreichen Abfrage
einer freien Stempeluhr. Eine laufende Buchung, Pause oder offene Rückfrage
hat Vorrang. Beim Anmelden wartet die App bis zu zwei Minuten auf das Netz.
Sie übernimmt die Serverzeit der tatsächlichen Buchung. Eine unbestätigte
Stempelung wird nur durch eine Statusabfrage geprüft. Manuelle Aktionen
beenden das Warten. Beim Anzeigen eines vorhandenen Fensters und beim
direkten Neustart nach einem Update bleibt die Stempeluhr unverändert.

Beim automatischen Start über die Systemanmeldung zeigt Quoska unten
rechts für acht Sekunden eine Bestätigung mit der Startzeit. Der Hinweis
unterscheidet eine neue Stempelung von einer bereits laufenden Buchung.
Ein Klick öffnet die vollständige Stempeluhr. Das Schließen des Hinweises
hat keinen Einfluss auf die Buchung. Bei einer offenen Rückfrage, Pause,
fehlender Verbindung oder ausstehender Auswahl erscheint das normale Fenster.
Falls das System die Position selbst verwaltet, etwa unter Wayland, kann der
Ort abweichen. Ein manueller Start öffnet die Stempeluhr wie gewohnt.

Das kleine Quoska-Symbol im Infobereich von Windows, in der Menüleiste von
macOS oder im Linux-Panel zeigt den aktuellen Status. Grün mit Dreieck
bedeutet Arbeitszeit, Orange mit zwei Balken Pause, Violett mit
Ausrufezeichen eine Rückfrage und Rot mit Kreuz einen unbekannten Status
bei fehlender Verbindung. Ohne aktive Buchung bleibt das Symbol unverändert.
Im Menü steht der Status zusätzlich als Text. Änderungen von einem anderen
Gerät erscheinen beim Fokussieren oder beim nächsten Abgleich im Minutentakt.

Das Schließen des Fensters mit × lässt die App mit dem kleinen Symbol
weiterlaufen. Unter Windows öffnet ein Klick darauf die Stempeluhr, ein
Rechtsklick das Menü mit „Quoska beenden“. Falls Windows das Symbol
ausblendet, auf den Pfeil neben der Uhr klicken und Quoska in den
sichtbaren Bereich ziehen. Unter Linux hängt die Anzeige vom Desktop ab.

## Lokal starten

1. Im Projektstamm den [lokalen Quoska-Server](../README.md#schnellstart)
   einschließlich Migration `048_onboarding_outcomes.sql` starten. Bei einer bestehenden
   **lokalen** Supabase-Instanz die fehlenden Migrationen mit
   `npx supabase migration up --local` einspielen.
2. Node.js 24+, Rust stable und die
   [Tauri-Systemabhängigkeiten](https://v2.tauri.app/start/prerequisites/) installieren.
   Unter Linux werden WebKitGTK 4.1, GTK 3, AppIndicator, OpenSSL, D-Bus und ein
   entsperrter Secret Service benötigt. Unter Windows wird WebView2 verwendet.
3. Im Verzeichnis `desktop` die folgenden Befehle ausführen.

```sh
npm ci
npm run tauri dev
```

Der Server ist standardmäßig unter `http://localhost:3000` erreichbar.
Das Adressfeld lässt sich über `VITE_QUOSKA_URL` vorbelegen. Für eine eigene
Instanz die HTTPS-Adresse ohne Pfad angeben. Unverschlüsseltes HTTP wird nur
für Loopback-Adressen zugelassen. Der lokale Client benötigt die zugehörige
Serverversion. Das Ausführen der App aktualisiert keinen Server.

Im Entwicklungsmodus beide Startoptionen abwählen. Für dauerhaften Autostart zuerst
die App installieren oder das AppImage an seinen endgültigen Platz verschieben.
Bei verfügbarem Infobereich minimiert das Schließen unter Windows das
Fenster, damit der Zeitstatus sichtbar bleibt. Auf den anderen Plattformen
blendet es das Fenster aus.
Erneutes Starten zeigt das vorhandene Fenster. Am Quoska-Symbol lässt sich die
App ganz beenden. Unter Linux hängt die Anzeige vom Desktop ab.

## Verhalten bei Unterbrechungen

- Das Rust-Programm fragt den Server im Minutentakt und beim Öffnen ab. Nur
  für eine laufende Buchung speichert die Datenbank den letzten Kontakt. Pro
  Person zählt die letzte Verbindung aller verbundenen Desktop-Clients. Es
  werden weder Tastatureingaben noch Mausaktivität oder besuchte Seiten erfasst.
- Unter 15 Minuten läuft die Uhr ohne Nachfrage weiter. Ab 15 Minuten bleibt
  der letzte Kontakt erhalten. Die nächste Verbindung öffnet die Rückfrage.
  Auch nach einem weiteren Neustart bleibt sie offen. Ausschalten, Standby,
  manuelles Beenden und Netzverlust sind für den Server nicht unterscheidbar.
- Wer weitergearbeitet hat, kann die ganze Zeit zählen lassen. Wer aufgehört
  hat, kann den letzten Serverkontakt als Arbeitsende übernehmen. Die App sendet
  nur die Entscheidungs-ID und die Auswahl. Der Server prüft die Buchung und
  protokolliert das Ende mitsamt eventuellen Mindestpausen atomar.
- Pausen und bereits beendete oder geänderte Buchungen werden nicht rückwirkend
  geschlossen. Eine andere Endzeit lässt sich über die bestehende
  Korrekturfunktion im Web bearbeiten. Buchungen ohne Verbindung werden nicht
  in eine Warteschlange aufgenommen.
- Die Freigabe verwendet einen einmaligen Code mit PKCE und einen temporären
  Rückkanal auf 127.0.0.1. Der Zugang liegt im Passwortspeicher des Betriebssystems.
  In Quoska unter Einstellungen → Browser-Erweiterungen und Desktop lässt sich
  jedes Gerät separat widerrufen.

## Tests und lokale Pakete

Im Verzeichnis `desktop` auf der jeweiligen Zielplattform ausführen.

```sh
npx playwright install chromium webkit firefox
npm test
cargo test --locked --manifest-path src-tauri/Cargo.toml
npm run tauri build
```

Die Pakete liegen unter `src-tauri/target/release/bundle/`. Windows erzeugt
NSIS und MSI, macOS eine App und ein DMG, Linux DEB, RPM und AppImage.
Einzelne Formate lassen sich z. B. mit `npm run tauri build -- --bundles nsis`
auswählen. Ein normaler Build enthält keinen Update-Endpunkt.

Für die Serverintegration im Projektstamm mit einer **isolierten lokalen
Testdatenbank** die Tests `tests/api/desktop.test.ts`,
`tests/integration/desktop-contacts.sql` (psql mit ON_ERROR_STOP) und
`tests/e2e/desktop.spec.ts` ausführen. Die Playwright-Tests im Desktop-Ordner
simulieren die native Schnittstelle. Der E2E-Test im Projektstamm nutzt die
echte API einschließlich Anmeldung, Stempeln, Unterbrechung und Widerruf.

### Abnahme auf jedem Betriebssystem

1. Mit einem Testkonto verbinden und beide Startoptionen getrennt prüfen.
   Bei aktivierter Automatik genau einmal einstempeln. Nach manuellem
   Ausstempeln das Fenster erneut öffnen. Die Uhr muss aus bleiben.
   Bei deaktivierter Automatik bleibt eine freie Stempeluhr aus.
   Unter Windows zeigt das kleine Symbol neben der Uhr den Status auch
   nach Schließen mit ×. Der große Fensterbutton verschwindet. Linksklick,
   Rechtsklick und vollständiges Beenden über das Menü prüfen.
2. Mit Autostart am System anmelden. Bei bestätigter Stempelung muss
   die Anzeige über der Taskleiste erscheinen und nach acht Sekunden
   verschwinden. Bei einer schon laufenden Zeit muss sie deren ursprüngliche
   Startzeit zeigen. Ein Klick öffnet die Uhr ohne weitere Buchung.
3. Einstempeln, Projekt wechseln, Pause starten und fortsetzen. Status im
   Web vergleichen. Bei geschlossenem Fenster nach zwei Minuten erneut öffnen.
4. Während der Buchung kurz neu starten. Anschließend länger als 15 Minuten
   ausschalten. Die Rückfrage erst beim zweiten Start beantworten und beide
   Optionen in getrennten Buchungen prüfen.
5. Eine offene Rückfrage im Web durch Ausstempeln überholen. Die alte
   Entscheidung darf keinen anderen Eintrag verändern. Gerätezugriff im Web
   widerrufen und erneut öffnen.

## Signierte Desktop-Updates

Die App sucht beim Öffnen und bei laufendem Fenster alle zwölf Stunden nach
einer neueren Version. In den Einstellungen lässt sich der automatische
Download abschalten. Zum Installieren ist immer ein Klick erforderlich.
Bei aktiver Buchung, Pause oder offener Rückfrage wartet Quoska. Bei verbundenen
Geräten prüft die App dazu unmittelbar vor der Installation den Serverstatus.
Tauri verifiziert die Signatur und die darin enthaltene Version beim Download
und vor der Installation. Ein bereits geladenes Paket wird erneut geprüft und
kann nach dem nächsten Start wiederverwendet werden. DEB und RPM werden
über den Paketmanager aktualisiert.

### Lokale Pakete vorbereiten

Server und Client benötigen für die Vorschau dieselbe Basisadresse ohne
abschließenden Schrägstrich. Der Server liest das Paketverzeichnis zur
Laufzeit. Ein Schlüssel wird nur auf dem Build-Rechner benötigt.

```sh
export QUOSKA_RELEASE_DIR="$HOME/.local/share/quoska-test/releases"
export QUOSKA_RELEASE_URL=http://127.0.0.1:3000
```

1. Im Verzeichnis `desktop` einmalig mit `npx tauri signer generate -w /sicherer/pfad/test.key`
   ein Testschlüsselpaar außerhalb von Repository und Paketverzeichnis anlegen.
   Den privaten Schlüssel und sein Passwort getrennt sichern. Die Datei
   `test.key.pub` liegt neben dem Schlüssel. Mit `QUOSKA_SIGNING_PUBLIC_KEY`
   lässt sich ein anderer Pfad für den öffentlichen Schlüssel festlegen.
2. Für den Build `TAURI_SIGNING_PRIVATE_KEY` auf den absoluten Dateipfad des
   privaten Schlüssels setzen. Das Passwort über die geschützte Umgebung
   `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` bereitstellen. Auf jedem Zielsystem
   `npm run release -- 0.1.3` ausführen. Für beide Mac-Architekturen jeweils
   den passenden Rust-Targetnamen als weiteres Argument übergeben. Die
   Versionsordner von getrennten Builds in einem Verzeichnis zusammenführen.
3. Pakete testen. Auf dem Mac prüft `bash scripts/check-macos.sh /pfad/Quoska.dmg`
   das Image, die Signatur und den Prozessstart einer temporären Kopie.
   Für signierte Auslieferungen prüft `--distribution` zusätzlich Gatekeeper
   und das angeheftete Notarisierungsticket. Das ersetzt keine Sichtprüfung.
4. Erst danach im gewünschten lokalen Paketverzeichnis mit
   `npm run release:select -- 0.1.3` die Version auswählen. Das Skript
   kontrolliert die Paketliste und die Versionsangabe der Signatur und ersetzt
   `current.txt` atomar. Es lädt keine Dateien hoch. Der Webserver liefert
   die Auswahl unter `/download` und `/api/desktop/update` aus. Ein zuvor
   unterstütztes System muss bei der nächsten Auswahl wieder enthalten sein.
5. Mit einer älteren updatefähigen App den automatischen Download und den
   Neustart nach Bestätigung prüfen. Ein älterer Client ohne integrierten
   Updater braucht einmalig das neue Installationspaket. Ein Rollback für
   bereits aktualisierte Clients erfolgt über einen korrigierten Build mit
   höherer Version.

### Verteilung und Herkunft

Der native Workflow prüft Windows x64, Linux x64 und beide Mac-Architekturen
auf getrennten Rechnern. Die Windows-EXE hat noch keine Authenticode-Signatur.
macOS verwendet ohne Developer ID eine Ad-hoc-Signatur. Beide Betriebssysteme
können die Installation blockieren. In diesem Fall bleibt der Browser nutzbar.
Die Starttests bilden keine Quarantäne nach einem Browser-Download nach.

Für HTTPS-Builds in CI nur `QUOSKA_SIGNING_PUBLIC_KEY=release.pub` setzen.
Die Tests auf `ci/desktop-native` speichern keine Installer. Der Branch
`release/desktop-candidate` stellt getestete Pakete für einen Tag als
Build-Artefakte bereit. Vor dem Signieren Revision, Teststatus und die
SHA-256-Werte aus dem Buildprotokoll mit den heruntergeladenen Dateien
vergleichen. Die acht Dateien in einem Versionsordner zusammenführen.
Den privaten Schlüssel und das Passwort ausschließlich lokal setzen.
`node scripts/select-release.mjs 0.1.3 --sign-only` signiert die Pakete.
`npm run release:select -- 0.1.3` prüft die Signaturen und wechselt erst
nach erfolgreicher Prüfung aller Pakete die lokale Auswahl. Die
Herausgebersignatur des Betriebssystems ist von der Update-Signatur unabhängig.

Für die Verteilung eine HTTPS-Adresse und ein dauerhaftes
Signaturschlüsselpaar verwenden. Die URL und der öffentliche Schlüssel sind
im Client fest verankert. Ein Wechsel der Konto-Adresse ändert sie nicht.
Nur die explizite lokale Testadresse 127.0.0.1 darf HTTP verwenden.

## Einrichtung und Downloadstatistik

Die Website ermittelt die passende Datei im Browser aus dem aktiven Katalog.
Windows x64 erhält die EXE, Linux x64 das AppImage. Auf dem Mac entscheidet
die gemeldete Architektur. Fehlt diese Angabe, stehen bei zwei verfügbaren
DMGs beide Chips zur Auswahl. Die Angabe „Intel“ im Browsernamen reicht
dafür nicht aus. Alle Pakete bleiben unter `/download#versionen` zugänglich.

Die Empfehlung folgt erst nach dem Speichern der Einrichtung und nur bei
eigener Zeiterfassung. Ohne passendes Paket bleibt der bisherige Abschluss
erhalten. Eine angezeigte Empfehlung unterdrückt das einmalige Popup in
diesem Browserprofil. Der Download bleibt in der Seitenleiste erreichbar.

Bei aktivierter Website-Analyse sehen freigeschaltete Betreiberkonten unter
`/app/site-analytics?days=30#desktop` die Tageszähler für 7, 30 oder 90 Tage.
Der erste Download-Klick in der Einrichtung zählt für die Klickrate.
Erneute Downloads können die Anzahl der vom Server vollständig gelesenen
Dateien erhöhen. Der Updater verwendet Links ohne Herkunft und zählt dabei
nicht mit. Erfolgreicher Tokenaustausch und Einstempeln über die App werden
getrennt erfasst. Verbindungen und Buchungen sind wiederholbare Aktionen.
Die Zähler enthalten keine Kennung zum Verknüpfen der einzelnen Schritte
oder zum Ermitteln eindeutiger Installationen.
