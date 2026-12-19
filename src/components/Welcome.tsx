import "./Welcome.css";

const formats = [
  ["ZIP / RAR", "M3 4h18v4H3zM5 8v12h14V8m-9 4h4"],
  ["画像", "M3 3h18v18H3zM3 17l5-5 4 4 4-5 5 6M10 8a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0"],
  ["フォルダ", "M2 5h8l2 3h10v12H2z"],
];

export function Welcome() {
  return (
    <section className="welcome">
      <svg className="waves" viewBox="0 0 1000 400" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <linearGradient id="wave">
            <stop stopColor="#37dcff" />
            <stop offset=".49" stopColor="#6373ff" stopOpacity=".25" />
            <stop offset="1" stopColor="#ba71ff" />
          </linearGradient>
        </defs>
        <g fill="none" stroke="url(#wave)" strokeWidth=".85">
          {Array.from({ length: 46 }, (_, i) => (
            <path
              key={i}
              opacity={0.65 - i * 0.012}
              d={`M-10 ${100 + i * 5} C210 ${80 + i * 7} 250 ${450 - i * 7} 560 ${310 - i * 2} S870 ${80 + i * 6} 1010 ${148 + i * 3}`}
            />
          ))}
        </g>
      </svg>
      <img className="hologram" src="/book.svg" alt="" />
      <h1>ファイルをここにドロップ</h1>
      <ul>
        {formats.map(([label, path]) => (
          <li key={label}>
            <svg aria-hidden="true" viewBox="0 0 24 24">
              <path d={path} />
            </svg>
            {label}
          </li>
        ))}
      </ul>
    </section>
  );
}
