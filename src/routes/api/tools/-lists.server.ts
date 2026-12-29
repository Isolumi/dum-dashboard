import { z } from "zod";
import { groupAndSortTodos, getTodosInSavedOrder } from "#/routes/_layout/todos/-todoUtils";
import { getPlanningDays } from "#/routes/todos/-todoDates";
import * as todo from "#/routes/todos/todo.domain";
import {
  CreateTodoInputSchema,
  ReorderTodosSchema,
  UpdateTodoInputSchema,
} from "#/routes/todos/todo.schemas";
import { listJobRecords, editJobRecord, deleteReviewedJobs } from "#/routes/jobs/job.domain";
import { SaveJobSchema } from "#/routes/jobs/job.schemas";
import {
  createBuyListRecord,
  renameBuyListRecord,
  listBuyListRecords,
} from "#/routes/buy-list/buy-list.domain";
import { getSupabaseAdmin } from "#/lib/supabase-admin";
import { listChanged } from "#/lib/listChanges.server";
import { prepare } from "./-pending.server";

export const uuid = z.string().uuid();
export const paging = {
  offset: z.number().int().min(0).max(100000).default(0),
  limit: z.number().int().min(1).max(50).default(25),
};
const search = z
  .object({ ...paging, query: z.string().trim().min(1).max(100).optional() })
  .strict();
export function page<T>(rows: T[], { offset, limit }: z.infer<typeof search>) {
  return {
    items: rows.slice(offset, offset + limit),
    total: rows.length,
    nextOffset: offset + limit < rows.length ? offset + limit : null,
  };
}
const sections = z.enum(["today", "tomorrow", "high", "low"]);
export async function board() {
  const current = await todo.listTodoRecords({ limit: Infinity, status: "all" });
  const now = new Date();
  return {
    days: getPlanningDays(now),
    ...groupAndSortTodos(current, now),
    archive: current.filter((t) => t.status === "complete"),
  };
}
export const lists = {
  async board(raw: unknown) {
    const input = search
      .extend({ section: z.enum(["today", "tomorrow", "high", "low", "archive"]).optional() })
      .parse(raw);
    const { days, ...groups } = await board();
    const rows = Object.entries(groups)
      .flatMap(([section, items]) => items.map((t) => ({ ...t, section })))
      .filter(
        (t) =>
          (!input.section || input.section === t.section) &&
          (!input.query || t.name.toLowerCase().includes(input.query.toLowerCase())),
      );
    return { days, ...page(rows, input) };
  },
  async create_planned_todo(raw: unknown) {
    const { section, ...fields } = CreateTodoInputSchema.omit({
      plan: true,
      priority: true,
      status: true,
    })
      .extend({ section: sections })
      .parse(raw);
    return todo.createTodoRecord({
      ...fields,
      priority: section === "high" ? "high" : "low",
      status: "not_started",
      plan: section === "today" || section === "tomorrow" ? section : undefined,
    });
  },
  async plan_todo(raw: unknown) {
    const { id, section } = z.object({ id: uuid, section: sections }).strict().parse(raw);
    if (section === "high" || section === "low")
      return todo.moveTodoRecordToSectionEnd(id, section);
    const rows = await todo.listTodoRecords({ status: "incomplete", limit: Infinity });
    const t = rows.find((item) => item.id === id);
    if (!t) return { status: "not_found" };
    return todo.planTodoRecord({
      id,
      plan: section,
      expected_date: t.today_date,
      expected_priority: t.priority,
      order: Math.max(-1, ...rows.map((t) => t.today_sort_order ?? -1)) + 1,
    });
  },
  async set_todo_status(raw: unknown) {
    const input = UpdateTodoInputSchema.pick({ id: true, status: true }).required().parse(raw);
    return todo.updateTodoRecord(input);
  },
  async reorder_todo(raw: unknown) {
    const { id, before } = z.object({ id: uuid, before: uuid.nullable() }).strict().parse(raw);
    const rows = await todo.listTodoRecords({ status: "all", limit: Infinity });
    const item = rows.find((t) => t.id === id);
    if (!item || item.status === "complete") return { status: "not_found" };
    const section = item.today_date ? "today" : item.priority;
    const visible = Object.values(groupAndSortTodos(rows)).find((items) =>
      items.some((t) => t.id === id),
    );
    const expected_ids = getTodosInSavedOrder(rows, section).map((t) => t.id);
    const ordered_ids = expected_ids.filter((key) => key !== id);
    if (before && (!ordered_ids.includes(before) || !visible?.some((t) => t.id === before)))
      return { status: "different_section" };
    ordered_ids.splice(before === null ? ordered_ids.length : ordered_ids.indexOf(before), 0, id);
    await todo.reorderTodoRecords(ReorderTodosSchema.parse({ section, expected_ids, ordered_ids }));
    return { status: "reordered", id, deadlineOrderTakesPrecedence: true };
  },
  async list_jobs(raw: unknown) {
    const input = search.parse(raw);
    const rows = await listJobRecords();
    return page(
      rows.filter(
        (j) =>
          !input.query ||
          [j.company, j.title, j.url].join(" ").toLowerCase().includes(input.query.toLowerCase()),
      ),
      input,
    );
  },
  async edit_job(raw: unknown) {
    const { id, ...fields } = SaveJobSchema.partial().extend({ id: uuid }).parse(raw);
    if (!Object.keys(fields).length) return { status: "no_fields" };
    const previous = (await listJobRecords()).find((j) => j.id === id);
    if (!previous) return { status: "not_found" };
    const { title, company, url } = previous;
    return editJobRecord(previous, { title, company, url, ...fields });
  },
  async prepare_delete_jobs(raw: unknown) {
    const { ids } = z
      .object({ ids: z.array(uuid).min(1).max(100) })
      .strict()
      .parse(raw);
    const read = async () => (await listJobRecords()).filter((j) => ids.includes(j.id));
    const rows = await read();
    if (rows.length !== ids.length) return { status: "missing_or_duplicate" };
    return prepare(
      {
        action: "delete_jobs",
        jobs: rows.map(({ id, title, company }) => ({ id, title, company })),
      },
      async () => {
        if (JSON.stringify(rows) !== JSON.stringify(await read())) return { status: "changed" };
        const count = await deleteReviewedJobs(rows);
        return { status: count === rows.length ? "deleted" : "partial", count };
      },
    );
  },
  async buy_list(raw: unknown) {
    const input = search.parse(raw);
    return page(
      (await listBuyListRecords()).filter(
        (i) => !input.query || i.name.toLowerCase().includes(input.query.toLowerCase()),
      ),
      input,
    );
  },
  async add_purchase(raw: unknown) {
    return createBuyListRecord(z.object({ name: z.string() }).strict().parse(raw));
  },
  async rename_purchase(raw: unknown) {
    return renameBuyListRecord(z.object({ id: uuid, name: z.string() }).strict().parse(raw));
  },
  async prepare_remove_purchase(raw: unknown) {
    const { id } = z.object({ id: uuid }).strict().parse(raw);
    const item = (await listBuyListRecords()).find((row) => row.id === id);
    if (!item) return { status: "not_found" };
    return prepare({ action: "remove_from_buy_list", item }, async () => {
      const { error, data } = await getSupabaseAdmin()
        .from("buy_list_items")
        .delete()
        .match(item)
        .select("id")
        .maybeSingle();
      if (error) throw new Error("Buy list unavailable");
      if (!data) return { status: "changed" };
      listChanged("buy-list");
      return { status: "deleted", id };
    });
  },
};
