export type Mode = 'hadith' | 'service'

/** Top-level data source: the hadith corpus or the Shamela library. */
export type Source = 'hadith' | 'shamela'

export interface ShamelaCategory {
  id: number
  name: string
  ord: number
}

export interface ShamelaBook {
  id: number
  title: string
  category: number
  categoryName?: string
  author?: string
  authorDeath?: string
  date?: string
  printed?: string
  authors?: number[]
}

export interface ShamelaBookInfo {
  id: number
  title: string
  categoryName?: string
  author?: string
  authors?: number[]
  authorList?: { id: number; name: string; death?: string }[]
  pageCount?: number
  titleCount?: number
  printed?: string
  date?: string
}

export interface ShamelaTitleNode {
  id: string
  page: number
  parent: number
  body: string
}

export interface ShamelaPageRow {
  id: string
  page: number
  body: string
  foot?: string
  part?: number
  number?: number
}

export interface ShamelaPage extends ShamelaPageRow {
  book: number
  bookName?: string
  prev: { id: string; page: number } | null
  next: { id: string; page: number } | null
}

export interface ShamelaSearchRow {
  id: string
  book: number
  page: number
  bookName?: string
  snip?: string
}

export interface User {
  id: number
  name: string
  display_name: string | null
  email: string
}

export interface Bookmark {
  id: number
  kind: Mode
  item_id: number
  book_id: number | null
  title: string | null
  note: string | null
  created_at?: string
}

export interface Note {
  id: number
  kind: Mode
  item_id: number
  book_id: number | null
  title: string | null
  body: string
  updated_at?: string
}

export interface HistoryRow {
  id: number
  kind: Mode
  item_id: number
  title: string | null
  visited_at: string
}

export interface BookRow {
  id: number
  title: string
  total?: number
  hadiths?: number
  leaves?: number
}

export interface TreeRow {
  id: number
  ord: number
  parent: number
  isLeaf: number
  l: number
  r: number
  section: string
  chapter: string
  number?: string
  page: number
  part: number
  tarf: string
  takhreej?: string
  content?: string
}

export interface Item extends TreeRow {
  book: number
  bookName: string
  content: string
  printed1?: string
  printed2?: string
  isParagraph?: number
  next: { id: number; tarf: string } | null
  prev: { id: number; tarf: string } | null
}

export interface Chapter {
  id: number
  book: number
  bookName: string
  parent: number
  isLeaf: number
  section: string
  chapter: string
  page: number
  part: number
  tarf: string
  number: string
  content: string
  kind: Mode
  isChapter?: boolean
  items: TreeRow[]
  next: { id: number; tarf: string } | null
  prev: { id: number; tarf: string } | null
}

export interface ServiceRowLite {
  id: number
  bookId: number
  bookName?: string
  title?: string
  tarf?: string
  number?: string
  page?: number
  part?: number
  score?: number
  label?: string
  kind?: Mode
}

export interface HadithServices {
  id: number
  book: number
  bookName: string
  tarf: string
  number: string
  page: number
  part: number
  content: string
  state: Record<string, unknown>
  takhrijBooks: { bookId: number; title: string; author: string; death: string; n: number }[]
  takhrijItems: ServiceRowLite[]
  parallels: ServiceRowLite[]
  judgments: { say: string; scientist: string; sayId: number; sid: number | null }[]
  groups: { type: number; title: string; items: { sid: number; bookId: number; bookName: string; tarf: string; page: number; part: number; snippet: string }[] }[]
  isnads: { id: number; stype: number; hcount: number; chain: { id: number; name: string; kunia: string; death: string }[]; typeNames: string[] }[]
  subjects: { id: number; title: string }[]
  comparisons: ServiceRowLite[]
  shawahed: number
  shawahedItems: ServiceRowLite[]
  modrag: boolean
  compound: { id: number; matn: string; asaned: string }[]
}

export interface Rawy {
  ID: number
  Name: string
  Kunia?: string
  DeathYear?: string
  Tabaqa?: string
  HadithsCount?: number
  Information?: string
  translations?: InfoItem[]
  says?: { id: number; say: string; scientist: string; sid: number | null }[]
  garh?: { text: string; taqreeb: number; sayId: number }[]
  shuyukh?: { id: number; name: string; death: string; count: number }[]
  talamiz?: { id: number; name: string; death: string; count: number }[]
  books?: { bookId: number; title: string }[]
}

export interface InfoItem {
  id?: number
  sid?: number
  bookId?: number
  bookName?: string
  book?: number
  tarf?: string
  title?: string
  content?: string
  number?: string
  page?: number
  part?: number
}

export interface SearchRow {
  kind: Mode
  id: number
  snip?: string
  book?: number
  bookName?: string
  section?: string
  chapter?: string
  number?: string
  page?: number
  isLeaf?: number
}

export interface RawyRow {
  id: number
  name: string
  kunia: string
  death: string
  tabaqa: string
  count?: number
}

export interface PageView {
  id: number
  book: number
  bookName: string
  page: number
  part: number
  items: { id: number; tarf: string; number?: string; isLeaf: number; content: string }[]
  nextPage: { firstId: number } | null
  prevPage: { firstId: number } | null
}
