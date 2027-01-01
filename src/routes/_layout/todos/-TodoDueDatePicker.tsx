import { format } from "date-fns";
import { CalendarIcon, Clock3, X } from "lucide-react";
import { createContext, useContext, useCallback, useEffect, useId, useMemo, useState } from "react";

import { Button } from "#/components/ui/button";
import { Calendar } from "#/components/ui/calendar";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "#/components/ui/dialog";
import { Input } from "#/components/ui/input";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "#/components/ui/popover";
import { cn } from "#/lib/utils";
import type { TodoPlan } from "./-useTodoController";

import {
  DEFAULT_TODO_DUE_TIME,
  formatTodoDueDate,
  formatTodoDueDateLabel,
  getTodoDueDateInputValues,
  normalizeTodoTime,
  toTodoDueDate,
} from "./-todoDueDate";

// One viewport listener for the whole board, including long lists.
const DialogLayout = createContext(false);
export function TodoPickerLayout({ children }: { children: React.ReactNode }) {
  const [dialog, setDialog] = useState(false);
  useEffect(() => {
    const media = window.matchMedia?.("(max-width: 767px), (max-height: 680px)");
    if (!media) return;
    const sync = () => setDialog(media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);
  return <DialogLayout.Provider value={dialog}>{children}</DialogLayout.Provider>;
}

export interface TodoDueDatePickerProps {
  value: string | null;
  plan?: TodoPlan;
  onChange: (value: string | null, hasTime: boolean, plan?: TodoPlan) => void;
  label: string;
  compact?: boolean;
  disabled?: boolean;
  hasTime?: boolean;
  showValue?: boolean;
  emptyLabel?: React.ReactNode;
  displayLabel?: string;
  presentation?: TodoDueDatePickerPresentation;
  now?: Date;
}

export type TodoDueDatePickerPresentation = "popover" | "dialog";

interface DueDatePanelProps {
  plan?: TodoPlan;
  onPlanChange: (value: TodoPlan) => void;
  dateInputId: string;
  dateValue: string;
  disabled: boolean;
  label: string;
  onCancel: () => void;
  onClear: () => void;
  onDateChange: (value: string) => void;
  onDateSelect: (date: Date | undefined) => void;
  onDone: () => void;
  onTimeChange: (value: string) => void;
  selectedDate: Date | undefined;
  timeInputId: string;
  timeValue: string;
}

function DueDatePanel({
  plan,
  onPlanChange,
  dateInputId,
  dateValue,
  disabled,
  label,
  onCancel,
  onClear,
  onDateChange,
  onDateSelect,
  onDone,
  onTimeChange,
  selectedDate,
  timeInputId,
  timeValue,
}: DueDatePanelProps) {
  const [timeTouched, setTimeTouched] = useState(false);
  const invalidTime = normalizeTodoTime(timeValue) === null;
  const showError = timeTouched && invalidTime;
  return (
    <div className="flex flex-col gap-3 p-3">
      {plan !== undefined && (
        <fieldset className="grid min-w-0 gap-1.5" disabled={disabled}>
          <legend className="mb-3 text-xs font-medium text-muted-foreground">Plan for</legend>
          <div className="grid grid-cols-3 gap-0.5 rounded-lg bg-muted/60 p-0.5">
            {(
              [
                ["Auto", null],
                ["Today", "today"],
                ["Tomorrow", "tomorrow"],
              ] as const
            ).map(([name, day]) => (
              <button
                key={name}
                type="button"
                aria-pressed={day === plan}
                onClick={() => onPlanChange(day)}
                className="min-h-8 rounded-md px-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-pressed:bg-card aria-pressed:text-primary aria-pressed:shadow-sm [@media(pointer:coarse)]:min-h-10"
              >
                {name}
              </button>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            {plan === null
              ? "Use the deadline or fall back to priority."
              : plan === "tomorrow"
                ? "Moves to Today at midnight."
                : "Stays in Today until you finish or move it."}
          </p>
        </fieldset>
      )}
      <div className="flex items-center justify-between border-t border-border/60 pt-2 text-xs font-medium text-muted-foreground">
        Deadline <span className="font-normal">Optional</span>
      </div>
      <Calendar
        className="mx-auto bg-transparent [--cell-size:2rem]"
        defaultMonth={selectedDate}
        mode="single"
        selected={selectedDate}
        onSelect={onDateSelect}
      />

      <div className="grid grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] gap-2">
        <Input
          id={dateInputId}
          type="date"
          value={dateValue}
          disabled={disabled}
          aria-label={`${label} date`}
          onChange={(event) => onDateChange(event.target.value)}
        />

        <div className="relative">
          <Clock3
            aria-hidden
            className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            id={timeInputId}
            type="text"
            inputMode="numeric"
            autoComplete="off"
            className="pl-8 pr-7 tabular-nums"
            placeholder={dateValue ? DEFAULT_TODO_DUE_TIME : "HH:mm"}
            value={timeValue}
            disabled={disabled || !dateValue}
            aria-label={`${label} time`}
            aria-description="24-hour time. Leave blank for end of day."
            aria-invalid={showError}
            aria-describedby={showError ? timeInputId + "-error" : undefined}
            onFocus={(event) => event.target.select()}
            onChange={(event) => {
              const raw = event.target.value;
              onTimeChange(/^\d{4}$/.test(raw) ? (normalizeTodoTime(raw) ?? raw) : raw);
            }}
            onBlur={() => {
              setTimeTouched(true);
              const normalized = normalizeTodoTime(timeValue);
              if (normalized !== null) onTimeChange(normalized);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                setTimeTouched(true);
                onDone();
              }
            }}
          />
          {timeValue && (
            <button
              type="button"
              aria-label="Clear time"
              disabled={disabled}
              className="absolute inset-y-0 right-0 grid w-7 place-items-center rounded-md text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
              onClick={() => onTimeChange("")}
            >
              <X className="size-3.5" />
            </button>
          )}
        </div>
      </div>
      {showError && (
        <p id={timeInputId + "-error"} role="alert" className="text-xs text-destructive">
          Enter a time from 00:00 to 23:59, or clear it.
        </p>
      )}

      <div className="sticky bottom-0 z-10 -mb-3 flex items-center justify-between gap-1 border-t border-border/60 bg-popover py-2">
        <Button
          type="button"
          variant="ghost"
          disabled={disabled || !dateValue}
          onClick={onClear}
          aria-label="Clear due date"
        >
          Clear date
        </Button>
        <div className="flex items-center gap-1">
          <Button type="button" variant="ghost" disabled={disabled} onClick={onCancel}>
            Cancel
          </Button>
          <Button type="button" disabled={disabled || invalidTime} onClick={onDone}>
            Done
          </Button>
        </div>
      </div>
    </div>
  );
}

export function TodoDueDatePicker({
  value,
  plan,
  onChange,
  label,
  compact = false,
  disabled = false,
  hasTime,
  showValue = true,
  emptyLabel,
  displayLabel,
  presentation = "popover",
  now,
}: TodoDueDatePickerProps) {
  const dialogLayout = useContext(DialogLayout);
  const [open, setOpen] = useState(false);
  const [draftPlan, setDraftPlan] = useState(plan);
  const [dateValue, setDateValue] = useState("");
  const [timeValue, setTimeValue] = useState("");
  const dateInputId = useId();
  const timeInputId = useId();
  const titleId = useId();

  const resetDraft = useCallback(() => {
    setDraftPlan(plan);
    const next = getTodoDueDateInputValues(value, hasTime);
    setDateValue(next.dateValue);
    setTimeValue(next.timeValue);
  }, [hasTime, value, plan]);

  useEffect(() => {
    if (!open) resetDraft();
  }, [open, resetDraft]);

  const selectedDate = useMemo(
    () => (dateValue ? new Date(`${dateValue}T00:00:00`) : undefined),
    [dateValue],
  );

  const displayValue =
    displayLabel ??
    (now ? formatTodoDueDateLabel(value, hasTime, now) : formatTodoDueDate(value, hasTime));

  const displayContent = displayValue || emptyLabel;
  const compactIconOnly = compact && showValue && !displayContent;

  function handleOpenChange(nextOpen: boolean) {
    resetDraft();
    setOpen(nextOpen);
  }

  function cancelDraft() {
    resetDraft();
    setOpen(false);
  }

  function commitDraft() {
    const committed = getTodoDueDateInputValues(value, hasTime);
    const time = normalizeTodoTime(timeValue);
    if (time === null) return;
    const changed = committed.dateValue !== dateValue || committed.timeValue !== time;
    // Keep the exact timestamp (including seconds) on a plan-only edit.
    const nextValue = !changed
      ? value
      : !dateValue
        ? null
        : time
          ? toTodoDueDate(dateValue, time)
          : dateValue;
    const timed = changed ? Boolean(dateValue && time) : Boolean(hasTime ?? committed.timeValue);
    if (draftPlan !== plan) onChange(nextValue, timed, draftPlan);
    else if (changed) onChange(nextValue, timed);
    setOpen(false);
  }

  function renderTrigger() {
    return (
      <Button
        type="button"
        variant="ghost"
        aria-label={label}
        title={typeof displayContent === "string" ? displayContent : label}
        aria-description={typeof displayContent === "string" ? displayContent : undefined}
        disabled={disabled}
        className={cn(
          "group/date w-full min-w-0 overflow-hidden text-inherit hover:text-inherit",
          compactIconOnly
            ? "size-9 min-h-0 justify-center px-0 [@media(pointer:coarse)]:size-11"
            : showValue
              ? "min-h-11 justify-end px-2 text-right"
              : "h-9 min-h-0 justify-center px-0",
        )}
      />
    );
  }

  const triggerContents =
    showValue && displayContent ? (
      <span
        className={cn("min-w-0", now ? "whitespace-nowrap" : "truncate", "text-xs/4 tabular-nums")}
      >
        {displayContent}
      </span>
    ) : (
      <CalendarIcon
        className={cn(
          "size-4 text-muted-foreground",
          showValue && !compactIconOnly && "ml-auto",
          showValue &&
            "opacity-0 transition-opacity motion-reduce:transition-none group-hover:opacity-100 group-focus-visible/date:opacity-100 [@media(pointer:coarse)]:opacity-100",
          compact && "group-focus-within:opacity-100",
        )}
      />
    );

  const panel = (
    <DueDatePanel
      plan={draftPlan}
      onPlanChange={setDraftPlan}
      dateInputId={dateInputId}
      dateValue={dateValue}
      disabled={disabled}
      label={label}
      onCancel={cancelDraft}
      onClear={() => {
        setDateValue("");
        setTimeValue("");
      }}
      onDateChange={(nextDateValue) => {
        if (!nextDateValue) {
          setDateValue("");
          setTimeValue("");
          return;
        }

        setDateValue(nextDateValue);
      }}
      onDateSelect={(date) => {
        if (!date) {
          setDateValue("");
          setTimeValue("");
          return;
        }

        setDateValue(format(date, "yyyy-MM-dd"));
      }}
      onDone={commitDraft}
      onTimeChange={(nextTimeValue) => {
        setTimeValue(nextTimeValue);
      }}
      selectedDate={selectedDate}
      timeInputId={timeInputId}
      timeValue={timeValue}
    />
  );

  const closeOnEscape = (event: React.KeyboardEvent) => {
    if (event.key === "Escape") {
      event.preventDefault();
      cancelDraft();
    }
  };

  if (presentation === "dialog" || dialogLayout) {
    return (
      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogTrigger render={renderTrigger()}>{triggerContents}</DialogTrigger>
        <DialogContent
          data-testid="due-date-dialog"
          aria-labelledby={titleId}
          closeLabel="Close date and time picker"
        >
          <DialogTitle id={titleId} className="sr-only">
            {label}
          </DialogTitle>
          {panel}
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger render={renderTrigger()}>{triggerContents}</PopoverTrigger>
      <PopoverContent
        data-testid="due-date-popover"
        aria-labelledby={titleId}
        className="max-h-[min(90dvh,var(--available-height))] w-[20rem] max-w-[calc(100vw-1rem)] overflow-y-auto overscroll-contain p-0"
        align="end"
        onKeyDown={closeOnEscape}
      >
        <PopoverTitle id={titleId} className="sr-only">
          {label}
        </PopoverTitle>
        {panel}
      </PopoverContent>
    </Popover>
  );
}
