import type { DesktopSystem } from "@/types/desktop-analytics";

export function DesktopNotice({ system }: { system: DesktopSystem }) {
  if (system === "Linux") return null;
  return (
    <p className="mt-3 text-xs leading-5 text-slate-600">
      {system === "Windows"
        ? "Die EXE hat noch keine Herausgebersignatur. Windows kann beim Öffnen warnen oder die Installation blockieren."
        : "Die App ist noch nicht von Apple notarisiert. macOS kann das Öffnen blockieren."}
      {" "}Du kannst Quoska auch im Browser nutzen.
    </p>
  );
}
