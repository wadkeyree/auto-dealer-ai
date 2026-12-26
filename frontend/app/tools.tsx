export const terms = {
  fee_bps: "Buyer fee (%)",
  per_mile: "Transport ($/mile)",
  daily: "Holding ($/day)",
  apr_bps: "Financing APR (%)",
  roi_bps: "Minimum ROI (%)",
  reserve: "Risk reserve ($)",
};
const extras = {
  miles: "Transport distance (mi)",
  days: "Days held",
  parts: "Repair parts ($)",
  labor: "Repair labor ($)",
  reconditioning: "Reconditioning ($)",
};
export const advanced = { ...terms, ...extras };
export type Values = Record<string, string>;
const scale = (k: string) => (["days", "miles"].includes(k) ? 1 : 100);
export function pack(v: Values, settings = false) {
  return {
    auction: v.auction || "",
    ...Object.fromEntries(
      Object.keys(settings ? terms : advanced).map((k) => [
        k,
        Math.round(Number(v[k] || 0) * scale(k)),
      ]),
    ),
  };
}
export function unpack(v: Record<string, unknown>): Values {
  return {
    auction: String(v.auction || ""),
    ...Object.fromEntries(
      Object.keys(advanced).map((k) => [
        k,
        String(Number(v[k] || 0) / scale(k)),
      ]),
    ),
  };
}
export function Costs({
  value,
  change,
  settings = false,
}: {
  value: Values;
  change: (v: Values) => void;
  settings?: boolean;
}) {
  return (
    <>
      <label>
        Auction or fee plan
        <input
          value={value.auction || ""}
          maxLength={60}
          placeholder="Dealer-entered schedule"
          onChange={(e) => change({ ...value, auction: e.target.value })}
        />
      </label>
      <div className="fields">
        {Object.entries(settings ? terms : advanced).map(([k, label]) => (
          <label key={k}>
            {label}
            <input
              type="number"
              step={1 / scale(k)}
              min={0}
              max={
                k === "days"
                  ? 3650
                  : k === "miles"
                    ? 20000
                    : k === "roi_bps"
                      ? 1000
                      : k.endsWith("_bps")
                        ? 100
                        : 1000000000
              }
              placeholder="0"
              value={value[k] ?? ""}
              onChange={(e) => change({ ...value, [k]: e.target.value })}
            />
          </label>
        ))}
      </div>
      <p>
        Optional fields default to zero. Percentage and mileage charges add to
        fixed fees. APR uses simple interest on the full bid over a 365-day
        year. The reserve only affects the risk-adjusted bid.
      </p>
    </>
  );
}
export type Vehicle = {
  year: string;
  make: string;
  model: string;
  warning: string;
  specs: Record<string, string | null>;
  recalls:
    { id: string; component: string; summary: string; remedy: string }[] | null;
};
export function Specs({ vehicle: v }: { vehicle: Vehicle }) {
  return (
    <div className="specs">
      <h2>
        {[v.year, v.make, v.model].filter(Boolean).join(" ") ||
          "Incomplete decode"}
      </h2>
      <small>NHTSA vPIC · {v.warning || "Confirm against the vehicle"}</small>
      <dl>
        {Object.entries(v.specs).map(([k, x]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>
              {x && k === "Displacement (L)" && Number(x)
                ? Number(x).toFixed(2)
                : x || "Not reported"}
            </dd>
          </div>
        ))}
      </dl>
      <details>
        <summary>
          {v.recalls === null
            ? "Recall service unavailable"
            : v.recalls.length + " model recall campaigns"}
        </summary>
        <p>
          Year, make and model matches only. These do not confirm applicability
          or repair status for this VIN.
        </p>
        {v.recalls?.map((r, i) => (
          <details key={i}>
            <summary>
              {r.id} · {r.component}
            </summary>
            <p>{r.summary}</p>
            <p>{r.remedy}</p>
          </details>
        ))}
      </details>
      <a href="https://www.nhtsa.gov/recalls" target="_blank" rel="noreferrer">
        Check open recalls by VIN at NHTSA ↗
      </a>
    </div>
  );
}
