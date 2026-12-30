import React from 'react';

// Poa with an instant camera and a freshly printed portrait.
export default function ProfileMark({ className }) {
  return (
    <svg className={className} aria-hidden="true" viewBox="0 0 266 164" fill="none"
      stroke="#18192b" strokeWidth="2.55" strokeLinecap="round" strokeLinejoin="round">
      <g transform="rotate(12 213 93)">
        <rect x="181" y="55" width="71" height="83" rx="4" fill="white" />
        <rect x="189" y="63" width="55" height="54" rx="1.5" fill="#ffaeb4" strokeWidth="2" />
        <path d="M208 84c-7-10-19 2-6 11l8 6c7-6 15-12 10-18-4-4-9-2-12 1Z" fill="#fff5e0" strokeWidth="2" />
        <path d="M232 75v9m-4-5h8m-7 24v5m-3-3h6" strokeWidth="1.8" />
      </g>
      <path fill="#fff" d="M82 168C84 103 86 18 142 18c53 0 57 78 61 150Z" />
      <g fill="#ffda68">
        <path d="M90 53C92 24 112 9 141 9s49 17 51 44Z" />
        <path d="M132 35l1-27q0-3 4-3h10q4 0 4 3l1 27" />
        <rect x="82" y="50" width="118" height="10" rx="3" />
      </g>
      <g fill="white">
        <circle cx="119" cy="84" r="16" /><circle cx="160" cy="84" r="16" />
      </g>
      <g fill="#18192b" stroke="none">
        <circle cx="115" cy="87" r="10.5" /><circle cx="156" cy="87" r="10.5" />
      </g>
      <path d="M135 102q5 5 11-1" />
      <path d="M53 93V81q0-4 4-4h13q4 0 4 4v12" fill="#ff939b" />
      <rect x="33" y="88" width="98" height="69" rx="9" fill="#82e8cb" />
      <path d="M34 110h96" />
      <rect x="44" y="96" width="19" height="8" rx="1" fill="#fff" strokeWidth="2" />
      <circle cx="118" cy="100" r="3.4" fill="#ffda68" strokeWidth="2" />
      <circle cx="86" cy="124" r="25" fill="#fff" />
      <circle cx="86" cy="124" r="18" fill="#555789" />
      <circle cx="86" cy="124" r="10" fill="#18192b" />
      <circle cx="80" cy="117" r="4" fill="white" stroke="none" />
      <path d="M32 117c11-2 15 6 11 15-4 10-19 9-21-2-1-6 3-12 10-13Zm98 0c-9 0-12 10-7 16 9 12 23 4 20-6-2-6-6-10-13-10Z" fill="#fff" />
      <path d="M35 52V40m-13 21L11 55m39 1 7-10" />
      <path d="M36 63q2 11 13 13-11 2-13 12-3-10-13-12 10-2 13-13Z" fill="#ffda68" strokeWidth="2" />
      <path d="M208 33l7-7m4 18 10-2" />
    </svg>
  );
}
