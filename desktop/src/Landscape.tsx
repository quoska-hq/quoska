// The same alpine skyline frames the clock and the connection screen.
export function Landscape() {
  const trees = [
    [6, 124, 1.2],
    [30, 122, 0.7],
    [47, 125, 1],
    [70, 127, 0.45],
    [295, 119, 0.64],
    [321, 112, 1.05],
    [338, 108, 0.7],
    [366, 110, 1.55],
    [389, 105, 1.25],
  ];
  return (
    <svg className="landscape" viewBox="0 0 400 150" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      <defs>
        <linearGradient id="sky" x2="0" y2="1">
          <stop stopColor="#f4f1ff" />
          <stop offset="1" stopColor="#fce4c5" />
        </linearGradient>
        <linearGradient id="hill">
          <stop stopColor="#7564c7" />
          <stop offset="1" stopColor="#ac99ed" />
        </linearGradient>
        <path id="fir" d="M0 0v-12m-10 5 6-12h-4l6-12h-3l5-13 5 13H2l6 12H4l6 12z" />
      </defs>
      <path fill="url(#sky)" d="M0 0h400v150H0z" />
      <circle cx="269" cy="68" r="37" fill="#ffb663" />
      <g fill="#fffdf7">
        <path d="M55 49q3-6 13-6 8-16 21-4 12-2 17 10zM295 57q3-6 12-6 9-13 19 1 11-2 15 5z" />
      </g>
      <path fill="#d8cdf8" d="m0 73 38-9 24 11 43-16 55 29 55-23 45 13 40-12 44 14 56-23v93H0z" />
      <path fill="#b9a6f1" d="M0 44Q62 65 98 88Q151 120 222 94L315 69 400 95V150H0z" />
      <path fill="url(#hill)" d="M0 93Q58 67 145 100Q219 127 262 100T400 85V150H0Z" />
      <path fill="#6957b3" d="M0 110Q62 96 119 117T250 121Q327 89 400 101V150H0z" />
      <g transform="translate(91 85)">
        <path fill="#fdf1da" d="M0 14 11 3l11 11v17H0z" />
        <path fill="#c6b3ee" d="M22 14h21v17H22z" />
        <path
          fill="#393056"
          d="m-4 15 15-15h22l14 15H20L11 6l-9 9zM8 20h6v11H8zM27 19h5v5h-5zM35 19h5v5h-5z"
        />
        <path fill="#433466" d="M30-4h5V7h-5z" />
      </g>
      <g fill="#443778" stroke="#443778">
        {trees.map(([x, y, scale]) => (
          <use key={x} href="#fir" transform={`translate(${x} ${y}) scale(${scale})`} />
        ))}
      </g>
      <path fill="#443778" d="M0 112q65-12 139 8t118-3q69-24 143-24v57H0z" />
      <path fill="#302952" d="M0 124q89 18 204 9t196-21v38H0z" />
      <path
        className="birds"
        fill="none"
        stroke="#413563"
        strokeWidth="1.7"
        strokeLinecap="round"
        d="M154 37q5-1 8 4 2-6 8-7m8 16q3-1 6 3 2-5 6-6m-2-22q5-1 7 3 2-5 6-6"
      />
    </svg>
  );
}
