import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Line, useGLTF, Clone } from "@react-three/drei";
import * as T from "three";

import { Star } from "./space";
export function Flight({
  start,
  end,
  kind,
  phase,
  bypass,
  viaX,
  secondary = false,
  offscreen = false,
  emphasis,
}: {
  start: [number, number];
  end: [number, number];
  kind: string;
  phase: number;
  bypass?: number;
  viaX: number;
  secondary?: boolean;
  offscreen?: boolean;
  emphasis: "active" | "muted" | "normal";
}) {
  const [x, y] = start,
    [tx, ty] = end;
  const curve = useMemo(
    () =>
      bypass !== undefined
        ? new T.CatmullRomCurve3([
            new T.Vector3(x, y, 0),
            new T.Vector3(x + (viaX - x) * 0.48, bypass, 0),
            new T.Vector3(viaX, bypass, 0),
            new T.Vector3(viaX + (tx - viaX) * 0.47, (ty + bypass) * 0.5, 0),
            new T.Vector3(tx, ty, 0),
          ])
        : new T.CubicBezierCurve3(
            new T.Vector3(x, y, 0),
            new T.Vector3(x + (tx - x) * 0.4, y, 0),
            new T.Vector3(tx - (tx - x) * 0.38, ty, 0),
            new T.Vector3(tx, ty, 0),
          ),
    [x, y, tx, ty, bypass, viaX],
  );
  const active = emphasis === "active";
  const muted = emphasis === "muted";
  const opacity = muted ? 0.035 : active ? 1 : 0.74;
  const path = useMemo(() => curve.getPoints(64), [curve]);
  const color = active
    ? "#ffda8b"
    : kind === "projection"
      ? "#efbf79"
      : kind === "direction"
        ? "#7cdbff"
        : "#bfcbed";
  return (
    <>
      <Line
        points={path}
        lineWidth={active ? 2.6 : 1}
        renderOrder={active ? 2 : 0}
        depthWrite={false}
        position-z={-70}
        color={color}
        dashed={kind === "projection"}
        dashSize={5}
        gapSize={4}
        transparent
        opacity={opacity}
      />
      {!secondary && !offscreen && !muted && (
        <Ship curve={curve} kind={kind} phase={phase} />
      )}
    </>
  );
}
function Ship({
  curve,
  kind,
  phase,
}: {
  curve: T.Curve<T.Vector3>;
  kind: string;
  phase: number;
}) {
  const probe = kind === "projection";
  const { scene } = useGLTF(
    import.meta.env.BASE_URL + (probe ? "juno.glb" : "shuttle.glb"),
    false,
  );
  const ref = useRef<T.Group>(null);
  const length = curve.getLength();
  const size = Math.min(probe ? 29 : 26, length / 8);
  const tint = probe ? "#ff9833" : "#66dfff";
  useFrame(({ clock }) => {
    const t = (clock.elapsedTime / 12 + phase) % 1;
    const u = 0.07 + 0.86 * t;
    const tangent = curve.getTangentAt(u);
    const g = ref.current!;
    g.position.copy(curve.getPointAt(u));
    g.position.z = 30;
    g.rotation.z = Math.atan2(tangent.y, tangent.x);
    g.rotation.x = 0.1 * Math.sin(t * Math.PI * 2 + phase);
    g.scale.setScalar(size * Math.min(1, 12 * t, 12 * (1 - t)));
  });
  return (
    <group ref={ref} rotation-order="ZXY">
      <group
        rotation={probe ? [1.12, 0, -0.64, "ZXY"] : [-0.57, 0.18, 0, "YXZ"]}
        scale={probe ? 0.11 : 1 / 735}
      >
        <Clone object={scene} />
      </group>
      <group position-x={probe ? -0.21 : -0.87} scale={[1.65, 0.76, 1]}>
        <Star color={tint} r={0.062} />
      </group>
    </group>
  );
}
