import { useEffect, useRef, useState } from "react";
// OpenStreetMap tiles around a point with the match radius drawn to scale.
// The zoom eases toward its target so dragging the radius glides instead of
// snapping between whole zoom levels.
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
  // Fractional zoom where the circle fits with a margin; no limit: world view.
  const target = km
    ? Math.max(1, Math.min(12, Math.log2((base * SIZE * 0.42) / (km * 1000))))
    : 2;
  const [fz, setFz] = useState(target),
    now = useRef(target);
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      now.current = target;
      return setFz(target);
    }
    let raf = 0,
      last = performance.now();
    const step = (t: number) => {
      // Frame-rate independent exponential easing (~120 ms time constant).
      const k = 1 - Math.exp(-Math.max(0, t - last) / 120);
      last = t;
      const next = now.current + (target - now.current) * k,
        done = Math.abs(target - next) < 0.002;
      now.current = done ? target : next;
      setFz(now.current);
      if (!done) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target]);
  // Tiles come from a whole zoom level and are scaled the rest of the way.
  // Hysteresis: the level only changes once the zoom is 0.75 past it, so
  // hovering near a boundary doesn't reload every tile back and forth.
  const level = useRef(Math.round(target));
  if (Math.abs(fz - level.current) > 0.75) level.current = Math.round(fz);
  const zoom = level.current,
    grow = 2 ** (fz - zoom),
    scale = TILE * 2 ** zoom,
    x = ((at.lon + 180) / 360) * scale,
    y =
      ((1 - Math.log(Math.tan((at.lat * Math.PI) / 180) + 1 / cos) / Math.PI) /
        2) *
      scale,
    left = x - SIZE / 2,
    top = y - SIZE / 2,
    count = 2 ** zoom,
    tiles = [];
  // Scaling shrinks the view, so fetch tiles for the area the box still shows.
  const pad = grow < 1 ? (SIZE / grow - SIZE) / 2 : 0,
    from = { x: left - pad, y: top - pad },
    span = SIZE + 2 * pad;
  for (let ty = Math.floor(from.y / TILE); ty * TILE < from.y + span; ty++)
    for (let tx = Math.floor(from.x / TILE); tx * TILE < from.x + span; tx++) {
      if (ty < 0 || ty >= count) continue;
      const wrapped = ((tx % count) + count) % count;
      tiles.push(
        <img
          key={`${zoom}/${tx}/${ty}`}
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
  // Circle radius in pixels at the current fractional zoom.
  const radius = km ? (km * 1000) / (base / 2 ** fz) : 0;
  return (
    <figure className="distance-map">
      <div
        className="distance-map-view"
        role="img"
        aria-label={
          km
            ? `Map of a ${km} km radius around your location`
            : "Map of your location; no distance limit"
        }
      >
        <div
          className="distance-map-tiles"
          style={{ transform: `scale(${grow})` }}
        >
          {tiles}
        </div>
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
