// OpenStreetMap tiles around a point with the match radius drawn to scale.
const SIZE = 280,
  TILE = 256;
export function DistanceMap({
  at,
  km,
}: {
  at: { lat: number; lon: number };
  km: number | null;
}) {
  const cos = Math.cos((at.lat * Math.PI) / 180);
  // Web Mercator metres per pixel at zoom 0 for this latitude.
  const base = 156543.03 * cos;
  // Largest zoom where the circle still fits with a margin; no limit: world view.
  const zoom = km
    ? Math.max(
        1,
        Math.min(16, Math.floor(Math.log2((base * SIZE * 0.42) / (km * 1000)))),
      )
    : 2;
  const scale = TILE * 2 ** zoom,
    x = ((at.lon + 180) / 360) * scale,
    y =
      ((1 - Math.log(Math.tan((at.lat * Math.PI) / 180) + 1 / cos) / Math.PI) /
        2) *
      scale,
    left = x - SIZE / 2,
    top = y - SIZE / 2,
    count = 2 ** zoom,
    tiles = [];
  for (let ty = Math.floor(top / TILE); ty * TILE < top + SIZE; ty++)
    for (let tx = Math.floor(left / TILE); tx * TILE < left + SIZE; tx++) {
      if (ty < 0 || ty >= count) continue;
      const wrapped = ((tx % count) + count) % count;
      tiles.push(
        <img
          key={`${tx}/${ty}`}
          src={`https://tile.openstreetmap.org/${zoom}/${wrapped}/${ty}.png`}
          alt=""
          // The site sends Referrer-Policy: same-origin, but OSM's tile policy
          // blocks requests with no Referer; send the origin only.
          referrerPolicy="strict-origin-when-cross-origin"
          width={TILE}
          height={TILE}
          style={{ left: tx * TILE - left, top: ty * TILE - top }}
        />,
      );
    }
  const radius = km ? (km * 1000) / (base / 2 ** zoom) : 0;
  return (
    <figure className="distance-map">
      <div
        className="distance-map-view"
        role="img"
        aria-label={
          km
            ? `Map of a ${km} km radius around your approximate location`
            : "Map of your approximate location; no distance limit"
        }
      >
        {tiles}
        <svg viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden="true">
          {km && (
            <circle cx={SIZE / 2} cy={SIZE / 2} r={radius} className="radius" />
          )}
          <circle cx={SIZE / 2} cy={SIZE / 2} r={5} className="center" />
        </svg>
      </div>
      <figcaption>
        ©{" "}
        <a
          href="https://www.openstreetmap.org/copyright"
          target="_blank"
          rel="noreferrer"
        >
          OpenStreetMap
        </a>{" "}
        contributors
      </figcaption>
    </figure>
  );
}
