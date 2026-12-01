/** Base maps for the project map. Each needs its attribution shown; swap or add one here (no other code changes).
 * Street: OpenStreetMap's standard tiles (light, interactive use with attribution, per its tile usage policy).
 * Satellite: Esri World Imagery (attribution required; check Esri's terms before heavier or commercial use). */
/** The project map is off by default: its background tiles come from outside services (OpenStreetMap, Esri), and PRISM calls
 * no outside service unless you switch one on. Build the admin app with NEXT_PUBLIC_MAP_TILES=on to turn the map on. */
export const MAP_ENABLED = process.env.NEXT_PUBLIC_MAP_TILES === "on";

export interface TileLayerConfig {
  name: string;
  url: string;
  attribution: string;
  maxZoom: number;
}

export const BASE_MAPS: TileLayerConfig[] = [
  {
    name: "Street",
    url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    maxZoom: 19,
  },
  {
    name: "Satellite",
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    attribution: "Imagery &copy; Esri, Maxar, Earthstar Geographics, and the GIS User Community",
    maxZoom: 18,
  },
];
