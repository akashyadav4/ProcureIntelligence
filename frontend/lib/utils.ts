// Joins class names. Where two set the same thing (the ones our components override), the later one wins.
const KINDS = [
  /^(block|inline-block|inline|flex|inline-flex|grid|inline-grid|table|contents|hidden)$/,
  /^gap-(?![xy]-)/, /^gap-x-/, /^gap-y-/, /^px-/, /^py-/, /^min-w-/, /^max-w-/,
  /^whitespace-/, /^align-/, /^text-(left|center|right|justify|start|end)$/,
];

export function cn(...inputs: Array<string | false | null | undefined>) {
  const kept = new Map<string, string>();
  for (const name of inputs.filter(Boolean).join(" ").split(/\s+/).filter(Boolean)) {
    const split = name.lastIndexOf(":") + 1; // "sm:px-6" only competes with other "sm:" classes
    const kind = KINDS.findIndex((pattern) => pattern.test(name.slice(split)));
    const key = kind < 0 ? name : `${name.slice(0, split)}#${kind}`;
    kept.delete(key);
    kept.set(key, name);
  }
  return [...kept.values()].join(" ");
}
