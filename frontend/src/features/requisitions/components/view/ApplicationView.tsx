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
import {
  ApplicationStatusBadge,
  AwaitingAuthorityBadge,
  RequisitionTypeBadge,
} from "@/shared/ui/StatusBadge";
import { formatDate, formatDateTime } from "@/shared/utils/date";
import { profileLabel } from "@/shared/utils/profileLabel";
import type { Requisition, Trip } from "@/types";

import TripSummary from "./TripSummary";
import ViewSection from "./ViewSection";

/** Every role's view of a requisition carries this masthead title, as the printed slips do. */
export const APPLICATION_VIEW_TITLE = "Vehicle Requisition";

interface ApplicationViewProps {
  requisition: Requisition;
  viewer: ApplicationViewer;
  /** Used only when the application has no signature saved on it (an old one): the applicant's own. */
  fallbackSignatureUrl?: string | undefined;
  /** Shown right under the masthead: a send-back or returned-for-correction note. */
  notices?: ReactNode;
  /** Shown right above the journey (an action's error), where the trip actions are. */
  beforeJourney?: ReactNode;
  /** Wraps the trip, for a role that acts on trips (assign, approve, reject): its buttons go inside. */
  renderTrip?: (trip: Trip, index: number) => ReactNode;
  /** The Documents section (slips), after the application itself. */
  documents?: ReactNode;
  /** The viewer's own decision, last of the application, before the history. */
  actions?: ReactNode;
}

/**
 * The one view of a requisition, for every role, in the layout of the form and always in this
 * order: masthead, badges, notices, requester, transport user, journey, details and signature,
 * recommendation, documents, actions, history. What a role may see (the recommendation, the vehicle
 * and driver, the history) comes from `viewOptions`; what it may do comes in through the slots.
 */
export default function ApplicationView({
  requisition,
  viewer,
  fallbackSignatureUrl,
  notices,
  beforeJourney,
  renderTrip,
  documents,
  actions,
}: ApplicationViewProps) {
  const options = viewOptions(viewer);
  const signatureUrl = requisition.requesterSignatureUrl ?? fallbackSignatureUrl;
  const tripCount = requisition.trips.length;

  return (
    <div className="space-y-7" data-view="application">
      <GovFormMasthead formTitle={APPLICATION_VIEW_TITLE} applicationNo={requisition.id} />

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
        <Field
          label="Date"
          value={
            requisition.startDate
              ? formatDateRange(
                  formatDate(requisition.startDate),
                  formatDate(requisition.endDate || requisition.startDate),
                )
              : undefined
          }
        />
      </Section>

      {beforeJourney}

      <ViewSection
        view="journey"
        title={`Journey Details (${tripCount} ${tripCount === 1 ? "trip" : "trips"})`}
      >
        <p className="mb-3 text-sm text-form-ink">{requisition.purpose}</p>
        <div className="space-y-3">
          {tripCount === 0 ? (
            <p className="text-sm text-form-muted">No trip details yet.</p>
          ) : (
            requisition.trips.map((trip, index) =>
              renderTrip ? (
                renderTrip(trip, index)
              ) : (
                <TripSummary
                  key={trip.id}
                  trip={trip}
                  index={index}
                  showAllocation={options.showAllocation}
                />
              ),
            )
          )}
        </div>
      </ViewSection>

      <ViewSection view="details" title="Details and Signature">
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
      </ViewSection>

      {options.showRecommendation && requisition.recommenderName ? (
        <ViewSection view="recommendation" title="Recommendation">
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
        </ViewSection>
      ) : null}

      {documents}

      {actions ? (
        <ViewSection view="actions" title="Actions">
          {actions}
        </ViewSection>
      ) : null}

      {options.showHistory ? (
        <ViewSection view="history" title="History">
          <ol className="space-y-2 text-sm">
            {historyEvents(requisition).map((event) => (
              <li key={event.key} className="border-b border-form-rule pb-1.5">
                <span className="font-medium text-form-ink">{event.label}</span>
                <span className="text-form-muted"> · {formatDateTime(event.at)}</span>
                {event.note ? <p className="text-form-muted">“{event.note}”</p> : null}
              </li>
            ))}
          </ol>
        </ViewSection>
      ) : null}
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <ViewSection title={title}>
      <div className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">{children}</div>
    </ViewSection>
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
