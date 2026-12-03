# 공공데이터 GIS 데모

공공데이터포털의 CSV를 GeoJSON으로 바꿔 웹 지도에 올리고, 지점 조회·좌표 변환·영역 검색까지 해 보는 작은 GIS 웹앱입니다.

- **Next.js (App Router, JavaScript) + OpenLayers**로 만든 지도 화면
- **proj4**로 한국 좌표계(EPSG:5186, 5179) 변환
- **Turf**로 다각형 안의 지점 판정 (point-in-polygon)
- 공공데이터 CSV(EUC-KR)를 GeoJSON으로 바꾸는 **Node 변환 스크립트**

## 화면

<!-- 실행 화면을 캡처해 docs/ 폴더에 넣으면 아래에 표시됩니다 -->
| 첫 화면 (전체 데이터 자동 줌) | 지점 팝업 (속성 + 좌표 2종) | 다각형 영역 검색 |
| --- | --- | --- |
| ![첫 화면](docs/screenshot-main.png) | ![팝업](docs/screenshot-popup.png) | ![영역 검색](docs/screenshot-polygon.png) |

## 실행 방법

Node.js 20.9 이상이 필요합니다.

```bash
npm install

# (선택) VWorld 배경지도를 쓰려면 키를 넣는다. 없으면 OpenStreetMap으로 표시
cp .env.local.example .env.local      # Windows: copy .env.local.example .env.local

npm run dev                            # http://localhost:3000
```

배포용 빌드는 `npm run build` → `npm start` 입니다.

### VWorld 키 (선택)

