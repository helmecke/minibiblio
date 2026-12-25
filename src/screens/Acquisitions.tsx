import { useState } from "react";
import type { DesktopLibraryApi } from "../api";
import { formatAmount, type Overview } from "../acquisitions";
import { translate, type Language, type MessageKey } from "../i18n";
import Budget from "./acquisitions/Budget";
import type { SectionProps } from "./acquisitions/section";
import { Screen, useLoaded, useScreenStatus } from "./Screen";

export default function Acquisitions({ library, language }: { library: DesktopLibraryApi; language: Language }) {
  const t = (key: MessageKey) => translate(language, key);
  const status = useScreenStatus(language);
  const [overview, setOverview] = useState<Overview | null>(null);
  const load = (source: DesktopLibraryApi) => source.acquisitions.overview();
  useLoaded(library, load, setOverview, status.setError);
  const act: SectionProps["act"] = work => status.run(async () => { await work(); setOverview(await load(library)); });
  return <Screen language={language} status={status}>
    {overview && <div className="parity-stack">
      {overview.balance < 0 && <div className="parity-message budget-warning" role="status">{t("negativeBalance")}: {formatAmount(overview.balance, language)}</div>}
      <Budget api={library.acquisitions} overview={overview} language={language} status={status} act={act}/>
    </div>}
  </Screen>;
}
