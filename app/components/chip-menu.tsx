import { type ReactNode, useId, useRef } from "react";
import { Check } from "lucide-react";
import { cn } from "~/lib/utils";

/** A chip that opens a menu to choose one of a few values. */
export function ChipMenu<Value extends string>({
  label,
  value,
  options,
  onChange,
  children,
}: {
  label: string;
  value: Value;
  options: readonly { value: Value; name: string; icon?: ReactNode }[];
  onChange: (value: Value) => void;
  children: ReactNode;
}) {
  const id = useId();
  const menuRef = useRef<HTMLDivElement>(null);

  return (
    <>
      <button
        type="button"
        popoverTarget={id}
        aria-label={`${label}: ${options.find((option) => option.value === value)?.name}`}
        className="hud-chip px-2"
      >
        {children}
      </button>
      <div ref={menuRef} id={id} popover="auto" role="group" aria-label={label} className="hud-menu">
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={option.value === value}
            onClick={() => {
              menuRef.current?.hidePopover();
              if (option.value !== value) onChange(option.value);
            }}
            className={cn(
              "flex h-9 w-full items-center gap-2.5 px-3 text-start transition-colors hover:bg-chatcn-inset focus-visible:bg-chatcn-inset focus-visible:outline-none",
              option.value === value && "text-chatcn-accent"
            )}
          >
            {option.icon}
            {option.name}
            {option.value === value && <Check aria-hidden className="ms-auto size-3.5" />}
          </button>
        ))}
      </div>
    </>
  );
}
