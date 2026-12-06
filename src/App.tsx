import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { applyActions, type Action } from "./lib/actions.ts";
import { loadAssets, type Asset } from "./lib/assets.ts";
import { zipSync } from "fflate";
import { DEFAULT_STATE, PRESETS, exportFileName, type ExportSize, type PresetId, type Rotation, type SceneState } from "./lib/scene.ts";
import { canRedo, canUndo, endGroup, groupKeyOf, initHistory, pushHistory, redo, undo } from "./lib/history.ts";
import { ViewGizmo } from "./components/ViewGizmo.tsx";
import type { FaceId } from "./lib/face.ts";
import AiPanel from "./components/AiPanel.tsx";
import LeftPanel from "./components/LeftPanel.tsx";
import Properties from "./components/Properties.tsx";
import Viewport, { type AnimState, type ClipInfo, type ViewportHandle } from "./components/Viewport.tsx";

const rafs = (n: number) => new Promise<void>((ok) => (function t(i: number) { i <= 0 ? ok() : requestAnimationFrame(() => t(i - 1)); })(n));

function readHash(): Partial<SceneState> {
  try {
    const m = /#s=(.+)$/.exec(location.hash);
    return m ? (JSON.parse(decodeURIComponent(atob(m[1]))) as Partial<SceneState>) : {};
  } catch {
    return {};
  }
}

