// Lee en este dispositivo el PDF de la Biblia Latinoamericana del usuario y lo separa
// en libros, capítulos y versículos. El texto nunca sale del dispositivo.
"use strict";

const HDR = {"Génesis":"Gen","Éxodo":"Exod","Levítico":"Lev","Números":"Num","Deuteronomio":"Deut","Josué":"Josh","Jueces":"Judg","Primer Libro de Samuel":"1Sam","Segundo Libro de Samuel":"2Sam","Primer Libro de los Reyes":"1Kgs","Segundo Libro de los Reyes":"2Kgs","Primer Libro de las Crónicas":"1Chr","Segundo Libro de las Crónicas":"2Chr","Esdras":"Ezra","Nehemías":"Neh","Primer Libro de los Macabeos":"1Macc","Segundo Libro de los Macabeos":"2Macc","Isaías":"Isa","Jeremías":"Jer","Ezequiel":"Ezek","Oseas":"Hos","Joel":"Joel","Amós":"Amos","Abdías":"Obad","Jonás":"Jonah","Miqueas":"Mic","Nahúm":"Nah","Habacuq":"Hab","Sofonías":"Zeph","Ageo":"Hag","Zacarías":"Zech","Malaquías":"Mal","Daniel":"Dan","Job":"Job","Proverbios":"Prov","Qohelet / Eclesiastés":"Eccl","Cantar de los Cantares":"Song","Rut":"Ruth","Lamentaciones":"Lam","Ester":"Esth","Tobías":"Tob","Judit":"Jdt","Baruc":"Bar","Sabiduría":"Wis","Sirácides":"Sir","Salmos":"Ps","Evangelio según San Mateo":"Matt","Evangelio según San Marcos":"Mark","Evangelio según San Lucas":"Luke","Evangelio según San Juan":"John","Hechos de los Apóstoles":"Acts","Carta a los Romanos":"Rom","Primera Carta a los Corintios":"1Cor","Segunda Carta a los Corintios":"2Cor","Carta a los Gálatas":"Gal","Carta a los Efesios":"Eph","Carta a los Filipenses":"Phil","Carta a los Colosenses":"Col","Primera Carta a los Tesalonicenses":"1Thess","Segunda Carta a los Tesalonicenses":"2Thess","Primera Carta a Timoteo":"1Tim","Segunda Carta a Timoteo":"2Tim","Carta a Tito":"Titus","Carta a Filemón":"Phlm","Carta a Filemon":"Phlm","Carta a los Hebreos":"Heb","Carta de Santiago":"Jas","Primera Carta de Pedro":"1Pet","Segunda Carta de Pedro":"2Pet","Carta de Judas":"Jude","Primera Carta de Juan":"1John","Segunda Carta de Juan":"2John","Tercera Carta de Juan":"3John","Apocalipsis":"Rev"};

const isNum = t => /^\d{1,3}$/.test(t);
const isPageNum = t => /^\d{1,4}$/.test(t);
const nextNonEmpty = (ls, i, k = 3) => { for (let j = i + 1; j < Math.min(ls.length, i + 1 + k); j++) { const x = ls[j].trim(); if (x) return x; } return ""; };
const prevNonEmpty = (ls, i, k = 3) => { for (let j = i - 1; j >= Math.max(0, i - k); j--) { const x = ls[j].trim(); if (x) return x; } return ""; };

/* ---------- 1. Texto de cada página (pdf.js) ---------- */
async function pdfPages(file, pdfjs, onProgress) {
  const data = new Uint8Array(await file.arrayBuffer());
  const doc = await pdfjs.getDocument({ data, disableFontFace: true, isEvalSupported: false }).promise;
  const pages = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const p = await doc.getPage(i);
    const tc = await p.getTextContent();
    let s = "", lastY = null;
    for (const it of tc.items) {
      const y = it.transform ? it.transform[5] : null;
      if (lastY !== null && y !== null && Math.abs(y - lastY) > 2 && !s.endsWith("\n")) s += "\n";
      s += it.str; if (it.hasEOL) s += "\n"; if (y !== null) lastY = y;
    }
    p.cleanup();
    pages.push(s);
    if (i % 10 === 0 || i === doc.numPages) onProgress(i / doc.numPages, `Leyendo página ${i} de ${doc.numPages}`);
  }
  await doc.destroy();
  return pages;
}

