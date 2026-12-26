import { useState } from "react";

export type Prediction = {
  id: string;
  provider: string;
  created_at: string;
  price: number;
  zip: string;
  miles: number;
};
type Assessment = {
  outcome: string;
  net: number;
  downside: number;
  ceiling: number | null;
  headroom: number | null;
  warnings: string[];
  comparisons: {
    label: string;
    price: number;
    gap: number;
    benchmark_profit: number;
  }[];
};
export type Review = {
  checks: string[];
  ai_status: string;
  questions: string | null;
  assessment: Assessment;
};
const cash = (cents: number) =>
  (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });

export function Findings({ review }: { review: Review }) {
  const a = review.assessment;
  return (
    <>
      {a && (
        <>
          <h3>{a.outcome}</h3>
          {Object.entries({
            "Expected profit": a.net,
            "Downside profit": a.downside,
            "Risk-adjusted bid": a.ceiling,
            "Bid headroom": a.headroom,
          }).map(([label, value]) => (
            <div key={label} className="pair">
              {label}
              <strong>{value === null ? "No viable bid" : cash(value)}</strong>
            </div>
          ))}
          {a.comparisons.map((c) => (
            <div key={c.label}>
              <h3>{c.label}</h3>
              <strong>{cash(c.price)}</strong>
              <p>
                {c.gap === 0
                  ? "Resale matches the benchmark."
                  : "Resale is " +
                    cash(Math.abs(c.gap)) +
                    (c.gap > 0 ? " above" : " below") +
                    " this benchmark."}{" "}
                Projected profit at this price is {cash(c.benchmark_profit)}.
              </p>
            </div>
          ))}
          {a.warnings.map((w) => (
            <p key={w}>{w}</p>
          ))}
        </>
      )}
      <h3>Due diligence</h3>
      {review.checks.map((c) => (
        <p key={c}>{c}</p>
      ))}
      <small>AI commentary · {review.ai_status}</small>
      {review.questions && <p>{review.questions}</p>}
    </>
  );
}

export function Retail({
  vin,
  eligible,
  enabled,
  check,
  lookup,
  detach,
  apply,
  lock,
  busy,
}: {
  vin: string;
  eligible: boolean;
  enabled: boolean;
  check?: Prediction;
  lookup: (miles: number, zip: string) => Promise<void>;
  detach: () => void;
  apply: () => void;
  lock: (b: boolean) => void;
  busy: boolean;
}) {
  const [zip, setZip] = useState(check?.zip || "");
  const [miles, setMiles] = useState(check ? String(check.miles) : "");
  const [error, notify] = useState("");
  const expired =
    !!check && Date.now() - Date.parse(check.created_at) > 86400000;
  return (
    <section>
      <h2>
        MarketCheck retail prediction{" "}
        <em>{enabled ? "On demand" : "Disabled"}</em>
      </h2>
      {check && (
        <>
          <p>
            {check.provider} · {check.miles.toLocaleString()} mi · ZIP{" "}
            {check.zip} · {new Date(check.created_at).toLocaleString()}
          </p>
          <h3>
            {cash(check.price)} {expired ? " · Expired" : ""}
          </h3>
          <div className="row">
            {!expired && (
              <button disabled={busy} onClick={apply}>
                Use retail estimate
              </button>
            )}
            <button disabled={busy} className="alt" onClick={detach}>
              Detach
            </button>
          </div>
        </>
      )}
      {!enabled ? (
        <p>
          No paid lookups enabled. You can still use dealer comparisons below.
        </p>
      ) : !eligible ? (
        <p>
          Enter a 17-character VIN in a manual clean-title deal in Analyze.
          Lookups require buyer or owner access.
        </p>
      ) : (
        <form
          className="settings"
          onSubmit={async (e) => {
            e.preventDefault();
            if (
              !confirm(
                "Send VIN " +
                  vin +
                  ", mileage and ZIP to MarketCheck? This may incur a provider charge.",
              )
            )
              return;
            notify("");
            lock(true);
            try {
              await lookup(Number(miles), zip);
            } catch (e) {
              notify((e as Error).message);
            } finally {
              lock(false);
            }
          }}
        >
          <fieldset disabled={busy}>
            <p>
              {vin} · Independent dealer estimate. A modeled retail price does
              not confirm condition or a completed sale. Checks expire after 24
              hours.
            </p>
            <div className="fields">
              <label>
                Odometer (mi)
                <input
                  required
                  type="number"
                  min="0"
                  max="2000000"
                  value={miles}
                  onChange={(e) => setMiles(e.target.value)}
                />
              </label>
              <label>
                US ZIP
                <input
                  required
                  pattern="[0-9]{5}"
                  maxLength={5}
                  inputMode="numeric"
                  value={zip}
                  onChange={(e) => setZip(e.target.value)}
                />
              </label>
            </div>
            <p>
              Requesting a new price replaces the attached benchmark on success.
              It does not change resale automatically.
            </p>
            <button>Request retail price</button>
          </fieldset>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
