export enum ApplicationStatus {
  // Stored statuses
  PendingConfirmation = 'PendingConfirmation',
  DetailsConfirmed = 'DetailsConfirmed',
  ProcessingFeePending = 'ProcessingFeePending',
  PaymentVerificationPending = 'PaymentVerificationPending',
  UnderProcess = 'UnderProcess',
  Waitlisted = 'Waitlisted',
  DocumentRejected = 'DocumentRejected',
  Ineligible = 'Ineligible',
  RoomAllocatedFeePending = 'RoomAllocatedFeePending',
  FinalFeeVerificationPending = 'FinalFeeVerificationPending',
  ResidentActive = 'ResidentActive',
  AllocationExpired = 'AllocationExpired',

  // Derived (not stored in Applications.Status)
  ProfileIncomplete = 'ProfileIncomplete',
  ReadyToApply = 'ReadyToApply',
}

export type BadgeColor = 'yellow' | 'blue' | 'gray' | 'red' | 'green';

export interface StatusMeta {
  key: ApplicationStatus;
  label: string;
  badgeColor: BadgeColor;
  derived?: boolean;
}

export const APPLICATION_STATUS_META: Record<ApplicationStatus, StatusMeta> = {
  [ApplicationStatus.PendingConfirmation]: {
    key: ApplicationStatus.PendingConfirmation,
    label: 'Awaiting Confirmation',
    badgeColor: 'yellow',
  },
  [ApplicationStatus.DetailsConfirmed]: {
    key: ApplicationStatus.DetailsConfirmed,
    label: 'Details Confirmed',
    badgeColor: 'blue',
  },
  [ApplicationStatus.ProcessingFeePending]: {
    key: ApplicationStatus.ProcessingFeePending,
    label: 'Processing Fee Pending',
    badgeColor: 'yellow',
  },
  [ApplicationStatus.PaymentVerificationPending]: {
    key: ApplicationStatus.PaymentVerificationPending,
    label: 'Payment Verification Pending',
    badgeColor: 'blue',
  },
  [ApplicationStatus.UnderProcess]: {
    key: ApplicationStatus.UnderProcess,
    label: 'Under Process',
    badgeColor: 'blue',
  },
  [ApplicationStatus.Waitlisted]: {
    key: ApplicationStatus.Waitlisted,
    label: 'Waitlisted',
    badgeColor: 'gray',
  },
  [ApplicationStatus.DocumentRejected]: {
    key: ApplicationStatus.DocumentRejected,
    label: 'Document Rejected',
    badgeColor: 'red',
  },
  [ApplicationStatus.Ineligible]: {
    key: ApplicationStatus.Ineligible,
    label: 'Not Eligible',
    badgeColor: 'red',
  },
  [ApplicationStatus.RoomAllocatedFeePending]: {
    key: ApplicationStatus.RoomAllocatedFeePending,
    label: 'Room Allocated - Fee Pending',
    badgeColor: 'yellow',
  },
  [ApplicationStatus.FinalFeeVerificationPending]: {
    key: ApplicationStatus.FinalFeeVerificationPending,
    label: 'Final Fee Verification Pending',
    badgeColor: 'blue',
  },
  [ApplicationStatus.ResidentActive]: {
    key: ApplicationStatus.ResidentActive,
    label: 'Resident (Active)',
    badgeColor: 'green',
  },
  [ApplicationStatus.AllocationExpired]: {
    key: ApplicationStatus.AllocationExpired,
    label: 'Allocation Expired',
    badgeColor: 'red',
  },
  [ApplicationStatus.ProfileIncomplete]: {
    key: ApplicationStatus.ProfileIncomplete,
    label: 'Profile Incomplete',
    badgeColor: 'yellow',
    derived: true,
  },
  [ApplicationStatus.ReadyToApply]: {
    key: ApplicationStatus.ReadyToApply,
    label: 'Ready to Apply',
    badgeColor: 'green',
    derived: true,
  },
};

export const STORED_APPLICATION_STATUSES: ApplicationStatus[] = Object.values(APPLICATION_STATUS_META)
  .filter((m) => !m.derived)
  .map((m) => m.key);

export const TERMINAL_NON_PENDING_STATUSES: ApplicationStatus[] = [
  ApplicationStatus.ResidentActive,
  ApplicationStatus.AllocationExpired,
];

export const ALLOWED_TRANSITIONS: Record<ApplicationStatus, ApplicationStatus[]> = {
  [ApplicationStatus.PendingConfirmation]: [
    ApplicationStatus.DetailsConfirmed,
    ApplicationStatus.Ineligible,
    ApplicationStatus.AllocationExpired,
  ],
  [ApplicationStatus.DetailsConfirmed]: [
    ApplicationStatus.ProcessingFeePending,
    ApplicationStatus.UnderProcess,
    ApplicationStatus.DocumentRejected,
    ApplicationStatus.Ineligible,
  ],
  [ApplicationStatus.ProcessingFeePending]: [
    ApplicationStatus.PaymentVerificationPending,
    ApplicationStatus.UnderProcess,
    ApplicationStatus.Ineligible,
    ApplicationStatus.AllocationExpired,
  ],
  [ApplicationStatus.PaymentVerificationPending]: [
    ApplicationStatus.UnderProcess,
    ApplicationStatus.ProcessingFeePending,
    ApplicationStatus.Ineligible,
  ],
  [ApplicationStatus.UnderProcess]: [
    ApplicationStatus.RoomAllocatedFeePending,
    ApplicationStatus.Waitlisted,
    ApplicationStatus.DocumentRejected,
    ApplicationStatus.Ineligible,
    ApplicationStatus.AllocationExpired,
  ],
  [ApplicationStatus.Waitlisted]: [
    ApplicationStatus.UnderProcess,
    ApplicationStatus.RoomAllocatedFeePending,
    ApplicationStatus.Ineligible,
    ApplicationStatus.AllocationExpired,
  ],
  [ApplicationStatus.DocumentRejected]: [
    ApplicationStatus.UnderProcess,
    ApplicationStatus.DetailsConfirmed,
    ApplicationStatus.Ineligible,
    ApplicationStatus.AllocationExpired,
  ],
  [ApplicationStatus.Ineligible]: [
    ApplicationStatus.UnderProcess,
    ApplicationStatus.ProcessingFeePending,
  ],
  [ApplicationStatus.RoomAllocatedFeePending]: [
    ApplicationStatus.FinalFeeVerificationPending,
    ApplicationStatus.ResidentActive,
    ApplicationStatus.AllocationExpired,
  ],
  [ApplicationStatus.FinalFeeVerificationPending]: [
    ApplicationStatus.ResidentActive,
    ApplicationStatus.RoomAllocatedFeePending,
    ApplicationStatus.AllocationExpired,
  ],
  [ApplicationStatus.ResidentActive]: [],
  [ApplicationStatus.AllocationExpired]: [ApplicationStatus.UnderProcess],
  [ApplicationStatus.ProfileIncomplete]: [],
  [ApplicationStatus.ReadyToApply]: [],
};

export function getStatusMeta(status: string | ApplicationStatus): StatusMeta {
  const found = APPLICATION_STATUS_META[status as ApplicationStatus];
  if (found) return found;
  return {
    key: status as ApplicationStatus,
    label: status || 'Unknown',
    badgeColor: 'gray',
  };
}
