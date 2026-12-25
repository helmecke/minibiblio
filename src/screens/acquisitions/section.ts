import type { AcquisitionsBridge } from "../../api";
import type { Overview } from "../../acquisitions";
import type { Language } from "../../i18n";
import type { ScreenStatus } from "../Screen";

/** What every section of the Acquisitions tool gets. `act` runs a change and reloads the records. */
export type SectionProps = { api: AcquisitionsBridge; overview: Overview; language: Language; status: ScreenStatus; act: (work: () => Promise<void>) => Promise<void> };
