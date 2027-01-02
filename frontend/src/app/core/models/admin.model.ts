// src/app/core/models/admin.model.ts
export interface DashboardStats {
  totalStudents: number;
  totalResidents: number;
  totalApplicants: number;
  availableSeats: number;
  pendingApplications: number;
  pendingPayments: number;
  roomChangeRequests: number;
  openComplaints: number;
}

export interface AllocationStatusDto {
  open: boolean;
  deadline?: string; // ISO date string
}

export interface HostelImageItemDto {
  imageId: number;
  imageUrl: string;
  thumbUrl?: string;
  isPrimary: boolean;
  sortOrder: number;
}

export interface HostelDto {
  hostelId?: number;
  name: string;
  gender: 'Male' | 'Female';
  address: string;
  description?: string;
  wardenName?: string;
  wardenPhone?: string;
  wardenEmail?: string;
  allocationOrder?: number;
  totalRooms?: number;
  allotedRooms?: number;
  availableRooms?: number;
  amenities?: string[];
  images?: string[];
  imageItems?: HostelImageItemDto[];
  eligibilityRequirement?: string;
  isActive?: boolean;
}

export interface RoomDto {
  roomId?: number;
  block: string;
  floor: number;
  number: string;
  totalBeds: number;
  isUnderMaintenance?: boolean;
}

/** Computed from bed + allocation data on the server. */
export type RoomStatus = 'Vacant' | 'Partial' | 'Full' | 'Maintenance';

/** GET /api/admin/rooms/hostels */
export interface RoomHostelSummaryDto {
  hostelId: number;
  name: string;
  gender: string;
  isActive: boolean;
  totalRooms: number;
  totalBeds: number;
  occupiedBeds: number;
  vacantBeds: number;
  maintenanceBeds: number;
  vacantRooms: number;
  partialRooms: number;
  fullRooms: number;
  maintenanceRooms: number;
}

/** GET /api/admin/rooms */
export interface RoomOverviewDto {
  roomId: number;
  roomNumber: string;
  roomType: string;
  hostelId: number | null;
  hostelName: string;
  hostelGender: string;
  blockId: number | null;
  block: string;
  floorId: number | null;
  floor: number | null;
  capacity: number;
  maintenanceBeds: number;
  usableBeds: number;
  occupiedCount: number;
  vacantBeds: number;
  isUnderMaintenance: boolean;
  status: RoomStatus;
}

export interface BedOccupantDto {
  studentId: number;
  name: string;
  rollNumber: string;
  department: string;
  allocationId: number;
  residentId: number | null;
  checkInDate: string | null;
  hasPhoto?: boolean;
  photoVersion?: number | null;
}

export interface BedDetailDto {
  bedId: number;
  bedLabel: string;
  status: 'Available' | 'Occupied' | 'Reserved' | 'Maintenance';
  isOccupied: boolean;
  occupant: BedOccupantDto | null;
}

/** GET /api/admin/rooms/:roomId */
export interface RoomDetailDto extends RoomOverviewDto {
  beds: BedDetailDto[];
}

