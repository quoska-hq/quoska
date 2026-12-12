import type { ProductData, ProductOverview } from "@/types/product-analytics";

const day = 86_400_000;

export function onboardingOutcomes(
  rows: ProductData["onboarding"],
  tenantIds: Set<string>,
  now: string,
): ProductOverview["onboarding"] {
  const end = Date.parse(now);
  const recent = (rows ?? []).filter((row) => {
    const age = end - Date.parse(row.started_at);
    return tenantIds.has(row.id) && age >= 0 && age < 30 * day;
  });
  const metric = (field: "clocked" | "invited" | "connected" | "returned", days: number) => {
    const eligible = recent.filter((row) =>
      row.self_tracking === (field !== "invited") && end - Date.parse(row.started_at) >= days * day);
    return { count: eligible.filter((row) => row[field]).length, eligible: eligible.length };
  };
  return {
    setups: recent.length,
    clocked: metric("clocked", 1),
    invited: metric("invited", 1),
    connected: metric("connected", 7),
    returned: metric("returned", 14),
  };
}
