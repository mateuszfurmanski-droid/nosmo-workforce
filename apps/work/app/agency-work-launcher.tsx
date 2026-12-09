import { useEffect, useState } from "react";
import { BriefcaseBusiness, CalendarDays, Camera, ClipboardList, DraftingCompass, ShieldCheck } from "lucide-react";
import { agencyToolIds, type AgencyWork, type WorkToolId } from "./agency-work-tools";

const toolCards = {
  drawings: { icon: DraftingCompass, en: "Drawings", pl: "Rysunki" },
  camera: { icon: Camera, en: "Work Camera", pl: "Aparat" },
  snags: { icon: ClipboardList, en: "Snag List", pl: "Lista usterek" },
  safety: { icon: ShieldCheck, en: "Site Safety", pl: "BHP na budowie" },
  diary: { icon: CalendarDays, en: "Site Diary", pl: "Dziennik budowy" },
} satisfies Record<WorkToolId, { icon: typeof Camera; en: string; pl: string }>;

export function AgencyToolPreview({ trade, language }: { trade: string | null; language: "en" | "pl" }) {
  return (
    <ul className="agency-tool-preview" aria-label={language === "pl" ? "Darmowe narzędzia" : "Free tools"}>
      {agencyToolIds(trade).map((id) => {
        const tool = toolCards[id];
        const Icon = tool.icon;
        return <li key={id}><Icon aria-hidden="true" />{tool[language]}</li>;
      })}
    </ul>
  );
}

type Props = {
  language: "en" | "pl";
  openTool: (id: WorkToolId) => void;
};

export default function AgencyWorkLauncher({ language, openTool }: Props) {
  const [work, setWork] = useState<AgencyWork[]>([]);
  const [unavailable, setUnavailable] = useState(false);
  const [retry, setRetry] = useState(0);
  const polish = language === "pl";
  const title = polish ? "Narzędzia od agencji" : "Agency work tools";

  useEffect(() => {
    const controller = new AbortController();
    let latestRequest = 0;
    async function refresh() {
      const request = ++latestRequest;
      try {
        const response = await fetch("/api/worker/agency-work", {
          credentials: "same-origin",
          signal: controller.signal,
        });
        if (!response.ok) throw new Error("Agency work is unavailable");
        const payload = await response.json() as { work: AgencyWork[] };
        if (request !== latestRequest || controller.signal.aborted) return;
        setWork(payload.work);
        setUnavailable(false);
      } catch {
        if (request !== latestRequest || controller.signal.aborted) return;
        setWork([]);
        setUnavailable(true);
      }
    }

    void refresh();
    window.addEventListener("focus", refresh);
    window.addEventListener("online", refresh);
    return () => {
      controller.abort();
      window.removeEventListener("focus", refresh);
      window.removeEventListener("online", refresh);
    };
  }, [retry]);

  if (!work.length && !unavailable) return null;

  return (
    <section className="agency-tools" aria-labelledby="agency-tools-title">
      <h2 className="nexus-command-section-title" id="agency-tools-title"><small>{title}</small><span /></h2>
      {unavailable && (
        <div className="agency-tools-status" role="status">
          <span>{polish ? "Nie udało się wczytać narzędzi od agencji." : "Agency work tools could not be loaded."}</span>
          <button type="button" onClick={() => setRetry(retry + 1)}>{polish ? "Spróbuj ponownie" : "Retry"}</button>
        </div>
      )}
      {work.map(({ agencyId, agencyName, trade, location, job }) => (
        <article className="agency-tools-job" key={job ? `placement:${job.id}` : `agency:${agencyId}`}>
          <header>
            <BriefcaseBusiness aria-hidden="true" />
            <div>
              <h3>{job?.role || trade || agencyName}</h3>
              {(job || trade || location) && <p>{[job || trade ? agencyName : null, location].filter(Boolean).join(" · ")}</p>}
            </div>
            <b>{polish ? "Darmowe" : "Free"}</b>
          </header>
          <div className="nexus-command-grid">
            {agencyToolIds(trade, job?.role).map((id) => {
              const tool = toolCards[id];
              const Icon = tool.icon;
              return (
                <button type="button" className="nexus-command-module" key={id} onClick={() => openTool(id)}>
                  <i className="nexus-command-icon"><Icon aria-hidden="true" /></i>
                  <span>{tool[language]}</span>
                </button>
              );
            })}
          </div>
        </article>
      ))}
    </section>
  );
}
