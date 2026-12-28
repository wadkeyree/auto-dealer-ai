import { Studio } from "./studio";
import { Intake } from "./intake";
import { useEffect, useRef, useState } from "react";
import {
  CarFront,
  Camera,
  ArrowUpRight,
  Search,
  X,
  ClipboardCheck,
  Wrench,
  Receipt,
  RefreshCw,
  Download,
} from "lucide-react";

type Work = {
  revision: number;
  recorded_at: string;
  attached: boolean;
  note?: string;
} & (
  | { kind: "inspection"; inspector: string; outcome: "pass" | "attention" }
  | { kind: "repair"; estimate: number }
  | { kind: "complete"; order: number; actual: number }
  | { kind: "expense"; amount: number }
  | { kind: "ready" | "reopen" }
);
type Stage =
  "Needs inspection" | "In repair" | "Awaiting sign-off" | "Ready for sale";
export type StockInfo = {
  cover_id?: string | null;
  reserved: boolean;
  vehicle_id: string;
  stage: Stage;
  age_days: number;
  acquired_at: string;
  events: Work[];
  open_orders: Extract<Work, { kind: "repair" }>[];
  repair_budget: number;
  repair_spend: number;
  outstanding: number;
  expenses: number;
  projected_repairs: number;
  revised_investment: number;
  revised_profit: number;
};
type Vehicle = StockInfo & {
  inputs: { source: string; description: string; vin: string; title: string };
  result: { profit: number };
};
const money = (n: number) =>
  (n / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });
const stages: Stage[] = [
  "Needs inspection",
  "In repair",
  "Awaiting sign-off",
  "Ready for sale",
];
const labels = {
  inspection: "Inspection",
  repair: "Repair order",
  expense: "Expense",
  complete: "Repair completed",
  ready: "Ready for sale",
  reopen: "Reopened",
};
function pdfData(file: File) {
  return new Promise<string>((resolve, reject) => {
    if (file.size > 5242880) {
      reject(Error("PDF must be 5 MiB or smaller."));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.onerror = () => reject(Error("Unable to read report."));
    reader.readAsDataURL(file);
  });
}
function Cover({
  src,
  api,
}: {
  src?: string;
  api: <R>(path: string) => Promise<R>;
}) {
  const [url, show] = useState("");
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!src || !ref.current) return;
    let active = true;
    let objectUrl = "";
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        api<Blob>(src)
          .then((blob) => {
            if (active) {
              objectUrl = URL.createObjectURL(blob);
              show(objectUrl);
            }
          })
          .catch(() => {});
      },
      { rootMargin: "120px" },
    );
    observer.observe(ref.current);
    return () => {
      active = false;
      observer.disconnect();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [api, src]);
  return (
    <span className="carTile" ref={ref}>
      {url ? <img src={url} alt="" /> : <CarFront />}
    </span>
  );
}

