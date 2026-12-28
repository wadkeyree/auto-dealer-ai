import { useEffect, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  FileText,
  PenLine,
  Star,
  Download,
  Trash2,
} from "lucide-react";

type Api = <T>(path: string, data?: object) => Promise<T>;
type Asset = {
  id: string;
  kind: "photo" | "document";
  category: string;
  name: string;
};
type Draft = {
  revision: number;
  channel: string;
  price: number;
  mileage: number;
  features: string;
  disclosures: string;
  body: string;
};
type Data = {
  assets: Asset[];
  documents: string[];
  categories: string[];
  inspection: boolean;
  draft: Draft | null;
  ai: boolean;
  photo_review: boolean;
  price: number;
  basis: string;
};
const channels = [
  "Dealer website",
  "Facebook Marketplace",
  "Craigslist",
  "AutoTrader",
  "Cars.com",
];
const usd = (value: number) =>
  value.toLocaleString("en-US", { style: "currency", currency: "USD" });
export function encode(file: File) {
  return new Promise<string>((resolve, reject) => {
    if (!file.size || file.size > 5242880)
      return reject(Error("Choose a nonempty file up to 5 MiB."));
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.onerror = () => reject(Error("Cannot read this file."));
    reader.readAsDataURL(file);
  });
}
function Photo({ api, path, name }: { api: Api; path: string; name: string }) {
  const [url, set] = useState("");
  useEffect(() => {
    let active = true;
    let src = "";
    set("");
    api<Blob>(path)
      .then((blob) => {
        if (active) {
          src = URL.createObjectURL(blob);
          set(src);
        }
      })
      .catch(() => {
        if (active) set("error");
      });
    return () => {
      active = false;
      if (src) URL.revokeObjectURL(src);
    };
  }, [api, path]);
  if (!url) return <span>Loading photo…</span>;
  if (url === "error") return <span>Photo unavailable</span>;
  return <img src={url} alt={name} draggable={false} />;
}
type Props = {
  api: Api;
  path: string;
  vehicle: string;
  title: string;
  demo: boolean;
  ready: boolean;
  writable: boolean;
  busy: boolean;
  lock: (b: boolean) => void;
  back: () => void;
  coverChanged: (id: string | null) => void;
};
export function Studio(props: Props) {
  const { api, path, back } = props;
  const [initial, set] = useState<Data>();
  const [error, fail] = useState("");
  useEffect(() => {
    api<Data>(path)
      .then(set)
      .catch((e) => fail(e.message));
  }, [api, path]);
  if (!initial)
    return (
      <section>
        <button className="alt" onClick={back}>
          Back to vehicle
        </button>
        <p role="status">{error || "Loading vehicle files…"}</p>
      </section>
    );
  return <Editor {...props} initial={initial} />;
}
function Editor({
  api,
  path,
  vehicle,
  title,
  demo,
  ready,
  writable,
  busy,
  lock,
  back,
  coverChanged,
  initial,
}: Props & { initial: Data }) {
  const [assets, setAssets] = useState(initial.assets);
  function replace(next: Asset[]) {
    setAssets(next);
    coverChanged(next.find((asset) => asset.kind === "photo")?.id ?? null);
  }
  const [tab, view] = useState("Documents");
  const [notice, notify] = useState("");
  const [review, advise] = useState<{ id: string; text: string }>();
  const [preview, zoom] = useState<Asset>();
  const [revision, revise] = useState(initial.draft?.revision || 0);
  const [channel, platform] = useState(initial.draft?.channel || channels[0]);
  const [price, ask] = useState(
    String((initial.draft?.price ?? initial.price) / 100),
  );
  const [miles, odometer] = useState(
    initial.draft ? String(initial.draft.mileage) : "",
  );
  const [features, describe] = useState(initial.draft?.features || "");
  const [disclosures, disclose] = useState(initial.draft?.disclosures || "");
  const [body, write] = useState(initial.draft?.body || "");
  const [dirty, mark] = useState(false);
  const photos = assets.filter((x) => x.kind === "photo");
  const docs = assets.filter((x) => x.kind === "document");
  const listing = [
    demo ? "SIMULATED VEHICLE · FOR PRACTICE ONLY" : "",
    vehicle,
    title === "salvage" ? "Salvage title reported" : "Clean title reported",
    [
      Number(price) > 0 ? usd(Number(price)) : "",
      miles !== "" ? Number(miles).toLocaleString("en-US") + " miles" : "",
    ]
      .filter(Boolean)
      .join(" · "),
    body.trim(),
    disclosures.trim() ? "Disclosures: " + disclosures.trim() : "",
  ]
    .filter(Boolean)
    .join("\n\n");
  const filePath = (x: Asset) => path + "/assets/" + x.id;
  async function perform(run: () => Promise<void>) {
    notify("");
    lock(true);
    try {
      await run();
    } catch (e) {
      notify((e as Error).message);
    } finally {
      lock(false);
    }
  }
  function download(x: Asset) {
    perform(async () => {
      const url = URL.createObjectURL(await api<Blob>(filePath(x)));
      const a = document.createElement("a");
      a.href = url;
      a.download =
        x.kind === "document"
          ? x.name.replace(/\.pdf$/i, "") + ".pdf"
          : x.name.replace(/\.[^.]+$/, "") + ".jpg";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    });
  }
  function controls(x: Asset) {
    return (
      <>
        <button
          type="button"
          disabled={busy}
          aria-label={"Download " + x.name}
          title="Download"
          className="icon"
          onClick={() => download(x)}
        >
          <Download />
        </button>
        {writable && (
          <button
            type="button"
            disabled={busy}
            aria-label={"Remove " + x.name}
            title="Remove"
            className="icon"
            onClick={() => {
              if (
                confirm("Permanently remove " + x.name + " from this vehicle?")
              )
                perform(async () => {
                  replace(await api<Asset[]>(filePath(x) + "/remove", {}));
                  if (preview?.id === x.id) zoom(undefined);
                  notify("File removed");
                });
            }}
          >
            <Trash2 />
          </button>
        )}
      </>
    );
  }
  function upload(photo: boolean) {
    if (!writable) return <p>Read-only membership</p>;
    return (
      <form
        className="settings"
        key={tab}
        onSubmit={(e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const entries = new FormData(form);
          const files = entries.getAll("files") as File[];
          perform(async () => {
            let count = 0;
            for (const file of files) {
              try {
                const data = {
                  name: file.name,
                  category: entries.get("category"),
                  content: await encode(file),
                };
                replace(await api<Asset[]>(path + "/assets", data));
                count++;
              } catch (e) {
                throw Error(
                  count +
                    " uploaded. Stopped at " +
                    file.name +
                    ". " +
                    (e as Error).message,
                );
              }
            }
            form.reset();
            notify(count + " uploaded");
          });
        }}
      >
        <fieldset disabled={busy}>
          <div className="fields">
            <label>
              {photo ? "Photo category" : "Document type"}
              <select name="category">
                {(photo ? initial.categories : initial.documents).map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
            <label>
              {photo ? "Choose photos" : "Choose PDF"}
              <input
                name="files"
                type="file"
                multiple={photo}
                required
                accept={
                  photo ? "image/jpeg,image/png,image/webp" : "application/pdf"
                }
              />
            </label>
          </div>
          <p>
            {photo
              ? "JPEG, PNG or WebP · 24 MP max. Stored as JPEG up to 2400 px."
              : "Trusted PDF files only. Documents stay private to the dealership."}{" "}
            5 MiB each · up to 40 files per collection.
          </p>
          <button>{photo ? "Upload photos" : "Upload document"}</button>
        </fieldset>
      </form>
    );
  }
  function move(from: number, to: number) {
    if (
      busy ||
      !writable ||
      from === to ||
      from < 0 ||
      from >= photos.length ||
      to < 0 ||
      to >= photos.length
    )
      return;
    const ids = photos.map((x) => x.id);
    ids.splice(to, 0, ids.splice(from, 1)[0]);
    perform(async () => {
      replace(await api<Asset[]>(path + "/order", ids));
      notify("Photo order saved");
    });
  }
  return (
    <div className="studio">
      <section>
        <div className="row stockbar">
          <button
            className="alt"
            disabled={busy}
            onClick={() => {
              if (!dirty || confirm("Discard unsaved listing edits?")) back();
            }}
          >
            <ArrowLeft />
            Back to vehicle
          </button>
          <em>
            {demo ? "Simulated · " : ""}
            {title} title
          </em>
        </div>
        <h2>{vehicle}</h2>
        <nav>
          {["Documents", "Photos", "Listing"].map((name, i) => (
            <button
              key={name}
              disabled={busy}
              className={name === tab ? "active" : ""}
              onClick={() => {
                view(name);
                notify("");
              }}
            >
              {
                [<FileText key="d" />, <Camera key="p" />, <PenLine key="l" />][
                  i
                ]
              }
              {name}
            </button>
          ))}
        </nav>
        {(notice || busy) && <p role="status">{busy ? "Working…" : notice}</p>}
        {tab === "Documents" && (
          <>
            <h2>Vehicle documents</h2>
            {upload(false)}
          </>
        )}
        {tab === "Photos" && (
          <>
            <h2>Vehicle gallery</h2>
            {upload(true)}
          </>
        )}
        {tab === "Listing" && (
          <p>
            {ready
              ? "Internal sale readiness confirmed."
              : "Pending sale readiness. Verify inspections and paperwork."}{" "}
            Save a draft for owner review in Showroom. No marketplace posts are
            sent.
          </p>
        )}
      </section>
      {tab === "Documents" ? (
        <section>
          <h2>Document checklist</h2>
          <p>Missing files are reminders. Some categories may not apply.</p>
          {initial.documents.map((category) => {
            const group = docs.filter((d) => d.category === category);
            const inspection = category === "Inspection" && initial.inspection;
            return (
              <div className="worklog" key={category}>
                <strong>{category}</strong>
                {!group.length && !inspection && <small>Missing</small>}
                {inspection && <small>Report on file in vehicle history</small>}
                {group.map((x) => (
                  <div className="row" key={x.id}>
                    <span>{x.name}</span>
                    {controls(x)}
                  </div>
                ))}
              </div>
            );
          })}
        </section>
      ) : tab === "Photos" ? (
        <section>
          <h2>
            Listing photos <em>{photos.length} / 40</em>
          </h2>
          <p>
            {photos.length
              ? "First photo is the cover. Drag to reorder or use the arrows."
              : "Upload photos to create a gallery."}
          </p>
          {preview && (
            <div className="fullphoto">
              <Photo api={api} path={filePath(preview)} name={preview.name} />
              {initial.photo_review && (
                <>
                  <button
                    disabled={busy}
                    onClick={() => {
                      if (
                        !confirm(
                          "Send this photo to OpenAI for a billable review? Use only authorized photos with no people, plates, personal details or paperwork.",
                        )
                      )
                        return;
                      perform(async () => {
                        advise(undefined);
                        const r = await api<{
                          advice?: string;
                          error?: string;
                          status?: string;
                        }>(filePath(preview) + "/review", { confirmed: true });
                        if (r.error || !r.advice)
                          throw Error(r.error || "Photo review unavailable.");
                        advise({
                          id: preview.id,
                          text:
                            (r.status === "simulated" ? "Simulated · " : "") +
                            r.advice,
                        });
                      });
                    }}
                  >
                    Review photo with AI
                  </button>
                  {review?.id === preview.id && (
                    <section>
                      <h3>AI observations · unverified</h3>
                      <p>{review.text}</p>
                      <small>
                        Estimates only. Confirm with a mechanic and obtain a
                        written quote. No order or expense has been recorded.
                      </small>
                    </section>
                  )}
                </>
              )}
              <button className="alt" onClick={() => zoom(undefined)}>
                Close preview
              </button>
            </div>
          )}
          <div className="gallery">
            {photos.map((x, i) => (
              <article
                key={x.id}
                draggable={writable && !busy}
                onDragStart={(e) =>
                  e.dataTransfer.setData("application/x-vehicle-photo", x.id)
                }
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  move(
                    photos.findIndex(
                      (p) =>
                        p.id ===
                        e.dataTransfer.getData("application/x-vehicle-photo"),
                    ),
                    i,
                  );
                }}
              >
                <button
                  className="thumb"
                  aria-label={"Preview " + x.name}
                  onClick={() => zoom(x)}
                >
                  <Photo
                    api={api}
                    path={filePath(x) + "?thumbnail=true"}
                    name={x.name}
                  />
                </button>
                <small>
                  {i === 0 ? "Cover · " : ""}
                  {x.category} · {x.name}
                </small>
                <div className="row">
                  {writable && (
                    <>
                      <button
                        className="icon"
                        disabled={busy || i === 0}
                        aria-label={"Make cover " + x.name}
                        title="Make cover"
                        onClick={() => move(i, 0)}
                      >
                        <Star />
                      </button>
                      <button
                        className="icon"
                        disabled={busy || i === 0}
                        aria-label={"Earlier " + x.name}
                        title="Earlier"
                        onClick={() => move(i, i - 1)}
                      >
                        <ArrowLeft />
                      </button>
                      <button
                        className="icon"
                        disabled={busy || i === photos.length - 1}
                        aria-label={"Later " + x.name}
                        title="Later"
                        onClick={() => move(i, i + 1)}
                      >
                        <ArrowRight />
                      </button>
                    </>
                  )}
                  {controls(x)}
                </div>
              </article>
            ))}
          </div>
        </section>
      ) : (
        <div className="desk">
          <section>
            <h2>
              Listing editor{" "}
              <small>
                {dirty
                  ? "Unsaved"
                  : revision
                    ? "Saved · v" + revision
                    : "New draft"}
              </small>
            </h2>
            <form
              className="settings"
              onChange={() => {
                mark(true);
                notify("");
              }}
              onSubmit={(e) => {
                e.preventDefault();
                const mode =
                  (e.nativeEvent as SubmitEvent).submitter?.getAttribute(
                    "value",
                  ) || "save";
                const details = {
                  price: Math.round(Number(price) * 100),
                  mileage: Number(miles),
                  channel,
                  features,
                  disclosures,
                };
                if (mode === "save") {
                  if (!body.trim()) {
                    notify("Write or generate a description first.");
                    return;
                  }
                  perform(async () => {
                    const saved = await api<Draft>(path + "/draft", {
                      ...details,
                      revision,
                      body,
                    });
                    revise(saved.revision);
                    mark(false);
                    notify("Listing draft saved");
                  });
                } else {
                  if (
                    mode === "ai" &&
                    !confirm(
                      "Send the vehicle description, reported title, channel and features to OpenAI? This uses the daily AI allowance.",
                    )
                  )
                    return;
                  if (
                    body.trim() &&
                    !confirm("Replace the current description?")
                  )
                    return;
                  perform(async () => {
                    const result = await api<{ body: string; error?: string }>(
                      path + "/generate?ai=" + (mode === "ai"),
                      details,
                    );
                    if (result.error) throw Error(result.error);
                    write(result.body);
                    mark(true);
                    notify(
                      mode === "ai"
                        ? "AI draft generated. Check every claim."
                        : "Template generated. Review before saving.",
                    );
                  });
                }
              }}
            >
              <fieldset disabled={!writable || busy}>
                <label>
                  Marketplace
                  <select
                    value={channel}
                    onChange={(e) => platform(e.target.value)}
                  >
                    {channels.map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </label>
                <div className="fields">
                  <label>
                    Asking price ($)
                    <input
                      type="number"
                      required
                      min=".01"
                      max="1000000000"
                      step=".01"
                      value={price}
                      onChange={(e) => ask(e.target.value)}
                    />
                  </label>
                  <label>
                    Listing mileage
                    <input
                      type="number"
                      required
                      min="0"
                      max="2000000"
                      value={miles}
                      onChange={(e) => odometer(e.target.value)}
                    />
                  </label>
                </div>
                <p>
                  Starting reference · {initial.basis} ·{" "}
                  {usd(initial.price / 100)}. Check current prices before use.
                </p>
                <label>
                  Verified features
                  <textarea
                    maxLength={600}
                    value={features}
                    onChange={(e) => describe(e.target.value)}
                  />
                </label>
                <label>
                  Condition and disclosures
                  <textarea
                    maxLength={600}
                    value={disclosures}
                    onChange={(e) => disclose(e.target.value)}
                  />
                </label>
                <div className="row">
                  <button value="template" className="alt">
                    Generate template
                  </button>
                  {initial.ai ? (
                    <button value="ai">Generate with AI</button>
                  ) : (
                    <small>AI disabled · template available</small>
                  )}
                </div>
                <label>
                  Listing description
                  <textarea
                    rows={6}
                    maxLength={4000}
                    value={body}
                    onChange={(e) => write(e.target.value)}
                  />
                </label>
                <button value="save">Save draft</button>
              </fieldset>
            </form>
          </section>
          <section>
            <h2>Ad preview</h2>
            <small>{channel}</small>
            {photos.length > 0 && (
              <Photo
                api={api}
                path={filePath(photos[0])}
                name={photos[0].name}
              />
            )}
            <p className="adcopy">{listing}</p>
            {writable && (
              <button
                className="alt"
                disabled={dirty || !revision || busy}
                onClick={() =>
                  perform(async () => {
                    await navigator.clipboard.writeText(listing);
                    notify("Listing copied");
                  })
                }
              >
                Copy saved listing
              </button>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
