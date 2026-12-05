import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, type MutableRefObject } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Environment, Lightformer, PerspectiveCamera, useGLTF } from "@react-three/drei";
import { AnimationMixer, Box3, Color, MathUtils, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, Object3D, Vector2, Vector3, type AnimationAction, type Material } from "three";
import { clone } from "three/examples/jsm/utils/SkeletonUtils.js";
import { LIMITS, clamp, wrapDegrees, type CharFinish, type LightId, type SceneState } from "../lib/scene.ts";

export type ViewportHandle = { exportPng(size: number, withBackground: boolean): Promise<Blob> };

/** 애니메이션 상태. 장면 기록(되돌리기)에는 넣지 않는다. clip 이 null 이면 기본 자세 */
export type AnimState = { clip: string | null; time: number; playing: boolean };
export type ClipInfo = { name: string; duration: number };

/** 클레이 빌더 결 토큰(material)과 같은 값. 원래 색과 무늬는 두고 성질만 바꾼다. */
const FINISH_PROPS = {
  clay: { roughness: 0.82, clearcoat: 0, transmission: 0 },
  gloss: { roughness: 0.28, clearcoat: 0.6, transmission: 0 },
  glass: { roughness: 0.06, clearcoat: 0, transmission: 0.9 },
} as const;

function applyFinish(root: Object3D, finish: CharFinish) {
  root.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    mesh.userData.origMaterial ??= mesh.material;
    const orig = mesh.userData.origMaterial as Material | Material[];
    if (finish === "original") {
      mesh.material = orig;
      return;
    }
    const f = FINISH_PROPS[finish];
    const convert = (m: Material) => {
      const src = m as MeshStandardMaterial;
      return new MeshPhysicalMaterial({
        color: src.color,
        map: src.map,
        vertexColors: src.vertexColors,
        side: src.side,
        roughness: f.roughness,
        metalness: 0,
        clearcoat: f.clearcoat,
        transmission: f.transmission,
        thickness: 0.4,
        ior: 1.45,
      });
    };
    mesh.material = Array.isArray(orig) ? orig.map(convert) : convert(orig);
  });
}

const deg = MathUtils.degToRad;

/** 모델을 복제해 긴 변 2.0 으로 줄이고 가운데로 옮긴다. */
function useNormalized(url: string) {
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
    return { obj: wrap, clips: gltf.animations };
  }, [gltf]);
}

type ModelProps = {
  url: string;
  state: SceneState;
  finish: CharFinish | null;
  anim: AnimState;
  onLoaded: (url: string) => void;
  onClips: (clips: ClipInfo[]) => void;
  onAnimTime: (t: number) => void;
};

