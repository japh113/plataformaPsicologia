export default function CarePageHeader({ title, description, date, actions, headingId, headingRef, level = 'h2' }) {
  const Heading = level;
  return <header className="care-card care-page-header">
    <div className="min-w-0">
      {date && <p className="home-agenda-date">{date}</p>}
      <Heading id={headingId} ref={headingRef} tabIndex={headingRef ? -1 : undefined}>{title}</Heading>
      {description && <p className="care-muted">{description}</p>}
    </div>
    {actions && <div className="care-page-header__actions">{actions}</div>}
  </header>;
}
