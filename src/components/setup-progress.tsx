import { Check } from "lucide-react";

const steps = [
  ["profile", "Profil"],
  ["company", "Firma"],
  ["schedule", "Arbeitszeit"],
  ["review", "Prüfen"],
];

export function SetupProgress({ currentStep }: { currentStep: string }) {
  if (currentStep === "done") return null;
  const index = steps.findIndex(([key]) => key === currentStep);
  const position = index < 0 ? 3 : index;
  return (
    <header className="mb-6">
      <div className="mb-4 flex items-baseline justify-between gap-2">
        <h1 className="font-serif text-2xl tracking-tight">Quoska einrichten</h1>
        <span className="text-xs font-medium text-slate-600">Schritt {position + 1} von 4</span>
      </div>
      <ol aria-label="Einrichtung" className="grid grid-cols-4 gap-1.5 sm:gap-3">
        {steps.map(([key, label], i) => (
          <li key={key} aria-current={i === position ? "step" : undefined}
            className={`flex items-center gap-1 border-t-[3px] pt-2 text-[11px] sm:text-sm ${
              i < position ? "border-emerald-600 text-emerald-800" :
              i === position ? "border-[#6658d3] font-semibold text-[#5145ad]" : "border-slate-200 text-slate-500"
            }`}>
            {i < position && <Check className="hidden size-3.5 sm:block" aria-hidden />}
            {label}
          </li>
        ))}
      </ol>
    </header>
  );
}