export default function App() {
  const params = new URLSearchParams(location.search);
  const thumbId = params.get("thumb");
  const [assets, setAssets] = useState<Asset[]>([]);
  const [hist, setHist] = useState(() => initHistory<SceneState>({ ...DEFAULT_STATE, ...readHash(), ...(thumbId ? { assetId: thumbId } : {}) }));
  const state = hist.present;
  const [clips, setClips] = useState<ClipInfo[]>([]);
  const [faces, setFaces] = useState<FaceId[]>([]);
  const [tween, setTween] = useState<Rotation | null>(null);
  const [anim, setAnim] = useState<AnimState>({ clip: null, time: 0, playing: false });
  const [checked, setChecked] = useState<string[]>([]);
  const [angles, setAngles] = useState<PresetId[]>(["front"]);
  const [override, setOverride] = useState<{ assetId: string; rotation: Rotation } | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [tab, setTab] = useState<"props" | "ai">("props");
  const [size, setSize] = useState<ExportSize>(1024);
  const [withBg, setWithBg] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const handleRef = useRef<ViewportHandle | null>(null);
  const loadedRef = useRef("");

  useEffect(() => {
    void loadAssets().then(setAssets);
  }, []);
  // 되돌리기 묶음: 포인터를 떼거나 키를 놓거나 입력칸을 벗어나면 끝. 휠처럼 뗄 일이 없는 것은 잠시 멈추면 끝.
  const pointerDown = useRef(false);
  const idle = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const onChange = useCallback((patch: Partial<SceneState>) => {
    setHist((h) => pushHistory(h, { ...h.present, ...patch }, groupKeyOf(patch)));
    clearTimeout(idle.current);
    idle.current = setTimeout(() => !pointerDown.current && setHist(endGroup), 500);
  }, []);
  useEffect(() => {
    const down = () => (pointerDown.current = true);
    const end = () => {
      pointerDown.current = false;
      setHist(endGroup);
    };
    const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || t.tagName === "TEXTAREA" || (t.tagName === "INPUT" && !["range", "checkbox"].includes((t as HTMLInputElement).type)));
    const key = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || typing(e.target)) return;
      const k = e.key.toLowerCase();
      if (k === "z" || k === "y") {
        e.preventDefault();
        setHist((h) => (k === "y" || e.shiftKey ? redo(h) : undo(h)));
      }
    };
    window.addEventListener("pointerdown", down);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
    window.addEventListener("keyup", end);
    window.addEventListener("focusout", end);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("pointerdown", down);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      window.removeEventListener("keyup", end);
      window.removeEventListener("focusout", end);
      window.removeEventListener("keydown", key);
    };
  }, []);

  // 자산이 바뀌면 애니메이션은 처음으로. 클립 목록은 모델을 불러온 뒤 뷰포트가 알려 준다.
  useEffect(() => {
    setClips([]);
    setFaces([]);
    setAnim({ clip: null, time: 0, playing: false });
  }, [state.assetId]);
  const onAnimTime = useCallback((t: number) => setAnim((a) => (a.playing ? { ...a, time: t } : a)), []);
  const onAnim = useCallback((patch: Partial<AnimState>) => setAnim((a) => ({ ...a, ...patch })), []);

  const viewState = override ? { ...state, ...override } : tween ? { ...state, rotation: tween } : state;
  const asset = assets.find((a) => a.id === state.assetId);
  const viewAsset = assets.find((a) => a.id === viewState.assetId);
  const url = viewAsset ? (viewAsset.files[state.finish] ?? viewAsset.files.clay) : undefined;
  const charFinish = viewAsset?.kind === "character" ? state.charFinish : null;
  const fileName = exportFileName(state.assetId, state.rotation);
  const flash = (t: string) => {
    setToast(t);
    setTimeout(() => setToast(null), 2500);
  };

  const doExport = useCallback(
    async (px: number, name: string, withBackground: boolean) => {
      setBusy(true);
      try {
        for (let i = 0; i < 100 && (!url || loadedRef.current !== url); i++) await new Promise((r) => setTimeout(r, 100));
        if (loadedRef.current !== url) throw new Error("모델을 불러오지 못함");
        await rafs(3);
        const blob = await handleRef.current!.exportPng(px, withBackground);
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 4000);
        flash(`${name} 저장 (${px}px)`);
      } catch (e) {
        flash(e instanceof Error ? e.message : String(e));
      } finally {
        setBusy(false);
      }
    },
    [url],
  );

  // AI 동작은 상태에 적용하고, 내보내기는 그 장면이 그려진 뒤에 돌린다.
  const [pending, setPending] = useState<{ sizes: ExportSize[]; name: string } | null>(null);
  const onApply = (actions: Action[]) => {
    const r = applyActions(state, actions);
    setHist((h) => pushHistory(endGroup(h), r.state));
    if (r.exports.length) setPending({ sizes: r.exports, name: exportFileName(r.state.assetId, r.state.rotation) });
  };
  useEffect(() => {
    if (!pending || !url) return;
    const p = pending;
    setPending(null);
    void (async () => {
      for (const s of p.sizes) await doExport(s, p.sizes.length > 1 ? p.name.replace(".png", `-${s}.png`) : p.name, withBg);
    })();
  }, [pending, url, doExport, withBg]);

  // 일괄 내보내기. 뷰포트에 자산과 각도를 차례로 띄워 찍고 zip 으로 묶는다. 장면 기록에는 남지 않는다.
  const runBatch = async (px: ExportSize) => {
    const targets = assets.filter((a) => (checked.length ? checked : [state.assetId]).includes(a.id));
    const rotations = PRESETS.filter((p) => angles.includes(p.id));
    const total = targets.length * rotations.length;
    if (!total) return;
    setBusy(true);
    setProgress({ done: 0, total });
    const files: Record<string, Uint8Array> = {};
    try {
      for (const a of targets) {
        const u = a.files[state.finish] ?? a.files.clay;
        for (const p of rotations) {
          setOverride({ assetId: a.id, rotation: p.rotation });
          for (let i = 0; i < 150 && loadedRef.current !== u; i++) await new Promise((r) => setTimeout(r, 100));
          if (loadedRef.current !== u) throw new Error(`${a.name} 모델을 불러오지 못함`);
          await rafs(4);
          const blob = await handleRef.current!.exportPng(px, withBg);
          files[exportFileName(a.id, p.rotation)] = new Uint8Array(await blob.arrayBuffer());
          setProgress({ done: Object.keys(files).length, total });
        }
      }
      const zip = zipSync(files, { level: 0 });
      const name = `clay-studio-${total}장-${px}px.zip`;
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([zip as BlobPart], { type: "application/zip" }));
      a.download = name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      flash(`${name} 저장`);
    } catch (e) {
      flash(e instanceof Error ? e.message : String(e));
    } finally {
      setOverride(null);
      setProgress(null);
      setBusy(false);
    }
  };

  const share = async () => {
    const link = `${location.origin}${location.pathname}#s=${btoa(encodeURIComponent(JSON.stringify(state)))}`;
    await navigator.clipboard.writeText(link).catch(() => undefined);
    flash("장면 링크 복사");
  };

  const guide = useMemo(() => !thumbId, [thumbId]);
  if (thumbId) {
    // 썸네일 촬영용. 화면 장식 없이 모델만 투명 배경에 그린다.
    return (
      <div style={{ width: 256, height: 256, position: "fixed", top: 0, left: 0 }} data-thumb-ready={asset ? "1" : "0"}>
        <Viewport state={{ ...state, rotation: { x: 6, y: 30, z: 0 }, distance: 5.2 }} url={url} finish={charFinish} handleRef={handleRef} loadedRef={loadedRef} onChange={() => undefined} guide={false} interactive={false} />
      </div>
    );
  }

  return (
    <div className="app">
      <header className="toolbar">
        <span className="brand">클레이 스튜디오</span>
        <span className="sep" />
        <button className="tool" aria-pressed="true" title="회전: 화면에서 끌어 돌림, 휠로 확대">
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden>
            <path d="M13 8a5 5 0 1 1-1.6-3.7M13 2.5v3h-3" />
          </svg>
        </button>
        <button className="tool" onClick={() => setHist((h) => undo(h))} disabled={!canUndo(hist)} title="되돌리기 (⌘Z)" aria-label="되돌리기" data-testid="undo">
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden>
            <path d="M5.5 3 2.5 6l3 3M3 6h6a4 4 0 0 1 0 8H6" />
          </svg>
        </button>
        <button className="tool" onClick={() => setHist((h) => redo(h))} disabled={!canRedo(hist)} title="다시하기 (⌘⇧Z)" aria-label="다시하기" data-testid="redo">
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden>
            <path d="m10.5 3 3 3-3 3M13 6H7a4 4 0 0 0 0 8h3" />
          </svg>
        </button>
        <span className="sep" />
        <span className="file">
          {asset?.name ?? state.assetId}
          <small>{fileName}</small>
        </span>
        <span className="grow" />
        <button className="btn" onClick={() => void share()}>
          공유
        </button>
        <button className="btn primary" onClick={() => void doExport(size, fileName, withBg)} disabled={busy}>
          내보내기
        </button>
      </header>
      <div className="main">
        <LeftPanel assets={assets} current={state.assetId} onSelect={(id) => onChange({ assetId: id, tint: "" })}
          onDeleted={(id) => {
            setAssets((l) => l.filter((a) => a.id !== id));
            setChecked((c) => c.filter((x) => x !== id));
            if (state.assetId === id) onChange({ assetId: "boomchi" });
          }}
          checked={checked} onChecked={setChecked} />
        <div className="vp-wrap" style={{ position: "relative", minWidth: 0, minHeight: 0, display: "grid" }}>
          <Viewport state={viewState} url={url} handleRef={handleRef} loadedRef={loadedRef} onChange={onChange} guide={guide} finish={charFinish} anim={override ? { clip: null, time: 0, playing: false } : anim} onClips={setClips} onFaces={setFaces} onAnimTime={onAnimTime} />
          {asset && !override && <ViewGizmo state={state} onChange={onChange} onPreview={setTween} />}
          <div className="hud">
            <button onClick={() => onChange({ distance: Math.max(2.5, state.distance - 0.5) })} aria-label="확대">
              +
            </button>
            <button onClick={() => onChange({ distance: Math.min(12, state.distance + 0.5) })} aria-label="축소">
              -
            </button>
            <button onClick={() => onChange({ pan: { x: 0, y: 0 } })} disabled={state.pan.x === 0 && state.pan.y === 0} title="우클릭 또는 스페이스를 누른 채 끌면 화면 이동" data-testid="fit">
              화면 맞춤
            </button>
            <span className="read">
              Y {state.rotation.y}° X {state.rotation.x}° Z {state.rotation.z}°
            </span>
          </div>
          {toast && <div className="toast" role="status">{toast}</div>}
        </div>
        <aside className="panel right">
          <div className="tabs" role="tablist">
            <button role="tab" aria-selected={tab === "props"} onClick={() => setTab("props")}>
              속성
            </button>
            <button role="tab" aria-selected={tab === "ai"} onClick={() => setTab("ai")} data-testid="tab-ai">
              AI
            </button>
          </div>
          {tab === "props" ? (
            <div className="scroll">
              <Properties state={state} asset={asset} onChange={onChange} size={size} onSize={setSize} withBackground={withBg} onWithBackground={setWithBg} clips={clips} faces={faces} anim={anim} onAnim={onAnim} batch={{ targets: checked.length || 1, angles, onAngles: setAngles, progress, onRun: () => void runBatch(size) }} fileName={fileName} onExport={() => void doExport(size, fileName, withBg)} busy={busy} />
            </div>
          ) : (
            <AiPanel state={state} assets={assets} onApply={onApply} onIconCreated={(a) => {
                setAssets((l) => [...l, a]);
                onChange({ assetId: a.id });
              }} />
          )}
        </aside>
      </div>
    </div>
  );
}
