import { describe, it, expect, vi, afterEach } from "vitest";
import { handleAgent } from "./-agent.server";
import { respond } from "#/lib/agent-handoff.server";
import { prepare, finish } from "./-pending.server";
import { sanitize } from "./-operations.server";

const mock = vi.hoisted(() => ({
  bridge: vi.fn(),
  jobs: vi.fn(),
  remove: vi.fn(),
  todos: vi.fn(),
  update: vi.fn(),
  create: vi.fn(),
  users: vi.fn(),
  calendar: vi.fn(),
  edit: vi.fn(),
}));
vi.mock("#/pc/bridge.server", () => ({ bridge: mock.bridge }));
vi.mock("#/routes/jobs/job.domain", () => ({
  listJobRecords: mock.jobs,
  deleteReviewedJobs: mock.remove,
  editJobRecord: mock.edit,
}));
vi.mock("#/routes/todos/todo.domain", () => ({
  listTodoRecords: mock.todos,
  updateTodoRecord: mock.update,
}));
vi.mock("#/routes/_layout/calendar/-calendar.functions", () => ({
  loadCalendarEvents: mock.calendar,
}));
vi.mock("#/lib/monies-api", () => ({
  listMoniesUsers: mock.users,
  createMoniesExpenseRequest: mock.create,
}));

