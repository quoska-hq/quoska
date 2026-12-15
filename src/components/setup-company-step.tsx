"use client";

import { CANTONS, defaultSwissRules, isCanton, regionLabel, type Country, type SwissRules } from "@/types/region";
import { SwissCalendarEditor } from "@/components/swiss-calendar-editor";
import type { z } from "zod";
import { useState } from "react";
import { PlannedTeamSizeField } from "@/components/planned-team-size";
import type { PlannedTeamSize } from "@/types/onboarding";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { BUNDESLAENDER, BUNDESLAND_LABELS } from "@/types/tenant";
import { setupCompanySchema, type SetupCompanyInput } from "@/types/setup";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Alert, AlertDescription } from "@/components/ui/alert";

interface CompanyStepProps {
  initialData: SetupCompanyInput;
  onSubmit: (data: SetupCompanyInput) => Promise<void>;
  onBack: () => void;
  loading: boolean;
  error: string | null;
}

export function CompanyStep({ initialData, onSubmit, onBack, loading, error }: CompanyStepProps) {
  const [plannedTeamSize, setPlannedTeamSize] = useState<PlannedTeamSize | null>(initialData.plannedTeamSize ?? null);
  const [country, setCountry] = useState<Country>(initialData.country ?? "DE");
  const [calendars, setCalendars] = useState<Record<string, SwissRules>>(() =>
    initialData.swissRules ? { [initialData.bundesland]: initialData.swissRules } : {},
  );
  const [regions, setRegions] = useState({
    DE: initialData.country === "CH" ? "" : initialData.bundesland,
    CH: initialData.country === "CH" ? initialData.bundesland : "CH-ZH",
  });
  const selectedBundesland = regions[country];
  const rules = calendars[selectedBundesland] ?? defaultSwissRules;

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors },
  } = useForm<z.input<typeof setupCompanySchema>, unknown, SetupCompanyInput>({
    resolver: zodResolver(setupCompanySchema),
    defaultValues: { ...initialData, swissRules: undefined },
  });

  function handleFormSubmit(data: SetupCompanyInput) {
    onSubmit({ ...data, country, plannedTeamSize, swissRules: country === "CH" ? rules : undefined });
  }

  return (
    <form onSubmit={handleSubmit(handleFormSubmit)} className="space-y-4">
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <div className="space-y-2">
        <Label htmlFor="companyName">Firmenname</Label>
        <Input
          id="companyName"
          {...register("companyName")}
          placeholder="Müller GmbH"
        />
        {errors.companyName && (
          <p className="text-xs text-destructive">
            {errors.companyName.message}
          </p>
        )}
      </div>

      <div className="space-y-2">
        <fieldset disabled={loading}>
          <legend className="mb-2 text-sm font-medium">Land</legend>
          <div className="grid grid-cols-2 gap-2">
            {(["DE", "CH"] as const).map((code) => (
              <label key={code} className="flex cursor-pointer items-center gap-2 rounded-md border p-3 text-sm has-checked:border-brand has-checked:bg-brand/5">
                <input type="radio" name="country" value={code} checked={country === code}
                  className="accent-brand" onChange={() => {
                    setCountry(code);
                    setValue("country", code);
                    setValue("bundesland", regions[code], { shouldValidate: !!regions[code] });
                  }} />
                {code === "DE" ? "Deutschland" : "Schweiz"}
              </label>
            ))}
          </div>
        </fieldset>
        <Label htmlFor="bundesland" className="mt-4">{country === "CH" ? "Kanton" : "Bundesland"}</Label>
        <Select value={selectedBundesland} onValueChange={(v) => {
          if (v === null) return;
          setRegions({ ...regions, [country]: v });
          setValue("bundesland", v ?? "", { shouldValidate: true });
        }}>
          <SelectTrigger id="bundesland" className="w-full">
            <SelectValue placeholder="Bitte wählen...">
              {regionLabel(selectedBundesland) || "Bitte wählen..."}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="">Bitte wählen...</SelectItem>
            {country === "CH" ? Object.entries(CANTONS).map(([code, label]) => (
              <SelectItem key={code} value={code}>{label}</SelectItem>
            )) : BUNDESLAENDER.map((bl) => (
              <SelectItem key={bl} value={bl}>
                {BUNDESLAND_LABELS[bl]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {isCanton(selectedBundesland)
          ? <SwissCalendarEditor key={selectedBundesland} canton={selectedBundesland} value={rules}
              onChange={(next) => setCalendars({ ...calendars, [selectedBundesland]: next })} />
          : country === "DE" && <p className="text-xs text-muted-foreground">Das Bundesland bestimmt, welche Feiertage für deine Firma gelten.</p>}
        {errors.bundesland && (
          <p className="text-xs text-destructive">
            {selectedBundesland ? errors.bundesland.message : country === "CH" ? "Kanton ist erforderlich" : "Bundesland ist erforderlich"}
          </p>
        )}
      </div>

      <PlannedTeamSizeField value={plannedTeamSize} onChange={setPlannedTeamSize} disabled={loading} />

      <div className="flex gap-2">
        <Button type="button" variant="outline" className="flex-1" onClick={onBack}>
          Zurück
        </Button>
        <Button type="submit" disabled={loading} className="flex-1">
          {loading ? "Wird gespeichert..." : "Weiter"}
        </Button>
      </div>
    </form>
  );
}
