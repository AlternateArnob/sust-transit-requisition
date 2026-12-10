import { REQUISITION_TYPES } from "../content";
import SectionHeading from "./SectionHeading";

export default function RequisitionTypes() {
  return (
    <section
      id="requisition-types"
      aria-labelledby="requisition-types-title"
      className="scroll-mt-24 border-y border-border bg-white px-4 py-20 sm:px-6"
    >
      <div className="mx-auto max-w-6xl">
        <SectionHeading
          id="requisition-types-title"
          eyebrow="Requisition types"
          title="Choose the purpose of your trip"
          intro="Every application states one of three purposes. The Transport Office uses it to plan vehicles and to keep the mileage record."
        />
        <ul className="mt-12 grid gap-6 md:grid-cols-3">
          {REQUISITION_TYPES.map((type) => (
            <li
              key={type.title}
              className="group relative overflow-hidden rounded-2xl border border-border bg-surface p-7 transition-shadow hover:shadow-lg"
            >
              <span
                aria-hidden="true"
                className="absolute inset-x-0 top-0 h-1 bg-sust-gold opacity-70 transition-opacity group-hover:opacity-100"
              />
              <span className="inline-flex h-12 w-12 items-center justify-center rounded-xl bg-primary text-sust-gold">
                <type.icon aria-hidden="true" className="h-6 w-6" />
              </span>
              <h3 className="mt-5 font-display text-xl font-semibold text-primary">{type.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-text-muted">{type.text}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
