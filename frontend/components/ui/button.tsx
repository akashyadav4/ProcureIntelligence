import { Slot } from "@radix-ui/react-slot";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

type ButtonProps = ComponentProps<"button"> & {
  asChild?: boolean;
  variant?: "default" | "secondary" | "outline" | "ghost" | "link";
  size?: "default" | "sm" | "xs" | "icon-sm";
};

export function Button({ asChild, variant = "default", size = "default", className, ...props }: ButtonProps) {
  const Component = asChild ? Slot : "button";
  return <Component className={cn("ui-button", className)} data-variant={variant} data-size={size} {...props} />;
}
