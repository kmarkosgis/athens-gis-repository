// The tippecanoe options for the site's vector tiles, in one place: tools/build-pmtiles.mjs (run by hand)
// and tools/tile-one.mjs (run by the GitHub job after an upload from the dashboard) both build their
// command from here, so the two cannot drift apart.
//
// Two sets of options exist:
//   'live'   what every .pmtiles on the site was built with up to November 2026 (read from the files' own
//            metadata): guess the max zoom, drop the densest features when a tile is too big.
//   'script' what tools/build-pmtiles.mjs was later changed to use: the same, plus stable feature ids,
//            every point kept at every zoom, and no limits for the layers the attribute filter reads whole.
// The job uses PROFILE below. Change that one word to switch every future build.

/** The tippecanoe release the site's tiles are built with (recorded in each file as "tippecanoe v2.49.0"). */
export const TIPPECANOE_VERSION = '2.49.0';

/** Files under this size are drawn straight from the geojson and get no tiles. */
export const TILE_THRESHOLD_BYTES = 1024 * 1024;

export const PROFILE = 'live';

/**
 * The arguments for one tippecanoe run.
 *   src, dest: the geojson to read and the .pmtiles to write
 *   layerName: the name of the layer inside the tiles (the file's name without its extension)
 *   geom: 'point' | 'line' | 'polygon' | null; noDrop: the attribute filter reads this layer whole
 *   profile: 'live' or 'script' (see above)
 */
export function tileArgs({ src, dest, layerName, geom = null, noDrop = false, profile = PROFILE }) {
  const args = ['-zg', '--drop-densest-as-needed', '--extend-zooms-if-still-dropping', '-q', '-f'];
  if (profile === 'script') {
    args.push('--generate-ids'); // stable per-feature ids, for features that straddle a tile boundary
    if (geom === 'point') args.push('--drop-rate=1'); // keep every point at every zoom; the site clusters them itself
    if (noDrop) args.push('--no-feature-limit', '--no-tile-size-limit');
  }
  args.push('-l', layerName, '-n', layerName, '-o', dest, src);
  return args;
}

/** "Environment/attica_trees.geojson" -> "attica_trees": the layer's name inside its tiles. */
export function layerNameOf(key) {
  const base = String(key).split('/').pop();
  return base.replace(/\.[^.]+$/, '');
}

/** "Environment/attica_trees.geojson" -> "Environment/attica_trees.pmtiles". */
export const tilesKeyOf = (key) => String(key).replace(/\.[^./]+$/, '') + '.pmtiles';

// Is a GeoJSON in longitude/latitude? tippecanoe reads every GeoJSON as WGS 84 degrees: a file exported in a
// projected CRS (Greek Grid, EPSG:2100, in metres) has every feature pushed to the edge of the world, and the
// build stops with "Can't guess maxzoom (-zg) without at least two distinct feature locations". The first
// coordinate pair decides; the `crs` member, when it comes before it, only names the CRS for the log.
// The admin dashboard has the same check before an upload (public/js/lib/geojson-crs.js there); its tests run
// the same cases on both copies.
const NUMBER = '(-?\\d+(?:\\.\\d*)?(?:[eE][+-]?\\d+)?)';
const PAIR_RE = new RegExp(`"coordinates"\\s*:\\s*(?:\\[\\s*)+${NUMBER}\\s*,\\s*${NUMBER}\\s*[,\\]]`);
const CRS_RE = /"crs"\s*:\s*\{[^{}]*"properties"\s*:\s*\{[^{}]*"name"\s*:\s*"([^"]*)"/;

function crsName(name) {
  const match = /EPSG:+(?:[\d.]*:)?(\d+)$/i.exec(name);
  return match ? `EPSG:${match[1]}` : name;
}

/**
 * Reads the start of a GeoJSON. Returns null when its first coordinates are longitude and latitude, or when it
 * cannot tell; else { crs }: the CRS the file names ("EPSG:2100"), or null when it names none before them.
 */
export function notLonLat(text) {
  const pair = PAIR_RE.exec(String(text));
  if (!pair) return null;
  if (Math.abs(Number(pair[1])) <= 180 && Math.abs(Number(pair[2])) <= 90) return null;
  const crs = CRS_RE.exec(String(text).slice(0, pair.index));
  return { crs: crs ? crsName(crs[1]) : null };
}

/** True for a source the job may tile: a clean relative path under data/ ending in .geojson or .json. */
export function isTileSource(key) {
  return typeof key === 'string' && /^[A-Za-z0-9 _.()-]+(\/[A-Za-z0-9 _.()-]+)+\.(geojson|json)$/i.test(key) && !key.split('/').some((part) => part.startsWith('.'));
}
