import type { Asset } from "../lib/assets.ts";
import { BACKGROUND_SWATCHES, HEX6 } from "../lib/palette.ts";
import { EXPORT_SIZES, FINISHES, LIGHTS, LIMITS, PRESETS, matchPreset, wrapDegrees, type ExportSize, type SceneState } from "../lib/scene.ts";
import { NumField, Section, Seg } from "./ui.tsx";

type Props = {
  state: SceneState;
  asset: Asset | undefined;
  onChange: (patch: Partial<SceneState>) => void;
  size: ExportSize;
  onSize: (s: ExportSize) => void;
  withBackground: boolean;
  onWithBackground: (b: boolean) => void;
  fileName: string;
  onExport: () => void;
  busy: boolean;
};

export default function Properties({ state, asset, onChange, size, onSize, withBackground, onWithBackground, fileName, onExport, busy }: Props) {
  const r = state.rotation;
  const setRot = (k: "x" | "y" | "z", v: number) => onChange({ rotation: { ...r, [k]: Math.round(wrapDegrees(v)) } });
  const bg = state.background;
  const hasFinishes = !!asset?.files.gloss;
  return (
    <>
      <Section title="각도">
        <div className="row3">
          <NumField label="Y" value={r.y} min={-180} max={180} unit="°" title="회전 Y" onChange={(v) => setRot("y", v)} />
          <NumField label="X" value={r.x} min={-180} max={180} unit="°" title="회전 X" onChange={(v) => setRot("x", v)} />
          <NumField label="Z" value={r.z} min={-180} max={180} unit="°" title="회전 Z" onChange={(v) => setRot("z", v)} />
        </div>
        <input type="range" min={-180} max={180} value={r.y} aria-label="회전 Y 슬라이더" onChange={(e) => setRot("y", Number(e.target.value))} />
        <input type="range" min={-180} max={180} value={r.x} aria-label="회전 X 슬라이더" onChange={(e) => setRot("x", Number(e.target.value))} />
        <input type="range" min={-180} max={180} value={r.z} aria-label="회전 Z 슬라이더" onChange={(e) => setRot("z", Number(e.target.value))} />
        <span className="field-label">프리셋</span>
        <Seg items={PRESETS.map((p) => ({ id: p.id, label: p.label }))} value={matchPreset(r)} onChange={(id) => onChange({ rotation: { ...PRESETS.find((p) => p.id === id)!.rotation } })} />
      </Section>

      <Section title="카메라">
        <div className="row">
          <NumField label="거리" value={state.distance} min={LIMITS.distance.min} max={LIMITS.distance.max} step={0.1} title="카메라 거리" onChange={(v) => onChange({ distance: Math.round(v * 100) / 100 })} />
          <NumField label="시야" value={state.fov} min={LIMITS.fov.min} max={LIMITS.fov.max} unit="°" title="시야각" onChange={(v) => onChange({ fov: v })} />
        </div>
      </Section>

      <Section title="배경">
        <div className="swatches">
          <button className="swatch none" aria-label="투명" title="투명" aria-pressed={bg.mode === "transparent"} onClick={() => onChange({ background: { mode: "transparent" } })} />
          {BACKGROUND_SWATCHES.map((s) => (
            <button
              key={s.color}
              className="swatch"
              style={{ background: s.color }}
              aria-label={s.name}
              title={s.name}
              aria-pressed={bg.mode === "solid" && bg.color === s.color}
              onClick={() => onChange({ background: { mode: "solid", color: s.color } })}
            />
          ))}
          <input
            type="color"
            aria-label="배경색 고르기"
            value={bg.mode === "solid" && HEX6.test(bg.color) ? bg.color : "#ffffff"}
            onChange={(e) => onChange({ background: { mode: "solid", color: e.target.value } })}
            style={{ width: 24, height: 24, padding: 0, border: 0, background: "none" }}
          />
        </div>
      </Section>

      <Section title="조명">
        <Seg items={LIGHTS} value={state.light} onChange={(id) => onChange({ light: id })} />
        {hasFinishes && (
          <>
            <span className="field-label">재질 결</span>
            <Seg items={FINISHES} value={state.finish} onChange={(id) => onChange({ finish: id })} />
          </>
        )}
      </Section>

      <Section title="내보내기">
        <Seg items={EXPORT_SIZES.map((s) => ({ id: s, label: `${s}` }))} value={size} onChange={onSize} />
        <label className="check">
          <input type="checkbox" checked={withBackground} onChange={(e) => onWithBackground(e.target.checked)} />
          배경색 넣기 (끄면 투명)
        </label>
        <span className="field-label">{fileName}</span>
        <button className="btn primary" onClick={onExport} disabled={busy} data-testid="export-btn">
          PNG 내보내기
        </button>
      </Section>
    </>
  );
}
