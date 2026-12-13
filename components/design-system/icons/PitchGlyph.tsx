type Props = {
  size?: number;
  className?: string;
  title?: string;
  variant?: "pitch" | "venue";
};

/** Touchline (01) identifies a pitch. Venue (05) marks a location choice. */
export function PitchGlyph({ size = 20, className, title, variant = "pitch" }: Props) {
  const venue = variant === "venue";
  return (
    <svg
      data-sce-resource={variant}
      viewBox="0 0 24 24"
      width={size}
      height={size}
      className={className}
      fill="none"
      stroke={venue ? "var(--sce-venue-line, #0c6255)" : "var(--sce-pitch-line, #0a6a57)"}
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden={title ? undefined : true}
      role={title ? "img" : undefined}
    >
      {title && <title>{title}</title>}
      {venue ? (
        <>
          <path d="M21.8 13v5q0 2-2 2h-16q-2 0-2-2V7q0-2 2-2H12M2 9.5h3.4v6H2M11 5.5V10m0 5v4.5" />
          <circle cx="11" cy="12.5" r="2.5" />
          <path fill="var(--sce-venue-pin, #b64c13)" stroke="none" fillRule="evenodd"
            d="M19 12s-4.5-4.8-4.5-7a4.5 4.5 0 0 1 9 0c0 2.2-4.5 7-4.5 7Zm0-5.2a1.8 1.8 0 1 0 0-3.6 1.8 1.8 0 1 0 0 3.6" />
        </>
      ) : (
        <>
          <rect x="1.75" y="4.5" width="20.5" height="15" rx="2" />
          <path d="M2 9h3.5v6H2M22 9h-3.5v6H22" />
          <path d="M12 5v4.2M12 14.8V19" />
          <circle cx="12" cy="12" r="2.8" />
        </>
      )}
    </svg>
  );
}
