import { useState } from "react";
import type { Inputs } from "./page";
type Row = {
  inputs: Inputs;
  expected: number;
  conservative: number;
  buffered: number;
  ceiling: number | null;
};
const usd = (c: number | null) =>
  c === null
    ? "No viable bid"
    : (c / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });
const header =
  "vin,description,title,purchase,auction_fees,transport,repairs,other,selling,resale,target_profit,reserve\r\n";
export function Opportunities({
  api,
  path,
  load,
  busy,
  lock,
}: {
  api: <T>(url: string, data?: object) => Promise<T>;
  path: string;
  load: (x: Inputs) => void;
  busy: boolean;
  lock: (b: boolean) => void;
}) {
  const [rows, set] = useState<Row[]>([]);
  const [query, search] = useState("");
  const [filter, choose] = useState("");
  const [error, show] = useState("");
  const matches = rows.filter(
    ({ inputs: i }) =>
      (!filter || i.title === filter) &&
      (i.description + " " + i.vin).toLowerCase().includes(query.toLowerCase()),
  );
  return (
    <section className="opportunities">
      <h2>Acquisition opportunities</h2>
      <p>
        Compare up to 250 authorized listings. Use one row per VIN, clean or
        salvage titles and explicit USD amounts including zeros. Include all
        fees, holding and financing costs in the totals you enter. Dealership
        defaults are excluded. No bids or purchases are submitted.
      </p>
      <a
        download="opportunities.csv"
        href={"data:text/csv;charset=utf-8," + encodeURIComponent(header)}
      >
        Download CSV template
      </a>
      <form
        className="settings"
        onSubmit={async (e) => {
          e.preventDefault();
          const file = new FormData(e.currentTarget).get("csv") as File;
          show("");
          set([]);
          search("");
          choose("");
          if (file.size > 250000 || !file.size) {
            show("Choose a nonempty file up to 250 KB.");
            return;
          }
          lock(true);
          try {
            set(
              await api<Row[]>(path + "/opportunities", {
                content: await file.text(),
              }),
            );
          } catch (e) {
            show((e as Error).message);
          } finally {
            lock(false);
          }
        }}
      >
        <label>
          Opportunity CSV
          <input
            required
            type="file"
            name="csv"
            accept=".csv"
            onChange={() => {
              set([]);
              show("");
            }}
            disabled={busy}
          />
        </label>
        <button disabled={busy}>Rank opportunities</button>
      </form>
      <p role="status">{error}</p>
      {!!rows.length && (
        <>
          <h3>
            {matches.length} of {rows.length} vehicles
          </h3>
          <p>
            Ranked by conservative profit after reserve. The conservative case
            lowers resale by 10% and raises repairs by 25%. Open a row in
            Analyze to edit or save. Leaving this screen clears the file
            results.
          </p>
          <div className="fields">
            <label>
              Search opportunities
              <input
                type="search"
                value={query}
                onChange={(e) => search(e.target.value)}
              />
            </label>
            <label>
              Title filter
              <select value={filter} onChange={(e) => choose(e.target.value)}>
                <option value="">All titles</option>
                <option value="clean">Clean</option>
                <option value="salvage">Salvage</option>
              </select>
            </label>
          </div>
          {matches.map((r) => (
            <button
              key={r.inputs.vin}
              className="item"
              onClick={() => load(r.inputs)}
            >
              <span>
                {r.inputs.description}
                <small>
                  {r.inputs.vin} · {r.inputs.title}
                </small>
                <small>
                  Expected {usd(r.expected)} · Conservative{" "}
                  {usd(r.conservative)}
                </small>
                <small>
                  Expected bid ceiling with reserve {usd(r.ceiling)}
                </small>
              </span>
              <span>
                {usd(r.buffered)}
                <small>After reserve</small>
              </span>
            </button>
          ))}
        </>
      )}
    </section>
  );
}
