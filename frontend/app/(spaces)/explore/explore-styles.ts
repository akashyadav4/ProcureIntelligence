export const exploreStyles = `
main:has(> .explorePage) { width: 100%; max-width: 100rem; }
.explorePage { min-width: 0; }
.explorePage > header { margin-bottom: 1rem; }
.exploreToolbar { display: flex; align-items: center; justify-content: space-between; gap: .75rem 1.25rem; flex-wrap: wrap; margin-bottom: 1rem; padding: .625rem; border: 1px solid var(--wb-line); border-radius: var(--wb-radius-md); background: var(--wb-surface); }
.exploreSearch { position: relative; display: flex; flex: 1 1 23rem; gap: .5rem; max-width: 40rem; min-width: 0; }
.exploreSearch > svg { position: absolute; inset: .8125rem auto auto .8125rem; color: var(--wb-ink-muted); }
.explorePage .exploreSearch input { padding-inline-start: 2.5rem; }
.exploreActions { display: flex; gap: .5rem; flex-wrap: wrap; }
.explorePage .exploreMobileFilters { display: none; }

.exploreWorkspace { --context-width: 21rem; display: grid; grid-template-columns: 14rem minmax(0, 1fr); gap: 1rem; align-items: start; }
.exploreWorkspace[data-location="true"] { --context-width: 23rem; }
.exploreWorkspace[data-context="true"] { grid-template-columns: 14rem minmax(0, 1fr) var(--context-width); }
.exploreWorkspace[data-controls="false"] { grid-template-columns: 3.25rem minmax(0, 1fr); }
.exploreWorkspace[data-controls="false"][data-context="true"] { grid-template-columns: 3.25rem minmax(0, 1fr) var(--context-width); }
.exploreWorkspace > * { min-width: 0; }
.exploreControls, .exploreContext { scroll-margin-top: calc(var(--wb-bar-height) + 1rem); }
.exploreSideHead, .exploreMapHead, .exploreSummary { display: flex; align-items: center; justify-content: space-between; gap: .5rem; padding: .625rem .75rem; }
.exploreSideHead, .exploreMapHead { border-bottom: 1px solid var(--wb-line); }
.exploreSideHead { min-height: 3.5rem; }
.exploreSideHead [role="tablist"] { border: 0; }
.exploreContext .exploreSideHead { padding-block: .25rem 0; }
.exploreContext .exploreSideHead > button { margin-bottom: .25rem; }
.exploreSideHead h2, .exploreMapHead h2, .exploreControlGroup h3, .exploreResults h3 { font-size: .9375rem; font-weight: 600; }
.exploreWorkspace[data-controls="false"] .exploreControls .exploreSideHead { justify-content: center; padding-inline: .25rem; border-bottom: 0; }
.exploreControlBody, .exploreContext [role="tabpanel"] { max-height: min(73vh, 43rem); overflow-y: auto; scrollbar-color: var(--wb-line-strong) transparent; }
.exploreControlGroup { display: grid; gap: .5rem; padding: .875rem .75rem; min-width: 0; }
.exploreControlGroup + .exploreControlGroup { border-top: 1px solid var(--wb-line); }
.exploreControlGroup :is(label, select) { font-size: .875rem; }
.exploreControlGroup label:has(select) span { color: var(--wb-ink-muted); }
.exploreControlGroup label:has(input) { min-height: 2.125rem; gap: .5rem; }
.exploreControlGroup > button { justify-self: start; }
.exploreGroupHead { display: flex; align-items: center; justify-content: space-between; gap: .5rem; }
.exploreRule { display: flex; align-items: center; gap: .25rem; padding: .25rem .5rem; border-radius: 6px; background: var(--wb-surface-2); font-size: .8125rem; overflow-wrap: anywhere; }
.exploreDot { display: inline-block; flex: none; width: .625rem; height: .625rem; border-radius: 50%; background: var(--wb-primary); }
.exploreDot[data-approximate] { border: 1px dashed var(--wb-ink-heading); background: var(--wb-surface); }
.exploreDot[data-color="green"] { background: #176d51; }
.exploreDot[data-color="amber"] { background: #805517; }
.exploreDot[data-color="red"] { background: #a43642; }
.exploreDot[data-color="grey"] { background: #6d7e91; }

.exploreMapPanel { border-radius: var(--wb-radius-lg); }
.exploreMapHead { min-height: 4rem; padding: .75rem 1rem; }
.exploreMapHead > div { min-width: 0; }
.exploreMapHeading { display: flex; align-items: center; gap: .75rem; }
.exploreMapHeading > svg { flex: none; color: var(--wb-primary); }
.exploreMapHeading h2 { font-size: 1rem; }
.exploreMapActions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: .25rem; }
.exploreScope { display: flex; flex-wrap: wrap; align-items: center; gap: .25rem; overflow-wrap: anywhere; }
.exploreScope:empty { display: none; }
.explorePlaceTag { display: inline-flex; align-items: center; gap: .25rem; padding-inline: .5rem; border-radius: var(--wb-radius-pill); background: var(--wb-tint); color: var(--wb-primary); font-size: .8125rem; font-weight: 600; }
.explorePlaceTag svg { flex: none; }
.exploreStage { position: relative; isolation: isolate; overflow: hidden; background: var(--wb-surface-2); }
.exploreMap, .exploreMapLoading { height: clamp(26rem, 59vh, 44rem); }
.exploreMap { z-index: 0; background: var(--wb-surface-2); }
.exploreMap:focus-visible { outline: 2px solid var(--wb-focus); outline-offset: -2px; }
.exploreMapLoading { display: grid; place-items: center; padding: 1rem; color: var(--wb-ink-muted); }
.explorePinBody { position: relative; display: block; width: var(--pin-size); height: var(--pin-size); }
.explorePinBody::before { content: ""; position: absolute; inset: 0; border: 2px solid white; border-radius: 55% 55% 55% 16%; background: var(--pin-color); transform: rotate(-45deg); box-shadow: 0 2px 5px #00224455; }
.explorePinBody::after { content: ""; position: absolute; top: 50%; left: 50%; width: 38%; aspect-ratio: 1; border-radius: 50%; background: white; transform: translate(-50%, -50%); }
.explorePinBody[data-approximate]::before { border: 2px dashed var(--pin-color); background: var(--wb-tint); }
.explorePinBody[data-approximate]::after { background: var(--pin-color); }
.explorePin[aria-pressed="true"] .explorePinBody::before, .explorePin:focus-visible .explorePinBody::before { outline: 2px solid var(--wb-primary); outline-offset: 2px; }
.explorePinLabel { display: none; position: absolute; z-index: 1; bottom: calc(100% + .5rem); left: 50%; width: max-content; max-width: min(15rem, 42vw); padding: .25rem .5rem; border-radius: var(--wb-radius-sm); background: var(--wb-navy); color: white; font: 600 .8125rem/1.25 var(--font-prism); text-align: center; transform: translateX(-50%); pointer-events: none; }
.explorePin:is(:hover, :focus-visible, [aria-pressed="true"]) .explorePinLabel { display: block; }
.exploreStage .leaflet-bar { border: 1px solid var(--wb-line-strong); border-radius: 6px; box-shadow: var(--shadow-sm); }
.exploreStage .leaflet-bar a { color: var(--wb-ink-heading); background: var(--wb-surface); }
.exploreStage .leaflet-bar a:hover { background: var(--wb-tint-hover); }
.exploreMapNavigation { position: absolute; top: 5rem; left: .625rem; display: grid; gap: .25rem; }
.exploreMapNavigation button { width: 2rem; min-height: 2rem; }
.exploreLegend, .exploreMapNotice { position: absolute; inset: auto auto 1rem 1rem; display: grid; gap: .375rem; padding: .625rem .75rem; border: 1px solid var(--wb-line); border-radius: 6px; background: var(--wb-surface); color: var(--wb-ink); font-size: .8125rem; box-shadow: var(--shadow-sm); }
.exploreLegend span { display: flex; align-items: center; gap: .5rem; }
.exploreAttribution { position: absolute; right: 0; bottom: 0; padding-inline: .375rem; background: var(--wb-surface); color: var(--wb-ink-muted); font-size: .6875rem; text-decoration: underline; }
.exploreMapNotice { inset: .75rem 1rem auto auto; max-width: min(15rem, calc(100% - 4.5rem)); }
.exploreSummary { border-top: 1px solid var(--wb-line); padding-inline: 1rem; font-size: .875rem; }
.exploreSummary :is(div, span) { display: flex; align-items: center; flex-wrap: wrap; gap: .375rem; }
.exploreSummary > button { flex: none; white-space: nowrap; }
.exploreSummary span { color: var(--wb-ink-muted); margin-inline-start: .5rem; }
.exploreResults { padding: .625rem 1rem 1rem; border-top: 1px solid var(--wb-line); }
.exploreResults .exploreGroupHead { margin-bottom: .5rem; }
.exploreResults > button { margin-top: .625rem; }
.exploreResultLink { color: var(--wb-primary); font-weight: 600; text-align: start; overflow-wrap: anywhere; cursor: pointer; }
.exploreResultLink:hover { text-decoration: underline; }
.exploreResultLink small { color: var(--wb-ink-muted); font-weight: 400; }

.explorePanelBody, .exploreDetailSection { display: grid; gap: .625rem; align-content: start; min-width: 0; overflow-wrap: anywhere; }
.explorePanelBody { padding: 1rem; }
.explorePanelBody h2 { font-size: 1.125rem; line-height: 1.4375rem; font-weight: 600; }
.explorePanelBody h3 { font-size: .9375rem; font-weight: 600; }
.explorePanelBody p, .explorePanelBody dd { font-size: .875rem; }
.exploreSelection { display: grid; gap: .5rem; margin: -1rem -1rem .375rem; padding: .875rem 1rem 1rem; border-bottom: 1px solid var(--wb-line); background: var(--wb-tint); }
.exploreSelection h2 { display: flex; align-items: center; gap: .5rem; font-size: 1.375rem; line-height: 1.2; }
.exploreSelection h2 svg { flex: none; color: var(--wb-primary); }
.exploreBack { justify-self: start; }
.exploreDisclosure { border-block-start: 1px solid var(--wb-line); padding-block: .375rem; font-size: .875rem; }
.exploreDisclosure > summary { min-height: 2rem; padding-block: .375rem; color: var(--wb-primary); font-weight: 600; cursor: pointer; }
.exploreDisclosure[open] > :not(summary) { margin-top: .5rem; }
.exploreDisclosure ul { padding-inline-start: 1rem; list-style: disc; }
.exploreDisclosure h4 { font-weight: 600; }
.exploreContracts { display: grid; gap: .5rem; }
.exploreContract { border: 1px solid var(--wb-line); border-radius: var(--wb-radius-md); }
.exploreContract > summary { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: start; gap: .375rem .5rem; min-height: 3.25rem; padding: .75rem; cursor: pointer; list-style: none; }
.exploreContract > summary::-webkit-details-marker { display: none; }
.exploreContract > summary:hover, .exploreContract[open] > summary { background: var(--wb-tint-hover); }
.exploreContract > summary > svg { justify-self: end; color: var(--wb-primary); }
.exploreContract[open] > summary > svg { transform: rotate(180deg); }
.exploreContractTitle { color: var(--wb-ink-heading); font-size: .875rem; font-weight: 600; line-height: 1.3; }
.exploreContractMeta { color: var(--wb-ink-muted); font-size: .8125rem; }
.exploreContract > summary strong { justify-self: end; color: var(--wb-primary); font-size: .8125rem; font-variant-numeric: tabular-nums; }
.exploreContract > :not(summary) { margin: .625rem .75rem .75rem; }
.explorePackageLink { font-size: .8125rem; }
.exploreEvidence { display: grid; gap: .5rem; }
.exploreDetailSection + .exploreDetailSection, .exploreSourceList li + li { padding-top: .875rem; border-top: 1px solid var(--wb-line); }
.exploreDetailSection > button, .exploreComposer > button { justify-self: start; }
.exploreFacts { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .625rem .75rem; }
.exploreFacts dt { color: var(--wb-ink-muted); font-size: .8125rem; }
.exploreFacts dd { font-weight: 600; }
.exploreTime label { display: flex; align-items: baseline; flex-wrap: wrap; justify-content: space-between; font-size: .8125rem; color: var(--wb-ink-muted); }
.exploreTime progress { appearance: none; width: 100%; height: .375rem; margin-block: .375rem; }
.exploreTime progress::-webkit-progress-bar { background: var(--wb-surface-2); border-radius: 1rem; }
.exploreTime progress::-webkit-progress-value { background: var(--wb-primary); border-radius: 1rem; }
.exploreTime progress::-moz-progress-bar { background: var(--wb-primary); border-radius: 1rem; }
.exploreSourceLink { display: inline-flex; width: fit-content; align-items: center; gap: .25rem; color: var(--wb-primary); font-size: .875rem; text-decoration: underline; text-underline-offset: .125rem; }
.exploreSourceLink svg { flex: none; }
.exploreSourceList, .exploreSourceList li, .exploreComposer, .exploreMessages { display: grid; gap: .625rem; }
.exploreSourceList li button { justify-self: start; }
.exploreQuestion { padding: .625rem; border-radius: 6px; background: var(--wb-tint); font-weight: 600; }
.explorePage .exploreComposer textarea { min-height: 5.5rem; font-size: .875rem; }

@media (max-width: 72rem) {
  .exploreWorkspace[data-context="true"] { grid-template-columns: 13rem minmax(0, 1fr) 17rem; }
  .exploreWorkspace[data-controls="false"][data-context="true"] { grid-template-columns: 3.25rem minmax(0, 1fr) 17rem; }
}
@media (max-width: 62rem) {
  .exploreWorkspace[data-context="true"] { grid-template-columns: 13rem minmax(0, 1fr); }
  .exploreWorkspace[data-controls="false"][data-context="true"] { grid-template-columns: 3.25rem minmax(0, 1fr); }
  .exploreContext { grid-column: 2; }
  .exploreContext [role="tabpanel"] { max-height: none; }
}
@media (max-width: 44rem) {
  .exploreWorkspace.exploreWorkspace { grid-template-columns: minmax(0, 1fr); }
  .exploreWorkspace .exploreContext { grid-column: 1; }
  .explorePage .exploreMobileFilters { display: inline-flex; }
  .exploreActions { gap: .375rem; }
  .exploreActions button:not(:last-child) svg { display: none; }
  .exploreMapHeading > svg { display: none; }
  .exploreControls { order: 1; }
  .exploreControlBody { max-height: none; }
  .exploreMap, .exploreMapLoading { height: clamp(20rem, 49svh, 28rem); }
  .exploreSummary span { margin-inline-start: 0; }
}
`;
