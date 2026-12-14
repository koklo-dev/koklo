import * as RadioGroup from "@radix-ui/react-radio-group";
import type { ReactNode } from "react";
import { cx } from "../class-names.ts";

export interface SegmentedOption {
  value: string;
  label: ReactNode;
}

export interface SegmentedProps {
  /** Accessible name of the choice, such as "Affichage". */
  label: string;
  options: SegmentedOption[];
  value: string;
  onValueChange: (value: string) => void;
  className?: string;
}

/**
 * A choice between 2 or 3 ways of seeing the same thing ("Côte à côte" / "Superposé"). A radio group: arrow keys
 * move and select. When each choice shows its own panel, use Tabs with appearance="segmented" instead.
 */
export function Segmented({ label, options, value, onValueChange, className }: SegmentedProps) {
  return (
    <RadioGroup.Root
      aria-label={label}
      orientation="horizontal"
      className={cx("ko-segmented", className)}
      value={value}
      onValueChange={onValueChange}
    >
      {options.map((option) => (
        <RadioGroup.Item key={option.value} value={option.value} className="ko-segmented__item">
          {option.label}
        </RadioGroup.Item>
      ))}
    </RadioGroup.Root>
  );
}
