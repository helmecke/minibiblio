import { useState } from "react";
import type { Book, DesktopLibraryApi } from "../api";
import { formatAmount, type Overview } from "../acquisitions";
import { translate, type Language, type MessageKey } from "../i18n";
import Budget from "./acquisitions/Budget";
import Closing from "./acquisitions/Closing";
import Donations from "./acquisitions/Donations";
import Invoices from "./acquisitions/Invoices";
import type { SectionProps } from "./acquisitions/section";
import { Screen, useLoaded, useScreenStatus } from "./Screen";

const sections = [["budget", Budget], ["invoices", Invoices], ["donations", Donations], ["yearClosing", Closing]] as const;

export default function Acquisitions({ library, language }: { library: DesktopLibraryApi; language: Language }) {
  const t = (key: MessageKey) => translate(language, key);
  const status = useScreenStatus(language);
  const [data, setData] = useState<{ overview: Overview; books: Book[] } | null>(null);
  const [section, setSection] = useState<(typeof sections)[number][0]>("budget");
  const load = async (source: DesktopLibraryApi) => {
    const [overview, books] = await Promise.all([source.acquisitions.overview(), source.listBooks()]);
    return { overview, books };
  };
  useLoaded(library, load, setData, status.setError);
  const act: SectionProps["act"] = work => status.run(async () => { await work(); setData(await load(library)); });
  return <Screen language={language} status={status}>
    {data && <div className="parity-stack">
      <div className="parity-tabs" role="group" aria-label={t("acquisitionSections")}>
        {sections.map(([key]) => <button type="button" key={key} aria-pressed={section === key} onClick={() => { status.setError(null); setSection(key); }}>{t(key)}</button>)}
      </div>
      {data.overview.balance < 0 && <div className="parity-message budget-warning" role="status">{t("negativeBalance")}: {formatAmount(data.overview.balance, language)}</div>}
      {/* Hidden rather than unmounted: unsaved input stays, and all sections read the same records. */}
      {sections.map(([key, Section]) => <div key={key} className="parity-stack" hidden={section !== key}>
        <Section api={library.acquisitions} books={data.books} overview={data.overview} language={language} status={status} act={act}/>
      </div>)}
    </div>}
  </Screen>;
}
