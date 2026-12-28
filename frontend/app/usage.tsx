import { useEffect, useState } from "react";
type Counts = { ai: number; market: number };
type Usage = {
  day: string;
  maximum: Counts;
  used: { ai: number | null; market: number };
  limits: { version: number; ai: number | null; market: number | null };
  tokens: number;
};
export function UsagePanel({
  path,
  api,
}: {
  path: string;
  api: <T>(url: string, data?: object) => Promise<T>;
}) {
  const [usage, set] = useState<Usage>();
  const [busy, lock] = useState(false);
  const [notice, show] = useState("");
  const [revision, reset] = useState(0);
  useEffect(() => {
    let live = true;
    api<Usage>(path)
      .then((data) => {
        if (live) set(data);
      })
      .catch((e) => {
        if (live) show(e.message);
      });
    return () => {
      live = false;
    };
  }, [api, path]);
  async function load(data?: object) {
    lock(true);
    show("");
    try {
      set(await api<Usage>(path, data));
      reset((n) => n + 1);
      show(data ? "Usage limits saved." : "Usage refreshed.");
    } catch (e) {
      show((e as Error).message);
    } finally {
      lock(false);
    }
  }
  return (
    <details>
      <summary>Provider usage and limits</summary>
      <p>
        Daily attempts reset at midnight UTC. Failed and blocked AI attempts can
        count. Blank limits use the platform allowance. Zero disables that
        service. Verify charges separately with each provider.
      </p>
      <button className="alt" disabled={busy} onClick={() => load()}>
        Refresh usage
      </button>
      <p role="status">{notice}</p>
      {usage && (
        <form
          key={revision}
          className="settings"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const cap = (k: string) =>
              f.get(k) === "" ? null : Number(f.get(k));
            void load({
              version: usage.limits.version,
              ai: cap("ai"),
              market: cap("market"),
            });
          }}
        >
          <p>
            {usage.day} UTC · {usage.tokens.toLocaleString()} reported AI tokens
            this month
          </p>
          <fieldset disabled={busy}>
            {(["ai", "market"] as const).map((k) => {
              const max = usage.maximum[k],
                limit = Math.min(max, usage.limits[k] ?? max),
                used = usage.used[k];
              return (
                <div key={k}>
                  <label>
                    {k === "ai"
                      ? "Daily AI limit"
                      : "Daily market lookup limit"}
                    <input
                      type="number"
                      name={k}
                      min={0}
                      max={max}
                      step={1}
                      defaultValue={usage.limits[k] ?? ""}
                      placeholder={"Platform allowance " + max}
                    />
                  </label>
                  <p>
                    {used ?? "Unknown"} attempts · {limit} allowed ·{" "}
                    {limit === 0
                      ? "Disabled"
                      : used === null
                        ? "Usage unavailable"
                        : used >= limit
                          ? "Limit reached"
                          : used >= limit * 0.8
                            ? "Approaching limit"
                            : limit - used + " remaining"}
                  </p>
                </div>
              );
            })}
            <button>Save usage limits</button>
          </fieldset>
        </form>
      )}
    </details>
  );
}
