import { useEffect, useRef, useState } from "react";
import type { CoverInfo } from "./domain";

/** Where the application serves the cover of a medium. The version makes a new cover a new address. */
export const itemCover = (id: string, cover: CoverInfo | undefined): string | undefined =>
  cover && `minibiblio://app/cover/item/${encodeURIComponent(id)}?v=${encodeURIComponent(cover.version)}`;

type Props = { url: string | undefined; /** Of the spine. */ color: string; /** Without one, the picture is decoration. */ alt?: string };

/** The cover picture, or the coloured spine while there is none to show. */
export default function Cover(props: Props) {
  // Another address starts over.
  return <Picture key={props.url} {...props}/>;
}

function Picture({ url, color, alt = "" }: Props) {
  const frame = useRef<HTMLSpanElement>(null);
  const [inView, setInView] = useState(false);
  const [state, setState] = useState<"loading" | "shown" | "failed">("loading");
  // Asked for only when it comes into view; lazy loading of the browser starts far outside it.
  useEffect(() => {
    if (!url) return;
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      setInView(true);
      observer.disconnect();
    });
    observer.observe(frame.current!);
    return () => observer.disconnect();
  }, [url]);
  return <span ref={frame} className={state === "shown" ? "cover shown" : "cover"}>
    {state !== "shown" && <span className={`spine ${color}`} aria-hidden="true"/>}
    {/* Not draggable: dragging it out, or onto the file field, would write a picture of the German National Library to a file. */}
    {url && inView && state !== "failed" && <img src={url} alt={alt} draggable={false} onLoad={() => setState("shown")} onError={() => setState("failed")}/>}
  </span>;
}
