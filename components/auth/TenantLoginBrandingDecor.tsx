/** Warm marketing backdrop for tenant login branding panel (tactics + canopy). */
export function TenantLoginBrandingDecor() {
  return (
    <div className="sce-login-branding-panel__canopy" aria-hidden="true">
      <div className="sce-login-branding-panel__tactics-art">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/backgrounds/sce-hero-tactics-overlay.png"
          alt=""
          width={2039}
          height={771}
          decoding="async"
          className="sce-login-branding-panel__tactics-img"
        />
      </div>
      <div className="sce-login-branding-panel__canopy-art" />
    </div>
  );
}