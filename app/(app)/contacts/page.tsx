// frontend/app/(app)/contacts/page.tsx
"use client";

import { Suspense, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronDown,
  Download,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { useApi, useAuth } from "@/lib/auth-context";
import {
  cap,
  dateOnly,
  fullName,
  moneyTotals,
  SOURCE_LABEL,
  STAGE_LABEL,
} from "@/lib/format";
import {
  Empty,
  ErrorNote,
  Loading,
  PageHeader,
  Pager,
  Pill,
  StageBadge,
} from "@/components/ui";

type ContactRow = {
  id: number;
  primary_email: string | null;
  primary_mobile: string | null;
  first_name: string | null;
  last_name: string | null;
  country: string | null;
  stage: string;
  lead_source: string;
  first_page_seen: string | null;
  utm_campaign: string | null;
  email_consent: number | null;
  unsubscribed: number;
  is_internal: number;
  purchase_count: number;
  paid_purchase_count: number;
  paid_inr: string | number;
  paid_usd: string | number;
  last_purchase_at: string | null;
  products: string | null;
};
type ListResponse = {
  data: ContactRow[];
  total: number;
  page: number;
  pageSize: number;
};
type Options = {
  stages: string[];
  focuses: string[];
  formats: string[];
  sources: string[];
  products: { product_code: string; name: string | null }[];
  campaigns: string[];
  countries: string[];
  currencies: string[];
};

const FILTER_KEYS = [
  "q",
  "stage",
  "buyer",
  "focus",
  "format",
  "product",
  "currency",
  "source",
  "country",
  "campaign",
  "consent",
  "unsubscribed",
  "has_mobile",
  "internal",
  "sort",
  "dir",
];

/** Sortable columns: key sent to the API as ?sort=, and the first-click direction. */
type SortKey =
  | "recent"
  | "newest"
  | "email"
  | "stage"
  | "products"
  | "orders"
  | "paid"
  | "last_purchase"
  | "source";
const SORT_DEFAULT_DIR: Record<SortKey, "asc" | "desc"> = {
  recent: "desc",
  newest: "desc",
  email: "asc",
  stage: "desc",
  products: "asc",
  orders: "desc",
  paid: "desc",
  last_purchase: "desc",
  source: "asc",
};
const SORT_LABEL: [SortKey, string][] = [
  ["recent", "Latest activity"],
  ["newest", "Newest contact"],
  ["email", "Email"],
  ["stage", "Stage"],
  ["products", "Products"],
  ["orders", "Number of orders"],
  ["paid", "Amount paid"],
  ["last_purchase", "Last purchase"],
  ["source", "Lead source"],
];

export default function ContactsPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Contacts />
    </Suspense>
  );
}

