import { z } from "zod";
import type { MoniesExpense, MoniesExpensePage, MoniesSummary, MoniesUser } from "./-monies.types";

const STORED_MONEY_PATTERN = /^-?(?:0|[1-9]\d{0,9})\.\d{2}$/;
const AGGREGATE_MONEY_PATTERN = /^(?:0|[1-9]\d*)\.\d{2}$/;

const UuidSchema = z.string().uuid();
const StoredMoneySchema = z.string().regex(STORED_MONEY_PATTERN);
const AggregateMoneySchema = z.string().regex(AGGREGATE_MONEY_PATTERN);
const TimestampSchema = z.string().datetime({ offset: true });
const PurchaseDateSchema = TimestampSchema.refine(
  (value) => /[+-]\d{2}:\d{2}$/.test(value),
  "must include a time-zone offset",
);

const MoniesUserSchema: z.ZodType<MoniesUser> = z
  .object({
    id: UuidSchema,
    name: z.string(),
  })
  .strict();

export const MoniesExpenseSchema: z.ZodType<MoniesExpense> = z
  .object({
    id: UuidSchema,
    item: z.string(),
    amount: StoredMoneySchema,
    owedAmount: StoredMoneySchema.nullable(),
    payer: MoniesUserSchema,
    debtor: MoniesUserSchema.nullable(),
    purchaseDate: PurchaseDateSchema,
    createdAt: TimestampSchema,
    updatedAt: TimestampSchema,
    deletedAt: TimestampSchema.nullable(),
  })
  .strict();

export const MoniesExpensePageSchema: z.ZodType<MoniesExpensePage> = z
  .object({
    items: z.array(MoniesExpenseSchema),
    page: z.number().int().min(1),
    pageSize: z.number().int().min(1).max(100),
    total: z.number().int().nonnegative(),
  })
  .strict();

export const MoniesUserListSchema = z.array(MoniesUserSchema);

export const MoniesSummarySchema: z.ZodType<MoniesSummary> = z
  .object({
    amount: AggregateMoneySchema,
    debtor: MoniesUserSchema.nullable(),
    creditor: MoniesUserSchema.nullable(),
  })
  .strict()
  .superRefine((value, context) => {
    const isSettled = value.amount === "0.00";
    if (isSettled && (value.debtor !== null || value.creditor !== null)) {
      context.addIssue({ code: z.ZodIssueCode.custom, message: "settled summary must omit users" });
    }
    if (!isSettled && (value.debtor === null || value.creditor === null)) {
      context.addIssue({ code: z.ZodIssueCode.custom, message: "owed summary must include users" });
    }
  });

export const savedBalance = z.object({
  expenses: z.array(MoniesExpenseSchema),
  summary: MoniesSummarySchema,
});
export const savedPage = savedBalance.extend({
  users: MoniesUserListSchema,
  total: z.number().int().nonnegative(),
});
