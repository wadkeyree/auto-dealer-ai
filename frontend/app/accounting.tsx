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
  actor?: string;
  posted_at?: string;
};
type Books = {
  entries: Entry[];
  today: string;
  directions: Lines;
  settlements: string[];
  income: string[];
  expenses: string[];
  deals: Record<string, { vin: string; day: string; remaining: Lines }>;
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
function exportJournal(entries: Entry[]) {
  const rows = [
    [
      "Date UTC",
      "Entry",
      "Deal",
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
  a.download = "journal.csv";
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
  const flow = period.filter(
    (e) => !e.reverses && !entries.some((r) => r.reverses === e.id),
  );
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
              {settlement ? (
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
                  min={deal?.day}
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
      {!invalid && (
        <section>
          <div className="row stockbar">
            <h3>Journal</h3>
            <button
              className="alt"
              disabled={!period.length}
              onClick={() => exportJournal(period)}
            >
              Export journal CSV
            </button>
          </div>
          {!period.length && <p>No entries in this period.</p>}
          {period.map((e) => {
            const reversed = entries.some((r) => r.reverses === e.id);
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
                    {e.deal_id && deals[e.deal_id].vin}
                  </p>
                )}
                {Object.entries(e.lines).map(([k, v]) =>
                  pair((v > 0 ? "Debit · " : "Credit · ") + k, Math.abs(v)),
                )}
                {e.actor && !e.reverses && !reversed && (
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
