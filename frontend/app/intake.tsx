import { useState } from "react";
import { Plus, Import, CarFront } from "lucide-react";

type Candidate = {
  id: string;
  description: string;
  vin: string;
  title: string;
  purchase: number;
  created_at: string;
};
const amounts = {
  purchase: "Purchase price ($)",
  resale: "Expected resale ($)",
  other: "Other acquisition costs ($)",
  repairs: "Repair allowance ($)",
};
export function Intake({
  empty,
  canDemo,
  hasDemo,
  busy,
  execute,
  fetchSaved,
  analyze,
}: {
  empty: boolean;
  canDemo: boolean;
  hasDemo: boolean;
  busy: boolean;
  execute: (suffix: string, data: object) => Promise<void>;
  fetchSaved: () => Promise<Candidate[]>;
  analyze: () => void;
}) {
  const [mode, choose] = useState("");
  const [saved, list] = useState<Candidate[]>([]);
  const [message, tell] = useState("");
  const [loading, wait] = useState(false);
  const today = new Date().toISOString().slice(0, 10);
  async function submit(suffix: string, data: object, question: string) {
    if (!confirm(question)) return;
    tell("");
    try {
      await execute(suffix, data);
      choose("");
    } catch (e) {
      tell((e as Error).message);
    }
  }
  return (
    <section className="intake">
      {empty && (
        <>
          <small>GET STARTED</small>
          <h2>Bring your first vehicle into inventory</h2>
          <p>
            Add a vehicle you already own or import a saved deal. Each vehicle
            has a Manage vehicle button for inspections, repairs and expenses.
          </p>
        </>
      )}
      <div className="row">
        <button
          disabled={busy || loading}
          onClick={() => {
            tell("");
            choose("add");
          }}
        >
          <Plus />
          Add vehicle
        </button>
        <button
          disabled={busy || loading}
          className="alt"
          onClick={async () => {
            tell("");
            wait(true);
            choose("import");
            list([]);
            try {
              list(await fetchSaved());
            } catch (e) {
              tell((e as Error).message);
            } finally {
              wait(false);
            }
          }}
        >
          <Import />
          Import from acquisition
        </button>
        {canDemo && !hasDemo && (
          <button
            className="alt"
            disabled={busy || loading}
            onClick={() =>
              submit(
                "/demo/load",
                {},
                "Load four simulated vehicles into a separate demo view? Their history will persist locally.",
              )
            }
          >
            <CarFront />
            Load demo inventory
          </button>
        )}
      </div>
      {mode === "add" && (
        <form
          className="settings"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const vin = String(f.get("vin")).trim().toUpperCase();
            const data = {
              vin,
              title: f.get("title"),
              description: String(f.get("description")).trim(),
              acquired: f.get("acquired"),
              ...Object.fromEntries(
                Object.keys(amounts).map((k) => [
                  k,
                  Math.round(Number(f.get(k)) * 100),
                ]),
              ),
            };
            submit(
              "",
              data,
              "Add " +
                vin +
                " as a permanent inventory record? This also saves an acquisition snapshot.",
            );
          }}
        >
          <fieldset disabled={busy}>
            <h3>Already owned vehicle</h3>
            <div className="fields">
              <label>
                Vehicle VIN
                <input
                  required
                  name="vin"
                  pattern="[A-HJ-NPR-Za-hj-npr-z0-9]{17}"
                  maxLength={17}
                  placeholder="17 characters"
                  onChange={(e) =>
                    (e.currentTarget.value =
                      e.currentTarget.value.toUpperCase())
                  }
                />
              </label>
              <label>
                Vehicle description
                <input
                  required
                  name="description"
                  maxLength={120}
                  pattern=".*\S.*"
                  placeholder="Year, make, model and trim"
                />
              </label>
              <label>
                Title type
                <select name="title">
                  <option value="clean">Clean</option>
                  <option value="salvage">Salvage</option>
                </select>
              </label>
              <label>
                Acquisition date
                <input
                  type="date"
                  name="acquired"
                  required
                  max={today}
                  defaultValue={today}
                />
              </label>
              {Object.entries(amounts).map(([k, label]) => (
                <label key={k}>
                  {label}
                  <input
                    name={k}
                    min="0"
                    step="0.01"
                    type="number"
                    max="1000000000"
                    required
                    defaultValue={
                      ["other", "repairs"].includes(k) ? "0" : undefined
                    }
                  />
                </label>
              ))}
            </div>
            <p>
              Include transport and auction fees in other acquisition costs.
              Selling costs and profit targets start at zero. Use Analyze for a
              detailed evaluation.
            </p>
            <button>Save to inventory</button>
          </fieldset>
        </form>
      )}
      {mode === "import" && (
        <>
          <h3>Saved acquisition evaluations</h3>
          {loading ? (
            <p role="status">Loading evaluations…</p>
          ) : !message && !saved.length ? (
            <>
              <p>
                No eligible deals. Save a manual evaluation for a vehicle
                outside inventory. Simulated listings are excluded.
              </p>
              <button className="alt" onClick={analyze}>
                Go to analyzer
              </button>
            </>
          ) : (
            saved.map((x) => (
              <button
                className="item"
                key={x.id}
                disabled={busy}
                onClick={() =>
                  submit(
                    "/" + x.id,
                    {},
                    "Record " +
                      x.vin +
                      " as acquired today? This adds a permanent inventory entry.",
                  )
                }
              >
                <span>
                  {x.description || x.vin}
                  <small>
                    {x.vin} · {x.title} ·{" "}
                    {new Date(x.created_at).toLocaleString()}
                  </small>
                </span>
                Import{" "}
                {(x.purchase / 100).toLocaleString("en-US", {
                  style: "currency",
                  currency: "USD",
                })}
              </button>
            ))
          )}
        </>
      )}
      {message && <p role="alert">{message}</p>}
      {mode && (
        <button
          disabled={busy || loading}
          className="icon"
          onClick={() => {
            tell("");
            choose("");
          }}
        >
          Cancel
        </button>
      )}
    </section>
  );
}
