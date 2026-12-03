import type { ProjectIconColor } from "@t3tools/contracts";
import { useMessages } from "gt-react";

import { cn } from "~/lib/utils";
import { PROJECT_ICON_COLORS } from "../projectIconColors";

export function ProjectColorSwatches(props: {
  readonly label: string;
  readonly value: ProjectIconColor;
  readonly onChange: (color: ProjectIconColor) => void;
}) {
  const m = useMessages();
  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label={props.label}>
      {PROJECT_ICON_COLORS.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-label={m(option.label)}
          aria-pressed={props.value === option.value}
          className={cn(
            "flex size-6 items-center justify-center rounded-full border border-transparent outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
            props.value === option.value && "border-foreground/64",
          )}
          onClick={() => props.onChange(option.value)}
        >
          <span className={cn("size-4 rounded-full", option.swatchClassName)} />
        </button>
      ))}
    </div>
  );
}
