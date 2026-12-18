import { Plane, Vector3 } from "three";

export const clamp = (x: number, a: number, b: number) =>
  Math.max(a, Math.min(b, x));

export function verticalClip(top: number, bottom: number) {
  return [
    new Plane(new Vector3(0, -1, 0), top),
    new Plane(new Vector3(0, 1, 0), -bottom),
  ];
}
