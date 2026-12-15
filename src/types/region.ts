import { z } from "zod";
import { BUNDESLAENDER, getBundeslandLabel, type Bundesland } from "@/types/tenant";

export const CANTONS = {
  "CH-AG": "Aargau", "CH-AR": "Appenzell Ausserrhoden", "CH-AI": "Appenzell Innerrhoden",
  "CH-BL": "Basel-Landschaft", "CH-BS": "Basel-Stadt", "CH-BE": "Bern", "CH-FR": "Freiburg",
  "CH-GE": "Genf", "CH-GL": "Glarus", "CH-GR": "Graubünden", "CH-JU": "Jura",
  "CH-LU": "Luzern", "CH-NE": "Neuenburg", "CH-NW": "Nidwalden", "CH-OW": "Obwalden",
  "CH-SH": "Schaffhausen", "CH-SZ": "Schwyz", "CH-SO": "Solothurn", "CH-SG": "St. Gallen",
  "CH-TI": "Tessin", "CH-TG": "Thurgau", "CH-UR": "Uri", "CH-VD": "Waadt",
  "CH-VS": "Wallis", "CH-ZG": "Zug", "CH-ZH": "Zürich",
} as const;

export type Canton = keyof typeof CANTONS;
export type Country = "DE" | "CH";
export function isCanton(region: string | null | undefined): region is Canton {
  return !!region && Object.hasOwn(CANTONS, region);
}
export function regionLabel(region: string | null | undefined) {
  return isCanton(region) ? CANTONS[region] : getBundeslandLabel(region);
}
export const regionSchema = z.string().refine(
  (region) => isCanton(region) || BUNDESLAENDER.includes(region as Bundesland),
  "Bitte wähle eine gültige Region.",
);

// Only cantons where the place of work changes the calendar need a second choice.
export const swissAreas = {
  "CH-AG-aarau": "Aarau, Brugg, Kulm, Lenzburg, Zofingen und Bergdietikon",
  "CH-AG-baden": "Baden ohne Bergdietikon",
  "CH-AG-bremgarten": "Bremgarten",
  "CH-AG-muri": "Laufenburg und Muri",
  "CH-AG-rheinfelden-west": "Hellikon, Mumpf, Obermumpf, Schupfart, Stein und Wegenstetten",
  "CH-AG-rheinfelden": "Übrige Gemeinden im Bezirk Rheinfelden",
  "CH-AG-zurzach": "Zurzach",
  "CH-FR-catholic": "Überwiegend katholische Gemeinde",
  "CH-FR-reformed": "Überwiegend reformierte Gemeinde",
  "CH-NE-landeron": "Le Landeron",
  "CH-NE-other": "Übrige Gemeinden",
  "CH-SO-bucheggberg": "Bezirk Bucheggberg",
  "CH-SO-other": "Übrige Bezirke",
} as const;
export type SwissArea = keyof typeof swissAreas;
export const swissRulesSchema = z.object({
  // eslint-disable-next-line @quoska/legal/enforce-max-working-hours -- Swiss ArG Art. 9 has two categories.
  weeklyLimit: z.union([z.literal(45), z.literal(50)]).default(45),
  flexitime: z.boolean().default(false),
  area: z.enum(Object.keys(swissAreas) as [SwissArea, ...SwissArea[]]).optional(),
  // Check size before Zod 3 visits each entry and builds per-day errors.
  days: z.preprocess(
    (days) => Array.isArray(days) && days.length > 500 ? null : days,
    z.array(z.object({
      date: z.string().date().regex(/^[1-9]/),
      name: z.string().trim().min(1).max(80),
      kind: z.enum(["statutory", "full", "half"]),
    }).strict()),
  ).default([]),
}).strict().refine(({ days }) => new Set(days.map((day) => day.date)).size === days.length,
  "Jedes Datum kann nur einmal eingetragen werden.");
export type SwissRules = z.infer<typeof swissRulesSchema>;
export const defaultSwissRules: SwissRules = { weeklyLimit: 45, flexitime: false, days: [] };
