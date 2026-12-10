import { Check } from "lucide-react";

import { AUDIENCES, GUIDELINES } from "../content";
import SectionHeading from "./SectionHeading";

/** Eligible applicants (with their email domain, requirements §6) and what to do before applying. */
export default function WhoCanApply() {
  return (
    <section
      id="who-can-apply"
      aria-labelledby="who-can-apply-title"
      className="scroll-mt-24 px-4 py-20 sm:px-6"
    >
      <div className="mx-auto grid max-w-6xl gap-12 lg:grid-cols-2">
        <div>
          <SectionHeading
            id="who-can-apply-title"
            eyebrow="Who can apply"
            title="For the SUST community"
            intro="Anyone listed in the university directory can register with their official university email."
            align="left"
          />
          <ul className="mt-8 space-y-3">
            {AUDIENCES.map((audience) => (
              <li
                key={audience.title}
                className="flex items-center gap-4 rounded-xl border border-border bg-white p-4 shadow-sm"
              >
                <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-sust-green-soft text-sust-green-dark">
                  <audience.icon aria-hidden="true" className="h-5 w-5" />
                </span>
                <span className="flex-1 font-semibold text-primary">{audience.title}</span>
                <code className="rounded-md bg-sust-gold-soft px-2 py-1 text-xs font-medium text-primary">
                  {audience.email}
                </code>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-2xl bg-primary p-8 text-white shadow-xl sm:p-10">
          <h3 className="font-display text-2xl font-semibold">Before you apply</h3>
          <div aria-hidden="true" className="mt-3 h-0.5 w-12 bg-sust-gold" />
          <ul className="mt-6 space-y-4">
            {GUIDELINES.map((item) => (
              <li key={item} className="flex gap-3 text-sm leading-relaxed text-white/85">
                <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-sust-gold text-primary-deep">
                  <Check aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={3} />
                </span>
                {item}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
