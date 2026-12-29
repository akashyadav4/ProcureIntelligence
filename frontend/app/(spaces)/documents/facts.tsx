import Link from "next/link";
import { planUrl } from "../plans/phases";
import styles from "../shared/spaces.module.css";
import { DateText, Tag } from "../shared/ui";

export function Facts({ id, plan, tags, date }: { id: string; plan?: string | null; tags: string[]; date: string }) {
  return <div className={`${styles.facts} -mt-4 mb-6`}><span className="mono">{id}</span><span><DateText value={date} /></span>{plan ? <Link className={styles.link} href={planUrl(plan)}>Open its plan</Link> : null}{tags.map((tag) => <Tag key={tag}>{tag}</Tag>)}</div>;
}
