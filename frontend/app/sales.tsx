import { useEffect, useState } from "react";
import { Printer, FileDown, Plus } from "lucide-react";
type Stock = {
  vehicle_id: string;
  stage: string;
  reserved: boolean;
  revised_investment: number;
  inputs: {
    source: string;
    description: string;
    vin: string;
    selling: number;
    resale: number;
  };
};
type Pipeline = {
  leads: {
    id: string;
    stage: string;
    vehicle_id: string | null;
    customer_id: string;
  }[];
  customers: { id: string; name: string; phone: string; email: string }[];
};
type Details = {
  price: number;
  doc_fee: number;
  government: number;
  down: number;
  allowance: number;
  payoff: number;
  trade_value: number;
  trade_vin: string;
  trade_description: string;
  months: number;
  apr_bps: number;
  investment: number;
  selling: number;
  terms: string;
};
type Sheet = {
  customer: { name: string; phone: string; email: string };
  dealer: string;
  vehicle: string;
  vin: string;
  title: string;
  projected: number;
  order: Details;
  totals: {
    balance: number;
    total: number;
    equity: number;
    taxable: number;
    tax: number;
    monthly: number | null;
    profit: number;
  };
};
type Deal = {
  id: string;
  status: string;
  created_at: string;
  changed_at: string;
  snapshot: Sheet;
};
type Book = { orders: Deal[]; template: boolean };
const money = (n: number) =>
  (n / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });
