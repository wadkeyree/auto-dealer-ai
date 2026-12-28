import { useState, useEffect } from "react";
export type Card = {
  dealer: string;
  name: string;
  photo: string | null;
  vin: string;
  title: string;
  price: number;
  mileage: number;
  body: string;
  disclosures: string;
};
type Catalog = {
  cards: { vehicle: string; published: string | null; card: Card }[];
  inbox: {
    id: string;
    submitted: string;
    vin: string;
    contact: { name: string; phone: string; email: string };
    note: string;
    existing: number;
  }[];
};
export function Listing({ card: c }: { card: Card }) {
  return (
    <article className="listing">
      {c.photo && (
        <img src={"data:image/jpeg;base64," + c.photo} alt={c.name} />
      )}
      <h2>{c.name}</h2>
      <strong>
        {(c.price / 100).toLocaleString("en-US", {
          style: "currency",
          currency: "USD",
        })}
      </strong>
      <p>
        {c.mileage.toLocaleString("en-US")} miles · {c.title} title reported
      </p>
      <small>VIN {c.vin}</small>
      <p>{c.body}</p>
      {c.disclosures && (
        <p>
          <b>Disclosures</b> {c.disclosures}
        </p>
      )}
    </article>
  );
}
export function CatalogDesk({
  path,
  api,
  lock,
  busy,
}: {
  path: string;
  api: <T>(url: string, data?: object) => Promise<T>;
  lock: (b: boolean) => void;
  busy: boolean;
}) {
  const [state, set] = useState<Catalog>();
  const [notice, show] = useState("");
  const url = path + "/catalog";
  useEffect(() => {
    let live = true;
    api<Catalog>(url)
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
  async function run(route = "", body?: object) {
    lock(true);
    show("");
    try {
      set(await api<Catalog>(url + route, body));
      show(body ? "Changes saved." : "Refreshed.");
    } catch (e) {
      show((e as Error).message);
    } finally {
      lock(false);
    }
  }
  return (
    <div className="catalog">
      <section>
        <h2>Public showroom</h2>
        <p>
          Review the latest saved ad and cover photo for each sale-ready
          vehicle. Publishing shares the displayed snapshot, including VIN and
          dealer name. Changes require republishing. Reserving, selling or
          reopening withdraws the listing.
        </p>
        <div className="row">
          <a
            href={path.replace("/dealerships/", "/showroom/")}
            target="_blank"
            rel="noopener noreferrer"
          >
            Open public showroom
          </a>
          <button disabled={busy} className="alt" onClick={() => run()}>
            Refresh showroom
          </button>
        </div>
        <p role="status">{notice}</p>
      </section>
      {state && (
        <>
          <section>
            <h3>Website inquiries · {state.inbox.length}</h3>
            {state.inbox.map((q) => (
              <details key={q.id}>
                <summary>
                  {q.contact.name} · {q.vin}
                </summary>
                <p>
                  {q.contact.email} {q.contact.phone} ·{" "}
                  {new Date(q.submitted).toLocaleString()}
                </p>
                <p>{q.note}</p>
                {q.existing > 0 ? (
                  <p>
                    Contact already exists. Record the inquiry in CRM before
                    dismissing.
                  </p>
                ) : (
                  <button
                    disabled={busy}
                    onClick={() => run("/inbox/" + q.id + "/accept", {})}
                  >
                    Create website lead
                  </button>
                )}
                <button
                  disabled={busy}
                  className="alt"
                  onClick={() => {
                    if (confirm("Permanently dismiss this inquiry?"))
                      void run("/inbox/" + q.id + "/dismiss", {});
                  }}
                >
                  Dismiss inquiry
                </button>
              </details>
            ))}
          </section>
          {!state.cards.length && (
            <section>
              Mark a manual vehicle ready for sale and save a listing draft in
              the vehicle studio.
            </section>
          )}
          <div className="showgrid">
            {state.cards.map(({ vehicle, card, published }) => (
              <section key={vehicle}>
                <small>
                  {published ? "Live · latest draft below" : "Private draft"}
                </small>
                <Listing card={card} />
                <div className="row">
                  <button
                    disabled={busy}
                    onClick={() => {
                      if (
                        confirm(
                          "Publish this vehicle, photo and ad to the public showroom?",
                        )
                      )
                        void run("/vehicles/" + vehicle, { card });
                    }}
                  >
                    {published ? "Republish listing" : "Publish listing"}
                  </button>
                  {published && (
                    <button
                      className="alt"
                      disabled={busy}
                      onClick={() =>
                        run("/vehicles/" + vehicle, { card: null })
                      }
                    >
                      Withdraw listing
                    </button>
                  )}
                </div>
              </section>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
