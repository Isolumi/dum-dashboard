import { useEffect, useState } from "react";

export function NavbarClock() {
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    const updateClock = () => setNow(new Date());
    updateClock();

    const millisecondsUntilNextMinute = 60_000 - (Date.now() % 60_000);
    let intervalId: ReturnType<typeof setInterval> | undefined;
    const timeoutId = setTimeout(() => {
      updateClock();
      intervalId = setInterval(updateClock, 60_000);
    }, millisecondsUntilNextMinute);

    return () => {
      clearTimeout(timeoutId);
      if (intervalId !== undefined) clearInterval(intervalId);
    };
  }, []);

  const date = now?.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
  const time = now?.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  return (
    <time
      aria-label={now ? `Current date and time: ${date}, ${time}` : undefined}
      dateTime={now?.toISOString()}
      className="flex items-center gap-3.5 text-xs whitespace-nowrap"
    >
      <span className="hidden border-r border-border pr-3.5 text-muted-foreground @min-[52rem]/topbar:inline">
        {date}
      </span>
      <span className="font-medium tabular-nums">{time}</span>
    </time>
  );
}
