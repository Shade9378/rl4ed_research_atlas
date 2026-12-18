import { useEffect, useRef } from "react";
import { Line } from "@react-three/drei";
import * as d3 from "d3";
import * as T from "three";
import { type Data, type Row } from "../store";

export function layout(d: Data, w: number, h: number) {
  const themeSizes = d3.rollup(
    d.mapped.flatMap((p) => p.themes ?? []),
    (ids) => ids.length,
    (id) => id,
  );
  const themes = d.of("theme").filter((t) => themeSizes.has(t.id));
  const cols =
    Math.min(w < 550 ? 3 : 5, Math.ceil(Math.sqrt(themes.length * 1.6))) || 1;
  const rows = Math.ceil(themes.length / cols);
  const anchors = new Map(
    themes.map((t, i) => {
      const count = Math.min(cols, themes.length - Math.floor(i / cols) * cols);
      return [
        t.id,
        {
          t,
          labelWidth: (w * 0.88) / cols - 9,
          x: ((((i % cols) - (count - 1) / 2) * w) / cols) * 0.88,
          y: ((((rows - 1) / 2 - Math.floor(i / cols)) * h) / rows) * 0.83,
          z: Math.sin(i * 5) * Math.min(w * 0.25, h * 0.69),
        },
      ];
    }),
  );
  const nodes = d.mapped.map((p, i) => {
    const pts = (p.themes ?? [])
      .flatMap((id) => anchors.get(id) ?? [])
      .sort((a, b) => themeSizes.get(a.t.id)! - themeSizes.get(b.t.id)!);
    const dominant = pts.length > 1 ? pts[i % 2] : pts[0];
    const x = d3.mean(pts, (t) => t.x) || 0,
      y = d3.mean(pts, (t) => t.y) || 0;
    return {
      p,
      x,
      y,
      z: (dominant?.z ?? 0) * 0.8 + Math.sin(i * 72) * Math.min(95, h * 0.22),
      tx: dominant ? dominant.x * 0.76 + x * 0.24 : x,
      ty: dominant ? dominant.y * 0.76 + y * 0.24 : y,
      color: dominant?.t.color || "#c8ddff",
    };
  });
  d3.forceSimulation(nodes)
    .force("x", d3.forceX<(typeof nodes)[number]>((v) => v.tx).strength(0.38))
    .force("y", d3.forceY<(typeof nodes)[number]>((v) => v.ty).strength(0.38))
    .force("charge", d3.forceManyBody().strength(-32))
    .force("collision", d3.forceCollide(11))
    .stop()
    .tick(90);
  return { anchors: [...anchors.values()], nodes };
}
export type Point = { x: number; y: number; z: number };
export function GraphStars({
  nodes,
  open,
}: {
  nodes: (Point & { p: Row; color: string })[];
  open: (p: Row) => void;
}) {
  const mesh = useRef<T.InstancedMesh>(null!);
  useEffect(() => {
    nodes.forEach(({ x, y, z, color }, i) => {
      mesh.current.setMatrixAt(i, new T.Matrix4().makeTranslation(x, y, z));
      mesh.current.setColorAt(i, new T.Color(color).multiplyScalar(1.8));
    });
    mesh.current.instanceMatrix.needsUpdate = true;
    if (mesh.current.instanceColor)
      mesh.current.instanceColor.needsUpdate = true;
    mesh.current.computeBoundingSphere();
  }, [nodes]);
  return (
    <instancedMesh
      ref={mesh}
      args={[undefined, undefined, nodes.length]}
      onClick={(e) => {
        e.stopPropagation();
        if (e.delta < 5) open(nodes[e.instanceId!].p);
      }}
    >
      <sphereGeometry args={[3.2, 14, 12]} />
      <meshBasicMaterial />
    </instancedMesh>
  );
}
export function Edge({
  a,
  b,
  concept,
}: {
  a: Point;
  b: Point;
  concept: boolean;
}) {
  const start = new T.Vector3(a.x, a.y, a.z),
    end = new T.Vector3(b.x, b.y, b.z);
  const dir = end.clone().sub(start).normalize();
  return (
    <>
      <Line
        points={[start, end]}
        color={concept ? "#cd98ff" : "#9ce8ff"}
        lineWidth={1.5}
        dashed={concept}
        dashSize={4}
        gapSize={4}
      />
      {!concept && (
        <mesh
          position={end.clone().addScaledVector(dir, -10)}
          quaternion={new T.Quaternion().setFromUnitVectors(
            new T.Vector3(0, 1, 0),
            dir,
          )}
        >
          <coneGeometry args={[3.7, 10, 10]} />
          <meshBasicMaterial color="#b9f4ff" />
        </mesh>
      )}
    </>
  );
}
