#!/usr/bin/env node
// CSV → GeoJSON 변환 스크립트
//
// 사용 예)
//   위경도 CSV:
//     node scripts/csv2geojson.mjs data/raw/a.csv --lat 위도 --lon 경도 --name 업소명 --out public/data/a.geojson
//   TM 좌표 CSV (EPSG:5186 또는 EPSG:5179):
//     node scripts/csv2geojson.mjs data/raw/b.csv --x X좌표 --y Y좌표 --from EPSG:5186 --out public/data/b.geojson
//   조건 걸기 / 속성 추가:
//     --filter "구분=의료기관"          (값이 여러 개면 "구분=의료기관|약국")
//     --add "출처=공공데이터포털"        (여러 번 써도 됨)
//
// 공공데이터포털 CSV는 EUC-KR(CP949)인 경우가 많아서 인코딩을 자동으로 판단한다.

import fs from 'node:fs';
import path from 'node:path';
import proj4 from 'proj4';
import { CRS_DEFS } from '../lib/crs-defs.mjs';

// ---------------------------------------------------------------------------
// 1. 명령줄 옵션 읽기
// ---------------------------------------------------------------------------
function parseArgs(argv) {
  const opts = { add: [] };
  const rest = [];
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith('--')) {
      rest.push(arg);
      continue;
    }
    const key = arg.slice(2);
    if (key === 'help') {
      opts.help = true;
      continue;
    }
    const value = argv[i + 1];
    if (value === undefined || value.startsWith('--')) {
      throw new Error(`${arg} 옵션에 값이 없습니다.`);
    }
    i++;
    if (key === 'add') opts.add.push(value); // --add 는 여러 번 받을 수 있음
    else opts[key] = value;
  }
  opts.input = rest[0];
  return opts;
}

function printUsage() {
  console.log(`사용법: node scripts/csv2geojson.mjs <입력.csv> [옵션]

좌표 (둘 중 하나)
  --lat <컬럼> --lon <컬럼>              위도/경도 (EPSG:4326)
  --x <컬럼> --y <컬럼> --from <좌표계>   TM 좌표 (EPSG:5186 또는 EPSG:5179)

기타
  --name <컬럼>        팝업·목록에 보여줄 이름 컬럼 (name 속성으로 저장)
  --filter "컬럼=값"   조건에 맞는 행만 변환 (여러 값은 | 로 구분)
  --add "키=값"        모든 지점에 같은 속성 추가 (여러 번 사용 가능)
  --out <경로>         결과 파일 (생략하면 입력 파일 옆에 .geojson)`);
}

// ---------------------------------------------------------------------------
// 2. 인코딩 자동 감지
//    - UTF-8 BOM이 있으면 UTF-8
//    - UTF-8로 "엄격하게" 읽어서 오류가 없으면 UTF-8
//    - 오류가 나면 EUC-KR로 읽음 (공공데이터 CSV에 흔함)
// ---------------------------------------------------------------------------
function decodeCsv(buffer) {
  if (buffer[0] === 0xef && buffer[1] === 0xbb && buffer[2] === 0xbf) {
    return { text: buffer.subarray(3).toString('utf8'), encoding: 'UTF-8 (BOM)' };
  }
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
    return { text, encoding: 'UTF-8' };
  } catch {
    const text = new TextDecoder('euc-kr').decode(buffer); // Node 내장 ICU가 CP949까지 처리
    return { text, encoding: 'EUC-KR' };
  }
}

// ---------------------------------------------------------------------------
// 3. CSV 파싱
//    따옴표 안의 쉼표("서구 월평중로 36, 4층")와 줄바꿈을 처리하는 간단한 파서
// ---------------------------------------------------------------------------
function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"'; // "" 는 따옴표 한 개
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  // 빈 줄 제거 후, 첫 줄을 헤더로 써서 객체 배열로 만든다
  const nonEmpty = rows.filter((r) => r.some((v) => v.trim() !== ''));
  const header = nonEmpty[0].map((h) => h.trim());
  const records = nonEmpty.slice(1).map((r) => {
    const obj = {};
    header.forEach((h, idx) => (obj[h] = (r[idx] ?? '').trim()));
    return obj;
  });
  return { header, records };
}

