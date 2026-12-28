import { useEffect, useState } from "react";

type Lines = Record<string, number>;
type Entry = {
  id: string;
  day: string;
  category: string;
  memo: string;
  lines: Lines;
  reverses?: string;
  deal_id?: string;
  vehicle_id?: string;
  actor?: string;
  posted_at?: string;
};
type Books = {
  trades: Record<
    string,
    { vin: string; value: number; received: string; resale: string | null }
  >;
  bank: {
    id: string;
    day: string;
    reference: string;
    description: string;
    cents: number;
    entry_id: string | null;
  }[];
  entries: Entry[];
  inventory_categories: string[];
  vehicles: Record<
    string,
    {
      vin: string;
      acquired: string;
      paid: number;
      estimated: number;
      projected: number;
      sold?: string;
      trade_basis?: number;
      actual?: number;
      investment?: number;
      selling?: number;
    }
  >;
  today: string;
  directions: Lines;
  settlements: string[];
  income: string[];
  expenses: string[];
  deals: Record<
    string,
    {
      vin: string;
      day: string;
      price: number;
      allowance: number;
      taxable: number;
      tax: number;
      remaining: Lines;
    }
  >;
};
const usd = (n: number) =>
  (n / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });
function totals(entries: Entry[]) {
  const result: Lines = {};
  for (const e of entries)
    for (const [k, v] of Object.entries(e.lines))
      result[k] = (result[k] || 0) + v;
  return result;
}
function exportJournal(entries: Entry[], vehicles: Books["vehicles"]) {
  const rows = [
    [
      "Date UTC",
      "Entry",
      "Deal",
      "VIN",
      "Reverses",
      "Memo",
      "Account",
      "Debit USD",
      "Credit USD",
      "Actor",
      "Recorded UTC",
    ],
    ...entries.flatMap((e) =>
      Object.entries(e.lines).map(([k, v]) => [
        e.day,
        e.id,
        e.deal_id || "",
        e.vehicle_id ? vehicles[e.vehicle_id].vin : "",
        e.reverses || "",
        e.memo,
        k,
        v > 0 ? (v / 100).toFixed(2) : "",
        v < 0 ? (-v / 100).toFixed(2) : "",
        e.actor || "",
        e.posted_at || "",
      ]),
    ),
  ];
  downloadCsv("journal.csv", rows);
}
function downloadCsv(file: string, rows: string[][]) {
  const csv = rows
    .map((row) =>
      row
        .map(
          (s) =>
            '"' +
            (/^\s*[=+@-]/.test(s) ? "'" : "") +
            s.replaceAll('"', '""') +
            '"',
        )
        .join(","),
    )
    .join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  a.download = file;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
export function Accounting({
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
  const [books, set] = useState<Books>();
  const [message, show] = useState("");
  const [start, from] = useState(""),
    [end, to] = useState("");
  const [category, choose] = useState("Rent"),
    [sale, select] = useState("");
  const [retry, refresh] = useState(0);
  const [key, reset] = useState("");
  useEffect(() => {
    let live = true;
    api<Books>(path)
      .then((b) => {
        if (live) {
          set(b);
          reset(crypto.randomUUID());
          show("");
        }
      })
      .catch((e) => {
        if (live) show(e.message);
      });
    return () => {
      live = false;
    };
  }, [api, path, retry]);
  async function save(url: string, data: object, success: string) {
    lock(true);
    show("");
    try {
      set(await api<Books>(url, data));
      reset(crypto.randomUUID());
      select("");
      show(success);
    } catch (e) {
      show((e as Error).message);
    } finally {
      lock(false);
    }
  }
  if (!books)
    return (
      <section role="status">
        {message || "Loading accounting…"}
        {message && <button onClick={() => refresh(retry + 1)}>Retry</button>}
      </section>
    );
  const { entries, deals, today, directions, settlements, income, expenses } =
    books;
  const settlement = settlements.includes(category);
  const inventory = books.inventory_categories.includes(category);
  const stock = Object.entries(books.vehicles);
  const vehicle = books.vehicles[sale];
  const deal = deals[sale];
  const invalid = !!(start && end && start > end);
  const period = entries.filter(
    (e) => (!start || e.day >= start) && (!end || e.day <= end),
  );
  const sums = totals(period);
  const sum = (accounts: string[]) =>
    accounts.reduce((n, k) => n + (sums[k] || 0), 0);
  const net = -sum(income) - sum(expenses);
  const opening = start
    ? totals(entries.filter((e) => e.day < start)).Cash || 0
    : 0;
  const asOf = end || today;
  const balances = totals(entries.filter((e) => e.day <= asOf));
  const assets = [
    "Cash",
    "Vehicle inventory",
    "Trade inventory",
    "Sale receipts pending",
  ];
  const liabilities = settlements.filter((k) => k !== "Sale receipts pending");
  const balance = (keys: string[]) =>
    keys.reduce((n, k) => n + (balances[k] || 0), 0);
  const earnings = -balance([...income, ...expenses]) || 0;
  const capital = -balance(["Owner contribution", "Owner draw"]) || 0;
  const onHand = stock.filter(
    ([, v]) => v.acquired <= asOf && (!v.sold || v.sold > asOf),
  );
  const sold = stock.filter(
    ([, v]) => v.sold && v.sold <= asOf && v.sold >= start,
  );
  const paid: Lines = {};
  for (const e of entries)
    if (e.day <= asOf && e.vehicle_id)
      paid[e.vehicle_id] =
        (paid[e.vehicle_id] || 0) + (e.lines["Vehicle inventory"] || 0);
  const corrections = new Set(entries.map((e) => e.reverses));
  const flow = period.filter((e) => !e.reverses && !corrections.has(e.id));
  const incoming = flow.reduce((n, e) => n + Math.max(0, e.lines.Cash || 0), 0);
  const cash = sums.Cash || 0;
  const pair = (k: string, n: number) => (
    <div key={k} className="pair">
      <span>{k}</span>
      <strong>{usd(n)}</strong>
    </div>
  );
  return (
    <div className="books">
      <h2>Accounting</h2>
      <p>
        Completed sales appear automatically. Record actual receipts and
        payments once per sale. Cash starts at zero. Dates use UTC.
      </p>
      {!invalid && (
        <section>
          <h3>Inventory and vehicle profit</h3>
          <p>
            On hand through {asOf} · {onHand.length} vehicles. Paid amounts
            exclude unpaid costs and trade values.
          </p>
          {pair("Paid inventory", balances["Vehicle inventory"] || 0)}
          <details>
            <summary>
              Trade inventory through {asOf} ·{" "}
              {usd(balances["Trade inventory"] || 0)}
            </summary>
            <p>
              Enter each received trade in Inventory with its recorded value as
              purchase price. Skip the inventory purchase cash payment. Only
              record additional cash costs.
            </p>
            {Object.entries(books.trades)
              .filter(([, t]) => t.received <= asOf)
              .map(([id, t]) => (
                <p key={id}>
                  {t.vin} · {usd(t.value)} ·{" "}
                  {t.resale && deals[t.resale].day <= asOf
                    ? "Resold"
                    : stock.some(
                          ([, v]) => v.vin === t.vin && v.acquired <= asOf,
                        )
                      ? "In inventory"
                      : "Awaiting intake"}
                </p>
              ))}
          </details>
          {onHand.map(([id, v]) => (
            <details key={id}>
              <summary>
                {v.vin} · {usd(paid[id] || 0)} paid
              </summary>
              {pair("Original investment estimate", v.estimated)}
              {pair("Projected gross profit", v.projected)}
              {books.inventory_categories.map((k) =>
                pair(
                  k,
                  entries.reduce(
                    (n, e) =>
                      e.day <= asOf && e.vehicle_id === id && e.category === k
                        ? n + e.lines["Vehicle inventory"]
                        : n,
                    0,
                  ),
                ),
              )}
            </details>
          ))}
          <p>
            Completed in period · {sold.length} sales. Gross profit uses
            verified costs before dealership overhead.
          </p>
          {pair(
            "Realized gross profit",
            sold.reduce((n, [, v]) => n + v.actual!, 0),
          )}
          {sold.map(([id, v]) => (
            <details key={id}>
              <summary>
                {v.vin} · Sold {v.sold} · {usd(v.actual!)}
              </summary>
              {pair("Paid before sale", v.paid)}
              {v.trade_basis
                ? pair("Received trade value", v.trade_basis)
                : null}
              {pair("Verified investment", v.investment!)}
              {pair("Selling expenses", v.selling!)}
              {pair("Projected gross profit", v.projected)}
              {pair("Actual gross profit", v.actual!)}
              {pair("Difference from projection", v.actual! - v.projected)}
            </details>
          ))}
        </section>
      )}
      <div className="desk">
        <section>
          <h3>Record cash</h3>
          <form
            key={key}
            className="settings"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              void save(
                path,
                {
                  id: key,
                  day: f.get("day"),
                  category,
                  memo: f.get("memo"),
                  deal_id: settlement ? sale : null,
                  vehicle_id: inventory ? sale : null,
                  cents: Math.round(Number(f.get("amount")) * 100),
                },
                "Recorded. Check the report dates if the entry is hidden.",
              );
            }}
          >
            <fieldset disabled={busy}>
              <label>
                Cash category
                <select
                  value={category}
                  onChange={(e) => {
                    choose(e.target.value);
                    select("");
                    show("");
                  }}
                >
                  {Object.entries(directions).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v > 0 ? "In" : "Out"} · {k}
                    </option>
                  ))}
                </select>
              </label>
              {inventory ? (
                <>
                  <label>
                    Inventory vehicle
                    <select
                      required
                      value={sale}
                      onChange={(e) => select(e.target.value)}
                    >
                      <option value="">Select an unsold vehicle</option>
                      {stock
                        .filter(([, v]) => !v.sold)
                        .map(([id, v]) => (
                          <option key={id} value={id}>
                            {v.vin} · {usd(v.paid)} paid
                          </option>
                        ))}
                    </select>
                  </label>
                  <p>
                    Record only actual payments since intake. Inventory
                    estimates and work logs do not post cash. Include these
                    payments in the full investment at sale. Completion locks
                    them.
                  </p>
                  {vehicle && (
                    <p>
                      Intake {vehicle.acquired} · Original estimate{" "}
                      {usd(vehicle.estimated)}
                    </p>
                  )}
                </>
              ) : settlement ? (
                <>
                  <label>
                    Completed sale
                    <select
                      required
                      value={sale}
                      onChange={(e) => select(e.target.value)}
                    >
                      <option value="">Select an outstanding sale</option>
                      {Object.entries(deals)
                        .filter(([, d]) => d.remaining[category] > 0)
                        .map(([id, d]) => (
                          <option key={id} value={id}>
                            {d.vin} · {usd(d.remaining[category])}
                          </option>
                        ))}
                    </select>
                  </label>
                  <p>
                    {deal
                      ? "Remaining " + usd(deal.remaining[category])
                      : "Only sales with an outstanding balance are listed."}
                  </p>
                </>
              ) : (
                <p>
                  Exclude vehicle and selling costs already in a sale. Use Deal
                  costs due for those payments.
                </p>
              )}
              <label>
                Posting date
                <input
                  name="day"
                  required
                  type="date"
                  defaultValue={today}
                  min={vehicle?.acquired || deal?.day}
                  max={today}
                />
              </label>
              <label>
                Cash amount ($)
                <input
                  name="amount"
                  required
                  type="number"
                  min=".01"
                  step=".01"
                  max={deal ? deal.remaining[category] / 100 : 1e9}
                />
              </label>
              <label>
                Reference or memo
                <input name="memo" required maxLength={160} pattern=".*\S.*" />
              </label>
              <button>
                Post {directions[category] > 0 ? "receipt" : "payment"}
              </button>
            </fieldset>
          </form>
          <p role="status">{message}</p>
        </section>
        <section>
          <h3>Reporting period</h3>
          <div className="fields">
            <label>
              From date
              <input
                type="date"
                value={start}
                onChange={(e) => from(e.target.value)}
              />
            </label>
            <label>
              Through date
              <input
                type="date"
                value={end}
                onChange={(e) => to(e.target.value)}
              />
            </label>
          </div>
          <button
            className="alt"
            onClick={() => {
              from("");
              to("");
            }}
          >
            All dates
          </button>
          {invalid ? (
            <p role="alert">Choose an end date on or after the start date.</p>
          ) : (
            <>
              <h3>Profit and loss</h3>
              {income.map((k) => pair(k, -(sums[k] || 0)))}
              {pair("Total revenue", -sum(income))}
              {expenses.map((k) => pair(k, sums[k] || 0))}
              {pair("Total expenses", sum(expenses))}
              {pair("Net income", net)}
              <h3>Recorded cash flow</h3>
              {pair("Opening cash", opening)}
              {pair("Cash in", incoming)}
              {pair("Cash out", incoming - cash)}
              {pair("Net cash flow", cash)}
              {pair("Closing cash", opening + cash)}
            </>
          )}
        </section>
      </div>
      <Bank
        books={books}
        path={path + "/bank"}
        busy={busy}
        save={save}
        message={message}
      />
      {!invalid && (
        <section>
          <Statements books={books} start={start} asOf={asOf} />
          <details>
            <summary>Balance sheet · {asOf}</summary>
            <p>
              All recorded balances through this date, including entries before
              the period. Resale of a previously received trade clears its
              recorded value against verified investment.
            </p>
            {assets.map((k) => pair(k, balances[k] || 0))}
            {pair("Total assets", balance(assets))}
            {liabilities.map((k) => pair(k, -balances[k] || 0))}
            {pair("Total liabilities", -balance(liabilities) || 0)}
            {pair("Net owner contributions", capital)}
            {pair("Cumulative earnings", earnings)}
            {pair(
              "Liabilities and equity",
              capital + earnings - balance(liabilities),
            )}
          </details>
          <div className="row stockbar">
            <h3>Journal</h3>
            <button
              className="alt"
              disabled={!period.length}
              onClick={() => exportJournal(period, books.vehicles)}
            >
              Export journal CSV
            </button>
          </div>
          {!period.length && <p>No entries in this period.</p>}
          {period.map((e) => {
            const reversed = corrections.has(e.id);
            return (
              <details key={e.id}>
                <summary>
                  {e.day} ·{" "}
                  {e.reverses ? "Reversal · " : reversed ? "Reversed · " : ""}
                  {e.category} · {e.memo}
                </summary>
                {e.actor && (
                  <p>
                    {e.actor} · {e.posted_at}{" "}
                    {e.vehicle_id
                      ? books.vehicles[e.vehicle_id].vin
                      : e.deal_id && deals[e.deal_id].vin}
                  </p>
                )}
                {Object.entries(e.lines).map(([k, v]) =>
                  pair((v > 0 ? "Debit · " : "Credit · ") + k, Math.abs(v)),
                )}
                {e.actor &&
                  !e.reverses &&
                  !reversed &&
                  !(e.vehicle_id && books.vehicles[e.vehicle_id].sold) && (
                    <button
                      disabled={busy}
                      className="alt"
                      onClick={() => {
                        if (
                          confirm(
                            "Reverse this entry on its original date? Both records will remain visible.",
                          )
                        )
                          void save(
                            path + "/" + e.id + "/reverse",
                            {},
                            "Entry reversed.",
                          );
                      }}
                    >
                      Reverse entry
                    </button>
                  )}
              </details>
            );
          })}
        </section>
      )}
    </div>
  );
}