/** GET /api/admin/students/:studentId/details */
export interface StudentDetailDto {
  studentId: number;
  name: string;
  fullName?: string;
  cnic: string;
  rollNumber: string;
  gender: string;
  dateOfBirth: string | null;
  email: string | null;
  phoneNumber: string | null;
  registrationDate?: string | null;
  accountStatus?: string;
  department: string | null;
  academicProgram?: string | null;
  program: string | null;
  semester: number | null;
  currentSemester?: number | null;
  academicYear: string | null;
  admissionCategory?: 'Merit' | 'SelfFinance' | 'Evening';
  cgpa: number | null;
  cpn?: number | null;
  district: string | null;
  province: string | null;
  applicantType?: 'Fresh' | 'ReAllotment';
  hasPhoto?: boolean;
  photoVersion?: number | null;
  districtMapped?: boolean;
  formStatus?: string;
  documentsUploaded?: number;
  documentsRequired?: number;
  hostelForm?: any;
  documents?: Array<{
    type: string;
    label: string;
    required: boolean;
    uploaded: boolean;
    originalName: string | null;
    mimeType: string | null;
    sizeBytes: number | null;
    hasThumbnail: boolean;
    uploadedAt: string | null;
    version: number | null;
  }>;
  guardianName: string | null;
  guardianPhone: string | null;
  guardianRelation: string | null;
  emergencyContact: string | null;
  bloodGroup: string | null;
  permanentAddress: string | null;
  city: string | null;
  residency: {
    allocationId: number;
    residentId: number | null;
    hostelId: number | null;
    hostel: string | null;
    block: string | null;
    floor: number | null;
    roomId: number | null;
    room: string | null;
    bed: string | null;
    checkInDate: string | null;
    checkOutDate: string | null;
    allocatedAt: string | null;
  } | null;
  residencyStatus: string;
  annualChallanStatus?: {
    challanId: number;
    challanNumber: string;
    academicYear: string;
    amount: number;
    status: string;
    dueDate: string;
  } | null;
  applications?: Array<{
    applicationId: number;
    status: string;
    submittedAt: string | null;
    createdAt: string;
    preferences: string[];
  }>;
}

/** GET /api/admin/payments */
export interface PaymentRecordDto {
  submissionId?: number | null;
  challanId?: number;
  feeId: number | null;
  applicationId: number | null;
  type?: string;
  studentId: number | null;
  studentName: string;
  rollNumber: string;
  cnic: string;
  department: string;
  hasPhoto?: boolean;
  photoVersion?: number | null;
  amount: number;
  status: string;
  submissionStatus?: string | null;
  dueDate: string;
  challanNumber: string | null;
  paidAt: string | null;
  depositDate?: string | null;
  transactionRef: string | null;
  slipOriginalName?: string | null;
  slipMimeType?: string | null;
  rejectionReason?: string | null;
  eligibilityWarning?: string | null;
  submittedAt?: string | null;
  verifiedAt?: string | null;
  paymentMethod?: string | null;
  createdAt: string;
}

/** GET /api/admin/room-changes */
export interface RoomChangeRecordDto {
  requestId: number;
  residentId: number;
  studentId: number | null;
  studentName: string;
  rollNumber: string;
  currentHostel: string | null;
  currentRoom: string | null;
  currentBed: string | null;
  requestedHostel: string | null;
  requestedRoom: string | null;
  reason: string | null;
  status: string;
  createdAt: string;
}

/** GET /api/admin/complaints */
export interface ComplaintRecordDto {
  complaintId: number;
  residentId: number;
  studentId: number | null;
  studentName: string;
  rollNumber: string;
  hostel: string | null;
  room: string | null;
  category: string;
  description: string;
  status: string;
  createdAt: string;
}

export interface EligibilityRuleDto {
  ruleId?: number;
  field: string;
  operator: string;
  value: any;
}

export interface StudentDto {
  studentId?: number;
  cnic: string;
  rollNumber: string;
  name: string;
  department: string;
  academicYear: string;
  district: string;
  gender: string;
  hasPhoto?: boolean;
  photoVersion?: number | null;
  districtMapped?: boolean;
  formStatus?: string;
  documentsUploaded?: number;
  documentsRequired?: number;
}

export interface ResidentDto {
  residentId?: number;
  studentId: number;
  studentName?: string;
  cnic?: string;
  rollNumber?: string;
  department?: string;
  hostelId: number | null;
  hostelName?: string;
  block: string;
  room: string;
  bed: string | number;
  status: string;
  checkInDate?: string;
  checkOutDate?: string | null;
  isCurrentResident?: boolean;
  academicYear?: string;
  currentChallanId?: number | null;
  challanNumber?: string | null;
  challanRawStatus?: string | null;
  challanStatus?: string;
  challanAmount?: number | null;
  hasPhoto?: boolean;
  photoVersion?: number | null;
}