/* ---------- 2. Ordenar líneas como las espera el separador ---------- */
function pageLines(raw) {
  let ls = raw.replace(/:[A-Za-z]{1,2}:(?=\d)/g, " ").split("\n").map(l => l.replace(/\s+/g, " ").trim());
  while (ls.length && !ls[ls.length - 1]) ls.pop();
  // pdf.js pone el número de página al principio: pasarlo al final
  const first = ls.findIndex(x => x);
  if (first >= 0 && isPageNum(ls[first]) && ls.slice(first + 1).some(x => x)) { const pn = ls[first]; ls.splice(first, 1); ls.push(pn); }
  // palabras cortadas al final de la línea: "pala-" + "bra" → "palabra"; nombres compuestos "Bet-" + "Hogla" → "Bet-Hogla"
  for (let i = 0; i < ls.length - 1; i++) {
    const l = ls[i];
    if (/[A-Za-zÁÉÍÓÚÑáéíóúñü]-$/.test(l) && ls[i + 1]) {
      const m = ls[i + 1].match(/^(\S+)\s*(.*)$/); if (!m) continue;
      const keepHyphen = /^[A-ZÁÉÍÓÚÑ]/.test(m[1]);
      ls[i] = (keepHyphen ? l : l.slice(0, -1)) + m[1];
      ls[i + 1] = m[2];
    }
  }
  return ls.filter(Boolean);
}

/* ---------- 3. Agrupar páginas por libro ---------- */
function groupBooks(pages) {
  const P = pages.map(raw => { const ls = pageLines(raw); const hi = ls.findIndex(x => x); return { book: HDR[ls[hi]] || null, head: ls[hi], ls, hi, cont: false }; });
  P.forEach((p, i) => {
    if (p.book) return;
    let prev = null, next = null;
    for (let j = i - 1; j >= 0; j--) if (P[j].book && !P[j].cont) { prev = P[j].book; break; }
    for (let j = i + 1; j < P.length; j++) if (P[j].book) { next = P[j].book; break; }
    if (prev && prev === next) { p.book = prev; p.cont = true; }
    else if (next) { p.introFor = next; }     // introducción general antes de un libro
  });
  const lines = {}, extraIntro = {};
  for (const p of P) {
    let body = p.cont ? p.ls.slice() : p.ls.slice(p.hi + 1);
    while (body.length && !body[body.length - 1]) body.pop();
    if (body.length && isPageNum(body[body.length - 1])) body.pop();
    if (p.cont && body.length && isPageNum(body[0])) body = body.slice(1);
    if (p.book) (lines[p.book] = lines[p.book] || []).push(...body);
    else if (p.introFor && p.introFor !== "Gen" && p.head && !isPageNum(p.head)) (extraIntro[p.introFor] = extraIntro[p.introFor] || []).push(p.head, ...body);
  }
  return { lines, extraIntro };
}

