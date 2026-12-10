import { STEPS } from "../content";
import SectionHeading from "./SectionHeading";

/** The requisition workflow (requirements §19) as a numbered timeline. */
export default function HowItWorks() {
  return (
    <section
      id="how-it-works"
      aria-labelledby="how-it-works-title"
      className="scroll-mt-24 px-4 py-20 sm:px-6"
    >
      <div className="mx-auto max-w-6xl">
        <SectionHeading
          id="how-it-works-title"
          eyebrow="How it works"
          title="From application to journey in five steps"
          intro="Each requisition follows the same path, and you can see which step it has reached at any time."
        />

        <ol className="relative mt-14 grid gap-8 md:grid-cols-5 md:gap-4">
          <span
            aria-hidden="true"
            className="absolute left-0 right-0 top-6 hidden h-0.5 bg-gradient-to-r from-sust-gold/20 via-sust-gold to-sust-gold/20 md:block"
          />
          {STEPS.map((step, index) => (
            <li
              key={step.title}
              className="relative flex gap-4 md:flex-col md:items-center md:text-center"
            >
              <span className="relative z-10 flex h-12 w-12 shrink-0 items-center justify-center rounded-full border-4 border-white bg-primary font-display text-lg font-semibold text-sust-gold shadow-md ring-1 ring-sust-gold/40">
                {index + 1}
              </span>
              <div className="md:mt-4">
                <h3 className="text-lg font-semibold text-primary">{step.title}</h3>
                <p className="mt-0.5 text-xs font-semibold uppercase tracking-wide text-sust-green-dark">
                  {step.who}
                </p>
                <p className="mt-2 text-sm leading-relaxed text-text-muted">{step.text}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
