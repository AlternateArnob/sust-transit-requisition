import {
  Briefcase,
  Building2,
  FileText,
  Flag,
  GraduationCap,
  History,
  type LucideIcon,
  Printer,
  User,
  Users,
  Waypoints,
} from "lucide-react";

/**
 * Words on the landing page, kept apart from the layout. Each statement follows the requirements
 * (docs: workflow §19, routing §8.2, email rules §6, mileage §21); change both together.
 */

export const UNIVERSITY_NAME = "Shahjalal University of Science and Technology";
export const UNIVERSITY_NAME_BN = "শাহজালাল বিজ্ঞান ও প্রযুক্তি বিশ্ববিদ্যালয়, সিলেট";
export const UNIVERSITY_ADDRESS = "Kumargaon, Sylhet-3114, Bangladesh";
export const UNIVERSITY_WEBSITE = "https://www.sust.edu";

export interface Highlight {
  icon: LucideIcon;
  title: string;
  text: string;
}

export const HIGHLIGHTS: ReadonlyArray<Highlight> = [
  {
    icon: FileText,
    title: "Paperless application",
    text: "Fill in the trips and the purpose online, signed with your saved signature.",
  },
  {
    icon: Waypoints,
    title: "Routed automatically",
    text: "Your request goes straight to the right Department or Office Head. You never pick the approver.",
  },
  {
    icon: History,
    title: "Follow every step",
    text: "See where your requisition is at any time, with notifications as it moves.",
  },
  {
    icon: Printer,
    title: "Printable slips",
    text: "Download the confirmation slip as soon as the Transport Office approves.",
  },
];

export interface Step {
  title: string;
  who: string;
  text: string;
}

export const STEPS: ReadonlyArray<Step> = [
  {
    title: "Apply",
    who: "Applicant",
    text: "Submit the requisition with the trip dates, times, destination and purpose.",
  },
  {
    title: "Recommend",
    who: "Department / Office Head",
    text: "Your Head reviews and recommends it. A Head applying for themselves skips this step.",
  },
  {
    title: "Allocate",
    who: "Transport In-Charge",
    text: "A vehicle and a driver are assigned for each trip.",
  },
  {
    title: "Approve",
    who: "Transport Administrator",
    text: "The requisition is approved and the confirmation and duty slips are issued.",
  },
  {
    title: "Travel",
    who: "Transport Office",
    text: "After the trip it is marked completed and, for personal trips, the mileage is recorded.",
  },
];

export interface RequisitionTypeInfo {
  icon: LucideIcon;
  title: string;
  text: string;
}

export const REQUISITION_TYPES: ReadonlyArray<RequisitionTypeInfo> = [
  {
    icon: Building2,
    title: "Departmental / Official",
    text: "Academic and administrative work of a department, institute or office.",
  },
  {
    icon: Flag,
    title: "Club",
    text: "Events and activities of a university club or society.",
  },
  {
    icon: User,
    title: "Personal",
    text: "Your own travel. The distance is recorded after the trip for your mileage record.",
  },
];

export interface Audience {
  icon: LucideIcon;
  title: string;
  email: string;
}

export const AUDIENCES: ReadonlyArray<Audience> = [
  { icon: Briefcase, title: "Teachers", email: "@sust.edu" },
  { icon: Users, title: "Officers and staff", email: "@sust.edu" },
  { icon: GraduationCap, title: "Students", email: "@student.sust.edu" },
];

export const GUIDELINES: ReadonlyArray<string> = [
  "Register with your university email. Only people listed in the university directory can sign up.",
  "Confirm the six-digit code sent to your email, then add your mobile number and signature.",
  "Apply well before the travel date, so there is time for recommendation and allocation.",
  "Attach any supporting document the purpose of the trip needs.",
  "Contact the Transport Office for urgent changes after your requisition is approved.",
];
