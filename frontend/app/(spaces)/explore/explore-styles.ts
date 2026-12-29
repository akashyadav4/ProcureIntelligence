export const exploreStyles = `
main:has(> .explorePage) { width: 100%; max-width: 100rem; }
.explorePage { min-width: 0; }
.explorePage > header { margin-bottom: 1rem; }
.exploreToolbar { display: flex; align-items: center; justify-content: space-between; gap: .75rem 1.25rem; flex-wrap: wrap; margin-bottom: 1rem; }
.exploreSearch { position: relative; display: flex; flex: 1 1 23rem; gap: .5rem; max-width: 40rem; min-width: 0; }
.exploreSearch > svg { position: absolute; inset: .8125rem auto auto .8125rem; color: var(--wb-ink-muted); }
.explorePage .exploreSearch input { padding-inline-start: 2.5rem; }
.exploreActions { display: flex; gap: .5rem; flex-wrap: wrap; }
.explorePage .exploreMobileFilters { display: none; }

.exploreWorkspace { display: grid; grid-template-columns: 14rem minmax(0, 1fr); gap: 1rem; align-items: start; }
.exploreWorkspace[data-context="true"] { grid-template-columns: 14rem minmax(0, 1fr) 20rem; }
.exploreWorkspace[data-controls="false"] { grid-template-columns: 3.25rem minmax(0, 1fr); }
.exploreWorkspace[data-controls="false"][data-context="true"] { grid-template-columns: 3.25rem minmax(0, 1fr) 20rem; }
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

.exploreMapHead { min-height: 3.5rem; padding-inline: 1rem; }
.exploreMapHead > div { min-width: 0; }
.exploreScope { display: flex; flex-wrap: wrap; align-items: center; gap: .25rem; overflow-wrap: anywhere; }
.exploreScope:empty { display: none; }
.exploreStage { position: relative; isolation: isolate; overflow: hidden; background: var(--wb-surface-2); }
.exploreMap, .exploreMapLoading { height: clamp(26rem, 59vh, 44rem); }
.exploreMap { z-index: 0; background: var(--wb-surface-2); }
.exploreMap:focus-visible { outline: 2px solid var(--wb-focus); outline-offset: -2px; }
.exploreMapLoading { display: grid; place-items: center; padding: 1rem; color: var(--wb-ink-muted); }
.exploreApproximate { stroke-dasharray: 3 3; }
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
  .exploreActions button:not(:last-child) svg { display: none; }
  .exploreControls { order: 1; }
  .exploreControlBody { max-height: none; }
  .exploreMap, .exploreMapLoading { height: clamp(20rem, 49svh, 28rem); }
  .exploreSummary span { margin-inline-start: 0; }
}
`;
