# Pinch landing page

A static page for Pinch. No build step: `index.html` is the whole page.

- `a/img/` holds the renders and app captures, `_shared/` the brand marks, favicons, OG image and fonts.
- Fonts: Pretendard and Geist, both under the SIL Open Font License 1.1.
- Deploy: publish this folder as-is. The live site is a Vercel project whose root is this folder (`vercel deploy --prod` from here).
- Source of the design: `.omc/samples/landing-v3/` (S2), built by `_shared/build.mjs` there. Copy the result here and rewrite `../../landing-v2/a/` to `a/` and `../_shared/` to `_shared/`.

---

# 핀치 소개 페이지

빌드 없이 쓰는 정적 페이지입니다. `index.html` 한 장이 전부입니다.

- `a/img/` 에 렌더와 앱 캡처, `_shared/` 에 브랜드 마크·파비콘·OG 그림·글꼴이 있습니다.
- 글꼴: Pretendard, Geist 둘 다 SIL OFL 1.1.
- 배포: 이 폴더를 그대로 올립니다. 실제 사이트는 이 폴더를 루트로 둔 Vercel 프로젝트입니다(여기서 `vercel deploy --prod`).
- 디자인 원본: `.omc/samples/landing-v3/` 의 S2(`_shared/build.mjs` 로 만듦). 결과를 여기로 복사하면서 `../../landing-v2/a/` 는 `a/`, `../_shared/` 는 `_shared/` 로 바꿉니다.
