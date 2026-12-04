import { useState } from "react";
import type { Asset } from "../lib/assets.ts";

export default function LeftPanel({ assets, current, onSelect }: { assets: Asset[]; current: string; onSelect: (id: string) => void }) {
  const [q, setQ] = useState("");
  const hit = (a: Asset) => !q.trim() || a.name.includes(q.trim()) || a.id.includes(q.trim().toLowerCase());
  const groups: { title: string; items: Asset[] }[] = [
    { title: "캐릭터", items: assets.filter((a) => a.kind === "character" && hit(a)) },
    { title: "클레이 아이콘", items: assets.filter((a) => a.kind === "icon" && !a.generated && hit(a)) },
    { title: "AI 로 만든 아이콘", items: assets.filter((a) => a.generated && hit(a)) },
  ];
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
                  <button key={a.id} className="layer" aria-current={a.id === current} onClick={() => onSelect(a.id)} data-asset={a.id}>
                    <img src={a.thumb} alt="" onError={(e) => (e.currentTarget.style.visibility = "hidden")} />
                    <span className="name">{a.name}</span>
                  </button>
                ))}
              </div>
            ),
        )}
      </div>
    </aside>
  );
}
