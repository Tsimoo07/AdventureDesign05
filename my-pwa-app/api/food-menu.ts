import type { IncomingMessage, ServerResponse } from "node:http";
import { parse, type HTMLElement } from "node-html-parser";

const source = "https://mobileadmin.cnu.ac.kr/food/index.jsp";
const clean = (cell: HTMLElement) => cell.text.replace(/\s+/g, " ").trim();

export function parseFoodMenu(html: string) {
  const root = parse(html);
  const table = root.querySelector("table.menu-tbl");
  const date = root.querySelector(".menu-navi .term")?.text.trim();
  if (!table || !date || !/^\d{4}\.\d{2}\.\d{2}$/.test(date)) throw Error("식단표 형식 오류");

  const columns = table.querySelectorAll("thead th").flatMap(th =>
    Array<string>(Number(th.getAttribute("colspan") || 1)).fill(clean(th)));
  const halls = columns.flatMap((name, column) => /학생회관/.test(name) ? [{
    name, column, meals: [] as { period: string; lines: string[] }[], external: false,
  }] : []);
  if (!halls.length) throw Error("학생회관 열 없음");

  // 제1학생회관의 안내 셀은 여러 끼니를 가로질러 rowspan=100으로 병합된다.
  const spans: { cell: HTMLElement; until: number }[] = [];
  let studentRows = 0;
  for (const [row, tr] of table.querySelectorAll("tbody tr").entries()) {
    let column = 0;
    for (const cell of tr.querySelectorAll("td,th")) {
      while (spans[column]?.until > row) column++;
      const width = Number(cell.getAttribute("colspan") || 1);
      const until = row + Number(cell.getAttribute("rowspan") || 1);
      for (let i = 0; i < width; i++) spans[column++] = { cell, until };
    }
    if (spans[1]?.until <= row || !spans[1] || clean(spans[1].cell) !== "학생") continue;
    studentRows++;
    for (const hall of halls) {
      const entry = spans[hall.column];
      if (!entry || entry.until <= row) throw Error("식당 열 누락");
      if (entry.cell.querySelector("a") && clean(entry.cell).includes("메뉴운영내역")) {
        hall.external = true;
        continue;
      }
      const lines = entry.cell.structuredText.split(/\n+/).map(line => line.trim()).filter(Boolean);
      hall.meals.push({ period: clean(spans[0].cell), lines });
    }
  }
  if (!studentRows && table.querySelector("tbody li")) throw Error("학생 식단 구분 오류");
  const operatingMenu = html.match(/const url\s*=\s*'(https:\/\/cnuit\.cnu\.ac\.kr\/checkMenu\.jsp\?[^']+)'/)?.[1] ?? source;
  return { date, halls: halls.map(({name, meals, external}) => ({name, meals, link: external ? operatingMenu : null})) };
}

export default async function foodMenu(req: IncomingMessage, res: ServerResponse) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    res.writeHead(405).end("{}");
    return;
  }
  try {
    const response = await fetch(source, { signal: AbortSignal.timeout(8000) });
    if (!response.ok) throw Error("식단 조회 실패");
    const menu = parseFoodMenu(await response.text());
    res.setHeader("Cache-Control", "public, max-age=60, s-maxage=300");
    res.end(JSON.stringify(menu));
  } catch {
    res.setHeader("Cache-Control", "no-store");
    res.writeHead(502).end(JSON.stringify({error: "충남대 식단표를 불러오지 못했어요."}));
  }
}