// "키=값" 문자열을 [키, 값]으로 나눔
function splitKeyValue(text, optionName) {
  const idx = text.indexOf('=');
  if (idx < 1) throw new Error(`${optionName} 형식은 "키=값" 이어야 합니다: ${text}`);
  return [text.slice(0, idx).trim(), text.slice(idx + 1).trim()];
}

// ---------------------------------------------------------------------------
// 4. 변환 본체
// ---------------------------------------------------------------------------
function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help || !opts.input) {
    printUsage();
    process.exit(opts.help ? 0 : 1);
  }

  // 좌표 모드 결정
  const useLatLon = opts.lat && opts.lon;
  const useTm = opts.x && opts.y;
  if (!useLatLon && !useTm) {
    throw new Error('좌표 컬럼을 지정하세요: --lat/--lon 또는 --x/--y --from');
  }
  let toWgs84 = null;
  if (useTm) {
    const def = CRS_DEFS[opts.from];
    if (!def) {
      throw new Error(`--from 은 ${Object.keys(CRS_DEFS).join(', ')} 중 하나여야 합니다.`);
    }
    toWgs84 = proj4(def, 'EPSG:4326'); // [x, y] → [경도, 위도]
  }

  // 파일 읽기 + 인코딩 감지 + 파싱
  const buffer = fs.readFileSync(opts.input);
  const { text, encoding } = decodeCsv(buffer);
  const { header, records } = parseCsv(text);

  // 지정한 컬럼이 실제로 있는지 확인 (오타를 빨리 알려주기 위해)
  const needed = useLatLon ? [opts.lat, opts.lon] : [opts.x, opts.y];
  if (opts.name) needed.push(opts.name);
  let filterKey = null;
  let filterValues = null;
  if (opts.filter) {
    const [k, v] = splitKeyValue(opts.filter, '--filter');
    filterKey = k;
    filterValues = v.split('|').map((s) => s.trim());
    needed.push(k);
  }
  const missing = needed.filter((c) => !header.includes(c));
  if (missing.length) {
    throw new Error(`CSV에 없는 컬럼: ${missing.join(', ')}\n  있는 컬럼: ${header.join(', ')}`);
  }

  const extraProps = Object.fromEntries(opts.add.map((a) => splitKeyValue(a, '--add')));

  // 행 → GeoJSON Feature
  const features = [];
  let filteredOut = 0;
  let badCoord = 0;

  for (const rec of records) {
    if (filterKey && !filterValues.includes(rec[filterKey])) {
      filteredOut++;
      continue;
    }

    let lon;
    let lat;
    if (useLatLon) {
      lat = Number(rec[opts.lat]);
      lon = Number(rec[opts.lon]);
    } else {
      const x = Number(rec[opts.x]);
      const y = Number(rec[opts.y]);
      if (Number.isFinite(x) && Number.isFinite(y) && rec[opts.x] !== '' && rec[opts.y] !== '') {
        [lon, lat] = toWgs84.forward([x, y]);
      }
    }

    // 빈 값, 숫자가 아닌 값, 한반도 범위를 크게 벗어난 값은 건너뜀
    const valid =
      Number.isFinite(lat) && Number.isFinite(lon) && lat > 32 && lat < 40 && lon > 123 && lon < 133;
    if (!valid) {
      badCoord++;
      continue;
    }

    const properties = { ...rec, ...extraProps };
    if (opts.name) properties.name = rec[opts.name];

    features.push({
      type: 'Feature',
      geometry: {
        type: 'Point',
        coordinates: [round(lon, 7), round(lat, 7)], // GeoJSON 순서는 [경도, 위도]
      },
      properties,
    });
  }

  const geojson = { type: 'FeatureCollection', features };
  const outPath =
    opts.out || path.join(path.dirname(opts.input), path.basename(opts.input, path.extname(opts.input)) + '.geojson');
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(geojson));

  console.log(`[csv2geojson] ${opts.input}`);
  console.log(`  인코딩: ${encoding}`);
  console.log(`  전체 ${records.length}행 → 변환 ${features.length}건 (조건 제외 ${filteredOut}, 좌표 오류 ${badCoord})`);
  console.log(`  저장: ${outPath}`);
}

function round(n, digits) {
  const p = 10 ** digits;
  return Math.round(n * p) / p;
}

try {
  main();
} catch (err) {
  console.error(`[csv2geojson] 오류: ${err.message}`);
  process.exit(1);
}
