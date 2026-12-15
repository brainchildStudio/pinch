import { useEffect, useRef, useState } from 'react'
import { glbBoneNames, resolveRoles, skeletonOk } from '../lib/rig.ts'
import type { Roles } from '../lib/emotions.ts'
import { DEFAULT_STATE, type SceneState } from '../lib/scene.ts'
import { NO_INSPECT, Viewport3d, type AnimState, type ViewportHandle } from './Viewport3d'

const NO_ANIM: AnimState = { clip: null, time: 0, playing: false }
const START: SceneState = { ...DEFAULT_STATE, rotation: { x: 6, y: 20, z: 0 }, distance: 5.2, shadow: 0 }

/** 모델 하나를 돌려 보는 작은 3D 뷰. 팩 모드의 미리보기 전용 */
export function PackPreview({ url, label }: { url: string | undefined; label?: string }) {
  const [st, setSt] = useState<SceneState>(START)
  const handleRef = useRef<ViewportHandle | null>(null)
  const loadedRef = useRef('')
  return (
    <div className="pk-vp" role="img" aria-label={label}>
      <Viewport3d state={st} url={url} finish="original" handleRef={handleRef} loadedRef={loadedRef} inspect={NO_INSPECT} onChange={(p) => setSt((s) => ({ ...s, ...p }))} anim={NO_ANIM} onClips={() => undefined} onFaces={() => undefined} onAnimTime={() => undefined} onLoadError={() => undefined} />
    </div>
  )
}

export type Bones = { state: 'idle' | 'loading' | 'ready' | 'error'; names: string[]; roles: Roles; ok: boolean }
const NONE: Bones = { state: 'idle', names: [], roles: {}, ok: false }

/** 모델의 뼈 이름과 팔, 머리 짐작. 주소를 못 읽으면 error */
export function useBones(url: string | undefined, given: Roles = {}): Bones {
  const [res, setRes] = useState<{ url: string; names: string[] | null } | null>(null)
  useEffect(() => {
    if (!url) return
    let live = true
    void fetch(url)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error('fetch'))))
      .then((b) => live && setRes({ url, names: glbBoneNames(b) }))
      .catch(() => live && setRes({ url, names: null }))
    return () => {
      live = false
    }
  }, [url])
  if (!url) return NONE
  if (!res || res.url !== url) return { ...NONE, state: 'loading' }
  if (!res.names) return { ...NONE, state: 'error' }
  const roles = resolveRoles(res.names, given)
  return { state: 'ready', names: res.names, roles, ok: skeletonOk(roles) }
}
