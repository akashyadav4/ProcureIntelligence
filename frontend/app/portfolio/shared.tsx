import type { ReactNode } from "react"
import { cn } from "@/lib/utils"
import type { Warning } from "./types"

export { RISK_DIMENSIONS } from "./definitions"

export const warningLevels = ["critical", "high", "medium", "watch", "low"] as const
export const warningLevel = (warning: Warning) => warning.severity.toLowerCase() || "Not recorded"

const dateFormatter = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
})

export function formatDate(value: string | null | undefined) {
  const date = value ? new Date(value) : null
  return date && Number.isFinite(+date) ? dateFormatter.format(date) : "—"
}

export function safeHref(value: string | null | undefined) {
  if (!value || /[\s\\]/.test(value)) return undefined
  if (value.startsWith("/") && !value.startsWith("//")) return value

  try {
    const url = new URL(value)
    if ((url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password) return url.href
  } catch {
    return undefined
  }
  return undefined
}

export function EmptyState({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("flex min-h-20 items-center justify-center rounded-lg bg-background px-4 py-5 text-center text-sm text-muted-foreground", className)}>
      {children}
    </div>
  )
}
