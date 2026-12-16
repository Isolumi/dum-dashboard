import { useRef } from "react";
import { Search, X } from "lucide-react";

export function FilterField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (text: string) => void;
}) {
  const field = useRef<HTMLInputElement>(null);
  const clear = () => {
    onChange("");
    field.current?.focus();
  };
  return (
    <div className="flex min-w-0 flex-1 items-center gap-2 rounded-lg border border-input bg-card pl-3 focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/20">
      <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      <input
        type="text"
        role="searchbox"
        ref={field}
        autoComplete="off"
        value={value}
        placeholder={label}
        aria-label={label}
        className="h-10 min-w-0 flex-1 bg-transparent text-sm outline-none"
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape" && !e.nativeEvent.isComposing) clear();
        }}
      />
      {value && (
        <button
          type="button"
          aria-label="Clear search"
          className="grid size-10 shrink-0 place-items-center rounded-md text-muted-foreground hover:text-foreground"
          onClick={clear}
        >
          <X className="size-4" />
        </button>
      )}
    </div>
  );
}
