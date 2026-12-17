# 트립마킹 (tripmarking.com)

동굴·폐가·빈집·미지의 곳을 전국 지도에 찍고 메모로 남기는 사이트. Cloudflare Pages 프로젝트 `saferoute`가 이 저장소의 `main`을 그대로 올린다(`site/` 폴더, Functions는 `functions/`).

## 구조
- `src/map.js` 지도 엔진(Canvas 한 장, 외부 라이브러리 없음), `src/app.js` 화면, `src/geo.js` 좌표·국가지점번호·행정구역·금지 내용(서버와 같이 씀)
- `src/config.js` 브이월드 인증키. 넣으면 도로명·지번 주소와 주소 검색이 켜진다
- `src/pages.mjs` 안내 글, `src/index.html`·`app.css`·`page.css` 모양
- `functions/api/[[path]].js` 제보·메모·신고·관리, `functions/spot/[id].js` 장소별 페이지, `schema.sql` D1 표
- `scripts/build-data.py` 공개 자료를 `site/data/`로 줄임(원본은 `data-src/`, 깃에 없음)
- `scripts/build-digs.py` 유물 나온 곳(`data-src/digs.json`)과 이름난 곳·의심 가는 곳(`src/picks.json`)을 `site/data/digs.json`, `site/data/d/`로 묶음
- `site/agri/` 예전 농기계 탁송 견적 도구. 자매 사이트가 링크하므로 남겨 둔다

## 명령
- `npm run build` → `site/`를 만든다. **고친 뒤 꼭 돌리고 결과도 함께 커밋한다**(Pages에는 빌드 명령이 없다)
- `npm test` 좌표·행정구역·금지 내용 검사
- `npm run data` 장소와 경계를 다시 만든다
- 이 PC에서 보기: `wrangler d1 execute tripmarking --local --file schema.sql` 뒤 `wrangler pages dev`

## 처음 올릴 때 한 번
1. `wrangler d1 create tripmarking` → 나온 번호를 `wrangler.toml`의 `database_id`에
2. `wrangler d1 execute tripmarking --remote --file schema.sql`
3. 관리 열쇠: `wrangler pages secret put ADMIN_KEY --project-name saferoute` → `/manage/`에서 쓴다
