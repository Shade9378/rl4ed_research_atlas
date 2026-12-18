import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { useTexture } from "@react-three/drei";
import * as T from "three";

const uvVertex = `varying vec2 v; void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`;
const noise = `
float hash(vec2 p){
 vec3 p3=fract(vec3(p.xyx)*.1031);
 p3+=dot(p3,p3.yzx+33.33);
 return fract((p3.x+p3.y)*p3.z);
}
float noise(vec2 p){
 vec2 i=floor(p),u=fract(p); u=u*u*(3.-2.*u);
 return mix(mix(hash(i),hash(i+vec2(1,0)),u.x),mix(hash(i+vec2(0,1)),hash(i+1.),u.x),u.y);
}
float fbm(vec2 p){
 float f=0.,a=.47;
 for(int i=0;i<9;i++){
 f+=a*noise(p);p=mat2(1.63,1.2,-1.2,1.63)*p+8.16;a*=.55;
 }
 return f;
}`;
const sky = `varying vec2 v;
${noise}
void main(){
 vec2 p=v*vec2(3.6,2.5);
 float n=fbm(p*2.);
 float d=fbm(p*3.+4.*n);
 float cloud=fbm(p*7.+vec2(3.*d,2.*n));
 float y=v.y-.34*v.x-.26+.13*sin(p.x*2.)+.46*(n-.5);
 float band=exp(-abs(y)*6.);
 float w=pow(max(.0,d*.68+cloud*.62-.33),2.)*band;
 vec3 c=vec3(.002,.004,.011);
 vec3 dust=mix(vec3(.045,.135,.33),vec3(.22,.106,.24),smoothstep(.3,.8,n));
 c+=dust*w*(.7+cloud*cloud*5.);
 c+=vec3(.16,.22,.27)*pow(cloud,4.)*band;
 c+=vec3(.015,.023,.064)*n*n;
 c*=.48+.52*sin(v.y*3.14);
 gl_FragColor=vec4(c,1.);
}`;
export function Sky() {
  const { gl, size } = useThree();
  const target = useMemo(() => {
    const rt = new T.WebGLRenderTarget(2048, 1280, { type: T.HalfFloatType });
    const s = new T.Scene(),
      m = new T.Mesh(
        new T.PlaneGeometry(2, 2),
        new T.ShaderMaterial({ vertexShader: uvVertex, fragmentShader: sky }),
      );
    s.add(m);
    gl.setRenderTarget(rt);
    gl.render(s, new T.OrthographicCamera(-1, 1, 1, -1, 0, 2));
    gl.setRenderTarget(null);
    m.geometry.dispose();
    m.material.dispose();
    return rt;
  }, [gl]);
  useEffect(() => () => target.dispose(), [target]);
  const stars = useMemo(() => {
    let seed = 468;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const pos = [],
      colors = [];
    for (let i = 0; i < 11500; i++) {
      const x = rand() - 0.5,
        y = rand() - 0.5;
      pos.push(x, y, rand());
      const a = 0.015 + Math.pow(rand(), 7) * 1.45;
      colors.push(a * (0.53 + rand() * 0.6), a * 0.86, a * (0.68 + rand()));
    }
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
    g.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
    return g;
  }, []);
  return (
    <>
      <mesh position-z={-500}>
        <planeGeometry args={[size.width, size.height]} />
        <meshBasicMaterial map={target.texture} />
      </mesh>
      <points
        geometry={stars}
        scale={[size.width, size.height, 1]}
        position-z={-490}
      >
        <shaderMaterial
          vertexColors
          transparent
          depthWrite={false}
          blending={T.AdditiveBlending}
          vertexShader={`varying vec3 c;void main(){c=color;gl_PointSize=1.+3.5*pow(position.z,10.);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`}
          fragmentShader={`varying vec3 c;void main(){float r=length(gl_PointCoord-.5);gl_FragColor=vec4(c,exp(-r*r*15.));}`}
        />
      </points>
    </>
  );
}
const layerVertex = `
#include <clipping_planes_pars_vertex>
varying vec3 N;
varying vec2 v;
varying float rad;
void main(){
  N=normalize(normalMatrix*normal);
  v=uv;
  rad=length(position.xy);
  vec4 mvPosition=modelViewMatrix*vec4(position,1.);
  gl_Position=projectionMatrix*mvPosition;
  #include <clipping_planes_vertex>
}`;
const clipPars = `#include <clipping_planes_pars_fragment>
`;
const clipFragment = `
  #include <clipping_planes_fragment>
`;
const rim = `${clipPars}varying vec3 N;uniform vec3 tint;uniform bool outside;
void main(){${clipFragment}
 vec3 n=normalize(N);
 float l=clamp(dot(n,normalize(vec3(-.75,.64,.1)))+.23,.04,1.);
 float s=outside?pow(1.-abs(n.z),8.):pow(1.-abs(n.z),2.8);
 gl_FragColor=vec4(tint*1.65+vec3(.12),s*l);
}`;
export function Planet({
  r,
  index,
  dark = false,
  level = 1,
  clip = null,
}: {
  r: number;
  index: number;
  dark?: boolean;
  level?: number;
  clip?: T.Plane[] | null;
}) {
  const i = Math.abs(index),
    type = [1, 0, 2, 3, 1, 0, 2, 3][i % 8];
  const color = dark
    ? "#596786"
    : [
        "#57afe7",
        "#ec956b",
        "#e6bd88",
        "#887ada",
        "#5ddbd4",
        "#db7655",
        "#7eaeff",
        "#d4a1e4",
      ][i % 8];
  const [map, normal] = useTexture([
    import.meta.env.BASE_URL + "t" + type + ".webp",
    import.meta.env.BASE_URL + "n" + type + ".webp",
  ]);
  const ref = useRef<T.Mesh>(null);
  useFrame((_, dt) => {
    if (ref.current) ref.current.rotation.y += dt * 0.025;
  });
  const seg = r > 45 ? 96 : r > 15 ? 48 : 24;
  const tint = new T.Color(color);
  return (
    <group
      scale={r}
      rotation-z={type === 2 ? (i % 8 === 2 ? 0.26 : -0.45) : -0.19}
    >
      <mesh ref={ref} rotation-y={i % 6}>
        <sphereGeometry args={[1, seg, seg]} />
        <meshStandardMaterial
          clippingPlanes={clip}
          map={map}
          color={tint.clone().multiplyScalar(dark ? 0.09 : 0.65 + level * 0.72)}
          normalMap={normal}
          normalScale={new T.Vector2(0.38, 0.38)}
          roughness={0.77}
        />
      </mesh>
      {[false, true].map((outside) => (
        <mesh key={String(outside)} scale={outside ? 1.038 : 1.003}>
          <sphereGeometry args={[1, seg, seg]} />
          <shaderMaterial
            clipping
            clippingPlanes={clip}
            vertexShader={layerVertex}
            fragmentShader={rim}
            transparent
            depthWrite={false}
            side={outside ? T.BackSide : T.FrontSide}
            blending={T.AdditiveBlending}
            uniforms={{ tint: { value: tint }, outside: { value: outside } }}
          />
        </mesh>
      ))}
      {!dark && type === 2 && r > 22 && (
        <mesh rotation-x={1.31}>
          <ringGeometry args={[1.19, 1.66, 160]} />
          <shaderMaterial
            transparent
            side={T.DoubleSide}
            uniforms={{ tint: { value: tint } }}
            clipping
            clippingPlanes={clip}
            vertexShader={layerVertex}
            fragmentShader={`${clipPars}uniform vec3 tint;varying float rad;void main(){${clipFragment}float a=.42+.13*sin(rad*217.)+.22*cos(rad*48.);if(rad>1.49&&rad<1.53)a*=.12;gl_FragColor=vec4(tint,a);}`}
          />
        </mesh>
      )}
    </group>
  );
}
const glow = `${clipPars}varying vec2 v;uniform vec3 tint;uniform float time;
void main(){${clipFragment}vec2 p=2.*v-1.;float d=length(p);float g=exp(-6.*d)*1.8+exp(-17.*d)*5.;
g+=exp(-abs(p.x*p.y)*280.)*pow(max(0.,1.-d),3.)*(.85+.15*sin(time*2.));
gl_FragColor=vec4(tint*g,1.);}`;
export function Star({
  color = "#ffd58d",
  r = 5,
  clip = null,
}: {
  color?: string;
  r?: number;
  clip?: T.Plane[] | null;
}) {
  const time = useMemo(() => ({ value: 0 }), []);
  useFrame(({ clock }) => (time.value = clock.elapsedTime));
  return (
    <>
      <mesh>
        <sphereGeometry args={[r, 20, 16]} />
        <shaderMaterial
          clipping
          clippingPlanes={clip}
          vertexShader={layerVertex}
          uniforms={{ time }}
          fragmentShader={`${clipPars}varying vec2 v;uniform float time;${noise}
 void main(){${clipFragment}gl_FragColor=vec4(vec3(4.,2.9,1.4)*(.45+noise(35.*v+.2*time)),1.);}`}
        />
      </mesh>
      <mesh scale={r * 15}>
        <planeGeometry />
        <shaderMaterial
          transparent
          depthWrite={false}
          blending={T.AdditiveBlending}
          uniforms={{ time, tint: { value: new T.Color(color) } }}
          clipping
          clippingPlanes={clip}
          vertexShader={layerVertex}
          fragmentShader={glow}
        />
      </mesh>
    </>
  );
}
export function Nebula({ color, seed }: { color: string; seed: number }) {
  return (
    <mesh position-z={-150}>
      <planeGeometry args={[380, 290]} />
      <shaderMaterial
        transparent
        depthWrite={false}
        blending={T.AdditiveBlending}
        uniforms={{
          seed: { value: seed },
          tint: { value: new T.Color(color) },
        }}
        vertexShader={uvVertex}
        fragmentShader={`varying vec2 v;uniform vec3 tint;uniform float seed;${noise}
 void main(){vec2 p=v*5.+seed;float a=fbm(p+2.*fbm(p));float b=fbm(2.*p+3.*a);float r=length(2.*v-1.);gl_FragColor=vec4(tint,0.55*pow(max(.0,a+b-.6),2.)*max(0.,1.-r));}`}
      />
    </mesh>
  );
}
