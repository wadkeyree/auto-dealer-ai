"use client";
import { Sidebar } from "./sidebar";
import { Auth0Provider, useAuth0 } from "@auth0/auth0-react";
import { useEffect, useState, useCallback } from "react";
import {
  CarFront,
  Moon,
  Sun,
  ScanLine,
  Sparkles,
  LogOut,
  Users,
  Calculator,
  Check,
} from "lucide-react";

import { Accounting } from "./accounting";
import { CatalogDesk } from "./catalog";
import { UsagePanel } from "./usage";
import { ManageTeam } from "./team";
import { Titles } from "./titles";
import { Opportunities } from "./opportunities";
import { Operations } from "./operations";

import { Sales } from "./sales";
import { CRM } from "./crm";
import { Inventory, StockInfo } from "./inventory";
import { Costs, pack, unpack, Specs, Vehicle, Values } from "./tools";
import { Retail, Findings, Prediction, Review } from "./advisor";
import { MarketPanel, Market, Quote } from "./market";
const domain = process.env.NEXT_PUBLIC_AUTH0_DOMAIN;
const clientId = process.env.NEXT_PUBLIC_AUTH0_CLIENT_ID;
const audience = process.env.NEXT_PUBLIC_AUTH0_AUDIENCE;
const labels = {
  purchase: "Purchase price",
  resale: "Expected resale",
  auction_fees: "Fixed auction fees",
  transport: "Base transport",
  repairs: "Other repairs",
  other: "Other costs",
  selling: "Selling costs",
  target_profit: "Target profit",
};
type Key = keyof typeof labels;
const keys = Object.keys(labels) as Key[];
export type Inputs = Record<Key, number> & {
  price_check_id?: string | null;
  market?: Market | null;
  vin: string;
  title: string;
  description: string;
  source: string;
};
type Result = {
  price_check?: Prediction;
  valuation?: Quote;
  risk_bid: number | null;
  break_even: number;
  auction_total: number;
  transport_total: number;
  repair_total: number;
  holding: number;
  financing: number;
  profit: number;
  investment: number;
  roi_percent: number | null;
  max_bid: number | null;
  meets_target: boolean;
};
type Snapshot = {
  acquired?: boolean;
  id: string;
  inputs: Inputs;
  result: Result;
  created_at: string;
};
type Dealer = {
  demo_enabled: boolean;
  market_enabled: boolean;
  id: string;
  name: string;
  access: string;
};
type Lot = Pick<Inputs, "vin" | "purchase" | "resale" | "repairs" | "title"> & {
  label: string;
};

type Api = <T>(path: string, data?: object) => Promise<T>;
const money = (n: number | null) =>
  n === null
    ? "No viable bid"
    : (n / 100).toLocaleString("en-US", {
        style: "currency",
        currency: "USD",
        minimumFractionDigits: 0,
        maximumFractionDigits: 2,
      });
