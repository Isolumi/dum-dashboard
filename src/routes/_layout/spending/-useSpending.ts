import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLastGood } from "#/hooks/useLastGood";
import { usePollingRefresh } from "#/hooks/usePollingRefresh";
import { externalCheckMs } from "#/lib/refreshPolicy";
import { getSpending } from "./-spending.functions";
import { snapshot, spendingView, monthOptions, type Snapshot } from "./-model";

export function useSpending(month?: string) {
  const [data, setData] = useState<Snapshot>();
  const [failed, setFailed] = useState(false);
  const sequence = useRef(0);
  const cache = useLastGood(
    "Spending",
    month ? "spending-history" : "spending",
    snapshot,
    setData,
    month,
  );
  const load = useCallback(async () => {
    const request = ++sequence.current;
    try {
      const result = await cache.read(getSpending({ data: { month } }));
      if (request !== sequence.current) return;
      cache.save(result);
      setData(result);
      setFailed(false);
    } catch {
      if (request !== sequence.current) return;
      cache.fail();
      setFailed(true);
    }
  }, [month, cache]);
  useEffect(() => {
    void load();
    return () => {
      sequence.current++;
    };
  }, [load]);
  usePollingRefresh(load, externalCheckMs, { skipWhilePending: true });
  const view = useMemo(() => data && spendingView(data), [data]);
  const options = useMemo(() => (data ? monthOptions(data) : []), [data]);
  return { view, options, failed, load };
}
