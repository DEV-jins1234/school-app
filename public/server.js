// 학교 시간표/학사일정 앱 서버 (Node 18+, 외부 패키지 없음)
// 인증키는 환경변수 NEIS_KEY 로만 읽고, 브라우저에는 절대 내려보내지 않아요.
const http = require("http");
const fs = require("fs");
const path = require("path");

const KEY = process.env.NEIS_KEY;
const PORT = process.env.PORT || 3000;
const BASE = "https://open.neis.go.kr/hub/";
const TIMETABLE = { 초등학교: "elsTimetable", 중학교: "misTimetable", 고등학교: "hisTimetable" };

if (!KEY) {
  console.error("NEIS_KEY 환경변수가 없어요. README.md 를 보고 인증키를 넣어 주세요.");
  process.exit(1);
}

async function neis(service, params) {
  const url = new URL(BASE + service);
  url.searchParams.set("KEY", KEY);
  url.searchParams.set("Type", "json");
  url.searchParams.set("pIndex", "1");
  url.searchParams.set("pSize", "1000");
  for (const [k, v] of Object.entries(params)) if (v) url.searchParams.set(k, v);
  const res = await fetch(url);
  const data = await res.json();
  // 정상: { 서비스명: [ {head}, {row:[...]} ] }, 데이터 없음/오류: { RESULT: { CODE, MESSAGE } }
  if (data.RESULT) return { rows: [], code: data.RESULT.CODE, message: data.RESULT.MESSAGE };
  const body = data[service];
  const rows = body && body[1] && body[1].row ? body[1].row : [];
  return { rows, code: "INFO-000" };
}

const routes = {
  "/api/schools": async q => {
    if (!q.get("q")) return { rows: [] };
    const r = await neis("schoolInfo", { SCHUL_NM: q.get("q"), pSize: "30" });
    return {
      rows: r.rows.map(s => ({
        office: s.ATPT_OFCDC_SC_CODE, officeName: s.ATPT_OFCDC_SC_NM, code: s.SD_SCHUL_CODE,
        name: s.SCHUL_NM, kind: s.SCHUL_KND_SC_NM, address: s.ORG_RDNMA,
      })),
    };
  },
  "/api/schedule": async q => {
    const r = await neis("SchoolSchedule", {
      ATPT_OFCDC_SC_CODE: q.get("office"), SD_SCHUL_CODE: q.get("school"),
      AA_FROM_YMD: q.get("from"), AA_TO_YMD: q.get("to"),
    });
    return {
      code: r.code,
      rows: r.rows.map(e => ({ date: e.AA_YMD, name: e.EVENT_NM, deduct: e.SBTR_DD_SC_NM })),
    };
  },
  "/api/meals": async q => {
    const r = await neis("mealServiceDietInfo", {
      ATPT_OFCDC_SC_CODE: q.get("office"), SD_SCHUL_CODE: q.get("school"),
      MLSV_FROM_YMD: q.get("from"), MLSV_TO_YMD: q.get("to"),
    });
    return {
      code: r.code,
      rows: r.rows.map(m => ({
        date: m.MLSV_YMD, meal: m.MMEAL_SC_NM, cal: m.CAL_INFO,
        dishes: String(m.DDISH_NM || "").split(/<br\s*\/?>/i).map(x => x.replace(/\s*\(?\d+(?:\.\d+)*\.?\)?\s*$/, "").trim()).filter(Boolean),
        // 알레르기 번호까지 함께 보내요. 예: "된장국 (5.6)" -> {name:"된장국", al:[5,6]}
        items: String(m.DDISH_NM || "").split(/<br\s*\/?>/i).map(x => x.trim()).filter(Boolean).map(x => {
          const mm = x.match(/^(.*?)\s*\(?(\d+(?:\.\d+)*)\.?\)?$/);
          return mm ? { name: mm[1].trim(), al: mm[2].split(".").map(Number) } : { name: x, al: [] };
        }),
      })),
    };
  },
  "/api/timetable": async q => {
    const service = TIMETABLE[q.get("kind")];
    if (!service) return { rows: [], code: "UNSUPPORTED", message: "초·중·고등학교만 시간표를 지원해요." };
    const r = await neis(service, {
      ATPT_OFCDC_SC_CODE: q.get("office"), SD_SCHUL_CODE: q.get("school"),
      AY: q.get("ay"), SEM: q.get("sem"), GRADE: q.get("grade"), CLASS_NM: q.get("class"),
      TI_FROM_YMD: q.get("from"), TI_TO_YMD: q.get("to"),
    });
    return {
      code: r.code, message: r.message,
      rows: r.rows.map(t => ({ date: t.ALL_TI_YMD, period: Number(t.PERIO), subject: t.ITRT_CNTNT })),
    };
  },
};

const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml", ".apk": "application/vnd.android.package-archive" };

http.createServer(async (req, res) => {
  const u = new URL(req.url, "http://localhost");
  if (routes[u.pathname]) {
    try {
      const out = await routes[u.pathname](u.searchParams);
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify(out));
    } catch (e) {
      res.writeHead(502, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ rows: [], code: "SERVER_ERROR", message: "나이스 서버에 연결하지 못했어요." }));
    }
    return;
  }
  const file = path.join(__dirname, "public", u.pathname === "/" ? "index.html" : path.normalize(u.pathname));
  if (!file.startsWith(path.join(__dirname, "public"))) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, buf) => {
    if (err) { res.writeHead(404); return res.end("Not found"); }
    const ext = path.extname(file), h = { "Content-Type": MIME[ext] || "application/octet-stream" };
    if (ext === ".apk") h["Content-Disposition"] = 'attachment; filename="school-timetable.apk"';
    res.writeHead(200, h);
    res.end(buf);
  });
}).listen(PORT, () => console.log(`http://localhost:${PORT} 에서 실행 중`));
