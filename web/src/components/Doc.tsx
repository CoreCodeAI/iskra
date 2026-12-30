import type { ReactNode } from "react";

/** The building blocks of a documentation page under `app/[lang]/docs`. */

export function H2({ id, children }: { id: string; children: ReactNode }) {
  return (
    <h2 id={id} className="mt-16 scroll-mt-28 font-display text-[clamp(22px,2.4vw,30px)] font-medium tracking-[-0.02em]">
      {children}
    </h2>
  );
}

export function P({ children }: { children: ReactNode }) {
  return <p className="mt-4 leading-[1.75] text-ink/85">{children}</p>;
}

export function Code({ children }: { children: string }) {
  return (
    <pre className="mt-4 overflow-x-auto rounded-2xl border border-line bg-bg-2 p-5 font-mono text-[13px] leading-[1.65] text-ink/90">
      <code>{children}</code>
    </pre>
  );
}

export function Table({ head, rows }: { head: readonly string[]; rows: readonly (readonly ReactNode[])[] }) {
  return (
    <div className="mt-4 overflow-x-auto rounded-2xl border border-line">
      <table className="w-full border-collapse text-left text-[14px] leading-[1.6]">
        <thead>
          <tr className="bg-white/[0.03] text-muted">
            {head.map((h) => (
              <th key={h} className="px-3 py-3 md:px-4 font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i} className="border-t border-line align-top">
              {row.map((cell, j) => (
                <td key={j} className="px-3 py-3 md:px-4">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export const mono = (s: string) => <code className="font-mono text-[13px] text-spark-2">{s}</code>;

export const link = (href: string, text: string) => (
  <a href={href} className="text-spark-2 underline decoration-spark-2/40 underline-offset-4 hover:decoration-spark-2">
    {text}
  </a>
);
