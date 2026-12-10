import { HIGHLIGHTS } from "../content";

/** Four short benefits in a white card that overlaps the bottom of the hero. */
export default function Highlights() {
  return (
    <section aria-label="What the system does" className="relative z-10 -mt-16 px-4 sm:px-6">
      <ul className="mx-auto grid max-w-6xl gap-px overflow-hidden rounded-2xl border border-border bg-border shadow-xl shadow-primary/10 sm:grid-cols-2 lg:grid-cols-4">
        {HIGHLIGHTS.map((item) => (
          <li key={item.title} className="bg-white p-6">
            <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-sust-green-soft text-sust-green-dark">
              <item.icon aria-hidden="true" className="h-5 w-5" />
            </span>
            <h3 className="mt-4 text-base font-semibold text-primary">{item.title}</h3>
            <p className="mt-2 text-sm leading-relaxed text-text-muted">{item.text}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