function Contacts() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const { apiFetch } = useAuth();
  const [search, setSearch] = useState(params.get("q") || "");
  const [exporting, setExporting] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  // Filters start collapsed (like oxxy CRM's leads page); the search box stays visible.
  const [filtersOpen, setFiltersOpen] = useState(false);
  const tableRef = useRef<HTMLDivElement>(null);

  const filters = useMemo(() => {
    const f: Record<string, string> = {};
    for (const k of FILTER_KEYS) {
      const v = params.get(k);
      if (v) f[k] = v;
    }
    return f;
  }, [params]);
  const page = Number(params.get("page") || 1);
  const qs = new URLSearchParams({
    ...filters,
    page: String(page),
    pageSize: "25",
  }).toString();

  const { data, error, loading } = useApi<ListResponse>(`/contacts?${qs}`);
  const { data: options } = useApi<Options>("/contacts/filter-options");

  /**
   * Update the URL without Next.js jumping to the top of the page.
   * Sorting and filtering keep the scroll position; changing page brings the
   * top of the table into view (the pager sits below it).
   */
  function go(next: URLSearchParams, toTable = false) {
    const q = next.toString();
    router.replace(q ? `${pathname}?${q}` : pathname, { scroll: false });
    if (toTable)
      tableRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function setParam(key: string, value: string) {
    const next = new URLSearchParams(params.toString());
    if (value) next.set(key, value);
    else next.delete(key);
    if (key !== "page") next.delete("page");
    go(next, key === "page");
  }

  async function download(type: "all" | "paid" | "buyers" | "exclusion") {
    setExporting(type);
    setExportError(null);
    try {
      const res = await apiFetch(
        `/contacts/export.csv?${new URLSearchParams({ ...filters, type }).toString()}`,
      );
      if (!res.ok)
        throw new Error(
          (await res.json().catch(() => ({}))).error || "Export failed",
        );
      const blob = await res.blob();
      const name =
        /filename="([^"]+)"/.exec(
          res.headers.get("Content-Disposition") || "",
        )?.[1] || `wishtune-${type}.csv`;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = name;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setExportError(e instanceof Error ? e.message : "Export failed");
    } finally {
      setExporting(null);
    }
  }

  const activeCount = Object.keys(filters).filter(
    (k) => k !== "sort" && k !== "dir",
  ).length;
  // Filters set inside the collapsible panel (search has its own box).
  const panelCount = Object.keys(filters).filter(
    (k) => !["sort", "dir", "q"].includes(k),
  ).length;

  // Current sort ("recent" when nothing is chosen) and its direction.
  const sortKey = ((filters.sort === "purchases" ? "orders" : filters.sort) ||
    "recent") as SortKey;
  const sortDir: "asc" | "desc" =
    filters.dir === "asc" || filters.dir === "desc"
      ? filters.dir
      : SORT_DEFAULT_DIR[sortKey] || "desc";

  /** Header click: new column → its default direction; same column → reverse. */
  function sortBy(key: SortKey) {
    const next = new URLSearchParams(params.toString());
    const dir =
      key === sortKey
        ? sortDir === "asc"
          ? "desc"
          : "asc"
        : SORT_DEFAULT_DIR[key];
    if (key === "recent" && dir === "desc") {
      next.delete("sort");
      next.delete("dir");
    } else {
      next.set("sort", key);
      next.set("dir", dir);
    }
    next.delete("page");
    go(next);
  }

  const sortButton = (key: SortKey, label: string) => {
    const active = sortKey === key;
    const Icon = !active
      ? ArrowUpDown
      : sortDir === "asc"
        ? ArrowUp
        : ArrowDown;
    return (
      <button
        type="button"
        onClick={() => sortBy(key)}
        className={`inline-flex items-center gap-1 whitespace-nowrap uppercase tracking-wide hover:text-ink ${active ? "text-ink" : ""}`}
        title={
          active
            ? `Sorted ${sortDir === "asc" ? "ascending" : "descending"} — click to reverse`
            : `Sort by ${label.toLowerCase()}`
        }
      >
        {label}
        <Icon
          size={12}
          className={active ? "text-brand" : "opacity-40"}
          aria-hidden
        />
      </button>
    );
  };

  const ariaSort = (...keys: SortKey[]) =>
    keys.includes(sortKey)
      ? sortDir === "asc"
        ? "ascending"
        : "descending"
      : undefined;

  const select = (
    key: string,
    label: string,
    opts: [string, string][],
    allLabel: string | null = "All",
  ) => (
    <div>
      <label className="label" htmlFor={`f-${key}`}>
        {label}
      </label>
      <select
        id={`f-${key}`}
        className="input-field"
        value={filters[key] || ""}
        onChange={(e) => setParam(key, e.target.value)}
      >
        {allLabel !== null && <option value="">{allLabel}</option>}
        {opts.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </div>
  );

  const exportBtn = (
    type: "all" | "paid" | "buyers" | "exclusion",
    label: string,
    title: string,
    primary = false,
  ) => (
    <button
      className={primary ? "btn-primary" : "btn-secondary"}
      onClick={() => download(type)}
      disabled={Boolean(exporting)}
      title={title}
    >
      <Download size={15} /> {exporting === type ? "Exporting…" : label}
    </button>
  );

  return (
    <>
      <PageHeader
        title="Contacts"
        subtitle="One record per email. Test contacts are hidden unless you choose to show them."
        actions={
          <>
            {exportBtn(
              "all",
              "Filtered CSV",
              "Exactly the contacts this list shows",
            )}
            {exportBtn(
              "paid",
              "Meta: paying customers",
              "Paid at least once, not unsubscribed, not test — upload to Meta as a custom audience",
              true,
            )}
            {exportBtn(
              "buyers",
              "All buyers",
              "Every buyer incl. 100%-off orders, not unsubscribed, not test",
            )}
            {exportBtn(
              "exclusion",
              "Buyer exclusion list",
              "Every buyer (incl. free and unsubscribed) — exclude from prospecting ads",
            )}
          </>
        }
      />
      <ErrorNote message={exportError} />

      <div className="card mb-6 p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <form
            className="relative flex-1"
            onSubmit={(e) => {
              e.preventDefault();
              setParam("q", search.trim());
            }}
          >
            <Search
              size={16}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted"
            />
            <input
              className="input-field pl-9"
              placeholder="Search email, name or mobile — press Enter"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </form>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setFiltersOpen((v) => !v)}
              aria-expanded={filtersOpen}
              aria-controls="contact-filters"
              className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-sm font-medium transition ${
                filtersOpen || panelCount > 0
                  ? "border-brand bg-brand text-white hover:bg-brand-dark"
                  : "border-line bg-surface text-ink-soft hover:bg-brand-light"
              }`}
            >
              <SlidersHorizontal size={15} />
              Filters
              {panelCount > 0 && (
                <span className="flex h-4 min-w-[1rem] items-center justify-center rounded-full bg-accent px-1 text-[10px] font-semibold text-ink">
                  {panelCount}
                </span>
              )}
              <ChevronDown
                size={14}
                className={`transition-transform ${filtersOpen ? "rotate-180" : ""}`}
              />
            </button>
            {activeCount > 0 && (
              <button
                type="button"
                className="btn-ghost"
                onClick={() => {
                  setSearch("");
                  go(new URLSearchParams());
                }}
              >
                <X size={15} /> Clear {activeCount}
              </button>
            )}
          </div>
        </div>
        {filtersOpen && (
          <div id="contact-filters" className="mt-4 border-t border-line pt-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              {select(
                "stage",
                "Stage",
                (options?.stages || []).map((s) => [s, STAGE_LABEL[s]]),
              )}
              {select("buyer", "Buyer", [
                ["paid", "Paying customers"],
                ["free_only", "Free (100% off) only"],
                ["any", "Any buyer"],
                ["non_buyer", "Non-buyers"],
              ])}
              {select(
                "focus",
                "Focus",
                (options?.focuses || []).map((s) => [s, cap(s)]),
              )}
              {select(
                "format",
                "Format",
                (options?.formats || []).map((s) => [s, cap(s)]),
              )}
              {select(
                "product",
                "Product",
                (options?.products || []).map((p) => [
                  p.product_code,
                  p.name ? `${p.product_code} · ${p.name}` : p.product_code,
                ]),
              )}
              {select(
                "currency",
                "Paid in",
                (options?.currencies || []).map((c) => [c, c]),
              )}
              {select(
                "source",
                "Lead source",
                (options?.sources || []).map((s) => [s, SOURCE_LABEL[s] || s]),
              )}
              {select(
                "country",
                "Country",
                (options?.countries || []).map((c) => [c, c]),
              )}
              {select(
                "campaign",
                "Campaign",
                (options?.campaigns || []).map((c) => [c, c]),
              )}
              {select("consent", "Email consent", [
                ["yes", "Yes"],
                ["no", "No"],
                ["unknown", "Not asked"],
              ])}
              {select("unsubscribed", "Unsubscribed", [
                ["0", "Subscribed"],
                ["1", "Unsubscribed"],
              ])}
              {select("has_mobile", "Mobile", [
                ["1", "Has mobile"],
                ["0", "No mobile"],
              ])}
              {select(
                "internal",
                "Test contacts",
                [
                  ["", "Hide"],
                  ["include", "Show too"],
                  ["only", "Only test"],
                ],
                null,
              )}
              <div className="col-span-2 lg:col-span-2">
                <label className="label" htmlFor="f-sort">
                  Sort by
                </label>
                <div className="flex gap-1">
                  <select
                    id="f-sort"
                    className="input-field min-w-0 flex-1"
                    value={sortKey}
                    onChange={(e) => {
                      const next = new URLSearchParams(params.toString());
                      if (e.target.value === "recent") next.delete("sort");
                      else next.set("sort", e.target.value);
                      next.delete("dir");
                      next.delete("page");
                      go(next);
                    }}
                  >
                    {SORT_LABEL.map(([v, l]) => (
                      <option key={v} value={v}>
                        {l}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="btn-secondary px-2.5"
                    onClick={() => sortBy(sortKey)}
                    title={
                      sortDir === "asc"
                        ? "Ascending — click for descending"
                        : "Descending — click for ascending"
                    }
                    aria-label={
                      sortDir === "asc" ? "Sort descending" : "Sort ascending"
                    }
                  >
                    {sortDir === "asc" ? (
                      <ArrowUp size={15} />
                    ) : (
                      <ArrowDown size={15} />
                    )}
                  </button>
                </div>
              </div>
            </div>
            <p className="mt-3 text-xs text-ink-muted">
              Focus matches buyers of that focus and sign-ups from that page.
              Format, product and currency match buyers only.
            </p>
          </div>
        )}
      </div>

      {/* overflow-anchor:none — when rows re-sort, the browser would otherwise
          "follow" the row it was anchored to and shift the page. */}
      <div
        ref={tableRef}
        className="card scroll-mt-4 overflow-hidden [overflow-anchor:none]"
      >
        {error ? (
          <div className="p-4">
            <ErrorNote message={error} />
          </div>
        ) : loading && !data ? (
          <Loading />
        ) : !data?.data.length ? (
          <Empty>No contacts match these filters.</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px]">
              <thead className="border-b border-line bg-canvas/60">
                <tr>
                  <th className="th" aria-sort={ariaSort("email")}>
                    {sortButton("email", "Contact")}
                  </th>
                  <th className="th" aria-sort={ariaSort("stage")}>
                    {sortButton("stage", "Stage")}
                  </th>
                  <th className="th" aria-sort={ariaSort("products")}>
                    {sortButton("products", "Products")}
                  </th>
                  <th className="th" aria-sort={ariaSort("orders")}>
                    {sortButton("orders", "Orders")}
                  </th>
                  <th className="th" aria-sort={ariaSort("paid")}>
                    {sortButton("paid", "Paid")}
                  </th>
                  <th className="th" aria-sort={ariaSort("last_purchase")}>
                    {sortButton("last_purchase", "Last purchase")}
                  </th>
                  <th className="th" aria-sort={ariaSort("source")}>
                    {sortButton("source", "Source · page · campaign")}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {data.data.map((c) => {
                  const name = fullName(c);
                  return (
                    <tr key={c.id} className="hover:bg-canvas/60">
                      <td className="td">
                        <Link
                          href={`/contacts/${c.id}`}
                          className="font-medium text-ink hover:text-brand"
                        >
                          {c.primary_email || c.primary_mobile || `#${c.id}`}
                        </Link>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1 text-xs text-ink-muted">
                          {name && <span>{name}</span>}
                          {c.primary_mobile && (
                            <span>· {c.primary_mobile}</span>
                          )}
                          {c.country && <span>· {c.country}</span>}
                          {Number(c.is_internal) === 1 && <Pill>test</Pill>}
                          {Number(c.unsubscribed) === 1 && (
                            <Pill tone="danger">unsubscribed</Pill>
                          )}
                        </div>
                      </td>
                      <td className="td">
                        <StageBadge stage={c.stage} />
                      </td>
                      <td className="td max-w-[220px] text-ink-soft">
                        {c.products || "—"}
                      </td>
                      {/* Orders: how many orders (paid + 100%-off). */}
                      <td className="td font-mono text-ink-soft">
                        {c.purchase_count > 0 ? c.purchase_count : "—"}
                      </td>
                      {/* Paid: total paid per currency (refunds deducted), "Free" when every order was 100% off. */}
                      <td className="td whitespace-nowrap text-ink-soft">
                        {c.purchase_count === 0 ? (
                          "—"
                        ) : Number(c.paid_purchase_count) === 0 ? (
                          <span className="text-ink-muted">Free</span>
                        ) : (
                          <span className="font-mono">
                            {moneyTotals({ INR: c.paid_inr, USD: c.paid_usd })}
                          </span>
                        )}
                      </td>
                      <td className="td text-ink-soft">
                        {dateOnly(c.last_purchase_at)}
                      </td>
                      <td className="td text-xs text-ink-soft">
                        {SOURCE_LABEL[c.lead_source] || c.lead_source}
                        {c.first_page_seen ? ` · ${c.first_page_seen}` : ""}
                        {c.utm_campaign ? ` · ${c.utm_campaign}` : ""}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {data && data.total > 0 && (
          <Pager
            page={data.page}
            pageSize={data.pageSize}
            total={data.total}
            onPage={(p) => setParam("page", String(p))}
          />
        )}
      </div>
    </>
  );
}
