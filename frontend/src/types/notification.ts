export type NotificationType =
  | "New Requisition"
  | "Resubmission"
  | "Recommendation"
  | "Forwarded to Administrator"
  | "Sent Back to Applicant"
  | "Trip Approved"
  | "Trip Rejected"
  | "Sent Back to Transport In Charge"
  | "Account Status Changed"
  | "Configuration"
  | "Mileage Recorded";

/** A notification as the server returns it (`GET /notifications`). */
export interface AppNotification {
  id: string;
  type: NotificationType;
  message: string;
  timestamp: string;
  linkType?: "requisition" | "user";
  linkId?: string;
  recipientUserId?: string;
  isRead?: boolean;
}
