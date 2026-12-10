import PageTitle from "@/shared/ui/PageTitle";
import { formatLongDate } from "@/shared/utils/date";

export default function DashboardHeader({ subtitle }: { subtitle: string }) {
  return (
    <PageTitle
      title="Dashboard"
      subtitle={
        <>
          {subtitle} — {formatLongDate()}
        </>
      }
    />
  );
}
