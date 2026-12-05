// 방학 사수 대작전 — 전체 랭킹 저장소 (Netlify Functions + Netlify Blobs)
// GET    /api/scores  → 모든 선생님의 최고 기록 목록
// POST   /api/scores  → 한 판 결과 저장 (더 좋은 기록일 때만 최고 기록 교체, 도전 횟수 +1)
// DELETE /api/scores  → 전체 기록 초기화 (환경 변수 ADMIN_KEY와 같은 x-admin-key 헤더가 있어야 함)
import { getStore } from "@netlify/blobs";

const PMAX = [300, 20, 58, 58], TMAX = 60 + 180 * 2; // 1단계 광클 300회 · 2단계 서류 20건 · 3단계 58글자

function clean(x) {
  if (!x || typeof x.n !== "string" || !x.n.trim() || x.v !== 3) return null;
  const s = Math.max(0, Math.min(3, Math.floor(+x.s || 0)));
  return {
    v: 3,
    n: x.n.trim().slice(0, 12),
    c: x.c === "테크니" ? "테크니" : "에크니",
    s,
    t: Math.max(0, Math.min(TMAX, Math.round(+x.t || 0))),
    e: Math.max(0, Math.min(999, Math.round(+x.e || 0))),
    p: Math.max(0, Math.min(PMAX[s], Math.round(+x.p || 0))),
  };
}
function better(a, b) {
  if (!b) return true;
  if (a.s !== b.s) return a.s > b.s;
  if (a.p !== b.p) return a.p > b.p;
  if (a.t !== b.t) return a.t < b.t;
  return a.e < b.e;
}
const json = (d, status = 200) =>
  new Response(JSON.stringify(d), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });

export default async (req) => {
  const store = getStore({ name: "bangak-scores", consistency: "strong" });

  if (req.method === "GET") {
    const { blobs } = await store.list({ prefix: "p/" });
    const rows = await Promise.all(blobs.map((b) => store.get(b.key, { type: "json" }).catch(() => null)));
    return json(rows.filter(Boolean));
  }

  if (req.method === "POST") {
    let body;
    try { body = await req.json(); } catch { return json({ error: "bad json" }, 400); }
    const id = String(body?.id || "").replace(/[^a-z0-9-]/gi, "").slice(0, 60);
    const r = clean(body);
    if (id.length < 8 || !r) return json({ error: "bad record" }, 400);
    const key = "p/" + id;
    const prev = await store.get(key, { type: "json" }).catch(() => null);
    const pc = prev ? clean(prev) : null;
    const keep = better(r, pc) ? r : pc;
    const out = { ...keep, n: r.n, id, a: ((prev && +prev.a) || 0) + 1, at: Date.now() };
    await store.setJSON(key, out);
    return json(out);
  }

  if (req.method === "DELETE") {
    const admin = process.env.ADMIN_KEY;
    if (!admin) return json({ error: "ADMIN_KEY not set" }, 501);
    if (req.headers.get("x-admin-key") !== admin) return json({ error: "forbidden" }, 403);
    const { blobs } = await store.list({ prefix: "p/" });
    await Promise.all(blobs.map((b) => store.delete(b.key)));
    return json({ deleted: blobs.length });
  }

  return json({ error: "method not allowed" }, 405);
};

export const config = { path: "/api/scores" };
