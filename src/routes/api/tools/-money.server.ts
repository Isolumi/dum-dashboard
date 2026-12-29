import { z } from "zod";
import * as money from "#/lib/monies-api";
import {
  CreateMoniesExpenseInputSchema,
  UpdateMoniesExpenseInputSchema,
  ListMoniesExpensesInputSchema,
} from "#/routes/monies/monies.functions";
import { loadSpending } from "#/routes/_layout/spending/-spending.functions";
import { monthKey, spendingView } from "#/routes/_layout/spending/-model";
import { prepare } from "./-pending.server";
import { page, paging, uuid } from "./-lists.server";

export const finance = {
  async spending(raw: unknown) {
    const input = z
      .object({
        ...paging,
        month: monthKey.optional(),
        category: z.string().max(150).optional(),
        day: z.number().int().min(1).max(31).optional(),
      })
      .strict()
      .parse(raw);
    const data = await loadSpending({ month: input.month });
    const view = spendingView(data);
    const rows = data.items.filter(
      (item) =>
        (input.day === undefined || input.day === item.day) &&
        (!input.category || item.category === input.category),
    );
    return {
      month: data.month,
      firstMonth: data.firstMonth,
      today: data.today,
      currency: data.currency,
      excluded: data.excluded,
      monthCents: view.total,
      cumulativeCents: view.totals,
      previousMonth: view.prev,
      categories: view.cats,
      matchedCents: rows.reduce((n, row) => n + row.cents, 0),
      ...page(rows, input),
    };
  },
  async balances(raw: unknown) {
    z.object({}).strict().parse(raw);
    const [users, summary] = await Promise.all([money.listMoniesUsers(), money.getMoniesSummary()]);
    return { users, summary };
  },
  async shared_expenses(raw: unknown) {
    const args = ListMoniesExpensesInputSchema.extend({
      deleted: z.boolean().default(false),
    }).parse(raw);
    return money.listMoniesExpenses(args);
  },
  async prepare_shared_expense(raw: unknown) {
    const input = z
      .discriminatedUnion("action", [
        z.object({ action: z.literal("create"), fields: CreateMoniesExpenseInputSchema }).strict(),
        z.object({ action: z.literal("edit"), fields: UpdateMoniesExpenseInputSchema }).strict(),
        z
          .object({
            action: z.enum(["delete", "restore"]),
            fields: z.object({ id: uuid }).strict(),
          })
          .strict(),
      ])
      .parse(raw);
    const users = await money.listMoniesUsers();
    const payerId = "payerId" in input.fields ? input.fields.payerId : undefined;
    const payer = users.find((u) => u.id === payerId);
    if ("payerId" in input.fields && input.fields.payerId && !payer)
      return { status: "invalid_payer" };
    if (input.action === "create")
      return prepare({ action: input.action, payer, ...input.fields }, () =>
        money.createMoniesExpenseRequest(input.fields),
      );
    const { id } = input.fields;
    async function read() {
      for (let n = 1; n <= 100; n++) {
        const list = await money.listMoniesExpenses({
          page: n,
          pageSize: 100,
          deleted: input.action === "restore",
        });
        const found = list.items.find((e) => e.id === id);
        if (found || n * 100 >= list.total || !list.items.length) return found;
      }
    }
    const previous = await read();
    if (!previous) return { status: "not_found" };
    return prepare({ action: input.action, previous, payer, changes: input.fields }, async () => {
      if (JSON.stringify(previous) !== JSON.stringify(await read())) return { status: "changed" };
      if (input.action === "edit") {
        const { id: target, ...fields } = input.fields;
        return money.updateMoniesExpenseRequest(target, fields);
      }
      return input.action === "restore"
        ? money.restoreMoniesExpenseRequest(id)
        : money.deleteMoniesExpenseRequest(id);
    });
  },
};