function Bank({
  books,
  path,
  busy,
  save,
  message,
}: {
  books: Books;
  path: string;
  busy: boolean;
  save: (url: string, data: object, success: string) => Promise<void>;
  message: string;
}) {
  const [error, setError] = useState("");
  const { bank, entries } = books;
  const used = new Set(bank.map((r) => r.entry_id));
  const reversed = new Set(entries.map((e) => e.reverses));
  const available = entries.filter(
    (e) =>
      e.lines.Cash && !e.reverses && !reversed.has(e.id) && !used.has(e.id),
  );
  const unmatched = bank.filter((r) => !r.entry_id);
  const difference =
    bank.reduce((a, r) => a + r.cents, 0) -
    entries.reduce((a, e) => a + (e.lines.Cash || 0), 0);
  return (
    <section className="bank">
      <details>
        <summary>
          Bank reconciliation · {unmatched.length} unmatched bank rows
        </summary>
        <p>
          Compare all imported activity against all recorded cash, across all
          dates. Import a UTF-8 CSV for one account with the header{" "}
          <code>date,reference,description,amount</code>. Use YYYY-MM-DD, unique
          references and signed dollars. Payments are negative. Maximum 1,000
          rows.
        </p>
        <form
          className="settings"
          onSubmit={async (e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const file = new FormData(form).get("statement") as File;
            setError("");
            if (!file.size || file.size > 500000) {
              setError("Choose a nonempty CSV up to 500 KB.");
              return;
            }
            try {
              const content = await file.text();
              await save(
                path,
                { content },
                "Bank transactions imported. Review each match.",
              );
              form.reset();
            } catch {
              setError("Could not read CSV.");
            }
          }}
        >
          <label>
            Statement CSV
            <input type="file" required accept=".csv" name="statement" />
          </label>
          <button disabled={busy}>Import statement</button>
        </form>
        <p role="status">{error || message}</p>
        <h3>
          {!bank.length
            ? "No statement imported"
            : !unmatched.length && !available.length
              ? "All transactions matched"
              : "Review outstanding transactions"}
        </h3>
        <div className="pair">
          <span>Bank activity minus journal cash flow</span>
          <strong>{usd(difference)}</strong>
        </div>
        <p>{available.length} unmatched cash entries</p>
        {available.map((e) => (
          <p key={e.id}>
            {e.day} · {e.memo} · {usd(e.lines.Cash)}
          </p>
        ))}
        {bank.map((row) => {
          const linked = entries.find((e) => e.id === row.entry_id);
          const url = path + "/" + row.id;
          const options = available.filter((e) => e.lines.Cash === row.cents);
          return (
            <details key={row.id}>
              <summary>
                {linked ? "Matched" : "Review"} · {row.day} · {row.reference} ·{" "}
                {row.description} · {usd(row.cents)}
              </summary>
              {linked ? (
                <>
                  <p>
                    {linked.day} · {linked.memo}
                  </p>
                  <button
                    disabled={busy}
                    onClick={() =>
                      save(
                        url,
                        { entry: null, previous: row.entry_id },
                        "Match removed.",
                      )
                    }
                  >
                    Unmatch
                  </button>
                </>
              ) : (
                <>
                  {options.length ? (
                    <form
                      className="settings"
                      onSubmit={(e) => {
                        e.preventDefault();
                        void save(
                          url,
                          {
                            entry: new FormData(e.currentTarget).get("entry"),
                            previous: null,
                          },
                          "Transaction matched.",
                        );
                      }}
                    >
                      <label>
                        Matching cash entry
                        <select name="entry" required defaultValue="">
                          <option value="">Select an entry</option>
                          {options.map((e) => (
                            <option key={e.id} value={e.id}>
                              {e.day} · {e.memo} · {e.id.slice(0, 8)}
                            </option>
                          ))}
                        </select>
                      </label>
                      <button disabled={busy}>Confirm match</button>
                    </form>
                  ) : (
                    <p>Record a cash entry with this signed amount first.</p>
                  )}
                  <button
                    className="alt"
                    disabled={busy}
                    onClick={() => {
                      if (
                        confirm(
                          "Remove this imported row? The journal stays unchanged.",
                        )
                      )
                        void save(url + "/remove", {}, "Bank row removed.");
                    }}
                  >
                    Remove bank row
                  </button>
                </>
              )}
            </details>
          );
        })}
      </details>
    </section>
  );
}

