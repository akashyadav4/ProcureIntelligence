import { Slot } from "@radix-ui/react-slot";
import type { ComponentProps } from "react";

type ButtonProps = ComponentProps<"button"> & {
  asChild?: boolean;
  variant?: "default" | "secondary" | "outline";
};

export function Button({ asChild, variant = "default", className, ...props }: ButtonProps) {
  const Component = asChild ? Slot : "button";
  return <Component className={className ? `ui-button ${className}` : "ui-button"} data-variant={variant} {...props} />;
}