1. [VWorld](https://www.vworld.kr) → 오픈API → 인증키 발급
2. 서비스 URL에 `http://localhost:3000`(배포했다면 배포 주소)을 등록
3. `.env.local`의 `NEXT_PUBLIC_VWORLD_KEY`에 키 입력 후 개발 서버 재시작

키가 없으면 OSM을 씁니다. 키가 틀렸거나 도메인이 등록되지 않아 타일이 3번 실패하면 OSM으로 자동 전환되고, 사이드바에 그 사실을 표시합니다.

## 기능

### 1. 레이어 불러오기 / 켜기·끄기
`public/data/index.json`에 등록된 GeoJSON을 모두 불러와 지도에 올립니다. 사이드바 체크박스로 레이어를 켜고 끌 수 있고, 레이어마다 색과 지점 수가 표시됩니다.

```json
{
  "layers": [
    { "id": "daejeon-seogu-medical", "title": "대전 서구 의료기관",
      "file": "daejeon-seogu-medical.geojson", "color": "#2563eb", "visible": true }
  ]
}
```

### 2. 지점 클릭 → 속성·좌표 팝업
지점을 누르면 원본 CSV의 속성과 함께 좌표를 두 가지로 보여 줍니다.

- **EPSG:4326** 위도·경도 (GPS, GeoJSON 기본)
- **EPSG:5186** GRS80 중부원점 TM 좌표 (국내 공공 공간데이터에서 많이 쓰는 미터 단위 좌표)

지도 내부 좌표(EPSG:3857)를 `ol/proj`의 `transform`으로 바꾸며, 5186 정의는 proj4로 등록합니다.

### 3. 다각형 영역 검색 (point-in-polygon)
`다각형 그리기`를 누르고 지도에 꼭짓점을 찍은 뒤 더블클릭으로 마무리하면, 켜져 있는 레이어에서 영역 안에 들어온 지점의 **개수와 목록**을 레이어별로 보여 줍니다. 목록을 누르면 그 지점으로 이동해 팝업을 엽니다.

판정은 두 단계로 합니다.
1. 다각형을 감싸는 사각형 안의 지점만 OpenLayers 공간 인덱스로 먼저 추림
2. 추린 지점만 `@turf/boolean-point-in-polygon`으로 정밀 판정

레이어를 켜고 끄면 그린 다각형 기준으로 결과를 다시 계산합니다.

### 4. CSV → GeoJSON 변환 스크립트
`scripts/csv2geojson.mjs` (외부 의존성은 proj4뿐)

```bash
# 위경도 CSV
node scripts/csv2geojson.mjs data/raw/파일.csv --lat 위도 --lon 경도 --name 업소명 --out public/data/파일.geojson

# TM 좌표 CSV (EPSG:5186 또는 EPSG:5179)
node scripts/csv2geojson.mjs data/raw/파일.csv --x X좌표 --y Y좌표 --from EPSG:5186 --out public/data/파일.geojson
```

| 옵션 | 설명 |
| --- | --- |
| `--lat`, `--lon` | 위도·경도 컬럼 이름 |
| `--x`, `--y`, `--from` | TM 좌표 컬럼 이름과 좌표계 (`EPSG:5186`, `EPSG:5179`) |
| `--name` | 팝업 제목·목록에 쓸 컬럼 (`name` 속성으로 저장) |
| `--filter "컬럼=값"` | 조건에 맞는 행만 변환. 값이 여럿이면 `"구분=의료기관\|약국"` |
| `--add "키=값"` | 모든 지점에 같은 속성 추가 (여러 번 사용 가능) |
| `--out` | 결과 파일 경로 (생략하면 입력 파일 옆에 `.geojson`) |

- **인코딩 자동 감지**: UTF-8 BOM → UTF-8 엄격 디코딩 시도 → 실패하면 EUC-KR(CP949)로 읽습니다. 공공데이터포털 CSV는 EUC-KR인 경우가 많아 엑셀로 열어 다시 저장할 필요가 없습니다.
- 따옴표 안의 쉼표(`"서구 월평중로 36, 4층"`)를 처리하는 CSV 파서를 직접 구현했습니다.
- 좌표가 비었거나 한반도 범위를 벗어난 행은 건너뛰고, 몇 건을 건너뛰었는지 출력합니다.

```
[csv2geojson] data/raw/daejeon_seogu_map_20241231.csv
  인코딩: EUC-KR
  전체 1034행 → 변환 919건 (조건 제외 115, 좌표 오류 0)
  저장: public/data/daejeon-seogu-medical.geojson
```

### 5. 첫 화면 자동 줌
데이터를 다 불러오면 모든 지점이 한 화면에 들어오도록 범위를 맞춥니다. 페이지가 막 그려진 직후에는 지도 영역 크기가 0일 수 있어서, `map.updateSize()`로 크기를 다시 읽고 아직 0이면 `change:size` 이벤트를 기다렸다가 `view.fit()`을 호출합니다. 사이드바의 `전체 보기` 버튼도 같은 함수를 씁니다.

## 데이터 출처

| 항목 | 내용 |
| --- | --- |
| 데이터명 | 대전광역시 서구_우리동네 지도 좌표 |
| 제공기관 | 대전광역시 서구 |
| 출처 | 공공데이터포털 <https://www.data.go.kr/data/15153617/fileData.do> |
| 원본 파일명 | `대전광역시 서구_우리동네 지도 좌표_20241231.csv` |
| 저장소 위치 | `data/raw/daejeon_seogu_map_20241231.csv` (원본 그대로, EUC-KR) |
| 데이터 기준일 | 2024-12-31 |
| 받은 날짜 | 2026-12-03 |
| 이용허락범위 | 이용허락범위 제한 없음 |
| 규모 | 1,034행 (의료기관 919, 대기오염물질배출시설 115) |
| 컬럼 | 구분, 업소명, 지번주소, 도로명주소, 위도, 경도 |

`구분` 값으로 나눠 레이어 2개를 만듭니다. 원본에서 GeoJSON을 다시 만들려면:

```bash
npm run data
```

### 레이어 추가 예시: 세종시 버스정류장

[세종특별자치시_버스노선 및 버스정류장](https://www.data.go.kr/data/15114229/fileData.do)은 ZIP으로 내려받아집니다. 압축을 풀면 나오는 `세종특별자치시_정류장정보_20250418.csv`(정류장 1,518개)를 `data/raw/`에 넣고:

```bash
node scripts/csv2geojson.mjs data/raw/세종특별자치시_정류장정보_20250418.csv --lat 위도 --lon 경도 --name "정류장 명" --out public/data/sejong-bus-stops.geojson
```

`public/data/index.json`의 `layers`에 한 줄을 추가하면 지도에 나타납니다.

```json
{ "id": "sejong-bus-stops", "title": "세종 버스정류장", "file": "sejong-bus-stops.geojson", "color": "#059669", "visible": true }
```

## 폴더 구조

```
gis-portfolio-demo/
├─ app/
│  ├─ layout.js          # 공통 레이아웃, OpenLayers CSS
│  ├─ page.js            # 지도 컴포넌트를 SSR 없이(dynamic import) 불러옴
│  ├─ globals.css
│  └─ icon.svg
├─ components/
│  ├─ MapView.js         # 지도 생성, 클릭·그리기 이벤트, 상태 관리 (핵심)
│  ├─ LayerPanel.js      # 레이어 켜기/끄기 목록
│  ├─ SelectionPanel.js  # 영역 검색 결과 목록
│  └─ FeaturePopup.js    # 지점 팝업
├─ lib/
│  ├─ crs-defs.mjs       # EPSG:5186, 5179 proj4 정의 (앱·스크립트 공용)
│  ├─ map-setup.js       # 좌표계 등록, 배경지도(VWorld/OSM), 스타일
│  └─ spatial.js         # point-in-polygon, 전체 범위 맞추기
├─ scripts/
│  └─ csv2geojson.mjs    # CSV → GeoJSON 변환
├─ data/raw/             # 공공데이터 원본 CSV
├─ public/data/
│  ├─ index.json         # 지도에 올릴 레이어 목록
│  └─ *.geojson
├─ docs/                 # README용 화면 캡처
└─ .env.local.example
```

처음 읽는다면 `components/MapView.js` → `lib/spatial.js` → `scripts/csv2geojson.mjs` 순서를 추천합니다.

## 왜 이렇게 만들었는지

1. **레이어를 코드가 아니라 `index.json`으로 등록**: 데이터가 늘어도 CSV 변환 → JSON 한 줄 추가로 끝나게 해서, 화면 코드와 데이터 작업을 분리했습니다.
2. **좌표계 정의를 한 파일(`crs-defs.mjs`)에서 앱과 스크립트가 같이 사용**: 변환할 때와 화면에 표시할 때 정의가 달라 생기는 위치 오차를 막기 위해서입니다.
3. **OpenLayers 객체는 `useRef`, 화면에 그릴 값만 `useState`**: 지도 인스턴스를 React 렌더링 주기와 분리해 리렌더링 때 지도가 다시 만들어지지 않게 했습니다.

**실행해 보기:** https://gis-portfolio-demo.vercel.app
