const FONT_HREF =
  "https://fonts.googleapis.com/css2?family=Cinzel:wght@600;700;800&family=Cormorant+Garamond:ital,wght@1,600;1,700&display=swap";

// Load the wordmark fonts once, without needing changes to index.html.
if (typeof document !== "undefined" && !document.querySelector(`link[data-wordmark-fonts]`)) {
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = FONT_HREF;
  link.setAttribute("data-wordmark-fonts", "");
  document.head.appendChild(link);
}

type WordmarkProps = {
  /** "light" for white backgrounds (header), "dark" for the dark footer */
  tone?: "light" | "dark";
  size?: "header" | "footer";
};

export default function Wordmark({ tone = "light", size = "header" }: WordmarkProps) {
  const dark = tone === "dark";
  const sunriseSize =
    size === "header"
      ? "text-[1rem] min-[400px]:text-[1.12rem] sm:text-[1.5rem] xl:text-[1.7rem]"
      : "text-[1.7rem]";
  const travelsSize =
    size === "header"
      ? "text-[0.84rem] min-[400px]:text-[0.92rem] sm:text-[1.15rem] xl:text-[1.28rem]"
      : "text-[1.3rem]";
  const lineWidth = size === "header" ? "w-2.5 sm:w-5" : "w-6";

  return (
    <span className="flex flex-col items-center leading-none">
      <span
        className={`font-extrabold tracking-[0.05em] sm:tracking-[0.08em] text-transparent bg-clip-text ${sunriseSize} ${
          dark
            ? "bg-gradient-to-b from-emerald-100 via-emerald-200 to-emerald-400"
            : "bg-gradient-to-b from-emerald-600 via-emerald-700 to-[#0D3B2A]"
        }`}
        style={{ fontFamily: "'Cinzel', 'Times New Roman', serif", paddingLeft: "0.08em" }}
      >
        SUNRISE
      </span>
      <span className="-mt-0.5 flex items-center gap-1.5 sm:gap-2">
        <span
          className={`h-px ${lineWidth} bg-gradient-to-r from-transparent ${dark ? "to-amber-300" : "to-amber-500"}`}
          aria-hidden="true"
        />
        <span
          className={`font-bold italic tracking-[0.04em] text-transparent bg-clip-text pr-[0.06em] ${travelsSize} ${
            dark
              ? "bg-gradient-to-b from-amber-100 via-amber-300 to-amber-500"
              : "bg-gradient-to-b from-amber-400 via-amber-500 to-amber-700"
          }`}
          style={{ fontFamily: "'Cormorant Garamond', Georgia, serif" }}
        >
          Travels
        </span>
        <span
          className={`h-px ${lineWidth} bg-gradient-to-l from-transparent ${dark ? "to-amber-300" : "to-amber-500"}`}
          aria-hidden="true"
        />
      </span>
    </span>
  );
}
