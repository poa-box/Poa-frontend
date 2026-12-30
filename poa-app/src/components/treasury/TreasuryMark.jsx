import React from 'react';

// Poa keeps watch over the shared fund. The art is decorative so no asset
// request or accessible label competes with the real balance.
export default function TreasuryMark({ className }) {
  return (
    <svg className={className} aria-hidden="true" viewBox="0 0 240 172" fill="none"
      stroke="#16182b" strokeWidth="2.7" strokeLinecap="round" strokeLinejoin="round">
      {/* Hard hat and face */}
      <path fill="#fff" d="M19 177C20 119 23 20 78 20c44 0 55 75 56 157Z" />
      <g fill="#ffda68">
        <path d="M27 55C29 23 51 9 77 9c29 0 48 18 51 46Z" />
        <path d="M68 35 69 8q0-3 4-3h10q4 0 4 3l1 27" />
        <path d="M22 51h111q3 0 3 3v4q0 3-3 3H22q-3 0-3-3v-4q0-3 3-3Z" />
      </g>
      <g fill="#fff">
        <circle cx="58" cy="88" r="16" /><circle cx="98" cy="88" r="16" />
      </g>
      <g fill="#16182b" stroke="none">
        <circle cx="62" cy="91" r="10.5" /><circle cx="102" cy="91" r="10.5" />
      </g>
      <path d="M74 106q5 4 10-1" />
      {/* A coin going into the communal piggy bank */}
      <g transform="rotate(14 158 63)">
        <circle cx="158" cy="63" r="20" fill="#ffc744" />
        <circle cx="158" cy="63" r="14.5" fill="#ffe693" strokeWidth="1.6" />
        <path fill="#edac27" strokeWidth="1.7" d="m158 53 3 6 7 1-5 5 1 7-6-4-6 4 1-7-5-5 7-1Z" />
      </g>
      <path d="m132 36-5-6m21 0-1-9m36 19 7-6" />
      <path d="M107 134c-18-1-18-12-12-13 6-1 8 9-2 9-6 0-10-4-11-9" />
      <path fill="#ffadac" d="M105 131c0-24 21-44 55-44q14 0 24 4l18-13q5-3 5 3l-1 20q9 7 12 17l8 1q4 0 4 5v16q0 4-5 5l-11 1q-6 10-17 14l-1 10q0 2-3 2h-15l-3-9q-13 3-32 0l-3 9h-15q-3 0-3-3l-1-13q-16-10-16-25Z" />
      <path d="M141 101q15-5 30-2" strokeWidth="4" />
      <circle cx="196" cy="118" r="3.7" fill="#16182b" stroke="none" />
      <ellipse cx="190" cy="131" rx="8" ry="4.5" stroke="none" fill="#f68087" />
      <path d="M222 130v5" />
      <g fill="#ffda68">
        {[0, 1, 2].map(i => (
          <g key={i} transform={`translate(${i === 1 ? 3 : 0} ${-i * 9})`}>
            <path d="M53 159v8c0 8 50 8 50 0v-8Z" />
            <ellipse cx="78" cy="159" rx="25" ry="5" fill="#ffe998" />
          </g>
        ))}
      </g>
    </svg>
  );
}