export function Inventory<T extends Vehicle>({
  error,
  startSale,
  stock: all,
  canDemo,
  analyze,
  sync,
  open,
  replace,
  api,
  path,
  writable,
  busy,
  lock,
}: {
  error: string;
  startSale: (id: string) => void;
  stock: T[];
  canDemo: boolean;
  analyze: () => void;
  sync: () => Promise<void>;
  open: (v: T) => void;
  replace: (list: T[]) => void;
  api: <R>(path: string, data?: object) => Promise<R>;
  path: string;
  writable: boolean;
  busy: boolean;
  lock: (b: boolean) => void;
}) {
  const [studio, displayStudio] = useState(false);
  const [demo, switchDemo] = useState(false);
  const hasDemo = all.some((x) => x.inputs.source === "sample");
  const stock = all.filter((x) => (x.inputs.source === "sample") === demo);
  function changeView(sample: boolean) {
    switchDemo(sample);
    select("");
    find("");
    stage("");
    notify("");
  }
  async function add(suffix: string, data: object) {
    lock(true);
    try {
      const rows = await api<T[]>(path + suffix, data);
      const sample = suffix === "/demo/load";
      replace(rows);
      changeView(sample);
      notify(
        sample
          ? "Demo inventory loaded. Practice changes stay separate from your vehicles."
          : "Vehicle added to inventory",
      );
      if (!suffix || sample)
        try {
          await sync();
        } catch {
          notify("Inventory updated. Reload to refresh saved evaluations.");
        }
    } finally {
      lock(false);
    }
  }
  const [sort, orderBy] = useState("Newest first");
  const [filter, stage] = useState("");
  const [search, find] = useState("");
  const [id, select] = useState("");
  const [note, notify] = useState("");
  const [mode, choose] = useState<"inspection" | "repair" | "expense">(
    "inspection",
  );
  const current = stock.find((v) => v.vehicle_id === id);
  const matches = stock.filter(
    (v) =>
      (!filter || (v.reserved ? "Reserved" : v.stage) === filter) &&
      [v.inputs.vin, v.inputs.description]
        .join(" ")
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );
  matches.sort((a, b) =>
    sort === "Highest profit"
      ? b.revised_profit - a.revised_profit
      : sort === "Oldest first"
        ? a.acquired_at.localeCompare(b.acquired_at)
        : b.acquired_at.localeCompare(a.acquired_at),
  );
  function manage(v: T, files = false) {
    displayStudio(files);
    select(v.vehicle_id);
    choose(v.stage === "Ready for sale" ? "expense" : "inspection");
    notify("");
    window.scrollTo(0, 0);
  }
  async function perform(task: () => Promise<void>) {
    notify("");
    lock(true);
    try {
      await task();
    } catch (e) {
      notify((e as Error).message);
    } finally {
      lock(false);
    }
  }
  function refresh() {
    perform(async () => {
      const vehicles = await api<T[]>(path);
      replace(vehicles);
      const refreshed = vehicles.find((x) => x.vehicle_id === id);
      if (refreshed?.stage === "Ready for sale") choose("expense");
      else if (current?.stage === "Ready for sale") choose("inspection");
      notify("Inventory refreshed");
    });
  }
  async function save(vehicle: T, entry: object) {
    const result = await api<T>(path + "/" + vehicle.vehicle_id + "/work", {
      ...entry,
      revision: vehicle.events.length,
    });
    replace(all.map((v) => (v.vehicle_id === id ? result : v)));
    choose(result.stage === "Ready for sale" ? "expense" : "inspection");
    notify("Vehicle history updated");
  }
  function download(vehicle: T, revision: number) {
    perform(async () => {
      const blob = await api<Blob>(
        path + "/" + vehicle.vehicle_id + "/reports/" + revision,
      );
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "inspection-" + revision + ".pdf";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    });
  }
  const cents = (form: FormData, k: string) =>
    Math.round(Number(form.get(k)) * 100);
  const ready = current?.stage === "Ready for sale";
  writable = writable && !current?.reserved;
  const status = note && <p role="status">{note}</p>;
  const reload = (
    <button
      title="Refresh inventory"
      className="alt"
      disabled={busy}
      onClick={refresh}
    >
      <RefreshCw />
      Refresh
    </button>
  );
  if (stock.some((v) => !v.events))
    return (
      <section role="alert">
        Restart the updated API and apply migration 005 to manage inventory.
      </section>
    );
  if (!current && error)
    return (
      <section role="alert">
        Unable to load inventory. {error}
        {reload}
        {status}
      </section>
    );
  if (!current)
    return (
      <div className="fleet">
        {(demo || !writable) && <h1>Inventory</h1>}
        {!demo && writable && (
          <Intake
            canDemo={canDemo}
            hasDemo={hasDemo}
            busy={busy}
            execute={add}
            fetchSaved={() => api(path + "/importable")}
            analyze={analyze}
          />
        )}
        {hasDemo && (
          <div className="switchStock">
            {["My inventory", "Demo inventory"].map((name, i) => (
              <button
                key={name}
                aria-pressed={demo === !!i}
                disabled={busy}
                onClick={() => changeView(!!i)}
              >
                {name}
              </button>
            ))}
          </div>
        )}
        {demo && !note && (
          <p role="status">
            Simulated vehicles for practice. Changes persist separately from
            real inventory.
          </p>
        )}
        {status}
        <section className="fleetList">
          <div className="fleetTools">
            <h2>
              {demo ? "Demo vehicles" : "Vehicles"} <span>{stock.length}</span>
            </h2>
            {!!stock.length && (
              <>
                <label className="fleetSearch">
                  <Search />
                  <input
                    aria-label="Search inventory"
                    type="search"
                    placeholder="Search vehicle or VIN"
                    value={search}
                    onChange={(e) => find(e.target.value)}
                  />
                </label>
                <select
                  aria-label="Inventory stage"
                  className="compactStage"
                  value={filter}
                  onChange={(e) => stage(e.target.value)}
                >
                  {["", ...stages, "Reserved"].map((s) => (
                    <option key={s} value={s}>
                      {s || "All stages"}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Sort inventory"
                  value={sort}
                  onChange={(e) => orderBy(e.target.value)}
                >
                  {["Newest first", "Oldest first", "Highest profit"].map(
                    (k) => (
                      <option key={k}>{k}</option>
                    ),
                  )}
                </select>
              </>
            )}
            {reload}
          </div>
          {!!stock.length && (
            <div className="fleetFilters">
              {["", ...stages, "Reserved"].map((s) => (
                <button
                  key={s}
                  aria-pressed={s === filter}
                  onClick={() => stage(s)}
                >
                  {s || "All stages"}
                  <span>
                    {s
                      ? stock.filter(
                          (v) => (v.reserved ? "Reserved" : v.stage) === s,
                        ).length
                      : stock.length}
                  </span>
                </button>
              ))}
            </div>
          )}
          {!stock.length ? (
            <div className="emptyStock">
              <CarFront />
              <h3>
                {writable ? "Your inventory is empty" : "No vehicles yet"}
              </h3>
              <p>
                {writable
                  ? "Record an acquired vehicle using the options above."
                  : "An owner or buyer can add inventory."}
              </p>
            </div>
          ) : !matches.length ? (
            <div className="emptyStock">
              <p>No matching vehicles.</p>
              <button
                className="alt"
                onClick={() => {
                  find("");
                  stage("");
                }}
              >
                <X />
                Clear filters
              </button>
            </div>
          ) : (
            <>
              <div className="stockHead" aria-hidden="true">
                <span>Vehicle</span>
                <span>Status</span>
                <span>Investment</span>
                <span>Projected profit</span>
                <span>Actions</span>
              </div>
              {matches.map((v) => {
                const canSell =
                  writable &&
                  !demo &&
                  !v.reserved &&
                  v.stage === "Ready for sale";
                return (
                  <article key={v.vehicle_id} className="stockrow">
                    <button
                      className="carName"
                      disabled={busy}
                      onClick={() => manage(v)}
                    >
                      <Cover
                        api={api}
                        key={v.cover_id || "default"}
                        src={
                          v.cover_id
                            ? path +
                              "/" +
                              v.vehicle_id +
                              "/studio/assets/" +
                              v.cover_id +
                              "?thumbnail=true"
                            : undefined
                        }
                      />
                      <span>
                        {v.inputs.description || "Vehicle"}
                        <small>{v.inputs.vin}</small>
                        <small>
                          {v.inputs.title} title · {v.age_days}{" "}
                          {v.age_days === 1 ? "day" : "days"} in stock
                        </small>
                      </span>
                    </button>
                    <span
                      className="stockStage"
                      data-stage={v.reserved ? "Reserved" : v.stage}
                    >
                      {v.reserved ? "Reserved" : v.stage}
                    </span>
                    <span className="stockFigure">
                      <small>Investment</small>
                      {money(v.revised_investment)}
                    </span>
                    <span
                      className={
                        "stockFigure " +
                        (v.revised_profit < 0 ? "negative" : "positive")
                      }
                    >
                      <small>Projected profit</small>
                      {money(v.revised_profit)}
                    </span>
                    <div className="vehicleActions">
                      <button disabled={busy} onClick={() => manage(v)}>
                        Manage vehicle
                      </button>
                      {canSell && (
                        <button
                          className="saleLink"
                          disabled={busy}
                          onClick={() => startSale(v.vehicle_id)}
                        >
                          Start sale
                        </button>
                      )}
                      <div className="quickLinks">
                        <button
                          className="fileLink"
                          title="Documents, photos and listing"
                          disabled={busy}
                          onClick={() => manage(v, true)}
                        >
                          <Camera />
                          Files
                        </button>
                        <button
                          className="fileLink"
                          disabled={busy}
                          onClick={() => open(v)}
                        >
                          Evaluation
                          <ArrowUpRight />
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
              <div className="fleetFoot">
                Showing {matches.length} of {stock.length} vehicles
              </div>
            </>
          )}
        </section>
      </div>
    );
  const v = current;
  if (studio)
    return (
      <Studio
        path={path + "/" + v.vehicle_id + "/studio"}
        vehicle={v.inputs.description || "Used vehicle"}
        title={v.inputs.title}
        ready={ready}
        demo={demo}
        api={api}
        busy={busy}
        lock={lock}
        writable={writable}
        coverChanged={(cover_id) =>
          replace(
            all.map((row) =>
              row.vehicle_id === id ? { ...row, cover_id } : row,
            ),
          )
        }
        back={() => {
          displayStudio(false);
          window.scrollTo(0, 0);
        }}
      />
    );
  return (
    <>
      <section>
        <div className="row stockbar">
          <button
            disabled={busy}
            className="alt"
            onClick={() => {
              select("");
              notify("");
            }}
          >
            All inventory
          </button>
          {reload}
          <button disabled={busy} onClick={() => displayStudio(true)}>
            Documents, photos &amp; listing
          </button>
          <em>{v.reserved ? "Reserved" : v.stage}</em>
        </div>
        <h2>
          {v.inputs.description || v.inputs.vin}
          {demo && <em>Simulated</em>}
        </h2>
        <small>
          {v.inputs.vin} · {v.inputs.title} title · acquired{" "}
          {new Date(v.acquired_at).toLocaleDateString("en-US", {
            timeZone: "UTC",
          })}{" "}
          · {v.age_days} days in stock
        </small>
        {status}
      </section>
      <div className="desk workshop">
        <div>
          <section>
            <h2>
              Open repairs <em>{v.open_orders.length}</em>
            </h2>
            {!v.open_orders.length && <p>No open repair orders.</p>}
            {v.open_orders.map((order) => (
              <div key={order.revision} className="worklog">
                <strong>
                  #{order.revision} · {order.note}
                </strong>
                <p>Estimate {money(order.estimate)}</p>
                {writable && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const actual = cents(
                        new FormData(e.currentTarget),
                        "actual",
                      );
                      perform(() =>
                        save(v, {
                          kind: "complete",
                          order: order.revision,
                          actual,
                        }),
                      );
                    }}
                  >
                    <label>
                      Actual cost ($)
                      <input
                        name="actual"
                        disabled={busy}
                        type="number"
                        step=".01"
                        min="0"
                        max="1000000000"
                        required
                      />
                    </label>
                    <button disabled={busy}>
                      Complete repair #{order.revision}
                    </button>
                  </form>
                )}
              </div>
            ))}
          </section>
          {writable ? (
            <section>
              <h2>Record work</h2>
              <div className="row">
                {(["inspection", "repair", "expense"] as const).map((k, i) => (
                  <button
                    key={k}
                    className={mode === k ? "" : "alt"}
                    disabled={busy || (ready && k !== "expense")}
                    onClick={() => choose(k)}
                  >
                    {
                      [
                        <ClipboardCheck key="i" />,
                        <Wrench key="r" />,
                        <Receipt key="e" />,
                      ][i]
                    }
                    {labels[k]}
                  </button>
                ))}
              </div>
              <form
                className="settings"
                key={mode + v.events.length}
                onSubmit={(e) => {
                  e.preventDefault();
                  const f = new FormData(e.currentTarget);
                  perform(async () => {
                    const entry = {
                      kind: mode,
                      note: String(f.get("note")).trim(),
                    };
                    if (mode === "inspection") {
                      const pdf = f.get("report") as File;
                      await save(v, {
                        ...entry,
                        inspector: f.get("inspector"),
                        outcome: f.get("outcome"),
                        report: pdf.name ? await pdfData(pdf) : null,
                      });
                    } else
                      await save(v, {
                        ...entry,
                        [mode === "expense" ? "amount" : "estimate"]: cents(
                          f,
                          "amount",
                        ),
                      });
                  });
                }}
              >
                <fieldset disabled={busy}>
                  {mode === "inspection" && (
                    <>
                      <div className="fields">
                        <label>
                          Inspector or shop
                          <input
                            name="inspector"
                            required
                            pattern=".*\S.*"
                            maxLength={180}
                          />
                        </label>
                        <label>
                          Inspection result
                          <select name="outcome">
                            <option value="attention">Needs attention</option>
                            <option value="pass">Pass</option>
                          </select>
                        </label>
                      </div>
                      <label>
                        Inspection report (optional PDF, 5 MiB max)
                        <input
                          name="report"
                          type="file"
                          accept="application/pdf"
                        />
                      </label>
                    </>
                  )}
                  <label>
                    {mode === "inspection"
                      ? "Findings"
                      : mode === "repair"
                        ? "Work description"
                        : "Expense description"}
                    <textarea name="note" maxLength={1000} required />
                  </label>
                  {mode !== "inspection" && (
                    <label>
                      {mode === "repair"
                        ? "Estimated cost ($)"
                        : "Additional cost ($)"}
                      <input
                        name="amount"
                        type="number"
                        min={mode === "repair" ? "0" : "0.01"}
                        max="1000000000"
                        step=".01"
                        required
                      />
                    </label>
                  )}
                  <p>
                    {mode === "expense"
                      ? "Only add new costs not already in the estimate or repair orders."
                      : mode === "inspection"
                        ? "Record the inspector’s findings. A pass must follow the final repair."
                        : "Include parts and labor. Completion requires the actual cost."}{" "}
                    Entries remain in vehicle history.
                  </p>
                  <button>
                    {mode === "inspection"
                      ? "Record inspection"
                      : mode === "repair"
                        ? "Create repair order"
                        : "Record expense"}
                  </button>
                </fieldset>
              </form>
            </section>
          ) : (
            <section>Read-only membership</section>
          )}
          <section>
            <h2>Vehicle history</h2>
            {!v.events.length && <p>No work recorded.</p>}
            {[...v.events].reverse().map((x) => (
              <article key={x.revision} className="worklog">
                <small>
                  #{x.revision} · {new Date(x.recorded_at).toLocaleString()}
                </small>
                <strong>
                  {labels[x.kind]}
                  {x.kind === "inspection"
                    ? " · " +
                      (x.outcome === "pass" ? "Pass" : "Needs attention") +
                      " · " +
                      x.inspector
                    : x.kind === "repair"
                      ? " · " + money(x.estimate) + " estimated"
                      : x.kind === "complete"
                        ? " #" + x.order + " · " + money(x.actual)
                        : x.kind === "expense"
                          ? " · " + money(x.amount)
                          : ""}
                </strong>
                {x.note && <p>{x.note}</p>}
                {x.attached && (
                  <button
                    disabled={busy}
                    className="alt"
                    onClick={() => download(v, x.revision)}
                  >
                    <Download />
                    Download report #{x.revision}
                  </button>
                )}
              </article>
            ))}
          </section>
        </div>
        <aside>
          <section className="summary">
            <small>REVISED PROJECTED PROFIT</small>
            <b>{money(v.revised_profit)}</b>
            <div className="pair">
              Original projection {money(v.result.profit)}
            </div>
            <div className="pair">
              Revised investment {money(v.revised_investment)}
            </div>
          </section>
          <section>
            <h2>Repair budget</h2>
            {Object.entries({
              "Original allowance": v.repair_budget,
              "Completed repairs": v.repair_spend,
              "Open estimates": v.outstanding,
              "Projected repairs": v.projected_repairs,
              "Additional expenses": v.expenses,
            }).map(([k, n]) => (
              <div className="pair" key={k}>
                {k}
                <strong>{money(n)}</strong>
              </div>
            ))}
            <p>
              {ready
                ? "Projection uses completed repairs only."
                : "Until sign-off, projected repairs use the higher of the original allowance or completed costs plus open estimates."}
            </p>
          </section>
          <section>
            <h2>Sale readiness</h2>
            <p>
              Dealer status only. Verify title, paperwork and physical condition
              independently.
            </p>
            {writable && (
              <button
                className="wide"
                disabled={busy || (!ready && v.stage !== "Awaiting sign-off")}
                onClick={() => {
                  if (
                    confirm(
                      ready
                        ? "Reopen and require a fresh inspection?"
                        : "Confirm this vehicle is ready for sale and release any unused repair allowance?",
                    )
                  )
                    perform(() =>
                      save(v, { kind: ready ? "reopen" : "ready" }),
                    );
                }}
              >
                {ready ? "Reopen vehicle" : "Mark ready for sale"}
              </button>
            )}
            {!ready && v.stage !== "Awaiting sign-off" && (
              <p>
                Close open repairs and record a passing inspection to enable
                sign-off.
              </p>
            )}
          </section>
        </aside>
      </div>
    </>
  );
}
