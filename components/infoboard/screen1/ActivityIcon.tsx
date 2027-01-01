/** Board 1 artwork. The adjacent label supplies the accessible name. */
export function ActivityIcon({ kind }: { kind: "TOURNAMENT" | "MATCH" | "TRAINING" }) {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" width="1.5em" height="1.5em"
      fill="none" strokeLinecap="round" strokeLinejoin="round" fillRule="evenodd">
      {kind === "TOURNAMENT" ? (
        <g data-icon="T7">
        <path d="M6 5H1.6Q1.6 12 8 12M18 5H22.4Q22.4 12 16 12" fill="none" stroke="currentColor" strokeWidth="1.9" />
        <path d="M10.7 14H13.3V17Q13.3 18.5 16 18.5V19H8V18.5Q10.7 18.5 10.7 17Z M6.5 20H17.5V22H6.5Z" fill="currentColor" />
        <path d="M5 2H19V3.8H5Z" fill="currentColor" />
        <path d="M5.6 3.8H18.4L17.7 9C16.7 17 7.3 17 6.3 9Z M12 4.7L13.1 7.2 15.9 7.5 13.8 9.4 14.4 12.2 12 10.8 9.6 12.2 10.2 9.4 8.1 7.5 10.9 7.2Z" fill="currentColor" />
        </g>
      ) : kind === "MATCH" ? (
        <g data-icon="S4" stroke="currentColor" strokeWidth="2">
          <path d="M2 5h20v14H2ZM12 5v14M2 9h3v6H2M22 9h-3v6h3" fill="currentColor" fillOpacity=".12" />
          <circle cx="12" cy="12" r="3" />
        </g>
      ) : (
        <g data-icon="C3">
          <path d="M2 21h20M5 20 11 3h2l6 17Z" stroke="currentColor" strokeWidth="2" fill="currentColor" fillOpacity=".2" />
          <path d="M9 9h6l1.5 4H7.5ZM6 17h12l1 3H5Z" fill="currentColor" />
        </g>
      )}
    </svg>
  );
}
