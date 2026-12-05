import { useRef, useState } from "react";
import type { Asset } from "../lib/assets.ts";
import { deleteGenerated } from "../lib/bridge.ts";

type Props = { assets: Asset[]; current: string; onSelect: (id: string) => void; onDeleted?: (id: string) => void; checked: string[]; onChecked: (ids: string[]) => void };

export default function LeftPanel({ assets, current, onSelect, onDeleted, checked, onChecked }: Props) {
  const [q, setQ] = useState("");
  const anchor = useRef(current);
  const [err, setErr] = useState("");
  const remove = async (a: Asset) => {
    if (!window.confirm(`${a.name} 삭제, 되돌릴 수 없음`)) return;
    try {
      await deleteGenerated(a.id);
      setErr("");
      onDeleted?.(a.id);
    } catch (e) {
      setErr(`삭제 실패, ${e instanceof Error ? e.message : String(e)}`);
    }
  };
  const hit = (a: Asset) => !q.trim() || a.name.includes(q.trim()) || a.id.includes(q.trim().toLowerCase());
  const groups: { title: string; items: Asset[] }[] = [
    { title: "캐릭터", items: assets.filter((a) => a.kind === "character" && hit(a)) },
    { title: "클레이 아이콘", items: assets.filter((a) => a.kind === "icon" && !a.generated && hit(a)) },
    { title: "AI 로 만든 아이콘", items: assets.filter((a) => a.generated && hit(a)) },
  ];
  const order = groups.flatMap((g) => g.items.map((a) => a.id));
  // 고른 것이 없을 때 첫 ⌘ 클릭이나 체크는 지금 보는 자산을 함께 고른 것으로 본다.
  const toggle = (id: string) => {
    const base = checked.length ? checked : [current];
    onChecked(base.includes(id) ? base.filter((x) => x !== id) : [...base, id]);
    anchor.current = id;
  };
  const click = (e: React.MouseEvent, id: string) => {
    if (e.metaKey || e.ctrlKey) return toggle(id);
    if (e.shiftKey) {
      const a = order.indexOf(anchor.current);
      const b = order.indexOf(id);
      if (a >= 0 && b >= 0) return onChecked(order.slice(Math.min(a, b), Math.max(a, b) + 1));
    }
    anchor.current = id;
    onChecked([]);
    onSelect(id);
  };
  return (
    <aside className="panel left">
      <div className="tabs">
        <button aria-selected="true">자산</button>
      </div>
      <input className="search" placeholder="자산 찾기" aria-label="자산 찾기" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="scroll" data-testid="asset-list">
        {groups.map(
          (g) =>
            g.items.length > 0 && (
              <div key={g.title}>
                <div className="group-title">
                  {g.title} {g.items.length}
                </div>
                {g.items.map((a) => (
                  <div key={a.id} style={{ display: "flex", alignItems: "center" }}>
                    <button className="layer" aria-current={a.id === current} data-checked={checked.includes(a.id)} onClick={(e) => click(e, a.id)} data-asset={a.id}>
                      <input type="checkbox" className="pick" aria-label={`${a.name} 고르기`} checked={checked.includes(a.id)} onClick={(e) => e.stopPropagation()} onChange={() => toggle(a.id)} />
                      <img src={a.thumb} alt="" onError={(e) => (e.currentTarget.style.visibility = "hidden")} />
                      <span className="name">{a.name}</span>
                    </button>
                    {a.generated && onDeleted && (
                      <button className="btn" style={{ marginRight: 6, flex: "none" }} aria-label={`${a.name} 삭제`} data-delete={a.id} onClick={() => void remove(a)}>
                        삭제
                      </button>
                    )}
                  </div>
                ))}
              </div>
            ),
        )}
        {err && <div className="msg err">{err}</div>}
      </div>
    </aside>
  );
}
