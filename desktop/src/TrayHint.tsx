import { useEffect, useState } from "react";
import { X } from "lucide-react";

const key = "quoska:tray-hint";
export const trayTip = "Klicke auf den Pfeil neben der Uhr und ziehe Quoska in den sichtbaren Bereich.";

export function TrayHint() {
  const [visible, setVisible] = useState(() => !localStorage.getItem(key));

  useEffect(() => {
    if (visible) localStorage.setItem(key, "seen");
  }, [visible]);

  if (!visible) return null;
  return (
    <aside className="tray-hint">
      <span>Quoska läuft nach dem Schließen weiter. {trayTip}</span>
      <button className="icon" aria-label="Hinweis schließen" onClick={() => setVisible(false)}>
        <X size={15} />
      </button>
    </aside>
  );
}
