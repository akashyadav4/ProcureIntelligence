"use client";

import { createContext, useContext } from "react";

/** Lets any panel send the specialist to another step (the brief can be started from any decision point). */
export const JourneyNav = createContext<{ goTo: (step: number) => void }>({ goTo: () => undefined });
export const useJourneyNav = () => useContext(JourneyNav);
