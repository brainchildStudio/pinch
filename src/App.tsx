import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { applyActions, type Action } from "./lib/actions.ts";
import { loadAssets, type Asset } from "./lib/assets.ts";
import { DEFAULT_STATE, exportFileName, type ExportSize, type SceneState } from "./lib/scene.ts";
import AiPanel from "./components/AiPanel.tsx";
import LeftPanel from "./components/LeftPanel.tsx";
import Properties from "./components/Properties.tsx";
import Viewport, { type ViewportHandle } from "./components/Viewport.tsx";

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
  const [state, setState] = useState<SceneState>(() => ({ ...DEFAULT_STATE, ...readHash(), ...(thumbId ? { assetId: thumbId } : {}) }));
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
  const onChange = useCallback((patch: Partial<SceneState>) => setState((s) => ({ ...s, ...patch })), []);

  const asset = assets.find((a) => a.id === state.assetId);
  const url = asset ? (asset.files[state.finish] ?? asset.files.clay) : undefined;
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
    setState(r.state);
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
        <Viewport state={{ ...state, rotation: { x: 6, y: 30, z: 0 }, distance: 5.2 }} url={url} handleRef={handleRef} loadedRef={loadedRef} onChange={() => undefined} guide={false} interactive={false} />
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
        <LeftPanel assets={assets} current={state.assetId} onSelect={(id) => onChange({ assetId: id })} />
        <div style={{ position: "relative", minWidth: 0, minHeight: 0, display: "grid" }}>
          <Viewport state={state} url={url} handleRef={handleRef} loadedRef={loadedRef} onChange={onChange} guide={guide} />
          <div className="hud">
            <button onClick={() => onChange({ distance: Math.max(2.5, state.distance - 0.5) })} aria-label="확대">
              +
            </button>
            <button onClick={() => onChange({ distance: Math.min(12, state.distance + 0.5) })} aria-label="축소">
              -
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
              <Properties state={state} asset={asset} onChange={onChange} size={size} onSize={setSize} withBackground={withBg} onWithBackground={setWithBg} fileName={fileName} onExport={() => void doExport(size, fileName, withBg)} busy={busy} />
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
