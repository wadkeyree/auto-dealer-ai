import { useState } from "react";
import { Plus, Trash2, ArrowRight } from "lucide-react";

type Listing = {
  reference: string;
  observed: string;
  title: string;
  mileage: number;
  price: number;
};
export type Market = {
  vehicle: string;
  region: string;
  mileage: number;
  title: string;
  basis: string;
  listings: Listing[];
};
export type Quote = {
  as_of: string;
  count: number;
  median: number | null;
  low: number | null;
  high: number | null;
  exclusions: string[][];
  wide_spread: boolean;
};
type Row = Omit<Listing, "mileage" | "price"> & {
  mileage: string;
  price: string;
};

function empty(title: string): Row {
  return {
    reference: "",
    observed: new Date().toISOString().slice(0, 10),
    title,
    mileage: "",
    price: "",
  };
}
const usd = (price: number) =>
  (price / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });
export function MarketPanel({
  description,
  title,
  seed,
  apply,
  estimate,
  busy,
  lock,
  sample,
}: {
  description: string;
  title: string;
  seed?: Market;
  apply: (data: Market, result: Quote) => void;
  estimate: (data: Market) => Promise<Quote>;
  busy: boolean;
  lock: (value: boolean) => void;
  sample: boolean;
}) {
  const [vehicle, setVehicle] = useState(seed?.vehicle || description);
  const [region, setRegion] = useState(seed?.region || "");
  const [mileage, setMileage] = useState(seed ? String(seed.mileage) : "");
  const [basis, setBasis] = useState(seed?.basis || "asking");
  const [rows, setRows] = useState<Row[]>(() =>
    seed
      ? seed.listings.map((x) => ({
          ...x,
          price: (x.price / 100).toFixed(2),
          mileage: String(x.mileage),
        }))
      : Array.from({ length: 3 }, () => empty(title)),
  );
  const [result, setResult] = useState<Quote>();
  const [error, fail] = useState("");
  const reset = () => {
    setResult(undefined);
    fail("");
  };
  const edit = (i: number, values: Partial<Row>) => {
    reset();
    setRows(rows.map((x, j) => (i === j ? { ...x, ...values } : x)));
  };
  function payload(): Market {
    return {
      vehicle: vehicle.trim(),
      title,
      region: region.trim(),
      basis,
      mileage: Number(mileage),
      listings: rows.map((x) => ({
        ...x,
        reference: x.reference.trim(),
        mileage: Number(x.mileage),
        price: Math.round(Number(x.price) * 100),
      })),
    };
  }
  async function calculate() {
    reset();
    const data = payload();
    if (
      new Set(
        data.listings.map((x) =>
          x.reference.toLowerCase().replace(/\s+/g, " "),
        ),
      ).size !== rows.length
    ) {
      fail("Use a unique source or stock number for each listing.");
      return;
    }
    lock(true);
    try {
      setResult(await estimate(data));
    } catch (e) {
      fail((e as Error).message);
    } finally {
      lock(false);
    }
  }
  const kind = basis === "sold" ? "sale" : "asking";
  return (
    <form
      className="desk valuation"
      onSubmit={(e) => {
        e.preventDefault();
        calculate();
      }}
    >
      <fieldset disabled={busy}>
        <section>
          <h2>
            Subject vehicle{" "}
            <em>
              {sample ? "Simulated · " : ""}
              {title} title
            </em>
          </h2>
          <p>
            Use local vehicles of the same year, model, trim and condition. You
            select the matches. Set the title in Analyze.
          </p>
          <div className="fields">
            <label>
              Year, model & trim
              <input
                required
                pattern=".*\S.*"
                maxLength={120}
                value={vehicle}
                onChange={(e) => {
                  reset();
                  setVehicle(e.target.value);
                }}
              />
            </label>
            <label>
              Market area
              <input
                required
                pattern=".*\S.*"
                placeholder="City or ZIP"
                maxLength={120}
                value={region}
                onChange={(e) => {
                  reset();
                  setRegion(e.target.value);
                }}
              />
            </label>
            <label>
              Subject mileage
              <input
                required
                type="number"
                min="0"
                max="2000000"
                value={mileage}
                onChange={(e) => {
                  reset();
                  setMileage(e.target.value);
                }}
              />
            </label>
            <label>
              Price type
              <select
                value={basis}
                onChange={(e) => {
                  reset();
                  setBasis(e.target.value);
                }}
              >
                <option value="asking">Asking prices</option>
                <option value="sold">Reported sales</option>
              </select>
            </label>
          </div>
        </section>
        {rows.map((r, i) => (
          <section key={i} aria-label={"Comparable " + (i + 1)}>
            <h2>
              Comparable {i + 1}
              <button
                type="button"
                className="icon"
                disabled={rows.length === 1}
                aria-label={"Remove comparable " + (i + 1)}
                onClick={() => {
                  reset();
                  setRows(rows.filter((_, j) => j !== i));
                }}
              >
                <Trash2 />
              </button>
            </h2>
            <label>
              Listing reference
              <input
                required
                pattern=".*\S.*"
                placeholder="Source and stock number"
                maxLength={160}
                value={r.reference}
                onChange={(e) => edit(i, { reference: e.target.value })}
              />
            </label>
            <div className="fields">
              <label>
                Observed on
                <input
                  type="date"
                  required
                  value={r.observed}
                  onChange={(e) => edit(i, { observed: e.target.value })}
                />
              </label>
              <label>
                Title
                <select
                  value={r.title}
                  onChange={(e) => edit(i, { title: e.target.value })}
                >
                  <option value="clean">Clean</option>
                  <option value="salvage">Salvage</option>
                </select>
              </label>
              <label>
                Mileage
                <input
                  type="number"
                  min="0"
                  max="2000000"
                  required
                  value={r.mileage}
                  onChange={(e) => edit(i, { mileage: e.target.value })}
                />
              </label>
              <label>
                Price ($)
                <input
                  type="number"
                  min=".01"
                  step=".01"
                  max="1000000000"
                  required
                  value={r.price}
                  onChange={(e) => edit(i, { price: e.target.value })}
                />
              </label>
            </div>
            {result && <p>{result.exclusions[i].join(" · ") || "Included"}</p>}
          </section>
        ))}
        <div className="row">
          <button
            type="button"
            className="alt"
            disabled={rows.length >= 20}
            onClick={() => {
              reset();
              setRows([...rows, empty(title)]);
            }}
          >
            <Plus />
            Add listing
          </button>
          <button>Estimate value</button>
        </div>
      </fieldset>
      <aside>
        <section className="summary" aria-live="polite">
          <small>MEDIAN {kind.toUpperCase()} PRICE</small>
          <b>{result?.median != null ? usd(result.median) : "—"}</b>
          <p>
            {result
              ? result.count +
                " of " +
                rows.length +
                " included · " +
                result.as_of
              : "Dealer-entered comparisons"}
          </p>
          {result?.median != null && (
            <>
              <div className="pair">Lowest {usd(result.low!)}</div>
              <div className="pair">Highest {usd(result.high!)}</div>
            </>
          )}
        </section>
        <section>
          <h2>Pricing evidence</h2>
          <p>
            At least three distinct listings must match the title, fall within
            20,000 miles of the subject and be observed in the past 90 days.
          </p>
          <p>
            No live pricing feed.{" "}
            {basis === "asking"
              ? "Asking prices may differ from final sale prices."
              : "Sales are reported by the dealer."}
          </p>
          {error && <p role="alert">{error}</p>}
          {result &&
            result.exclusions.map((reasons, i) =>
              reasons.length ? (
                <p key={i}>
                  #{i + 1} excluded · {reasons.join(", ")}
                </p>
              ) : null,
            )}
          {result && result.median === null && (
            <p>Insufficient matches. Add or correct listings.</p>
          )}
          {result?.wide_spread && (
            <p>
              Wide range. Prices span more than 25% of the median. Check vehicle
              condition and trim.
            </p>
          )}
          {result?.median != null && (
            <>
              <p>
                Replace expected resale and vehicle description in the current
                deal. Save the evaluation to keep these listings.
              </p>
              <button type="button" onClick={() => apply(payload(), result)}>
                Use median as resale <ArrowRight />
              </button>
            </>
          )}
        </section>
      </aside>
    </form>
  );
}
