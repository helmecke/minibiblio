import { useState, type RefObject } from "react";
import { Combobox } from "@base-ui/react/combobox";
import type { Patron } from "./api";
import { translate, type Language } from "./i18n";

const label = (person: Patron) => `${person.name} · ${person.membershipId}`;
/** Every typed word has to be in the name or the membership number. */
function matches(person: Patron, query: string): boolean {
  const text = label(person).toLocaleLowerCase("de");
  return query.toLocaleLowerCase("de").split(/[\s·]+/).every(word => text.includes(word));
}

/** Chooses a borrower by typing. Nobody is chosen until staff pick a suggestion, and editing the text withdraws it. */
export default function BorrowerField({ people, value, onChange, language, inputRef, container }: {
  people: Patron[]; value: Patron | null; onChange: (person: Patron | null) => void; language: Language;
  inputRef: RefObject<HTMLInputElement | null>; container: RefObject<HTMLElement | null>;
}) {
  const [text, setText] = useState("");
  return <Combobox.Root items={people} value={value} onValueChange={onChange} autoHighlight filter={matches} itemToStringLabel={label}
    inputValue={text} onInputValueChange={(next, details) => {
      setText(next);
      // With the suggestions closed, Escape belongs to the dialog, not to clearing this field first.
      if (details.reason === "escape-key") details.allowPropagation();
      if (details.reason === "input-change" && value) onChange(null);
    }}>
    <label className="field">{translate(language, "borrower")}
      <Combobox.Input ref={inputRef} placeholder={translate(language, "borrowerPlaceholder")} autoComplete="off" spellCheck={false}/>
    </label>
    <Combobox.Portal container={container}>
      <Combobox.Positioner className="suggestions-position" sideOffset={4}>
        <Combobox.Popup className="suggestions">
          <Combobox.Empty><div className="suggestions-empty">{translate(language, "noMatchingBorrower")}</div></Combobox.Empty>
          <Combobox.List>{(person: Patron) => <Combobox.Item key={person.id} value={person} className="suggestion">
            <span>{person.name}</span><small>{person.membershipId}</small>
          </Combobox.Item>}</Combobox.List>
        </Combobox.Popup>
      </Combobox.Positioner>
    </Combobox.Portal>
  </Combobox.Root>;
}
