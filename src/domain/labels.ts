export const WORK_MODES = { ONSITE: "On-site", HYBRID: "Hybrid", REMOTE: "Remote" } as const;
export const EMPLOYMENT_TYPES = { FULL_TIME: "Full-time", PART_TIME: "Part-time", CONTRACT: "Contract", INTERNSHIP: "Internship", TEMPORARY: "Temporary" } as const;
export const LEVELS = { ENTRY: "Entry level", JUNIOR: "Junior", MID: "Mid level", SENIOR: "Senior", EXECUTIVE: "Executive" } as const;
export const EDUCATION = { NONE: "Not specified", SECONDARY: "Secondary school", CERTIFICATE: "Certificate", DIPLOMA: "Diploma", BACHELOR: "Bachelor's degree", MASTER: "Master's degree", DOCTORATE: "Doctorate" } as const;
export const JOB_STATUS = { DRAFT: "Draft", PENDING_REVIEW: "In review", PUBLISHED: "Published", CLOSED: "Closed", EXPIRED: "Expired", REJECTED: "Not approved" } as const;
export const INTERVIEW_FORMATS = { ONLINE: "Online", ONSITE: "In person", PHONE: "Phone" } as const;
export const INTERVIEW_STATUS = { SCHEDULED: "Awaiting reply", CONFIRMED: "Confirmed", DECLINED: "Declined", COMPLETED: "Completed", CANCELLED: "Cancelled" } as const;
export const MEMBER_ROLES = { OWNER: "Owner", ADMIN: "Admin", RECRUITER: "Recruiter", VIEWER: "Viewer" } as const;
export const VERIFICATION = { UNVERIFIED: "Not verified", PENDING: "Verification pending", VERIFIED: "Verified", REJECTED: "Verification declined" } as const;
export const INDUSTRIES = ["Agriculture", "Banking and Finance", "Construction", "Education", "Energy", "Government", "Healthcare", "Hospitality and Tourism", "Information Technology", "Legal", "Logistics and Transport", "Manufacturing", "Media and Communications", "Mining", "NGO and Development", "Professional Services", "Retail and Trade", "Security", "Telecommunications"];
export const REPORT_REASONS = ["Asks for money or a fee", "Asks for bank or mobile money details", "Fake company or job", "Misleading information", "Discriminatory requirements", "Spam or duplicate", "Harassment or abuse", "Other"];
export const STAGE_KINDS = {
  APPLIED: "Applied", RECEIVED: "Application Received", UNDER_REVIEW: "Under Review", SHORTLISTED: "Shortlisted", INTERVIEW_SCHEDULED: "Interview Scheduled",
  INTERVIEW_COMPLETED: "Interview Completed", ASSESSMENT: "Assessment", SELECTED: "Selected", OFFER_SENT: "Offer Sent", HIRED: "Hired", REJECTED: "Rejected", WITHDRAWN: "Withdrawn",
} as const;
export type StageKind = keyof typeof STAGE_KINDS;
export const label = <T extends Record<string, string>>(map: T, key: string | null | undefined) => (key && map[key as keyof T]) || key || "";