const labels = {
  price: "Selling price",
  doc_fee: "Document processing fee",
  government: "Title and registration fees",
  down: "Down payment",
  allowance: "Trade allowance",
  payoff: "Trade loan payoff",
  trade_value: "Dealer trade valuation",
  investment: "Verified vehicle investment",
  selling: "Final selling costs",
};
type Key = keyof typeof labels;
function Amount({ name, value = 0 }: { name: Key; value?: number }) {
  return (
    <label>
      {labels[name]} ($)
      <input
        type="number"
        required
        min={name === "price" ? ".01" : "0"}
        step=".01"
        max="1000000000"
        name={name}
        defaultValue={value / 100}
      />
    </label>
  );
}
function Breakdown({ sheet: s, deal }: { sheet: Sheet; deal?: Deal }) {
  const x = s.order,
    t = s.totals;
  const line = (label: string, n: number) => (
    <div className="pair">
      <span>{label}</span>
      <strong>{money(n)}</strong>
    </div>
  );
  return (
    <>
      <section className="printorder">
        <small>
          {s.dealer} · {deal ? deal.status + " · " + deal.id : "Preview"}
        </small>
        <h2>Buyer’s order · purchase agreement draft</h2>
        {deal && (
          <small>Prepared {new Date(deal.created_at).toLocaleString()}</small>
        )}
        <p>
          Buyer · {s.customer.name} · {s.customer.phone} {s.customer.email}
        </p>
        <strong>
          {s.vehicle} · {s.title} title
        </strong>
        <small>VIN {s.vin}</small>
        {x.trade_vin && (
          <p>
            Trade · {x.trade_description} · VIN {x.trade_vin}
          </p>
        )}
        {line("Sale price", x.price)}
        {line("Trade allowance", x.allowance)}
        {line("Taxable amount", t.taxable)}
        {line("Estimated TX tax (6.25%)", t.tax)}
        {line("Document processing fee", x.doc_fee)}
        {line("Title and registration", x.government)}
        {line("Total before credits", t.total)}
        {line("Trade loan payoff", x.payoff)}
        {line("Net trade equity", t.equity)}
        {line("Down payment", x.down)}
        {line(x.months ? "Amount financed" : "Cash balance", t.balance)}
        {t.monthly !== null && (
          <>
            {line("Estimated monthly payment", t.monthly)}
            <p>
              {x.months} months · {x.apr_bps / 100}% APR · Fixed monthly
              installments, subject to lender confirmation.
            </p>
          </>
        )}
        {x.terms && <p className="terms">{x.terms}</p>}
        <p>
          For review only. Confirm taxes, vehicle disclosures, payment and final
          contract terms separately. This draft does not transfer ownership or
          approve financing.
        </p>
        <p>Buyer acknowledgment __________________ Date ________</p>
        <p>Dealer acknowledgment _________________ Date ________</p>
      </section>
      <section>
        <h2>Dealer only · excluded from print</h2>
        {line("Vehicle investment", x.investment)}
        {line("Selling costs", x.selling)}
        {x.trade_vin &&
          line("Trade valuation less allowance", x.trade_value - x.allowance)}
        {line("Original projected profit", s.projected)}
        {line(
          deal?.status === "Completed"
            ? "Recorded gross profit"
            : "Estimated gross profit",
          t.profit,
        )}
        {line("Variance", t.profit - s.projected)}
        <p>
          Uses entered costs and dealer trade valuation. Excludes tax,
          government fees, loan interest and future resale gains on the trade.
        </p>
      </section>
    </>
  );
}
export function Sales({
  initialVehicle,
  path,
  api,
  stock,
  access,
  busy,
  lock,
  reload,
  navigate,
}: {
  initialVehicle: string;
  path: string;
  api: <T>(url: string, body?: object) => Promise<T>;
  stock: Stock[];
  access: string;
  busy: boolean;
  lock: (v: boolean) => void;
  reload: () => Promise<void>;
  navigate: (tab: string) => void;
}) {
  const [book, setBook] = useState<Book>();
  const [crm, customers] = useState<Pipeline>();
  const [id, select] = useState(initialVehicle ? "new" : "");
  const [car, pick] = useState(initialVehicle);
  const [trade, toggle] = useState(false);
  const [finance, loan] = useState(false);
  const [sheet, preview] = useState<Sheet>();
  const [message, notify] = useState("");
  const [filter, status] = useState("");
  const [dirty, change] = useState(false);
  const base = path + "/sales";
  const writable = access !== "viewer";
  useEffect(() => {
    Promise.all([api<Book>(base), api<Pipeline>(path + "/crm")])
      .then(([list, c]) => {
        setBook(list);
        customers(c);
      })
      .catch((e) => notify(e.message));
  }, [api, base, path]);
  if (!book || !crm)
    return <section role="status">{message || "Loading deals…"}</section>;
  const cars = stock.filter((v) => v.inputs.source === "manual" && !v.reserved);
  const vehicle = cars.find((x) => x.vehicle_id === car);
  const deal = book.orders.find((x) => x.id === id);
  const leads = crm.leads.filter(
    (l) =>
      l.stage !== "Lost" &&
      (!l.vehicle_id || l.vehicle_id === car) &&
      !book.orders.some(
        (d) =>
          ["Reserved", "Completed"].includes(d.status) &&
          (d.snapshot.order as Details & { lead_id: string }).lead_id === l.id,
      ),
  );
  const orders = book.orders.filter((d) => !filter || filter === d.status);
  async function perform(fn: () => Promise<void>) {
    lock(true);
    notify("");
    try {
      await fn();
    } catch (e) {
      notify((e as Error).message);
    } finally {
      lock(false);
    }
  }
  function go(to: string) {
    if (dirty && !confirm("Discard unsaved order details?")) return;
    pick("");
    preview(undefined);
    change(false);
    select(to);
    toggle(false);
    loan(false);
    notify("");
  }
  function transition(d: Deal, action: string) {
    const prompts: Record<string, string> = {
      reserve: "Reserve this signed-off vehicle and lock work records?",
      cancel: "Cancel this order and release any reservation?",
      complete:
        "Confirm the buyer, final costs, paperwork and full cash payment or lender funding have been verified. This permanently closes the sale, marks the lead won and cancels competing drafts. No funds will move.",
    };
    if (!confirm(prompts[action])) return;
    perform(async () => {
      const next = await api<Book>(base + "/" + d.id + "/status", {
        action,
        confirmed: true,
      });
      setBook(next);
      await reload();
      notify("Order status updated");
    });
  }
  function pdf(d: Deal) {
    perform(async () => {
      const url = URL.createObjectURL(
        await api<Blob>(base + "/" + d.id + "/title-form"),
      );
      const a = document.createElement("a");
      a.href = url;
      a.download = "draft-130-U.pdf";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    });
  }
  const form = (
    <section>
      <h2>Texas retail sale</h2>
      {!cars.length ? (
        <>
          <p>No unreserved manual vehicles in stock.</p>
          <button onClick={() => navigate("Inventory")}>Open inventory</button>
        </>
      ) : (
        <>
          <label>
            Sale vehicle
            <select
              disabled={busy}
              value={car}
              onChange={(e) => {
                if (
                  dirty &&
                  !confirm("Reset order details for another vehicle?")
                )
                  return;
                pick(e.target.value);
                preview(undefined);
                change(false);
                toggle(false);
                loan(false);
                notify("");
              }}
            >
              <option value="">Select inventory</option>
              {cars.map((v) => (
                <option key={v.vehicle_id} value={v.vehicle_id}>
                  {v.inputs.description} · {v.inputs.vin} · {v.stage}
                </option>
              ))}
            </select>
          </label>
          {vehicle &&
            (!leads.length ? (
              <>
                <p>
                  Add a CRM lead for this vehicle or use a lead without a
                  vehicle.
                </p>
                <button onClick={() => navigate("CRM")}>Open CRM</button>
              </>
            ) : (
              <form
                className="settings"
                key={vehicle.vehicle_id}
                onChange={() => {
                  change(true);
                  preview(undefined);
                  notify("");
                }}
                onSubmit={(e) => {
                  e.preventDefault();
                  const f = new FormData(e.currentTarget);
                  const amounts = Object.fromEntries(
                    Object.keys(labels).map((k) => [
                      k,
                      Math.round(Number(f.get(k)) * 100),
                    ]),
                  );
                  const data = {
                    ...amounts,
                    vehicle_id: vehicle.vehicle_id,
                    lead_id: f.get("lead_id"),
                    trade_vin: String(f.get("trade_vin") || "").toUpperCase(),
                    trade_description: f.get("trade_description") || "",
                    months: Number(f.get("months")),
                    apr_bps: Math.round(Number(f.get("rate")) * 100),
                    terms: f.get("terms"),
                  };
                  const save =
                    (e.nativeEvent as SubmitEvent).submitter?.getAttribute(
                      "value",
                    ) === "save";
                  perform(async () => {
                    if (!save || !sheet) {
                      preview(await api<Sheet>(base + "/preview", data));
                      return;
                    }
                    const next = await api<Book>(base, data);
                    setBook(next);
                    select(next.orders[0].id);
                    change(false);
                    notify("Buyer order saved");
                  });
                }}
              >
                <fieldset disabled={busy}>
                  <label>
                    Buyer and lead
                    <select required name="lead_id" defaultValue="">
                      <option value="">Select a CRM lead</option>
                      {leads.map((l) => {
                        const c = crm.customers.find(
                          (c) => c.id === l.customer_id,
                        )!;
                        return (
                          <option key={l.id} value={l.id}>
                            {c.name} · {c.phone || c.email} · {l.stage} ·{" "}
                            {l.id.slice(0, 6)}
                          </option>
                        );
                      })}
                    </select>
                  </label>
                  <div className="fields">
                    <Amount name="price" value={vehicle.inputs.resale} />
                    <Amount name="down" />
                    <Amount name="doc_fee" />
                    <Amount name="government" />
                  </div>
                  <p>
                    Standard Texas dealer retail only. Enter separately stated
                    document processing and government fees. Verify eligibility
                    and amounts before closing.
                  </p>
                  <label className="pick">
                    <input
                      type="checkbox"
                      checked={trade}
                      onChange={(e) => toggle(e.target.checked)}
                    />
                    Eligible same-transaction trade-in
                  </label>
                  {trade && (
                    <>
                      <div className="fields">
                        <label>
                          Trade VIN
                          <input
                            name="trade_vin"
                            required
                            pattern="[A-HJ-NPR-Za-hj-npr-z0-9]{17}"
                          />
                        </label>
                        <label>
                          Trade year and make
                          <input
                            name="trade_description"
                            maxLength={100}
                            required
                          />
                        </label>
                        <Amount name="allowance" />
                        <Amount name="payoff" />
                        <Amount name="trade_value" />
                      </div>
                      <p>
                        Enter the dealer’s appraisal for profit reporting. Add
                        the trade separately to inventory after transfer.
                      </p>
                    </>
                  )}
                  <label className="pick">
                    <input
                      type="checkbox"
                      checked={finance}
                      onChange={(e) => loan(e.target.checked)}
                    />
                    Finance remaining balance
                  </label>
                  {finance && (
                    <div className="fields">
                      <label>
                        Term in months
                        <input
                          type="number"
                          name="months"
                          required
                          defaultValue="60"
                          min="1"
                          max="120"
                        />
                      </label>
                      <label>
                        Loan APR (%)
                        <input
                          type="number"
                          name="rate"
                          required
                          step=".01"
                          min="0"
                          max="100"
                        />
                      </label>
                    </div>
                  )}
                  <h3>Dealer costs</h3>
                  <p>
                    Defaults come from the inventory projection. Replace them
                    with final verified amounts including all acquisition,
                    repair, holding and other expenses. Include inventory
                    payments already recorded in Accounting. Completion locks
                    those payments.
                  </p>
                  <div className="fields">
                    <Amount
                      name="investment"
                      value={vehicle.revised_investment}
                    />
                    <Amount name="selling" value={vehicle.inputs.selling} />
                  </div>
                  <label>
                    Terms and disclosures
                    <textarea name="terms" maxLength={1500} />
                  </label>
                  <div className="row">
                    <button value="preview">Calculate order</button>
                    {sheet && (
                      <button value="save" className="alt">
                        Save buyer order
                      </button>
                    )}
                  </div>
                </fieldset>
              </form>
            ))}
        </>
      )}
    </section>
  );
  return (
    <div className="sales">
      <div className="row stockbar">
        {id ? (
          <button disabled={busy} className="alt" onClick={() => go("")}>
            All deals
          </button>
        ) : (
          writable && (
            <button disabled={busy} onClick={() => go("new")}>
              <Plus />
              New deal
            </button>
          )
        )}
        {deal && (
          <>
            <button disabled={busy} onClick={() => window.print()}>
              <Printer />
              Print buyer order
            </button>
            {book.template && (
              <button disabled={busy} className="alt" onClick={() => pdf(deal)}>
                <FileDown />
                Draft Form 130-U
              </button>
            )}
            {writable && ["Draft", "Reserved"].includes(deal.status) && (
              <>
                {deal.status === "Draft" && (
                  <button
                    disabled={busy}
                    onClick={() => transition(deal, "reserve")}
                  >
                    Reserve vehicle
                  </button>
                )}
                {access === "owner" && (
                  <button
                    disabled={busy}
                    onClick={() => transition(deal, "complete")}
                  >
                    Complete sale
                  </button>
                )}
                <button
                  disabled={busy}
                  className="alt"
                  onClick={() => transition(deal, "cancel")}
                >
                  Cancel order
                </button>
              </>
            )}
          </>
        )}
      </div>
      {message && <p role="status">{message}</p>}
      {id === "new" ? (
        <div className="desk">
          {form}
          <aside>
            {sheet ? (
              <Breakdown sheet={sheet} />
            ) : (
              <section>
                <h2>Order preview</h2>
                <p>
                  Choose a buyer and vehicle, enter the deal terms and calculate
                  the balance. Drafts do not reserve stock.
                </p>
              </section>
            )}
          </aside>
        </div>
      ) : deal ? (
        <>
          <p>
            Review all documents independently. Form 130-U is partially filled
            only. No signatures, filing or payment processing.
          </p>
          <div className="desk">
            <Breakdown sheet={deal.snapshot} deal={deal} />
          </div>
        </>
      ) : (
        <section>
          <h2>Sales and buyer orders</h2>
          <label>
            Deal status
            <select value={filter} onChange={(e) => status(e.target.value)}>
              <option value="">All deals</option>
              {["Draft", "Reserved", "Completed", "Canceled"].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          {!orders.length && <p>No matching deals.</p>}
          {orders.map((d) => (
            <button className="item" key={d.id} onClick={() => go(d.id)}>
              <span>
                {d.snapshot.customer.name} ·{" "}
                {d.snapshot.vehicle || d.snapshot.vin}
                <small>
                  {d.snapshot.vin} · {new Date(d.changed_at).toLocaleString()} ·{" "}
                  {d.id.slice(0, 6)}
                </small>
              </span>
              <span>
                {money(d.snapshot.order.price)}
                <small>{d.status}</small>
              </span>
            </button>
          ))}
        </section>
      )}
    </div>
  );
}
