import { useId } from "react";

export function BrowserLogo({ kind }: { kind: string }) {
  const mark = kind === "chrome" ? <ChromeMark />
    : kind === "edge" ? <EdgeMark />
      : kind === "firefox" ? <FirefoxMark />
        : kind === "brave" ? <BraveMark />
          : <DefaultMark />;
  return <span className="pm-wizard-browser-logo">{mark}</span>;
}

function ChromeMark() {
  const clipId = useId().replace(/:/g, "");
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true">
      <defs>
        <clipPath id={clipId}>
          <circle cx="24" cy="24" r="20" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clipId})`}>
        <rect width="48" height="48" fill="#34A853" />
        <polygon points="24,24 48,0 0,0" fill="#EA4335" />
        <polygon points="24,24 0,0 0,48" fill="#FBBC04" />
      </g>
      <circle cx="24" cy="24" r="8.5" fill="#fff" />
      <circle cx="24" cy="24" r="6" fill="#4285F4" />
    </svg>
  );
}

function EdgeMark() {
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#0078D4" d="M40 20c0-9-7.2-16-16.5-16C13.6 4 6 12 6 22.2 6 25 6.7 27.6 8 30c3.6-7.2 11-11 18.6-9.2 3.6.8 6.4 3.4 7.6 6.8-3.4 1.2-6.6.4-8.8-2.2-4.2-4.6-11-3.2-13.2 1.6 3.4 9.2 14 13.6 23.2 8.4C41.6 32.6 44 26.2 44 20.4 44 18.8 43.7 17.4 43.2 16 42.2 17.2 41.2 18.6 40 20z" />
      <path fill="#36C752" d="M15.6 33.4c6.6 5.2 16.6 3.2 21.2-3.6-2.2 8.2-10.4 13-18.6 10.6-4.6-1.4-7.8-4.6-9.4-8.4 2 1.2 4.2 1.8 6.8 1.4z" />
      <path fill="#0A8FE8" d="M12.2 27.6c3.4-5 10.4-6.6 16-3.4 2.2 1.2 4 3.2 5.2 5.4-5.6 2.6-12.4 1.6-16.8-2.2-1.6-1.4-2.8-2.2-4.4.2z" />
    </svg>
  );
}

function FirefoxMark() {
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true">
      <circle cx="24" cy="24" r="20" fill="#FF7139" />
      <path fill="#FFD" d="M14.5 31.5c2.2 4.6 8.4 7 15 4.4 1.6-6.6-2.6-9-2.2-14.2 4.8 2.4 8.6-2.2 6.2-8.6-7 2.2-9.2 7.4-11.2 10.2-2.4-5-7.2-5.2-9.4-.4 2.6 2.4 2.8 7.2 1.6 9z" />
      <circle cx="29" cy="19" r="1.7" fill="#1B1430" />
    </svg>
  );
}

function BraveMark() {
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#FB542B" d="M24 5 39 11.5V24c0 8.8-6.4 15.4-15 19.5C15.4 39.4 9 32.8 9 24V11.5z" />
      <path fill="#fff" d="M24 15.5 31 27h-4.2L24 34l-2.8-7H17z" />
    </svg>
  );
}

function DefaultMark() {
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true">
      <circle cx="24" cy="24" r="16" fill="none" stroke="currentColor" strokeWidth="3" />
      <path fill="none" stroke="currentColor" strokeWidth="3" d="M24 8c5 4.5 7.5 10 7.5 16S29 35.5 24 40c-5-4.5-7.5-10-7.5-16S19 12.5 24 8zM8 24h32" />
    </svg>
  );
}
