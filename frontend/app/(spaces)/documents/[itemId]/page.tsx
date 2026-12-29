import type { Metadata } from "next";
import { Suspense } from "react";
import { DocumentItem } from "../document-item";

export const metadata: Metadata = { title: "Document | PRISM" };

export default function Page({ params }: { params: Promise<{ itemId: string }> }) {
  return <Suspense>{params.then(({ itemId }) => <DocumentItem key={itemId} id={itemId} />)}</Suspense>;
}
