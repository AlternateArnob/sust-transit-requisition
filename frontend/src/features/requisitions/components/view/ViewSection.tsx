import type { ReactNode } from "react";

import { FORM_SECTION_CLASS, FORM_SECTION_TITLE_CLASS } from "@/shared/ui/formStyles";

interface ViewSectionProps {
  title: ReactNode;
  /** `data-view` marker, so tests (and people reading the DOM) can find the section. */
  view?: string;
  children: ReactNode;
}

/**
 * One section of the requisition view: the same uppercase title with a rule under it as the form.
 * Every part of the view (the application, Documents, Actions) is one of these, whoever is looking.
 */
export default function ViewSection({ title, view, children }: ViewSectionProps) {
  return (
    <section className={FORM_SECTION_CLASS} data-view={view}>
      <h2 className={`${FORM_SECTION_TITLE_CLASS} mb-3`}>{title}</h2>
      {children}
    </section>
  );
}
