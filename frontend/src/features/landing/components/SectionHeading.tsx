interface SectionHeadingProps {
  id: string;
  eyebrow: string;
  title: string;
  intro?: string;
  align?: "left" | "center";
}

/** Small gold-ruled label, serif title and one line of introduction for each landing section. */
export default function SectionHeading({
  id,
  eyebrow,
  title,
  intro,
  align = "center",
}: SectionHeadingProps) {
  const centered = align === "center";
  return (
    <div className={centered ? "mx-auto max-w-2xl text-center" : "max-w-2xl"}>
      <p
        className={`flex items-center gap-3 text-xs font-semibold uppercase tracking-[0.18em] text-sust-green-dark ${
          centered ? "justify-center" : ""
        }`}
      >
        <span aria-hidden="true" className="h-px w-8 bg-sust-gold" />
        {eyebrow}
        {centered ? <span aria-hidden="true" className="h-px w-8 bg-sust-gold" /> : null}
      </p>
      <h2
        id={id}
        className="mt-3 text-balance font-display text-3xl font-semibold text-primary sm:text-4xl"
      >
        {title}
      </h2>
      {intro ? <p className="mt-4 text-base leading-relaxed text-text-muted">{intro}</p> : null}
    </div>
  );
}