/* ---------- 4. Arreglos de números de capítulo ---------- */
function fixCh1(ls) {
  const marks = [], two = [];
  ls.forEach((l, i) => { if (l === "1") marks.push(i); if (l === "2") two.push(i); });
  if (marks.length && (!two.length || marks[0] < two[0])) return ls;
  if (!two.length) return ls;
  const k = two[0]; let best = null, bestn = 0;
  for (let j = k - 1; j >= 0; j--) {
    if (/^1\s+\S/.test(ls[j])) {
      const txt = ls.slice(j, k).join(" "); let n = 1;
      for (const m of txt.matchAll(/(?:(?<=\s)|^)(\d{1,3})\s/g)) if (+m[1] === n + 1) n++;
      if (n > bestn) { bestn = n; best = j; }
    }
  }
  if (best !== null && bestn >= 3) return [...ls.slice(0, best), "1", ...ls.slice(best)];
  for (let j = 0; j < k; j++) {
    const txt = ls.slice(j, Math.min(k, j + 6)).join(" ");
    if (/(?:(?<=\s)|^)2\s/.test(ls[j]) && /(?:(?<=\s)|^)3\s.*(?:(?<=\s)|^)4\s/.test(txt)) {
      let st = j;
      while (st > 0 && ls[st - 1] && !/[.:»”]$/.test(ls[st - 1]) && j - st < 3) st--;
      return [...ls.slice(0, st), "1", ...ls.slice(st)];
    }
  }
  return ls;
}
function fixMissing(ls) {
  let changed = true, guard = 0;
  while (changed && guard++ < 50) {
    changed = false;
    const marks = []; ls.forEach((l, i) => { if (isNum(l)) marks.push([i, +l]); });
    let last = 0, lastIdx = null;
    for (const [i, n] of marks) {
      if (n === last + 1) { last = n; lastIdx = i; }
      else if (n === last + 2 && lastIdx !== null) {
        for (let j = lastIdx + 5; j < i; j++) {
          const t = ls[j]; const m1 = t.match(/(?:(?<=[\s.»”!?])|^)1\s/);
          if (m1) {
            const txt = t.slice(m1.index) + " " + ls.slice(j + 1, j + 4).join(" ");
            if (/(?:(?<=\s)|^)2\s.*(?:(?<=\s)|^)3\s/.test(txt)) {
              if (m1.index > 0) ls = [...ls.slice(0, j), t.slice(0, m1.index), String(last + 1), t.slice(m1.index), ...ls.slice(j + 1)];
              else ls = [...ls.slice(0, j), String(last + 1), ...ls.slice(j)];
              changed = true; break;
            }
          }
        }
        break;
      }
    }
  }
  return ls;
}

/* ---------- 5. Separar capítulos y versículos ---------- */
const TOK = /(?:(?<=[\s«“¿¡(—])|^)(\d{1,3})(?:-(\d{1,3}))?(?:\s+|(?=[«“¿¡(A-ZÁÉÍÓÚÑ]))(?=[^\d\s])/g;
function parseBook(ls) {
  let ch = 0, v = 0, pending = null; const book = {}; const intro = []; let headings = 0;
  const put = (c, vv, s) => { if (c > 0 && vv > 0) { book[c] = book[c] || {}; book[c][vv] = ((book[c][vv] || "") + " " + s).trim(); } };
  for (let li = 0; li < ls.length; li++) {
    const t = ls[li]; if (!t) continue;
    if (isNum(t)) {
      const n = +t, nl = nextNonEmpty(ls, li);
      const startsOne = /^1\b/.test(nl) || !/^\d/.test(nl);
      if (n === ch + 1 && (n !== v + 1 || startsOne || ch === 0)) { pending = ch + 1; continue; }
      if (n === ch + 2 && ch > 0 && startsOne && v >= 3 && n !== v + 1) { pending = n; continue; }
      if (ch > 0 && v + 1 <= n && n <= v + 3) { v = n; continue; }
    }
    if (ch === 0 && !pending) { intro.push(t); continue; }
    if (ch > 0 && t.length < 70 && !/[.,;:!?»”…)\]]$/.test(t) && !/^\d/.test(t)) {
      const prevl = prevNonEmpty(ls, li), nl = nextNonEmpty(ls, li), m = nl.match(/^(\d{1,3})\b/);
      if (/[.!?»”:]$/.test(prevl) && m && [v + 1, v + 2, 1, ch + 1].includes(+m[1])) { headings++; continue; }
    }
    let pos = 0; const toks = [...t.matchAll(TOK)];
    for (let k = 0; k < toks.length; k++) {
      const m = toks[k]; const n = +m[1], n2 = m[2] ? +m[2] : n; const end = m.index + m[0].length;
      if (pending && n === 1) {
        if (pos < m.index) put(ch, v, t.slice(pos, m.index));
        ch = pending; pending = null; v = n2; pos = end;
        for (let x = 1; x < n2; x++) put(ch, x, "");
        continue;
      }
      const exp = v + 1;
      const ahead = toks.slice(k + 1).find(x => x.index >= end);
      if (ch > 0 && (n === exp || (exp < n && n <= exp + 2) || (exp < n && n <= exp + 8 && ahead && +ahead[1] === n2 + 1))) {
        put(ch, v, t.slice(pos, m.index)); v = n2; pos = end;
      }
    }
    const rest = t.slice(pos);
    if (pending && pos === 0 && rest) { ch = pending; pending = null; v = 1; }
    put(ch, v, rest);
  }
  return { book, intro, headings };
}

