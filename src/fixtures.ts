import type { Book, Patron } from "./api";
export const patrons: Patron[] = [
  { id: "p1", name: "Anna Beispiel", membershipId: "LIB-0001" }, { id: "p3", name: "Lea Fantasie", membershipId: "LIB-0003" }, { id: "p2", name: "Max Muster", membershipId: "LIB-0002" }
];
export const books: Omit<Book, "history" | "patron">[] = [
  { id: "MB-00142", title: "Der Duft der kleinen Dinge", author: "Mara Winter", category: "Roman", year: "2023", isbn: "978-3-000-00142-1", color: "rose", description: "Eine Geschichte über Neuanfänge, unerwartete Begegnungen und die kleinen Dinge, die bleiben." },
  { id: "MB-00138", title: "Zwischen den Zeilen", author: "Pauline Berg", category: "Roman", year: "2022", isbn: "978-3-000-00138-4", color: "blue", description: "In einer kleinen Buchhandlung kreuzen sich die Wege von Menschen mit großen Fragen." },
  { id: "MB-00127", title: "Wildes Grün", author: "Johanna Feld", category: "Natur & Garten", year: "2024", isbn: "978-3-000-00127-8", color: "green", description: "Ein inspirierender Streifzug durch Gärten und die Natur vor unserer Haustür." },
  { id: "MB-00119", title: "Das Haus am Meer", author: "Lukas Sommer", category: "Roman", year: "2021", isbn: "978-3-000-00119-3", color: "sand", description: "Ein Sommer am Meer und ein Haus voller Erinnerungen." },
  { id: "MB-00105", title: "Eine Karte für morgen", author: "Elena Graf", category: "Kinderbuch", year: "2023", isbn: "978-3-000-00105-6", color: "purple", description: "Eine fantasievolle Reise für kleine und große Entdecker." },
  { id: "MB-00096", title: "Vom Glück des Lesens", author: "David Stern", category: "Sachbuch", year: "2020", isbn: "978-3-000-00096-7", color: "orange", description: "Eine Liebeserklärung an Bücher und die Geschichten, die sie erzählen." }
];
