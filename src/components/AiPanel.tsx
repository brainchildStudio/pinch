import { useEffect, useRef, useState } from "react";
import { describeAction, parseActions, type Action } from "../lib/actions.ts";
import type { Asset } from "../lib/assets.ts";
import { health, startIcon, startScene, waitJob, type AgentId, type Health } from "../lib/bridge.ts";
import type { SceneState } from "../lib/scene.ts";
import { Seg } from "./ui.tsx";

type Msg = { id: number; kind: "me" | "ai" | "err" | "info"; text: string; list?: string[]; img?: string };
type Mode = "scene" | "icon";

type Props = {
  state: SceneState;
  assets: Asset[];
  onApply: (actions: Action[]) => void;
  onIconCreated: (asset: Asset) => void;
};

export default function AiPanel({ state, assets, onApply, onIconCreated }: Props) {
  const [h, setH] = useState<Health | null | undefined>(undefined);
  const [agent, setAgent] = useState<AgentId>("claude");
  const [mode, setMode] = useState<Mode>("scene");
  const [text, setText] = useState("");
  const [log, setLog] = useState<Msg[]>([]);
  const [stage, setStage] = useState<string | null>(null);
  const seq = useRef(0);
  const logEnd = useRef<HTMLDivElement>(null);

  const check = () => health().then(setH);
  useEffect(() => {
    void check();
  }, []);
  useEffect(() => {
    logEnd.current?.scrollIntoView({ block: "end" });
  }, [log, stage]);

  const push = (m: Omit<Msg, "id">) => setLog((l) => [...l, { ...m, id: ++seq.current }]);

  const send = async () => {
    const prompt = text.trim();
    if (!prompt || stage) return;
    setText("");
    push({ kind: "me", text: prompt });
    setStage("보내는 중");
    try {
      if (mode === "scene") {
        const id = await startScene(agent, state, assets, prompt);
        const job = await waitJob(id, setStage);
        if (job.status === "error") throw new Error(job.error);
        const { raw } = job.result as { raw: string };
        const { actions, errors } = parseActions(raw, assets.map((a) => a.id));
        if (actions.length) onApply(actions);
        push({
          kind: "ai",
          text: actions.length ? `${actions.length}개 동작 적용` : "적용할 동작 없음",
          list: [...actions.map(describeAction), ...errors.map((e) => `건너뜀, ${e}`)],
        });
      } else {
        const id = await startIcon(agent, prompt, assets.map((a) => a.id));
        const job = await waitJob(id, setStage);
        if (job.status === "error") throw new Error(job.error);
        const { asset, colorNote, notes } = job.result as { asset: Omit<Asset, "kind" | "generated">; colorNote?: string; notes?: string[] };
        const thumb = `${asset.thumb}?t=${Date.now()}`;
        onIconCreated({ ...asset, kind: "icon", generated: true, thumb });
        push({ kind: "ai", text: `새 아이콘 추가: ${asset.name}`, img: thumb, list: [...(colorNote ? [`색 안내, ${colorNote}`] : []), ...(notes ?? [])] });
      }
    } catch (e) {
      push({ kind: "err", text: e instanceof Error ? e.message : String(e) });
    } finally {
      setStage(null);
    }
  };

  const off = h === null;
  const agentOk = h ? h.agents[agent] : false;
  const iconOk = h ? h.blender && h.harness : false;

  return (
    <div className="ai">
      <div style={{ padding: "8px 12px", display: "grid", gap: 8 }}>
        <Seg
          items={[
            { id: "claude" as const, label: "Claude" },
            { id: "codex" as const, label: "Codex" },
          ]}
          value={agent}
          onChange={setAgent}
        />
        <Seg
          items={[
            { id: "scene" as const, label: "장면 조작" },
            { id: "icon" as const, label: "새 아이콘" },
          ]}
          value={mode}
          onChange={setMode}
        />
        <span className="field-label">
          <span className={`status-dot ${h ? "on" : ""}`} />
          {h === undefined ? "브리지 확인 중" : off ? "브리지 꺼짐" : `브리지 켜짐, ${agent} ${agentOk ? "사용 가능" : "찾지 못함"}${mode === "icon" && !iconOk ? ", Blender 또는 하네스 없음" : ""}`}
        </span>
      </div>

      <div className="log" data-testid="ai-log">
        {off && (
          <div className="msg err" data-testid="bridge-off">
            로컬 브리지가 꺼져 있음. 터미널에서 아래 명령 실행 뒤 다시 확인.
            <code className="code">pnpm bridge</code>
            <button className="btn" style={{ marginTop: 6 }} onClick={check}>
              다시 확인
            </button>
          </div>
        )}
        {!off && log.length === 0 && (
          <div className="msg">
            {mode === "scene" ? "말로 장면 조작. 예: 옆모습으로 돌리고 배경은 연초록, 1024로 내보내기" : "말로 새 아이콘 생성. 예: 노란 별 모양 배지"}
          </div>
        )}
        {log.map((m) => (
          <div key={m.id} className={`msg ${m.kind === "me" ? "me" : m.kind === "err" ? "err" : ""}`}>
            {m.text}
            {m.img && <img style={{ display: "block", width: 128, height: 128, objectFit: "contain", margin: "6px 0", borderRadius: "var(--radius-4)", background: "var(--surface-sunken)" }} src={m.img} alt="만든 아이콘 미리보기" data-testid="ai-preview" />}
            {m.list && m.list.length > 0 && (
              <ul>
                {m.list.map((l, i) => (
                  <li key={i}>{l}</li>
                ))}
              </ul>
            )}
          </div>
        ))}
        {stage && <div className="msg">진행: {stage}</div>}
        <div ref={logEnd} />
      </div>

      <div className="compose">
        <textarea
          value={text}
          placeholder={mode === "scene" ? "장면에 시킬 말" : "만들 아이콘 설명"}
          aria-label="AI 에게 보낼 말"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void send();
          }}
        />
        <button className="btn primary" onClick={() => void send()} disabled={off || !!stage || !text.trim() || !agentOk || (mode === "icon" && !iconOk)} data-testid="ai-send">
          {stage ? "진행 중" : mode === "scene" ? "장면에 적용" : "아이콘 만들기"} (⌘⏎)
        </button>
      </div>
    </div>
  );
}
