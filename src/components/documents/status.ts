type Tone = "success" | "warning" | "danger" | "neutral" | "info";

export const QUOTATION_BADGE: Record<string, Tone> = {
  DRAFT: "neutral",
  SENT: "info",
  ACCEPTED: "success",
  REJECTED: "danger",
  EXPIRED: "warning",
};

export const INVOICE_BADGE: Record<string, Tone> = {
  DRAFT: "neutral",
  SENT: "info",
  PARTIAL: "warning",
  PAID: "success",
  OVERDUE: "danger",
  VOID: "neutral",
};

export const CONTRACT_BADGE: Record<string, Tone> = {
  DRAFT: "neutral",
  ACTIVE: "success",
  COMPLETED: "info",
  CANCELLED: "danger",
};
