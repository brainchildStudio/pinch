import { useEffect, useState, type ImgHTMLAttributes } from 'react'

/**
 * 방금 만든 그림(시트, 비교판)용 img. 개발 서버는 public 에 새로 생긴 파일을 1초쯤 뒤에야 알아봐서
 * 그 사이 요청은 그림 대신 페이지를 받는다. 깨지면 잠깐 기다렸다 몇 번 다시 불러온다.
 */
export function FreshImg({ src, ...rest }: ImgHTMLAttributes<HTMLImageElement> & { src: string }) {
  const [n, setN] = useState(0)
  useEffect(() => setN(0), [src])
  const url = n ? `${src}${src.includes('?') ? '&' : '?'}r=${n}` : src
  return <img {...rest} src={url} onError={() => n < 5 && setTimeout(() => setN((k) => (k === n ? k + 1 : k)), 400 * (n + 1))} />
}