function Statements({
  books,
  start,
  asOf,
}: {
  books: Books;
  start: string;
  asOf: string;
}) {
  const { entries, deals, settlements } = books;
  const through = entries.filter((e) => e.day <= asOf);
  const grouped = new Map<string, Entry[]>();
  for (const e of through)
    if (e.deal_id) {
      const rows = grouped.get(e.deal_id) || [];
      rows.push(e);
      grouped.set(e.deal_id, rows);
    }
  const open = Array.from(grouped, ([id, rows]) => {
    const deal = deals[id];
    const days = Math.floor(
      (Date.parse(asOf) - Date.parse(deal.day)) / 86400000,
    );
    const lines = totals(rows);
    return settlements.flatMap((k) =>
      lines[k]
        ? [{ id, vin: deal.vin, days, category: k, amount: lines[k] }]
        : [],
    );
  })
    .flat()
    .sort((a, b) => b.days - a.days);
  const sold = Object.entries(deals).filter(
    ([, v]) => v.day >= start && v.day <= asOf,
  );
  const dollars = (c: number) => (c / 100).toFixed(2);
  const taxRows = [
    [
      "Sale date UTC",
      "Deal",
      "VIN",
      "Price USD",
      "Allowance USD",
      "Taxable USD",
      "Sales tax USD",
    ],
    ...sold.map(([id, d]) => [
      d.day,
      id,
      d.vin,
      ...[d.price, d.allowance, d.taxable, d.tax].map(dollars),
    ]),
  ];
  const trial = totals(through);
  const accounts = Object.keys(trial).sort();
  return (
    <details>
      <summary>Sale receivables, payables and reports</summary>
      <p>
        Outstanding through {asOf}. Age is days since sale. Positive balances
        are receivables and negative balances are payables.
      </p>
      {!open.length && <p>No open sale balances.</p>}
      {open.map((r) => (
        <div className="pair" key={r.id + r.category}>
          <span>
            {r.vin} · {r.category} · {r.days} days
          </span>
          <strong>{usd(r.amount)}</strong>
        </div>
      ))}
      <p>
        Sales tax review for the selected period · {sold.length} sales ·{" "}
        {usd(sold.reduce((n, [, d]) => n + d.tax, 0))} recorded tax. Verify
        before filing.
      </p>
      <div className="row" style={{ flexWrap: "wrap" }}>
        <button
          className="alt"
          disabled={!sold.length}
          onClick={() => downloadCsv("sales-tax.csv", taxRows)}
        >
          Export sales tax CSV
        </button>
        <button
          className="alt"
          disabled={!accounts.length}
          onClick={() =>
            downloadCsv("trial-balance.csv", [
              ["Through UTC", "Account", "Debit USD", "Credit USD"],
              ...accounts.map((k) => [
                asOf,
                k,
                dollars(Math.max(trial[k], 0)),
                dollars(Math.max(-trial[k], 0)),
              ]),
            ])
          }
        >
          Export trial balance CSV
        </button>
      </div>
    </details>
  );
}
