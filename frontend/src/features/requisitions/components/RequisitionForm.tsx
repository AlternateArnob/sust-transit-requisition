import { useMemo, useState } from "react";

import GovFormMasthead from "@/features/requisitions/components/application/GovFormMasthead";
import Step1Requester from "@/features/requisitions/components/application/Step1Requester";
import Step2TransportUser, {
  type TransportUserDraft,
} from "@/features/requisitions/components/application/Step2TransportUser";
import Step3Journey from "@/features/requisitions/components/application/Step3Journey";
import Step4Details, {
  type DetailsDraft,
} from "@/features/requisitions/components/application/Step4Details";
import {
  ERROR_TEXT,
  SECTION_TITLE,
  SECTION_WRAP,
} from "@/features/requisitions/components/application/formTheme";

import useAuth from "@/features/auth/hooks/useAuth";
import { useNextApplicationNumber } from "@/features/requisitions/hooks/useMyRequisitions";
import {
  applicationErrors,
  buildRequisitionInput,
} from "@/features/requisitions/utils/applicationPayload";
import { requiresRecommendation } from "@/features/auth/utils/authUtils";
import type { RequisitionInput, SaveMode } from "@/shared/api/requisitions";
import { isWithinHoldWindow } from "@/shared/utils/validators";

import type { Requisition, RequisitionType, TripDraft } from "@/types";
import { createEmptyTripDraft, tripToDraft } from "@/types";
import { isValidRoute } from "@/features/requisitions/utils/routeUtils";

export interface ApplicationRequest {
  mode: SaveMode;
  input: RequisitionInput;
  /** A document chosen in this session, to upload; absent when there is none or it is unchanged. */
  file?: File | undefined;
}

interface RequisitionFormProps {
  /**
   * Sends the application. It must reject with the API's error when the server refuses it, so the
   * form can show the message next to the fields it belongs to.
   */
  onSave: (request: ApplicationRequest) => Promise<void>;
  onCancel: () => void;
  /**
   * A requisition to continue: a draft, or one sent back for correction. When set the form is
   * pre-filled with its data and keeps its application number.
   */
  initial?: Requisition;
}

/**
 * Single-page applicant requisition form.
 *
 * All sections (requester, transport user, journey, details) are shown together on one page, like
 * the paper form it replaces. The form only collects what the person types and builds the API body
 * (`buildRequisitionInput`); the server decides the status, the route text and the application
 * number, and checks every rule again. The checks below only save a round trip: a refusal from the
 * server is shown next to the same fields.
 */
