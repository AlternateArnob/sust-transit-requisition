import Spinner from "@/shared/ui/Spinner";

/** Shown for the moment a page's code is being downloaded (each page is its own file). */
export default function PageLoader() {
  return (
    <div className="flex min-h-[40vh] items-center justify-center">
      <Spinner label="Loading page…" />
    </div>
  );
}
