import { useState, useEffect, useRef } from "react";
import { createFileRoute } from "@tanstack/react-router";
import {
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  CalendarDays,
  ArrowDownRight,
  ArrowUpDown,
  Search,
  X,
} from "lucide-react";
import { Skeleton } from "#/components/ui/skeleton";
import { monthLabel, type SpendingView } from "./-model";
import { Chart, Compare, IconBox } from "./-visuals";
import { useSpending } from "./-useSpending";

export const Route = createFileRoute("/_layout/spending/")({ component: SpendingPage });

function SpendingPage() {
  const [month, move] = useState<string>();
  return (
    <main
      className="spending-scope mx-auto w-full max-w-[88rem] p-3 sm:p-5 xl:p-7"
      style={{ containerType: "inline-size", containerName: "spending" }}
    >
      <Month key={month ?? "current"} month={month} move={move} />
    </main>
  );
}
function Month({ month, move }: { month?: string; move: (value?: string) => void }) {
  const { view, options, failed, load } = useSpending(month);
  if (!view)
    return (
      <>
        <h1>Spending</h1>
        {failed ? (
          <div className="mt-5 flex flex-wrap gap-4" role="alert">
            <p>Couldn’t load spending from Monies.</p>
            <button className="text-primary" onClick={() => void load()}>
              Retry
            </button>
            {month && <button onClick={() => move()}>This month</button>}
          </div>
        ) : (
          <Skeleton className="mt-5 h-80" aria-label="Loading spending" />
        )}
      </>
    );
  return <Spending key={view.month} m={view} options={options} move={move} />;
}
function Spending({
  m,
  options,
  move,
}: {
  m: SpendingView;
  options: string[];
  move: (value?: string) => void;
}) {
  const { money, prev } = m;
  const index = options.indexOf(m.month);
  const [query, setQuery] = useState("");
  const [chosen, setChosen] = useState<string | null>(null);
  const categories = m.cats.map((c) => c.name);
  const group = m.cats.find((c) => c.keys.length > 1);
  const filters = group ? [...categories, ...group.keys] : categories;
  const filter = chosen === null || !filters.includes(chosen) ? null : filters.indexOf(chosen);
  function setFilter(id: number | null) {
    setChosen(id === null ? null : filters[id]);
  }
  const [selected, select] = useState<SpendingView["items"][number]>();
  const history = useRef<HTMLElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [sort, setSort] = useState(false);
  const [count, more] = useState(8);
  const rows = m.items.filter(
    (t) =>
      (filter === null ||
        (filter < categories.length ? t.cat === filter : t.category === chosen)) &&
      [t.name, t.category, t.title].join(" ").toLowerCase().includes(query.trim().toLowerCase()),
  );
  if (sort) rows.sort((a, b) => b.cents - a.cents);
  function choose(id: number) {
    setFilter(filter === id ? null : id);
    more(8);
    if (matchMedia("(max-width: 900px)").matches)
      requestAnimationFrame(() =>
        history.current?.scrollIntoView({ block: "start", behavior: "smooth" }),
      );
  }
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (
        e.defaultPrevented ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        document.querySelector('[role="dialog"],dialog[open]') ||
        document.activeElement?.matches("textarea,input,select,[contenteditable]")
      )
        return;
      if (e.key === "/" && document.activeElement !== search.current && !dialog.current?.open) {
        e.preventDefault();
        search.current?.focus();
      }
    };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, []);
  return (
    <>
      <div className="pagehead">
        <h1>Spending</h1>
        <div className="period">
          <button
            aria-label="Previous month"
            title="Previous month"
            onClick={() => move(options[index + 1])}
            disabled={index >= options.length - 1}
          >
            <ChevronLeft />
          </button>
          <label>
            <CalendarDays size={15} />
            <span className="longmonth">
              {m.name} {m.year}
            </span>
            <span className="shortmonth">
              {m.short} {m.year}
            </span>
            <select
              aria-label="Month"
              value={m.month}
              onChange={(e) => move(e.target.value === options[0] ? undefined : e.target.value)}
            >
              {options.map((key) => (
                <option key={key} value={key}>
                  {monthLabel(key).name} {key.slice(0, 4)}
                </option>
              ))}
            </select>
          </label>
          <button
            aria-label="Next month"
            title="Next month"
            onClick={() => move(index === 1 ? undefined : options[index - 1])}
            disabled={m.current}
          >
            <ChevronRight />
          </button>
        </div>
      </div>
      {m.excluded > 0 && (
        <p className="mb-4 text-sm text-muted-foreground">
          {m.excluded} expenses across these periods lack a {m.currency} amount and are excluded.
        </p>
      )}
      <div className="analytics">
        <section className="trend panel">
          <div className="label">
            <span>{m.current ? "Spent this month" : "Total spent"}</span>
            <span className="cur">{m.currency}</span>
          </div>
          <div className="number">{money(m.total)}</div>
          <Compare m={m} />
          <Chart key={index} m={m} />
          <div className="legend">
            <span>
              <i />
              {m.name}
            </span>
            <span>
              <i />
              {prev.name}
            </span>
          </div>
        </section>
        <section className="cats panel">
          <h2>By category</h2>
          {!m.cats.length && (
            <p className="my-auto py-6 text-muted-foreground">No spending recorded in {m.name}</p>
          )}
          <div className="strip">
            {m.cats.map((c) => (
              <button
                title={categories[c.id] + ": " + money(c.value)}
                aria-label={"Filter " + categories[c.id]}
                className={"c" + c.id}
                key={c.id}
                onClick={() => choose(c.id)}
                style={{
                  flex: Math.max(0, c.value),
                  opacity: filter == null || filter === c.id ? 1 : 0.3,
                }}
              />
            ))}
          </div>
          <div
            className="catlist"
            style={{ gridTemplateRows: "repeat(" + Math.max(1, m.cats.length) + ", 1fr)" }}
          >
            {m.cats.map((c) => (
              <button
                key={c.id}
                aria-pressed={filter === c.id}
                onClick={() => choose(c.id)}
                className="catrow"
              >
                <IconBox cat={c.id} category={c.name} />
                <span>{categories[c.id]}</span>
                <span className="pct">
                  {m.total > 0 ? Math.round((c.value / m.total) * 100) + "%" : "—"}
                </span>
                <strong>{money(c.value)}</strong>
              </button>
            ))}
          </div>
        </section>
      </div>
      <section className="transactions panel" ref={history}>
        <div className="txheading">
          <h2>
            Transactions <span className="count">{rows.length}</span>
          </h2>
          <div className="controls">
            <div className="search">
              <Search />
              <input
                ref={search}
                type="text"
                value={query}
                placeholder="Search transactions"
                aria-label="Search transactions"
                onChange={(e) => {
                  setQuery(e.target.value);
                  more(8);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Escape") setQuery("");
                }}
              />
              {query ? (
                <button onClick={() => setQuery("")} aria-label="Clear search">
                  <X />
                </button>
              ) : (
                <kbd>/</kbd>
              )}
            </div>
            <label className="category-filter">
              <span>{filter == null ? "All categories" : filters[filter]}</span>
              <ChevronDown />
              <select
                aria-label="Filter category"
                value={filter ?? -1}
                onChange={(e) => {
                  setFilter(+e.target.value === -1 ? null : +e.target.value);
                  more(8);
                }}
              >
                <option value="-1">All categories</option>
                {filters.map((v, i) => (
                  <option key={i} value={i}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
        {(filter != null || query) && (
          <div className="matching">
            <span>{money(rows.reduce((v, r) => v + r.cents, 0))} matching</span>
            <button
              onClick={() => {
                setQuery("");
                setFilter(null);
              }}
            >
              Clear filters <X />
            </button>
          </div>
        )}
        <div className="headings txrow">
          <span>Merchant</span>
          <span>Category</span>
          <button onClick={() => setSort(false)}>
            Date{!sort && <ArrowDownRight style={{ transform: "rotate(45deg)" }} />}
          </button>
          <button onClick={() => setSort(!sort)}>
            Amount <ArrowUpDown />
          </button>
          <span />
        </div>
        {rows.slice(0, count).map((t) => (
          <button
            key={t.id}
            className="txrow data"
            onClick={() => {
              select(t);
              dialog.current?.showModal();
            }}
          >
            <div className="merchant">
              <IconBox cat={t.cat} category={t.category} />
              <span>
                {t.name}
                <small>
                  {m.short} {t.day} · {t.category}
                </small>
              </span>
            </div>
            <span className="dotlabel">
              <i className={"c" + t.cat} />
              <span>{t.category}</span>
            </span>
            <span>
              {m.short} {t.day}
            </span>
            <strong>{money(t.cents)}</strong>
            <ChevronRight />
          </button>
        ))}
        {!rows.length && (
          <div className="none">
            {m.items.length ? "No matching transactions" : "No transactions this month"}
          </div>
        )}
        {count < rows.length && (
          <button className="more" onClick={() => more((n) => n + 12)}>
            Show more <ChevronDown />
          </button>
        )}
      </section>
      <dialog
        aria-label="Transaction details"
        ref={dialog}
        onClick={(e) => {
          if (e.target === dialog.current) dialog.current?.close();
        }}
      >
        {selected && (
          <article>
            <button className="close" aria-label="Close" onClick={() => dialog.current?.close()}>
              <X />
            </button>
            <IconBox cat={selected.cat} category={selected.category} />
            <h2>{selected.name}</h2>
            <div className="number">{money(selected.cents)}</div>
            <p>
              {m.name} {selected.day}, {m.year} · {selected.category}
            </p>
            <p>{selected.title}</p>
          </article>
        )}
      </dialog>
    </>
  );
}
