import { useState, useEffect } from "react";
type Register = {
  today: string;
  records: {
    id: string;
    due: string;
    assigned: string;
    label: string;
    kind: string;
    jurisdiction: string;
    closed_at: string | null;
    outcome?: string;
    evidence?: string;
  }[];
  events: { actor: string; event: string; created_at: string; id: string }[];
};
export function Compliance({
  api,
  path,
  busy,
  lock,
}: {
  api: <T>(url: string, data?: object) => Promise<T>;
  path: string;
  busy: boolean;
  lock: (b: boolean) => void;
}) {
  const [data, set] = useState<Register>();
  const [notice, show] = useState("");
  const [id, renew] = useState("");
  const [query, filter] = useState("");
  const url = path + "/compliance";
  useEffect(() => {
    let live = true;
    api<Register>(url)
      .then((r) => {
        if (live) {
          set(r);
          renew(crypto.randomUUID());
        }
      })
      .catch((e) => {
        if (live) show(e.message);
      });
    return () => {
      live = false;
    };
  }, [api, url]);
  async function send(suffix = "", body?: object) {
    lock(true);
    show("");
    try {
      set(await api<Register>(url + suffix, body));
      if (!suffix && body) renew(crypto.randomUUID());
      show(body ? "Register updated." : "Register refreshed.");
    } catch (e) {
      show((e as Error).message);
    } finally {
      lock(false);
    }
  }
  const days = (date: string) =>
    Math.round((Date.parse(date) - Date.parse(data!.today)) / 86400000);
  const open = data?.records.filter((r) => !r.closed_at) || [];
  return (
    <section className="compliance">
      <h2>Licenses and compliance reminders</h2>
      <p>
        Owner-entered dates in UTC. Check deadlines with your adviser. This
        register does not verify compliance, send alerts or file paperwork.
      </p>
      <button className="alt" disabled={busy} onClick={() => send()}>
        Refresh register
      </button>
      <p role="status">{notice}</p>
      {data && (
        <>
          <p>
            {open.filter((r) => days(r.due) < 0).length} overdue ·{" "}
            {open.filter((r) => days(r.due) >= 0 && days(r.due) <= 30).length}{" "}
            due within 30 days
          </p>
          <details>
            <summary>Add reminder</summary>
            <form
              key={id}
              className="settings"
              onSubmit={(e) => {
                e.preventDefault();
                void send("", {
                  id,
                  ...Object.fromEntries(new FormData(e.currentTarget)),
                });
              }}
            >
              <fieldset disabled={busy}>
                <div className="fields">
                  <label>
                    Reminder type
                    <select name="kind">
                      {[
                        "Dealer license",
                        "Insurance",
                        "Tax review",
                        "Registration",
                        "Record retention",
                        "Other",
                      ].map((k) => (
                        <option key={k}>{k}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Jurisdiction
                    <input
                      name="jurisdiction"
                      defaultValue="TX"
                      required
                      minLength={2}
                      maxLength={50}
                    />
                  </label>
                  <label>
                    Reminder description
                    <input name="label" required maxLength={120} />
                  </label>
                  <label>
                    Responsible person
                    <input name="assigned" required maxLength={80} />
                  </label>
                  <label>
                    Due date
                    <input name="due" required type="date" />
                  </label>
                </div>
                <button>Save reminder</button>
              </fieldset>
            </form>
          </details>
          {open.map((r) => (
            <details key={r.id}>
              <summary>
                {r.due} · {r.label} ·{" "}
                {days(r.due) < 0
                  ? "Overdue"
                  : days(r.due) === 0
                    ? "Due today"
                    : days(r.due) + " days left"}
              </summary>
              <p>
                {r.kind} · {r.jurisdiction} · {r.assigned}
              </p>
              <form
                className="settings"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (
                    confirm(
                      "Close this reminder permanently? Create a new reminder for the next deadline.",
                    )
                  )
                    void send(
                      "/" + r.id,
                      Object.fromEntries(new FormData(e.currentTarget)),
                    );
                }}
              >
                <label>
                  Resolution
                  <select name="outcome">
                    <option>Completed</option>
                    <option>Canceled</option>
                  </select>
                </label>
                <label>
                  Evidence reference or cancellation reason
                  <input required maxLength={250} name="evidence" />
                </label>
                <button disabled={busy}>Close reminder</button>
              </form>
            </details>
          ))}
          <details>
            <summary>Closed reminders</summary>
            {data.records
              .filter((r) => r.closed_at)
              .map((r) => (
                <div key={r.id}>
                  <b>
                    {r.label} · {r.outcome}
                  </b>
                  <p>
                    {r.kind} · {r.jurisdiction} · {r.assigned} · Due {r.due} ·
                    Closed {r.closed_at?.slice(0, 10)}
                  </p>
                  <p>{r.evidence}</p>
                </div>
              ))}
          </details>
          <details>
            <summary>Activity log · latest 200 events</summary>
            <label>
              Filter activity
              <input
                type="search"
                value={query}
                onChange={(e) => filter(e.target.value)}
              />
            </label>
            {data.events
              .filter((e) =>
                (e.event + " " + e.actor)
                  .toLowerCase()
                  .includes(query.toLowerCase()),
              )
              .map((e) => (
                <div className="worklog" key={e.id}>
                  <b>{e.event}</b>
                  <small>
                    {e.actor} · {new Date(e.created_at).toLocaleString()}
                  </small>
                </div>
              ))}
          </details>
        </>
      )}
    </section>
  );
}