/* ---------- 6. Párrafos de las introducciones ---------- */
function paragraphs(lines) {
  const ls = lines.filter(x => x && !isPageNum(x));
  if (!ls.length) return [];
  const lens = ls.map(l => l.length).sort((a, b) => a - b), med = lens[Math.floor(lens.length / 2)] || 60;
  const out = []; let cur = "";
  for (const l of ls) {
    cur += (cur ? " " : "") + l;
    if (/[.:!?»”]$/.test(l) && l.length < med * 0.85) { out.push(cur); cur = ""; }
    else if (!/[.,;:!?»”]$/.test(l) && l.length < 60 && !cur.includes(" ", l.length)) { /* título */ }
  }
  if (cur) out.push(cur);
  return out;
}

/* ---------- Todo junto ---------- */
export async function importarLatinoamericana(file, ref, pdfjs, onProgress) {
  const pages = await pdfPages(file, pdfjs, (f, msg) => onProgress(f * 0.85, msg));
  onProgress(0.88, "Separando libros, capítulos y versículos…");
  await new Promise(r => setTimeout(r, 30));
  const { lines, extraIntro } = groupBooks(pages);
  const found = Object.keys(lines).length;
  if (found < 60) throw new Error("formato");
  const books = [], filled = [], stats = { verses: 0, headings: 0, books: found };
  for (const rb of ref.books) {
    const ls = lines[rb.id] ? fixMissing(fixCh1(lines[rb.id])) : [];
    const { book, intro, headings } = parseBook(ls);
    stats.headings += headings;
    const nCh = Math.max(rb.c.length, ...Object.keys(book).map(Number), 0);
    const c = [];
    for (let ci = 1; ci <= nCh; ci++) {
      const vs = book[ci];
      if (!vs || !Object.keys(vs).length) {
        // Capítulos de más al final por numeración distinta (p. ej. Malaquías 4 va dentro del 3): no se agregan
        const found = Object.keys(book).map(Number), lastFound = Math.max(0, ...found);
        if (ci > lastFound) {
          const lv = book[lastFound] ? Object.keys(book[lastFound]).length : 0, rv = (rb.c[lastFound - 1] || []).length;
          if (lv > rv * 1.2) break;
        }
        // capítulo que no viene en el PDF: se usa el de la versión de respaldo
        c.push((rb.c[ci - 1] || []).slice()); filled.push(rb.id + "." + ci); continue;
      }
      const mx = Math.max(...Object.keys(vs).map(Number)); const arr = [];
      for (let x = 1; x <= mx; x++) arr.push(vs[x] || "");
      stats.verses += arr.filter(Boolean).length;
      c.push(arr);
    }
    books.push({ id: rb.id, n: rb.n, a: rb.a, s: rb.s, c, intro: paragraphs([...(extraIntro[rb.id] || []), ...intro]) });
  }
  onProgress(1, "Listo");
  return { name: "Biblia Latinoamericana", short: "Latinoamericana", books, filled, stats, ts: Date.now() };
}