const brand = (
  <strong className="brand">
    <i>
      <CarFront />
    </i>
    Auto Dealer AI
  </strong>
);
function Gate({ children }: { children: React.ReactNode }) {
  return (
    <main className="gate">
      <section>
        {brand}
        <h1>Dealer workspace</h1>
        {children}
      </section>
    </main>
  );
}
export default function Home() {
  const [origin, setOrigin] = useState("");
  const [token, setToken] = useState("");
  useEffect(() => setOrigin(window.location.origin), []);
  const local = useCallback(async () => token, [token]);
  if (!origin) return null;
  if (domain && clientId && audience)
    return (
      <Auth0Provider
        domain={domain}
        clientId={clientId}
        authorizationParams={{ audience, redirect_uri: origin }}
      >
        <Managed />
      </Auth0Provider>
    );
  if (!["localhost", "127.0.0.1", "[::1]"].includes(new URL(origin).hostname))
    return (
      <Gate>
        Managed sign-in is not configured. Contact the dealership administrator.
      </Gate>
    );
  if (!token)
    return (
      <Gate>
        <p>Local demo · Enter the token from your backend terminal.</p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setToken(String(new FormData(e.currentTarget).get("token")));
          }}
        >
          <input
            name="token"
            aria-label="Demo token"
            type="password"
            required
          />
          <button>Open workspace</button>
        </form>
      </Gate>
    );
  return <Workspace token={local} logout={() => setToken("")} />;
}
function Managed() {
  const {
    isLoading,
    isAuthenticated,
    getAccessTokenSilently,
    loginWithRedirect,
    logout,
    error,
  } = useAuth0();
  const token = useCallback(
    async () => getAccessTokenSilently(),
    [getAccessTokenSilently],
  );
  if (!isAuthenticated)
    return (
      <Gate>
        {error?.message}
        <button disabled={isLoading} onClick={() => loginWithRedirect()}>
          Sign in
        </button>
      </Gate>
    );
  return (
    <Workspace
      token={token}
      logout={() => logout({ logoutParams: { returnTo: location.origin } })}
    />
  );
}
function Workspace({
  token,
  logout,
}: {
  token: () => Promise<string>;
  logout: () => void;
}) {
  const [dealers, setDealers] = useState<Dealer[]>([]);
  const [id, select] = useState("");
  const [team, toggle] = useState(false);
  const [dark, theme] = useState(false);
  const [message, msg] = useState("");
  const api: Api = useCallback(
    async (path: string, data?: object) => {
      const r = await fetch("/api/v1" + path, {
        method: data ? "POST" : "GET",
        headers: {
          Authorization: "Bearer " + (await token()),
          "Content-Type": "application/json",
        },
        body: JSON.stringify(data),
      });
      if (
        r.ok &&
        /^(application\/pdf|image\/jpeg)/.test(
          r.headers.get("content-type") || "",
        )
      )
        return r.blob();
      const body = await r.json();
      if (!r.ok)
        throw Error(
          typeof body.detail === "string"
            ? body.detail
            : "Check all fields and try again.",
        );
      return body;
    },
    [token],
  );
  const reload = useCallback(
    async (preferred = "") => {
      const list = await api<Dealer[]>("/dealerships");
      setDealers(list);
      select(preferred || list[0]?.id || "");
      toggle(!list.length);
    },
    [api],
  );
  useEffect(() => {
    reload().catch((e) => msg(e.message));
  }, [reload]);
  const dealer = dealers.find((d) => d.id === id);
  async function action(path: string, data: object) {
    try {
      const response = await api<{ id: string; code?: string }>(path, data);
      if (response.code)
        msg("Single-use invitation · expires in 24 hours · " + response.code);
      else {
        msg("");
        await reload(response.id);
      }
    } catch (e) {
      msg((e as Error).message);
    }
  }
  const picker = (
    <select
      aria-label="Dealership"
      value={id}
      onChange={(e) => {
        select(e.target.value);
        msg("");
      }}
    >
      {dealers.map((d) => (
        <option key={d.id} value={d.id}>
          {d.name} · {d.access}
        </option>
      ))}
    </select>
  );
  const tools = (
    <>
      <button
        className="icon"
        title="Team"
        onClick={() => {
          toggle(!team);
          window.scrollTo(0, 0);
          msg("");
        }}
      >
        <Users />
        Team
      </button>
      <button className="icon" title="Theme" onClick={() => theme(!dark)}>
        {dark ? <Sun /> : <Moon />}Theme
      </button>
      <button className="icon" title="Sign out" onClick={logout}>
        <LogOut />
        Sign out
      </button>
    </>
  );
  return (
    <div
      className={(dark ? "dark " : "") + (dealer ? "workspace" : "onboarding")}
    >
      {!dealer && (
        <header>
          {brand}
          <div className="row">{tools}</div>
        </header>
      )}
      <main>
        {message && <p role="status">{message}</p>}
        {team && (
          <section>
            <h2>Dealerships & team</h2>
            {["Create dealership", "Join by code"].map((label, i) => (
              <form
                key={label}
                onSubmit={(e) => {
                  e.preventDefault();
                  const val = String(
                    new FormData(e.currentTarget).get("value"),
                  );
                  action(
                    i ? "/join" : "/dealerships",
                    i ? { code: val } : { name: val },
                  );
                }}
              >
                <input
                  required
                  name="value"
                  placeholder={i ? "Invitation code" : "Dealership name"}
                />
                <button>{label}</button>
              </form>
            ))}
            {dealer?.access === "owner" && (
              <div className="row">
                {["buyer", "viewer"].map((role) => (
                  <button
                    key={role}
                    onClick={() =>
                      action(
                        "/dealerships/" + id + "/invite?access=" + role,
                        {},
                      )
                    }
                  >
                    Invite {role}
                  </button>
                ))}
              </div>
            )}
            {dealer?.access === "owner" && (
              <ManageTeam
                key={id + message}
                path={"/dealerships/" + id + "/team"}
                api={api}
              />
            )}
          </section>
        )}
        {dealer && (
          <Desk
            key={id}
            api={api}
            dealer={dealer}
            picker={picker}
            tools={tools}
            hideTeam={() => {
              toggle(false);
              msg("");
            }}
          />
        )}
      </main>
    </div>
  );
}
function Desk({
  api,
  dealer,
  picker,
  tools,
  hideTeam,
}: {
  api: Api;
  dealer: Dealer;
  picker: React.ReactNode;
  tools: React.ReactNode;
  hideTeam: () => void;
}) {
  const path = "/dealerships/" + dealer.id;
  const [history, setHistory] = useState<Snapshot[]>([]);
  const [lots, setLots] = useState<Lot[]>([]);
  const [draft, set] = useState<Record<string, string>>({
    title: "clean",
    source: "manual",
  });
  const [evidence, attach] = useState<Market>();
  const [quote, stamp] = useState<Quote>();
  const [revision, resetPanel] = useState(0);
  const [results, show] = useState<Record<string, Result>>();
  const [check, link] = useState<Prediction>();
  const [review, report] = useState<Review>();
  const [note, notify] = useState("");
  const [busy, lock] = useState(false);
  const [tab, setTab] = useState("Inventory");
  const [inventoryKey, resetInventory] = useState(0);
  const [saleVehicle, setSaleVehicle] = useState("");
  function view(name: string) {
    setSaleVehicle("");
    setTab(name);
    hideTeam();
    if (tab !== name) window.scrollTo(0, 0);
  }
  const [loadingStock, stockLoading] = useState(true);
  const [stockError, stockFailure] = useState("");

  const [vehicle, identify] = useState<Vehicle>();
  const [editing, edit] = useState<Values>({});
  const [defaults, configure] = useState<Values>({});
  const [stock, inventory] = useState<(Snapshot & StockInfo)[]>([]);
  const [selected, choose] = useState<string[]>([]);
  const [startupError, failStartup] = useState("");
  const [ready, loaded] = useState(false);
  const compared = history.filter((x) => selected.includes(x.id));
  const manual = history.filter((x) => x.inputs.source === "manual");
  const writable = dealer.access !== "viewer";
  useEffect(() => {
    api<(Snapshot & StockInfo)[]>(path + "/inventory")
      .then(inventory)
      .catch((e) => stockFailure(e.message))
      .finally(() => stockLoading(false));
    api<Values>(path + "/terms")
      .then((v) => {
        const initial = unpack(v);
        configure(initial);
        edit(initial);
        set((d) => ({ ...initial, ...d }));
        loaded(true);
      })
      .catch((e) =>
        failStartup(
          e.message === "Not Found"
            ? "This dashboard needs the updated API. Restart the local demo and reload."
            : "Unable to load dealer defaults. Reload to retry.",
        ),
      );
    api<Snapshot[]>(path + "/evaluations")
      .then(setHistory)
      .catch((e) => notify(e.message));
    api<Lot[]>("/lots")
      .then(setLots)
      .catch((e) => notify(e.message));
  }, [api, path]);
  function update(next: Record<string, string>) {
    if (
      next.vin !== draft.vin ||
      next.title !== draft.title ||
      next.description !== draft.description ||
      next.resale !== draft.resale
    ) {
      attach(undefined);
      stamp(undefined);
    }
    if (next.vin !== draft.vin) identify(undefined);
    if (next.vin !== draft.vin || next.title !== draft.title) link(undefined);
    set(next);
    show(undefined);
    report(undefined);
    notify("");
    if (tab !== "Vehicle intelligence") view("Analyze");
  }
  function load(
    { market, price_check_id, ...x }: Inputs,
    saved?: Quote,
    prediction?: Prediction,
  ) {
    resetPanel((n) => n + 1);
    identify(undefined);
    view("Analyze");
    update({
      ...x,
      ...unpack(x),
      ...Object.fromEntries(keys.map((k) => [k, (x[k] / 100).toFixed(2)])),
    } as unknown as Record<string, string>);
    attach(market || undefined);
    stamp(saved);
    link(prediction);
  }
  async function run(mode: string) {
    lock(true);
    notify("");
    try {
      if (mode === "decode") {
        identify(undefined);
        const v = await api<Vehicle>(
          "/vin/" + encodeURIComponent(draft.vin || "-"),
        );
        identify(v);
        update({
          ...draft,
          description:
            [v.year, v.make, v.model].filter(Boolean).join(" ") ||
            draft.description ||
            "",
        });
        notify(
          "NHTSA vPIC · " +
            (v.warning || "Confirm the decoded vehicle details."),
        );
        return;
      }
      const data = {
        ...draft,
        ...pack(draft),
        market: evidence,
        price_check_id: check?.id,
        ...Object.fromEntries(
          keys.map((k) => [k, Math.round(Number(draft[k]) * 100)]),
        ),
      };
      report(undefined);
      show(await api("/scenarios", data));
      if (mode === "save") {
        const item = await api<Snapshot>(path + "/evaluations", data);
        setHistory((h) => [item, ...h].slice(0, 50));
        notify("Evaluation saved");
      }
      if (mode === "review") report(await api(path + "/review", data));
    } catch (e) {
      notify((e as Error).message);
    } finally {
      lock(false);
    }
  }
  const expected = results?.expected;
  async function submitSettings(v: Values) {
    lock(true);
    try {
      configure(unpack(await api<Values>(path + "/terms", pack(v, true))));
      notify("Defaults saved for new evaluations");
    } catch (e) {
      notify((e as Error).message);
    } finally {
      lock(false);
    }
  }
  async function intake(x: Snapshot) {
    if (
      !confirm(
        "Record " +
          x.inputs.vin +
          " as acquired? This adds a permanent inventory entry. No bid or payment will be sent.",
      )
    )
      return;
    lock(true);
    try {
      inventory(
        await api<(Snapshot & StockInfo)[]>(path + "/inventory/" + x.id, {}),
      );
      view("Inventory");
      notify("Added to inventory");
    } catch (e) {
      notify((e as Error).message);
    } finally {
      lock(false);
    }
  }
  const standalone = tab === "Vehicle intelligence";
  if (!ready)
    return (
      <>
        <Sidebar
          brand={brand}
          picker={picker}
          tools={tools}
          owner={dealer.access === "owner"}
          tab={tab}
          count={0}
          busy
          newDraft={() => {}}
          navigate={() => {}}
        />
        {startupError ? (
          <section role="alert">{startupError}</section>
        ) : (
          <p role="status">Loading dealer settings…</p>
        )}
      </>
    );
  const recent = history;
  const newDraft = () => {
    resetPanel((n) => n + 1);
    attach(undefined);
    stamp(undefined);
    identify(undefined);
    update({ ...defaults, title: "clean", source: "manual" });
    view("Analyze");
  };

  return (
    <>
      <Sidebar
        brand={brand}
        picker={picker}
        tools={tools}
        owner={dealer.access === "owner"}
        tab={tab}
        count={history.length}
        busy={busy}
        newDraft={newDraft}
        navigate={(name) => {
          notify("");
          if (name === "Inventory") resetInventory((n) => n + 1);
          view(name);
        }}
      />
      <div
        className={tab === "Inventory" ? "heading inventoryHeading" : "heading"}
      >
        <div>
          <small>{dealer.name}</small>
          <h1>{tab === "Analyze" ? "Purchase analyzer" : tab}</h1>
        </div>
      </div>
      {(note || busy) && <p role="status">{busy ? "Working…" : note}</p>}
      <div hidden={tab !== "Market value"}>
        <Retail
          key={draft.vin || "empty"}
          vin={draft.vin || ""}
          enabled={dealer.market_enabled}
          eligible={
            writable &&
            draft.source === "manual" &&
            draft.title === "clean" &&
            /^[A-HJ-NPR-Z0-9]{17}$/.test(draft.vin || "")
          }
          check={check}
          lock={lock}
          busy={busy}
          lookup={async (miles, zip) => {
            const q = await api<Prediction>(path + "/price-check", {
              vin: draft.vin,
              miles,
              zip,
            });
            link(q);
            report(undefined);
            notify(
              "Retail benchmark attached. Review deal to compare your resale.",
            );
          }}
          detach={() => {
            link(undefined);
            report(undefined);
            notify("Benchmark detached. Your resale amount is unchanged.");
          }}
          apply={() => {
            if (check) {
              update({ ...draft, resale: (check.price / 100).toFixed(2) });
              notify(
                "Retail estimate applied. Verify vehicle condition before relying on this price.",
              );
            }
          }}
        />

        <MarketPanel
          key={JSON.stringify([
            revision,
            draft.vin,
            draft.description,
            draft.title,
          ])}
          seed={evidence}
          description={draft.description || ""}
          title={draft.title}
          sample={draft.source === "sample"}
          busy={busy}
          lock={lock}
          estimate={(data) => api<Quote>("/valuation", data)}
          apply={(market, q) => {
            update({
              ...draft,
              description: market.vehicle,
              resale: (q.median! / 100).toFixed(2),
            });
            resetPanel((n) => n + 1);
            attach(market);
            stamp(q);
            notify(
              writable
                ? "Median applied. Save this evaluation to keep the supporting listings."
                : "Median applied for preview only.",
            );
          }}
        />
      </div>
      {tab === "Operations" && dealer.access === "owner" ? (
        <Operations path={path} api={api} lock={lock} busy={busy} />
      ) : tab === "Titles" ? (
        <Titles
          path={path}
          api={api}
          lock={lock}
          busy={busy}
          access={dealer.access}
        />
      ) : tab === "Showroom" && dealer.access === "owner" ? (
        <CatalogDesk path={path} api={api} lock={lock} busy={busy} />
      ) : tab === "Accounting" && dealer.access === "owner" ? (
        <Accounting
          api={api}
          path={path + "/accounting"}
          busy={busy}
          lock={lock}
        />
      ) : tab === "Sales" ? (
        <Sales
          initialVehicle={saleVehicle}
          path={path}
          stock={stock}
          access={dealer.access}
          api={api}
          busy={busy}
          lock={lock}
          navigate={view}
          reload={async () => {
            inventory(await api<(Snapshot & StockInfo)[]>(path + "/inventory"));
            setHistory(await api<Snapshot[]>(path + "/evaluations"));
          }}
        />
      ) : tab === "CRM" ? (
        <CRM
          api={api}
          path={path + "/crm"}
          stock={stock}
          writable={writable}
          busy={busy}
          lock={lock}
        />
      ) : tab === "Market value" ? null : tab === "Assistant" ? (
        <section>
          <h2>Acquisition assistant</h2>
          {writable ? (
            <>
              <p>
                Review your current deal for target shortfalls, downside losses
                and inspection risks. AI commentary requires a configured
                provider.
              </p>
              <button onClick={() => view("Analyze")}>Open current deal</button>
              {review && (
                <>
                  <h3>{draft.description || draft.vin}</h3>
                  <Findings review={review} />
                </>
              )}
              {!review && (
                <p>Choose Review deal in the analyzer to run a check.</p>
              )}
            </>
          ) : (
            <p>Review requires buyer or owner access.</p>
          )}
        </section>
      ) : tab === "Settings" ? (
        <section>
          <h2>Dealership defaults</h2>
          <p>
            Applies to new manual evaluations only. Use your own auction terms.
            No provider fee schedules are loaded.
          </p>
          {ready && (
            <form
              className="settings"
              onSubmit={(e) => {
                e.preventDefault();
                submitSettings(editing);
              }}
            >
              <fieldset disabled={busy || dealer.access !== "owner"}>
                <Costs value={editing} change={edit} settings />
                {dealer.access === "owner" ? (
                  <button>Save defaults</button>
                ) : (
                  <p>Only owners can edit defaults.</p>
                )}
              </fieldset>
            </form>
          )}
          {dealer.access === "owner" && (
            <UsagePanel api={api} path={path + "/usage"} />
          )}
        </section>
      ) : tab === "Dashboard" ? (
        <>
          <div className="metrics">
            {[
              [
                "Vehicles in stock",
                stock.filter((x) => x.inputs.source !== "sample").length,
              ],
              ["Manual evaluations", manual.length],
              ["At target", manual.filter((x) => x.result.meets_target).length],
              [
                "Highest projected profit",
                manual.length
                  ? money(Math.max(...manual.map((x) => x.result.profit)))
                  : "—",
              ],
            ].map(([k, v]) => (
              <section key={k}>
                <small>{k}</small>
                <b>{v}</b>
              </section>
            ))}
          </div>
          <section>
            <h2>Projected net profit</h2>
            <p>
              Manual evaluations among your latest 50 saves. Projections exclude
              simulated lots.
            </p>
            {!manual.length && <p>Save a manual evaluation to see it here.</p>}
            {manual.slice(0, 6).map((x) => (
              <button
                className="item"
                key={x.id}
                onClick={() =>
                  load(x.inputs, x.result.valuation, x.result.price_check)
                }
              >
                <span>
                  {x.inputs.description || x.inputs.vin}
                  <small>{x.inputs.vin}</small>
                </span>
                <span className={x.result.profit < 0 ? "loss" : "gain"}>
                  {money(x.result.profit)}
                </span>
              </button>
            ))}
          </section>
        </>
      ) : tab === "Compare" ? (
        <section>
          <h2>Compare up to three saved deals</h2>
          {!history.length && <p>Save two evaluations to compare them.</p>}
          {history.map((x, i) => (
            <label className="pick" key={x.id}>
              <input
                type="checkbox"
                checked={selected.includes(x.id)}
                disabled={compared.length >= 3 && !selected.includes(x.id)}
                onChange={(e) =>
                  choose(
                    e.target.checked
                      ? [...selected, x.id]
                      : selected.filter((id) => id !== x.id),
                  )
                }
              />
              #{i + 1} {x.inputs.description || x.inputs.vin} ·{" "}
              {x.inputs.source} · {money(x.inputs.purchase)}
            </label>
          ))}
          {compared.length >= 2 && (
            <div className="table">
              <table>
                <thead>
                  <tr>
                    <th>Measure</th>
                    {compared.map((x) => (
                      <th key={x.id}>
                        #{history.indexOf(x) + 1}{" "}
                        {x.inputs.description || x.inputs.vin}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {(
                    [
                      "investment",
                      "profit",
                      "roi_percent",
                      "max_bid",
                      "risk_bid",
                      "break_even",
                    ] as const
                  ).map((k) => (
                    <tr key={k}>
                      <td>{k.replaceAll("_", " ")}</td>
                      {compared.map((x) => (
                        <td key={x.id}>
                          {x.result[k] === undefined
                            ? "—"
                            : k === "roi_percent"
                              ? x.result[k] === null
                                ? "—"
                                : x.result[k] + "%"
                              : money(x.result[k])}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : tab === "Inventory" ? (
        loadingStock ? (
          <section role="status">Loading inventory…</section>
        ) : (
          <Inventory
            key={inventoryKey}
            error={stockError}
            startSale={(id) => {
              view("Sales");
              setSaleVehicle(id);
            }}
            stock={stock}
            canDemo={dealer.demo_enabled}
            analyze={() => view("Analyze")}
            sync={async () =>
              setHistory(await api<Snapshot[]>(path + "/evaluations"))
            }
            replace={(rows) => {
              stockFailure("");
              inventory(rows);
            }}
            path={path + "/inventory"}
            api={api}
            writable={writable}
            busy={busy}
            lock={lock}
            open={(x) =>
              load(x.inputs, x.result.valuation, x.result.price_check)
            }
          />
        )
      ) : tab === "Saved" ? (
        <section>
          <h2>Recent evaluations</h2>
          {!recent.length && <p>No saved evaluations yet.</p>}
          {recent.map((x) => (
            <div key={x.id}>
              <button
                className="item"
                onClick={() =>
                  load(x.inputs, x.result.valuation, x.result.price_check)
                }
              >
                <span>
                  {x.inputs.description || x.inputs.vin}
                  <small>
                    {x.inputs.vin} · {x.inputs.title} · {x.inputs.source} ·{" "}
                    {new Date(x.created_at).toLocaleDateString()} evaluation
                  </small>
                </span>
                {money(x.result.profit)} projected profit
              </button>
              {tab === "Saved" &&
                writable &&
                x.inputs.source === "manual" &&
                !x.acquired &&
                !stock.some((y) => y.inputs.vin === x.inputs.vin) && (
                  <button
                    className="alt"
                    disabled={busy}
                    onClick={() => intake(x)}
                  >
                    Record acquisition
                  </button>
                )}
            </div>
          ))}
        </section>
      ) : tab === "Opportunities" ? (
        <Opportunities
          path={path}
          api={api}
          load={load}
          busy={busy}
          lock={lock}
        />
      ) : tab === "Sample lots" ? (
        <section>
          <h2>Simulated auction listings</h2>
          <p>Fictional prices and costs for practice. No live bids.</p>
          {lots.map((l) => (
            <button
              className="item"
              key={l.vin}
              onClick={() =>
                load({
                  vin: l.vin,
                  title: l.title,
                  description: l.label,
                  source: "sample",
                  purchase: l.purchase,
                  resale: l.resale,
                  repairs: l.repairs,
                  auction_fees: 35000,
                  transport: 25000,
                  other: 10000,
                  selling: 15000,
                  target_profit: 100000,
                })
              }
            >
              <span>
                {l.label}
                <small>
                  {l.title} · {l.vin}
                </small>
              </span>
              {money(l.purchase)}
            </button>
          ))}
        </section>
      ) : (
        <form
          className={standalone ? "desk lookup" : "desk"}
          onSubmit={(e) => {
            e.preventDefault();
            if (standalone) {
              run("decode");
              return;
            }
            run(
              (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value") ||
                "calculate",
            );
          }}
        >
          <fieldset disabled={busy}>
            <section>
              <h2>
                Vehicle details{" "}
                {draft.source === "sample" && <em>Simulated</em>}
              </h2>
              <label>
                VIN
                <div className="row">
                  <input
                    value={draft.vin || ""}
                    required
                    pattern="[A-HJ-NPR-Z0-9]{17}"
                    maxLength={17}
                    placeholder="17-character VIN"
                    onChange={(e) =>
                      update({
                        ...draft,
                        vin: e.target.value.toUpperCase(),
                        description: "",
                      })
                    }
                  />
                  <button
                    type="button"
                    className="alt"
                    disabled={!/^[A-HJ-NPR-Z0-9]{17}$/.test(draft.vin || "")}
                    onClick={() => run("decode")}
                  >
                    <ScanLine />
                    Decode
                  </button>
                </div>
              </label>
              <div className="fields">
                <label>
                  Year, make & model
                  <input
                    placeholder="Enter or decode"
                    maxLength={120}
                    value={draft.description || ""}
                    onChange={(e) =>
                      update({ ...draft, description: e.target.value })
                    }
                  />
                </label>
                <label>
                  Reported title
                  <select
                    value={draft.title}
                    onChange={(e) =>
                      update({ ...draft, title: e.target.value })
                    }
                  >
                    <option value="clean">Clean</option>
                    <option value="salvage">Salvage</option>
                  </select>
                </label>
              </div>
              {vehicle && <Specs vehicle={vehicle} />}
              {standalone && (
                <button type="button" onClick={() => view("Analyze")}>
                  Use in analyzer
                </button>
              )}
              {draft.title === "salvage" && (
                <p>
                  Include structural repairs, inspection and rebuild costs.
                  Verify title eligibility.
                </p>
              )}
            </section>
            <section hidden={standalone}>
              <h2>
                Deal assumptions <small>USD</small>
              </h2>
              <div className="fields">
                {keys.map((k) => (
                  <label key={k}>
                    {labels[k]}
                    <div className="cash">
                      <span>$</span>
                      <input
                        required={!standalone}
                        type="number"
                        min="0"
                        max="1000000000"
                        step=".01"
                        placeholder="0.00"
                        value={draft[k] ?? ""}
                        onChange={(e) =>
                          update({ ...draft, [k]: e.target.value })
                        }
                      />
                    </div>
                  </label>
                ))}
              </div>
              <p>
                Enter zero for waived costs. Exclude itemized parts and labor
                from other repairs.
              </p>
              {check && (
                <p>
                  MarketCheck benchmark · {money(check.price)} · ZIP {check.zip}{" "}
                  · {check.miles.toLocaleString()} mi. Review or detach in
                  Market value.
                </p>
              )}
              {evidence && quote && (
                <p>
                  Dealer {evidence.basis === "sold" ? "sale" : "asking"} median
                  · {evidence.region} · {quote.count} matches · {quote.as_of}.
                  Editing the VIN, title, description or resale removes this
                  evidence.
                </p>
              )}
              <button
                type="button"
                className="alt"
                onClick={() => view("Market value")}
              >
                {evidence ? "Review comparables" : "Price with comparables"}
              </button>
              <details className="advanced">
                <summary>Fees, repairs &amp; financing</summary>
                <Costs value={draft} change={update} />
              </details>
              <button className="wide" value="calculate">
                <Calculator />
                Calculate scenarios
              </button>
            </section>
          </fieldset>
          <aside hidden={standalone}>
            <section className="summary">
              <small>EXPECTED NET PROFIT</small>
              <b>{expected ? money(expected.profit) : "—"}</b>
              <p>
                {expected
                  ? expected.meets_target
                    ? "Meets profit target"
                    : "Below profit target"
                  : "Enter costs or choose a sample lot"}
              </p>
              <div className="pair">
                <span>Total investment</span>
                {expected ? money(expected.investment) : "—"}
              </div>
              <div className="pair">
                <span>Return on investment</span>
                {expected?.roi_percent != null
                  ? expected.roi_percent + "%"
                  : "—"}
              </div>
              <div className="pair">
                <span>Maximum bid</span>
                {expected ? money(expected.max_bid) : "—"}
              </div>
              {expected && (
                <>
                  <div className="pair">
                    <span>Risk-adjusted bid</span>
                    {money(expected.risk_bid)}
                  </div>
                  <div className="pair">
                    <span>Break-even sale</span>
                    {money(expected.break_even)}
                  </div>
                </>
              )}
            </section>
            {expected && (
              <section>
                <h2>Cost breakdown</h2>
                {Object.entries({
                  Purchase: Math.round(Number(draft.purchase) * 100),
                  "Auction fees": expected.auction_total,
                  Transport: expected.transport_total,
                  Repairs: expected.repair_total,
                  Reconditioning: Math.round(
                    Number(draft.reconditioning || 0) * 100,
                  ),
                  Other: Math.round(Number(draft.other) * 100),
                  Holding: expected.holding,
                  Financing: expected.financing,
                }).map(([k, v]) => (
                  <div className="pair" key={k}>
                    {k}
                    <strong>{money(v)}</strong>
                  </div>
                ))}
              </section>
            )}
            <section>
              <h2>Profit scenarios</h2>
              {["conservative", "expected", "optimistic"].map((s, i) => (
                <div className="pair" key={s}>
                  <span>
                    {s}
                    <small>
                      {
                        [
                          "Resale −10% · Repairs +25%",
                          "Your estimates",
                          "Resale +5% · Repairs −10%",
                        ][i]
                      }
                    </small>
                  </span>
                  <strong>{results ? money(results[s].profit) : "—"}</strong>
                </div>
              ))}
              {writable ? (
                <div className="row">
                  <button disabled={busy} value="save">
                    <Check />
                    Save
                  </button>
                  <button disabled={busy} className="alt" value="review">
                    <Sparkles />
                    Review deal
                  </button>
                </div>
              ) : (
                <p>Read-only membership</p>
              )}
            </section>
            {review && (
              <section>
                <h2>Acquisition review</h2>
                <Findings review={review} />
              </section>
            )}
          </aside>
        </form>
      )}
    </>
  );
}