export interface ResidentChallanDto {
  challanId: number;
  challanNumber: string;
  academicYear: string;
  amount: number;
  status: 'Pending' | 'Paid' | 'Verified' | 'Rejected' | 'Expired' | string;
  statusLabel: string;
  dueDate: string;
  paymentMethod: 'Manual' | 'Gateway' | null;
  transactionReference: string | null;
  paymentDate: string | null;
  notes: string | null;
  rejectionReason: string | null;
  verifiedBy: number | null;
  verifiedAt: string | null;
  createdAt: string;
}

export interface ResidentDetailDto {
  residentId: number;
  studentId: number | null;
  studentName: string;
  cnic: string;
  rollNumber: string;
  gender: string;
  dateOfBirth: string | null;
  email: string | null;
  phoneNumber: string | null;
  department: string | null;
  program: string | null;
  semester: number | null;
  district: string | null;
  guardianName: string | null;
  guardianPhone: string | null;
  guardianRelation: string | null;
  emergencyContact: string | null;
  bloodGroup: string | null;
  permanentAddress: string | null;
  city: string | null;
  hostelName: string | null;
  block: string | null;
  floor: number | null;
  room: string | null;
  bed: string | null;
  checkInDate: string;
  checkOutDate: string | null;
  isCurrentResident: boolean;
  residencyStatus: string;
  currentAcademicYear: string;
  annualResidentFee: number;
  challans: ResidentChallanDto[];
}

export interface ApplicationPreferenceDto {
  preferenceOrder: number;
  hostelId: number;
  hostelName: string;
  gender: string;
}

export interface ApplicationStatusHistoryDto {
  historyId: number;
  adminUserId: number | null;
  adminName: string;
  oldStatus: string | null;
  newStatus: string;
  reason: string | null;
  createdAt: string;
}

export interface ApplicationDetailDto {
  applicationId: number;
  status: string;
  statusLabel?: string;
  badgeColor?: string;
  adminRemarks: string | null;
  submittedAt: string | null;
  confirmedAt?: string | null;
  createdAt: string;
  student: {
    studentId: number | null;
    name: string;
    cnic: string;
    rollNumber: string;
    gender: string;
    email: string | null;
    phoneNumber: string | null;
    department: string;
    program: string;
    semester: number | null;
    cgpa: number | null;
    cpn?: number | null;
    district: string;
    province: string;
  };
  preferences: ApplicationPreferenceDto[];
  eligibleHostels?: Array<{ hostelId: number; hostelName: string; eligible: boolean; reason: string }>;
  processingFee: {
    feeId: number | null;
    amount: number;
    status: string;
    dueDate: string | null;
    verifiedBy: number | null;
    verifiedAt: string | null;
  };
  eligibilityResult: string;
  documents?: Array<{
    documentId: number;
    type: string;
    originalName: string;
    mimeType: string;
    reviewStatus: 'Pending' | 'Accepted' | 'Rejected';
    reviewNote: string | null;
    reviewedAt: string | null;
  }>;
  history: ApplicationStatusHistoryDto[];
}

export interface ApplicationDto {
  applicationId?: number;
  studentId: number;
  hostelId: number;
  preferenceOrder: number;
  status: string;
}

export interface MeritResultDto {
  rank: number;
  studentId: number;
  meritScore: number;
  allocatedHostelId?: number;
}

export interface AdminSettingsDto {
  processingFee: number;
  finalAllocationFee?: number;
  hostelFee: number;
  annualResidentFee?: number;
  allocationPaymentDeadlineDays?: number;
  bankName?: string;
  accountTitle?: string;
  accountNumberOrIban?: string;
  branchName?: string;
  paymentInstructions?: string;
  applicationDeadline: string | null;
  allocationOpen: boolean;
  academicYear: string;
  meritRules?: any;
  notificationSettings?: any;
  emailConfig?: any;
}