function Model({ url, state, finish, anim, onLoaded, onClips, onAnimTime }: ModelProps) {
  const { obj, clips } = useNormalized(url);
  const mixer = useMemo(() => new AnimationMixer(obj), [obj]);
  const actionRef = useRef<{ name: string; action: AnimationAction } | null>(null);
  const animRef = useRef(anim);
  animRef.current = anim;
  const lastReport = useRef(0);
  useEffect(() => {
    onLoaded(url);
  }, [url, onLoaded]);
  useEffect(() => {
    onClips(clips.map((c) => ({ name: c.name, duration: c.duration })));
  }, [clips, onClips]);
  useEffect(() => {
    applyFinish(obj, finish ?? "original");
  }, [obj, finish]);
  useEffect(() => () => void mixer.stopAllAction(), [mixer]);

  useFrame((_, dt) => {
    const a = animRef.current;
    const cur = actionRef.current;
    if (!a.clip) {
      if (cur) {
        mixer.stopAllAction();
        actionRef.current = null;
      }
      return;
    }
    if (!cur || cur.name !== a.clip) {
      const clip = clips.find((c) => c.name === a.clip);
      if (!clip) return;
      mixer.stopAllAction();
      const action = mixer.clipAction(clip);
      action.play();
      action.time = a.time;
      actionRef.current = { name: a.clip, action };
    }
    const { action } = actionRef.current!;
    if (a.playing) {
      mixer.update(dt);
      const now = performance.now();
      if (now - lastReport.current > 60) {
        lastReport.current = now;
        onAnimTime(action.time);
      }
    } else {
      action.time = a.time;
      mixer.update(0);
    }
  });

  const r = state.rotation;
  return (
    <group position={[state.pan.x, state.pan.y, 0]}>
      <group rotation={[deg(r.x), deg(r.y), deg(r.z)]} rotation-order="YXZ">
        <primitive object={obj} />
      </group>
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
  /** 캐릭터일 때만 값이 있음. 아이콘은 null */
  finish?: CharFinish | null;
  anim?: AnimState;
  onClips?: (clips: ClipInfo[]) => void;
  onAnimTime?: (t: number) => void;
};

const NO_ANIM: AnimState = { clip: null, time: 0, playing: false };
const noop = () => undefined;

export default function Viewport({ state, url, handleRef, loadedRef, onChange, guide = true, interactive = true, finish = null, anim = NO_ANIM, onClips = noop, onAnimTime = noop }: Props) {
  const stage = useRef<HTMLDivElement>(null);
  const stateRef = useRef(state);
  stateRef.current = state;
  const onLoaded = useMemo(() => (u: string) => void (loadedRef.current = u), [loadedRef]);

  // 드래그 회전과 휠 확대. 휠은 passive 가 아니어야 해서 직접 붙인다.
  useEffect(() => {
    const el = stage.current;
    if (!el || !interactive) return;
    let drag: { x: number; y: number; pan: boolean } | null = null;
    let space = false;
    const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || t.tagName === "TEXTAREA" || (t.tagName === "INPUT" && (t as HTMLInputElement).type !== "range" && (t as HTMLInputElement).type !== "checkbox"));
    const keydown = (e: KeyboardEvent) => {
      if (e.code === "Space" && !typing(e.target) && !(e.target instanceof HTMLButtonElement)) {
        space = true;
        el.dataset.pan = "1";
        e.preventDefault();
      }
    };
    const keyup = (e: KeyboardEvent) => {
      if (e.code === "Space") {
        space = false;
        delete el.dataset.pan;
      }
    };
    const down = (e: PointerEvent) => {
      drag = { x: e.clientX, y: e.clientY, pan: e.button === 2 || space };
      el.setPointerCapture(e.pointerId);
    };
    const move = (e: PointerEvent) => {
      if (!drag) return;
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      const isPan = drag.pan;
      drag = { x: e.clientX, y: e.clientY, pan: isPan };
      const s = stateRef.current;
      if (isPan) {
        // 화면 한 픽셀이 월드에서 얼마인지: 세로 시야 기준
        const perPx = (2 * s.distance * Math.tan(deg(s.fov) / 2)) / Math.max(el.clientHeight, 1);
        const lim = LIMITS.pan;
        onChange({ pan: { x: Math.round(clamp(s.pan.x + dx * perPx, lim.min, lim.max) * 1000) / 1000, y: Math.round(clamp(s.pan.y - dy * perPx, lim.min, lim.max) * 1000) / 1000 } });
        return;
      }
      const r = s.rotation;
      onChange({ rotation: { ...r, y: Math.round(wrapDegrees(r.y + dx * 0.5)), x: Math.round(wrapDegrees(r.x + dy * 0.5)) } });
    };
    const up = () => (drag = null);
    const menu = (e: Event) => e.preventDefault();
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
    el.addEventListener("contextmenu", menu);
    window.addEventListener("keydown", keydown);
    window.addEventListener("keyup", keyup);
    return () => {
      el.removeEventListener("contextmenu", menu);
      window.removeEventListener("keydown", keydown);
      window.removeEventListener("keyup", keyup);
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
        <Suspense fallback={null}>{url && <Model key={url} url={url} state={state} finish={finish} anim={anim} onLoaded={onLoaded} onClips={onClips} onAnimTime={onAnimTime} />}</Suspense>
        <Exporter handle={handleRef} state={state} loadedRef={loadedRef} />
      </Canvas>
    </div>
  );
}
