import { t } from '../i18n/index.ts'
// 마스코트 glb(멘치·호치·단디)는 표정 부품(Eyes*, Mouth*, Brows)이 한 파일에 다 들어 있고
// 앱이 그중 몇 개만 켜서 쓴다. 다 켜 두면 얼굴이 겹쳐 보이므로 고른 표정의 부품만 남긴다.
export const FACE_PART = /^(Eyes|Mouth|Brows)/

export const FACES = [
  { id: 'smile', get label() { return t('face.smile') }, parts: ['EyesDot', 'MouthSmile'] },
  { id: 'joy', get label() { return t('face.joy') }, parts: ['EyesDot', 'MouthOpen'] },
  { id: 'wow', get label() { return t('face.wow') }, parts: ['EyesDot', 'MouthO'] },
  { id: 'happy', get label() { return t('face.happy') }, parts: ['EyesArc', 'MouthSmile'] },
  { id: 'glee', get label() { return t('face.glee') }, parts: ['EyesArc', 'MouthOpen'] },
  { id: 'wink', get label() { return t('face.wink') }, parts: ['EyesWink', 'MouthOpen'] },
  { id: 'sad', get label() { return t('face.sad') }, parts: ['EyesDot', 'Brows', 'MouthWavy'] },
] as const

export type FaceId = (typeof FACES)[number]['id']
export const DEFAULT_FACE_ID: FaceId = 'smile'
export const DEFAULT_FACE = FACES[0].parts

const partsOf = (id: string): readonly string[] => (FACES.find((f) => f.id === id) ?? FACES[0]).parts

/** 이 파일에서 고를 수 있는 표정. 표정 부품 구성이 아니면 빈 배열 */
export function availableFaces(names: string[]): FaceId[] {
  if (!DEFAULT_FACE.every((n) => names.includes(n))) return []
  return FACES.filter((f) => f.parts.every((p) => names.includes(p))).map((f) => f.id)
}

/** 이름 목록을 받아 켤 표정 부품을 돌려준다. 표정 부품 구성이 아니면 null(손대지 않음). 없는 표정이면 기본 표정 */
export function faceVisibility(names: string[], face: string = DEFAULT_FACE_ID): Map<string, boolean> | null {
  const avail = availableFaces(names)
  if (!avail.length) return null
  const on = partsOf(avail.includes(face as FaceId) ? face : DEFAULT_FACE_ID)
  return new Map(names.filter((n) => FACE_PART.test(n)).map((n) => [n, on.includes(n)]))
}
