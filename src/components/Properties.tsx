import type { Asset } from "../lib/assets.ts";
import { DEFAULT_FACE_ID, FACES, type FaceId } from "../lib/face.ts";
import { BACKGROUND_SWATCHES, HEX6 } from "../lib/palette.ts";
import { CHAR_FINISHES, EXPORT_SIZES, FINISHES, LIGHTS, LIMITS, PRESETS, matchPreset, wrapDegrees, type ExportSize, type PresetId, type SceneState } from "../lib/scene.ts";
import { NumField, Section, Seg } from "./ui.tsx";
import type { AnimState, ClipInfo } from "./Viewport.tsx";

/** 주색 견본. 하네스 클레이 토큰 계열 */
const TINT_SWATCHES = ["#e2677f", "#e9863a", "#e9c46a", "#62b58b", "#2b6cff", "#a06cd5"];

export type BatchProps = {
  /** 대상 자산 수 (왼쪽 목록에서 고른 수, 없으면 현재 자산 1) */
  targets: number;
  angles: PresetId[];
  onAngles: (a: PresetId[]) => void;
  progress: { done: number; total: number } | null;
  onRun: () => void;
};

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
  clips: ClipInfo[];
  /** 이 파일에서 고를 수 있는 표정. 없으면 빈 배열 */
  faces: FaceId[];
  anim: AnimState;
  onAnim: (patch: Partial<AnimState>) => void;
  batch: BatchProps;
};

export default function Properties({ state, asset, onChange, size, onSize, withBackground, onWithBackground, fileName, onExport, busy, clips, faces, anim, onAnim, batch }: Props) {
  const r = state.rotation;
  const setRot = (k: "x" | "y" | "z", v: number) => onChange({ rotation: { ...r, [k]: Math.round(wrapDegrees(v)) } });
  const bg = state.background;
  const hasFinishes = !!asset?.files.gloss;
  const isCharacter = asset?.kind === "character";
  const clip = clips.find((c) => c.name === anim.clip);
  const count = batch.targets * batch.angles.length;
  const toggleAngle = (id: PresetId) => batch.onAngles(batch.angles.includes(id) ? batch.angles.filter((a) => a !== id) : [...batch.angles, id]);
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

      <Section title="색">
        <div className="swatches" role="group" aria-label="주색">
          <button className="swatch orig" aria-label="파일 색 그대로" title="원본" aria-pressed={!state.tint} onClick={() => onChange({ tint: "" })} data-testid="tint-orig" />
          {TINT_SWATCHES.map((c) => (
            <button key={c} className="swatch" style={{ background: c }} aria-label={`주색 ${c}`} title={c} aria-pressed={state.tint === c} onClick={() => onChange({ tint: c })} />
          ))}
          <label className="swatch pick" title="직접 고르기" aria-pressed={!!state.tint && !TINT_SWATCHES.includes(state.tint)}>
            <input type="color" aria-label="주색 직접 고르기" value={state.tint || "#888888"} onChange={(e) => onChange({ tint: e.target.value.toLowerCase() })} data-testid="tint-pick" />
          </label>
        </div>
        <p className="hint">주색 계열만 바뀜. 흰색, 회색, 얼굴 부품은 그대로</p>
      </Section>

      {isCharacter && faces.length > 1 && (
        <Section title="표정">
          <div className="wrap-seg">
            <Seg items={FACES.filter((f) => faces.includes(f.id)).map((f) => ({ id: f.id, label: f.label }))} value={faces.includes(state.face as FaceId) ? (state.face as FaceId) : DEFAULT_FACE_ID} onChange={(id) => onChange({ face: id })} />
          </div>
        </Section>
      )}

      <Section title="조명">
        <Seg items={LIGHTS} value={state.light} onChange={(id) => onChange({ light: id })} />
        {isCharacter && (
          <>
            <span className="field-label">재질 결</span>
            <Seg items={CHAR_FINISHES} value={state.charFinish} onChange={(id) => onChange({ charFinish: id })} />
          </>
        )}
        {hasFinishes && (
          <>
            <span className="field-label">재질 결</span>
            <Seg items={FINISHES} value={state.finish} onChange={(id) => onChange({ finish: id })} />
          </>
        )}
      </Section>

      {isCharacter && clips.length > 0 && (
        <Section title="애니메이션">
          <div className="wrap-seg">
            <Seg items={[{ id: "", label: "기본 자세" }, ...clips.map((c) => ({ id: c.name, label: c.name }))]} value={anim.clip ?? ""} onChange={(id) => onAnim(id ? { clip: id, time: 0, playing: true } : { clip: null, time: 0, playing: false })} />
          </div>
          {clip && (
            <>
              <div className="row">
                <button className="btn" onClick={() => onAnim({ playing: !anim.playing })} data-testid="anim-play">
                  {anim.playing ? "멈춤" : "재생"}
                </button>
                <span className="field-label" data-testid="anim-read">
                  {anim.time.toFixed(2)} / {clip.duration.toFixed(2)}초
                </span>
              </div>
              <input type="range" min={0} max={clip.duration} step={0.01} value={Math.min(anim.time, clip.duration)} aria-label="프레임 시간" data-testid="anim-time" onChange={(e) => onAnim({ playing: false, time: Number(e.target.value) })} />
              <span className="field-label">멈춘 프레임 그대로 PNG 로 내보냄</span>
            </>
          )}
        </Section>
      )}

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

      <Section title="일괄 내보내기">
        <span className="field-label">각도 (여러 개 고르기)</span>
        <div className="seg">
          {PRESETS.map((p) => (
            <button key={p.id} aria-pressed={batch.angles.includes(p.id)} onClick={() => toggleAngle(p.id)}>
              {p.label}
            </button>
          ))}
        </div>
        <span className="field-label">
          자산 {batch.targets}개 x 각도 {batch.angles.length}개 = {count}장 ({size}px, ZIP)
        </span>
        {batch.progress && (
          <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={batch.progress.total} aria-valuenow={batch.progress.done} data-testid="batch-progress">
            <div style={{ width: `${(batch.progress.done / batch.progress.total) * 100}%` }} />
            <span>
              {batch.progress.done} / {batch.progress.total}장
            </span>
          </div>
        )}
        <button className="btn primary" onClick={batch.onRun} disabled={busy || count === 0} data-testid="batch-btn">
          ZIP 으로 내보내기
        </button>
      </Section>
    </>
  );
}
