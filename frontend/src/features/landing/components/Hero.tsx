import { ArrowRight, FilePlus2, LayoutDashboard, LogIn } from "lucide-react";
import { Link } from "react-router-dom";

import { PATHS } from "@/app/paths";
import illustration from "@/assets/landing/sylhet-transit.jpg";
import ButtonLink from "@/shared/ui/ButtonLink";

interface HeroProps {
  isAuthenticated: boolean;
  homePath: string;
  /** Applicants and Heads can apply; transport staff and the Super Admin cannot. */
  canApply: boolean;
}

/** Contour lines echoing the rows of Sylhet's tea gardens, drawn faintly behind the hero text. */
function TeaRows() {
  return (
    <svg
      aria-hidden="true"
      className="absolute inset-0 h-full w-full"
      viewBox="0 0 1200 600"
      preserveAspectRatio="xMidYMid slice"
      fill="none"
      stroke="currentColor"
    >
      {Array.from({ length: 9 }, (_, i) => (
        <path
          key={i}
          d={`M-50 ${330 + i * 34} C 250 ${250 + i * 34} 520 ${300 + i * 34} 760 ${270 + i * 34} S 1150 ${210 + i * 34} 1260 ${240 + i * 34}`}
          strokeWidth="1.2"
        />
      ))}
    </svg>
  );
}

export default function Hero({ isAuthenticated, homePath, canApply }: HeroProps) {
  return (
    <section
      aria-labelledby="hero-title"
      className="relative overflow-hidden bg-gradient-to-br from-primary-deep via-primary to-[#16365f] text-white"
    >
      <div className="text-white/[0.06]">
        <TeaRows />
      </div>
      <div
        aria-hidden="true"
        className="absolute -right-32 -top-32 h-96 w-96 rounded-full bg-sust-gold/10 blur-3xl"
      />

      <div className="relative mx-auto grid max-w-6xl items-center gap-12 px-4 pb-28 pt-14 sm:px-6 lg:grid-cols-[1.1fr_1fr] lg:pb-32 lg:pt-20">
        <div>
          <h1
            id="hero-title"
            className="text-balance font-display text-4xl font-semibold leading-[1.1] sm:text-5xl"
          >
            University vehicles, requested and approved{" "}
            <span className="text-sust-gold">online.</span>
          </h1>
          <p className="mt-6 max-w-xl text-base leading-relaxed text-white/80 sm:text-lg">
            Apply for a SUST vehicle for departmental, club or personal travel. Your request reaches
            your Department or Office Head automatically, then the Transport Office, and you can
            follow it until your confirmation slip is ready.
          </p>

          <div className="mt-9 flex flex-col gap-3 sm:flex-row">
            {canApply ? (
              <ButtonLink
                to={PATHS.apply}
                variant="accent"
                size="lg"
                icon={FilePlus2}
                iconEnd={ArrowRight}
              >
                Submit a requisition
              </ButtonLink>
            ) : null}
            {isAuthenticated ? (
              <ButtonLink
                to={homePath}
                variant={canApply ? "outlineLight" : "accent"}
                size="lg"
                icon={LayoutDashboard}
              >
                Go to my dashboard
              </ButtonLink>
            ) : (
              <ButtonLink to={PATHS.login} variant="outlineLight" size="lg" icon={LogIn}>
                Log in
              </ButtonLink>
            )}
          </div>

          {!isAuthenticated ? (
            <p className="mt-6 text-sm text-white/70">
              New here?{" "}
              <Link
                to={PATHS.register}
                className="font-semibold text-white underline decoration-sust-gold underline-offset-4 hover:text-sust-gold"
              >
                Create an account
              </Link>{" "}
              with your SUST email.
            </p>
          ) : null}
        </div>

        <div className="relative mx-auto w-full max-w-xl">
          <div
            aria-hidden="true"
            className="absolute -bottom-4 -right-4 h-full w-full rounded-[22px] border-2 border-sust-gold/60"
          />
          <img
            src={illustration}
            alt="A SUST bus on a road through Sylhet's tea-garden hills"
            width={640}
            height={440}
            className="relative w-full rounded-[20px] shadow-2xl shadow-black/30"
          />
        </div>
      </div>
    </section>
  );
}
