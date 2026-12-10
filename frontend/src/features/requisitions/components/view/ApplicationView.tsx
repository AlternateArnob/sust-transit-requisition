import type { ReactNode } from "react";

import GovFormMasthead from "@/features/requisitions/components/application/GovFormMasthead";
import DocumentThumb from "@/features/requisitions/components/view/DocumentThumb";
import SignatureBox from "@/features/requisitions/components/view/SignatureBox";
import {
  type ApplicationViewer,
  historyEvents,
  viewOptions,
} from "@/features/requisitions/utils/applicationView";
import { formatDateRange } from "@/features/requisitions/utils/requisitionUtils";
import { FORM_SECTION_CLASS, FORM_SECTION_TITLE_CLASS } from "@/shared/ui/formStyles";
import {
  ApplicationStatusBadge,
  AwaitingAuthorityBadge,
  RequisitionTypeBadge,
  TripStatusBadge,
} from "@/shared/ui/StatusBadge";
import { formatDate, formatDateTime } from "@/shared/utils/date";
import { profileLabel } from "@/shared/utils/profileLabel";
import type { Requisition, Trip } from "@/types";

interface ApplicationViewProps {
  requisition: Requisition;
  viewer: ApplicationViewer;
  /** Heading of the masthead, e.g. "Requisition Review". */
  formTitle?: string;
  /** Used only when the application has no signature saved on it (an old one): the applicant's own. */
  fallbackSignatureUrl?: string | undefined;
  /** Shown right under the masthead (a returned-for-correction or send-back note). */
  notices?: ReactNode;
  /** Shown right above the journey (an action's error), where the actions are. */
  beforeJourney?: ReactNode;
  /** Replaces the read-only trip card, for a role that acts on trips (assign, approve, reject). */
  renderTrip?: (trip: Trip, index: number) => ReactNode;
}

/**
 * One read-only view of an application, in the layout of the form: requester, transport user,
 * journey, then the details with the document and the requester's signature. What else is shown
 * (the recommendation, the vehicle and driver, the history) depends on who is looking.
 */
export default function ApplicationView({
  requisition,
  viewer,
  formTitle = "Vehicle Requisition",
  fallbackSignatureUrl,
  notices,
  beforeJourney,
  renderTrip,
}: ApplicationViewProps) {
  const options = viewOptions(viewer);
  const signatureUrl = requisition.requesterSignatureUrl ?? fallbackSignatureUrl;
  const tripCount = requisition.trips.length;

  return (
    <div className="space-y-7" data-view="application">
      <GovFormMasthead formTitle={formTitle} applicationNo={requisition.id} />

      <div className="flex flex-wrap items-center justify-end gap-2">
        <RequisitionTypeBadge type={requisition.requisitionType} />
        <ApplicationStatusBadge status={requisition.status} />
        <AwaitingAuthorityBadge requisition={requisition} />
      </div>

      {notices}

      <Section title="Requester Information">
        <Field label="Requester" value={requisition.requesterName} />
        <Field
          label="Applicant type"
          value={
            requisition.applicantProfile ? profileLabel(requisition.applicantProfile) : undefined
          }
        />
        <Field label="Department / Office" value={requisition.department} />
        <Field label="Designation" value={requisition.requesterDesignation} />
      </Section>

      <Section title="Transport User">
        <Field label="Name" value={requisition.requesterName} />
        <Field label="Mobile number" value={requisition.contactNumber} />
        <Field label="Request type" value={requisition.requisitionType} />
        <Field label="Date" value={formatDateRange(requisition.startDate, requisition.endDate)} />
      </Section>

      {beforeJourney}

      <div className={FORM_SECTION_CLASS} data-view="journey">
        <h2 className={`${FORM_SECTION_TITLE_CLASS} mb-3`}>
          Journey Details ({tripCount} {tripCount === 1 ? "trip" : "trips"})
        </h2>
        <p className="mb-3 text-sm text-form-ink">{requisition.purpose}</p>
        <div className="space-y-3">
          {tripCount === 0 ? (
            <p className="text-sm text-form-muted">No trip details yet.</p>
          ) : (
            requisition.trips.map((trip, index) =>
              renderTrip ? (
                renderTrip(trip, index)
              ) : (
                <ReadOnlyTrip
                  key={trip.id}
                  trip={trip}
                  index={index}
                  count={tripCount}
                  showAllocation={options.showAllocation}
                />
              ),
            )
          )}
        </div>
      </div>

      <div className={FORM_SECTION_CLASS} data-view="details">
        <h2 className={`${FORM_SECTION_TITLE_CLASS} mb-3`}>Details and Signature</h2>
        <div className="flex flex-wrap items-start gap-8">
          {requisition.supportingDocumentUrl ? (
            <div>
              <p className="mb-1.5 text-xs font-medium text-form-muted">Supporting document</p>
              <DocumentThumb
                url={requisition.supportingDocumentUrl}
                name={requisition.supportingDocumentName}
              />
            </div>
          ) : null}
          <div>
            <p className="mb-1.5 text-xs font-medium text-form-muted">Requester&apos;s signature</p>
            <SignatureBox
              label="Requester"
              url={signatureUrl}
              name={requisition.requesterName}
              date={formatDate(requisition.createdAt)}
            />
          </div>
        </div>
      </div>

      {options.showRecommendation && requisition.recommenderName ? (
        <div className={FORM_SECTION_CLASS} data-view="recommendation">
          <h2 className={`${FORM_SECTION_TITLE_CLASS} mb-3`}>Recommendation</h2>
          <div className="flex flex-wrap items-start gap-8">
            <div className="min-w-[14rem] flex-1 space-y-2 text-sm">
              <Field label="Recommended by" value={requisition.recommenderName} />
              <Field label="Designation" value={requisition.recommenderDesignation} />
              <Field label="Department / Office" value={requisition.recommenderDepartment} />
              {requisition.recommenderMessage ? (
                <p className="text-form-ink">“{requisition.recommenderMessage}”</p>
              ) : null}
            </div>
            <SignatureBox
              label="Recommender"
              url={requisition.recommenderSignatureUrl}
              name={requisition.recommenderName}
              date={requisition.recommendedAt ? formatDate(requisition.recommendedAt) : undefined}
            />
          </div>
        </div>
      ) : null}

      {options.showHistory ? (
        <div className={FORM_SECTION_CLASS} data-view="history">
          <h2 className={`${FORM_SECTION_TITLE_CLASS} mb-3`}>History</h2>
          <ol className="space-y-2 text-sm">
            {historyEvents(requisition).map((event) => (
              <li key={event.key} className="border-b border-form-rule pb-1.5">
                <span className="font-medium text-form-ink">{event.label}</span>
                <span className="text-form-muted"> · {formatDateTime(event.at)}</span>
                {event.note ? <p className="text-form-muted">“{event.note}”</p> : null}
              </li>
            ))}
          </ol>
        </div>
      ) : null}
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className={FORM_SECTION_CLASS}>
      <h2 className={`${FORM_SECTION_TITLE_CLASS} mb-3`}>{title}</h2>
      <div className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">{children}</div>
    </div>
  );
}

