# Country settings for time tracking

Apply migration `049_country_calendar.sql` before updating the app. Existing
companies keep Germany and their current settings. Select the country and
region during setup. A later change of country or Swiss canton requires a
migration of existing records and balances.

German companies retain their employee-specific federal states. A Swiss
company uses one canton and one calendar for its team. Admins can update
local holidays and working time settings under **Schweiz · Feiertage und
Arbeitszeit**.

## Swiss calendar

The calendar uses the [SECO list of holidays treated like Sundays](https://www.seco.admin.ch/dam/de/sd-web/x5LtHPJdNis5/Anhang-Feiertage-Schweiz-Auszug-ArG-ArGV1-5-SECO-SB-2024-DE.pdf)
dated 12.12.2024. The rules repeat each year. Review them when local laws
change and before using them for historical imports. For Aargau, Freiburg,
Neuenburg and Solothurn select the local area to include district or
municipality rules. Leaving it blank includes only canton-wide dates.
See also the [Aargau rules](https://gesetzessammlungen.ag.ch/api/de/versions/3473/pdf_file),
[Solothurn labour inspectorate](https://so.ch/verwaltung/volkswirtschaftsdepartement/amt-fuer-wirtschaft-und-arbeit/arbeitsbedingungen/arbeitsinspektorat/feiertage/),
[Neuenburg calendar](https://www.ne.ch/themes/economie-et-emploi/jours-feries-officiels)
and [Glarus date rule](https://www.gl.ch/portrait/naefelser-fahrt.html/207).

[Zurich statutory holidays](https://www.zh.ch/de/wirtschaft-arbeit/arbeitsbedingungen/arbeitsssicherheit-gesundheitsschutz/arbeits-ruhezeiten/feiertage.html)
apply automatically. The editor offers selected [City of Zurich dates](https://www.stadt-zuerich.ch/de/politik-und-verwaltung/arbeiten-bei-der-stadt/gut-zu-wissen/ferien-urlaub/feiertage-betriebsferientage-bft.html)
for 2026 and 2027 as optional company days. Confirm the employer's actual
arrangements before adding these. Additional days apply only to the date
entered.

A half day halves each person's planned minutes, rounded to the nearest
minute. It consumes half a day of leave or sick time on a scheduled workday.
The model uses daily minutes and cannot determine overlap with a specific
morning or afternoon shift. Statutory holidays take precedence over custom
dates. Set the calendar before approving absences. Changes recalculate
targets at read time. Previously saved absence counts require separate review.

## Working time

Choose the applicable weekly limit of 45 or 50 hours. The schedule editor
still accepts contractual plans up to 10 hours per day and 48 hours per week.
The weekly balance compares actual work with scheduled time through today.
The separate Überzeit indicator compares work with the weekly limit,
reduced proportionally for statutory holidays on scheduled days.

The clock provides reminders for [breaks](https://www.seco.admin.ch/dam/de/sd-web/G5Osf8QBls5l/ArG-Artikel-15-SECO-AB-2022-DE.pdf),
rest, the daily span and Sunday or holiday work. The flexitime option uses
average planned daily hours for the break calculation. Check the applicable
[work and rest rules](https://www.seco.admin.ch/de/arbeits-und-ruhezeiten)
for the business. These indicators cover ordinary daytime work. Review
exceptions, overnight work, permits and compensatory rest individually.
In particular, when a public holiday is worked, the weekly reduction may
need to move to the week of the substitute day under
[Art. 23 ArGV 1](https://www.seco.admin.ch/dam/de/sd-web/Vk5CdWJls9Fa/ArGV1_art23_de.pdf).
The app cannot allocate substitute days automatically.

Swiss teams record actual breaks. The CSV lists recorded periods of at
least 15 minutes. A mismatch with recorded total minutes, including manual
or imported totals without start and end times, triggers a review flag.
The regular retention job keeps Swiss time entries for five full calendar
years following the record year. Review separate deletion workflows and
[record-keeping requirements](https://www.seco.admin.ch/dam/de/sd-web/KYcyETv05vIg/ArGV1_art73_de.pdf)
before rollout. No Swiss payroll processing is included.
