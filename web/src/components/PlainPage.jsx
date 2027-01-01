import { Link } from 'react-router';

/** A short public text page. `parts` is a list of [heading, text]. */
export default function PlainPage({ title, intro, parts, children }) {
  return (
    <main className="mx-auto max-w-2xl px-5 py-12">
      <Link to="/" className="h-display text-3xl">Darkroom</Link>
      <h1 className="h-display mt-12 text-5xl">{title}</h1>
      <p className="mt-4 text-dim">{intro}</p>
      {parts.map(([heading, text]) => (
        <section key={heading} className="mt-8">
          <h2 className="text-lg font-semibold">{heading}</h2>
          <p className="mt-2 leading-relaxed text-paper/85">{text}</p>
        </section>
      ))}
      <div className="mt-10 border-t border-seam pt-6 text-sm leading-relaxed text-dim">{children}</div>
    </main>
  );
}
