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

  // Derived (not stored in DB)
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

export const STORED_STATUS_OPTIONS: StatusMeta[] = Object.values(APPLICATION_STATUS_META).filter(
  (m) => !m.derived
);

export function getStatusMeta(status: string | ApplicationStatus | undefined | null): StatusMeta {
  if (!status) {
    return { key: ApplicationStatus.ProfileIncomplete, label: 'Unknown', badgeColor: 'gray' };
  }
  const found = APPLICATION_STATUS_META[status as ApplicationStatus];
  if (found) return found;
  return {
    key: status as ApplicationStatus,
    label: status,
    badgeColor: 'gray',
  };
}
