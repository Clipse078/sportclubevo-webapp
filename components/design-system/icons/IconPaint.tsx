/** One set of paint servers per document. Copper Flow, scaled from the 24-unit reference. */
export function IconPaint() {
  return (
    <svg aria-hidden="true" focusable="false" width="0" height="0" className="sce-icon-paint">
      <defs>
        {[24, 40, 64].map((grid) => (
          <linearGradient key={grid} id={`sce-copper-${grid}`} gradientUnits="userSpaceOnUse"
            x1={grid / 12} y1={grid / 12} x2={grid * 22 / 24} y2={grid * 21 / 24}>
            <stop stopColor="#82330e" />
            <stop offset="1" stopColor="#e16d20" />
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
