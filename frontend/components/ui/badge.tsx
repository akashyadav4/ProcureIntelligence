import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

const variants = {
  default: "bg-primary text-primary-foreground",
  secondary: "bg-muted text-muted-foreground",
  outline: "border-border text-foreground",
  destructive: "bg-(--wb-error-bg) text-destructive",
};

export function Badge({ className, variant = "default", ...props }: ComponentProps<"span"> & { variant?: keyof typeof variants }) {
  return <span data-slot="badge" className={cn("inline-flex w-fit shrink-0 items-center rounded-full border border-transparent px-2.5 py-0.5 text-xs font-semibold capitalize", variants[variant], className)} {...props} />;
}
