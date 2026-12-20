import "./Welcome.css";

const formats = [
  ["ZIP / RAR", "M3 4h18v4H3zM5 8v12h14V8m-9 4h4"],
  ["画像", "M3 3h18v18H3zM3 17l5-5 4 4 4-5 5 6M10 8a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0"],
  ["フォルダ", "M2 5h8l2 3h10v12H2z"],
];

export function Welcome() {
  return (
    <section className="welcome">
      <img className="welcome-book" src="/book.svg" alt="" />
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
