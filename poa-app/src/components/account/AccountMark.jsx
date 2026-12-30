import React from 'react';

// One Poa identity travels across all of a member's organizations.
export default function AccountMark({ className }) {
  return (
    <svg className={className} aria-hidden="true" viewBox="0 0 228 165" fill="none"
      stroke="#16182b" strokeWidth="2.7" strokeLinecap="round" strokeLinejoin="round">
      <path fill="#fff" d="M95 172C96 116 100 20 149 20s56 94 57 152Z" />
      <g fill="#ffda68">
        <path d="M102 53c3-32 24-45 48-45 25 0 45 17 48 45Z" />
        <path d="M142 32l1-24q0-3 4-3h8q4 0 4 3l1 24" />
        <rect x="94" y="49" width="112" height="10" rx="3" />
      </g>
      <g fill="#fff">
        <circle cx="132" cy="85" r="15" />
        <circle cx="170" cy="85" r="15" />
      </g>
      <g fill="#16182b" stroke="none">
        <circle cx="127" cy="88" r="10" /><circle cx="165" cy="88" r="10" />
      </g>
      <path d="M143 104q5 5 11 0" />
      <path fill="#ffa8aa" stroke="none" d="M179 106c0 5-15 5-15 0s15-5 15 0Z" />
      <path d="M38 50l-10-8m30-2-2-13m19 21 8-9" />
      <g transform="rotate(-13 76 117)">
        <rect x="32" y="62" width="86" height="113" rx="8" fill="#6e60be" />
        <path fill="#fff" d="M39 66h72q3 0 3 3v9H37Z" />
        <rect x="30" y="70" width="88" height="107" rx="7" fill="#ac99ff" />
        <path d="M43 71v99" />
        <g fill="#ffdf74" strokeWidth="2.2">
          <circle cx="80" cy="112" r="22" />
          <ellipse cx="80" cy="112" rx="10" ry="22" />
          <path d="M58 112h44m-41-11q19 8 38 0m-38 22q19-8 38 0" />
        </g>
        <path d="M65 147h30" strokeWidth="4" />
      </g>
      <path d="M127 124q12-1 12 11c0 16-22 17-22 0 0-7 3-10 10-11Z" fill="#fff" />
      <path d="M139 134q14 1 19-9" />
    </svg>
  );
}
