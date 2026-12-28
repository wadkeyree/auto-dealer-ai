import { useEffect, useState } from "react";
import { ArrowLeft, CalendarDays, Plus, RefreshCw } from "lucide-react";

type Customer = {
  id: string;
  version: number;
  name: string;
  email: string;
  phone: string;
};
type Entry = {
  id: number;
  at: string;
  kind: string;
  note?: string;
  channel?: string;
  stage?: string;
  vehicle_id?: string;
  task?: string;
  due?: string;
  task_id?: number;
};
type Lead = {
  id: string;
  customer_id: string;
  vehicle_id: string | null;
  version: number;
  stage: string;
  source: string;
  created_at: string;
  history: Entry[];
};
type Pipeline = { customers: Customer[]; leads: Lead[]; selected?: string };
type Vehicle = {
  vehicle_id: string;
  inputs: { description: string; vin: string; source: string };
};
type Props = {
  api: <T>(path: string, data?: object) => Promise<T>;
  path: string;
  stock: Vehicle[];
  writable: boolean;
  busy: boolean;
  lock: (v: boolean) => void;
};
const stages = ["New", "Contacted", "Qualified", "Negotiating", "Won", "Lost"];
const closed = (l: Lead) => ["Won", "Lost"].includes(l.stage);
const stamp = (iso: string) =>
  new Date(iso).toLocaleString("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  });
const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const from = (form: HTMLFormElement) =>
  Object.fromEntries(new FormData(form)) as Record<string, string>;
const pending = (lead: Lead) =>
  lead.history.filter(
    (x) =>
      x.kind === "schedule" && !lead.history.some((y) => y.task_id === x.id),
  );
function ContactFields({ customer }: { customer?: Customer }) {
  return (
    <>
      <label>
        Customer name
        <input
          name="name"
          required
          pattern=".*\S.*"
          maxLength={120}
          defaultValue={customer?.name}
        />
      </label>
      <div className="fields">
        <label>
          US phone
          <input
            type="tel"
            name="phone"
            maxLength={30}
            defaultValue={customer?.phone}
            placeholder="512-555-0100"
          />
        </label>
        <label>
          Email address
          <input
            type="email"
            maxLength={254}
            name="email"
            defaultValue={customer?.email}
          />
        </label>
      </div>
      <small>Enter a ten-digit US number or an email address.</small>
    </>
  );
}
export function CRM({ api, path, stock, writable, busy, lock }: Props) {
  const [data, set] = useState<Pipeline>({ customers: [], leads: [] });
  const [loading, wait] = useState(true);
  const [notice, say] = useState("");
  const [page, view] = useState("Pipeline");
  const [id, select] = useState("");
  const [customer, choose] = useState("");
  const [editing, edit] = useState(false);
  const [query, search] = useState("");
  const [filter, stage] = useState("");
  const [time, now] = useState(() => Date.now());
  useEffect(() => {
    let active = true;
    const timer = setInterval(() => now(Date.now()), 30000);
    api<Pipeline>(path)
      .then((d) => {
        if (active) set(d);
      })
      .catch((e) => {
        if (active) say(e.message);
      })
      .finally(() => {
        if (active) wait(false);
      });
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [path, api]);
  const people = new Map(data.customers.map((c) => [c.id, c]));
  const cars = stock.filter((x) => x.inputs.source === "manual");
  const vehicle = (key?: string | null) => {
    const car = cars.find((x) => x.vehicle_id === key);
    return car
      ? [car.inputs.description, car.inputs.vin].filter(Boolean).join(" · ")
      : key
        ? "Vehicle unavailable"
        : "No vehicle selected";
  };
  const active = data.leads.find((l) => l.id === id);
  const person = active && people.get(active.customer_id);
  const queue = data.leads
    .flatMap((l) => pending(l).map((x) => ({ lead: l, event: x })))
    .sort((a, b) => Date.parse(a.event.due!) - Date.parse(b.event.due!));
  const overdue = queue.filter((x) => Date.parse(x.event.due!) <= time);
  const unscheduled = data.leads
    .filter((l) => !closed(l) && !pending(l).length)
    .slice(0, 50);
  const sources = Array.from(new Set(data.leads.map((l) => l.source))).sort();
  const matches = data.leads.filter((l) => {
    const c = people.get(l.customer_id)!;
    return (
      (!filter || l.stage === filter) &&
      [c.name, c.email, c.phone, vehicle(l.vehicle_id), l.source]
        .join(" ")
        .toLowerCase()
        .includes(query.toLowerCase().trim())
    );
  });
  function go(next: string, key = "") {
    select(key);
    view(next);
    choose("");
    edit(false);
    say("");
  }
  async function send(suffix: string, payload?: object, message = "Saved") {
    lock(true);
    say("");
    try {
      const result = await api<Pipeline>(path + suffix, payload);
      set(result);
      edit(false);
      now(Date.now());
      if (result.selected) go("Lead", result.selected);
      say(message);
    } catch (e) {
      say((e as Error).message);
    } finally {
      lock(false);
    }
  }
  function validContact(c: Record<string, string>) {
    if (!c.email.trim() && !c.phone.trim()) {
      say("Enter a phone or email.");
      return false;
    }
    if (
      c.phone.trim() &&
      !/^1?\d{10}$/.test(c.phone.replace(/[+(). -]/g, ""))
    ) {
      say("Enter a ten-digit US phone number.");
      return false;
    }
    return true;
  }
  function action(payload: object, message: string) {
    if (active)
      send(
        "/leads/" + active.id,
        { ...payload, version: active.version },
        message,
      );
  }
  function carSelect(value?: string | null) {
    return (
      <label>
        Vehicle of interest
        <select name="vehicle_id" defaultValue={value || ""}>
          <option value="">No vehicle selected</option>
          {cars.map((x) => (
            <option key={x.vehicle_id} value={x.vehicle_id}>
              {vehicle(x.vehicle_id)}
            </option>
          ))}
        </select>
      </label>
    );
  }
  function taskRow(x: Entry, l: Lead) {
    const due = stamp(x.due!);
    return (
      <article className="worklog" key={l.id + x.id}>
        <small className={Date.parse(x.due!) <= time ? "loss" : ""}>
          {Date.parse(x.due!) <= time ? "Overdue · " : ""}
          {due}
        </small>
        <strong>
          {x.task} · {people.get(l.customer_id)?.name}
        </strong>
        <small>{vehicle(l.vehicle_id)}</small>
        {x.note && <p>{x.note}</p>}
        {page === "Schedule" ? (
          <button
            className="alt"
            disabled={busy}
            onClick={() => go("Lead", l.id)}
          >
            Open lead
          </button>
        ) : (
          writable && (
            <div className="row">
              <button
                disabled={busy}
                onClick={() =>
                  action(
                    { kind: "complete", task_id: x.id },
                    "Scheduled item completed",
                  )
                }
              >
                Mark complete
              </button>
              <button
                disabled={busy}
                className="alt"
                onClick={() => {
                  if (confirm("Cancel " + x.task + " on " + due + "?"))
                    action(
                      { kind: "cancel", task_id: x.id },
                      "Scheduled item canceled",
                    );
                }}
              >
                Cancel item
              </button>
            </div>
          )
        )}
      </article>
    );
  }
  function history(e: Entry) {
    const ref = active?.history.find((x) => x.id === e.task_id);
    if (e.kind === "stage") return e.stage + " · " + vehicle(e.vehicle_id);
    if (e.kind === "created") return "Lead created · " + vehicle(e.vehicle_id);
    if (e.channel) return e.channel;
    if (e.due) return e.task + " scheduled · " + stamp(e.due);
    return (
      (e.kind === "complete" ? "Completed" : "Canceled") +
      " · " +
      ref?.task +
      (ref?.due ? " · " + stamp(ref.due) : "")
    );
  }
  return (
    <div className="crm">
      <div className="row stockbar">
        <button className="alt" disabled={busy} onClick={() => go("Pipeline")}>
          {page !== "Pipeline" && <ArrowLeft />}Pipeline
        </button>
        <button className="alt" disabled={busy} onClick={() => go("Schedule")}>
          <CalendarDays />
          Schedule ({queue.length})
        </button>
        <button
          className="icon"
          title="Refresh CRM"
          disabled={busy || loading}
          onClick={() => send("", undefined, "Pipeline refreshed")}
        >
          <RefreshCw />
        </button>
        {writable ? (
          <button disabled={busy || loading} onClick={() => go("Create")}>
            <Plus />
            New lead
          </button>
        ) : (
          <small>Read-only membership</small>
        )}
      </div>
      {notice && <p role="status">{notice}</p>}
      {loading ? (
        <section>Loading customer records…</section>
      ) : page === "Create" ? (
        <section>
          <h2>Create lead</h2>
          <form
            className="settings"
            onSubmit={(e) => {
              e.preventDefault();
              const f = from(e.currentTarget);
              if (!customer && !validContact(f)) return;
              send(
                "/leads",
                {
                  customer: customer || {
                    name: f.name,
                    email: f.email,
                    phone: f.phone,
                  },
                  vehicle_id: f.vehicle_id || null,
                  source: f.source,
                  note: f.note,
                },
                "Lead created",
              );
            }}
          >
            <fieldset disabled={busy}>
              <label>
                Customer record
                <select
                  value={customer}
                  onChange={(e) => choose(e.target.value)}
                >
                  <option value="">New customer</option>
                  {data.customers.map((c) => (
                    <option value={c.id} key={c.id}>
                      {c.name} · {c.email || c.phone}
                    </option>
                  ))}
                </select>
              </label>
              {!customer && <ContactFields />}
              <div className="fields">
                <label>
                  Lead source
                  <select name="source">
                    {[
                      "Walk-in",
                      "Phone",
                      "Website",
                      "Marketplace",
                      "Referral",
                      "Other",
                    ].map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                </label>
                {carSelect()}
              </div>
              <label>
                Initial inquiry
                <textarea name="note" maxLength={1500} />
              </label>
              <button>Save lead</button>
            </fieldset>
          </form>
        </section>
      ) : page === "Schedule" ? (
        <section>
          <h2>Upcoming work</h2>
          <p>{zone()} · Internal reminders only. No messages are sent.</p>
          {!queue.length && <p>No open appointments or follow-ups.</p>}
          {queue.map((x) => taskRow(x.event, x.lead))}
        </section>
      ) : active && person ? (
        <div className="desk">
          <div>
            <section>
              <h2>
                {person.name}
                <em>{active.stage}</em>
              </h2>
              <p>
                {person.phone || "No phone"} · {person.email || "No email"}
              </p>
              <small>
                {active.source} · Created {stamp(active.created_at)}
              </small>
              {writable && (
                <button
                  disabled={busy}
                  className="alt"
                  onClick={() => edit(!editing)}
                >
                  {editing ? "Cancel edit" : "Edit contact"}
                </button>
              )}
              {writable && !closed(active) && (
                <details key={active.id + person.version}>
                  <summary>Follow-up drafts</summary>
                  <p>
                    Review contact preferences and edit before using. These
                    drafts stay in this browser.
                  </p>
                  {["Email", "SMS"].map((channel) => {
                    const car = cars.find(
                      (c) => c.vehicle_id === active.vehicle_id,
                    )?.inputs.description;
                    const greeting =
                      "Hi " +
                      person.name +
                      ", thanks for your interest" +
                      (car ? " in the " + car : "") +
                      ".";
                    return (
                      <label key={channel}>
                        {channel} draft
                        <textarea
                          rows={4}
                          defaultValue={
                            greeting +
                            (channel === "Email"
                              ? " What would you like to know before scheduling a visit? I can check the latest availability and answer any questions."
                              : " Would you like me to check availability?")
                          }
                        />
                      </label>
                    );
                  })}
                </details>
              )}
              {editing && (
                <form
                  className="settings"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const c = from(e.currentTarget);
                    if (validContact(c))
                      send(
                        "/customers/" + person.id,
                        { contact: c, version: person.version },
                        "Customer updated",
                      );
                  }}
                >
                  <fieldset disabled={busy}>
                    <ContactFields customer={person} />
                    <p>Updates all leads for this customer.</p>
                    <button>Save contact</button>
                  </fieldset>
                </form>
              )}
              <form
                className="settings"
                key={active.id + ":" + active.version}
                onSubmit={(e) => {
                  e.preventDefault();
                  const f = from(e.currentTarget);
                  action(
                    {
                      kind: "stage",
                      stage: f.stage,
                      vehicle_id: f.vehicle_id || null,
                    },
                    "Pipeline updated",
                  );
                }}
              >
                <fieldset disabled={!writable || busy}>
                  <label>
                    Pipeline stage
                    <select name="stage" defaultValue={active.stage}>
                      {stages.map((s) => (
                        <option key={s}>{s}</option>
                      ))}
                    </select>
                  </label>
                  {carSelect(active.vehicle_id)}
                  <p>
                    Won and Lost close this lead only. Complete or cancel
                    pending work before closing or switching vehicles.
                  </p>
                  {writable && <button>Update lead</button>}
                </fieldset>
              </form>
            </section>
            <section>
              <h2>Contact history</h2>
              {writable && (
                <form
                  className="settings"
                  key={active.version}
                  onSubmit={(e) => {
                    e.preventDefault();
                    action(
                      { kind: "contact", ...from(e.currentTarget) },
                      "Contact logged",
                    );
                  }}
                >
                  <fieldset disabled={busy}>
                    <label>
                      Interaction
                      <select name="channel">
                        {["Note", "Call", "Email", "SMS", "Visit"].map((c) => (
                          <option key={c}>{c}</option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Contact notes
                      <textarea name="note" required maxLength={1500} />
                    </label>
                    <button>Log interaction</button>
                  </fieldset>
                </form>
              )}
              {active.history.map((e) => (
                <article className="worklog" key={e.id}>
                  <small>{stamp(e.at)}</small>
                  <strong>{history(e)}</strong>
                  {e.note && <p>{e.note}</p>}
                </article>
              ))}
            </section>
          </div>
          <aside>
            <section>
              <h2>Follow-ups & appointments</h2>
              <small>
                {zone()} · Visits and test drives reserve 30 minutes. No
                reminders are sent externally.
              </small>
              {writable && !closed(active) && (
                <form
                  className="settings"
                  key={active.version}
                  onSubmit={(e) => {
                    e.preventDefault();
                    const f = from(e.currentTarget);
                    const date = new Date(f.due);
                    if (
                      !Number.isFinite(date.getTime()) ||
                      date.getTime() <= Date.now()
                    ) {
                      say("Choose a future date and time.");
                      return;
                    }
                    action(
                      { ...f, kind: "schedule", due: date.toISOString() },
                      "Scheduled",
                    );
                  }}
                >
                  <fieldset disabled={busy}>
                    <label>
                      Activity type
                      <select name="task">
                        <option>Follow-up</option>
                        <option>Visit</option>
                        <option>Test drive</option>
                      </select>
                    </label>
                    <label>
                      Local date and time
                      <input required name="due" type="datetime-local" />
                    </label>
                    <label>
                      Agenda
                      <textarea name="note" maxLength={500} />
                    </label>
                    <button>Schedule item</button>
                  </fieldset>
                </form>
              )}
              {!pending(active).length && <p>No pending work.</p>}
              {queue
                .filter((x) => x.lead.id === active.id)
                .map((x) => taskRow(x.event, x.lead))}
            </section>
            <section>
              <h2>Customer leads</h2>
              {data.leads
                .filter((x) => x.customer_id === person.id)
                .map((l) => (
                  <button
                    key={l.id}
                    disabled={busy || l.id === id}
                    className="item"
                    onClick={() => go("Lead", l.id)}
                  >
                    {vehicle(l.vehicle_id)} · {l.stage}
                  </button>
                ))}
            </section>
          </aside>
        </div>
      ) : (
        <>
          <div className="metrics">
            {[
              ["Customers", data.customers.length],
              ["Open leads", data.leads.filter((l) => !closed(l)).length],
              ["Overdue", overdue.length],
              ["Won", data.leads.filter((l) => l.stage === "Won").length],
            ].map(([k, v]) => (
              <section key={k}>
                <small>{k}</small>
                <b>{v}</b>
              </section>
            ))}
          </div>
          <section>
            <details>
              <summary>Lead sources and follow-up planning</summary>
              <p>All leads by source. Conversion counts leads marked Won.</p>
              {sources.map((source) => {
                const rows = data.leads.filter((l) => l.source === source);
                const won = rows.filter((l) => l.stage === "Won").length;
                return (
                  <div className="pair" key={source}>
                    <span>{source}</span>
                    <strong>
                      {won} of {rows.length} won ·{" "}
                      {Math.round((100 * won) / rows.length)}%
                    </strong>
                  </div>
                );
              })}
              <h3>Open leads without appointments or follow-ups</h3>
              <p>
                Up to 50 at a time. Tasks are due in 24 hours. No messages are
                sent.
              </p>
              {unscheduled.map((l) => (
                <p key={l.id}>
                  {people.get(l.customer_id)?.name} · {l.source} ·{" "}
                  {vehicle(l.vehicle_id)}
                </p>
              ))}
              {writable && (
                <button
                  disabled={busy || !unscheduled.length}
                  onClick={() => {
                    if (
                      confirm(
                        "Schedule internal follow-ups for all listed leads?",
                      )
                    )
                      void send(
                        "/follow-ups",
                        {
                          leads: Object.fromEntries(
                            unscheduled.map((l) => [l.id, l.version]),
                          ),
                        },
                        "Follow-ups scheduled",
                      );
                  }}
                >
                  Schedule listed follow-ups
                </button>
              )}
            </details>
            <h2>Sales pipeline</h2>
            <div className="fields">
              <label>
                Find leads
                <input
                  type="search"
                  placeholder="Name, email, phone or VIN"
                  value={query}
                  onChange={(e) => search(e.target.value)}
                />
              </label>
              <label>
                Filter by stage
                <select value={filter} onChange={(e) => stage(e.target.value)}>
                  <option value="">All stages</option>
                  {stages.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </label>
            </div>
            {!matches.length && (
              <p>
                {data.leads.length ? "No matching leads." : "No leads yet."}
              </p>
            )}
            {matches.map((l) => {
              const c = people.get(l.customer_id)!;
              const next = queue.find((x) => x.lead.id === l.id);
              return (
                <button
                  key={l.id}
                  className="item"
                  disabled={busy}
                  onClick={() => go("Lead", l.id)}
                >
                  <span>
                    {c.name}
                    <small>
                      {c.phone || c.email} · {l.source}
                    </small>
                    <small>{vehicle(l.vehicle_id)}</small>
                  </span>
                  <span>
                    {l.stage}
                    <small>
                      {next
                        ? next.event.task + " · " + stamp(next.event.due!)
                        : "No pending work"}
                    </small>
                  </span>
                </button>
              );
            })}
          </section>
        </>
      )}
    </div>
  );
}
