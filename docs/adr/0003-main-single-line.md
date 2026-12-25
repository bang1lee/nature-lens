# ADR 0003: main 한 줄기 운영

- 날짜: 2026-12-26
- 상태: 채택

## 맥락
기능 브랜치가 갈라져 있어 무엇이 최신인지 사람이 추적해야 했다. 기능 브랜치 푸시가 GitHub Pages까지 배포하는 설정도 있었다.

## 결정
- 모든 변경은 main을 향한 작은 PR로만 들어간다. main 직접 푸시·강제 푸시 없음.
- 배포 작업은 main 푸시에서만 돈다(GitHub Pages 검수본). 홈페이지(Cloudflare Pages)와 Worker 배포는 사람이 고른다.
- PR CI에 `check-rubrics.mjs --base origin/main --fast --strict-base`가 들어가, 기준보다 뒤처진 브랜치는 막힌다.

## 결과
- 오래된 기능 브랜치는 머지 후 목록으로만 남긴다. 지우는 것은 Banglee가 정한다.
