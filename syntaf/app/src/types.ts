export interface User {
  id: number
  name: string
  display_name: string | null
  email: string
}

export interface Bookmark {
  id: number
  kind: Kind
  item_id: number
  book_id: number | null
  title: string | null
  note: string | null
  created_at?: string
}

export interface Note {
  id: number
  kind: Kind
  item_id: number
  book_id: number | null
  title: string | null
  body: string
  updated_at?: string
}

export interface HistoryRow {
  id: number
  kind: Kind
  item_id: number
  title: string | null
  visited_at: string
}

export type Mode = 'hadith' | 'service'

/** Which corpus is being read. `sunan` = جامع السنة النبوية (the original
 *  hadith/service corpora); `shamela` = المكتبة الشاملة. */
export type Source = 'sunan' | 'shamela'

/** Discriminator stored with bookmarks/notes/history. Kept compatible with
 *  the existing `hadith` / `service` modes and adds the Shamela corpus. */
export type Kind = Mode | 'shamela'

/* ---- المكتبة الشاملة (Shamela) ------------------------------------ */

export interface ShamelaStats {
  books: number
  authors: number
  categories: number
  pages: number
  titles: number
}

export interface ShamelaCategory {
  id: number
  name: string
  ord: number
}

export interface ShamelaBook {
  id: number
  title: string
  category: number
  categoryName: string
  author: string
  authorDeath: string
  date?: string | null
  printed?: string | null
  authors?: string | null
}

export interface ShamelaBookDetail {
  id: number
  title: string
  categoryName: string
  author: string
  authors?: string | null
  authorList: { id: number; name: string; death: string }[]
  pageCount: number
  titleCount: number
  printed?: string | null
  date?: string | null
}

export interface ShamelaTitle {
  id: string
  page: number
  parent: number | string
  body: string
}

export interface ShamelaPageLite {
  id: string
  page: number
  body: string
  foot: string | null
  part: string
  number: number
}

export interface ShamelaPage {
  id: string
  book: number
  page: number
  body: string
  foot: string | null
  part: string
  number: number
  bookName: string
  prev: { id: string; page: number } | null
  next: { id: string; page: number } | null
}

export interface ShamelaSearchResult {
  id: string
  book: number
  page: number
  bookName: string
  snip: string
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
  tarf?: string
  title?: string
  page?: number
  part?: number
}
