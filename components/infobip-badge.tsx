/**
 * Footer badge requested by Infobip Startup Tribe welcome marketing kit.
 * Links to https://www.infobip.com/startups/ per program guidelines.
 */
export function InfobipTribeBadge() {
  return (
    <a
      href="https://www.infobip.com/startups/"
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Supported by Infobip Startup Tribe"
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 8,
        color: "var(--muted)",
        textDecoration: "none",
        fontSize: 12,
        opacity: 0.9,
      }}
    >
      <span>Supported by</span>
      <img
        src="/images/infobip-startup-tribe.svg"
        alt="Infobip Startup Tribe"
        width={116}
        height={24}
        style={{ height: 20, width: "auto", display: "block" }}
      />
    </a>
  );
}
