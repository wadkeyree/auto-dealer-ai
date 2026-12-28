import { useEffect, useState, useRef, type ReactNode } from "react";
import {
  Warehouse,
  LayoutDashboard,
  Users,
  FileText,
  ScrollText,
  BookOpen,
  Store,
  ListChecks,
  Calculator,
  ScanLine,
  ChartNoAxesCombined,
  CarFront,
  History,
  Columns2,
  Sparkles,
  Settings,
  Plus,
  Menu,
  X,
  ListFilter,
  type LucideIcon,
} from "lucide-react";

type Group = [string, [string, LucideIcon, boolean?][]];
const groups: Group[] = [
  [
    "Dealership",
    [
      ["Inventory", Warehouse],
      ["Dashboard", LayoutDashboard],
      ["CRM", Users],
      ["Sales", FileText],
      ["Showroom", Store, true],
    ],
  ],
  [
    "Acquisition",
    [
      ["Analyze", Calculator],
      ["Opportunities", ListFilter],
      ["Vehicle intelligence", ScanLine],
      ["Market value", ChartNoAxesCombined],
      ["Saved", History],
      ["Compare", Columns2],
      ["Assistant", Sparkles],
      ["Sample lots", CarFront],
    ],
  ],
  [
    "Administration",
    [
      ["Titles", ScrollText],
      ["Accounting", BookOpen, true],
      ["Operations", ListChecks, true],
      ["Settings", Settings],
    ],
  ],
];
export function Sidebar({
  brand,
  picker,
  tools,
  owner,
  tab,
  navigate,
  busy,
  newDraft,
  count,
}: {
  brand: ReactNode;
  picker: ReactNode;
  tools: ReactNode;
  owner: boolean;
  tab: string;
  navigate: (tab: string) => void;
  busy: boolean;
  newDraft: () => void;
  count: number;
}) {
  const [compact, narrow] = useState(() => window.innerWidth < 1080);
  const drawer = useRef<HTMLDialogElement>(null);
  const close = () => drawer.current?.close();
  useEffect(() => {
    const wide = window.matchMedia("(min-width: 1080px)");
    const resize = () => {
      close();
      narrow(!wide.matches);
    };
    wide.addEventListener("change", resize);
    return () => wide.removeEventListener("change", resize);
  }, []);
  const panel = (mobile: boolean) => (
    <div className="rail">
      <div className="railBrand">
        {brand}
        {mobile && (
          <button aria-label="Close menu" onClick={close}>
            <X />
          </button>
        )}
      </div>
      {!mobile && <div className="railPicker">{picker}</div>}
      <nav aria-label="Workspace">
        <button
          className="startEval"
          disabled={busy}
          onClick={() => {
            close();
            newDraft();
          }}
        >
          <Plus />
          New evaluation
        </button>
        {groups.map(([group, items]) => (
          <div key={group}>
            <small>{group}</small>
            {items.map(([name, Icon, restricted]) =>
              restricted && !owner ? null : (
                <button
                  key={name}
                  disabled={busy}
                  aria-current={name === tab ? "page" : undefined}
                  onClick={() => {
                    close();
                    navigate(name);
                  }}
                >
                  <Icon />
                  {name}
                  {name === "Saved" && <span aria-hidden>{count}</span>}
                </button>
              ),
            )}
          </div>
        ))}
      </nav>
      <div
        className="railTools"
        onClick={(e) => {
          if ((e.target as HTMLElement).closest("button")) close();
        }}
      >
        {tools}
      </div>
    </div>
  );
  if (!compact) return <aside className="sidePanel">{panel(false)}</aside>;
  return (
    <>
      <div className="mobileBar">
        <button
          aria-label="Open menu"
          aria-haspopup="dialog"
          onClick={() => drawer.current?.showModal()}
        >
          <Menu />
          Menu
        </button>
        {picker}
      </div>
      <dialog
        ref={drawer}
        className="drawer"
        aria-label="Navigation"
        onClick={(e) => {
          if (e.target === drawer.current) close();
        }}
      >
        {panel(true)}
      </dialog>
    </>
  );
}
