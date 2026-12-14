/**
 * 쪽들이 같이 쓰는 그리기 조각: 값·때·표지·표·빈 상태·쪽 머리. Astryx 부품 위에 얇게 둔다.
 * 받은 글은 모두 React 글로 넣는다(dangerouslySetInnerHTML을 쓰지 않는다: 항목 글이 스크립트가 되지 않게, CSP도 같은 뜻).
 */
import { Badge } from "@astryxdesign/core/Badge";
import { BreadcrumbItem, Breadcrumbs } from "@astryxdesign/core/Breadcrumbs";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { Table, type TableColumn } from "@astryxdesign/core/Table";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { useEffect, useState, type ReactNode } from "react";
import { enc } from "./api";
import type { Tone } from "./words";

/** 지금 읽는 사람에게 알리기(화면 밖 aria-live 줄, index.html의 #live) */
export const say = (t: string) => { const l = document.getElementById("live"); if (l) l.textContent = t; };

const ID_LIKE = /^[a-z]+:[\w.-]+$/;
export const IdLink = ({ id }: { id: string }) => <a className="mono" href={"#/item/" + enc(id)}>{id}</a>;
export const Mono = ({ children }: { children: ReactNode }) => <span className="mono">{children}</span>;
export const Muted = ({ children }: { children: ReactNode }) => <span className="muted">{children}</span>;

/** 값 그리기: 빈 값은 "없음", 글 목록은 낱낱이(항목 id 모양이면 링크), 그 밖의 묶음은 JSON */
export function Val({ v }: { v: unknown }): ReactNode {
  if (v === null || v === undefined || v === "") return <Muted>없음</Muted>;
  const one = (x: unknown) => (typeof x === "string" && ID_LIKE.test(x) ? <IdLink id={x} /> : <span>{String(x)}</span>);
  if (Array.isArray(v) && v.every((x) => typeof x !== "object")) return <ul className="vals">{v.map((x, i) => <li key={i}>{one(x)}</li>)}</ul>;
  if (typeof v === "object") return <pre>{JSON.stringify(v, null, 2)}</pre>;
  return one(v);
}
export function When({ v }: { v: string | null | undefined }) {
  const d = new Date(v ?? "");
  if (!v || isNaN(d.getTime())) return <Val v={v} />;
  return <time dateTime={v} title={v}>{d.toLocaleString("ko-KR", { dateStyle: "medium", timeStyle: "short" })}</time>;
}

const BADGE = { ok: "success", warn: "warning", bad: "neutral", mine: "neutral" } as const;
/**
 * 표지: 상태·종류 한 낱말(Astryx Badge). tag 칸은 화면 점검이 읽는 표지다.
 * 색은 brander 방향 v1: 됨·주의는 상태 토큰, 나쁨은 흑백(글이 뜻을 진다), 빨강은 '나를 기다림'(mine) 하나
 */
export const Tag = ({ label, tone }: { label: string; tone?: Tone }) => (
  <span className={tone ? "tag " + tone : "tag"}><Badge label={label} variant={tone ? BADGE[tone] : "neutral"} /></span>
);

/**
 * 찾기: 머리줄의 찾기 칸 하나. 색인 줄을 거르는 말이라, 다른 쪽에서 쓰기 시작하면 색인으로 간다.
 * 말은 이 탭의 쪽 사이에 그대로 남는다(쪽을 옮겨도 칸이 비지 않게)
 */