export default function RequisitionForm({ onSave, onCancel, initial }: RequisitionFormProps) {
  const isResubmit = initial?.status === "Information Requested";
  const { currentUser } = useAuth();

  // The header shows the number the server will probably assign; the saved application has the real one.
  const previewNumber = useNextApplicationNumber(!initial);
  const applicationNumber = initial?.id ?? previewNumber ?? "…";

  const [sameAsRequester, setSameAsRequester] = useState(true);
  const [transportUser, setTransportUser] = useState<TransportUserDraft>({
    fullName: "",
    designation: "",
    mobile: "",
  });

  const [requisitionType, setRequisitionType] = useState<RequisitionType>(
    () =>
      initial?.requisitionType ??
      (currentUser?.applicantProfile === "Student" ? "Departmental/Official" : "Personal"),
  );
  const [trips, setTrips] = useState<TripDraft[]>(() =>
    initial && initial.trips.length > 0
      ? initial.trips.map((trip) => tripToDraft(trip, initial.requisitionType))
      : [createEmptyTripDraft()],
  );

  /**
   * "Personal" requisitions are always exactly one trip. When the applicant switches into Personal
   * from Departmental/Official (which may have accumulated several trips), collapse back down to
   * the first one. Switching the other way keeps whatever trips already exist.
   */
  function handleRequisitionTypeChange(next: RequisitionType) {
    setRequisitionType(next);
    if (next === "Personal") {
      setTrips((prev) => [prev[0] ?? createEmptyTripDraft()]);
    }
  }

  const [details, setDetails] = useState<DetailsDraft>({
    reason: initial?.purpose ?? "",
    existingName: initial?.supportingDocumentName,
  });

  const [errors, setErrors] = useState<Record<string, string>>({});
  // What the server said that belongs to no single field (e.g. "Complete your profile first").
  const [formError, setFormError] = useState<string | undefined>();
  const [isSubmitting, setIsSubmitting] = useState(false);
  // A plain digital confirmation; the applicant's signature was given once, in Profile Setup.
  const [declarationConfirmed, setDeclarationConfirmed] = useState(false);

  const requester = currentUser;
  // Only picks the button label; the server routes the application.
  const requiresRecommender = useMemo(
    () => requiresRecommendation(requester?.applicantProfile, requisitionType, requester?.role),
    [requester?.applicantProfile, requester?.role, requisitionType],
  );

  if (!requester) {
    return (
      <div className="border border-error-bg bg-error-bg/50 px-4 py-3 text-sm text-error">
        You must be signed in to apply for a vehicle. Please register or log in first.
      </div>
    );
  }

  const isPersonal = requisitionType === "Personal";

  function validateAll(): Record<string, string> {
    const next: Record<string, string> = {};

    if (!sameAsRequester) {
      if (!transportUser.fullName.trim()) {
        next.fullName = "Transport user name is required.";
      }
      if (!transportUser.mobile.trim()) {
        next.mobile = "Transport user mobile is required.";
      }
    }

    for (const trip of trips) {
      if (!trip.date) {
        next[`date-${trip.id}`] = "Date is required.";
      }
      if (!trip.startTime || !trip.endTime) {
        next[`time-${trip.id}`] = "Both From and To times are required.";
      }

      if (isPersonal) {
        if (!trip.destination.trim()) {
          next[`destination-${trip.id}`] = "Destination is required.";
        }
      } else if (!isValidRoute(trip.routeText)) {
        next[`route-${trip.id}`] =
          "Enter the route with at least two stops, separated by ->  (e.g. Campus -> Amborkhana -> Campus).";
      }

      // The 3-hour vehicle-hold limit is a hard block, not a dismissible warning.
      if (trip.startTime && trip.endTime && !isWithinHoldWindow(trip.startTime, trip.endTime)) {
        next[`holdLimit-${trip.id}`] = "This trip exceeds the 3-hour vehicle-hold limit.";
      }
    }

    if (!details.reason.trim()) {
      next.reason = "Reason for requisition is required.";
    }

    // Only a full submit needs the declaration; saving a draft never calls validateAll().
    if (!declarationConfirmed) {
      next.declaration = "You must confirm the declaration before submitting.";
    }

    return next;
  }

  async function send(mode: SaveMode) {
    setIsSubmitting(true);
    setFormError(undefined);
    try {
      await onSave({
        mode,
        input: buildRequisitionInput({
          requisitionType,
          purpose: details.reason,
          declarationConfirmed,
          sameAsRequester,
          transportUser,
          trips,
        }),
        file: details.file,
      });
    } catch (error) {
      const shown = applicationErrors(error, trips);
      setErrors(shown.fields);
      setFormError(shown.banner);
    } finally {
      setIsSubmitting(false);
    }
  }

  function handleSaveDraft() {
    setErrors({});
    void send("draft");
  }

  function handleSubmit() {
    const next = validateAll();
    setErrors(next);
    if (Object.keys(next).length > 0) return;
    void send("submit");
  }

  const errorCount = Object.keys(errors).length;
  const submitLabel = isResubmit
    ? "Resubmit Application"
    : requiresRecommender
      ? "Proceed to Recommendation"
      : "Submit Application";

  return (
    <div className="mx-auto rounded-lg border border-form-rule bg-white px-5 py-6 shadow-sm sm:px-10 sm:py-9">
      <GovFormMasthead formTitle="Vehicle Requisition Form" applicationNo={applicationNumber} />

      <div className="mt-8 space-y-8">
        {initial && initial.status === "Information Requested" ? (
          <div
            role="note"
            className="rounded-md border border-form-warn-border bg-form-warn-bg px-4 py-3 text-sm text-form-warn-text"
          >
            <p className="font-semibold">
              Returned for correction
              {initial.sentBackBy ? ` by ${initial.sentBackBy}` : ""}
            </p>
            <p className="mt-1">
              {initial.sendBackNote ??
                initial.trips[0]?.rejectionRemarks ??
                "No note was added. Please review your application and resubmit."}
            </p>
          </div>
        ) : null}

        {formError ? (
          <div
            role="alert"
            className="rounded-md border border-form-seal/30 bg-form-seal/5 px-4 py-3 text-sm text-form-seal"
          >
            {formError}
          </div>
        ) : null}

        {errorCount > 0 ? (
          <div className="rounded-md border border-form-seal/30 bg-form-seal/5 px-4 py-3 text-sm text-form-seal">
            Please fix {errorCount} field{errorCount === 1 ? "" : "s"} below before submitting.
          </div>
        ) : null}

        <FormSection title="Requester Information">
          <Step1Requester requester={requester} />
        </FormSection>

        <FormSection title="Transport User Information">
          <Step2TransportUser
            requester={requester}
            value={transportUser}
            sameAsRequester={sameAsRequester}
            onSameAsRequesterChange={setSameAsRequester}
            onChange={setTransportUser}
            errors={{
              fullName: errors.fullName,
              mobile: errors.mobile,
              designation: errors.designation,
            }}
          />
        </FormSection>

        <FormSection title="Journey Details">
          <Step3Journey
            requisitionType={requisitionType}
            onRequisitionTypeChange={handleRequisitionTypeChange}
            trips={trips}
            onTripsChange={setTrips}
            applicantProfile={requester.applicantProfile}
            errors={errors}
          />
        </FormSection>

        <FormSection title="Purpose and Supporting Document">
          <Step4Details value={details} onChange={setDetails} errors={{ reason: errors.reason }} />
        </FormSection>

        {requiresRecommender ? (
          <div
            role="note"
            className="flex items-start gap-2.5 rounded-md border border-form-warn-border bg-form-warn-bg px-3.5 py-2.5 text-sm text-form-warn-text"
          >
            <span
              aria-hidden
              className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-form-warn-text text-[10px] font-bold leading-none"
            >
              !
            </span>
            <p>
              This requisition type requires your Department/Office Head to recommend it before
              Admin can review it.
            </p>
          </div>
        ) : null}

        <div className={SECTION_WRAP}>
          <h2 className={`${SECTION_TITLE} mb-3`}>Declaration</h2>
          <label className="flex items-start gap-2.5 text-sm leading-relaxed text-form-ink">
            <input
              type="checkbox"
              checked={declarationConfirmed}
              onChange={(event) => setDeclarationConfirmed(event.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-form-rule text-primary focus:ring-primary"
            />
            I confirm the information above is accurate, and I accept responsibility for the vehicle
            requested.
          </label>
          {errors.declaration ? <p className={`${ERROR_TEXT} ml-6`}>{errors.declaration}</p> : null}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-form-rule pt-5">
          <button
            type="button"
            onClick={onCancel}
            className="h-10 rounded-md border border-form-rule bg-white px-4 text-sm font-medium text-form-muted hover:bg-form-band"
          >
            Cancel
          </button>

          <div className="flex flex-wrap items-center gap-3">
            {isResubmit ? null : (
              <button
                type="button"
                onClick={handleSaveDraft}
                disabled={isSubmitting}
                className="h-10 rounded-md border border-form-rule bg-white px-4 text-sm font-medium text-form-ink hover:bg-form-band disabled:cursor-not-allowed"
              >
                Save Draft
              </button>
            )}

            <button
              type="button"
              onClick={handleSubmit}
              disabled={isSubmitting}
              className="h-10 rounded-md bg-form-action px-5 text-sm font-medium text-white hover:bg-secondary disabled:cursor-not-allowed disabled:opacity-70"
            >
              {submitLabel} →
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/** One titled section of the form, with a divider under its heading. */
function FormSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className={SECTION_WRAP}>
      <h2 className={`${SECTION_TITLE} mb-3`}>{title}</h2>
      {children}
    </div>
  );
}
