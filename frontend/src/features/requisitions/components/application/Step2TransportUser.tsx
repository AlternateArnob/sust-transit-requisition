import FormField from "@/shared/ui/FormField";
import Input from "@/shared/ui/Input";
import type { UserAccount } from "@/types";

export interface TransportUserDraft {
  fullName: string;
  designation: string;
  mobile: string;
}

interface Step2TransportUserProps {
  requester: UserAccount;
  value: TransportUserDraft;
  sameAsRequester: boolean;
  onSameAsRequesterChange: (next: boolean) => void;
  onChange: (next: TransportUserDraft) => void;
  errors?: Partial<Record<keyof TransportUserDraft, string>>;
}

/**
 * Collects who will physically use the transport. Defaults to
 * "same as requester" so most applications need only one extra click.
 */
export default function Step2TransportUser({
  requester,
  value,
  sameAsRequester,
  onSameAsRequesterChange,
  onChange,
  errors = {},
}: Step2TransportUserProps) {
  function handleSameAsRequester(next: boolean) {
    onSameAsRequesterChange(next);
    // While checked the payload carries no transport user at all (the server uses the requester), so
    // nothing is copied. Unchecking starts from blank fields for a deliberate entry of another person.
    if (!next) onChange({ fullName: "", designation: "", mobile: "" });
  }

  function handleField<K extends keyof TransportUserDraft>(
    field: K,
    nextValue: TransportUserDraft[K],
  ) {
    onChange({ ...value, [field]: nextValue });
  }

  return (
    <section className="space-y-4">
      <label className="flex items-center gap-2 text-sm text-form-ink">
        <input
          type="checkbox"
          checked={sameAsRequester}
          onChange={(event) => handleSameAsRequester(event.target.checked)}
          className="h-4 w-4 rounded border-form-rule text-primary focus:ring-primary"
        />
        Transport user is the same as the requester
      </label>

      {sameAsRequester ? (
        // Nothing to fill in while this is checked: one line confirms whose details are used.
        <p className="text-sm text-form-muted">
          Using requester's details —{" "}
          <span className="text-form-ink">
            {requester.fullName ?? requester.email}
            {requester.mobile ? `, ${requester.mobile}` : ""}
          </span>
          .
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
          <FormField variant="form" label="Full name" error={errors.fullName}>
            <Input
              variant="form"
              value={value.fullName}
              onChange={(event) => handleField("fullName", event.target.value)}
            />
          </FormField>

          <FormField variant="form" label="Mobile number" error={errors.mobile}>
            <Input
              variant="form"
              type="tel"
              value={value.mobile}
              onChange={(event) => handleField("mobile", event.target.value)}
            />
          </FormField>

          <FormField
            variant="form"
            label="Designation (optional)"
            error={errors.designation}
            className="sm:col-span-2"
          >
            <Input
              variant="form"
              className="sm:w-1/2"
              value={value.designation}
              onChange={(event) => handleField("designation", event.target.value)}
            />
          </FormField>
        </div>
      )}
    </section>
  );
}