let query = "";
const hearing = new Set<(q: string) => void>();
export function useQuery(): string {
  const [q, setQ] = useState(query);
  useEffect(() => { hearing.add(setQ); return () => { hearing.delete(setQ); }; }, []);
  return q;
}
export function Find() {
  const q = useQuery();
  const set = (v: string) => {
    query = v; hearing.forEach((f) => f(v));
    if (v && !/^#\/(index)?(\/|$)/.test(location.hash)) location.hash = "#/index";
  };
  return <form className="find" role="search" onSubmit={(e) => { e.preventDefault(); if (!/^#\/index/.test(location.hash)) location.hash = "#/index"; }}>
    <TextInput type="search" label="찾기" isLabelHidden value={q} onChange={set} placeholder="id나 한 줄로 찾기" startIcon="search" autoComplete="off" width="100%" />
  </form>;
}

/** 좁은 화면(폰)인가: 표를 줄 쌓기로 바꾸는 따위의 그리기만 가른다(CSS의 좁은 화면 기준과 같은 640px, 토큰 breakpoint.phone) */
const NARROW = "(max-width: 640px)";
export function useNarrow() {
  const [n, setN] = useState(() => matchMedia(NARROW).matches);
  useEffect(() => { const m = matchMedia(NARROW), f = () => setN(m.matches); m.addEventListener("change", f); return () => m.removeEventListener("change", f); }, []);
  return n;
}

/** 표: 열마다 이름과 값. 첫 열(key)에 그 줄을 여는 링크를 둔다(Astryx Table은 줄 누르기를 두지 않는다) */
export type Col<T> = { name: string; get: (r: T) => ReactNode; num?: boolean; key?: boolean; width?: TableColumn<Record<string, unknown>>["width"] };
export function Grid<T>({ caption, cols, rows, rowKey, phone }: { caption: string; cols: Col<T>[]; rows: T[]; rowKey: (r: T, i: number) => string; phone?: (r: T) => ReactNode }) {
  // 폰에서 칸이 많은 표는 줄 단위로 쌓는다(첫 줄 무엇, 둘째 줄 작게 나머지)
  const narrow = useNarrow();
  if (narrow && phone) return <ul className="stack" aria-label={caption}>{rows.map((r, i) => <li key={rowKey(r, i)}>{phone(r)}</li>)}</ul>;
  const data = rows.map((r, i) => ({ __id: rowKey(r, i), r }));
  const columns: TableColumn<(typeof data)[number]>[] = cols.map((c, i) => ({
    key: "c" + i, header: c.name, align: c.num ? "end" : "start", ...(c.width ? { width: c.width } : {}),
    renderCell: (d) => <span className={c.key ? "key" : undefined}>{wrap(c.get(d.r))}</span>,
  }));
  return <div className="grid" role="group" aria-label={caption}><Table data={data} columns={columns} idKey="__id" hasHover density="balanced" /></div>;
}
const wrap = (v: ReactNode) => (v === null || v === undefined || v === "" ? <Muted>없음</Muted> : v);

/** 빈 상태: 제목과 까닭 한 줄(장식 그림은 두지 않는다, brander 방향 v1) */
export function Empty({ title, why, actions }: { title: string; why: string; actions?: ReactNode }) {
  return <div className="empty" role="status"><EmptyState title={title} description={why} headingLevel={2} actions={actions} /></div>;
}

/** 쪽 머리: 이동 경로·제목(h1 하나)·한 줄 설명·오른쪽 동작 */
export function Head({ title, sub, crumbs, actions, meta }: { title: string; sub?: ReactNode; crumbs?: [string, string][]; actions?: ReactNode; meta?: ReactNode }) {
  return (
    <header className="head">
      {crumbs ? <nav className="crumb" aria-label="위치"><Breadcrumbs separator="›">{crumbs.map(([t, h]) => <BreadcrumbItem key={h} href={h}>{t}</BreadcrumbItem>)}</Breadcrumbs></nav> : null}
      <div className="head-row">
        <div className="head-text">
          <h1 tabIndex={-1}>{title}</h1>
          {meta ? <div className="meta">{meta}</div> : null}
          {sub ? <Text type="supporting" color="secondary" display="block">{sub}</Text> : null}
        </div>
        {actions ? <div className="acts">{actions}</div> : null}
      </div>
    </header>
  );
}
/** 구역 제목: 빈 구역은 "· 없음"으로 줄인다 */
export const H2 = ({ children, n, counted = true }: { children: string; n?: number; counted?: boolean }) =>
  <h2 className={n === 0 ? "none" : undefined}>{children}{n === undefined ? "" : n ? (counted ? " " + n : "") : " · 없음"}</h2>;

export const Raw = ({ v }: { v: unknown }) => <details className="raw"><summary>받은 그대로 보기(JSON)</summary><pre>{JSON.stringify(v, null, 2)}</pre></details>;
