import type { SupabaseClient } from "@supabase/supabase-js";
import { getHolidayDatesInRange } from "@/repos/holidayRepo";
import { isCanton, swissRulesSchema } from "@/types/region";
import { swissCalendar, type WorkCalendar } from "@/services/swissCalendar";

/** German employee regions are individual. A Swiss team shares one canton. */
export async function resolveEmployeeRegion(
  db: SupabaseClient, tenantId: string, requested: string | null,
) {
  const { data: tenant, error } = await db.from("tenants").select("bundesland").eq("id", tenantId).single();
  if (error || !tenant) throw new Error("Firmenprofil fehlt.");
  const region = isCanton(tenant.bundesland) ? requested ?? tenant.bundesland : requested;
  if ((isCanton(tenant.bundesland) || isCanton(region)) && region !== tenant.bundesland) {
    return { valid: false as const };
  }
  return { valid: true as const, region: region as string | null };
}

/** Use the authenticated tenant's calendar exclusively. Never include DE 'all' days in CH. */
export async function getSwissRules(db: SupabaseClient, tenantId: string) {
  const { data, error } = await db.from("tenants").select("swiss_rules")
    .eq("id", tenantId).single();
  if (error || !data) throw new Error("Feiertage konnten nicht geladen werden.");
  return swissRulesSchema.parse(data.swiss_rules);
}

export async function getWorkCalendar(
  db: SupabaseClient, tenantId: string, region: string, from: string, to: string,
): Promise<WorkCalendar> {
  if (isCanton(region)) return swissCalendar(region, await getSwissRules(db, tenantId), from, to);
  return getHolidayDatesInRange(db, region, from, to);
}
