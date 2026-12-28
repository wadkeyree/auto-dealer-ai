import { useEffect, useState } from "react";
type Team = {
  staff: { person: string; permission: "buyer" | "viewer" }[];
  invitations: { code: string; access: string; expires: string }[];
};
export function ManageTeam({
  path,
  api,
}: {
  path: string;
  api: <T>(url: string, body?: object) => Promise<T>;
}) {
  const [state, set] = useState<Team>();
  const [busy, lock] = useState(false);
  const [message, show] = useState("");
  useEffect(() => {
    let live = true;
    api<Team>(path)
      .then((t) => {
        if (live) set(t);
      })
      .catch((e) => {
        if (live) show(e.message);
      });
    return () => {
      live = false;
    };
  }, [api, path]);
  async function run(suffix = "", data?: object) {
    lock(true);
    show("");
    try {
      set(await api<Team>(path + suffix, data));
      show(data ? "Access updated." : "Team refreshed.");
    } catch (e) {
      show((e as Error).message);
    } finally {
      lock(false);
    }
  }
  return (
    <details style={{ overflowWrap: "anywhere" }}>
      <summary>Manage staff and invitations</summary>
      <button className="alt" disabled={busy} onClick={() => run()}>
        Refresh team
      </button>
      <p role="status">{message}</p>
      {state && (
        <>
          <h3>Staff · {state.staff.length}</h3>
          {state.staff.map(({ person, permission }) => (
            <div key={person} className="worklog">
              <p>
                {person} · {permission}
              </p>
              <div className="row">
                {[permission === "viewer" ? "buyer" : "viewer", "remove"].map(
                  (requested) => (
                    <button
                      disabled={busy}
                      key={requested}
                      className="alt"
                      onClick={() => {
                        if (
                          confirm(
                            requested === "remove"
                              ? "Remove dealership access for " + person + "?"
                              : "Change " + person + " to " + requested + "?",
                          )
                        )
                          void run("/access", {
                            person,
                            prior: permission,
                            requested,
                          });
                      }}
                    >
                      {requested === "remove"
                        ? "Remove access"
                        : "Make " + requested}
                    </button>
                  ),
                )}
              </div>
            </div>
          ))}
          <h3>Pending invitations · {state.invitations.length}</h3>
          {state.invitations.map((x) => (
            <div key={x.code} className="worklog">
              <p>
                {x.access} · {x.code.slice(0, 8)}… · Expires{" "}
                {new Date(x.expires).toLocaleString()}
              </p>
              <button
                className="alt"
                disabled={busy}
                onClick={() => {
                  if (confirm("Revoke this invitation immediately?"))
                    void run("/revoke/" + x.code, {});
                }}
              >
                Revoke invitation
              </button>
            </div>
          ))}
        </>
      )}
    </details>
  );
}
