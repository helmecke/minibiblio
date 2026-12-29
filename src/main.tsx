import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { Dialog } from "@base-ui/react/dialog";
import { ArrowLeft, ArrowRight, BookOpen, CalendarClock, ChartColumn, Check, ChevronRight, ClipboardCheck, DatabaseBackup, FileSpreadsheet, Languages, Library, Moon, Receipt, Search, Settings, Sun, Users, X } from "lucide-react";
import "@fontsource-variable/public-sans";
import "@fontsource-variable/source-serif-4";
import "./theme.css";
import "./style.css";
import "./tailwind.css";
import type { Book, Patron, LibraryApi } from "./api";
import { browserApi } from "./browser-api";
import { translate, type Language, type MessageKey } from "./i18n";
import { errorMessage, reasonKeys } from "./validation";
import { catalogTypes, defaultLoanPeriods, localDate, type CatalogType } from "./domain";
import { formatAmount, MAX_COPIES } from "./acquisitions";
import type { ParityApi } from "./api";
import Acquisitions from "./screens/Acquisitions";
import CatalogEditor from "./screens/CatalogEditor";
import CsvImport from "./screens/CsvImport";
import Patrons, { noPeople, noPerson, type People } from "./screens/Patrons";
import { noLending } from "./screens/Lending";
import Reports from "./screens/Reports";
import SettingsScreen from "./screens/SettingsScreen";
import Stocktake from "./screens/Stocktake";
import LegacyImport, { type LegacyImportApi } from "./LegacyImport";
import RetireDialog from "./RetireDialog";
import EditDialog from "./EditDialog";
import LabelDialog from "./LabelDialog";
import DiscardDialog from "./DiscardDialog";
import { hasUnsaved, useUnsaved } from "./unsaved";
import { wrapTitle } from "./wrap-title";
import { searchMedia } from "./media-search";
import { compareBy, filterMedia, filterValues, noFilters, sortKeys, type ListFilters, type SortKey } from "./catalog-list";
import { calendarDay, isOnShelf, lastLoanDate, reviewBoundary, reviewPeriods, unusedMedia } from "./collection-review";
import { spineColor } from "./spine";
import Cover, { itemCover } from "./Cover";
import BorrowerField from "./BorrowerField";
import Status, { mediaStatus } from "./Status";
import { ignoreRepeat, type LoanActions } from "./LoanRow";
import Loans from "./screens/Loans";