const token = "t".repeat(40);
const id = "a1385937-f674-4663-972c-3430a5b02b5d";
function call(action: string, input: unknown = {}, headers: Record<string, string> = {}) {
  return handleAgent(
    new Request("http://internal/api/tools/agent", {
      method: "POST",
      body: JSON.stringify({ action, input }),
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + token, ...headers },
    }),
    token,
  );
}
async function result(action: string, input: unknown = {}) {
  const r = await call(action, input);
  expect(r.status).toBe(200);
  return (await r.json()).result;
}
afterEach(() => {
  vi.resetAllMocks();
  vi.useRealTimers();
});
describe("private dashboard agent", () => {
  it("requires the service bearer and a bounded, known action without browser origin", async () => {
    expect((await call("pc", {}, { Authorization: "Bearer invalid" })).status).toBe(401);
    expect((await call("pc", {}, { Origin: "https://example.com" })).status).toBe(400);
    expect((await call("pc", { ticket: id })).status).toBe(400);
    expect((await call("pc", { text: "a".repeat(16384) })).status).toBe(413);
    expect((await call("__proto__")).status).toBe(400);
    expect(mock.bridge).not.toHaveBeenCalled();
  });
  it("keeps internal failures and tokens private", async () => {
    mock.bridge.mockRejectedValueOnce(new Error(token));
    const response = await call("pc");
    expect(response.status).toBe(503);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(await response.text()).not.toContain(token);
    expect(sanitize("Authorization: Bearer abc")).toBe("[redacted]");
    expect(sanitize("healthy")).toBe("healthy");
  });
  it("uses Toronto midnight and accepts explicit status changes", async () => {
    vi.useFakeTimers().setSystemTime(new Date("2026-12-30T04:59:00Z"));
    mock.todos.mockResolvedValue([
      { id, status: "started", priority: "low", due_date: "2026-12-30" },
    ]);
    expect((await result("board", { section: "tomorrow" })).total).toBe(1);
    vi.advanceTimersByTime(60000);
    expect((await result("board", { section: "today" })).total).toBe(1);
    mock.update.mockResolvedValue({ id, status: "complete" });
    await result("set_todo_status", { id, status: "complete" });
    expect(mock.update).toHaveBeenCalledWith({ id, status: "complete" });
  });
  it("does not remove a job edited after preview", async () => {
    const job = { id, title: "Role", company: "Example", url: "https://example.com" };
    mock.jobs.mockResolvedValueOnce([job]).mockResolvedValueOnce([{ ...job, title: "Changed" }]);
    const p = await result("prepare_delete_jobs", { ids: [id] });
    expect((await result("confirm_action", { id: p.id })).status).toBe("changed");
    expect(mock.remove).not.toHaveBeenCalled();
    mock.jobs.mockResolvedValueOnce([job]);
    mock.edit.mockResolvedValue({ id });
    await result("edit_job", { id, title: "New" });
    expect(mock.edit).toHaveBeenCalledWith(job, {
      title: "New",
      company: job.company,
      url: job.url,
    });
  });
  it("validates shared expense fields and consumes the preview before simultaneous requests", async () => {
    const fields = {
      item: "Test",
      payerId: id,
      owedAmount: "12.00",
      purchaseDate: "2026-03-10T12:00:00-04:00",
      idempotencyKey: "test",
    };
    mock.users.mockResolvedValue([{ id }]);
    mock.create.mockResolvedValue({ id });
    expect(
      (
        await call("prepare_shared_expense", {
          action: "create",
          fields: { ...fields, owedAmount: "0.00" },
        })
      ).status,
    ).toBe(400);
    const p = await result("prepare_shared_expense", { action: "create", fields });
    expect(mock.create).not.toHaveBeenCalled();
    const confirm = () => result("confirm_action", { id: p.id });
    const responses = await Promise.all([confirm(), confirm()]);
    expect(responses).toContainEqual({ status: "expired_or_used" });
    expect(mock.create).toHaveBeenCalledTimes(1);
  });
  it("never invokes cancelled or expired work", async () => {
    vi.useFakeTimers();
    const run = vi.fn();
    const a = prepare({}, run);
    await result("cancel_action", { id: a.id });
    await finish(a.id!, true, false);
    const b = prepare({}, run);
    vi.advanceTimersByTime(300001);
    expect(await finish(b.id!, true, false)).toEqual({ status: "expired_or_used" });
    expect(run).not.toHaveBeenCalled();
  });
  it("requires explicit GPU acknowledgement and hides the bridge ticket", async () => {
    const ticket = "p".repeat(32);
    const pc = {
      ticket,
      state: "online",
      samples: [
        {
          time: 1,
          cpu: 2,
          temp: null,
          gpu: 1,
          gpuTemp: null,
          ram: 2,
          total: 3,
          vram: null,
          capacity: null,
          watts: null,
          busy: true,
        },
      ],
    };
    mock.bridge
      .mockResolvedValueOnce(pc)
      .mockResolvedValueOnce(pc)
      .mockResolvedValueOnce({ result: "stopping" });
    expect(await result("pc")).not.toHaveProperty("ticket");
    const p = await result("prepare_power", { action: "shutdown" });
    expect(JSON.stringify(p)).not.toContain(ticket);
    expect((await result("confirm_action", { id: p.id })).status).toBe("ack_required");
    expect(mock.bridge).toHaveBeenCalledTimes(2);
    await result("confirm_action", { id: p.id, ack: true });
    expect(mock.bridge).toHaveBeenLastCalledWith({ action: "shutdown", ticket, ack: true });
  });
  it("isolates handoffs by type and releases a shared frame once", async () => {
    const p = await result("camera", { snapshot: true });
    expect(respond(p.id, "codex", "connected")).toBe(false);
    const read = () => result("handoff_result", { id: p.id });
    expect(await read()).toEqual({ type: "camera", status: "waiting_for_owner" });
    expect(respond(p.id, "camera", "shared", "/9j/AA==")).toBe(true);
    expect(respond(p.id, "camera", "declined")).toBe(false);
    expect((await read()).jpeg).toBe("/9j/AA==");
    expect((await read()).status).toBe("expired_or_used");
  });
  it("bounds calendar ranges and omits private event extras", async () => {
    const from = "2026-12-01T00:00:00Z",
      to = "2026-12-03T00:00:00Z";
    mock.calendar.mockResolvedValue({
      status: "connected",
      events: [{ id, start: from, end: to, summary: "Test", description: token }],
    });
    expect((await result("calendar", { from: to, to: from })).status).toBe("invalid_range");
    expect(JSON.stringify(await result("calendar", { from, to }))).not.toContain(token);
    expect(mock.calendar).toHaveBeenCalledTimes(1);
  });
});
