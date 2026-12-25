import { useRef, type RefObject } from "react";
import { Dialog } from "@base-ui/react/dialog";
import { TriangleAlert } from "lucide-react";
import { translate, type Language, type MessageKey } from "./i18n";

type Props = { language: Language; container: RefObject<HTMLDivElement | null>; finalFocus: RefObject<HTMLElement | null>; onKeep: () => void; onDiscard: () => void };

/** Asks before the search shortcut drops changed input. Keeping is focused, and is what Escape does. */
export default function DiscardDialog({ language, container, finalFocus, onKeep, onDiscard }: Props) {
  const t = (key: MessageKey) => translate(language, key);
  const keep = useRef<HTMLButtonElement>(null);
  return <Dialog.Root open onOpenChange={open => { if (!open) onKeep(); }}>
    <Dialog.Portal container={container}>
      <Dialog.Backdrop className="fixed inset-0 z-10 bg-[var(--backdrop)]" />
      <Dialog.Viewport className="fixed inset-0 z-10 grid place-items-center overflow-y-auto p-5">
        <Dialog.Popup initialFocus={keep} finalFocus={finalFocus} className="dialog">
          <div className="dialog-icon"><TriangleAlert size={20}/></div>
          <Dialog.Title>{t("discardTitle")}</Dialog.Title><Dialog.Description>{t("discardDescription")}</Dialog.Description>
          <div className="dialog-actions"><button className="secondary" onClick={onDiscard}>{t("discard")}</button><button ref={keep} className="primary" onClick={onKeep}>{t("keepEditing")}</button></div>
        </Dialog.Popup>
      </Dialog.Viewport>
    </Dialog.Portal>
  </Dialog.Root>;
}
