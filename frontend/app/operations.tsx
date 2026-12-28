import { Compliance } from "./compliance";
import { useEffect, useState } from "react";
type Queue = {
  enabled: string[];
  version: number;
  ai: boolean;
  items: { key: string; description: string; rule: string }[];
  history: {
    actor: string;
    created_at: string;
    event: string;
    metadata: { description?: string; enabled?: string[]; status?: string };
  }[];
};
const rules = [
  ["Sales", "Suggest follow-ups for open leads without scheduled tasks."],
  [
    "Bank",
    "Suggest a match when one unmatched bank line and one cash entry share a date and signed amount.",
  ],
  ["Titles", "Suggest review for a single unsubmitted title PDF."],
];
export function Operations({
  api,
  path,
  busy,
  lock,
}: {
  api: <T>(url: string, data?: object) => Promise<T>;
  path: string;
  busy: boolean;
  lock: (v: boolean) => void;
}) {
  const [report, set] = useState<Queue>();
  const [notice, show] = useState("");
  const [brief, display] = useState("");
  const [reload, refresh] = useState(0);
  const url = path + "/operations";
  useEffect(() => {
    let live = true;
    api<Queue>(url)
      .then((data) => {
        if (live) set(data);
      })
      .catch((e) => {
        if (live) show(e.message);
      });
    return () => {
      live = false;
    };
  }, [url, api]);
  async function submit(route = "", data?: object) {
    lock(true);
    show("");
    display("");
    try {
      if (route === "/brief") {
        const r = await api<{ status: string; text: string }>(
          url + route,
          data,
        );
        display(r.status + " · " + r.text);
      }
      set(
        await api<Queue>(
          route === "/brief" ? url : url + route,
          route === "/brief" ? undefined : data,
        ),
      );
      refresh((n) => n + 1);
      show(
        route === "/decision"
          ? "Decision recorded."
          : route === "/rules"
            ? "Rules saved."
            : "Queue refreshed.",
      );
    } catch (e) {
      show((e as Error).message);
    } finally {
      lock(false);
    }
  }
  return (
    <div style={{ overflowWrap: "anywhere" }}>
      <section>
        <h2>Owner operations</h2>
        <p>
          Rules suggest internal actions. Review and approve each change. This
          queue never moves money, files documents or contacts customers.
        </p>
        <button className="alt" disabled={busy} onClick={() => submit()}>
          Refresh operations
        </button>
        <p role="status">{notice}</p>
      </section>
      <Compliance path={path} api={api} lock={lock} busy={busy} />
      {report && (
        <>
          <div className="desk">
            <section>
              <h3>Workflow permissions</h3>
              <form
                key={reload}
                className="settings"
                onSubmit={(e) => {
                  e.preventDefault();
                  void submit("/rules", {
                    version: report.version,
                    enabled: new FormData(e.currentTarget).getAll("enabled"),
                  });
                }}
              >
                <fieldset disabled={busy}>
                  {rules.map(([k, text]) => (
                    <div key={k}>
                      <label className="pick">
                        <input
                          type="checkbox"
                          name="enabled"
                          value={k}
                          defaultChecked={report.enabled.includes(k)}
                        />
                        {k} suggestions
                      </label>
                      <p>{text}</p>
                    </div>
                  ))}
                  <button>Save rules</button>
                </fieldset>
              </form>
            </section>
            <section>
              <h3>Awaiting decision · {report.items.length}</h3>
              {report.ai && !!report.items.length && (
                <button
                  disabled={busy}
                  className="alt"
                  onClick={() => {
                    if (
                      confirm(
                        "Send only the pending counts to OpenAI for a billable summary?",
                      )
                    )
                      void submit("/brief", {});
                  }}
                >
                  Generate AI brief
                </button>
              )}
              {brief && <p>{brief}</p>}
              {!report.items.length && <p>No pending proposals.</p>}
              {report.items.map((p) => (
                <article className="worklog" key={p.key}>
                  <b>{p.rule}</b>
                  <p>{p.description}</p>
                  <div className="row">
                    {[true, false].map((approve) => (
                      <button
                        disabled={busy}
                        className={approve ? "" : "alt"}
                        key={String(approve)}
                        onClick={() => {
                          if (
                            confirm(
                              approve
                                ? "Apply this action now?"
                                : "Dismiss this proposal permanently?",
                            )
                          )
                            void submit("/decision", {
                              version: report.version,
                              key: p.key,
                              approve,
                            });
                        }}
                      >
                        {approve ? "Approve action" : "Dismiss proposal"}
                      </button>
                    ))}
                  </div>
                </article>
              ))}
            </section>
          </div>
          <section>
            <details>
              <summary>Decision history · latest 100</summary>
              {report.history.map((r, i) => (
                <div className="worklog" key={i}>
                  <strong>{r.event}</strong>
                  <p>
                    {r.metadata.description ||
                      r.metadata.enabled?.join(", ") ||
                      r.metadata.status}
                  </p>
                  <small>
                    {new Date(r.created_at).toLocaleString()} · {r.actor}
                  </small>
                </div>
              ))}
            </details>
          </section>
        </>
      )}
    </div>
  );
}
