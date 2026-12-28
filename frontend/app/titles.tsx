import { useState, useEffect } from "react";
import { encode } from "./studio";
type Unit = {
  vehicle_id: string;
  vin: string;
  title: string;
  sold: boolean;
  files: { id: string; name: string }[];
  reviews: {
    revision: number;
    actor: string;
    reviewed_at: string;
    note: string;
    asset_id: string;
    stage: string;
  }[];
};
export function Titles({
  api,
  path,
  access,
  busy,
  lock,
}: {
  api: <T>(url: string, data?: object) => Promise<T>;
  path: string;
  access: string;
  busy: boolean;
  lock: (v: boolean) => void;
}) {
  const [rows, set] = useState<Unit[]>();
  const [notice, show] = useState("");
  const [q, search] = useState("");
  const url = path + "/titles";
  useEffect(() => {
    let live = true;
    api<Unit[]>(url)
      .then((data) => {
        if (live) set(data);
      })
      .catch((e) => {
        if (live) show(e.message);
      });
    return () => {
      live = false;
    };
  }, [url, api]);
  async function perform(fn: () => Promise<string>) {
    lock(true);
    show("");
    try {
      show(await fn());
    } catch (e) {
      show((e as Error).message);
    } finally {
      lock(false);
    }
  }
  const matches = rows?.filter((u) => u.vin.includes(q.trim().toUpperCase()));
  return (
    <div className="titles" style={{ overflowWrap: "anywhere" }}>
      <section>
        <h2>Title records</h2>
        <p>
          Internal review only. Verify the document independently and record any
          completed transfer here. This does not verify title history or submit
          a filing.
        </p>
        <label>
          Find title by VIN
          <input
            type="search"
            value={q}
            onChange={(e) => search(e.target.value)}
          />
        </label>
        <button
          className="alt"
          disabled={busy}
          onClick={() =>
            perform(async () => {
              set(await api<Unit[]>(url));
              return "Title records refreshed.";
            })
          }
        >
          Refresh titles
        </button>
        <p role="status">{notice}</p>
        {!matches?.length && (
          <p>
            {rows ? "No matching vehicles." : notice ? "" : "Loading titles…"}
          </p>
        )}
      </section>
      {matches?.map((unit) => {
        const base = path + "/inventory/" + unit.vehicle_id + "/studio/assets";
        const latest = unit.reviews[0];
        const owner = access === "owner";
        return (
          <section key={unit.vehicle_id}>
            <h3>
              {unit.vin} · {unit.sold ? "Sold" : "In stock"}
            </h3>
            <p>
              {unit.title} title reported ·{" "}
              {latest?.stage ||
                (unit.files.length
                  ? "Awaiting submission"
                  : "Missing document")}
            </p>
            {unit.files.map((f) => (
              <button
                key={f.id}
                disabled={busy}
                className="alt"
                onClick={() =>
                  perform(async () => {
                    const a = document.createElement("a");
                    a.href = URL.createObjectURL(
                      await api<Blob>(base + "/" + f.id),
                    );
                    a.download = "title-" + unit.vin + ".pdf";
                    a.click();
                    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
                    return "Title download started.";
                  })
                }
              >
                Download {f.name} · {f.id.slice(0, 8)}
              </button>
            ))}
            {access !== "viewer" && (
              <>
                <form
                  className="settings"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const form = e.currentTarget;
                    const f = new FormData(form).get("file") as File;
                    void perform(async () => {
                      await api(base, {
                        name: f.name,
                        category: "Title",
                        content: await encode(f),
                      });
                      form.reset();
                      set(await api<Unit[]>(url));
                      return "Title PDF uploaded.";
                    });
                  }}
                >
                  <label>
                    Title PDF
                    <input type="file" required name="file" accept=".pdf" />
                  </label>
                  <button disabled={busy}>Upload title PDF</button>
                </form>
                {!!unit.files.length && (
                  <form
                    key={unit.reviews.length + "-" + unit.files.length}
                    className="settings"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const f = new FormData(e.currentTarget);
                      const stage = (
                        e.nativeEvent as SubmitEvent
                      ).submitter?.getAttribute("value");
                      if (
                        !stage ||
                        !confirm(
                          "Record " +
                            stage +
                            "? This permanently retains the referenced PDF and review.",
                        )
                      )
                        return;
                      void perform(async () => {
                        set(
                          await api<Unit[]>(url + "/" + unit.vehicle_id, {
                            revision: unit.reviews.length,
                            stage,
                            asset_id:
                              stage === "Submitted"
                                ? f.get("file")
                                : latest.asset_id,
                            note: f.get("note"),
                          }),
                        );
                        return "Recorded · " + stage;
                      });
                    }}
                  >
                    <label>
                      Document for new submission
                      <select name="file">
                        {unit.files.map((f) => (
                          <option value={f.id} key={f.id}>
                            {f.name} · {f.id.slice(0, 8)}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Review note
                      <input name="note" required maxLength={500} />
                    </label>
                    <div className="row" style={{ flexWrap: "wrap" }}>
                      <button value="Submitted" disabled={busy}>
                        Submit for review
                      </button>
                      {owner && latest?.stage === "Submitted" && (
                        <>
                          <button
                            disabled={busy}
                            value="Correction requested"
                            className="alt"
                          >
                            Request correction
                          </button>
                          <button disabled={busy} value="Reviewed">
                            Mark submitted PDF reviewed
                          </button>
                        </>
                      )}
                      {owner && latest?.stage === "Reviewed" && unit.sold && (
                        <button value="Transfer recorded" disabled={busy}>
                          Record transfer
                        </button>
                      )}
                    </div>
                    {latest && (
                      <p>
                        Decisions apply to submitted PDF{" "}
                        {latest.asset_id.slice(0, 8)}.
                      </p>
                    )}
                  </form>
                )}
              </>
            )}
            {unit.reviews.map((r) => (
              <div key={r.revision} className="worklog">
                <b>
                  {r.stage} · {r.asset_id.slice(0, 8)}
                </b>
                <p>{r.note}</p>
                <small>
                  {r.actor} · {new Date(r.reviewed_at).toLocaleString()}
                </small>
              </div>
            ))}
          </section>
        );
      })}
    </div>
  );
}