const unavailable = async (): Promise<never> => { throw new Error("Desktop bridge unavailable"); };
const missingBridge: LibraryApi = { listBooks: unavailable, listPatrons: unavailable, checkout: unavailable, returnBook: unavailable, undoReturn: unavailable, extendLoan: unavailable };
const browserMode = import.meta.env.DEV && !window.library;
const api = window.library ?? (import.meta.env.DEV ? browserApi : missingBridge);
type MediaView = "all" | "retired";
const tools = ["acquisitions", "reports", "stocktake", "csv", "settings", "migration"] as const;
type Tool = (typeof tools)[number];
type Screen = "catalog" | "loans" | "patrons" | Tool;
const sortLabels: Record<SortKey, MessageKey> = { title: "title", author: "author", number: "itemNumberColumn", callNumber: "call_number", year: "publicationYear", series: "sortSeries" };
const valueFilters = [["category", "category"], ["location", "location"], ["language", "language"]] as const;
const screenLabels: Record<Screen, MessageKey> = { catalog: "catalog", loans: "loansWorkspace", patrons: "patrons", acquisitions: "acquisitions", reports: "reports", stocktake: "stocktake", csv: "csvFiles", settings: "settings", migration: "migration" };
const screenIcons: Record<Screen, typeof Library> = { catalog: Library, loans: CalendarClock, patrons: Users, acquisitions: Receipt, reports: ChartColumn, stocktake: ClipboardCheck, csv: FileSpreadsheet, settings: Settings, migration: DatabaseBackup };
/** The return the notice is about. A refused Undo leaves only the message naming the medium. */
type Returned = { id: string; title: string; refused?: boolean };
function App() {
  const [books, setBooks] = useState<Book[]>([]);
  const [patrons, setPatrons] = useState<Patron[]>([]);
  const [screen, setScreen] = useState<Screen>("catalog");
  const [mediaView, setMediaView] = useState<MediaView>("all");
  const retiredView = mediaView === "retired";
  /** The copies the retire dialog is open for. */
  const [retiring, setRetiring] = useState<Book[] | null>(null);
  /** Where focus goes when the retire dialog closes. */
  const retireFocus = useRef<HTMLElement | null>(null);
  const selectionBar = useRef<HTMLDivElement>(null);
  /** The dialog that edits the selected copies. */
  const [editing, setEditing] = useState(false);
  /** Where focus goes when it closes. */
  const editFocus = useRef<HTMLElement | null>(null);
  /** The copies the label dialog is open for. */
  const [labelling, setLabelling] = useState<Book[] | null>(null);
  /** Where focus goes when it closes. */
  const labelFocus = useRef<HTMLElement | null>(null);
  const backButton = useRef<HTMLButtonElement>(null);
  /** Copies selected for retiring or editing. Search and filter keep it; leaving the list of all media clears it. */
  const [selection, setSelection] = useState<ReadonlySet<string>>(new Set<string>());
  // Copies that have since been retired or deleted drop out.
  useEffect(() => { setSelection(current => new Set(books.filter(item => current.has(item.id) && !item.retirement).map(item => item.id))); }, [books]);
  const [catalogEditor, setCatalogEditor] = useState<string | null>(null);
  /** The record the open editor fills another copy from. */
  const [copyOf, setCopyOf] = useState<string | undefined>();
  function openEditor(id: string, source?: string) { setCopyOf(source); setCatalogEditor(id); }
  // Kept in the renderer profile: a preference of this computer, not library data. Unknown values are ignored.
  const [language, setLanguage] = useState<Language>(() => localStorage.getItem("language") === "en" ? "en" : "de");
  const t = (key: MessageKey) => translate(language, key);
  const [selected, setSelected] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [loanQuery, setLoanQuery] = useState("");
  const [people, setPeople] = useState<People>(noPeople);
  const changePeople = (change: Partial<People>) => setPeople(current => ({ ...current, ...change }));
  const person = screen === "patrons" ? people.records.find(record => record.id === people.person) : undefined;
  const personName = person && `${person.first_name} ${person.last_name}`;
  // Registered here, so that it counts also while a medium opened from the person page is on screen.
  // Only what the page shows counts: nothing without collected media, or for who may not borrow.
  useUnsaved(person?.status === "active" && people.lending.items.length ? people.lending : null, noLending);
  const [onlyAvailable, setOnlyAvailable] = useState(false);
  /** The "Not borrowed for" filter. The period stays chosen while the application runs. */
  const [onlyUnused, setOnlyUnused] = useState(false);
  const [unusedYears, setUnusedYears] = useState(3);
  const [filters, setFilters] = useState<ListFilters>(noFilters);
  /** Empty for the standard order. */
  const [sort, setSort] = useState<SortKey | "">("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  // The list's summary is announced once a filter changes, not while the search is typed.
  const [announce, setAnnounce] = useState(false);
  const [theme, setTheme] = useState<"light" | "dark">(() => localStorage.getItem("theme") === "dark" ? "dark" : "light");
  const [checkingOut, setCheckingOut] = useState(false);
  /** Chosen anew in every checkout dialog. */
  const [borrower, setBorrower] = useState<Patron | null>(null);
  const borrowerInput = useRef<HTMLInputElement>(null);
  const [dueDays, setDueDays] = useState(14);
  const [periods, setPeriods] = useState(() => defaultLoanPeriods().available_periods);
  const [loanNotes, setLoanNotes] = useState("");
  /** Typed on the item page; saved with the return from there. */
  const [returnNote, setReturnNote] = useState("");
  useUnsaved(returnNote, "");
  /** Apart from `notice`: it stays across screens until dismissed, replaced or used. */
  const [returned, setReturned] = useState<Returned | null>(null);
  const undoButton = useRef<HTMLButtonElement>(null);
  /** When a return moved the focus to Undo. */
  const undoFocused = useRef(0);
  const itemTitle = useRef<HTMLHeadingElement>(null);
  /** Raised after every change to loans, for screens that load their own data. */
  const [loanRevision, setLoanRevision] = useState(0);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState<MessageKey | null>(null);
  const [busy, setBusy] = useState(false);
  const actionButton = useRef<HTMLButtonElement>(null);
  const appElement = useRef<HTMLDivElement>(null);
  const book = books.find((item) => item.id === selected);
  const searchInput = useRef<HTMLInputElement>(null);
  // Only at start: coming back to the list later must not move the focus.
  useEffect(() => { searchInput.current?.focus(); }, []);
  const main = useRef<HTMLElement>(null);
  /** What `#main` shows; it scrolls all of them. */
  const view = book ? "item" : catalogEditor ? "editor" : person ? "person" : screen;
  /** Where a view was left for a record or the editor, to return there. Any other view starts at its top. */
  const scrolls = useRef(new Map<string, number>());
  useLayoutEffect(() => {
    main.current!.scrollTop = scrolls.current.get(view) ?? 0;
    scrolls.current.delete(view);
  }, [view, selected, catalogEditor]);
  function leaveView() { scrolls.current.set(view, main.current!.scrollTop); }
  function openRecord(id: string) { leaveView(); setSelected(id); setNotice(""); }
  function openPerson(id: string) { leaveView(); changePeople({ person: id, loans: null }); }
  /** The question before the search shortcut drops changed input. */
  const [discarding, setDiscarding] = useState(false);
  /** Where focus goes when that question closes. */
  const discardFocus = useRef<HTMLElement | null>(null);
  const [searchRequest, setSearchRequest] = useState(0);
  // After the effect above, so that the search is in view whatever the list had restored.
  useLayoutEffect(() => {
    if (!searchRequest) return;
    main.current!.scrollTop = 0;
    searchInput.current?.focus();
    searchInput.current?.select();
  }, [searchRequest]);
  /** Ctrl+F: the catalog search. Inside Catalog the view and filters stay. */
  function openSearch() {
    if (screen !== "catalog") navigate("catalog");
    else { scrolls.current.clear(); setSelected(null); setCatalogEditor(null); }
    setSearchRequest(count => count + 1);
  }
  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      // AltGr reports Ctrl+Alt on Windows, so Alt never counts.
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || event.key.toLowerCase() !== "f") return;
      event.preventDefault();
      if (checkingOut || retiring || editing || labelling || discarding) return;
      if (!hasUnsaved()) return openSearch();
      discardFocus.current = document.activeElement as HTMLElement | null;
      setDiscarding(true);
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  });
  function discardAndSearch() {
    flushSync(openSearch);
    discardFocus.current = searchInput.current;
    setDiscarding(false);
  }
  useEffect(() => { document.documentElement.lang = language; localStorage.setItem("language", language); }, [language]);
  useEffect(() => { localStorage.setItem("theme", theme); }, [theme]);
  // Messages belong to the view that caused them. The return notice with its Undo stays.
  useLayoutEffect(() => { setError(null); setNotice(""); setReturned(current => current?.refused ? null : current); }, [screen, mediaView, selected, catalogEditor, people.person]);
  useEffect(() => { setReturnNote(""); }, [screen, selected]);
  // The bridge keeps its identity: a new one would reload the open screen and drop unsaved edits.
  const parityApi: ParityApi | undefined = window.library?.parity;
  useEffect(() => {
    Promise.all([api.listBooks(), api.listPatrons()]).then(([items, people]) => {
      setBooks(items); setPatrons(people);
    }).catch(() => setError("loadFailed"));
  }, []);
  // Desktop only, and not for the retired view. Ordered before the search, so that exact hits stay first.
  const reviewing = onlyUnused && mediaView === "all" && Boolean(window.library);
  const today = new Date();
  const boundary = reviewBoundary(unusedYears, today);
  // Retired copies appear only in their own view and never count as available.
  const inView = books.filter(item => Boolean(item.retirement) === retiredView);
  // The search comes after every filter, so that a filtered-out copy cannot outrank a listed one.
  const { matching, lackingAge } = filterMedia((reviewing ? unusedMedia(books, unusedYears, today) : books).filter(item =>
    Boolean(item.retirement) === retiredView && (!onlyAvailable || (!item.retirement && mediaStatus(item) === "available"))
  ), filters);
  // While "Not borrowed for" is on, the standard order is its own: the longest unused first.
  const filtered = searchMedia(matching, query, sort ? compareBy(sort, today) : reviewing ? "input" : undefined);
  const ageHidden = searchMedia(lackingAge, query).length;
  const narrowed = Object.values(filters).some(Boolean);
  const filtering = narrowed || onlyAvailable || reviewing;
  /** A set filter keeps its row open, so that none is ever hidden. */
  const filterRow = filtersOpen || narrowed;
  const changeFilters = (change: Partial<ListFilters>) => {
    // The row stays when its last filter is emptied.
    setFiltersOpen(true);
    setAnnounce(true);
    setFilters(current => ({ ...current, ...change }));
  };
  function clearFilters() {
    setOnlyAvailable(false); setOnlyUnused(false); setFilters(noFilters); setAnnounce(true);
  }
  const selectable = mediaView === "all" && Boolean(window.library);
  const chosen = books.filter(item => selection.has(item.id) && !item.retirement);
  const displayed = new Set(filtered);
  const hidden = chosen.filter(item => !displayed.has(item)).length;
  const chosenOnLoan = chosen.filter(item => !canRetire(item)).length;
  /** Selecting and editing have no limit, retiring does. */
  const tooManyToRetire = chosen.length > MAX_COPIES;
  const allShownSelected = filtered.every(item => selection.has(item.id));
  function selectShown() {
    setSelection(current => new Set([...current, ...filtered.map(item => item.id)]));
    // The button is disabled now and would drop the focus.
    selectionBar.current?.focus();
  }
  const summary = <>{filtered.length} {t(filtered.length === 1 ? "itemCountOne" : "itemCountMany")} {t("shown")}{browserMode && <> · {t("sampleCatalog")}</>}{reviewing && <> · {translate(language, "unusedSince", { date: boundary })}</>}{ageHidden > 0 && <> · {translate(language, "ageHidden", { count: String(ageHidden) })}</>}</>;
  function toggle(id: string) {
    setSelection(current => { const next = new Set(current); if (!next.delete(id)) next.add(id); return next; });
  }
  function openLabels(copies: Book[], trigger: HTMLElement) {
    labelFocus.current = trigger;
    setLabelling(copies);
  }
  function openRetire(copies: Book[], trigger: HTMLElement) {
    retireFocus.current = trigger;
    setRetiring(copies);
  }
  function navigate(next: Screen) {
    scrolls.current.clear();
    main.current!.scrollTop = 0;
    setScreen(next); setCatalogEditor(null); setSelected(null); setSelection(new Set()); setQuery(""); setLoanQuery(""); changePeople({ query: "", ...noPerson }); setNotice(""); setError(null);
    if (next === "catalog") {
      setMediaView("all");
      setOnlyAvailable(false);
      setOnlyUnused(false);
      setFilters(noFilters);
      setSort("");
      setFiltersOpen(false);
      setAnnounce(false);
    }
    // Loans may have become overdue since the last load.
    if (next === "catalog" || next === "loans" || next === "patrons") {
      void Promise.all([api.listBooks(), api.listPatrons()]).then(([items, people]) => {
        setBooks(items); setPatrons(people);
      }).catch(() => setError("loadFailed"));
    }
  }
  // Loans may have become overdue since the last load.
  function showMedia(next: MediaView) {
    if (next !== mediaView) setSelection(new Set());
    setMediaView(next);
    void api.listBooks().then(setBooks).catch(() => setError("loadFailed"));
  }
  function closeDialog() { setCheckingOut(false); setError(null); }
  async function loansChanged() {
    const items = await api.listBooks();
    setBooks(items);
    setLoanRevision(revision => revision + 1);
  }
  async function lend() {
    if (!book || !borrower) return;
    setBusy(true); setError(null);
    try {
      await api.checkout(book.id, borrower.id, { dueDays, notes: loanNotes });
      await loansChanged();
      setNotice(translate(language, "checkedOut", { title: book.title, person: borrower.name }));
      closeDialog();
    } catch (e) { setError(errorMessage(e, "loanFailed")); }
    finally { setBusy(false); }
  }
  async function beginCheckout() {
    if (!book) return;
    setError(null); setLoanNotes(""); setBorrower(null);
    if (window.library) {
      try {
        const settings = await window.library.parity.getSettings();
        setPeriods(settings.available_periods); setDueDays(settings.default_period);
      } catch {
        setError("loadFailed");
        return;
      }
    }
    setCheckingOut(true);
  }
  /** After a change that has happened: a failed reload must not read as a failed action. */
  const reloadLoans = () => loansChanged().catch(() => setError("loadFailed"));
  /** Returns at once and hands the focus to Undo. */
  async function returnLoan(item: { id: string; title: string }, note: string) {
    setBusy(true); setError(null); setNotice("");
    try {
      const id = await api.returnBook(item.id, note);
      setReturnNote("");
      await reloadLoans();
      // Undo takes the focus only once it is shown and enabled.
      flushSync(() => { setReturned({ id, title: item.title }); setBusy(false); });
      undoFocused.current = performance.now();
      undoButton.current?.focus();
    } catch (e) { setError(errorMessage(e, "loanFailed")); setBusy(false); }
  }
  /** Somewhere that changes nothing on the next key press, once Undo is gone. */
  const focusNeutral = () => (itemTitle.current ?? main.current!).focus({ preventScroll: true });
  async function undoReturn(id: string, title: string) {
    setBusy(true); setError(null);
    try {
      await api.undoReturn(id);
      await reloadLoans();
      flushSync(() => { setReturned(current => current?.id === id ? null : current); setNotice(""); });
      focusNeutral();
    } catch (e) {
      const message = errorMessage(e, "loanFailed");
      if (message === "errorUndo") {
        setReturned({ id, title, refused: true });
        await reloadLoans();
        focusNeutral();
      } else setError(message);
    }
    finally { setBusy(false); }
  }
  /** A restore or import replaced the records, and with them every return that could be undone. */
  function replaced() {
    setReturned(null);
    void api.listPatrons().then(setPatrons).catch(() => setError("loadFailed"));
    void reloadLoans();
  }
  /** A saved or deleted person changes who may borrow, which names loans carry and what can be undone. */
  function peopleChanged() {
    void api.listPatrons().then(setPatrons).catch(() => setError("loadFailed"));
    void reloadLoans();
  }
  async function extend(id: string, trigger: HTMLElement) {
    setBusy(true); setError(null);
    try {
      await api.extendLoan(id);
      await loansChanged();
      flushSync(() => { setNotice(t("extended")); setBusy(false); });
      // Disabling the button dropped the focus, and in Loans its row may have moved.
      trigger.focus();
    } catch (e) { setError(errorMessage(e, "loanFailed")); setBusy(false); }
  }
  /** Closes a dialog of the selection bar and leaves the focus on the bar itself. */
  function closeToBar(close: () => void) {
    flushSync(close);
    // A dialog hands the focus to the first button inside what it returns to, and runs that in a microtask of its own.
    queueMicrotask(() => selectionBar.current?.focus());
  }
  /** A reload after a change: what an earlier one could not load is here now. */
  function showReloaded(items: Book[]) {
    setBooks(items);
    setError(current => current === "loadFailed" ? null : current);
  }
  async function retired() {
    showReloaded(await api.listBooks());
    // The trigger disappears with the retired copy, or is disabled with the empty selection.
    if (selected) { retireFocus.current = backButton.current; setRetiring(null); }
    else closeToBar(() => { retireFocus.current = selectionBar.current; setRetiring(null); });
    setNotice(t("retiredNotice"));
  }
  /** The edit is stored, so a list that cannot be reloaded must not read as a failed edit. */
  async function edited(count: number) {
    const items = await api.listBooks().catch(() => undefined);
    if (items) showReloaded(items);
    // The trigger is disabled with the empty selection.
    closeToBar(() => { editFocus.current = selectionBar.current; setSelection(new Set()); setEditing(false); });
    setNotice(translate(language, count === 1 ? "editedOne" : "editedMany", { count: String(count) }));
    if (!items) setError("loadFailed");
  }
  function closeEdit() {
    // A refused edit can have emptied the selection, which disables the trigger.
    if (chosen.length) setEditing(false);
    else closeToBar(() => { editFocus.current = selectionBar.current; setEditing(false); });
  }
  /** Shows the page of the copy just added, which tells its new inventory number. */
  function copied(id: string) {
    setCatalogEditor(null);
    setSelected(id);
  }
  async function undoRetirement(id: string) {
    if (!window.library || !window.confirm(t("confirmUndoRetirement"))) return;
    try {
      await window.library.acquisitions.undoRetirement(id);
      setBooks(await api.listBooks());
      setNotice(t("retirementUndone"));
    } catch (e) {
      setError(errorMessage(e, "failed"));
    }
  }
  async function deleteCatalog(id: string) {
    if (!parityApi || !window.confirm(t("confirmDelete"))) return;
    try {
      await parityApi.deleteCatalog(id);
      setBooks(await api.listBooks());
      setSelected(null);
    } catch (e) {
      setError(errorMessage(e, "failed"));
    }
  }
  /** Extend, Return and opening a medium work the same in every list of loans. */
  const loanActions: LoanActions = { busy, onOpen: openRecord, onExtend: (item, trigger) => void extend(item.id, trigger), onReturn: item => void returnLoan(item, "") };
  function navEntry(entry: Screen) {
    const Icon = screenIcons[entry], active = screen === entry;
    return <button key={entry} className={active ? "nav active" : "nav"} aria-current={active ? "page" : undefined} onClick={() => navigate(entry)}><Icon size={18} aria-hidden="true"/> {t(screenLabels[entry])}</button>;
  }
  return <div ref={appElement} className="app" data-theme={theme}>
    <a className="skip" href="#main" onClick={event => {
      // Following the link would add #main to the address, and the desktop rejects calls from another one.
      event.preventDefault();
      main.current!.focus();
    }}>{t("skipToContent")}</a>
    <aside className="sidebar">
      <div className="brand"><div className="brand-icon"><BookOpen size={19}/></div><div><strong>MiniBiblio</strong><small>{t("tagline")}</small></div></div>
      <div className="side-label">{t("workspace")}</div>
      <nav aria-label={t("mainNavigation")}>
        {navEntry("catalog")}
        {navEntry("loans")}
        {navEntry("patrons")}
        <div role="group" aria-labelledby="management-group">
          <div id="management-group" className="side-label">{t("management")}</div>
          {tools.map(navEntry)}
        </div>
      </nav>
      <div className="side-bottom">{browserMode && <div className="prototype-box"><span className="sparkle">✳</span><div><strong>{t("testLibrary")}</strong><p>{t("testDataOnly")}</p></div></div>}<button className="theme" onClick={() => setTheme(theme === "light" ? "dark" : "light")}>{theme === "light" ? <Moon size={17}/> : <Sun size={17}/>} {t(theme === "light" ? "darkTheme" : "lightTheme")}</button><button className="theme" onClick={() => setLanguage(language === "de" ? "en" : "de")}><Languages size={17} aria-hidden="true"/> {t("otherLanguage")}</button></div>
    </aside>
    <div className="workspace">
      <header className="topbar"><div><span className="breadcrumb">{t("library")}</span><ChevronRight size={14}/>{tools.includes(screen as Tool) && <><span className="breadcrumb">{t("management")}</span><ChevronRight size={14}/></>}<strong>{t(screenLabels[screen])}</strong>{(book?.title ?? personName) && <><ChevronRight size={14}/><span>{book?.title ?? personName}</span></>}</div>{browserMode && <div className="top-right"><span className="demo-dot"/> {t("browserMode")}</div>}</header>
      <main id="main" ref={main} tabIndex={-1}>
        {error && <div className="notice" role="alert">{t(error)}</div>}
        {notice && <div className="notice" role="status"><Check size={17}/>{notice}<button aria-label={t("dismiss")} onClick={() => setNotice("")}><X size={16}/></button></div>}
        {screen === "migration" ? (window.library ? <LegacyImport language={language} api={window.library as LegacyImportApi} onImported={replaced} /> : <p className="unavailable">{t("migrationDesktopOnly")}</p>) : tools.includes(screen as Tool) ? (parityApi ? screen === "reports" ? <Reports api={parityApi} language={language}/> : screen === "acquisitions" ? <Acquisitions library={window.library!} language={language}/> : screen === "stocktake" ? <Stocktake api={window.library!.stocktake} language={language} revision={loanRevision}/> : screen === "csv" ? <CsvImport api={parityApi} language={language}/> : <SettingsScreen api={parityApi} language={language} onRestored={replaced}/> : <p className="unavailable">{t("managementDesktopOnly")}</p>) : screen === "patrons" && !book ? (parityApi ? <Patrons api={parityApi} language={language} people={people} onPeople={changePeople} books={books} revision={loanRevision} actions={loanActions} onOpenPerson={openPerson} onChanged={peopleChanged} onLent={reloadLoans}/> : <p className="unavailable">{t("patronsDesktopOnly")}</p>) : screen === "loans" && !book ? <Loans books={books} query={loanQuery} onQuery={setLoanQuery} language={language} browserMode={browserMode} {...loanActions}/> : catalogEditor && parityApi ? <CatalogEditor key={`${catalogEditor} ${copyOf}`} api={parityApi} language={language} books={books} itemId={catalogEditor} copyOf={copyOf} onCopy={id => openEditor("new", id)} onCopied={copied} retired={books.some(item => item.id === catalogEditor && item.retirement)} onClose={() => setCatalogEditor(null)} onChanged={() => api.listBooks().then(setBooks)}/> : book ? <section className="details">
          <button ref={backButton} className="back" onClick={() => setSelected(null)}><ArrowLeft size={16}/> {t("backTo")} {personName ?? t(screen === "loans" ? "loans" : "catalog")}</button>
          <div className="detail-head">
            <Cover url={itemCover(book.id, book.cover)} color={spineColor(book.category)} alt={translate(language, "coverOf", { title: book.title })}/>
            <div>
              <div className="eyebrow">{t("itemEyebrow")} · {book.catalogId ?? book.id}</div>
              <h1 ref={itemTitle} tabIndex={-1}>{book.title}</h1>
              {book.author && <p className="subtitle">{t("by")} {book.author}</p>}
              <Status book={book} language={language}/>
              <div className="detail-actions">
                {!book.retirement && <button ref={actionButton} className="primary" disabled={busy || (!book.patron && !!book.status && book.status !== "available")} onKeyDown={ignoreRepeat}
                  // The second click of a double click meets the button of the next state.
                  onClick={event => { if (event.detail > 1) return; if (book.patron) void returnLoan(book, returnNote); else void beginCheckout(); }}>{t(book.patron ? "returnItem" : "checkOutItem")} <ArrowRight size={16}/></button>}
                {book.patron && <button className="secondary" disabled={busy} onKeyDown={ignoreRepeat} onClick={event => { if (event.detail <= 1) void extend(book.id, event.currentTarget); }}>{t("extendLoan")}</button>}
                {book.patron && <label className="return-note"><span>{t("returnNote")}</span><textarea rows={1} maxLength={10000} placeholder={t("returnNotePlaceholder")} value={returnNote} onChange={event => setReturnNote(event.target.value)}/></label>}
                {book.undoReturn && <button className="secondary" disabled={busy} onKeyDown={ignoreRepeat} onClick={() => void undoReturn(book.undoReturn!, book.title)}>{t("undoReturn")}</button>}
                {book.patron && <span className="action-break"/>}
                {screen === "catalog" && parityApi && <>
                  <button className="secondary" onClick={() => openEditor(book.id)}>{t("edit")}</button>
                  <button className="secondary" onClick={() => openEditor("new", book.id)}>{t("addAnotherCopy")}</button>
                  {!book.retirement && window.library && <button className="secondary" onClick={event => openLabels([book], event.currentTarget)}>{t("labels")}</button>}
                  {!book.retirement && <button className="secondary" disabled={!canRetire(book)} onClick={event => openRetire([book], event.currentTarget)}>{t("retire")}</button>}
                  <button className="secondary" onClick={() => void deleteCatalog(book.id)}>{t("remove")}</button>
                </>}
              </div>
            </div>
          </div>
          <div className="panel">
            <h2>{t("aboutItem")}</h2>
            {book.description && <p>{book.description}</p>}
            <div className="facts">
              <div><span>{t("detailAuthor")}</span><strong>{book.author}</strong></div>
              {parityApi && <div><span>{t("publisher")}</span><strong>{book.publisher}</strong></div>}
              <div><span>{t("category")}</span><strong>{book.category}</strong></div>
              <div><span>{t("publicationYear")}</span><strong>{book.year}</strong></div>
              <div><span>ISBN</span><strong>{book.isbn}</strong></div>
              {parityApi && <><div><span>{t("language")}</span><strong>{book.language}</strong></div>
                <div><span>{t("location")}</span><strong>{book.location}</strong></div></>}
              {/* Unlike the rows above, these show only where filled. */}
              {shelvingFacts(book).map(([label, value]) => <div key={label}><span>{t(label)}</span><strong>{value}</strong></div>)}
              {parityApi && <div><span>{t("origin")}</span><strong>{originText(book, language)}</strong></div>}
            </div>
          </div>
          {book.retirement && <div className="panel">
            <h2>{t("retirement")}</h2>
            <div className="facts">
              <div><span>{t("retiredOn")}</span><strong>{book.retirement.date}</strong></div>
              <div><span>{t("reason")}</span><strong>{t(reasonKeys[book.retirement.reason])}</strong></div>
              {book.retirement.note && <div><span>{t("note")}</span><strong>{book.retirement.note}</strong></div>}
            </div>
            {book.retirement.locked && <p>{t("lockedNotice")}</p>}
            {screen === "catalog" && <p><button className="secondary" disabled={book.retirement.locked} onClick={() => void undoRetirement(book.id)}>{t("undoRetirement")}</button></p>}
          </div>}
          <div className="panel">
            <h2>{t("loan")}</h2>
            <p>{book.retirement ? t("itemRetired") : book.patron ? <>{t("onLoanTo")} <strong>{book.patron}</strong>.</> : book.status && book.status !== "available" ? t("itemNotAvailable") : t("readyForCheckout")}</p>
            <h2>{t("history")}</h2>
            <div className="history">
              {book.history.length ? book.history.map((loan, index) => <p key={`${loan.checkoutAt}-${index}`}>{loan.patron} · {loan.status === "overdue" ? <span className="overdue-mark">{t("overdue")}</span> : t(loan.status === "lost" ? "lost" : loan.returnedAt ? "returned" : "onLoan")} · {loan.checkoutAt.slice(0, 10)}{loan.dueDate && ` · ${t("due")}: ${localDate(loan.dueDate)}`}{loan.returnedAt && ` – ${loan.returnedAt.slice(0, 10)}`}</p>) : <p>{t("noHistory")}</p>}
            </div>
          </div>
        </section> : <section>
          <div className="catalog-panel">
            <div className="catalog-top">
              <div>
                <h2>{t(retiredView ? "retiredMedia" : "catalogOverview")}</h2>
                {/* What set filters add stands in this line, so that no control of the header moves. */}
                <div className="list-summary">
                  <p>{summary}</p>
                  {reviewing && <select aria-label={t("unusedPeriod")} value={unusedYears} onChange={event => { setAnnounce(true); setUnusedYears(Number(event.target.value)); }}>
                    {reviewPeriods.map(years => <option key={years} value={years}>{years === 1 ? t("periodOneYear") : translate(language, "periodYears", { count: String(years) })}</option>)}
                  </select>}
                  {window.library && filtering && <button className="secondary" onClick={clearFilters}>{t("clearFilters")}</button>}
                </div>
                <div className="sr-only" role="status">{announce && summary}</div>
              </div>
              {mediaView === "all" && parityApi && <button className="primary" onClick={() => { leaveView(); openEditor("new"); }}>{t("add")}</button>}
              {/* Without the desktop there is no retired view, so nothing to switch. */}
              {window.library && <div className="media-filters" role="group" aria-label={t("mediaView")}>
                <button className="tab" aria-pressed={mediaView === "all"} onClick={() => showMedia("all")}>{t("allMedia")}</button>
                <button className="tab" aria-pressed={retiredView} onClick={() => showMedia("retired")}>{t("retired")}</button>
              </div>}
              <div className="list-filters">
                <label className="check-filter availability-filter">
                  <input type="checkbox" checked={onlyAvailable} onChange={event => { setAnnounce(true); setOnlyAvailable(event.target.checked); }} />
                  {t("onlyAvailable")}
                </label>
                {window.library && !retiredView && <label className="check-filter">
                  <input type="checkbox" checked={onlyUnused} onChange={event => { setAnnounce(true); setOnlyUnused(event.target.checked); }} />
                  {t("notBorrowedFor")}
                </label>}
                {window.library && <>
                  <label className="sort-filter">{t("sortBy")}
                    <select value={sort} onChange={event => setSort(event.target.value as SortKey | "")}>
                      <option value="">{t("sortStandard")}</option>
                      {sortKeys.map(key => <option key={key} value={key}>{t(sortLabels[key])}</option>)}
                    </select>
                  </label>
                  {/* While a filter of the row is set, the row cannot be closed. */}
                  <button className="secondary" aria-expanded={filterRow} onClick={() => setFiltersOpen(!filterRow)}>{t("filters")}</button>
                </>}
              </div>
              <label className="search">
                <Search size={18} aria-hidden="true"/>
                <span className="sr-only">{t("searchItems")}</span>
                <input ref={searchInput} value={query} onChange={event => { setAnnounce(false); setQuery(event.target.value); }} placeholder={t("searchPlaceholder")} />
              </label>
              {window.library && filterRow && <div className="filter-row" role="group" aria-label={t("filters")}>
                {valueFilters.map(([key, label]) => <label key={key}>{t(label)}
                  <select value={filters[key]} onChange={event => changeFilters({ [key]: event.target.value })}>
                    <option value="">{t("allValues")}</option>
                    {filterValues(inView, key, filters[key]).map(value => <option key={value} value={value}>{value}</option>)}
                  </select>
                </label>)}
                <label>{t("type")}
                  <select value={filters.type} onChange={event => changeFilters({ type: event.target.value as CatalogType | "" })}>
                    <option value="">{t("allValues")}</option>
                    {catalogTypes.map(type => <option key={type} value={type}>{t(type)}</option>)}
                  </select>
                </label>
                <label>{t("suitableAge")}
                  <input type="number" min={0} max={99} value={filters.age} onChange={event => changeFilters({ age: event.target.value })}/>
                </label>
              </div>}
            </div>
            {selectable && <div ref={selectionBar} tabIndex={-1} className="selection-bar" role="group" aria-label={t("selection")}>
              {/* The reasons against retiring stand here, in room kept for them: neither buttons nor rows move. */}
              <span role="status" id="selection-status">{translate(language, "selectedCount", { count: String(chosen.length) })}{hidden > 0 && <> · {translate(language, "hiddenCount", { count: String(hidden) })}</>}{chosenOnLoan > 0 && <> · {translate(language, "selectedOnLoan", { count: String(chosenOnLoan) })}</>}{tooManyToRetire && <> · {t("retireLimit")}</>}</span>
              <div className="selection-actions">
                <button className="secondary" disabled={allShownSelected} onClick={selectShown}>{t("selectShown")}</button>
                <button className="secondary" disabled={!chosen.length} onClick={event => { editFocus.current = event.currentTarget; setEditing(true); }}>{t("edit")}</button>
                <button className="secondary" disabled={!chosen.length} onClick={event => openLabels(chosen, event.currentTarget)}>{t("labels")}</button>
                <button className="secondary" disabled={!chosen.length || chosenOnLoan > 0 || tooManyToRetire} aria-describedby="selection-status" onClick={event => openRetire(chosen, event.currentTarget)}>{t("retire")}</button>
                <button className="secondary" disabled={!chosen.length} onClick={() => { setSelection(new Set()); selectionBar.current?.focus(); }}>{t("clearSelection")}</button>
              </div>
            </div>}
            <div className="table-wrap"><table><thead><tr>{selectable && <th><span className="sr-only">{t("selection")}</span></th>}<th>{t("itemColumn")}</th><th>{t("categoryColumn")}</th><th>{t("statusColumn")}</th><th>{t("itemNumberColumn")}</th>{retiredView && <><th>{t("retiredOn")}</th><th>{t("reason")}</th></>}{reviewing && <><th>{t("lastLoan")}</th><th>{t("addedOn")}</th></>}<th><span className="sr-only">{t("details")}</span></th></tr></thead><tbody>{filtered.map(item => <tr key={item.id}>{selectable && <td><input type="checkbox" aria-label={translate(language, "selectCopy", { title: item.title, number: item.catalogId ?? item.id })} checked={selection.has(item.id)} onChange={() => toggle(item.id)}/></td>}<td><button className="book-link" onClick={() => openRecord(item.id)}><Cover url={itemCover(item.id, item.cover)} color={spineColor(item.category)}/><span><strong>{wrapTitle(item.title)}</strong><small className={sortedBy(item, sort, language) ? "shelved" : undefined}>{[sortedBy(item, sort, language), item.author, item.year].filter(Boolean).join(" · ")}</small></span></button></td><td>{item.category}</td><td><Status book={item} language={language}/></td><td className="muted">{item.catalogId ?? item.id}</td>{retiredView && item.retirement && <><td>{item.retirement.date}</td><td>{t(reasonKeys[item.retirement.reason])}</td></>}{reviewing && <><td>{lastLoanDate(item) ?? t("neverLent")}</td><td>{calendarDay(item.addedAt)}</td></>}<td><button className="row-arrow" aria-label={`${item.title} ${t("view")}`} onClick={() => openRecord(item.id)}><ChevronRight size={18}/></button></td></tr>)}</tbody></table>{filtered.length === 0 && <div className="empty">{t(reviewing ? "noUnusedItems" : filtering ? "noFilterMatch" : "noMatchingItems")}{filtering && window.library && <p><button className="secondary" onClick={clearFilters}>{t("clearFilters")}</button></p>}</div>}</div>
          </div>
        </section>}
      </main>
      {returned && <div className="notice return-notice" role={returned.refused ? "alert" : "status"}>
        {returned.refused ? translate(language, "errorUndo", { title: returned.title }) : <><Check size={17}/><span>{translate(language, "returnedNotice", { title: returned.title })}</span>
          <button ref={undoButton} className="secondary" disabled={busy} onKeyDown={ignoreRepeat} onClick={event => {
            // A second Enter or Space right after the return was meant for Return, not to reverse it. No detail: keyboard.
            if (event.detail === 0 && performance.now() - undoFocused.current < 500) return;
            void undoReturn(returned.id, returned.title);
          }}>{t("undo")}</button></>}
        <button className="dismiss" aria-label={t("dismiss")} onClick={() => { setReturned(null); main.current!.focus({ preventScroll: true }); }}><X size={16}/></button>
      </div>}
      <footer>MiniBiblio <span>{t("footer")}</span></footer>
    </div>
    {discarding && <DiscardDialog language={language} container={appElement} finalFocus={discardFocus} onKeep={() => setDiscarding(false)} onDiscard={discardAndSearch}/>}
    {editing && window.library && <EditDialog api={window.library.parity} books={chosen} displayed={displayed} collection={books.filter(item => !item.retirement)} language={language} container={appElement} finalFocus={editFocus} onClose={closeEdit} onSaved={edited} onRefused={async () => showReloaded(await api.listBooks())}/>}
    {labelling && window.library && <LabelDialog api={window.library} books={labelling} language={language} container={appElement} finalFocus={labelFocus} onClose={() => setLabelling(null)}/>}
    {retiring && window.library && <RetireDialog api={window.library.acquisitions} books={retiring} language={language} container={appElement} finalFocus={retireFocus} onClose={() => setRetiring(null)} onRetired={retired}/>}
    <Dialog.Root open={checkingOut} onOpenChange={(open) => { if (!open) closeDialog(); }}>
    <Dialog.Portal container={appElement}>
    <Dialog.Backdrop className="fixed inset-0 z-10 bg-[var(--backdrop)]" />
    <Dialog.Viewport className="fixed inset-0 z-10 grid place-items-center overflow-y-auto p-5">
    {book && <Dialog.Popup initialFocus={borrowerInput} finalFocus={actionButton} className="dialog">
      <div className="dialog-heading"><div className="dialog-icon"><Users size={20}/></div><Dialog.Close aria-label={t("closeDialog")} className="close"><X size={18}/></Dialog.Close></div>
      <Dialog.Title>{t("checkOutItem")}</Dialog.Title><Dialog.Description>{t("chooseBorrower")}</Dialog.Description><div className="dialog-book"><BookOpen size={19}/><div><strong>{book.title}</strong><small>{[book.author, book.catalogId ?? book.id].filter(Boolean).join(" · ")}</small></div></div>
      <BorrowerField people={patrons} value={borrower} onChange={setBorrower} language={language} inputRef={borrowerInput} container={appElement}/><label className="field">{t("loanPeriod")}<select value={dueDays} onChange={event => setDueDays(Number(event.target.value))}>{periods.map(days => <option key={days} value={days}>{days} {t("days")}</option>)}</select></label>
      <label className="field">{t("notes")}<textarea value={loanNotes} maxLength={10000} onChange={event => setLoanNotes(event.target.value)}/></label>
      {error && <div role="alert">{t(error)}</div>}
      {browserMode && <div className="dialog-note">{t("dialogTestData")}</div>}<div className="dialog-actions"><button className="secondary" onClick={closeDialog}>{t("cancel")}</button><button className="primary" disabled={busy || !borrower} onClick={lend}>{t("confirmCheckout")}</button></div>
    </Dialog.Popup>}
    </Dialog.Viewport>
    </Dialog.Portal>
    </Dialog.Root>
  </div>;
}
/** The filled shelving details of a copy, each with its label. Browser fixtures have none. */
function shelvingFacts({ callNumber, minAge, series, seriesVolume }: Book): [MessageKey, string][] {
  return ([["call_number", callNumber], ["min_age", minAge], ["series", series], ["series_volume", seriesVolume]] as const)
    .flatMap(([label, value]) => value ? [[label, value]] : []);
}
/** The value the order follows where the row does not show it already. */
function sortedBy({ callNumber, series, seriesVolume }: Book, sort: SortKey | "", language: Language): string {
  if (sort === "callNumber") return callNumber ?? "";
  if (sort !== "series") return "";
  return [series, seriesVolume && `${translate(language, "series_volume")} ${seriesVolume}`].filter(Boolean).join(", ");
}
/** A copy on loan cannot be retired. */
function canRetire(book: Book): boolean {
  return isOnShelf(book);
}
function originText({ origin }: Book, language: Language): string {
  if (!origin) return translate(language, "originNotRecorded");
  if (origin.type === "purchase") return translate(language, "originPurchase", { supplier: origin.supplier, date: origin.date, price: formatAmount(origin.price, language) });
  return translate(language, origin.donor ? "originDonationBy" : "originDonation", { date: origin.date, donor: origin.donor });
}
createRoot(document.getElementById("root")!).render(<App/>);
