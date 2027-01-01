import { useState } from "react";
import { addDays, format, parseISO, startOfWeek, differenceInMinutes } from "date-fns";
import { CalendarDays, ChevronRight } from "lucide-react";
import { Link } from "@tanstack/react-router";

import { Skeleton } from "#/components/ui/skeleton";

import type { ToolEntry } from "#/tools/registry";

import { useCalendarEvents } from "./-useCalendarEvents";
import { formatCalendarDateLabel, formatEventTime, groupEventsByDay } from "./-calendarUtils";

export function CalendarBentoCard({
  tool: _tool,
  data: _data,
}: {
  tool: ToolEntry;
  data: unknown;
}) {
  const { events, status } = useCalendarEvents();

  const [expanded, setExpanded] = useState(false);
  const [selected, select] = useState("");
  const [all, setAll] = useState(false);
  const groups = groupEventsByDay(events);
  const today = new Date();
  const monday = startOfWeek(today, { weekStartsOn: 1 });
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  const filtered = groups.filter((g) => g.isoDate === selected);
  const active = filtered.length ? filtered : groups;
  const shown = all
    ? active
    : active.slice(0, 2).map((g, i) => ({ ...g, events: g.events.slice(0, i === 0 ? 3 : 2) }));
  const extra =
    active.reduce((n, g) => n + g.events.length, 0) >
    shown.reduce((n, g) => n + g.events.length, 0);
  return (
    <section
      aria-label="Calendar"
      className="overview-calendar rounded-lg border border-border bg-card p-4"
    >
      <div className="mb-2 flex items-center gap-2">
        <Link
          to="/calendar"
          className="flex min-h-7 items-center gap-2 rounded-sm text-sm font-semibold text-foreground outline-none hover:text-primary focus-visible:ring-2 focus-visible:ring-ring"
        >
          <CalendarDays aria-hidden className="size-4 text-primary" />
          Calendar
          <ChevronRight aria-hidden className="ml-auto size-4 text-muted-foreground" />
        </Link>
        {status === "ready" && (
          <span className="ml-auto text-xs text-muted-foreground">
            {format(today, "MMMM yyyy")}
          </span>
        )}
        {events.length > 0 && (
          <button
            type="button"
            aria-label="Expand agenda"
            className="size-8 sm:hidden"
            aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}
          >
            <ChevronRight className={expanded ? "size-4 -rotate-90" : "size-4 rotate-90"} />
          </button>
        )}
      </div>
      <div>
        {status === "loading" && (
          <div className="flex flex-col gap-2">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="flex items-center gap-2">
                <Skeleton className="h-4 w-12 rounded" />
                <Skeleton className="h-4 flex-1" />
                <Skeleton className="h-4 w-14" />
              </div>
            ))}
          </div>
        )}

        {(status === "auth_expired" || status === "disconnected") && (
          <p className="text-xs text-muted-foreground">
            Calendar disconnected — connect in Calendar.
          </p>
        )}

        {status === "error" && (
          <p className="text-xs text-muted-foreground">Could not load Calendar.</p>
        )}

        {status === "ready" && events.length === 0 && (
          <p className="text-xs text-muted-foreground">No upcoming events.</p>
        )}

        {status === "ready" && events.length > 0 && (
          <div className={expanded ? "agenda-body" : "agenda-body agenda-preview"}>
            <div className="week-strip mb-3 grid grid-cols-7 gap-1 text-center">
              {days.map((day) => {
                const key = format(day, "yyyy-MM-dd");
                const has = groups.some((g) => g.isoDate === key);
                const isToday = format(today, "yyyy-MM-dd") === key;
                const chosen = filtered.length ? selected === key : isToday;
                return (
                  <button
                    type="button"
                    key={key}
                    aria-label={format(day, "EEEE, MMMM d")}
                    aria-current={isToday ? "date" : undefined}
                    aria-pressed={selected === key}
                    disabled={!has}
                    onClick={() => {
                      select(selected === key ? "" : key);
                      setAll(false);
                    }}
                    className={`flex flex-col items-center gap-0.5 rounded-lg py-1.5 enabled:hover:bg-accent aria-[current=date]:inset-ring-2 aria-[current=date]:inset-ring-primary aria-[current=date]:text-primary ${chosen ? "bg-primary/10 text-primary" : ""}`}
                  >
                    <span className="text-[11px] text-muted-foreground">
                      {format(day, "EEEEE")}
                    </span>
                    <span className="text-sm font-medium">{format(day, "d")}</span>
                    <span className={`size-1 rounded-full ${has ? "bg-primary/70" : ""}`} />
                  </button>
                );
              })}
            </div>
            <div
              role="region"
              aria-label="Upcoming calendar events"
              tabIndex={0}
              className="flex max-h-[26rem] flex-col gap-3 overflow-y-auto outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {shown.map((group) => (
                <div className="agenda-day" key={group.isoDate}>
                  <p className="sticky top-0 mb-2 bg-card py-1 text-xs font-semibold">
                    <span>{formatCalendarDateLabel(group.isoDate)}</span>
                    {Math.abs(differenceInMinutes(parseISO(group.isoDate), today)) < 6 * 1440 && (
                      <span className="ml-2 font-normal text-muted-foreground">
                        {format(parseISO(group.isoDate), "MMM d")}
                      </span>
                    )}
                  </p>
                  {group.events.map((event) => {
                    const minutes =
                      event.start.dateTime && event.end.dateTime
                        ? differenceInMinutes(
                            new Date(event.end.dateTime),
                            new Date(event.start.dateTime),
                          )
                        : 0;
                    const next = event === events[0];
                    return (
                      <div
                        key={event.id}
                        className="agenda-event mb-3 grid grid-cols-[4.25rem_minmax(0,1fr)] items-baseline last:mb-1"
                      >
                        <span className="text-xs tabular-nums text-muted-foreground">
                          {formatEventTime(event)}
                        </span>
                        <div
                          className={`grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-2 border-l-2 pl-3 ${next ? "border-primary" : "border-primary/40"}`}
                        >
                          <span className="text-sm break-words">
                            {event.summary || "Untitled event"}
                          </span>
                          {next && <span className="text-[11px] text-primary">Up next</span>}
                          {minutes > 0 && (
                            <span className="col-start-1 mt-0.5 text-xs text-muted-foreground">
                              {minutes % 60 === 0 ? minutes / 60 + " hr" : minutes + " min"}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
            <div className="agenda-buttons flex gap-3 text-xs text-primary">
              {(extra || all) && (
                <button className="pt-2" type="button" onClick={() => setAll(!all)}>
                  {all ? "Show less" : "Show all events"}
                </button>
              )}
              {filtered.length > 0 && (
                <button className="pt-2" type="button" onClick={() => select("")}>
                  Clear day
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
