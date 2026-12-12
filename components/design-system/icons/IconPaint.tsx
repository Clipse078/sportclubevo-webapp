/** One set of paint servers per document. Coordinates follow Tulip's 40-unit artwork. */
export function IconPaint() {
  return (
    <svg aria-hidden="true" focusable="false" width="0" height="0" className="sce-icon-paint">
      <defs>
        {[24, 40, 64].map((grid) => (
          <linearGradient key={grid} id={`sce-copper-${grid}`} gradientUnits="userSpaceOnUse"
            x1={grid * 7 / 40} y1={grid * 3 / 40} x2={grid * 33 / 40} y2={grid * 37 / 40}>
            <stop stopColor="#db8c57" />
            <stop offset=".43" stopColor="#bd6334" />
            <stop offset="1" stopColor="#873b22" />
          </linearGradient>
        ))}
        <linearGradient id="sce-highlight" gradientUnits="userSpaceOnUse" x1="7" y1="3" x2="33" y2="37">
          <stop stopColor="#ffcb9a" stopOpacity=".92" />
          <stop offset=".55" stopColor="#f4a76f" stopOpacity=".64" />
          <stop offset="1" stopColor="#bc6034" stopOpacity="0" />
        </linearGradient>
      </defs>
    </svg>
  );
}
