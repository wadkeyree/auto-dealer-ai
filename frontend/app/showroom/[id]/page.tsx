"use client";
import { useEffect, useState, use } from "react";
import { Listing, type Card } from "../../catalog";

function Interest({ url }: { url: string }) {
  const [notice, show] = useState("");
  const [pending, lock] = useState(false);
  const [done, finish] = useState(false);
  return (
    <details>
      <summary>Ask about this vehicle</summary>
      {!done && (
        <form
          className="settings"
          onSubmit={async (e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            lock(true);
            try {
              const res = await fetch(url, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  contact: { name: data.get("name"), email: data.get("email") },
                  note: data.get("note"),
                }),
              });
              if (res.ok) {
                finish(true);
                show("Inquiry received by the dealership.");
              } else
                show(
                  res.status === 404
                    ? "Listing no longer available."
                    : "Check your details and try again.",
                );
            } catch {
              show("Connection unavailable. Please try again.");
            } finally {
              lock(false);
            }
          }}
        >
          <label>
            Your name
            <input name="name" required maxLength={120} />
          </label>
          <label>
            Your email
            <input name="email" type="email" required maxLength={254} />
          </label>
          <label>
            Question
            <textarea name="note" required maxLength={1000} />
          </label>
          <p>
            The dealership receives your name, email and question to respond to
            this inquiry.
          </p>
          <button disabled={pending}>Send inquiry</button>
        </form>
      )}
      <p role="status">{notice}</p>
    </details>
  );
}
export default function Showroom({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const url = "/api/v1/showroom/" + encodeURIComponent(id);
  const [cards, set] = useState<{ id: string; card: Card }[]>();
  const [error, fail] = useState(false);
  const [query, search] = useState("");
  useEffect(() => {
    let live = true;
    fetch(url, { cache: "no-store" })
      .then((r) => {
        if (!r.ok) throw Error();
        return r.json();
      })
      .then((data) => {
        if (live) set(data);
      })
      .catch(() => {
        if (live) fail(true);
      });
    return () => {
      live = false;
    };
  }, [url]);
  const matches = cards?.filter(({ card }) =>
    (card.name + " " + card.vin)
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  return (
    <div className="catalog">
      <main>
        <section>
          <small>VEHICLES FOR SALE</small>
          <h1>{cards?.[0]?.card.dealer || "Dealer showroom"}</h1>
          {cards?.length ? (
            <label>
              Search by vehicle or VIN
              <input
                type="search"
                value={query}
                onChange={(e) => search(e.target.value)}
              />
            </label>
          ) : (
            <p>
              {error
                ? "Showroom unavailable."
                : cards
                  ? "No vehicles available."
                  : "Loading vehicles…"}
            </p>
          )}
          {!!cards?.length && !matches?.length && <p>No matching vehicles.</p>}
        </section>
        <div className="showgrid">
          {matches?.map(({ id, card }) => (
            <section key={id}>
              <Listing card={card} />
              <Interest url={url + "/" + id} />
            </section>
          ))}
        </div>
      </main>
    </div>
  );
}
