import { contextBridge, ipcRenderer } from "electron";
import type { DesktopLibraryApi } from "../src/api";

const api: DesktopLibraryApi = {
  listBooks: () => ipcRenderer.invoke("library:listBooks"),
  listPatrons: () => ipcRenderer.invoke("library:listPatrons"),
  checkout: (bookId, patronId, options) => ipcRenderer.invoke("library:checkout", bookId, patronId, options ?? null),
  returnBook: (bookId, notes) => ipcRenderer.invoke("library:returnBook", bookId, notes ?? ""),
  undoReturn: returnId => ipcRenderer.invoke("library:undoReturn", returnId),
  extendLoan: bookId => ipcRenderer.invoke("library:extendLoan", bookId),
  checkoutMany: (bookIds, patronId, options) => ipcRenderer.invoke("library:checkoutMany", bookIds, patronId, options),
  listPatronLoans: patronId => ipcRenderer.invoke("library:listPatronLoans", patronId),
  parity: {
    listCatalog: () => ipcRenderer.invoke("parity:listCatalog"),
    saveCatalog: item => ipcRenderer.invoke("parity:saveCatalog", item),
    deleteCatalog: id => ipcRenderer.invoke("parity:deleteCatalog", id),
    editMany: (items, changes) => ipcRenderer.invoke("parity:editMany", items, changes),
    listPatrons: () => ipcRenderer.invoke("parity:listPatrons"),
    savePatron: patron => ipcRenderer.invoke("parity:savePatron", patron),
    deletePatron: id => ipcRenderer.invoke("parity:deletePatron", id),
    previewCsv: bytes => ipcRenderer.invoke("parity:previewCsv", bytes),
    importCsv: (bytes, options) => ipcRenderer.invoke("parity:importCsv", bytes, options),
    exportCsv: (includeRetired, language) => ipcRenderer.invoke("parity:exportCsv", includeRetired, language),
    getReport: request => ipcRenderer.invoke("parity:getReport", request),
    getSettings: () => ipcRenderer.invoke("parity:getSettings"),
    saveSettings: settings => ipcRenderer.invoke("parity:saveSettings", settings),
    previewCatalogId: settings => ipcRenderer.invoke("parity:previewCatalogId", settings),
    backup: (language = "en") => ipcRenderer.invoke("library:backup", language),
    restore: (language = "en") => ipcRenderer.invoke("library:restore", language)
  },
  acquisitions: {
    overview: () => ipcRenderer.invoke("acquisitions:overview"),
    saveInvoice: invoice => ipcRenderer.invoke("acquisitions:saveInvoice", invoice),
    deleteInvoice: id => ipcRenderer.invoke("acquisitions:deleteInvoice", id),
    addDonations: donations => ipcRenderer.invoke("acquisitions:addDonations", donations),
    updateDonation: donation => ipcRenderer.invoke("acquisitions:updateDonation", donation),
    removeDonation: itemId => ipcRenderer.invoke("acquisitions:removeDonation", itemId),
    addFiles: invoiceId => ipcRenderer.invoke("acquisitions:addFiles", invoiceId),
    openFile: fileId => ipcRenderer.invoke("acquisitions:openFile", fileId),
    saveFile: fileId => ipcRenderer.invoke("acquisitions:saveFile", fileId),
    deleteFile: fileId => ipcRenderer.invoke("acquisitions:deleteFile", fileId),
    exportSummary: (year, language) => ipcRenderer.invoke("acquisitions:exportSummary", year, language),
    closeYear: year => ipcRenderer.invoke("acquisitions:closeYear", year),
    reopenYear: year => ipcRenderer.invoke("acquisitions:reopenYear", year),
    retire: retirement => ipcRenderer.invoke("acquisitions:retire", retirement),
    undoRetirement: itemId => ipcRenderer.invoke("acquisitions:undoRetirement", itemId),
    saveMoney: entry => ipcRenderer.invoke("acquisitions:saveMoney", entry),
    deleteMoney: id => ipcRenderer.invoke("acquisitions:deleteMoney", id)
  },
  stocktake: {
    overview: () => ipcRenderer.invoke("stocktake:overview"),
    start: scope => ipcRenderer.invoke("stocktake:start", scope),
    scan: (runId, entry) => ipcRenderer.invoke("stocktake:scan", runId, entry),
    missing: id => ipcRenderer.invoke("stocktake:missing", id),
    remove: (runId, entry) => ipcRenderer.invoke("stocktake:remove", runId, entry),
    finish: (runId, itemIds) => ipcRenderer.invoke("stocktake:finish", runId, itemIds),
    cancel: runId => ipcRenderer.invoke("stocktake:cancel", runId)
  },
  lookup: {
    find: isbn => ipcRenderer.invoke("lookup:find", isbn)
  },
  openLabels: request => ipcRenderer.invoke("labels:open", request),
  chooseLegacyExport: () => ipcRenderer.invoke("legacy:choose"),
  commitLegacyExport: () => ipcRenderer.invoke("legacy:commit")
};
contextBridge.exposeInMainWorld("library", api);
