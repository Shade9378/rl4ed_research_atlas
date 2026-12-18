import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useArrowMotion } from "./useArrowMotion";
import { Canvas } from "@react-three/fiber";
import { Line, AdaptiveDpr } from "@react-three/drei";
import { EffectComposer, Bloom } from "@react-three/postprocessing";
import * as d3 from "d3";
import * as T from "three";
import {
  Plus,
  Minus,
  Maximize,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ChevronDown,
  Orbit,
  Sparkles,
  Eclipse,
  Rocket,
  Navigation,
} from "lucide-react";
import { type Data, type Row, useAtlas, inspect } from "../store";
import { Flight } from "./Flight";
import { Sky, Planet, Star, Nebula } from "./space";

import { clamp, verticalClip } from "./geometry";
import { type Point, GraphStars, Edge, layout } from "./Graph";
import { useOutlook } from "./useOutlook";
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const future = ["problem", "direction", "projection"];
export function MapView({
  d,
  onResetView,
}: {
  d: Data;
  onResetView: () => void;
}) {
  const s = useAtlas(),
    { graph, stack, themes } = s;
  const el = useRef<HTMLDivElement>(null);
  const [[w, h], resize] = useState([1000, 650]);
  const [zoom, scale] = useState(1),
    [pan, move] = useState(0),
    [vertical, slide] = useState(0),
    [singleY, shiftRow] = useState(0);
  const [hover, tip] = useState<Row>();
  const [topic, setTopic] = useState<string>();
  useEffect(() => {
    setTopic(undefined);
    tip(undefined);
  }, [graph]);
  const [orientation, rotate] = useState(() => new T.Quaternion());
  const dragStart = useRef(new T.Quaternion());
  const dragged = useRef(false);
  const drag = useRef<number[]>([]);
  useEffect(() => {
    const ob = new ResizeObserver(([r]) =>
      resize([r.contentRect.width, r.contentRect.height]),
    );
    ob.observe(el.current!);
    return () => ob.disconnect();
  }, []);
  const first = s.lo || d.min,
    last = s.hi || d.max;
  const extra =
    s.hi && s.hi < d.max
      ? []
      : s.records
          .filter((r) => future.includes(r.kind) && d.results.includes(r))
          .sort((a, b) => future.indexOf(a.kind) - future.indexOf(b.kind));
  const step = Math.max(128, w / 7) * zoom;
  const visible = w / step;
  const start = Math.max(first, last - (visible - 1) / 2);
  const mobile = w < 620;
  const reach = last + (mobile ? 0.365 : 0.235) * visible;
  const center = clamp(start + pan, first, extra.length ? reach : last);
  const columnX = (last - center) * step + w * (mobile ? 0.33 : 0.305);
  const {
    list,
    wide,
    insetTop,
    insetBottom,
    rowH,
    destinationR,
    scrollY,
    hasTopics,
    outlook,
    listWidth,
    scrollOutlook,
    setOffset,
  } = useOutlook(w, h, zoom, columnX, graph ? 0 : extra.length);
  const rows = stack && themes.length ? themes : [""];
  const stackHalf = Math.min(h / 2, Math.max(105, h / 2 - 147));
  const stackClip = useMemo(
    () => verticalClip(stackHalf, -stackHalf),
    [stackHalf],
  );
  const gap = Math.max(196, (h - 375) / rows.length);
  const stackLimit = Math.max(0, rows.length * gap - h + 375);
  const scroll = clamp(vertical, 0, stackLimit);
  const rowLimit = Math.max(0, stackHalf - Math.max(38, h * 0.115) - 34);
  const singlePosition = clamp(singleY, -rowLimit, rowLimit);
  const rowY = (j: number) =>
    rows.length > 1
      ? (h - 375) / 2 - gap * (j + 0.5) + scroll + 12
      : singlePosition;
  const radius = (n: number) =>
    Math.min(
      step * 0.36,
      rows.length > 1 ? gap * 0.2 : Math.max(38, h * 0.115),
      (14 + Math.sqrt(n) * 15) * Math.sqrt(zoom),
    );
  const byYear = useMemo(() => d3.group(d.mapped, (p) => p.year), [d.mapped]);
  function papersAt(year: number, theme?: string) {
    const papers = byYear.get(year) ?? [];
    return theme ? papers.filter((p) => p.themes?.includes(theme)) : papers;
  }
  const lastX = (last - center) * step;
  const leftInset = s.sidebar
    ? Math.min(clamp(0.22 * w, 286, 332) + 55, w * 0.45)
    : 40;
  const markerX = clamp(lastX, leftInset - w / 2, w / 2 - 48);
  const markerY = h / 2 - (wide ? 159 : Math.max(insetTop + 5, 150));
  const showReview =
    hasTopics &&
    extra.some((t) => t.kind === "projection" && !d.related(t).length);
  const destinations = hasTopics
    ? extra.map((target, i) => {
        const top = insetTop + (i + 0.5) * rowH - scrollY;
        const y = h / 2 - top;
        const r = destinationR;
        const inView = outlook && top + rowH / 2 > 0 && top - rowH / 2 < h;
        const sources = d
          .related(target)
          .flatMap((p) => {
            const year = p.year;
            if (!year || !d.papers.includes(p)) return [];
            return rows.flatMap((theme, j) => {
              if (theme && !p.themes?.includes(theme)) return [];
              const n = papersAt(year, theme).length;
              return [
                { year, x: (year - center) * step, y: rowY(j), r: radius(n) },
              ];
            });
          })
          .sort((a, b) => b.year - a.year);
        const unique = sources.filter(
          (v, k) => sources.findIndex((a) => a.x === v.x && a.y === v.y) === k,
        );
        const review =
          target.kind === "projection" && !d.related(target).length;
        if (review) unique.push({ x: markerX, y: markerY, r: 6, year: 0 });
        return { target, y, r, sources: unique, review, inView };
      })
    : [];
  const active = destinations.find((d) => d.inView && d.target.id === topic);
  const connected = (year: number, y: number) =>
    active?.sources.some((src) => src.year === year && src.y === y);
  function reveal(kind: string) {
    const index = extra.findIndex((t) => t.kind === kind);
    if (index === -1) return;
    scrollOutlook(index * rowH);
    if (center !== reach) travel(reach);
  }
  function home() {
    cancelAnimationFrame(animation.current);
    scrollOutlook(0);
    rotate(new T.Quaternion());
    move(0);
    scale(1);
    slide(0);
    shiftRow(0);
  }
  useEffect(home, [graph, first, last]);
  useEffect(() => {
    if (s.ids || s.themes.length || s.classification || s.status) {
      const y =
        (s.ids
          ? d.results.find((p) => p.year && d.mapped.includes(p))
          : undefined
        )?.year ??
        d.mapped.filter((p) => p.year).sort((a, b) => b.year! - a.year!)[0]
          ?.year;
      if (y && !graph) move(Math.min(0, y - start));
    } else move(0);
  }, [graph, first, last, s.ids, s.themes, s.classification, s.status]);
  function change(value: number, anchor = 0) {
    const z = clamp(value, graph ? 0.55 : 0.42, graph ? 4 : 2.25);
    if (!graph) {
      cancelAnimationFrame(animation.current);
      const nextVisible = (visible * zoom) / z;
      const anchoredCenter = center + anchor * (visible - nextVisible);
      move(
        (center === reach
          ? last + (mobile ? 0.365 : 0.235) * nextVisible
          : anchoredCenter) - Math.max(first, last - (nextVisible - 1) / 2),
      );
    }
    scale(z);
  }
  const points =
    graph || !d.all.length
      ? []
      : rows.flatMap((theme, j) =>
          d3
            .range(
              Math.max(first, Math.floor(center - visible / 2)),
              Math.min(last, Math.ceil(center + visible / 2)) + 1,
            )
            .map((year) => {
              const p = papersAt(year, theme);
              return {
                theme,
                p,
                year,
                x: (year - center) * step,
                y: rowY(j),
                r: radius(p.length),
                j,
              };
            })
            .filter(
              (v) => rows.length === 1 || Math.abs(v.y) < stackHalf + v.r + 65,
            ),
        );
  const g = useMemo(
    () =>
      graph ? layout(d, w, Math.max(175, h - 218)) : { nodes: [], anchors: [] },
    [graph, d, w, h],
  );
  function orbit(start: T.Quaternion | null, dx: number, dy: number) {
    const pitch = new T.Quaternion().setFromAxisAngle(
      new T.Vector3(1, 0, 0),
      dy,
    );
    const yaw = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), dx);
    const delta = pitch.multiply(yaw);
    rotate((previous) =>
      delta
        .clone()
        .multiply(start ?? previous)
        .normalize(),
    );
  }
  function project<T extends Point>(n: T) {
    const p = new T.Vector3(n.x, n.y, n.z).applyQuaternion(orientation);
    return {
      ...n,
      x: p.x * zoom,
      y: p.y * zoom - 55,
      z: Math.tanh(p.z / 450) * 430,
    };
  }
  const nodes = g.nodes.map(project);
  const nodesById = new Map(nodes.map((n) => [n.p.id, n]));
  const edges = graph
    ? d.of("relationship").map((e) => ({
        e,
        a: nodesById.get(e.origin),
        b: nodesById.get(e.target),
      }))
    : [];
  const hist = d3.range(d.min, d.max + 1);
  const pos = (x: number, y: number) => ({ left: w / 2 + x, top: h / 2 - y });
  const show = (p: Row) => inspect(p.id);
  const jump = (year: number) => move(year - start);
  function jumpToPointer(e: React.PointerEvent<HTMLDivElement>) {
    const bounds = e.currentTarget.getBoundingClientRect();
    const fraction = (e.clientX - bounds.left) / bounds.width;
    jump(d.min + fraction * hist.length - 0.5);
  }
  const animation = useRef(0);
  useEffect(() => () => cancelAnimationFrame(animation.current), []);
  function travel(year: number) {
    cancelAnimationFrame(animation.current);
    if (reducedMotion.matches) {
      jump(year);
      return;
    }
    const t0 = performance.now();
    function advance(t: number) {
      const f = clamp((t - t0) / 430, 0, 1);
      jump(center + (year - center) * (f * f * (3 - 2 * f)));
      if (f < 1) animation.current = requestAnimationFrame(advance);
    }
    animation.current = requestAnimationFrame(advance);
  }
  function navigate(x: number, y: number) {
    if (graph) {
      orbit(null, (x * Math.PI) / 12, (y * Math.PI) / 12);
      return;
    }
    if (x) {
      cancelAnimationFrame(animation.current);
      const end = extra.length ? reach : last;
      move(
        (previous) =>
          clamp(clamp(start + previous, first, end) + x, first, end) - start,
      );
    }
    if (!y) return;
    if (outlook) {
      scrollOutlook((list.current?.scrollTop ?? 0) + y * rowH);
    } else if (rows.length > 1) {
      slide((prev) =>
        clamp(clamp(prev, 0, stackLimit) + y * gap, 0, stackLimit),
      );
    } else {
      shiftRow((prev) => clamp(prev + y * 40, -rowLimit, rowLimit));
    }
  }
  useArrowMotion(graph, Boolean(s.edit || s.focus.length), navigate);
  return (
    <div
      className={rows.length > 1 ? "universe stacking" : "universe"}
      ref={el}
      tabIndex={0}
      aria-label={
        graph
          ? "Thematic graph. Drag or use arrow keys to rotate."
          : "Publication timeline. Use arrow keys to pan."
      }
      onWheel={(e) => {
        if (graph) {
          change(zoom * Math.exp(-e.deltaY * 0.002));
          return;
        }
        const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? h : 1;
        if (!e.ctrlKey && !e.metaKey) {
          if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
            move(center - start + ((e.deltaX || e.deltaY) * unit) / step);
            return;
          }
          if (list.current?.contains(e.target as Node)) return;
          if (e.altKey && rows.length > 1) {
            slide(scroll + e.deltaY * unit);
            return;
          }
        }
        const rect = e.currentTarget.getBoundingClientRect();
        const anchor = (e.clientX - rect.left) / rect.width - 0.5;
        change(zoom * Math.exp(-e.deltaY * unit * 0.002), anchor);
      }}
      onClickCapture={(e) => {
        if (dragged.current && e.detail) {
          e.stopPropagation();
          dragged.current = false;
        }
      }}
      onPointerDown={(e) => {
        dragged.current = false;
        const hit = e.target as HTMLElement;
        if (
          hit.closest(".tools,.overview,.key") ||
          (hit.closest(".outlook-list") &&
            (e.pointerType !== "mouse" || !hit.closest(".destination")))
        )
          return;
        dragStart.current.copy(orientation);
        drag.current = [
          e.clientX,
          e.clientY,
          graph ? pan : center - start,
          graph ? vertical : scroll,
          scrollY,
        ];
      }}
      onPointerMove={(e) => {
        if (!drag.current.length || !e.buttons) return;
        const [x, y, a, b] = drag.current;
        if (Math.hypot(e.clientX - x, e.clientY - y) > 4)
          dragged.current = true;
        if (graph) {
          if (!dragged.current) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          orbit(
            dragStart.current,
            ((e.clientX - x) * 2 * Math.PI) / w,
            ((e.clientY - y) * 2 * Math.PI) / h,
          );
          return;
        }
        if (outlook && Math.abs(y - e.clientY) > Math.abs(x - e.clientX)) {
          if (!dragged.current) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          scrollOutlook(drag.current[4] + y - e.clientY);
          return;
        }
        move(a + (x - e.clientX) / step);
        if (rows.length > 1) slide(clamp(b + y - e.clientY, 0, stackLimit));
      }}
      onPointerUp={() => (drag.current = [])}
      onPointerCancel={() => (drag.current = [])}
    >
      <Canvas
        frameloop={reducedMotion.matches ? "demand" : "always"}
        orthographic
        camera={{ position: [0, 0, 700], near: 1, far: 1600 }}
        gl={{ antialias: true, alpha: false }}
        onCreated={({ gl }) => {
          gl.localClippingEnabled = true;
        }}
        dpr={[1, 1.7]}
      >
        <AdaptiveDpr />
        <Sky />
        <ambientLight intensity={0.23} />
        <directionalLight position={[-500, 490, 265]} intensity={4.1} />
        <directionalLight
          position={[500, -200, -350]}
          color="#89baff"
          intensity={1.15}
        />
        <Suspense fallback={null}>
          {graph ? (
            <>
              {g.anchors.map((a) => {
                const v = project(a);
                return (
                  <group key={a.t.id} position={[v.x, v.y, 0]} scale={zoom}>
                    <Nebula seed={a.z} color={a.t.color} />
                  </group>
                );
              })}
              {nodes
                .filter((n) => n.p === hover || n.p.id === s.focus.at(-1))
                .flatMap((n) =>
                  g.anchors
                    .filter((a) => n.p.themes?.includes(a.t.id))
                    .map((a) => {
                      const dest = project(a);
                      return (
                        <Line
                          key={n.p.id + a.t.id}
                          points={[
                            [n.x, n.y, n.z],
                            [dest.x, dest.y + Math.min(53, h * 0.08), dest.z],
                          ]}
                          color={a.t.color}
                          transparent
                          opacity={0.7}
                        />
                      );
                    }),
                )}
              <GraphStars nodes={nodes} open={show} />
              {nodes.map((n) => (
                <group key={n.p.id} position={[n.x, n.y, n.z]}>
                  <Star r={hover === n.p ? 5 : 1.9} color={n.color} />
                </group>
              ))}
              {edges.map(
                ({ e, a, b }) =>
                  a &&
                  b && (
                    <Edge
                      key={e.id}
                      a={a}
                      b={b}
                      concept={e.relation === "conceptual similarity"}
                    />
                  ),
              )}
            </>
          ) : (
            <>
              <Line
                points={[
                  [-w / 2, singlePosition, -95],
                  [Math.min(lastX, w / 2), singlePosition, -95],
                ]}
                visible={rows.length === 1}
                color="#536887"
                transparent
                opacity={0.65}
              />
              {points.map(({ x, y, r, p, year, j }) => (
                <group key={year + "-" + j} position={[x, y, 0]}>
                  {p.length > 0 && (
                    <Planet
                      r={r}
                      clip={rows.length > 1 ? stackClip : null}
                      index={year}
                      level={Math.min(1, p.length / 8)}
                    />
                  )}
                  {p
                    .filter((t) => t.landmark)
                    .map((t, i) => (
                      <group key={t.id} position={[(i - 0.5) * 23, r + 19, 10]}>
                        <Star
                          r={4.8}
                          clip={rows.length > 1 ? stackClip : null}
                        />
                      </group>
                    ))}
                </group>
              ))}
              {destinations.map(({ target, y, r, sources, inView }, i) => (
                <group key={target.id}>
                  {inView && (
                    <group position={[columnX, y, 0]}>
                      <Planet dark index={i} r={r} />
                    </group>
                  )}
                  {sources.map((src, k) => {
                    const selected = active?.target === target;
                    if (src.x - src.r > w / 2) return null;
                    const earlier = src.year > 0 && src.year < last;
                    const from = Math.max(
                      -w / 2 - 12,
                      src.x + src.r * (earlier ? 0.63 : 1),
                    );
                    const side = y < src.y ? -1 : 1;
                    const lane = selected ? k * 13 : 0;
                    const clearance = Math.min(step * 0.36, 72) + 22;
                    const bypass = earlier
                      ? src.y +
                        (side > 0
                          ? clearance + lane
                          : -Math.max(clearance, Math.min(148, h * 0.25)) -
                            lane)
                      : undefined;
                    if (from >= columnX - r) return null;
                    return (
                      <Flight
                        key={k}
                        start={[
                          from,
                          earlier
                            ? src.x + src.r < -w / 2
                              ? bypass!
                              : src.y + side * src.r * 0.78
                            : src.y,
                        ]}
                        bypass={bypass}
                        viaX={lastX}
                        end={[columnX - r, y]}
                        phase={i * 0.36}
                        emphasis={
                          selected ? "active" : active ? "muted" : "normal"
                        }
                        offscreen={!inView}
                        kind={target.kind}
                        secondary={k > 0}
                      />
                    );
                  })}
                </group>
              ))}
            </>
          )}
        </Suspense>
        <EffectComposer multisampling={2}>
          <Bloom
            luminanceThreshold={1.05}
            intensity={1.05}
            mipmapBlur
            radius={0.6}
          />
        </EffectComposer>
      </Canvas>
      {!graph && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            pointerEvents: "none",
            clipPath:
              rows.length > 1 ? `inset(${h / 2 - stackHalf}px 0)` : undefined,
          }}
        >
          {rows.map((theme, j) => {
            const y = rowY(j);
            if (rows.length > 1 && Math.abs(y) > stackHalf + gap / 2)
              return null;
            return (
              <div
                className={rows.length > 1 ? "axis" : "axis single"}
                key={j}
                style={{ top: h / 2 - y }}
              >
                {theme && (
                  <b
                    style={{ color: d.by.get(theme)?.color, top: -gap * 0.45 }}
                  >
                    {d.by.get(theme)?.title}
                  </b>
                )}
              </div>
            );
          })}
          {points.map(({ x, y, year, p, r, j, theme }) => {
            const empty = !p.length;
            return (
              <div
                className={rows.length > 1 ? "point stacked" : "point"}
                key={year + "-" + j}
                style={pos(x, y)}
              >
                <button
                  className={
                    "planet " +
                    (empty ? "empty" : "") +
                    (s.ids && !empty ? " match" : "") +
                    (connected(year, y) ? " connected" : "")
                  }
                  tabIndex={
                    rows.length > 1 && Math.abs(y) > stackHalf + r ? -1 : 0
                  }
                  style={{
                    pointerEvents: "auto",
                    width: r * 2 + 8,
                    height: r * 2 + 8,
                  }}
                  onClick={() => inspect("@" + year + "|" + theme)}
                  aria-label={String(year)}
                >
                  <span
                    style={{
                      width: step - 6,
                      fontSize: step < 90 ? 13 : undefined,
                      top:
                        "calc(50% + " +
                        (rows.length > 1
                          ? r + 5
                          : Math.max(r + 12, Math.min(85, step * 0.37 + 15))) +
                        "px)",
                    }}
                  >
                    {year}
                    <small
                      style={{
                        fontSize: step < 90 ? 9 : undefined,
                        whiteSpace: "normal",
                      }}
                    >
                      {empty
                        ? d.all.some((t) => t.year === year)
                          ? "No matches"
                          : ""
                        : p.length + " paper" + (p.length === 1 ? "" : "s")}
                    </small>
                  </span>
                </button>
                {p
                  .filter((t) => t.landmark)
                  .map((t, i) => (
                    <button
                      key={t.id}
                      className="starhit"
                      style={{
                        pointerEvents: "auto",
                        left: (i - 0.5) * 23,
                        top: -r - 19,
                      }}
                      title={t.title}
                      aria-label={t.title}
                      onClick={() => show(t)}
                    />
                  ))}
              </div>
            );
          })}
        </div>
      )}
      {showReview && (
        <button
          className="review-marker"
          style={pos(markerX, markerY)}
          title="Go to review projections"
          onClick={() => reveal("projection")}
        >
          Review
        </button>
      )}
      {hasTopics && (
        <div
          className="outlook-list"
          ref={list}
          aria-label="Open problems and future research"
          role="region"
          aria-hidden={!outlook}
          tabIndex={outlook ? 0 : -1}
          style={{
            left: w / 2 + columnX - destinationR,
            top: 0,
            width: listWidth,
            height: h,
            paddingTop: insetTop,
            paddingBottom: insetBottom,
          }}
          onScroll={(e) => setOffset(e.currentTarget.scrollTop)}
        >
          {destinations.map(({ target, r, sources, review, inView }) => (
            <button
              className={
                active?.target === target ? "destination traced" : "destination"
              }
              key={target.id}
              aria-label={target.title}
              tabIndex={inView ? 0 : -1}
              onMouseEnter={() => setTopic(target.id)}
              onMouseLeave={() => setTopic(undefined)}
              onFocus={() => setTopic(target.id)}
              onBlur={() => setTopic(undefined)}
              onClick={() => inspect(target.id)}
              aria-hidden={!inView}
              style={{ height: rowH, paddingLeft: 2 * r + (mobile ? 8 : 15) }}
            >
              <small>
                {target.kind === "problem"
                  ? "Open problem"
                  : target.kind === "direction"
                    ? "Author direction"
                    : "Review projection"}
                {!review &&
                  sources.length > 0 &&
                  " · " +
                    (active?.target === target
                      ? [...new Set(sources.map((v) => v.year))]
                          .reverse()
                          .join(", ")
                      : sources[0].year)}
              </small>
              {target.title}
            </button>
          ))}
        </div>
      )}
      {graph &&
        g.anchors.map((a) => {
          const v = project(a);
          return (
            <button
              key={v.t.id}
              className="cloudlabel"
              style={{
                ...pos(v.x, v.y + Math.min(53, h * 0.08)),
                maxWidth: Math.min(155, Math.max(82, v.labelWidth * zoom)),
                color: v.t.color,
                opacity: hover && !hover.themes?.includes(a.t.id) ? 0.35 : 1,
              }}
              onClick={() => show(v.t)}
            >
              {v.t.title}
            </button>
          );
        })}
      {graph &&
        nodes.map((n) => (
          <button
            key={n.p.id}
            aria-label={n.p.title}
            className="starhit"
            style={{ ...pos(n.x, n.y), zIndex: Math.round(n.z + 431) }}
            onMouseEnter={() => tip(n.p)}
            onFocus={() => tip(n.p)}
            onBlur={() => tip(undefined)}
            onMouseLeave={() => tip(undefined)}
            onClick={() => show(n.p)}
          />
        ))}
      {graph && hover && (
        <div className="tooltip">
          {hover.year} · {hover.title}
        </div>
      )}
      <div className="tools">
        {!graph && (
          <>
            <button title="Earlier years" onClick={() => navigate(-1, 0)}>
              <ChevronLeft />
            </button>
            <button
              title="Later years and outlook"
              onClick={() => navigate(1, 0)}
            >
              <ChevronRight />
            </button>
            <button title="Move up" onClick={() => navigate(0, -1)}>
              <ChevronUp />
            </button>
            <button title="Move down" onClick={() => navigate(0, 1)}>
              <ChevronDown />
            </button>
            <i />
          </>
        )}
        <button title="Zoom out" onClick={() => change(zoom / 1.2)}>
          <Minus />
        </button>
        <button title="Zoom in" onClick={() => change(zoom * 1.2)}>
          <Plus />
        </button>
        <button title="Reset camera" onClick={home}>
          <Maximize />
        </button>
        {graph && (
          <>
            <i />
            <button
              title="Reset view"
              onClick={() => {
                home();
                tip(undefined);
                setTopic(undefined);
                onResetView();
              }}
            >
              <RotateCcw /> Reset view
            </button>
          </>
        )}
      </div>
      <div className="key">
        {graph ? (
          <>
            <span>⟶ Methodological</span>
            <span>┄ Conceptual</span>
          </>
        ) : (
          <>
            <span>
              <Orbit />
              Publication year
            </span>
            <span>
              <Sparkles />
              Landmark paper
            </span>
            <button
              disabled={!extra.some((x) => x.kind === "problem")}
              onClick={() => reveal("problem")}
            >
              <Eclipse />
              Open problems
            </button>
            <button
              disabled={!extra.some((x) => x.kind === "direction")}
              onClick={() => reveal("direction")}
            >
              <Rocket />
              Author direction
            </button>
            <button
              disabled={!extra.some((x) => x.kind === "projection")}
              onClick={() => reveal("projection")}
            >
              <Navigation />
              Review projection
            </button>
          </>
        )}
      </div>
      {!graph && (
        <div
          className="overview"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            jumpToPointer(e);
          }}
          onPointerMove={(e) => {
            if (e.buttons) jumpToPointer(e);
          }}
        >
          {hist.map((year) => (
            <div key={year} title={String(year)}>
              <i
                style={{
                  height: Math.min(32, 3 + papersAt(year).length * 3),
                }}
              />
              {(year % 10 === 0 || year === d.max) && <small>{year}</small>}
            </div>
          ))}
          <b
            style={{
              display: center > last ? "none" : undefined,
              width: Math.min(100, (100 * visible) / hist.length) + "%",
              left:
                clamp(
                  (100 * (center - d.min + 0.5 - visible / 2)) / hist.length,
                  0,
                  Math.max(0, 100 - (100 * visible) / hist.length),
                ) + "%",
            }}
          />
        </div>
      )}
    </div>
  );
}
