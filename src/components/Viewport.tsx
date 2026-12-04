import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, type MutableRefObject } from "react";
import { Canvas, useThree } from "@react-three/fiber";
import { Environment, Lightformer, PerspectiveCamera, useGLTF } from "@react-three/drei";
import { Box3, Color, MathUtils, Object3D, Vector2, Vector3 } from "three";
import { clone } from "three/examples/jsm/utils/SkeletonUtils.js";
import { LIMITS, clamp, wrapDegrees, type LightId, type SceneState } from "../lib/scene.ts";

export type ViewportHandle = { exportPng(size: number, withBackground: boolean): Promise<Blob> };

const deg = MathUtils.degToRad;

/** 모델을 복제해 긴 변 2.0 으로 줄이고 가운데로 옮긴다. */
function useNormalized(url: string): Object3D {
  const gltf = useGLTF(url);
  return useMemo(() => {
    const root = clone(gltf.scene);
    const box = new Box3().setFromObject(root);
    const size = box.getSize(new Vector3());
    const center = box.getCenter(new Vector3());
    const s = 2 / Math.max(size.x, size.y, size.z, 1e-6);
    root.scale.multiplyScalar(s);
    root.position.sub(center.multiplyScalar(s));
    const wrap = new Object3D();
    wrap.add(root);
    return wrap;
  }, [gltf]);
}

function Model({ url, state, onLoaded }: { url: string; state: SceneState; onLoaded: (url: string) => void }) {
  const obj = useNormalized(url);
  useEffect(() => {
    onLoaded(url);
  }, [url, onLoaded]);
  const r = state.rotation;
  return (
    <group rotation={[deg(r.x), deg(r.y), deg(r.z)]} rotation-order="YXZ">
      <primitive object={obj} />
    </group>
  );
}

function Lights({ id }: { id: LightId }) {
  const cfg = {
    soft: { amb: 0.7, key: 1.6, fill: 0.7, rim: 0.6, env: 0.7 },
    studio: { amb: 0.35, key: 3.2, fill: 0.9, rim: 1.8, env: 0.7 },
    rim: { amb: 0.25, key: 0.8, fill: 0.2, rim: 4, env: 0.45 },
  }[id];
  return (
    <>
      <ambientLight intensity={cfg.amb} />
      <directionalLight position={[-3, 4, 5]} intensity={cfg.key} />
      <directionalLight position={[4, 1.5, 3]} intensity={cfg.fill} />
      <directionalLight position={[2, 3, -5]} intensity={cfg.rim} />
      <Environment resolution={64} environmentIntensity={cfg.env}>
        <Lightformer form="rect" intensity={2} position={[0, 3, 4]} scale={[6, 3, 1]} />
        <Lightformer form="rect" intensity={1} position={[-4, 1, -2]} scale={[3, 5, 1]} />
        <Lightformer form="rect" intensity={1} position={[4, 1, -2]} scale={[3, 5, 1]} />
      </Environment>
    </>
  );
}

function Exporter({ handle, state, loadedRef }: { handle: MutableRefObject<ViewportHandle | null>; state: SceneState; loadedRef: MutableRefObject<string> }) {
  const { gl, scene, camera } = useThree();
  const stateRef = useRef(state);
  stateRef.current = state;
  useLayoutEffect(() => {
    handle.current = {
      async exportPng(size, withBackground) {
        const cam = camera as import("three").PerspectiveCamera;
        const prev = { size: gl.getSize(new Vector2()), pr: gl.getPixelRatio(), aspect: cam.aspect, color: gl.getClearColor(new Color()), alpha: gl.getClearAlpha() };
        const bg = stateRef.current.background;
        gl.setPixelRatio(1);
        gl.setSize(size, size, false);
        cam.aspect = 1;
        cam.updateProjectionMatrix();
        if (withBackground && bg.mode === "solid") gl.setClearColor(new Color(bg.color), 1);
        else gl.setClearColor(0x000000, 0);
        gl.render(scene, cam);
        const blob = new Promise<Blob>((ok, fail) => gl.domElement.toBlob((b) => (b ? ok(b) : fail(new Error("PNG 를 만들지 못했어요"))), "image/png"));
        gl.setPixelRatio(prev.pr);
        gl.setSize(prev.size.x, prev.size.y, false);
        cam.aspect = prev.aspect;
        cam.updateProjectionMatrix();
        gl.setClearColor(prev.color, prev.alpha);
        return blob;
      },
    };
    return () => {
      handle.current = null;
    };
  }, [gl, scene, camera, handle, loadedRef]);
  return null;
}

type Props = {
  state: SceneState;
  url: string | undefined;
  handleRef: MutableRefObject<ViewportHandle | null>;
  loadedRef: MutableRefObject<string>;
  onChange: (patch: Partial<SceneState>) => void;
  guide?: boolean;
  interactive?: boolean;
};

export default function Viewport({ state, url, handleRef, loadedRef, onChange, guide = true, interactive = true }: Props) {
  const stage = useRef<HTMLDivElement>(null);
  const stateRef = useRef(state);
  stateRef.current = state;
  const onLoaded = useMemo(() => (u: string) => void (loadedRef.current = u), [loadedRef]);

  // 드래그 회전과 휠 확대. 휠은 passive 가 아니어야 해서 직접 붙인다.
  useEffect(() => {
    const el = stage.current;
    if (!el || !interactive) return;
    let drag: { x: number; y: number } | null = null;
    const down = (e: PointerEvent) => {
      drag = { x: e.clientX, y: e.clientY };
      el.setPointerCapture(e.pointerId);
    };
    const move = (e: PointerEvent) => {
      if (!drag) return;
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      drag = { x: e.clientX, y: e.clientY };
      const r = stateRef.current.rotation;
      onChange({ rotation: { ...r, y: Math.round(wrapDegrees(r.y + dx * 0.5)), x: Math.round(wrapDegrees(r.x + dy * 0.5)) } });
    };
    const up = () => (drag = null);
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const d = stateRef.current.distance * Math.exp(e.deltaY * 0.001);
      onChange({ distance: Math.round(clamp(d, LIMITS.distance.min, LIMITS.distance.max) * 100) / 100 });
    };
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    el.addEventListener("wheel", wheel, { passive: false });
    return () => {
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      el.removeEventListener("wheel", wheel);
    };
  }, [onChange, interactive]);

  return (
    <div className="stage" ref={stage} data-testid="stage" style={interactive ? undefined : { background: "none", width: "100%", height: "100%" }}>
      {guide && (
        <div className="frame-guide" style={state.background.mode === "solid" ? { background: state.background.color } : undefined}>
          <span>내보내기 영역</span>
        </div>
      )}
      <Canvas gl={{ alpha: true, antialias: true, preserveDrawingBuffer: true }} dpr={[1, 2]} onCreated={({ gl }) => gl.setClearColor(0x000000, 0)}>
        <PerspectiveCamera makeDefault fov={state.fov} position={[0, 0, state.distance]} near={0.1} far={100} />
        <Lights id={state.light} />
        <Suspense fallback={null}>{url && <Model key={url} url={url} state={state} onLoaded={onLoaded} />}</Suspense>
        <Exporter handle={handleRef} state={state} loadedRef={loadedRef} />
      </Canvas>
    </div>
  );
}
