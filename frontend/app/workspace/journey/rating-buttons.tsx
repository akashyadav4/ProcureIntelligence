"use client";

import { useState } from "react";
import { journeyRequest } from "./journey-client";

export function RatingButtons({ targetKind, targetId }: { targetKind: "finding" | "brief"; targetId: string }) {
  const [rated, setRated] = useState<"useful" | "not_useful">();
  const [error, setError] = useState("");
  async function rate(rating: "useful" | "not_useful") {
    setError("");
    try { await journeyRequest("POST", "feedback", { body: { targetKind, targetId, rating } }); setRated(rating); } catch (failure) { setError(failure instanceof Error ? failure.message : "Could not save."); }
  }
  return <span className="journey-rating">Was this useful?
    <button type="button" aria-pressed={rated === "useful"} onClick={() => void rate("useful")}>Yes</button>
    <button type="button" aria-pressed={rated === "not_useful"} onClick={() => void rate("not_useful")}>No</button>
    {error && <span role="alert" className="journey-error">{error}</span>}
  </span>;
}