/** One ruled, read-only value. Nothing is drawn when there is no value. */
function Field({ label, value }: { label: string; value: string | undefined }) {
  if (!value) return null;
  return (
    <div className="border-b border-form-rule pb-1.5">
      <p className="text-xs font-medium text-form-muted">{label}</p>
      <p className="text-sm text-form-ink">{value}</p>
    </div>
  );
}

/** A trip as text only: when, where, status and (when allowed) the vehicle and driver. */
function ReadOnlyTrip({
  trip,
  index,
  count,
  showAllocation,
}: {
  trip: Trip;
  index: number;
  count: number;
  showAllocation: boolean;
}) {
  const { allocation } = trip;
  return (
    <div className="rounded-lg border border-form-rule bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-sm font-medium text-form-ink">
            {count > 1 ? `Trip ${index + 1} · ` : ""}
            {trip.date} · {trip.startTime}–{trip.endTime}
          </p>
          <p className="mt-1 text-sm text-form-muted">
            {trip.vehicleCategory} · {trip.route}
          </p>
          {trip.stoppageSequence && trip.stoppageSequence.length > 0 ? (
            <p className="mt-1 text-xs text-form-muted">{trip.stoppageSequence.join(" → ")}</p>
          ) : null}
          {trip.passengerGroups && trip.passengerGroups.length > 0 ? (
            <p className="mt-1 text-xs text-form-muted">
              Passengers: {trip.passengerGroups.join(", ")}
            </p>
          ) : null}
          {trip.status === "Rejected" ? (
            <p className="mt-2 text-xs font-medium text-error">
              Rejected — {trip.rejectionReason}
              {trip.rejectionRemarks ? `: ${trip.rejectionRemarks}` : ""}
            </p>
          ) : null}
          {trip.status !== "Rejected" && trip.rejectionRemarks ? (
            <p className="mt-2 text-xs text-error">Earlier note: {trip.rejectionRemarks}</p>
          ) : null}
          {showAllocation && allocation ? (
            <p className="mt-2 text-xs font-medium text-success">
              Vehicle: {allocation.vehicleRegistrationNumber} ({allocation.vehicleCategory})
              {allocation.driverName ? ` · Driver: ${allocation.driverName}` : ""}
            </p>
          ) : null}
        </div>
        <TripStatusBadge status={trip.status} />
      </div>
    </div>
  );
}
