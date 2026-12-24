import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { z } from "zod";
import { forgetSnapshot, useLastGood } from "#/hooks/useLastGood";
import { usePollingRefresh } from "#/hooks/usePollingRefresh";
import { externalCheckMs } from "#/lib/refreshPolicy";
import type { CalendarEvent } from "./-calendar.api";
import { getCalendarEvents } from "./-calendar.functions";
import { getUpcomingEvents } from "./-calendarUtils";

const eventTime = z.object({ dateTime: z.string().optional(), date: z.string().optional() });
const savedEvents = z.array(
  z.object({
    id: z.string(),
    summary: z.string().optional(),
    start: eventTime,
    end: eventTime,
  }),
);
type Status = "loading" | "ready" | "disconnected" | "auth_expired" | "error";

export function useCalendarEvents(month?: Date) {
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [status, setStatus] = useState<Status>("loading");
  const sequence = useRef(0);
  const start = month ? new Date(month.getFullYear(), month.getMonth(), 1).toISOString() : "";
  const cache = useLastGood(
    "Calendar",
    month ? "month" : "agenda",
    savedEvents,
    (rows) => {
      setEvents(month ? rows : getUpcomingEvents(rows, new Date(), rows.length));
      setStatus("ready");
    },
    start,
  );

  const load = useCallback(async () => {
    const id = ++sequence.current;
    const from = start ? new Date(start) : new Date();
    const until = start
      ? new Date(from.getFullYear(), from.getMonth() + 1, 1)
      : new Date(from.getTime() + 90 * 24 * 60 * 60 * 1000);

    function disconnect(reason: "disconnected" | "auth_expired") {
      cache.clear();
      forgetSnapshot(start ? "agenda" : "month");
      setEvents([]);
      setStatus(reason);
    }
    try {
      const result = await cache.read(
        getCalendarEvents({
          data: { time_min: from.toISOString(), time_max: until.toISOString() },
        }),
      );
      if (sequence.current !== id) return;
      if (result.status !== "ready") return disconnect(result.status);
      const rows = start
        ? result.events
        : getUpcomingEvents(result.events, from, result.events.length);
      // Google can return attendees, links and descriptions. Only keep displayed fields.
      cache.save(savedEvents.parse(rows));
      setEvents(rows);
      setStatus("ready");
    } catch (error) {
      if (sequence.current !== id) return;
      if ((error as { type?: string })?.type === "auth_expired") return disconnect("auth_expired");
      cache.fail();
      setStatus((current) => (current === "loading" ? "error" : current));
    }
  }, [cache, start]);

  useLayoutEffect(() => {
    if (!cache.hasData()) {
      setEvents([]);
      setStatus("loading");
    }
  }, [cache, start]);

  useEffect(() => {
    void load();
    return () => {
      sequence.current += 1;
    };
  }, [cache, load]);
  usePollingRefresh(load, externalCheckMs, { skipWhilePending: true });

  return { events, status, setStatus, retry: load };
}
