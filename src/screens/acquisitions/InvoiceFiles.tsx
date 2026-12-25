import { openableExtension, type Invoice, type InvoiceFile } from "../../acquisitions";
import { translate, type Language, type MessageKey } from "../../i18n";
import type { SectionProps } from "./section";

function fileSize(bytes: number, language: Language): string {
  const unit = bytes < 1024 * 1024 ? "kilobyte" : "megabyte", value = bytes / (unit === "kilobyte" ? 1024 : 1024 * 1024);
  return new Intl.NumberFormat(language === "de" ? "de-DE" : "en-GB", { style: "unit", unit, maximumFractionDigits: 1 }).format(Math.ceil(value * 10) / 10);
}

/** The files of a saved invoice. Dialogs, paths and contents stay in the main process. */
export default function InvoiceFiles({ api, invoice, language, status, act }: SectionProps & { invoice: Invoice }) {
  const t = (key: MessageKey) => translate(language, key);
  const remove = (file: InvoiceFile) => { if (window.confirm(t("confirmDeleteFile"))) void act(() => api.deleteFile(file.id)); };
  return <>
    <h2 id="files-title">{t("files")}</h2>
    {invoice.files.length === 0 ? <p>{t("noFiles")}</p> : <div className="parity-table"><table aria-labelledby="files-title">
      <thead><tr><th>{t("fileName")}</th><th>{t("fileSize")}</th><th><span className="sr-only">{t("actions")}</span></th></tr></thead>
      <tbody>{invoice.files.map(file => <tr key={file.id}>
        <td>{file.name}</td><td>{fileSize(file.size, language)}</td>
        <td>
          {openableExtension(file.name) && <><button type="button" aria-label={`${file.name} ${t("openVerb")}`} onClick={() => void status.run(() => api.openFile(file.id))}>{t("open")}</button> </>}
          <button type="button" aria-label={`${file.name} ${t("saveCopyVerb")}`} onClick={() => void status.run(async () => { if (await api.saveFile(file.id)) status.setNotice("saved"); })}>{t("saveCopy")}</button>{" "}
          <button type="button" aria-label={`${file.name} ${t("deleteVerb")}`} disabled={invoice.locked} onClick={() => remove(file)}>{t("remove")}</button>
        </td>
      </tr>)}</tbody>
    </table></div>}
    <div className="parity-toolbar"><button type="button" disabled={status.busy || invoice.locked} onClick={() => void act(async () => { await api.addFiles(invoice.id); })}>{t("attachFiles")}</button></div>
  </>;
}
