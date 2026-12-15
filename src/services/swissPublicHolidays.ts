import { addDays, getWeekMonday } from "@/services/holidayService";
import { easterSunday } from "@/services/publicHolidayService";
import type { Canton, SwissArea } from "@/types/region";

// SECO, Feiertage Schweiz, Art. 20a ArG. Sources and scope in docs/work-countries.md.
// Every canton shares New Year, Ascension, National Day and Christmas.
// Keys here cover the additional holidays. Local variations are applied below.
const additions = {
  "CH-AG": ["goodFriday"],
  "CH-AI": ["goodFriday", "easterMonday", "whitMonday", "corpusChristi"],
  "CH-AR": ["goodFriday", "easterMonday", "whitMonday"],
  "CH-BE": ["berchtold", "goodFriday", "easterMonday", "whitMonday", "stephen"],
  "CH-BL": ["goodFriday", "easterMonday", "labour", "whitMonday", "stephen"],
  "CH-BS": ["goodFriday", "easterMonday", "labour", "whitMonday", "stephen"],
  "CH-FR": ["goodFriday"],
  "CH-GE": ["goodFriday", "easterMonday", "whitMonday", "genevaFast", "restoration"],
  "CH-GL": ["naefels", "goodFriday", "easterMonday", "allSaints", "stephen"],
  "CH-GR": ["goodFriday", "easterMonday", "whitMonday", "stephen"],
  "CH-JU": ["goodFriday", "easterMonday", "labour", "whitMonday", "corpusChristi"],
  "CH-LU": ["goodFriday", "corpusChristi", "assumption", "allSaints", "stephen"],
  "CH-NE": ["republic", "goodFriday", "labour"],
  "CH-NW": ["goodFriday", "corpusChristi", "assumption", "allSaints", "immaculate"],
  "CH-OW": ["goodFriday", "corpusChristi", "assumption", "allSaints", "immaculate"],
  "CH-SG": ["goodFriday", "easterMonday", "whitMonday", "allSaints", "stephen"],
  "CH-SH": ["goodFriday", "easterMonday", "labour", "whitMonday", "stephen"],
  "CH-SO": ["goodFriday", "labour"],
  "CH-SZ": ["joseph", "goodFriday", "corpusChristi", "assumption", "allSaints"],
  "CH-TG": ["berchtold", "goodFriday", "easterMonday", "whitMonday", "stephen"],
  "CH-TI": ["epiphany", "easterMonday", "assumption", "allSaints", "stephen"],
  "CH-UR": ["goodFriday", "corpusChristi", "assumption", "allSaints", "immaculate"],
  "CH-VD": ["berchtold", "goodFriday", "easterMonday", "whitMonday", "federalFast"],
  "CH-VS": ["joseph", "corpusChristi", "assumption", "allSaints", "immaculate"],
  "CH-ZG": ["goodFriday", "corpusChristi", "assumption", "allSaints", "immaculate"],
  "CH-ZH": ["goodFriday", "easterMonday", "labour", "whitMonday", "stephen"],
} satisfies Record<Canton, Key[]>;

const localAdditions = {
  "CH-AG-aarau": ["berchtold", "easterMonday", "whitMonday", "stephen"],
  "CH-AG-baden": ["easterMonday", "whitMonday", "corpusChristi", "stephen"],
  "CH-AG-bremgarten": ["corpusChristi", "assumption", "allSaints", "stephen"],
  "CH-AG-muri": ["corpusChristi", "assumption", "allSaints", "immaculate"],
  "CH-AG-rheinfelden-west": ["corpusChristi", "assumption", "allSaints", "immaculate"],
  "CH-AG-rheinfelden": ["easterMonday", "whitMonday", "allSaints", "stephen"],
  "CH-AG-zurzach": ["berchtold", "corpusChristi", "allSaints", "stephen"],
  "CH-FR-catholic": ["corpusChristi", "assumption", "allSaints", "immaculate"],
  "CH-FR-reformed": ["berchtold", "easterMonday", "whitMonday", "stephen"],
  "CH-NE-landeron": ["corpusChristi"],
  "CH-NE-other": [],
  "CH-SO-bucheggberg": [],
  "CH-SO-other": ["corpusChristi", "assumption", "allSaints"],
} satisfies Record<SwissArea, Key[]>;

type Key = keyof ReturnType<typeof annualDates>;
function annualDates(year: number) {
  const easter = easterSunday(year);
  const firstSunday = addDays(getWeekMonday(year + "-09-01"), 6);
  // The week containing 4 April always contains the first Thursday of April.
  const thursday = addDays(getWeekMonday(year + "-04-04"), 3);
  const naefels = thursday === addDays(easter, -3) ? addDays(thursday, 7) : thursday;
  return {
    newYear: [year + "-01-01", "Neujahr"],
    berchtold: [year + "-01-02", "Berchtoldstag"],
    epiphany: [year + "-01-06", "Dreikönigstag"],
    republic: [year + "-03-01", "Gründung der Republik"],
    joseph: [year + "-03-19", "Josefstag"],
    naefels: [naefels, "Näfelser Fahrt"],
    goodFriday: [addDays(easter, -2), "Karfreitag"],
    easterMonday: [addDays(easter, 1), "Ostermontag"],
    labour: [year + "-05-01", "Tag der Arbeit"],
    ascension: [addDays(easter, 39), "Auffahrt"],
    whitMonday: [addDays(easter, 50), "Pfingstmontag"],
    corpusChristi: [addDays(easter, 60), "Fronleichnam"],
    national: [year + "-08-01", "Bundesfeiertag"],
    assumption: [year + "-08-15", "Mariä Himmelfahrt"],
    genevaFast: [addDays(firstSunday, 4), "Genfer Bettag"],
    federalFast: [addDays(firstSunday, 2 * 7 + 1), "Bettagsmontag"],
    allSaints: [year + "-11-01", "Allerheiligen"],
    immaculate: [year + "-12-08", "Mariä Empfängnis"],
    christmas: [year + "-12-25", "Weihnachten"],
    stephen: [year + "-12-26", "Stephanstag"],
    restoration: [year + "-12-31", "Wiederherstellung der Republik"],
  } as const;
}

export function swissPublicHolidays(year: number, canton: Canton, area?: SwissArea) {
  const dates = annualDates(year);
  const keys: Key[] = ["newYear", "ascension", "national", "christmas", ...additions[canton]];
  if (area?.startsWith(canton + "-")) keys.push(...localAdditions[area]);
  if (canton === "CH-NE") {
    for (const key of ["berchtold", "stephen"] as const) {
      if (getWeekMonday(dates[key][0]) === dates[key][0]) keys.push(key);
    }
  }
  if (canton === "CH-AI" || canton === "CH-AR") {
    const christmas = dates.christmas[0];
    const monday = getWeekMonday(christmas);
    if (christmas !== monday && christmas !== addDays(monday, 4)) keys.push("stephen");
  }
  return keys.map((key) => ({
    date: dates[key][0], name: dates[key][1], half: canton === "CH-SO" && key === "labour",
  }));
}
