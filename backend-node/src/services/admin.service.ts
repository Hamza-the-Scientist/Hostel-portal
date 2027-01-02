import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { AppDataSource } from '../config/database';
import { Student } from '../entities/Student';
import { Resident } from '../entities/Resident';
import { Application } from '../entities/Application';
import { Bed } from '../entities/Bed';
import { Hostel } from '../entities/Hostel';
import { HostelAmenity } from '../entities/HostelAmenity';
import { HostelImage } from '../entities/HostelImage';
import { AdminSettings } from '../entities/AdminSettings';
import { RoomChangeRequest } from '../entities/RoomChangeRequest';
import { Complaint } from '../entities/Complaint';
import { Allocation } from '../entities/Allocation';
import { ApplicationHostelPreference } from '../entities/ApplicationHostelPreference';
import { Room } from '../entities/Room';
import { Floor } from '../entities/Floor';
import { Block } from '../entities/Block';
import { Announcement } from '../entities/Announcement';
import { ProcessingFee } from '../entities/ProcessingFee';
import { Challan } from '../entities/Challan';
import { Payment } from '../entities/Payment';
import { PaymentSubmission } from '../entities/PaymentSubmission';
import { ApplicationStatusHistory } from '../entities/ApplicationStatusHistory';
import { Notification } from '../entities/Notification';
import { AuditLog } from '../entities/AuditLog';
import { AcademicYear } from '../entities/AcademicYear';
import { User } from '../entities/User';
import { Admin } from '../entities/Admin';
import { StudentHostelForm } from '../entities/StudentHostelForm';
import { StudentDocument, StudentDocumentType } from '../entities/StudentDocument';
import { StudentProfile } from '../entities/StudentProfile';
import { HomeSlide } from '../entities/HomeSlide';
import { StudentFeedback } from '../entities/StudentFeedback';
import { getResidentFeeStatus } from './resident-fee.service';
import { UPLOAD_ROOT } from './student-documents.service';
import { isAllocationAccepting } from './hostel.service';
import {
  computeValidUptoLabel,
  formatCategoryDisplay,
  formatResidentCardNumber,
  generateQrDataUrl,
  generateResidentCardPdfBuffer,
} from './resident-card-pdf.service';
import {
  ChallanPaymentWorkflow,
  ManualVerificationProvider,
  PaymentVerificationService,
} from './payment-verification.service';
import { universityVerificationService } from './university-verification.service';
import { EligibilityService } from './eligibility.service';
import {
  StudentDocumentsService,
  deriveApplicantType,
  formatCnic,
  getRequiredDocumentTypes,
} from './student-documents.service';
import { Response } from 'express';
import {
  ApplicationStatus,
  TERMINAL_NON_PENDING_STATUSES,
  getStatusMeta,
} from '../domain/application-status';
import { transition } from './application-transition.service';

export interface AdminActor {
  userId: number;
  email?: string;
  firstName?: string;
  lastName?: string;
  ipAddress?: string;
}

/** Computed room status values (derived from bed + allocation data, never stored). */
export type RoomStatus = 'Vacant' | 'Partial' | 'Full' | 'Maintenance';

export interface RoomOccupancyRow {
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
  capacity: number;        // all (non-deleted) beds in the room
  maintenanceBeds: number; // beds under maintenance (bed or room inactive)
  usableBeds: number;      // capacity - maintenanceBeds
  occupiedCount: number;   // usable beds with an active allocation
  vacantBeds: number;      // usableBeds - occupiedCount
  isUnderMaintenance: boolean;
  status: RoomStatus;
}

const toNum = (v: any): number => (v === null || v === undefined ? 0 : Number(v) || 0);
const toBool = (v: any): boolean => v === true || v === 1 || v === '1';
const naturalCompare = (a: string, b: string) =>
  String(a ?? '').localeCompare(String(b ?? ''), undefined, { numeric: true, sensitivity: 'base' });

/** Application statuses that are NOT pending. Everything else counts as pending. */
const COMPLETED_APPLICATION_STATUSES: string[] = TERMINAL_NON_PENDING_STATUSES;
/** Complaint statuses treated as pending/open (needs action). */
const OPEN_COMPLAINT_STATUSES = ['Submitted', 'Under Review', 'Open'];
const PENDING_ROOM_CHANGE_STATUSES = ['Submitted', 'Under Review', 'Pending'];

export class AdminService {
  private studentRepo = AppDataSource.getRepository(Student);
  private residentRepo = AppDataSource.getRepository(Resident);
  private appRepo = AppDataSource.getRepository(Application);
  private bedRepo = AppDataSource.getRepository(Bed);
  private hostelRepo = AppDataSource.getRepository(Hostel);
  private amenityRepo = AppDataSource.getRepository(HostelAmenity);
  private imageRepo = AppDataSource.getRepository(HostelImage);
  private settingsRepo = AppDataSource.getRepository(AdminSettings);
  private roomChangeRepo = AppDataSource.getRepository(RoomChangeRequest);
  private complaintRepo = AppDataSource.getRepository(Complaint);
  private allocRepo = AppDataSource.getRepository(Allocation);
  private roomRepo = AppDataSource.getRepository(Room);
  private floorRepo = AppDataSource.getRepository(Floor);
  private blockRepo = AppDataSource.getRepository(Block);
  private announcementRepo = AppDataSource.getRepository(Announcement);
  private feeRepo = AppDataSource.getRepository(ProcessingFee);
  private challanRepo = AppDataSource.getRepository(Challan);
  private historyRepo = AppDataSource.getRepository(ApplicationStatusHistory);
  private notificationRepo = AppDataSource.getRepository(Notification);
  private auditRepo = AppDataSource.getRepository(AuditLog);
  private academicYearRepo = AppDataSource.getRepository(AcademicYear);
  private userRepo = AppDataSource.getRepository(User);
  private hostelFormRepo = AppDataSource.getRepository(StudentHostelForm);
  private studentDocRepo = AppDataSource.getRepository(StudentDocument);
  private docsService = new StudentDocumentsService();
  private paymentVerifier: PaymentVerificationService = new ManualVerificationProvider();

  /** Batch-loads photo & form metadata for lists so avatars and status chips render without N+1 queries. */
  private async getStudentMetaMap(studentIds: number[]) {
    const map = new Map<
      number,
      {
        hasPhoto: boolean;
        photoVersion: number | null;
        formStatus: string;
        docTypes: Set<StudentDocumentType>;
      }
    >();
    const cleanIds = Array.from(new Set(studentIds.filter((id) => typeof id === 'number' && id > 0)));
    if (cleanIds.length === 0) return map;

    const [docs, forms] = await Promise.all([
      this.studentDocRepo
        .createQueryBuilder('d')
        .where('d.studentId IN (:...ids)', { ids: cleanIds })
        .getMany(),
      this.hostelFormRepo
        .createQueryBuilder('f')
        .where('f.studentId IN (:...ids)', { ids: cleanIds })
        .getMany(),
    ]);

    for (const id of cleanIds) {
      map.set(id, { hasPhoto: false, photoVersion: null, formStatus: 'Not Started', docTypes: new Set() });
    }
    for (const f of forms) {
      const entry = map.get(f.studentId);
      if (entry) entry.formStatus = f.status || 'Draft';
    }
    for (const d of docs) {
      const entry = map.get(d.studentId);
      if (entry) {
        entry.docTypes.add(d.type);
        if (d.type === 'Photo') {
          entry.hasPhoto = true;
          entry.photoVersion = new Date(d.updatedAt).getTime();
        }
      }
    }
    return map;
  }

  private async getActorDisplayName(actor?: AdminActor): Promise<string> {
    if (!actor?.userId) return 'Admin';
    const full = `${actor.firstName || ''} ${actor.lastName || ''}`.trim();
    if (full) return full;
    const u = await this.userRepo.findOne({ where: { userId: actor.userId } });
    return u ? `${u.firstName || ''} ${u.lastName || ''}`.trim() || u.email : actor.email || 'Admin';
  }

  private async createNotification(userId: number | null | undefined, title: string, message: string, link?: string) {
    if (!userId) return;
    const notif = this.notificationRepo.create({
      userId,
      title,
      message,
      isRead: false,
      link: link || null,
      sentAt: new Date(),
    });
    await this.notificationRepo.save(notif);
  }

  private async writeAuditLog(
    tableName: string,
    recordId: string | number,
    action: string,
    oldValues: any,
    newValues: any,
    actor?: AdminActor
  ) {
    const log = this.auditRepo.create({
      tableName,
      recordId: String(recordId),
      action: action.slice(0, 10),
      oldValues: oldValues ?? null,
      newValues: newValues ?? null,
      ipAddress: actor?.ipAddress || null,
      performedByUserId: actor?.userId ?? null,
    });
    await this.auditRepo.save(log);
  }

  private async getActiveAcademicYear(): Promise<AcademicYear> {
    let year = await this.academicYearRepo.findOne({
      where: { isActive: true },
      order: { academicYearId: 'DESC' },
    });
    if (!year) {
      year = this.academicYearRepo.create({
        label: '2025-2026',
        startDate: '2025-01-01',
        endDate: '2025-12-31',
        isActive: true,
      });
      await this.academicYearRepo.save(year);
    }
    return year;
  }

  private async getOrCreateSettings(): Promise<AdminSettings> {
    let settings = await this.settingsRepo.findOne({ where: {} });
    if (!settings) {
      settings = this.settingsRepo.create({
        allocationOpen: true,
        allocationDeadline: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        effectiveFrom: new Date(),
        annualResidentFee: 25000,
        processingFee: 100,
      });
      await this.settingsRepo.save(settings);
    }
    return settings;
  }

  async getDashboardStats() {
    // 1. totalStudents: COUNT(*) from students table (matches Students tab)
    const totalStudents = await this.studentRepo.count();

    // 2. totalResidents: COUNT(*) from residents table WHERE isCurrentResident = true (matches Residents tab)
    const totalResidents = await this.residentRepo.count({
      where: { isCurrentResident: true },
    });

    // 3. totalApplicants: COUNT(*) from applications table (matches Applications tab)
    const totalApplicants = await this.buildApplicationsQuery({}).getCount();

    // 4. availableSeats: SUM(vacantBeds) using the shared occupancy query (same as Rooms page).
    //    usable beds (not under maintenance) minus beds with an active allocation.
    const occupancy = await this.getRoomOccupancy();
    const availableSeats = occupancy.reduce((sum, r) => sum + r.vacantBeds, 0);

    // 5. pendingApplications: same query builder as GET /admin/applications?status=pending
    const pendingApplications = await this.buildApplicationsQuery({ status: 'pending' }).getCount();

    // 6. pendingPayments: same query builder as GET /admin/payments?status=pending
    const pendingPayments = await this.buildPaymentsQuery('pending').getCount();

    // 7. roomChangeRequests: same query builder as GET /admin/room-changes?status=pending
    const roomChangeRequests = await this.buildRoomChangesQuery('pending').getCount();

    // 8. openComplaints: same query builder as GET /admin/complaints?status=open
    const openComplaints = await this.buildComplaintsQuery('open').getCount();

    const unreadFeedback = await AppDataSource.getRepository(StudentFeedback).count({
      where: { status: 'New' },
    });

    return {
      totalStudents,
      totalResidents,
      totalApplicants,
      availableSeats,
      pendingApplications,
      pendingPayments,
      roomChangeRequests,
      openComplaints,
      unreadFeedback,
    };
  }

  async getAllocationStatus() {
    let settings = await this.settingsRepo.findOne({ where: {} });
    if (!settings) {
      settings = this.settingsRepo.create({
        allocationOpen: true,
        allocationDeadline: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        effectiveFrom: new Date(),
      });
      await this.settingsRepo.save(settings);
    }

    const now = new Date();
    return {
      open: Boolean(settings.allocationOpen),
      deadline: settings.allocationDeadline ? settings.allocationDeadline.toISOString() : null,
      accepting: isAllocationAccepting(settings, now),
      serverNow: now.toISOString(),
    };
  }

  async setAllocationStatus(
    open: boolean,
    actor?: { deadline?: string | null; userId: number | null; ipAddress?: string }
  ) {
    const settings = await this.getOrCreateSettings();
    const now = new Date();
    const oldOpen = Boolean(settings.allocationOpen);
    const oldDeadlineIso = settings.allocationDeadline ? settings.allocationDeadline.toISOString() : null;

    let nextDeadline = settings.allocationDeadline;
    if (open) {
      if (actor?.userId !== undefined && typeof (actor as any).deadline === 'string') {
        // handled below via options
      }
    }

    const rawDeadline = actor?.deadline;
    if (rawDeadline !== undefined && rawDeadline !== null && String(rawDeadline).trim() !== '') {
      const parsed = new Date(rawDeadline);
      if (isNaN(parsed.getTime())) {
        throw { status: 400, message: 'Invalid deadline date format.' };
      }
      if (open && parsed <= now) {
        throw { status: 400, message: 'Application deadline must be in the future to open allocation.' };
      }
      const maxFuture = new Date(now.getTime() + 365 * 24 * 60 * 60 * 1000);
      if (open && parsed > maxFuture) {
        throw { status: 400, message: 'Application deadline cannot be more than 365 days in the future.' };
      }
      nextDeadline = parsed;
    } else if (open) {
      const maxFuture = new Date(now.getTime() + 365 * 24 * 60 * 60 * 1000);
      if (!nextDeadline || new Date(nextDeadline) <= now) {
        throw { status: 400, message: 'A future application deadline is required to open allocation.' };
      }
      if (new Date(nextDeadline) > maxFuture) {
        throw { status: 400, message: 'Application deadline cannot be more than 365 days in the future.' };
      }
    }

    const nextDeadlineIso = nextDeadline ? new Date(nextDeadline).toISOString() : null;
    if (oldOpen === open && oldDeadlineIso === nextDeadlineIso) {
      return {
        open: Boolean(settings.allocationOpen),
        deadline: oldDeadlineIso,
        accepting: isAllocationAccepting(settings, now),
        serverNow: now.toISOString(),
      };
    }

    settings.allocationOpen = open;
    settings.allocationDeadline = nextDeadline;
    await this.settingsRepo.save(settings);

    const auditRepo = AppDataSource.getRepository(AuditLog);
    await auditRepo.save(
      auditRepo.create({
        tableName: 'AdminSettings',
        recordId: String(settings.settingsId),
        action: 'UPDATE',
        oldValues: { allocationOpen: oldOpen, allocationDeadline: oldDeadlineIso },
        newValues: { allocationOpen: open, allocationDeadline: nextDeadlineIso },
        performedByUserId: actor?.userId ?? null,
        ipAddress: actor?.ipAddress ?? null,
      })
    );

    return {
      open: Boolean(settings.allocationOpen),
      deadline: nextDeadlineIso,
      accepting: isAllocationAccepting(settings, now),
      serverNow: now.toISOString(),
    };
  }

  async getStudents(query: { name?: string; cnic?: string; rollNumber?: string }) {
    const qb = this.studentRepo
      .createQueryBuilder('student')
      .leftJoinAndSelect('student.user', 'user')
      .leftJoinAndSelect('student.district', 'district')
      .leftJoinAndSelect('student.universityRecord', 'univRecord')
      .leftJoinAndSelect('univRecord.department', 'dept')
      .leftJoinAndSelect('univRecord.program', 'prog')
      .where('student.isDeleted = :isDeleted', { isDeleted: false })
      .orderBy('student.studentId', 'ASC');

    const clean = (val?: string) => {
      const s = (val ?? '').trim();
      return s && s.toLowerCase() !== 'null' && s.toLowerCase() !== 'undefined' ? s : '';
    };

    const cnic = clean(query?.cnic);
    const rollNumber = clean(query?.rollNumber);
    const name = clean(query?.name);

    if (cnic) {
      qb.andWhere('student.cnic LIKE :cnic', { cnic: `%${cnic}%` });
    }
    if (rollNumber) {
      qb.andWhere('student.registrationNumber LIKE :roll', { roll: `%${rollNumber}%` });
    }
    if (name) {
      qb.andWhere("CONCAT(COALESCE(user.firstName, ''), ' ', COALESCE(user.lastName, '')) LIKE :name", {
        name: `%${name}%`,
      });
    }

    const students = await qb.getMany();
    const studentIds = students.map((s) => s.studentId);

    const [metaMap, activeResidents] = await Promise.all([
      this.getStudentMetaMap(studentIds),
      studentIds.length > 0
        ? this.residentRepo
            .createQueryBuilder('r')
            .leftJoinAndSelect('r.allocation', 'alloc')
            .where('alloc.studentId IN (:...ids) AND r.isCurrentResident = :cur', {
              ids: studentIds,
              cur: true,
            })
            .getMany()
        : Promise.resolve([]),
    ]);

    const residentStudentSet = new Set<number>(
      activeResidents.map((r) => r.allocation?.studentId).filter((id): id is number => !!id)
    );

    return students.map((s) => {
      const meta = metaMap.get(s.studentId);
      const sem = s.universityRecord?.semester ?? 1;
      const appType = deriveApplicantType(sem, '2025-2026', residentStudentSet.has(s.studentId));
      const reqTypes = getRequiredDocumentTypes(appType);
      const documentsUploaded = reqTypes.filter((t) => meta?.docTypes.has(t)).length;

      return {
        studentId: s.studentId,
        cnic: s.cnic,
        rollNumber: s.registrationNumber,
        name: `${s.user?.firstName || ''} ${s.user?.lastName || ''}`.trim(),
        department: s.universityRecord?.department?.name || '—',
        academicYear: s.universityRecord?.semester ? `Semester ${s.universityRecord.semester}` : '2025-2026',
        district: s.district?.name || '—',
        districtMapped: Boolean(s.districtId && s.district?.name),
        gender: s.gender,
        hasPhoto: meta?.hasPhoto ?? false,
        photoVersion: meta?.photoVersion ?? null,
        formStatus: meta?.formStatus || 'Not Started',
        documentsUploaded,
        documentsRequired: reqTypes.length,
      };
    });
  }

  async getHostels() {
    const hostels = await this.hostelRepo.find({
      where: { isDeleted: false },
      relations: ['amenities', 'images'],
      order: { name: 'ASC' },
    });

    const allRooms = await this.getRoomOccupancy();

    return hostels.map((h) => {
      const hRooms = allRooms.filter((r) => r.hostelId === h.hostelId);
      const totalRooms = hRooms.length;
      const allotedRooms = hRooms.filter((r) => r.occupiedCount > 0).length;
      const availableRooms = hRooms.filter((r) => r.vacantBeds > 0).length;
      const totalBeds = hRooms.reduce((s, r) => s + r.usableBeds, 0);
      const occupiedBeds = hRooms.reduce((s, r) => s + r.occupiedCount, 0);
      const vacantBeds = Math.max(0, totalBeds - occupiedBeds);

      return {
        hostelId: h.hostelId,
        name: h.name,
        gender: h.gender,
        address: h.address || '',
        description: h.description || '',
        eligibilityRequirement: h.eligibilityRequirement || '',
        wardenName: h.warden || '',
        wardenPhone: h.wardenPhone || '',
        wardenEmail: h.wardenEmail || '',
        allocationOrder: h.allocationOrder ?? h.hostelId,
        totalRooms,
        allotedRooms,
        availableRooms,
        totalBeds,
        occupiedBeds,
        vacantBeds,
        amenities: h.amenities ? h.amenities.map((a) => a.amenityName) : [],
        images: h.images
          ? [...h.images].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.imageId - b.imageId).map((i) => i.imageUrl)
          : [],
        imageItems: h.images
          ? [...h.images]
              .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.imageId - b.imageId)
              .map((i) => ({
                imageId: i.imageId,
                imageUrl: i.imageUrl,
                thumbUrl: i.thumbName ? `/api/public/hostel-images/${h.hostelId}/${i.thumbName}` : i.imageUrl,
                isPrimary: Boolean(i.isPrimary),
                sortOrder: i.sortOrder ?? 0,
              }))
          : [],
        isActive: h.isActive,
      };
    });
  }

  async createHostel(body: {
    name: string;
    gender?: string;
    address?: string;
    description?: string;
    eligibilityRequirement?: string;
    wardenName?: string;
    wardenPhone?: string;
    wardenEmail?: string;
    allocationOrder?: number;
    totalRooms?: number;
    amenities?: string[];
    images?: string[];
    isActive?: boolean;
  }) {
    const cleanName = (body.name || '').trim();
    if (!cleanName) {
      throw { status: 400, message: 'Hostel name is required.' };
    }
    const desiredRooms = Number(body.totalRooms);
    if (!Number.isInteger(desiredRooms) || desiredRooms < 1) {
      throw { status: 400, message: 'Total rooms must be a positive whole number (at least 1).' };
    }

    const dup = await this.hostelRepo
      .createQueryBuilder('h')
      .where('LOWER(h.name) = LOWER(:name) AND h.isDeleted = :del', { name: cleanName, del: false })
      .getOne();
    if (dup) {
      throw { status: 400, message: `A hostel named "${cleanName}" already exists.` };
    }

    const cleanEmail = (body.wardenEmail || '').trim();
    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      throw { status: 400, message: 'Invalid warden email address.' };
    }

    const hostelId = await AppDataSource.transaction(async (manager) => {
      const hRepo = manager.getRepository(Hostel);
      const bRepo = manager.getRepository(Block);
      const fRepo = manager.getRepository(Floor);
      const rRepo = manager.getRepository(Room);
      const bedRepo = manager.getRepository(Bed);
      const amRepo = manager.getRepository(HostelAmenity);
      const imgRepo = manager.getRepository(HostelImage);

      const hostel = hRepo.create({
        name: cleanName,
        gender: body.gender || 'Male',
        address: (body.address || '').trim(),
        description: (body.description || '').trim(),
        eligibilityRequirement: (body.eligibilityRequirement || '').trim(),
        warden: (body.wardenName || '').trim() || null,
        wardenPhone: (body.wardenPhone || '').trim() || null,
        wardenEmail: cleanEmail || null,
        allocationOrder: body.allocationOrder !== undefined ? Math.max(1, Math.floor(Number(body.allocationOrder) || 1)) : 1,
        totalCapacity: desiredRooms,
        isActive: body.isActive !== undefined ? Boolean(body.isActive) : true,
        isDeleted: false,
      });
      await hRepo.save(hostel);

      const block = await bRepo.save(bRepo.create({ hostelId: hostel.hostelId, blockName: 'Block A' }));
      const floor = await fRepo.save(fRepo.create({ blockId: block.blockId, floorNumber: 1 }));

      for (let i = 0; i < desiredRooms; i++) {
        const room = await rRepo.save(
          rRepo.create({
            floorId: floor.floorId,
            roomNumber: String(101 + i),
            roomType: 'Double',
            isActive: true,
            isDeleted: false,
          })
        );
        await bedRepo.save(
          bedRepo.create({
            roomId: room.roomId,
            bedLabel: 'Bed-1',
            isActive: true,
            isDeleted: false,
          })
        );
      }

      if (body.amenities && body.amenities.length > 0) {
        const amenities = body.amenities
          .filter((a) => a && a.trim())
          .map((a) => amRepo.create({ hostelId: hostel.hostelId, amenityName: a.trim() }));
        if (amenities.length) await amRepo.save(amenities);
      }

      if (body.images && body.images.length > 0) {
        const images = body.images
          .filter((img) => img && img.trim())
          .map((img, idx) =>
            imgRepo.create({
              hostelId: hostel.hostelId,
              imageUrl: img.trim(),
              isPrimary: idx === 0,
            })
          );
        if (images.length) await imgRepo.save(images);
      }

      return hostel.hostelId;
    });

    return this.getHostelById(hostelId);
  }

  async updateHostel(
    id: number,
    body: {
      name: string;
      gender?: string;
      address?: string;
      description?: string;
      eligibilityRequirement?: string;
      totalRooms?: number;
      wardenName?: string;
      wardenPhone?: string;
      wardenEmail?: string;
      allocationOrder?: number;
      amenities?: string[];
      images?: string[];
      isActive?: boolean;
    }
  ) {
    const cleanName = (body.name || '').trim();
    if (!cleanName) {
      throw { status: 400, message: 'Hostel name is required.' };
    }

    const dup = await this.hostelRepo
      .createQueryBuilder('h')
      .where('LOWER(h.name) = LOWER(:name) AND h.hostelId != :id AND h.isDeleted = :del', {
        name: cleanName,
        id,
        del: false,
      })
      .getOne();
    if (dup) {
      throw { status: 400, message: `A hostel named "${cleanName}" already exists.` };
    }

    if (body.totalRooms !== undefined) {
      const n = Number(body.totalRooms);
      if (!Number.isInteger(n) || n < 1) {
        throw { status: 400, message: 'Total rooms must be a positive whole number (at least 1).' };
      }
    }

    const cleanEmail = (body.wardenEmail || '').trim();
    if (body.wardenEmail !== undefined && cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      throw { status: 400, message: 'Invalid warden email address.' };
    }

    await AppDataSource.transaction(async (manager) => {
      const hRepo = manager.getRepository(Hostel);
      const bRepo = manager.getRepository(Block);
      const fRepo = manager.getRepository(Floor);
      const rRepo = manager.getRepository(Room);
      const bedRepo = manager.getRepository(Bed);
      const amRepo = manager.getRepository(HostelAmenity);
      const imgRepo = manager.getRepository(HostelImage);

      const hostel = await hRepo.findOne({ where: { hostelId: id, isDeleted: false } });
      if (!hostel) {
        throw { status: 404, message: 'Hostel not found' };
      }

      // Gender cannot change if the hostel has current residents / active allocations
      if (body.gender && body.gender !== hostel.gender) {
        const activeCount = await manager
          .getRepository(Allocation)
          .createQueryBuilder('alloc')
          .innerJoin('alloc.bed', 'bed')
          .innerJoin('bed.room', 'room')
          .innerJoin('room.floor', 'floor')
          .innerJoin('floor.block', 'block')
          .leftJoin('alloc.resident', 'resident')
          .where('block.hostelId = :hostelId', { hostelId: id })
          .andWhere('alloc.isActive = :isActive AND alloc.isDeleted = :isDeleted', {
            isActive: true,
            isDeleted: false,
          })
          .andWhere('(resident.residentId IS NULL OR resident.isCurrentResident = :cur)', { cur: true })
          .getCount();

        if (activeCount > 0) {
          throw {
            status: 400,
            message: `Cannot change gender because this hostel currently has ${activeCount} active resident(s).`,
          };
        }
        hostel.gender = body.gender;
      }

      if (body.wardenName !== undefined) hostel.warden = (body.wardenName || '').trim() || null;
      if (body.wardenPhone !== undefined) hostel.wardenPhone = (body.wardenPhone || '').trim() || null;
      if (body.wardenEmail !== undefined) hostel.wardenEmail = cleanEmail || null;
      if (body.allocationOrder !== undefined) {
        const ord = Math.floor(Number(body.allocationOrder));
        if (!isNaN(ord) && ord >= 1) hostel.allocationOrder = ord;
      }

      // Sync totalRooms with actual Rooms + Beds tables
      const currentRooms = await rRepo
        .createQueryBuilder('room')
        .innerJoin('room.floor', 'floor')
        .innerJoin('floor.block', 'block')
        .leftJoin('room.beds', 'bed', 'bed.isDeleted = :bedDel', { bedDel: false })
        .leftJoin(
          'bed.allocations',
          'alloc',
          'alloc.isActive = :aAct AND alloc.isDeleted = :aDel',
          { aAct: true, aDel: false }
        )
        .select('room.roomId', 'roomId')
        .addSelect('room.roomNumber', 'roomNumber')
        .addSelect('COUNT(DISTINCT alloc.allocationId)', 'occupiedCount')
        .where('block.hostelId = :hostelId AND room.isDeleted = :rDel', { hostelId: id, rDel: false })
        .groupBy('room.roomId')
        .addGroupBy('room.roomNumber')
        .getRawMany();

      const desiredRooms = body.totalRooms !== undefined ? Number(body.totalRooms) : currentRooms.length;

      if (desiredRooms > currentRooms.length) {
        const addCount = desiredRooms - currentRooms.length;
        let block = await bRepo.findOne({ where: { hostelId: id }, order: { blockId: 'ASC' } });
        if (!block) {
          block = await bRepo.save(bRepo.create({ hostelId: id, blockName: 'Block A' }));
        }
        let floor = await fRepo.findOne({ where: { blockId: block.blockId }, order: { floorNumber: 'ASC' } });
        if (!floor) {
          floor = await fRepo.save(fRepo.create({ blockId: block.blockId, floorNumber: 1 }));
        }

        const existingNums = new Set(currentRooms.map((r) => String(r.roomNumber)));
        let nextNum = 101;
        for (const r of currentRooms) {
          const parsed = parseInt(String(r.roomNumber), 10);
          if (!isNaN(parsed) && parsed >= nextNum) nextNum = parsed + 1;
        }

        for (let i = 0; i < addCount; i++) {
          while (existingNums.has(String(nextNum))) nextNum++;
          const numStr = String(nextNum++);
          existingNums.add(numStr);
          const room = await rRepo.save(
            rRepo.create({
              floorId: floor.floorId,
              roomNumber: numStr,
              roomType: 'Double',
              isActive: true,
              isDeleted: false,
            })
          );
          await bedRepo.save(
            bedRepo.create({
              roomId: room.roomId,
              bedLabel: 'Bed-1',
              isActive: true,
              isDeleted: false,
            })
          );
        }
      } else if (desiredRooms < currentRooms.length) {
        const removeCount = currentRooms.length - desiredRooms;
        const unoccupied = currentRooms
          .filter((r) => Number(r.occupiedCount) === 0)
          .sort((a, b) => Number(b.roomId) - Number(a.roomId));
        const occupiedCount = currentRooms.length - unoccupied.length;

        if (unoccupied.length < removeCount) {
          throw {
            status: 400,
            message: `${occupiedCount} room(s) are occupied and cannot be removed. Cannot reduce total rooms to ${desiredRooms}.`,
          };
        }

        const toRemoveIds = unoccupied.slice(0, removeCount).map((r) => Number(r.roomId));
        const now = new Date();
        await rRepo
          .createQueryBuilder()
          .update(Room)
          .set({ isDeleted: true, isActive: false, deletedAt: now })
          .whereInIds(toRemoveIds)
          .execute();
        await bedRepo
          .createQueryBuilder()
          .update(Bed)
          .set({ isDeleted: true, isActive: false, deletedAt: now })
          .where('roomId IN (:...ids)', { ids: toRemoveIds })
          .execute();
      }

      hostel.name = cleanName;
      if (body.address !== undefined) hostel.address = body.address.trim();
      if (body.description !== undefined) hostel.description = body.description.trim();
      if (body.eligibilityRequirement !== undefined) {
        hostel.eligibilityRequirement = body.eligibilityRequirement.trim();
      }
      if (body.isActive !== undefined) hostel.isActive = Boolean(body.isActive);
      hostel.totalCapacity = desiredRooms;

      await hRepo.save(hostel);

      if (body.amenities !== undefined) {
        await amRepo.delete({ hostelId: id });
        const amenities = body.amenities
          .filter((a) => a && a.trim())
          .map((a) => amRepo.create({ hostelId: id, amenityName: a.trim() }));
        if (amenities.length) await amRepo.save(amenities);
      }

      if (body.images !== undefined) {
        // Keep multipart-uploaded disk images intact; only sync legacy/sample URL entries
        const existing = await imgRepo.find({ where: { hostelId: id } });
        const keepUrls = new Set(body.images.map((u) => (u || '').trim()).filter(Boolean));
        for (const ex of existing) {
          if (!ex.storedName && !keepUrls.has(ex.imageUrl)) {
            await imgRepo.delete({ imageId: ex.imageId });
          }
        }
        const remaining = await imgRepo.find({ where: { hostelId: id } });
        const existingUrlSet = new Set(remaining.map((r) => r.imageUrl));
        let nextOrder = remaining.length > 0 ? Math.max(...remaining.map((r) => r.sortOrder || 0)) + 1 : 0;
        const newImages = body.images
          .filter((img) => img && img.trim() && !/^data:image\//i.test(img.trim()) && !existingUrlSet.has(img.trim()))
          .map((img) =>
            imgRepo.create({
              hostelId: id,
              imageUrl: img.trim(),
              isPrimary: remaining.length === 0 && nextOrder === 0,
              sortOrder: nextOrder++,
            })
          );
        if (newImages.length) await imgRepo.save(newImages);
      }
    });

    return this.getHostelById(id);
  }

  async deleteHostel(id: number) {
    const hostel = await this.hostelRepo.findOne({ where: { hostelId: id, isDeleted: false } });
    if (!hostel) {
      throw { status: 404, message: 'Hostel not found' };
    }

    const activeCount = await this.allocRepo
      .createQueryBuilder('alloc')
      .innerJoin('alloc.bed', 'bed')
      .innerJoin('bed.room', 'room')
      .innerJoin('room.floor', 'floor')
      .innerJoin('floor.block', 'block')
      .where('block.hostelId = :hostelId AND alloc.isActive = :isActive AND alloc.isDeleted = :isDeleted', {
        hostelId: id,
        isActive: true,
        isDeleted: false,
      })
      .getCount();

    if (activeCount > 0) {
      throw {
        status: 400,
        message: `Cannot delete hostel because ${activeCount} active allocation(s) exist.`,
      };
    }

    const now = new Date();
    hostel.isDeleted = true;
    hostel.isActive = false;
    hostel.deletedAt = now;
    await this.hostelRepo.save(hostel);

    return { message: 'Hostel deleted successfully' };
  }

  private async getHostelById(id: number) {
    const h = await this.hostelRepo.findOne({
      where: { hostelId: id, isDeleted: false },
      relations: ['amenities', 'images'],
    });
    if (!h) throw { status: 404, message: 'Hostel not found' };

    const hRooms = await this.getRoomOccupancy({ hostelId: id });
    const totalRooms = hRooms.length;
    const allotedRooms = hRooms.filter((r) => r.occupiedCount > 0).length;
    const availableRooms = hRooms.filter((r) => r.vacantBeds > 0).length;
    const totalBeds = hRooms.reduce((s, r) => s + r.usableBeds, 0);
    const occupiedBeds = hRooms.reduce((s, r) => s + r.occupiedCount, 0);
    const vacantBeds = Math.max(0, totalBeds - occupiedBeds);

    return {
      hostelId: h.hostelId,
      name: h.name,
      gender: h.gender,
      address: h.address || '',
      description: h.description || '',
      eligibilityRequirement: h.eligibilityRequirement || '',
      wardenName: h.warden || '',
      wardenPhone: h.wardenPhone || '',
      wardenEmail: h.wardenEmail || '',
      totalRooms,
      allotedRooms,
      availableRooms,
      totalBeds,
      occupiedBeds,
      vacantBeds,
      amenities: h.amenities ? h.amenities.map((a) => a.amenityName) : [],
      images: h.images
        ? [...h.images].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.imageId - b.imageId).map((i) => i.imageUrl)
        : [],
      imageItems: h.images
        ? [...h.images]
            .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.imageId - b.imageId)
            .map((i) => ({
              imageId: i.imageId,
              imageUrl: i.imageUrl,
              thumbUrl: i.thumbName ? `/api/public/hostel-images/${h.hostelId}/${i.thumbName}` : i.imageUrl,
              isPrimary: Boolean(i.isPrimary),
              sortOrder: i.sortOrder ?? 0,
            }))
        : [],
      isActive: h.isActive,
    };
  }

  /** PUT /api/admin/rooms/:roomId (and /hostels/:id/rooms/:roomId) */
  async updateRoom(
    roomId: number,
    body: { roomNumber?: string; number?: string; capacity?: number; totalBeds?: number; status?: string; isUnderMaintenance?: boolean }
  ) {
    const room = await this.roomRepo.findOne({
      where: { roomId, isDeleted: false },
      relations: ['floor', 'floor.block'],
    });
    if (!room) {
      throw { status: 404, message: 'Room not found' };
    }

    const newRoomNumber = (body.roomNumber ?? body.number ?? room.roomNumber ?? '').trim();
    if (!newRoomNumber) {
      throw { status: 400, message: 'Room number is required.' };
    }

    const hostelId = room.floor?.block?.hostelId;
    if (hostelId) {
      const dup = await this.roomRepo
        .createQueryBuilder('r')
        .innerJoin('r.floor', 'f')
        .innerJoin('f.block', 'b')
        .where('b.hostelId = :hostelId AND LOWER(r.roomNumber) = LOWER(:num) AND r.roomId != :roomId AND r.isDeleted = :del', {
          hostelId,
          num: newRoomNumber,
          roomId,
          del: false,
        })
        .getOne();
      if (dup) {
        throw { status: 400, message: `Room "${newRoomNumber}" already exists in this hostel.` };
      }
    }

    const beds = await this.bedRepo
      .createQueryBuilder('bed')
      .leftJoinAndSelect('bed.allocations', 'alloc', 'alloc.isActive = :aAct AND alloc.isDeleted = :aDel', {
        aAct: true,
        aDel: false,
      })
      .where('bed.roomId = :roomId AND bed.isDeleted = :del', { roomId, del: false })
      .orderBy('bed.bedId', 'ASC')
      .getMany();

    const occupiedBeds = beds.filter((b) => (b.allocations || []).length > 0);
    const desiredCapacity =
      body.capacity !== undefined
        ? Number(body.capacity)
        : body.totalBeds !== undefined
          ? Number(body.totalBeds)
          : beds.length;

    if (!Number.isInteger(desiredCapacity) || desiredCapacity < 1) {
      throw { status: 400, message: 'Bed capacity must be a positive whole number (at least 1).' };
    }
    if (desiredCapacity < occupiedBeds.length) {
      throw {
        status: 400,
        message: `Cannot set bed capacity to ${desiredCapacity} because ${occupiedBeds.length} bed(s) are currently occupied.`,
      };
    }

    const wantMaintenance =
      body.status !== undefined
        ? body.status.toLowerCase() === 'maintenance'
        : body.isUnderMaintenance !== undefined
          ? Boolean(body.isUnderMaintenance)
          : !room.isActive;

    await AppDataSource.transaction(async (manager) => {
      const rRepo = manager.getRepository(Room);
      const bRepo = manager.getRepository(Bed);

      room.roomNumber = newRoomNumber;
      room.isActive = !wantMaintenance;
      await rRepo.save(room);

      if (desiredCapacity > beds.length) {
        const addCount = desiredCapacity - beds.length;
        const existingLabels = new Set(beds.map((b) => b.bedLabel));
        let idx = beds.length + 1;
        for (let i = 0; i < addCount; i++) {
          while (existingLabels.has(`Bed-${idx}`)) idx++;
          const label = `Bed-${idx++}`;
          existingLabels.add(label);
          await bRepo.save(
            bRepo.create({
              roomId,
              bedLabel: label,
              isActive: true,
              isDeleted: false,
            })
          );
        }
      } else if (desiredCapacity < beds.length) {
        const removeCount = beds.length - desiredCapacity;
        const unoccupied = beds
          .filter((b) => (b.allocations || []).length === 0)
          .sort((a, b) => b.bedId - a.bedId);
        const toRemoveIds = unoccupied.slice(0, removeCount).map((b) => b.bedId);
        if (toRemoveIds.length > 0) {
          await bRepo
            .createQueryBuilder()
            .update(Bed)
            .set({ isDeleted: true, isActive: false, deletedAt: new Date() })
            .whereInIds(toRemoveIds)
            .execute();
        }
      }
    });

    return this.getRoomDetail(roomId);
  }

  /** DELETE /api/admin/rooms/:roomId — soft-deletes unoccupied rooms (preserves allocation history). */
  async deleteRoom(roomId: number) {
    const room = await this.roomRepo.findOne({ where: { roomId, isDeleted: false } });
    if (!room) {
      throw { status: 404, message: 'Room not found' };
    }

    const activeCount = await this.allocRepo
      .createQueryBuilder('alloc')
      .innerJoin('alloc.bed', 'bed')
      .where('bed.roomId = :roomId AND alloc.isActive = :act AND alloc.isDeleted = :del', {
        roomId,
        act: true,
        del: false,
      })
      .getCount();

    if (activeCount > 0) {
      throw {
        status: 400,
        message: `Cannot delete room because ${activeCount} bed(s) are currently occupied.`,
      };
    }

    const now = new Date();
    room.isDeleted = true;
    room.isActive = false;
    room.deletedAt = now;
    await this.roomRepo.save(room);

    await this.bedRepo
      .createQueryBuilder()
      .update(Bed)
      .set({ isDeleted: true, isActive: false, deletedAt: now })
      .where('roomId = :roomId', { roomId })
      .execute();

    return { message: 'Room deactivated successfully' };
  }

  // ── Residents & Annual Challans ──────────────────────────────────────────────
  async getResidents(filter: { isCurrentResident?: string | boolean; hostelId?: number } = {}) {
    const activeYear = await this.getActiveAcademicYear();

    const qb = this.residentRepo
      .createQueryBuilder('resident')
      .leftJoinAndSelect('resident.allocation', 'alloc')
      .leftJoinAndSelect('alloc.student', 'student')
      .leftJoinAndSelect('student.user', 'user')
      .leftJoinAndSelect('student.district', 'district')
      .leftJoinAndSelect('student.universityRecord', 'univRecord')
      .leftJoinAndSelect('univRecord.department', 'dept')
      .leftJoinAndSelect('alloc.bed', 'bed')
      .leftJoinAndSelect('bed.room', 'room')
      .leftJoinAndSelect('room.floor', 'floor')
      .leftJoinAndSelect('floor.block', 'block')
      .leftJoinAndSelect('block.hostel', 'hostel')
      .leftJoinAndMapOne(
        'resident.currentChallan',
        Challan,
        'challan',
        'challan.residentId = resident.residentId AND challan.academicYearId = :ayId',
        { ayId: activeYear.academicYearId }
      )
      .orderBy('resident.residentId', 'ASC');

    if (filter.isCurrentResident !== undefined && filter.isCurrentResident !== 'all') {
      const isCurrent = filter.isCurrentResident === true || filter.isCurrentResident === 'true';
      qb.andWhere('resident.isCurrentResident = :isCurrent', { isCurrent });
    }

    if (filter.hostelId) {
      qb.andWhere('block.hostelId = :hostelId', { hostelId: filter.hostelId });
    }

    const residents = await qb.getMany();
    const metaMap = await this.getStudentMetaMap(
      residents.map((r: any) => r.allocation?.studentId).filter((id: any) => !!id)
    );

    return residents.map((r: any) => {
      const challan: Challan | null = r.currentChallan || null;
      const rawStatus = challan?.status || null;
      let challanStatus = 'Not Assigned';
      if (rawStatus === 'Paid') challanStatus = 'Paid (awaiting verification)';
      else if (rawStatus) challanStatus = rawStatus;
      const meta = r.allocation?.studentId ? metaMap.get(r.allocation.studentId) : undefined;

      return {
        residentId: r.residentId,
        studentId: r.allocation?.studentId,
        studentName: `${r.allocation?.student?.user?.firstName || ''} ${r.allocation?.student?.user?.lastName || ''}`.trim(),
        cnic: r.allocation?.student?.cnic || '',
        rollNumber: r.allocation?.student?.registrationNumber || '',
        department: r.allocation?.student?.universityRecord?.department?.name || '—',
        hostelId: r.allocation?.bed?.room?.floor?.block?.hostelId || null,
        hostelName: r.allocation?.bed?.room?.floor?.block?.hostel?.name || '',
        block: r.allocation?.bed?.room?.floor?.block?.blockName || '—',
        room: r.allocation?.bed?.room?.roomNumber || '—',
        bed: r.allocation?.bed?.bedLabel || '—',
        checkInDate: r.checkInDate,
        checkOutDate: r.checkOutDate,
        isCurrentResident: r.isCurrentResident,
        status: r.isCurrentResident ? 'Active' : 'Checked Out',
        academicYear: activeYear.label,
        currentChallanId: challan?.challanId ?? null,
        challanNumber: challan?.challanNumber ?? null,
        challanRawStatus: rawStatus,
        challanStatus,
        challanAmount: challan?.amount ? Number(challan.amount) : null,
        hasPhoto: meta?.hasPhoto ?? false,
        photoVersion: meta?.photoVersion ?? null,
      };
    });
  }

  /** GET /api/admin/residents/:id/details */
  async regenerateResidentCard(residentId: number, actor: AdminActor) {
    const resident = await this.residentRepo.findOne({ where: { residentId } });
    if (!resident) {
      throw { status: 404, message: 'Resident not found.' };
    }
    const oldToken = resident.cardToken;
    const newToken = crypto.randomBytes(32).toString('hex');
    resident.cardToken = newToken;
    await this.residentRepo.save(resident);

    await AppDataSource.getRepository(AuditLog).save(
      AppDataSource.getRepository(AuditLog).create({
        tableName: 'Residents',
        recordId: String(residentId),
        action: 'UPDATE',
        oldValues: { cardToken: oldToken ? '***' : null },
        newValues: { action: 'REGENERATE_CARD', cardToken: '***' },
        performedByUserId: actor.userId,
        ipAddress: actor.ipAddress || null,
      })
    );

    return { message: 'Resident card QR regenerated. Previous QR is now invalid.', cardToken: newToken };
  }

  async getResidentDetails(residentId: number) {
    const r: any = await this.residentRepo
      .createQueryBuilder('resident')
      .leftJoinAndSelect('resident.allocation', 'alloc')
      .leftJoinAndSelect('alloc.student', 'student')
      .leftJoinAndSelect('student.user', 'user')
      .leftJoinAndSelect('student.district', 'district')
      .leftJoinAndSelect('student.profile', 'profile')
      .leftJoinAndSelect('student.universityRecord', 'univRecord')
      .leftJoinAndSelect('univRecord.department', 'dept')
      .leftJoinAndSelect('univRecord.program', 'prog')
      .leftJoinAndSelect('alloc.bed', 'bed')
      .leftJoinAndSelect('bed.room', 'room')
      .leftJoinAndSelect('room.floor', 'floor')
      .leftJoinAndSelect('floor.block', 'block')
      .leftJoinAndSelect('block.hostel', 'hostel')
      .where('resident.residentId = :residentId', { residentId })
      .getOne();

    if (!r) {
      throw { status: 404, message: 'Resident not found' };
    }

    const [activeYear, settings, challans] = await Promise.all([
      this.getActiveAcademicYear(),
      this.getOrCreateSettings(),
      this.challanRepo
        .createQueryBuilder('c')
        .leftJoinAndMapOne('c.academicYear', AcademicYear, 'ay', 'ay.academicYearId = c.academicYearId')
        .where('c.residentId = :residentId', { residentId })
        .orderBy('c.createdAt', 'DESC')
        .getMany(),
    ]);

    const s = r.allocation?.student;
    const rec = s?.universityRecord;
    const prof = s?.profile;
    const annualFee = Number(settings.annualResidentFee ?? 25000);
    const feeStatus = s?.studentId
      ? await getResidentFeeStatus(s.studentId, activeYear.label)
      : { status: 'Not Paid' as const, academicYear: activeYear.label, verifiedAt: null };

    return {
      residentId: r.residentId,
      studentId: s?.studentId ?? null,
      studentName: `${s?.user?.firstName || ''} ${s?.user?.lastName || ''}`.trim(),
      cnic: s?.cnic || '',
      rollNumber: s?.registrationNumber || '',
      gender: s?.gender || '',
      dateOfBirth: s?.dateOfBirth || null,
      email: s?.user?.email || null,
      phoneNumber: s?.user?.phoneNumber || null,
      department: rec?.department?.name || null,
      program: rec?.program?.name || null,
      semester: rec?.semester ?? null,
      district: s?.district?.name || null,
      guardianName: prof?.guardianName || null,
      guardianPhone: prof?.guardianPhone || null,
      guardianRelation: prof?.guardianRelation || null,
      emergencyContact: prof?.emergencyContact || null,
      bloodGroup: prof?.bloodGroup || null,
      permanentAddress: prof?.homeAddress || null,
      city: prof?.city || null,
      hostelName: r.allocation?.bed?.room?.floor?.block?.hostel?.name || null,
      block: r.allocation?.bed?.room?.floor?.block?.blockName || null,
      floor: r.allocation?.bed?.room?.floor?.floorNumber ?? null,
      room: r.allocation?.bed?.room?.roomNumber || null,
      bed: r.allocation?.bed?.bedLabel || null,
      checkInDate: r.checkInDate,
      checkOutDate: r.checkOutDate,
      isCurrentResident: r.isCurrentResident,
      residencyStatus: r.isCurrentResident ? 'Active Resident' : 'Checked Out',
      currentAcademicYear: activeYear.label,
      annualResidentFee: annualFee,
      annualFeeStatus: feeStatus,
      challans: challans.map((c: any) => ({
        challanId: c.challanId,
        challanNumber: c.challanNumber,
        academicYear: c.academicYear?.label || activeYear.label,
        amount: c.amount !== null && c.amount !== undefined ? Number(c.amount) : annualFee,
        status: c.status,
        statusLabel: c.status === 'Paid' ? 'Paid (awaiting verification)' : c.status,
        dueDate: c.dueDate,
        paymentMethod: c.paymentMethod,
        transactionReference: c.transactionReference,
        paymentDate: c.paymentDate,
        notes: c.notes,
        rejectionReason: c.rejectionReason,
        verifiedBy: c.verifiedBy,
        verifiedAt: c.verifiedAt,
        createdAt: c.createdAt,
      })),
    };
  }

  /** POST /api/admin/residents/:id/challan */
  async assignResidentChallan(residentId: number, actor?: AdminActor) {
    const resident = await this.residentRepo.findOne({
      where: { residentId },
      relations: ['allocation', 'allocation.student', 'allocation.student.user'],
    });

    if (!resident) {
      throw { status: 404, message: 'Resident not found' };
    }

    const activeYear = await this.getActiveAcademicYear();
    const settings = await this.getOrCreateSettings();
    const amount = Number(settings.annualResidentFee ?? 25000);
    if (isNaN(amount) || amount <= 0) {
      throw { status: 400, message: 'Annual Resident Fee setting must be greater than zero.' };
    }

    const existing = await this.challanRepo.findOne({
      where: { residentId, academicYearId: activeYear.academicYearId },
    });
    if (existing) {
      throw {
        status: 400,
        message: `Annual challan (${existing.challanNumber}) has already been assigned to this resident for academic year ${activeYear.label}.`,
      };
    }

    const challanNumber = `ANN-${resident.residentId}-${activeYear.label.replace(/[^0-9]/g, '')}-${Date.now().toString().slice(-4)}`;
    const dueDate = new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];

    const challan = this.challanRepo.create({
      feeId: null,
      residentId: resident.residentId,
      academicYearId: activeYear.academicYearId,
      challanNumber,
      amount,
      status: 'Pending',
      dueDate,
    });

    try {
      await this.challanRepo.save(challan);
    } catch (err: any) {
      if (err?.code === 'ER_DUP_ENTRY' || err?.errno === 1062) {
        throw {
          status: 400,
          message: `Annual challan has already been assigned to this resident for academic year ${activeYear.label}.`,
        };
      }
      throw err;
    }

    const studentUserId = resident.allocation?.student?.userId;
    await this.createNotification(
      studentUserId,
      'Annual Hostel Fee Challan Assigned',
      `Your annual hostel fee challan (${challanNumber}) for ${activeYear.label} of PKR ${amount.toLocaleString()} has been issued. Due date: ${dueDate}.`,
      '/student/challans'
    );

    await this.writeAuditLog(
      'Challans',
      challan.challanId,
      'INSERT',
      null,
      { residentId, academicYearId: activeYear.academicYearId, challanNumber, amount, status: 'Pending' },
      actor
    );

    return {
      message: `Annual challan of PKR ${amount.toLocaleString()} assigned for ${activeYear.label}.`,
      challanId: challan.challanId,
      challanNumber,
      amount,
      dueDate,
      status: challan.status,
      academicYear: activeYear.label,
    };
  }

  private async evaluateBulkChallanCandidates(params: {
    scope?: string;
    hostelId?: number;
    residentIds?: number[];
  }) {
    const [activeYear, settings] = await Promise.all([
      this.getActiveAcademicYear(),
      this.getOrCreateSettings(),
    ]);
    const amount = Number(settings.annualResidentFee ?? 25000);
    const deadlineDays = Math.max(1, Number(settings.allocationPaymentDeadlineDays ?? 15));
    const defaultDueDate = new Date(Date.now() + deadlineDays * 86_400_000).toISOString().split('T')[0];

    const scope = params.scope === 'selected' || params.scope === 'filtered' ? params.scope : 'all';
    const qb = this.residentRepo
      .createQueryBuilder('r')
      .leftJoinAndSelect('r.allocation', 'alloc')
      .leftJoinAndSelect('alloc.student', 'st')
      .leftJoinAndSelect('st.user', 'u')
      .leftJoinAndSelect('alloc.bed', 'bed')
      .leftJoinAndSelect('bed.room', 'room')
      .leftJoinAndSelect('room.floor', 'floor')
      .leftJoinAndSelect('floor.block', 'block');

    if (scope === 'selected') {
      const ids = Array.isArray(params.residentIds) ? params.residentIds.filter((n) => Number.isInteger(n) && n > 0) : [];
      if (ids.length === 0) {
        return {
          academicYearId: activeYear.academicYearId,
          academicYear: activeYear.label,
          amount,
          defaultDueDate,
          willAssign: [],
          skipped: [],
        };
      }
      qb.where('r.residentId IN (:...ids)', { ids });
    } else {
      qb.where('r.isCurrentResident = 1');
      if (scope === 'filtered' && params.hostelId) {
        qb.andWhere('block.hostelId = :hostelId', { hostelId: Number(params.hostelId) });
      }
    }

    const candidates = await qb.orderBy('r.residentId', 'ASC').getMany();
    const resIds = candidates.map((c) => c.residentId);
    const existingSet = new Set<number>();
    if (resIds.length > 0) {
      const existingRows: Array<{ ResidentId: number }> = await AppDataSource.query(
        `SELECT ResidentId FROM Challans WHERE ResidentId IN (?) AND (AcademicYearId = ? OR AcademicYear = ?)`,
        [resIds, activeYear.academicYearId, activeYear.label]
      );
      for (const row of existingRows) {
        if (row.ResidentId) existingSet.add(Number(row.ResidentId));
      }
    }

    const willAssign: Array<{
      residentId: number;
      studentId: number | null;
      userId: number | null;
      studentName: string;
      rollNumber: string;
    }> = [];
    const skipped: Array<{ id: number; residentId: number; studentName: string; rollNumber: string; reason: string }> = [];

    for (const r of candidates) {
      const st = r.allocation?.student;
      const studentName = `${st?.user?.firstName || ''} ${st?.user?.lastName || ''}`.trim() || `Resident #${r.residentId}`;
      const rollNumber = st?.registrationNumber || '';
      const isConfirmedCurrent =
        Boolean(r.isCurrentResident) &&
        Boolean(r.allocation?.isActive) &&
        !r.allocation?.isDeleted &&
        r.allocation?.status === 'Confirmed';

      if (!isConfirmedCurrent) {
        skipped.push({
          id: r.residentId,
          residentId: r.residentId,
          studentName,
          rollNumber,
          reason: 'Not a current resident of a confirmed allocation',
        });
        continue;
      }

      if (existingSet.has(r.residentId)) {
        skipped.push({
          id: r.residentId,
          residentId: r.residentId,
          studentName,
          rollNumber,
          reason: `Already has an annual challan for ${activeYear.label}`,
        });
        continue;
      }

      willAssign.push({
        residentId: r.residentId,
        studentId: st?.studentId ?? null,
        userId: st?.userId ?? null,
        studentName,
        rollNumber,
      });
    }

    return {
      academicYearId: activeYear.academicYearId,
      academicYear: activeYear.label,
      amount,
      defaultDueDate,
      willAssign,
      skipped,
    };
  }

  /** GET /api/admin/residents/challans/bulk/preview */
  async previewBulkResidentChallans(params: { scope?: string; hostelId?: number; residentIds?: number[] }) {
    const res = await this.evaluateBulkChallanCandidates(params);
    return {
      academicYear: res.academicYear,
      amount: res.amount,
      defaultDueDate: res.defaultDueDate,
      totalCandidates: res.willAssign.length + res.skipped.length,
      willAssignCount: res.willAssign.length,
      skippedCount: res.skipped.length,
      skipped: res.skipped,
    };
  }

  /** POST /api/admin/residents/challans/bulk */
  async assignBulkResidentChallans(
    body: {
      scope?: string;
      residentIds?: number[];
      hostelId?: number;
      dueDate?: string;
      notify?: boolean;
    },
    actor: AdminActor
  ) {
    const dueStr = String(body?.dueDate || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dueStr)) {
      throw { status: 400, message: 'A valid due date (YYYY-MM-DD) is required.' };
    }
    const todayStr = new Date().toISOString().split('T')[0];
    if (dueStr < todayStr) {
      throw { status: 400, message: 'Due date cannot be in the past.' };
    }

    const notify = body?.notify !== false;
    const ayInfo = await this.evaluateBulkChallanCandidates({
      scope: body?.scope,
      hostelId: body?.hostelId,
      residentIds: body?.residentIds,
    });

    if (isNaN(ayInfo.amount) || ayInfo.amount <= 0) {
      throw { status: 400, message: 'Annual Resident Fee setting must be greater than zero.' };
    }

    const ayCompact = ayInfo.academicYear.replace(/[^0-9]/g, '') || '2026';
    const dueAt = new Date(`${dueStr}T23:59:59+05:00`);
    const now = new Date();
    let assignedCount = 0;
    const failed: Array<{ id: number; reason: string }> = [];

    await AppDataSource.transaction(async (manager) => {
      const chRepo = manager.getRepository(Challan);
      const nRepo = manager.getRepository(Notification);
      const auditRepo = manager.getRepository(AuditLog);

      const BATCH = 200;
      const insertedForNotif: Array<{ userId: number; challanNumber: string }> = [];

      for (let i = 0; i < ayInfo.willAssign.length; i += BATCH) {
        const slice = ayInfo.willAssign.slice(i, i + BATCH);
        const rows = slice.map((c) => {
          const uniq = crypto.randomBytes(3).toString('hex').toUpperCase();
          const challanNumber = `ANN-${ayCompact}-${c.residentId}-${uniq}`;
          if (c.userId) {
            insertedForNotif.push({ userId: c.userId, challanNumber });
          }
          return {
            feeId: null,
            residentId: c.residentId,
            studentId: c.studentId,
            type: 'AnnualResidentFee' as const,
            academicYearId: ayInfo.academicYearId,
            academicYear: ayInfo.academicYear,
            challanNumber,
            amount: ayInfo.amount,
            status: 'Issued',
            issuedAt: now,
            dueDate: dueStr,
            dueAt,
          };
        });

        const insRes = await chRepo
          .createQueryBuilder()
          .insert()
          .into(Challan)
          .values(rows)
          .orIgnore()
          .execute();
        assignedCount += Number((insRes.raw as any)?.affectedRows ?? rows.length);
      }

      if (notify && insertedForNotif.length > 0 && assignedCount > 0) {
        for (let i = 0; i < insertedForNotif.length; i += BATCH) {
          const nSlice = insertedForNotif.slice(i, i + BATCH).map((item) => ({
            userId: item.userId,
            title: 'Annual Hostel Fee Challan Assigned',
            message: `Your annual hostel fee challan (${item.challanNumber}) for ${ayInfo.academicYear} of PKR ${ayInfo.amount.toLocaleString()} has been issued. Due date: ${dueStr}.`,
            type: 'Challan',
            isRead: false,
            link: '/student/challans',
          }));
          await nRepo.createQueryBuilder().insert().into(Notification).values(nSlice).execute();
        }
      }

      await auditRepo.save(
        auditRepo.create({
          tableName: 'Challans',
          recordId: `bulk-${ayInfo.academicYear}`,
          action: 'INSERT',
          newValues: {
            action: 'BULK_ASSIGN_ANNUAL_CHALLANS',
            scope: body?.scope || 'all',
            academicYear: ayInfo.academicYear,
            amount: ayInfo.amount,
            dueDate: dueStr,
            assignedCount,
            skippedCount: ayInfo.skipped.length,
            notify,
          },
          performedByUserId: actor.userId,
          ipAddress: actor.ipAddress || null,
        })
      );
    });

    return {
      assigned: assignedCount,
      skipped: ayInfo.skipped,
      failed,
    };
  }

  /** POST /api/admin/challans/:id/verify */
  async verifyChallan(
    challanId: number,
    body: { transactionReference?: string; paymentDate?: string; notes?: string },
    actor: AdminActor
  ) {
    const challan = await this.challanRepo.findOne({ where: { challanId } });
    if (!challan) {
      throw { status: 404, message: 'Challan not found' };
    }
    if (challan.status === 'Verified') {
      throw { status: 400, message: 'This challan is already verified.' };
    }
    if (challan.status === 'Rejected' || challan.status === 'Expired') {
      throw { status: 400, message: `Cannot verify a challan with status "${challan.status}".` };
    }

    const amount = Number(challan.amount ?? 0);
    const verification = await this.paymentVerifier.verify({
      challanId,
      amount,
      transactionReference: body.transactionReference || '',
      paymentDate: body.paymentDate ? new Date(body.paymentDate) : new Date(),
      notes: body.notes || null,
      verifiedByUserId: actor.userId,
    });

    const oldStatus = challan.status;
    challan.status = 'Verified';
    challan.paymentMethod = verification.paymentMethod;
    challan.transactionReference = verification.transactionReference;
    challan.gatewayPayload = verification.gatewayPayload;
    challan.paymentDate = body.paymentDate ? new Date(body.paymentDate) : new Date();
    challan.notes = body.notes?.trim() || null;
    challan.verifiedBy = verification.verifiedBy;
    challan.verifiedAt = verification.verifiedAt;
    await this.challanRepo.save(challan);

    if (challan.feeId) {
      await this.feeRepo.update(
        { feeId: challan.feeId },
        { status: 'Verified', verifiedBy: verification.verifiedBy, verifiedAt: verification.verifiedAt }
      );
    }

    // Record payment row if unique TransactionRef does not exist yet
    const paymentRepo = AppDataSource.getRepository(Payment);
    const existingPayment = await paymentRepo.findOne({ where: { transactionRef: verification.transactionReference } });
    if (!existingPayment) {
      await paymentRepo.save(
        paymentRepo.create({
          challanId: challan.challanId,
          amount,
          transactionRef: verification.transactionReference,
          paymentMethod: verification.paymentMethod,
          paidAt: challan.paymentDate,
        })
      );
    }

    if (challan.residentId) {
      const resident = await this.residentRepo.findOne({
        where: { residentId: challan.residentId },
        relations: ['allocation', 'allocation.student'],
      });
      await this.createNotification(
        resident?.allocation?.student?.userId,
        'Challan Payment Verified',
        `Your hostel fee challan (${challan.challanNumber}) payment (Ref: ${verification.transactionReference}) has been verified.`,
        '/student/challans'
      );
    }

    await this.writeAuditLog(
      'Challans',
      challan.challanId,
      'UPDATE',
      { status: oldStatus },
      { status: 'Verified', paymentMethod: verification.paymentMethod, transactionReference: verification.transactionReference },
      actor
    );

    return {
      message: 'Challan verified successfully.',
      challanId: challan.challanId,
      status: challan.status,
      paymentMethod: challan.paymentMethod,
      transactionReference: challan.transactionReference,
      verifiedAt: challan.verifiedAt,
    };
  }

  /** POST /api/admin/challans/:id/reject */
  async rejectChallan(challanId: number, body: { reason?: string }, actor: AdminActor) {
    const reason = (body.reason || '').trim();
    if (!reason) {
      throw { status: 400, message: 'Rejection reason is required.' };
    }

    const challan = await this.challanRepo.findOne({ where: { challanId } });
    if (!challan) {
      throw { status: 404, message: 'Challan not found' };
    }
    if (challan.status === 'Verified') {
      throw { status: 400, message: 'Cannot reject a challan that is already verified.' };
    }
    if (challan.status === 'Rejected') {
      throw { status: 400, message: 'Challan is already rejected.' };
    }

    const oldStatus = challan.status;
    challan.status = 'Rejected';
    challan.rejectionReason = reason;
    challan.verifiedBy = actor.userId;
    challan.verifiedAt = new Date();
    await this.challanRepo.save(challan);

    if (challan.residentId) {
      const resident = await this.residentRepo.findOne({
        where: { residentId: challan.residentId },
        relations: ['allocation', 'allocation.student'],
      });
      await this.createNotification(
        resident?.allocation?.student?.userId,
        'Challan Payment Rejected',
        `Your hostel fee challan (${challan.challanNumber}) payment was rejected. Reason: ${reason}`,
        '/student/challans'
      );
    }

    await this.writeAuditLog(
      'Challans',
      challan.challanId,
      'UPDATE',
      { status: oldStatus },
      { status: 'Rejected', rejectionReason: reason },
      actor
    );

    return {
      message: 'Challan payment rejected.',
      challanId: challan.challanId,
      status: challan.status,
      rejectionReason: reason,
    };
  }

  // ── Applications ─────────────────────────────────────────────────────────────
  /**
   * Shared query for the Applications list AND the dashboard counters.
   * status=pending -> every status except AllocationComplete.
   */
  private buildApplicationsQuery(filter: { status?: string; search?: string } = {}) {
    const qb = this.appRepo
      .createQueryBuilder('app')
      .leftJoinAndSelect('app.student', 'student')
      .leftJoinAndSelect('student.user', 'user')
      .leftJoinAndSelect('student.district', 'district')
      .leftJoinAndSelect('student.universityRecord', 'univRecord')
      .leftJoinAndSelect('univRecord.department', 'dept')
      .leftJoinAndSelect('app.preferences', 'pref')
      .leftJoinAndSelect('pref.hostel', 'hostel')
      .orderBy('app.applicationId', 'ASC');

    const status = (filter.status || '').trim();
    if (status.toLowerCase() === 'pending') {
      qb.andWhere('(app.status IS NULL OR app.status NOT IN (:...doneStatuses))', {
        doneStatuses: COMPLETED_APPLICATION_STATUSES,
      });
    } else if (status && status !== 'All' && status !== 'All Statuses' && status.toLowerCase() !== 'all') {
      qb.andWhere('app.status = :status', { status });
    }

    if (filter.search) {
      const term = `%${filter.search.trim()}%`;
      qb.andWhere(
        '(student.cnic LIKE :term OR student.registrationNumber LIKE :term OR CONCAT(user.firstName, " ", user.lastName) LIKE :term)',
        { term }
      );
    }

    return qb;
  }

  async getApplications(filter: { status?: string; search?: string } = {}) {
    const apps = await this.buildApplicationsQuery(filter).getMany();
    const metaMap = await this.getStudentMetaMap(apps.map((a) => a.studentId));

    return apps.map((app) => {
      const primaryPref = app.preferences?.find((p) => p.preferenceOrder === 1) || app.preferences?.[0];
      const roll = app.student?.registrationNumber || '';
      const batch = roll.includes('/') ? roll.split('/')[0] : (roll.includes('-') ? roll.split('-')[1] : '2021');
      const meta = metaMap.get(app.studentId);

      const statusMeta = getStatusMeta(app.status);
      return {
        applicationId: app.applicationId,
        id: app.applicationId,
        studentId: app.studentId,
        cnic: app.student?.cnic || '',
        name: `${app.student?.user?.firstName || ''} ${app.student?.user?.lastName || ''}`.trim() || 'Student',
        rollNo: roll,
        rollNumber: roll,
        department: app.student?.universityRecord?.department?.name || 'Computer Science',
        province: 'Sindh',
        district: app.student?.district?.name || 'Hyderabad',
        batch: batch || '2021',
        status: app.status,
        statusLabel: statusMeta.label,
        badgeColor: statusMeta.badgeColor,
        hostelId: primaryPref?.hostelId || 1,
        hostelName: primaryPref?.hostel?.name || '',
        preferenceOrder: primaryPref?.preferenceOrder || 1,
        submittedAt: app.submittedAt,
        createdAt: app.createdAt,
        hasPhoto: meta?.hasPhoto ?? false,
        photoVersion: meta?.photoVersion ?? null,
      };
    });
  }

  /** GET /api/admin/applications/:id/details */
  async getApplicationDetails(applicationId: number) {
    const app = await this.appRepo
      .createQueryBuilder('app')
      .leftJoinAndSelect('app.student', 'student')
      .leftJoinAndSelect('student.user', 'user')
      .leftJoinAndSelect('student.district', 'district')
      .leftJoinAndSelect('student.universityRecord', 'univRecord')
      .leftJoinAndSelect('univRecord.department', 'dept')
      .leftJoinAndSelect('univRecord.program', 'prog')
      .leftJoinAndSelect('app.preferences', 'pref')
      .leftJoinAndSelect('pref.hostel', 'hostel')
      .where('app.applicationId = :applicationId', { applicationId })
      .getOne();

    if (!app) {
      throw { status: 404, message: 'Application not found' };
    }

    const [fee, history, settings, evalAll] = await Promise.all([
      this.feeRepo.findOne({ where: { applicationId } }),
      this.historyRepo.find({ where: { applicationId }, order: { createdAt: 'DESC' } }),
      this.getOrCreateSettings(),
      EligibilityService.evaluateAllHostels(app.studentId),
    ]);

    const sGender = (app.student?.gender || '').trim().toLowerCase();
    const eligibleHostels = (evalAll.hostels || [])
      .filter((h: any) => (h.gender || '').trim().toLowerCase() === sGender)
      .map((h: any) => ({
        hostelId: h.hostelId,
        hostelName: h.name,
        eligible: Boolean(h.eligible),
        reason: h.eligible ? 'Eligible' : (h.reasons?.[0] || h.eligibilityReason || 'Not eligible'),
      }));

    const preferences = (app.preferences || [])
      .slice()
      .sort((a, b) => a.preferenceOrder - b.preferenceOrder)
      .map((p) => ({
        preferenceOrder: p.preferenceOrder,
        hostelId: p.hostelId,
        hostelName: p.hostel?.name || `Hostel #${p.hostelId}`,
        gender: p.hostel?.gender || '',
      }));

    let eligibilityResult = 'Pending Review';
    if (
      app.status === ApplicationStatus.UnderProcess ||
      app.status === ApplicationStatus.RoomAllocatedFeePending ||
      app.status === ApplicationStatus.FinalFeeVerificationPending ||
      app.status === ApplicationStatus.ResidentActive
    ) {
      eligibilityResult = 'Eligible';
    } else if (app.status === ApplicationStatus.DocumentRejected || app.status === ApplicationStatus.AllocationExpired) {
      eligibilityResult = getStatusMeta(app.status).label;
    }

    const appStatusMeta = getStatusMeta(app.status);
    return {
      applicationId: app.applicationId,
      status: app.status,
      statusLabel: appStatusMeta.label,
      badgeColor: appStatusMeta.badgeColor,
      adminRemarks: app.adminRemarks || null,
      submittedAt: app.submittedAt,
      confirmedAt: app.confirmedAt,
      createdAt: app.createdAt,
      student: {
        studentId: app.student?.studentId ?? null,
        name: `${app.student?.user?.firstName || ''} ${app.student?.user?.lastName || ''}`.trim() || 'Student',
        cnic: app.student?.cnic || '',
        rollNumber: app.student?.registrationNumber || '',
        gender: app.student?.gender || '',
        email: app.student?.user?.email || null,
        phoneNumber: app.student?.user?.phoneNumber || null,
        department: app.student?.universityRecord?.department?.name || '—',
        program: app.student?.universityRecord?.program?.name || '—',
        semester: app.student?.universityRecord?.semester ?? null,
        cgpa: app.student?.universityRecord?.cgpa !== undefined ? Number(app.student.universityRecord.cgpa) : null,
        cpn: app.student?.universityRecord?.cpn !== null && app.student?.universityRecord?.cpn !== undefined ? Number(app.student.universityRecord.cpn) : null,
        district: app.student?.district?.name || '—',
        province: app.student?.district?.province || 'Sindh',
      },
      preferences,
      eligibleHostels,
      allocation: await (async () => {
        const activeAlloc = await AppDataSource.getRepository(Allocation).findOne({
          where: { applicationId: app.applicationId, isActive: true, isDeleted: false },
          relations: ['bed', 'bed.room', 'bed.room.floor', 'bed.room.floor.block', 'bed.room.floor.block.hostel'],
        });
        if (!activeAlloc) return null;
        const finalCh = await this.challanRepo.findOne({
          where: { applicationId: app.applicationId, type: 'FinalAllocationFee' },
        });
        return {
          allocationId: activeAlloc.allocationId,
          status: activeAlloc.status,
          isManual: Boolean(activeAlloc.isManual),
          quotaOverride: Boolean(activeAlloc.quotaOverride),
          manualReason: activeAlloc.manualReason || null,
          hostelName: activeAlloc.bed?.room?.floor?.block?.hostel?.name || null,
          blockName: activeAlloc.bed?.room?.floor?.block?.blockName || null,
          roomNumber: activeAlloc.bed?.room?.roomNumber || null,
          bedLabel: activeAlloc.bed?.bedLabel || null,
          canRemoveAssignment: !finalCh || finalCh.status !== 'Verified',
        };
      })(),
      processingFee: fee
        ? {
            feeId: fee.feeId,
            amount: Number(fee.amount),
            status: fee.status,
            dueDate: fee.dueDate,
            verifiedBy: fee.verifiedBy,
            verifiedAt: fee.verifiedAt,
          }
        : {
            feeId: null,
            amount: Number(settings.processingFee ?? 100),
            status: 'Not Paid',
            dueDate: null,
            verifiedBy: null,
            verifiedAt: null,
          },
      eligibilityResult,
      documents: app.student?.studentId
        ? (
            await AppDataSource.getRepository(StudentDocument).find({
              where: { studentId: app.student.studentId },
              order: { type: 'ASC' },
            })
          ).map((doc) => ({
            documentId: doc.documentId,
            type: doc.type,
            originalName: doc.originalName,
            mimeType: doc.mimeType,
            reviewStatus: doc.reviewStatus,
            reviewNote: doc.reviewNote,
            reviewedAt: doc.reviewedAt,
          }))
        : [],
      history: history.map((h) => ({
        historyId: h.historyId,
        adminUserId: h.adminUserId,
        adminName: h.adminName || 'Admin',
        oldStatus: h.oldStatus,
        newStatus: h.newStatus,
        reason: h.reason,
        createdAt: h.createdAt,
      })),
    };
  }

  /** POST /api/admin/applications/:id/documents/:type/review */
  async reviewApplicationDocument(
    applicationId: number,
    docType: StudentDocumentType,
    body: { decision?: 'Accepted' | 'Rejected'; reason?: string },
    actor: AdminActor
  ) {
    const decision = body.decision;
    if (decision !== 'Accepted' && decision !== 'Rejected') {
      throw { status: 400, message: 'Decision must be Accepted or Rejected.' };
    }
    const reason = (body.reason || '').trim();
    if (decision === 'Rejected' && !reason) {
      throw { status: 400, message: 'Reason is required when rejecting a document.' };
    }

    const app = await this.appRepo.findOne({ where: { applicationId } });
    if (!app) {
      throw { status: 404, message: 'Application not found.' };
    }
    if (
      app.status !== ApplicationStatus.UnderProcess &&
      app.status !== ApplicationStatus.DocumentRejected
    ) {
      throw {
        status: 400,
        message: 'Document review is only allowed while application is Under Process or Document Rejected.',
      };
    }

    const docRepo = AppDataSource.getRepository(StudentDocument);
    const doc = await docRepo.findOne({ where: { studentId: app.studentId, type: docType } });
    if (!doc) {
      throw { status: 404, message: `Document "${docType}" has not been uploaded by this student.` };
    }

    const adminName = await this.getActorDisplayName(actor);
    const now = new Date();

    await AppDataSource.transaction(async (manager) => {
      const dRepo = manager.getRepository(StudentDocument);
      const auditRepo = manager.getRepository(AuditLog);
      const prevStatus = doc.reviewStatus;

      doc.reviewStatus = decision;
      doc.reviewNote = decision === 'Rejected' ? reason : null;
      doc.reviewedBy = actor.userId;
      doc.reviewedAt = now;
      await dRepo.save(doc);

      if (decision === 'Rejected' && app.status !== ApplicationStatus.DocumentRejected) {
        await transition(
          applicationId,
          ApplicationStatus.DocumentRejected,
          { userId: actor.userId, role: 'Admin', name: adminName, ipAddress: actor.ipAddress },
          `Document "${docType}" rejected: ${reason}`,
          manager
        );
      }

      await auditRepo.save(
        auditRepo.create({
          tableName: 'student_documents',
          recordId: String(doc.documentId),
          action: 'UPDATE',
          oldValues: { reviewStatus: prevStatus },
          newValues: { reviewStatus: decision, reason: reason || null, applicationId },
          performedByUserId: actor.userId,
          ipAddress: actor.ipAddress || null,
        })
      );
    });

    return this.getApplicationDetails(applicationId);
  }

  /** POST /api/admin/applications/:id/verify-fee */
  async verifyApplicationFee(applicationId: number, actor: AdminActor) {
    const adminName = await this.getActorDisplayName(actor);
    const result = await ChallanPaymentWorkflow.verifyApplicationProcessingFee(applicationId, {
      userId: actor.userId,
      name: adminName,
      ipAddress: actor.ipAddress,
    });
    if (result.alreadyVerified) {
      throw { status: 400, message: 'Processing fee has already been verified.' };
    }
    return this.getApplicationDetails(applicationId);
  }

  /** PUT /api/admin/applications/:id/status */
  async updateApplicationStatus(
    applicationId: number,
    body: { status?: string; reason?: string },
    actor: AdminActor
  ) {
    const newStatus = (body.status || '').trim() as ApplicationStatus;
    const reason = (body.reason || '').trim();

    if (!newStatus) {
      throw { status: 400, message: 'Target status is required.' };
    }

    if (
      (newStatus === ApplicationStatus.DocumentRejected ||
        newStatus === ApplicationStatus.Waitlisted ||
        newStatus === ApplicationStatus.AllocationExpired) &&
      !reason
    ) {
      throw { status: 400, message: `A reason is required when marking an application as ${getStatusMeta(newStatus).label}.` };
    }

    const adminName = await this.getActorDisplayName(actor);
    await transition(
      applicationId,
      newStatus,
      {
        userId: actor.userId,
        role: 'Admin',
        name: adminName,
        ipAddress: actor.ipAddress,
      },
      reason || undefined
    );

    return this.getApplicationDetails(applicationId);
  }

  /** POST /api/admin/applications/:id/remarks */
  async addApplicationRemark(applicationId: number, remark: string, actor: AdminActor) {
    const clean = (remark || '').trim();
    if (!clean) {
      throw { status: 400, message: 'Remark text is required.' };
    }

    const app = await this.appRepo.findOne({ where: { applicationId }, relations: ['student'] });
    if (!app) {
      throw { status: 404, message: 'Application not found' };
    }

    const adminName = await this.getActorDisplayName(actor);
    const stamp = new Date().toISOString().split('T')[0];
    const line = `[${stamp} - ${adminName}] ${clean}`;
    app.adminRemarks = app.adminRemarks ? `${app.adminRemarks}\n${line}` : line;
    await this.appRepo.save(app);

    await this.historyRepo.save(
      this.historyRepo.create({
        applicationId,
        adminUserId: actor.userId,
        adminName,
        oldStatus: app.status,
        newStatus: app.status,
        reason: `Remark: ${clean}`,
      })
    );

    await this.writeAuditLog(
      'Applications',
      applicationId,
      'UPDATE',
      null,
      { adminRemark: clean },
      actor
    );

    return this.getApplicationDetails(applicationId);
  }

  // ── Rooms (shared occupancy logic) ──────────────────────────────────────────
  /**
   * SINGLE source of truth for occupancy (used by dashboard, hostels summary, rooms list, room detail).
   *  - Only non-deleted rooms and non-deleted beds are considered.
   *  - A bed is "under maintenance" when the bed OR its room is inactive; such beds are excluded
   *    from both the usable-bed count and the occupied count.
   *  - A bed is occupied when it has an active (isActive=1, isDeleted=0) allocation.
   *  - vacantBeds = usableBeds - occupiedBeds.
   * All joins are LEFT JOINs so a room never disappears because a floor/block/hostel/bed is missing.
   */
  private async getRoomOccupancy(filter: { hostelId?: number; roomId?: number } = {}): Promise<RoomOccupancyRow[]> {
    const qb = this.roomRepo
      .createQueryBuilder('room')
      .leftJoin('room.floor', 'floor')
      .leftJoin('floor.block', 'block')
      .leftJoin('block.hostel', 'hostel')
      .leftJoin('room.beds', 'bed', 'bed.isDeleted = :bedDeleted', { bedDeleted: false })
      .leftJoin('bed.allocations', 'alloc', 'alloc.isActive = :allocActive AND alloc.isDeleted = :allocDeleted', {
        allocActive: true,
        allocDeleted: false,
      })
      .select('room.roomId', 'roomId')
      .addSelect('room.roomNumber', 'roomNumber')
      .addSelect('room.roomType', 'roomType')
      .addSelect('room.isActive', 'roomActive')
      .addSelect('floor.floorId', 'floorId')
      .addSelect('floor.floorNumber', 'floorNumber')
      .addSelect('block.blockId', 'blockId')
      .addSelect('block.blockName', 'blockName')
      .addSelect('hostel.hostelId', 'hostelId')
      .addSelect('hostel.name', 'hostelName')
      .addSelect('hostel.gender', 'hostelGender')
      .addSelect('COUNT(DISTINCT bed.bedId)', 'totalBeds')
      .addSelect('COUNT(DISTINCT CASE WHEN bed.isActive = 0 OR room.isActive = 0 THEN bed.bedId END)', 'maintenanceBeds')
      .addSelect(
        "COUNT(DISTINCT CASE WHEN (alloc.allocationId IS NOT NULL OR bed.status IN ('Occupied', 'Reserved')) AND bed.isActive = 1 AND room.isActive = 1 THEN bed.bedId END)",
        'occupiedBeds'
      )
      .where('room.isDeleted = :roomDeleted', { roomDeleted: false })
      .groupBy('room.roomId')
      .addGroupBy('room.roomNumber')
      .addGroupBy('room.roomType')
      .addGroupBy('room.isActive')
      .addGroupBy('floor.floorId')
      .addGroupBy('floor.floorNumber')
      .addGroupBy('block.blockId')
      .addGroupBy('block.blockName')
      .addGroupBy('hostel.hostelId')
      .addGroupBy('hostel.name')
      .addGroupBy('hostel.gender');

    if (filter.hostelId) {
      qb.andWhere('block.hostelId = :hostelId', { hostelId: filter.hostelId });
    }
    if (filter.roomId) {
      qb.andWhere('room.roomId = :roomId', { roomId: filter.roomId });
    }

    const rows = await qb.getRawMany();

    return rows.map((r) => {
      const capacity = toNum(r.totalBeds);
      const maintenanceBeds = toNum(r.maintenanceBeds);
      const occupiedCount = toNum(r.occupiedBeds);
      const usableBeds = Math.max(0, capacity - maintenanceBeds);
      const vacantBeds = Math.max(0, usableBeds - occupiedCount);
      const roomActive = toBool(r.roomActive);

      let status: RoomStatus;
      if (!roomActive || (capacity > 0 && usableBeds === 0)) status = 'Maintenance';
      else if (occupiedCount === 0) status = 'Vacant';
      else if (occupiedCount >= usableBeds) status = 'Full';
      else status = 'Partial';

      return {
        roomId: toNum(r.roomId),
        roomNumber: r.roomNumber,
        roomType: r.roomType,
        hostelId: r.hostelId !== null && r.hostelId !== undefined ? toNum(r.hostelId) : null,
        hostelName: r.hostelName || '',
        hostelGender: r.hostelGender || '',
        blockId: r.blockId !== null && r.blockId !== undefined ? toNum(r.blockId) : null,
        block: r.blockName || '',
        floorId: r.floorId !== null && r.floorId !== undefined ? toNum(r.floorId) : null,
        floor: r.floorNumber !== null && r.floorNumber !== undefined ? toNum(r.floorNumber) : null,
        capacity,
        maintenanceBeds,
        usableBeds,
        occupiedCount,
        vacantBeds,
        isUnderMaintenance: status === 'Maintenance',
        status,
      };
    });
  }

  /** GET /admin/rooms/hostels — per-hostel bed/occupancy summary. Hostels with no rooms are still listed. */
  async getRoomHostelSummary() {
    const hostels = await this.hostelRepo
      .createQueryBuilder('hostel')
      .where('hostel.isDeleted = :del', { del: false })
      .orderBy('hostel.name', 'ASC')
      .getMany();

    const rooms = await this.getRoomOccupancy();

    return hostels.map((h) => {
      const hostelRooms = rooms.filter((r) => r.hostelId === h.hostelId);
      const totalBeds = hostelRooms.reduce((s, r) => s + r.usableBeds, 0);
      const occupiedBeds = hostelRooms.reduce((s, r) => s + r.occupiedCount, 0);
      const maintenanceBeds = hostelRooms.reduce((s, r) => s + r.maintenanceBeds, 0);
      return {
        hostelId: h.hostelId,
        name: h.name,
        gender: h.gender,
        isActive: h.isActive,
        totalRooms: hostelRooms.length,
        totalBeds,
        occupiedBeds,
        vacantBeds: Math.max(0, totalBeds - occupiedBeds),
        maintenanceBeds,
        vacantRooms: hostelRooms.filter((r) => r.status === 'Vacant').length,
        partialRooms: hostelRooms.filter((r) => r.status === 'Partial').length,
        fullRooms: hostelRooms.filter((r) => r.status === 'Full').length,
        maintenanceRooms: hostelRooms.filter((r) => r.status === 'Maintenance').length,
      };
    });
  }

  /** GET /admin/rooms?hostelId=&status=&block=&floor=&search= */
  async getRooms(
    filter: { hostelId?: number; status?: string; block?: string; floor?: string | number; search?: string } = {}
  ) {
    let rooms = await this.getRoomOccupancy({ hostelId: filter.hostelId });

    const status = (filter.status || '').trim().toLowerCase();
    if (status && status !== 'all') {
      const map: Record<string, RoomStatus> = {
        vacant: 'Vacant',
        partial: 'Partial',
        'partially occupied': 'Partial',
        partially_occupied: 'Partial',
        full: 'Full',
        maintenance: 'Maintenance',
      };
      const wanted = map[status];
      rooms = wanted ? rooms.filter((r) => r.status === wanted) : [];
    }
    if (filter.block && filter.block !== 'all') {
      rooms = rooms.filter((r) => r.block === filter.block);
    }
    if (filter.floor !== undefined && filter.floor !== null && filter.floor !== '' && filter.floor !== 'all') {
      const floorNum = Number(filter.floor);
      rooms = rooms.filter((r) => r.floor === floorNum);
    }
    if (filter.search && filter.search.trim()) {
      const term = filter.search.trim().toLowerCase();
      rooms = rooms.filter((r) => String(r.roomNumber || '').toLowerCase().includes(term));
    }

    rooms.sort((a, b) => naturalCompare(a.hostelName, b.hostelName) || naturalCompare(a.roomNumber, b.roomNumber));

    // Backwards-compatible aliases used by older UI code (number / totalBeds)
    return rooms.map((r) => ({ ...r, number: r.roomNumber, totalBeds: r.capacity }));
  }

  /** GET /admin/rooms/:roomId — room summary + every bed with its occupant (or null). */
  async getRoomDetail(roomId: number) {
    const [summary] = await this.getRoomOccupancy({ roomId });
    if (!summary) {
      throw { status: 404, message: 'Room not found' };
    }

    const room = await this.roomRepo.findOne({ where: { roomId } });
    const roomActive = room ? room.isActive : true;

    const beds = await this.bedRepo
      .createQueryBuilder('bed')
      .leftJoinAndSelect('bed.allocations', 'alloc', 'alloc.isActive = :allocActive AND alloc.isDeleted = :allocDeleted', {
        allocActive: true,
        allocDeleted: false,
      })
      .leftJoinAndSelect('alloc.resident', 'resident')
      .leftJoinAndSelect('alloc.student', 'student')
      .leftJoinAndSelect('student.user', 'user')
      .leftJoinAndSelect('student.universityRecord', 'univRecord')
      .leftJoinAndSelect('univRecord.department', 'dept')
      .where('bed.roomId = :roomId', { roomId })
      .andWhere('bed.isDeleted = :bedDeleted', { bedDeleted: false })
      .getMany();

    beds.sort((a, b) => naturalCompare(a.bedLabel, b.bedLabel));
    const occMeta = await this.getStudentMetaMap(
      beds.map((b) => (b.allocations || [])[0]?.studentId).filter((id): id is number => !!id)
    );

    return {
      ...summary,
      number: summary.roomNumber,
      totalBeds: summary.capacity,
      beds: beds.map((b) => {
        const alloc = (b.allocations || [])[0];
        const underMaintenance = !b.isActive || !roomActive;
        let status: 'Available' | 'Occupied' | 'Reserved' | 'Maintenance';
        if (underMaintenance) status = 'Maintenance';
        else if (alloc && alloc.resident && alloc.resident.isCurrentResident) status = 'Occupied';
        else if (alloc) status = 'Reserved'; // active allocation but not (yet) checked in
        else status = 'Available';

        const s = alloc?.student;
        const meta = alloc?.studentId ? occMeta.get(alloc.studentId) : undefined;
        return {
          bedId: b.bedId,
          bedLabel: b.bedLabel,
          status,
          isOccupied: !underMaintenance && !!alloc,
          occupant: alloc
            ? {
                studentId: alloc.studentId,
                name: `${s?.user?.firstName || ''} ${s?.user?.lastName || ''}`.trim(),
                rollNumber: s?.registrationNumber || '',
                department: s?.universityRecord?.department?.name || '',
                allocationId: alloc.allocationId,
                residentId: alloc.resident?.residentId ?? null,
                checkInDate: alloc.resident?.checkInDate ?? null,
                isManual: Boolean(alloc.isManual),
                hasPhoto: meta?.hasPhoto ?? false,
                photoVersion: meta?.photoVersion ?? null,
              }
            : null,
        };
      }),
    };
  }

  // ── Student full profile ────────────────────────────────────────────────────
  /** GET /admin/students/:studentId/details */
  async getStudentDetails(studentId: number) {
    const s = await this.studentRepo
      .createQueryBuilder('student')
      .leftJoinAndSelect('student.user', 'user')
      .leftJoinAndSelect('student.district', 'district')
      .leftJoinAndSelect('student.profile', 'profile')
      .leftJoinAndSelect('student.universityRecord', 'univRecord')
      .leftJoinAndSelect('univRecord.department', 'dept')
      .leftJoinAndSelect('univRecord.program', 'prog')
      .leftJoinAndSelect('student.allocations', 'alloc', 'alloc.isActive = :allocActive AND alloc.isDeleted = :allocDeleted', {
        allocActive: true,
        allocDeleted: false,
      })
      .leftJoinAndSelect('alloc.resident', 'resident')
      .leftJoinAndSelect('alloc.bed', 'bed')
      .leftJoinAndSelect('bed.room', 'room')
      .leftJoinAndSelect('room.floor', 'floor')
      .leftJoinAndSelect('floor.block', 'block')
      .leftJoinAndSelect('block.hostel', 'hostel')
      .where('student.studentId = :studentId', { studentId })
      .getOne();

    if (!s) {
      throw { status: 404, message: 'Student not found' };
    }

    const alloc = (s.allocations || [])[0];
    const resident = alloc?.resident;
    const rec = s.universityRecord;

    const [verifiedRec, formRow, docs, apps, activeYear] = await Promise.all([
      universityVerificationService.findByCnicOrRoll(s.cnic, s.registrationNumber),
      this.hostelFormRepo.findOne({ where: { studentId } }),
      this.studentDocRepo.find({ where: { studentId } }),
      this.appRepo
        .createQueryBuilder('app')
        .leftJoinAndSelect('app.preferences', 'pref')
        .leftJoinAndSelect('pref.hostel', 'hostel')
        .where('app.studentId = :studentId', { studentId })
        .orderBy('app.createdAt', 'DESC')
        .getMany(),
      this.getActiveAcademicYear(),
    ]);

    let latestChallan: Challan | null = null;
    if (resident?.residentId) {
      latestChallan = await this.challanRepo.findOne({
        where: { residentId: resident.residentId, academicYearId: activeYear.academicYearId },
      });
    }

    const semester = verifiedRec?.currentSemester ?? rec?.semester ?? 1;
    const academicYear = verifiedRec?.academicYear || '2025-2026';
    const applicantType = deriveApplicantType(semester, academicYear, !!resident?.isCurrentResident);

    const docMap = new Map<StudentDocumentType, StudentDocument>();
    for (const d of docs) docMap.set(d.type, d);

    const docLabels: Record<StudentDocumentType, string> = {
      Photo: 'Applicant Photograph (white background)',
      CnicFront: 'Applicant CNIC - Front',
      CnicBack: 'Applicant CNIC - Back',
      AdmissionChallan: 'Admission Challan',
      StudentIdCard: 'Student Identity Card',
    };

    const reqTypes = getRequiredDocumentTypes(applicantType);
    const documents = reqTypes.map((type) => {
      const doc = docMap.get(type);
      return {
        type,
        label: docLabels[type],
        required: true,
        uploaded: !!doc,
        originalName: doc?.originalName || null,
        mimeType: doc?.mimeType || null,
        sizeBytes: doc?.sizeBytes ?? null,
        hasThumbnail: doc?.hasThumbnail ?? false,
        uploadedAt: doc?.uploadedAt || null,
        version: doc ? new Date(doc.updatedAt).getTime() : null,
      };
    });

    const photoDoc = docMap.get('Photo');
    const documentsUploaded = documents.filter((d) => d.uploaded).length;

    let residencyStatus = 'Not Allocated';
    if (alloc && resident) residencyStatus = resident.isCurrentResident ? 'Active Resident' : 'Checked Out';
    else if (alloc) residencyStatus = 'Allocated (Not Checked In)';

    const fullName = verifiedRec?.fullName || `${s.user?.firstName || ''} ${s.user?.lastName || ''}`.trim();

    return {
      studentId: s.studentId,
      name: fullName,
      fullName,
      cnic: formatCnic(verifiedRec?.cnic || s.cnic) || s.cnic,
      rollNumber: verifiedRec?.rollNumber || s.registrationNumber,
      gender: verifiedRec?.gender || s.gender,
      dateOfBirth: verifiedRec?.dateOfBirth || s.dateOfBirth,
      email: s.user?.email || null,
      phoneNumber: s.user?.phoneNumber || null,
      registrationDate: s.user?.createdAt || s.createdAt,
      accountStatus: s.user?.isActive !== false ? 'Active' : 'Inactive',
      department: verifiedRec?.department || rec?.department?.name || null,
      academicProgram: verifiedRec?.academicProgram || rec?.program?.name || null,
      program: verifiedRec?.academicProgram || rec?.program?.name || null,
      semester,
      currentSemester: semester,
      academicYear,
      admissionCategory: verifiedRec?.admissionCategory || 'Merit',
      cgpa: verifiedRec?.cgpa ?? (rec?.cgpa !== undefined && rec?.cgpa !== null ? Number(rec.cgpa) : null),
      cpn: verifiedRec?.cpn ?? (rec?.cpn !== null && rec?.cpn !== undefined ? Number(rec.cpn) : null),
      district: verifiedRec?.district || s.district?.name || null,
      province: verifiedRec?.province || s.district?.province || null,
      applicantType,
      hasPhoto: !!photoDoc,
      photoVersion: photoDoc ? new Date(photoDoc.updatedAt).getTime() : null,
      formStatus: formRow?.status || 'Not Started',
      documentsUploaded,
      documentsRequired: reqTypes.length,
      hostelForm: formRow
        ? {
            formId: formRow.formId,
            applicantType: formRow.applicantType,
            fatherName: formRow.fatherName,
            surname: formRow.surname,
            passportNo: formRow.passportNo,
            visaValidUpto: formRow.visaValidUpto,
            dateOfBirth: formRow.dateOfBirth,
            religion: formRow.religion,
            nationality: formRow.nationality,
            candidateContactNo: formRow.candidateContactNo,
            guardianName: formRow.guardianName,
            guardianProfession: formRow.guardianProfession,
            guardianNicNo: formRow.guardianNicNo,
            permanentAddress: formRow.permanentAddress,
            postalAddress: formRow.postalAddress,
            homeTelephoneNo: formRow.homeTelephoneNo,
            guardianMobileNo: formRow.guardianMobileNo,
            declarationAccepted: formRow.declarationAccepted,
            declarationAcceptedAt: formRow.declarationAcceptedAt,
            status: formRow.status,
            submittedAt: formRow.submittedAt,
            updatedAt: formRow.updatedAt,
          }
        : null,
      documents,
      guardianName: formRow?.guardianName || s.profile?.guardianName || null,
      guardianPhone: formRow?.guardianMobileNo || s.profile?.guardianPhone || null,
      guardianRelation: s.profile?.guardianRelation || null,
      emergencyContact: s.profile?.emergencyContact || null,
      bloodGroup: s.profile?.bloodGroup || null,
      permanentAddress: formRow?.permanentAddress || s.profile?.homeAddress || null,
      city: s.profile?.city || null,
      residency: alloc
        ? {
            allocationId: alloc.allocationId,
            residentId: resident?.residentId ?? null,
            hostelId: alloc.bed?.room?.floor?.block?.hostel?.hostelId ?? null,
            hostel: alloc.bed?.room?.floor?.block?.hostel?.name || null,
            block: alloc.bed?.room?.floor?.block?.blockName || null,
            floor: alloc.bed?.room?.floor?.floorNumber ?? null,
            roomId: alloc.bed?.room?.roomId ?? null,
            room: alloc.bed?.room?.roomNumber || null,
            bed: alloc.bed?.bedLabel || null,
            checkInDate: resident?.checkInDate ?? null,
            checkOutDate: resident?.checkOutDate ?? null,
            allocatedAt: alloc.allocatedAt,
          }
        : null,
      residencyStatus,
      annualChallanStatus: latestChallan
        ? {
            challanId: latestChallan.challanId,
            challanNumber: latestChallan.challanNumber,
            academicYear: activeYear.label,
            amount: Number(latestChallan.amount ?? 0),
            status: latestChallan.status,
            dueDate: latestChallan.dueDate,
          }
        : null,
      applications: apps.map((a) => ({
        applicationId: a.applicationId,
        status: a.status,
        submittedAt: a.submittedAt,
        createdAt: a.createdAt,
        preferences: (a.preferences || [])
          .slice()
          .sort((x, y) => x.preferenceOrder - y.preferenceOrder)
          .map((p) => p.hostel?.name || `Hostel #${p.hostelId}`),
      })),
    };
  }

  /** GET /admin/students/:studentId/documents/:type/file */
  async streamStudentDocument(
    studentId: number,
    docType: StudentDocumentType,
    size: string | undefined,
    res: Response
  ) {
    await this.docsService.streamDocument(studentId, docType, size, res);
  }

  // ── Payments (challans) ─────────────────────────────────────────────────────
  /**
   * Shared query for GET /admin/payments AND the dashboard "Pending Payments" counter.
   * Pending = challans in SlipSubmitted.
   */
  private buildPaymentsQuery(status?: string, type?: string) {
    const qb = this.challanRepo
      .createQueryBuilder('challan')
      .leftJoinAndMapOne('challan.directStudent', Student, 'directStu', 'directStu.studentId = challan.studentId')
      .leftJoinAndSelect('directStu.user', 'directUser')
      .leftJoinAndSelect('directStu.universityRecord', 'directUniv')
      .leftJoinAndSelect('directUniv.department', 'directDept')
      .leftJoinAndMapOne('challan.resident', Resident, 'resident', 'resident.residentId = challan.residentId')
      .leftJoinAndSelect('resident.allocation', 'resAlloc')
      .leftJoinAndSelect('resAlloc.student', 'resStudent')
      .leftJoinAndSelect('resStudent.user', 'resUser')
      .leftJoinAndSelect('resStudent.universityRecord', 'resUniv')
      .leftJoinAndSelect('resUniv.department', 'resDept')
      .leftJoinAndMapOne('challan.fee', ProcessingFee, 'fee', 'fee.feeId = challan.feeId')
      .leftJoinAndMapOne('challan.application', Application, 'app', 'app.applicationId = COALESCE(challan.applicationId, fee.applicationId)')
      .leftJoinAndSelect('app.student', 'appStudent')
      .leftJoinAndSelect('appStudent.user', 'appUser')
      .leftJoinAndSelect('appStudent.universityRecord', 'appUniv')
      .leftJoinAndSelect('appUniv.department', 'appDept')
      .orderBy('challan.challanId', 'DESC');

    const st = (status || '').trim().toLowerCase();
    if (st === 'pending' || st === 'slipsubmitted') {
      qb.andWhere('challan.status = :slipStatus', { slipStatus: 'SlipSubmitted' });
    } else if (st && st !== 'all') {
      qb.andWhere('LOWER(challan.status) = :challanStatus', { challanStatus: st });
    }

    const tp = (type || '').trim();
    if (tp && tp.toLowerCase() !== 'all') {
      qb.andWhere('challan.type = :challanType', { challanType: tp });
    }
    return qb;
  }

  async getPayments(status?: string, type?: string) {
    const challans = await this.buildPaymentsQuery(status, type).getMany();
    const challanIds = challans.map((c) => c.challanId);

    const subRepo = AppDataSource.getRepository(PaymentSubmission);
    const latestSubByChallan = new Map<number, PaymentSubmission>();
    if (challanIds.length > 0) {
      const subs = await subRepo
        .createQueryBuilder('ps')
        .where('ps.challanId IN (:...challanIds)', { challanIds })
        .orderBy('ps.submissionId', 'DESC')
        .getMany();
      for (const s of subs) {
        if (!latestSubByChallan.has(s.challanId)) {
          latestSubByChallan.set(s.challanId, s);
        }
      }
    }

    const studentIds = Array.from(
      new Set(
        challans
          .map((c: any) => c.directStudent?.studentId || c.resident?.allocation?.student?.studentId || c.application?.student?.studentId)
          .filter((id): id is number => typeof id === 'number')
      )
    );
    const photoMap = new Map<number, { hasPhoto: boolean; photoVersion: number | null }>();
    if (studentIds.length > 0) {
      const photos = await AppDataSource.getRepository(StudentDocument)
        .createQueryBuilder('sd')
        .where('sd.studentId IN (:...studentIds)', { studentIds })
        .andWhere("sd.type = 'Photo'")
        .getMany();
      for (const p of photos) {
        photoMap.set(p.studentId, {
          hasPhoto: true,
          photoVersion: p.updatedAt ? p.updatedAt.getTime() : Date.now(),
        });
      }
    }

    const warningByAppId = new Map<number, string>();
    const pendingAppIds = Array.from(
      new Set(
        challans
          .filter((c: any) => c.status === 'SlipSubmitted' && (c.applicationId || c.application?.applicationId))
          .map((c: any) => Number(c.applicationId ?? c.application?.applicationId))
      )
    );
    if (pendingAppIds.length > 0) {
      const pendingApps = await this.appRepo
        .createQueryBuilder('a')
        .leftJoinAndSelect('a.preferences', 'prefs')
        .where('a.applicationId IN (:...ids)', { ids: pendingAppIds })
        .getMany();
      for (const pa of pendingApps) {
        if (pa.status === ApplicationStatus.Ineligible) {
          warningByAppId.set(pa.applicationId, 'Application is marked Not Eligible.');
          continue;
        }
        const reasons: string[] = [];
        for (const p of pa.preferences || []) {
          const ev = await EligibilityService.evaluate(pa.studentId, p.hostelId);
          if (!ev.eligible) reasons.push(...ev.reasons);
        }
        if (reasons.length > 0) {
          warningByAppId.set(pa.applicationId, Array.from(new Set(reasons))[0]);
        }
      }
    }

    return challans.map((c: any) => {
      const st = c.directStudent || c.resident?.allocation?.student || c.application?.student;
      const sub = latestSubByChallan.get(c.challanId) || null;
      const amount = c.amount !== null && c.amount !== undefined
        ? Number(c.amount)
        : Number(c.fee?.amount ?? 0);
      const sid = st?.studentId ?? null;
      const photo = sid ? photoMap.get(sid) : undefined;
      const appIdVal = c.applicationId ?? c.application?.applicationId ?? null;

      return {
        submissionId: sub?.submissionId ?? null,
        challanId: c.challanId,
        residentId: c.residentId ?? null,
        feeId: c.feeId ?? null,
        applicationId: appIdVal,
        eligibilityWarning: appIdVal ? (warningByAppId.get(appIdVal) ?? null) : null,
        type: c.type || 'AnnualResidentFee',
        studentId: sid,
        studentName: `${st?.user?.firstName || ''} ${st?.user?.lastName || ''}`.trim(),
        rollNumber: st?.registrationNumber || '',
        cnic: st?.cnic || '',
        department: st?.universityRecord?.department?.name || '',
        hasPhoto: photo?.hasPhoto ?? false,
        photoVersion: photo?.photoVersion ?? null,
        amount,
        status: c.status,
        submissionStatus: sub?.status ?? null,
        dueDate: c.dueDate,
        challanNumber: c.challanNumber,
        paidAt: c.paymentDate || sub?.depositDate || null,
        depositDate: sub?.depositDate ?? null,
        transactionRef: sub?.transactionRef || c.transactionReference || null,
        slipOriginalName: sub?.originalName ?? null,
        slipMimeType: sub?.mimeType ?? null,
        rejectionReason: sub?.rejectionReason || c.rejectionReason || null,
        submittedAt: sub?.submittedAt ?? null,
        verifiedAt: sub?.verifiedAt || c.verifiedAt || null,
        paymentMethod: sub?.paymentMethod || c.paymentMethod || null,
        createdAt: c.createdAt,
      };
    });
  }

  async verifyPaymentSubmission(submissionId: number, actor: AdminActor) {
    const adminName = await this.getActorDisplayName(actor);
    return ChallanPaymentWorkflow.verifySubmission(submissionId, {
      userId: actor.userId,
      name: adminName,
      ipAddress: actor.ipAddress,
    });
  }

  async rejectPaymentSubmission(submissionId: number, reason: string, actor: AdminActor) {
    const adminName = await this.getActorDisplayName(actor);
    return ChallanPaymentWorkflow.rejectSubmission(submissionId, reason, {
      userId: actor.userId,
      name: adminName,
      ipAddress: actor.ipAddress,
    });
  }

  async streamPaymentSubmissionSlip(submissionId: number, res: Response) {
    const subRepo = AppDataSource.getRepository(PaymentSubmission);
    const sub = await subRepo.findOne({ where: { submissionId } });
    if (!sub) {
      throw { status: 404, message: 'Payment submission not found.' };
    }
    const challan = await this.challanRepo.findOne({ where: { challanId: sub.challanId } });
    if (!challan || !challan.studentId) {
      throw { status: 404, message: 'Associated challan or student not found.' };
    }
    const filePath = path.resolve(
      __dirname,
      '..',
      '..',
      'uploads',
      'payment-slips',
      String(challan.studentId),
      sub.storedName
    );
    if (!fs.existsSync(filePath)) {
      throw { status: 404, message: 'Slip file missing on server.' };
    }
    res.setHeader('Content-Type', sub.mimeType);
    res.setHeader('Content-Disposition', `inline; filename="${sub.originalName}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    fs.createReadStream(filePath).pipe(res);
  }

  // ── Room change requests ────────────────────────────────────────────────────
  /** Shared query for GET /admin/room-changes AND the dashboard "Room Change Requests" counter. */
  private buildRoomChangesQuery(status?: string) {
    const qb = this.roomChangeRepo
      .createQueryBuilder('rcr')
      .leftJoinAndMapOne('rcr.resident', Resident, 'resident', 'resident.residentId = rcr.residentId')
      .leftJoinAndSelect('resident.allocation', 'alloc')
      .leftJoinAndSelect('alloc.student', 'student')
      .leftJoinAndSelect('student.user', 'user')
      .leftJoinAndSelect('alloc.bed', 'bed')
      .leftJoinAndSelect('bed.room', 'room')
      .leftJoinAndSelect('room.floor', 'floor')
      .leftJoinAndSelect('floor.block', 'block')
      .leftJoinAndSelect('block.hostel', 'hostel')
      .leftJoinAndMapOne('rcr.requestedRoom', Room, 'reqRoom', 'reqRoom.roomId = rcr.requestedRoomId')
      .leftJoinAndSelect('reqRoom.floor', 'reqFloor')
      .leftJoinAndSelect('reqFloor.block', 'reqBlock')
      .leftJoinAndSelect('reqBlock.hostel', 'reqHostel')
      .orderBy('rcr.createdAt', 'DESC');

    const st = (status || '').trim().toLowerCase();
    if (st === 'pending' || st === 'open') {
      qb.andWhere('rcr.status IN (:...pendingRcrStatuses)', { pendingRcrStatuses: PENDING_ROOM_CHANGE_STATUSES });
    } else if (st && st !== 'all') {
      qb.andWhere('LOWER(rcr.status) = :rcrStatus', { rcrStatus: st });
    }
    return qb;
  }

  async getRoomChangeRequests(status?: string) {
    const rows = await this.buildRoomChangesQuery(status).getMany();
    const studentIds = rows.map((r: any) => r.resident?.allocation?.studentId).filter((x: any) => Boolean(x));
    const photoMap = await this.getStudentMetaMap(studentIds);

    const prefBlockIds = Array.from(new Set(rows.map((r: any) => r.preferredBlockId).filter(Boolean)));
    const prefRoomIds = Array.from(
      new Set(rows.map((r: any) => r.preferredRoomId || r.requestedRoomId).filter(Boolean))
    );

    const prefBlockMap = new Map<number, string>();
    if (prefBlockIds.length > 0) {
      const bRows: Array<{ BlockId: number; BlockName: string }> = await AppDataSource.query(
        `SELECT BlockId, BlockName FROM Blocks WHERE BlockId IN (?)`,
        [prefBlockIds]
      );
      for (const b of bRows) prefBlockMap.set(Number(b.BlockId), b.BlockName);
    }

    const prefRoomMap = new Map<number, { roomNumber: string; blockName: string; vacantBeds: number }>();
    if (prefRoomIds.length > 0) {
      const rRows: Array<{ RoomId: number; RoomNumber: string; BlockName: string; vacantBeds: number }> =
        await AppDataSource.query(
          `SELECT r.RoomId, r.RoomNumber, bl.BlockName,
                  SUM(CASE WHEN b.Status = 'Available' AND b.IsActive = 1 AND b.IsDeleted = 0 THEN 1 ELSE 0 END) AS vacantBeds
           FROM Rooms r
           INNER JOIN Floors f ON f.FloorId = r.FloorId
           INNER JOIN Blocks bl ON bl.BlockId = f.BlockId
           LEFT JOIN Beds b ON b.RoomId = r.RoomId
           WHERE r.RoomId IN (?)
           GROUP BY r.RoomId, r.RoomNumber, bl.BlockName`,
          [prefRoomIds]
        );
      for (const rm of rRows) {
        prefRoomMap.set(Number(rm.RoomId), {
          roomNumber: rm.RoomNumber,
          blockName: rm.BlockName,
          vacantBeds: Number(rm.vacantBeds || 0),
        });
      }
    }

    return rows.map((r: any) => {
      const a = r.resident?.allocation;
      const sid = a?.studentId ?? null;
      const photo = sid ? photoMap.get(sid) : undefined;
      const curRoom = a?.bed?.room;
      const req = r.requestedRoom;
      const pRoomId = r.preferredRoomId ?? r.requestedRoomId ?? null;
      const pRoomInfo = pRoomId ? prefRoomMap.get(Number(pRoomId)) : undefined;
      return {
        requestId: r.requestId,
        residentId: r.residentId,
        studentId: sid,
        studentName: `${a?.student?.user?.firstName || ''} ${a?.student?.user?.lastName || ''}`.trim(),
        rollNumber: a?.student?.registrationNumber || '',
        gender: a?.student?.gender || null,
        hasPhoto: photo?.hasPhoto ?? false,
        photoVersion: photo?.photoVersion ?? null,
        currentHostel: curRoom?.floor?.block?.hostel?.name || null,
        currentRoom: curRoom?.roomNumber || null,
        currentBed: a?.bed?.bedLabel || null,
        requestedHostel: req?.floor?.block?.hostel?.name || null,
        requestedRoom: req?.roomNumber || null,
        preferredBlockId: r.preferredBlockId ?? null,
        preferredBlockName: r.preferredBlockId
          ? prefBlockMap.get(Number(r.preferredBlockId)) || pRoomInfo?.blockName || null
          : pRoomInfo?.blockName || null,
        preferredRoomId: pRoomId,
        preferredRoomNumber: pRoomInfo?.roomNumber || req?.roomNumber || null,
        preferredRoomVacantBeds: pRoomInfo ? pRoomInfo.vacantBeds : null,
        newBedId: r.newBedId ?? null,
        reason: r.reason,
        adminNote: r.adminNote ?? null,
        statusHistory: r.statusHistory ?? [],
        status: r.status,
        createdAt: r.createdAt,
      };
    });
  }

  async getAvailableBedsForResident(residentId: number) {
    const resident = await this.residentRepo.findOne({
      where: { residentId },
      relations: [
        'allocation',
        'allocation.student',
        'allocation.bed',
        'allocation.bed.room',
        'allocation.bed.room.floor',
        'allocation.bed.room.floor.block',
      ],
    });
    const gender = resident?.allocation?.student?.gender;
    const currentHostelId = resident?.allocation?.bed?.room?.floor?.block?.hostelId;
    const currentBedId = resident?.allocation?.bedId;
    if (!resident || !gender || !currentHostelId) {
      throw { status: 404, message: 'Resident or hostel assignment not found.' };
    }

    const beds = await this.bedRepo
      .createQueryBuilder('b')
      .innerJoinAndSelect('b.room', 'r')
      .innerJoinAndSelect('r.floor', 'f')
      .innerJoinAndSelect('f.block', 'bl')
      .innerJoinAndSelect('bl.hostel', 'h')
      .where("b.status = 'Available'")
      .andWhere('b.isActive = 1 AND b.isDeleted = 0')
      .andWhere('r.isActive = 1 AND r.IsDeleted = 0')
      .andWhere('h.isActive = 1 AND h.isDeleted = 0')
      .andWhere('h.hostelId = :hostelId', { hostelId: currentHostelId })
      .andWhere('b.bedId != :currentBedId', { currentBedId: currentBedId || 0 })
      .andWhere('LOWER(h.gender) = :gender', { gender: gender.toLowerCase() })
      .orderBy('bl.blockName', 'ASC')
      .addOrderBy('r.roomNumber', 'ASC')
      .addOrderBy('b.bedLabel', 'ASC')
      .getMany();

    return beds.map((b) => ({
      bedId: b.bedId,
      bedLabel: b.bedLabel,
      roomId: b.room?.roomId ?? null,
      roomNumber: b.room?.roomNumber || '',
      blockId: b.room?.floor?.block?.blockId ?? null,
      blockName: b.room?.floor?.block?.blockName || '',
      hostelName: b.room?.floor?.block?.hostel?.name || '',
    }));
  }

  async updateRoomChangeStatus(
    requestId: number,
    payload: { status?: string; note?: string; newBedId?: number },
    actor: AdminActor
  ) {
    const ALLOWED: Record<string, string[]> = {
      Submitted: ['Under Review', 'In Progress', 'Approved', 'Rejected'],
      Pending: ['Under Review', 'In Progress', 'Approved', 'Rejected'],
      'Under Review': ['In Progress', 'Approved', 'Rejected'],
      'In Progress': ['Approved', 'Rejected'],
    };

    const nextStatus = (payload.status || '').trim();
    const note = (payload.note || '').trim() || null;
    const adminName = await this.getActorDisplayName(actor);

    const updated = await AppDataSource.transaction(async (manager) => {
      const rcrRepo = manager.getRepository(RoomChangeRequest);
      const resRepo = manager.getRepository(Resident);
      const allocRepo = manager.getRepository(Allocation);
      const bedRepo = manager.getRepository(Bed);
      const auditRepo = manager.getRepository(AuditLog);
      const notifRepo = manager.getRepository(Notification);

      const reqRow = await rcrRepo.findOne({ where: { requestId } });
      if (!reqRow) throw { status: 404, message: 'Room change request not found.' };

      const allowedNext = ALLOWED[reqRow.status] || [];
      if (!allowedNext.includes(nextStatus)) {
        throw { status: 400, message: `Invalid status transition from "${reqRow.status}" to "${nextStatus}".` };
      }

      if (nextStatus === 'Rejected' && !note) {
        throw { status: 400, message: 'A rejection reason is required.' };
      }

      const resident = await resRepo.findOne({
        where: { residentId: reqRow.residentId },
        relations: ['allocation', 'allocation.student'],
      });
      if (!resident || !resident.allocation) {
        throw { status: 404, message: 'Resident allocation not found.' };
      }

      const alloc = resident.allocation;
      const oldStatus = reqRow.status;

      if (nextStatus === 'Approved') {
        const newBedId = Number(payload.newBedId);
        if (!newBedId || isNaN(newBedId)) {
          throw { status: 400, message: 'Selecting an available bed is required to approve a room change.' };
        }
        const newBed = await bedRepo.findOne({
          where: { bedId: newBedId },
          relations: ['room', 'room.floor', 'room.floor.block', 'room.floor.block.hostel'],
        });
        if (!newBed || !newBed.isActive || newBed.isDeleted || newBed.status !== 'Available') {
          throw { status: 400, message: 'Selected bed is not available.' };
        }
        const hostelGender = newBed.room?.floor?.block?.hostel?.gender || '';
        const stuGender = alloc.student?.gender || '';
        if (hostelGender.toLowerCase() !== stuGender.toLowerCase()) {
          throw { status: 400, message: 'Selected bed must belong to a hostel of the same gender.' };
        }

        const oldBedId = alloc.bedId;
        await bedRepo.update({ bedId: oldBedId }, { status: 'Available' });
        await bedRepo.update({ bedId: newBedId }, { status: 'Occupied' });
        alloc.bedId = newBedId;
        await allocRepo.save(alloc);
        reqRow.newBedId = newBedId;
      }

      const hist = Array.isArray(reqRow.statusHistory) ? [...reqRow.statusHistory] : [];
      hist.push({ from: oldStatus, to: nextStatus, note, by: adminName, at: new Date().toISOString() });
      reqRow.status = nextStatus;
      reqRow.adminNote = note ?? reqRow.adminNote;
      reqRow.statusHistory = hist;
      await rcrRepo.save(reqRow);

      await auditRepo.save(
        auditRepo.create({
          tableName: 'RoomChangeRequests',
          recordId: String(reqRow.requestId),
          action: 'UPDATE',
          oldValues: { status: oldStatus },
          newValues: { status: nextStatus, note, newBedId: reqRow.newBedId },
          performedByUserId: actor.userId,
          ipAddress: actor.ipAddress || null,
        })
      );

      if (alloc.student?.userId) {
        await notifRepo.save(
          notifRepo.create({
            userId: alloc.student.userId,
            title: `Room Change Request: ${nextStatus}`,
            message: note ? `Status updated to ${nextStatus}. Note: ${note}` : `Your room change request is now ${nextStatus}.`,
            isRead: false,
          })
        );
      }

      return reqRow;
    });

    return updated;
  }

  // ── Complaints ──────────────────────────────────────────────────────────────
  /** Shared query for GET /admin/complaints AND the dashboard "Open Complaints" counter. */
  private buildComplaintsQuery(status?: string) {
    const qb = this.complaintRepo
      .createQueryBuilder('complaint')
      .leftJoinAndMapOne('complaint.resident', Resident, 'resident', 'resident.residentId = complaint.residentId')
      .leftJoinAndSelect('resident.allocation', 'alloc')
      .leftJoinAndSelect('alloc.student', 'student')
      .leftJoinAndSelect('student.user', 'user')
      .leftJoinAndSelect('alloc.bed', 'bed')
      .leftJoinAndSelect('bed.room', 'room')
      .leftJoinAndSelect('room.floor', 'floor')
      .leftJoinAndSelect('floor.block', 'block')
      .leftJoinAndSelect('block.hostel', 'hostel')
      .where('complaint.isDeleted = :complaintDeleted', { complaintDeleted: false })
      .orderBy('complaint.createdAt', 'DESC');

    const st = (status || '').trim().toLowerCase();
    if (st === 'open' || st === 'pending') {
      qb.andWhere('complaint.status IN (:...openStatuses)', { openStatuses: OPEN_COMPLAINT_STATUSES });
    } else if (st && st !== 'all') {
      qb.andWhere('LOWER(complaint.status) = :complaintStatus', { complaintStatus: st });
    }
    return qb;
  }

  async getComplaints(status?: string) {
    const rows = await this.buildComplaintsQuery(status).getMany();
    const studentIds = rows.map((c: any) => c.resident?.allocation?.studentId).filter((x: any) => Boolean(x));
    const photoMap = await this.getStudentMetaMap(studentIds);
    return rows.map((c: any) => {
      const a = c.resident?.allocation;
      const sid = a?.studentId ?? null;
      const photo = sid ? photoMap.get(sid) : undefined;
      const room = a?.bed?.room;
      return {
        complaintId: c.complaintId,
        residentId: c.residentId,
        studentId: sid,
        studentName: `${a?.student?.user?.firstName || ''} ${a?.student?.user?.lastName || ''}`.trim(),
        rollNumber: a?.student?.registrationNumber || '',
        hasPhoto: photo?.hasPhoto ?? false,
        photoVersion: photo?.photoVersion ?? null,
        hostel: room?.floor?.block?.hostel?.name || null,
        room: room?.roomNumber || null,
        category: c.category,
        description: c.description,
        status: c.status,
        adminNote: c.adminNote ?? null,
        statusHistory: c.statusHistory ?? [],
        hasAttachment: Boolean(c.attachmentStoredName),
        createdAt: c.createdAt,
      };
    });
  }

  async updateComplaintStatus(
    complaintId: number,
    payload: { status?: string; note?: string },
    actor: AdminActor
  ) {
    const ALLOWED: Record<string, string[]> = {
      Submitted: ['Under Review', 'In Progress', 'Completed', 'Rejected'],
      Open: ['Under Review', 'In Progress', 'Completed', 'Rejected'],
      'Under Review': ['In Progress', 'Completed', 'Rejected'],
      'In Progress': ['Completed', 'Rejected'],
    };

    const nextStatus = (payload.status || '').trim();
    const note = (payload.note || '').trim() || null;
    const adminName = await this.getActorDisplayName(actor);

    return AppDataSource.transaction(async (manager) => {
      const cmpRepo = manager.getRepository(Complaint);
      const resRepo = manager.getRepository(Resident);
      const auditRepo = manager.getRepository(AuditLog);
      const notifRepo = manager.getRepository(Notification);

      const cmp = await cmpRepo.findOne({ where: { complaintId, isDeleted: false } });
      if (!cmp) throw { status: 404, message: 'Complaint not found.' };

      const allowedNext = ALLOWED[cmp.status] || [];
      if (!allowedNext.includes(nextStatus)) {
        throw { status: 400, message: `Invalid status transition from "${cmp.status}" to "${nextStatus}".` };
      }

      if ((nextStatus === 'Completed' || nextStatus === 'Rejected') && !note) {
        throw { status: 400, message: `A resolution note is required when marking a complaint ${nextStatus}.` };
      }

      const oldStatus = cmp.status;
      const hist = Array.isArray(cmp.statusHistory) ? [...cmp.statusHistory] : [];
      hist.push({ from: oldStatus, to: nextStatus, note, by: adminName, at: new Date().toISOString() });
      cmp.status = nextStatus;
      cmp.adminNote = note ?? cmp.adminNote;
      cmp.statusHistory = hist;
      await cmpRepo.save(cmp);

      await auditRepo.save(
        auditRepo.create({
          tableName: 'Complaints',
          recordId: String(cmp.complaintId),
          action: 'UPDATE',
          oldValues: { status: oldStatus },
          newValues: { status: nextStatus, note },
          performedByUserId: actor.userId,
          ipAddress: actor.ipAddress || null,
        })
      );

      const resident = await resRepo.findOne({
        where: { residentId: cmp.residentId },
        relations: ['allocation', 'allocation.student'],
      });
      if (resident?.allocation?.student?.userId) {
        await notifRepo.save(
          notifRepo.create({
            userId: resident.allocation.student.userId,
            title: `Complaint Update: ${nextStatus}`,
            message: note ? `Your complaint is now ${nextStatus}. Note: ${note}` : `Your complaint status changed to ${nextStatus}.`,
            isRead: false,
          })
        );
      }

      return cmp;
    });
  }

  async streamComplaintAttachment(complaintId: number, res: Response) {
    const cmp = await this.complaintRepo.findOne({ where: { complaintId, isDeleted: false } });
    if (!cmp || !cmp.attachmentStoredName) {
      throw { status: 404, message: 'Complaint attachment not found.' };
    }
    const filePath = path.resolve(__dirname, '..', '..', 'uploads', 'complaints', cmp.attachmentStoredName);
    if (!fs.existsSync(filePath)) {
      throw { status: 404, message: 'Attachment file missing on disk.' };
    }
    res.setHeader('Content-Type', cmp.attachmentMimeType || 'application/octet-stream');
    res.setHeader('Content-Disposition', `inline; filename="${cmp.attachmentOriginalName || cmp.attachmentStoredName}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.sendFile(filePath);
  }

  // ── News Bar (stored in Announcements + AdminSettings.newsBarEnabled) ───────
  private static stripControlChars(s: unknown): string {
    return String(s ?? '')
      .replace(/[\u0000-\u001F\u007F]/g, ' ')
      .trim();
  }

  private static validateNewsBarLink(raw: unknown): string | null {
    const val = AdminService.stripControlChars(raw);
    if (!val) return null;
    if (val.length > 255) {
      throw { status: 400, message: 'News bar link cannot exceed 255 characters.' };
    }
    if (/^javascript:/i.test(val) || /^data:/i.test(val) || /^vbscript:/i.test(val)) {
      throw { status: 400, message: 'Invalid link scheme. Only internal paths (/...) or https:// URLs are allowed.' };
    }
    if (val.startsWith('/') || /^https:\/\//i.test(val)) {
      return val;
    }
    throw { status: 400, message: 'Link must be an internal path starting with / or an https:// URL.' };
  }

  async getAdminNewsBar() {
    const [settings, rows] = await Promise.all([
      this.getOrCreateSettings(),
      this.announcementRepo.find({ order: { sortOrder: 'ASC', announcementId: 'ASC' } }),
    ]);
    return {
      enabled: Boolean(settings.newsBarEnabled ?? true),
      speed: [30, 45, 70].includes(Number(settings.newsBarSpeed)) ? Number(settings.newsBarSpeed) : 45,
      items: rows.map((r) => ({
        announcementId: r.announcementId,
        text: r.content || r.title || '',
        link: r.link || null,
        startDate: r.publishedAt ? r.publishedAt.toISOString().slice(0, 10) : null,
        endDate: r.expiresAt ? r.expiresAt.toISOString().slice(0, 10) : null,
        isActive: Boolean(r.isPublished),
        sortOrder: r.sortOrder || 1,
      })),
    };
  }

  async getPublicNewsBar() {
    const settings = await this.getOrCreateSettings();
    const enabled = Boolean(settings.newsBarEnabled ?? true);
    const speed = [30, 45, 70].includes(Number(settings.newsBarSpeed)) ? Number(settings.newsBarSpeed) : 45;
    if (!enabled) {
      return { enabled: false, speed, items: [] };
    }

    const now = new Date();
    const rows = await this.announcementRepo.find({
      where: { isPublished: true },
      order: { sortOrder: 'ASC', announcementId: 'ASC' },
    });

    const visible = rows.filter((r) => {
      if (r.publishedAt && new Date(r.publishedAt) > now) return false;
      if (r.expiresAt) {
        const end = new Date(r.expiresAt);
        // Treat date-only endDate as inclusive through end of day
        if (end.getUTCHours() === 0 && end.getUTCMinutes() === 0 && end.getUTCSeconds() === 0) {
          end.setUTCHours(23, 59, 59, 999);
        }
        if (end < now) return false;
      }
      return true;
    });

    return {
      enabled: true,
      speed,
      items: visible.map((r) => ({
        announcementId: r.announcementId,
        text: r.content || r.title || '',
        link: r.link || null,
      })),
    };
  }

  async updateAdminNewsBar(
    body: {
      enabled?: boolean;
      speed?: number;
      items?: Array<{
        text?: string;
        link?: string | null;
        startDate?: string | null;
        endDate?: string | null;
        isActive?: boolean;
      }>;
    },
    actor: AdminActor
  ) {
    const enabled = body?.enabled !== false;
    const rawSpeed = Number(body?.speed ?? 45);
    const speed = [30, 45, 70].includes(rawSpeed) ? rawSpeed : 45;
    const rawItems = Array.isArray(body?.items) ? body.items : [];
    if (rawItems.length > 20) {
      throw { status: 400, message: 'Maximum 20 news bar items are allowed.' };
    }

    const cleaned = rawItems.map((item, idx) => {
      const text = AdminService.stripControlChars(item?.text);
      if (!text || text.length > 160) {
        throw { status: 400, message: `News item #${idx + 1} text is required (max 160 characters).` };
      }
      const link = AdminService.validateNewsBarLink(item?.link);

      let startDt: Date | null = null;
      if (item?.startDate && String(item.startDate).trim()) {
        startDt = new Date(String(item.startDate).trim());
        if (isNaN(startDt.getTime())) {
          throw { status: 400, message: `News item #${idx + 1} has an invalid start date.` };
        }
      }

      let endDt: Date | null = null;
      if (item?.endDate && String(item.endDate).trim()) {
        endDt = new Date(String(item.endDate).trim());
        if (isNaN(endDt.getTime())) {
          throw { status: 400, message: `News item #${idx + 1} has an invalid end date.` };
        }
      }

      if (startDt && endDt && startDt > endDt) {
        throw { status: 400, message: `News item #${idx + 1} start date must be before end date.` };
      }

      return {
        title: text.slice(0, 120),
        content: text,
        link,
        publishedAt: startDt,
        expiresAt: endDt,
        isPublished: item?.isActive !== false,
        sortOrder: idx + 1,
      };
    });

    await AppDataSource.transaction(async (manager) => {
      const setRepo = manager.getRepository(AdminSettings);
      const annRepo = manager.getRepository(Announcement);
      const auditRepo = manager.getRepository(AuditLog);
      const adminRepo = manager.getRepository(Admin);

      const settings = await this.getOrCreateSettings();
      const oldEnabled = Boolean(settings.newsBarEnabled ?? true);
      const oldCount = await annRepo.count();

      let adminEntity = await adminRepo.findOne({ where: { userId: actor.userId } });
      if (!adminEntity) {
        adminEntity = await adminRepo.findOne({ where: {} });
      }
      const adminId = adminEntity?.adminId || 1;

      settings.newsBarEnabled = enabled;
      settings.newsBarSpeed = speed;
      await setRepo.save(settings);

      await annRepo.createQueryBuilder().delete().from(Announcement).execute();
      for (const c of cleaned) {
        await annRepo.save(
          annRepo.create({
            adminId,
            title: c.title,
            content: c.content,
            link: c.link,
            publishedAt: c.publishedAt,
            expiresAt: c.expiresAt,
            isPublished: c.isPublished,
            sortOrder: c.sortOrder,
          })
        );
      }

      await auditRepo.save(
        auditRepo.create({
          tableName: 'Announcements',
          recordId: 'news-bar',
          action: 'UPDATE',
          oldValues: { enabled: oldEnabled, count: oldCount },
          newValues: { enabled, speed, count: cleaned.length },
          performedByUserId: actor.userId,
          ipAddress: actor.ipAddress || null,
        })
      );
    });

    return this.getAdminNewsBar();
  }

  // ── Announcements ────────────────────────────────────────────────────────────
  async getAnnouncements() {
    return this.announcementRepo.find({
      relations: ['admin', 'admin.user'],
      order: { createdAt: 'DESC' },
    });
  }

  async createAnnouncement(adminId: number, body: { title: string; content: string; targetAudience?: string }) {
    const ann = this.announcementRepo.create({
      adminId,
      title: body.title,
      content: body.content,
      isPublished: true,
      publishedAt: new Date(),
      targetAudience: body.targetAudience || 'All',
    });
    return this.announcementRepo.save(ann);
  }

  async deleteAnnouncement(id: number) {
    const ann = await this.announcementRepo.findOne({ where: { announcementId: id } });
    if (!ann) throw { status: 404, message: 'Announcement not found' };
    await this.announcementRepo.remove(ann);
    return { message: 'Announcement deleted successfully' };
  }

  // ── Settings ─────────────────────────────────────────────────────────────────
  async getSettings() {
    const [settings, activeYear] = await Promise.all([
      this.getOrCreateSettings(),
      this.getActiveAcademicYear(),
    ]);

    return {
      processingFee: Number(settings.processingFee ?? 100),
      finalAllocationFee: Number(settings.finalAllocationFee ?? 12000),
      hostelFee: Number(settings.finalAllocationFee ?? 12000),
      annualResidentFee: Number(settings.annualResidentFee ?? 25000),
      allocationPaymentDeadlineDays: Number(settings.allocationPaymentDeadlineDays ?? 7),
      bankName: settings.bankName || 'HBL - University of Sindh Branch, Jamshoro',
      accountTitle: settings.accountTitle || 'University of Sindh Hostel Account',
      accountNumberOrIban: settings.accountNumberOrIban || 'PK00HABB0000000000000000',
      branchName: settings.branchName || 'Jamshoro Campus Branch',
      paymentInstructions: settings.paymentInstructions || '',
      applicationDeadline: settings.allocationDeadline ? settings.allocationDeadline.toISOString() : null,
      allocationOpen: settings.allocationOpen,
      academicYear: activeYear.label,
    };
  }

  async updateSettings(
    dto: {
      academicYear?: string;
      applicationDeadline?: string | null;
      processingFee?: number;
      finalAllocationFee?: number;
      hostelFee?: number;
      annualResidentFee?: number;
      allocationPaymentDeadlineDays?: number;
      bankName?: string;
      accountTitle?: string;
      accountNumberOrIban?: string;
      branchName?: string;
      paymentInstructions?: string;
    },
    actor?: { userId: number | null; ipAddress?: string }
  ) {
    // Note: allocationOpen is intentionally IGNORED here; use PUT /api/admin/allocation/status instead.
    const settings = await this.getOrCreateSettings();
    const oldValues = await this.getSettings();

    if (dto.applicationDeadline !== undefined) {
      settings.allocationDeadline = dto.applicationDeadline ? new Date(dto.applicationDeadline) : null;
    }
    if (dto.processingFee !== undefined) {
      const pf = Number(dto.processingFee);
      if (!Number.isInteger(pf) || pf < 1) {
        throw { status: 400, message: 'Processing fee must be a whole number of at least Rs. 1.' };
      }
      settings.processingFee = pf;
    }
    const allocFee = dto.finalAllocationFee ?? dto.hostelFee;
    if (allocFee !== undefined) {
      const ff = Number(allocFee);
      if (!Number.isInteger(ff) || ff < 1) {
        throw { status: 400, message: 'Final allocation fee must be a whole number of at least Rs. 1.' };
      }
      settings.finalAllocationFee = ff;
    }
    if (dto.annualResidentFee !== undefined && !isNaN(Number(dto.annualResidentFee))) {
      settings.annualResidentFee = Number(dto.annualResidentFee);
    }
    if (dto.allocationPaymentDeadlineDays !== undefined) {
      const days = Number(dto.allocationPaymentDeadlineDays);
      if (!Number.isInteger(days) || days < 1 || days > 30) {
        throw { status: 400, message: 'Payment deadline days must be an integer between 1 and 30.' };
      }
      settings.allocationPaymentDeadlineDays = days;
    }
    if (dto.bankName !== undefined) {
      if (!String(dto.bankName).trim()) throw { status: 400, message: 'Bank name is required.' };
      settings.bankName = String(dto.bankName).trim();
    }
    if (dto.accountTitle !== undefined) {
      if (!String(dto.accountTitle).trim()) throw { status: 400, message: 'Account title is required.' };
      settings.accountTitle = String(dto.accountTitle).trim();
    }
    if (dto.accountNumberOrIban !== undefined) {
      if (!String(dto.accountNumberOrIban).trim()) throw { status: 400, message: 'Account number / IBAN is required.' };
      settings.accountNumberOrIban = String(dto.accountNumberOrIban).trim();
    }
    if (dto.branchName !== undefined) {
      if (!String(dto.branchName).trim()) throw { status: 400, message: 'Branch name is required.' };
      settings.branchName = String(dto.branchName).trim();
    }
    if (dto.paymentInstructions !== undefined) {
      settings.paymentInstructions = String(dto.paymentInstructions).trim();
    }

    if (dto.academicYear !== undefined) {
      const label = String(dto.academicYear).trim();
      if (!/^\d{4}-\d{4}$/.test(label)) {
        throw { status: 400, message: 'Academic session must be in YYYY-YYYY format (e.g. 2026-2027).' };
      }
      const ayRepo = AppDataSource.getRepository(AcademicYear);
      const currentActive = await ayRepo.findOne({ where: { isActive: true } });
      if (!currentActive || currentActive.label !== label) {
        await ayRepo.update({ isActive: true }, { isActive: false });
        let target = await ayRepo.findOne({ where: { label } });
        if (!target) {
          const [startY, endY] = label.split('-').map(Number);
          target = ayRepo.create({
            label,
            startDate: `${startY}-01-01`,
            endDate: `${endY}-12-31`,
            isActive: true,
          });
        } else {
          target.isActive = true;
        }
        await ayRepo.save(target);
      }
    }

    await this.settingsRepo.save(settings);
    const newValues = await this.getSettings();

    const auditRepo = AppDataSource.getRepository(AuditLog);
    await auditRepo.save(
      auditRepo.create({
        tableName: 'AdminSettings',
        recordId: String(settings.settingsId),
        action: 'UPDATE',
        oldValues,
        newValues,
        performedByUserId: actor?.userId ?? null,
        ipAddress: actor?.ipAddress ?? null,
      })
    );

    return newValues;
  }

  private async buildAdminResidentCardPayload(residentId: number) {
    const resident = await this.residentRepo
      .createQueryBuilder('r')
      .innerJoinAndSelect('r.allocation', 'alloc')
      .innerJoinAndSelect('alloc.student', 'st')
      .innerJoinAndSelect('st.user', 'u')
      .leftJoinAndSelect('st.universityRecord', 'ur')
      .leftJoinAndSelect('ur.department', 'dept')
      .leftJoinAndSelect('ur.program', 'prog')
      .innerJoinAndSelect('alloc.bed', 'bed')
      .innerJoinAndSelect('bed.room', 'room')
      .innerJoinAndSelect('room.floor', 'floor')
      .innerJoinAndSelect('floor.block', 'block')
      .innerJoinAndSelect('block.hostel', 'hostel')
      .where('r.residentId = :rid', { rid: residentId })
      .getOne();

    if (!resident || !resident.allocation?.student) {
      throw { status: 404, message: 'Resident not found.' };
    }

    if (!resident.cardToken) {
      resident.cardToken = crypto.randomBytes(32).toString('hex');
      await this.residentRepo.save(resident);
    }

    const st = resident.allocation.student;
    const [formRow, profileRow, photoDoc, settingsRow, appRow, verifiedInfo] = await Promise.all([
      this.hostelFormRepo.findOne({ where: { studentId: st.studentId } }),
      AppDataSource.getRepository(StudentProfile).findOne({ where: { studentId: st.studentId } }),
      this.studentDocRepo.findOne({ where: { studentId: st.studentId, type: 'Photo' } }),
      this.settingsRepo.findOne({ where: {} }),
      resident.allocation.applicationId
        ? AppDataSource.getRepository(Application).findOne({ where: { applicationId: resident.allocation.applicationId } })
        : Promise.resolve(null),
      universityVerificationService.findByCnicOrRoll(st.cnic, st.registrationNumber),
    ]);

    let photoPath: string | null = null;
    if (photoDoc && (photoDoc.mimeType === 'image/jpeg' || photoDoc.mimeType === 'image/png')) {
      const p = path.join(UPLOAD_ROOT, String(st.studentId), photoDoc.storedName);
      if (fs.existsSync(p)) photoPath = p;
    }

    const settingsYear = (settingsRow as any)?.academicYear || (settingsRow as any)?.academicYearLabel;
    const session = appRow?.academicYear || settingsYear || '2025-2026';
    const cardNumber = formatResidentCardNumber(session, resident.residentId);
    const validUpto = computeValidUptoLabel(settingsYear || session);
    const bed = resident.allocation.bed;
    const room = bed?.room;
    const block = room?.floor?.block;
    const hostel = block?.hostel;
    const fullName =
      verifiedInfo?.fullName ||
      `${st.user?.firstName || ''} ${st.user?.lastName || ''}`.trim() ||
      'Student';
    const yearLabel = verifiedInfo?.academicYear
      ? `YEAR ${verifiedInfo.academicYear}`
      : `SEM ${st.universityRecord?.semester || 1}`;

    return {
      studentId: st.studentId,
      hasPhoto: Boolean(photoDoc),
      photoVersion: photoDoc?.updatedAt ? photoDoc.updatedAt.getTime() : null,
      cardData: {
        cardNumber,
        cardToken: resident.cardToken,
        fullName,
        fatherName: formRow?.fatherName || '—',
        surname: formRow?.surname || '—',
        bloodGroup: verifiedInfo?.bloodGroup || profileRow?.bloodGroup || '—',
        permanentAddress: formRow?.permanentAddress || (profileRow as any)?.address || (profileRow as any)?.permanentAddress || '—',
        category: formatCategoryDisplay(verifiedInfo?.admissionCategory),
        cnic: st.cnic || verifiedInfo?.cnic || '',
        rollNumber: verifiedInfo?.rollNumber || st.registrationNumber || '—',
        department: verifiedInfo?.department || st.universityRecord?.department?.name || '—',
        program: verifiedInfo?.academicProgram || st.universityRecord?.program?.name || '—',
        yearLabel,
        hostelName: hostel?.name || 'Hostel',
        blockName: block?.blockName || '—',
        roomNumber: room?.roomNumber || '—',
        bedLabel: bed?.bedLabel || '—',
        session,
        validUpto,
        wardenName: hostel?.warden || null,
        wardenPhone: hostel?.wardenPhone || null,
        photoPath,
      },
    };
  }

  async getResidentCardPreview(residentId: number) {
    const built = await this.buildAdminResidentCardPayload(residentId);
    const qrDataUrl = await generateQrDataUrl(built.cardData.cardToken);
    const { photoPath: _omit, ...rest } = built.cardData;
    return {
      ...rest,
      qrDataUrl,
      studentId: built.studentId,
      hasPhoto: built.hasPhoto,
      photoVersion: built.photoVersion,
    };
  }

  async getResidentCardPdf(residentId: number): Promise<{ buffer: Buffer; filename: string }> {
    const built = await this.buildAdminResidentCardPayload(residentId);
    const buffer = await generateResidentCardPdfBuffer(built.cardData);
    return { buffer, filename: `${built.cardData.cardNumber}.pdf` };
  }

  // ── Admin Feedback Management ─────────────────────────────────────────────
  async getFeedbackList(filters: {
    type?: string;
    hostelId?: number;
    status?: string;
    from?: string;
    to?: string;
    search?: string;
  }) {
    const fbRepo = AppDataSource.getRepository(StudentFeedback);
    const qb = fbRepo
      .createQueryBuilder('fb')
      .leftJoinAndSelect('fb.student', 'st')
      .leftJoinAndSelect('st.user', 'u')
      .leftJoinAndSelect('fb.hostel', 'h')
      .orderBy('fb.createdAt', 'DESC');

    if (filters.type && filters.type !== 'all') {
      qb.andWhere('fb.type = :ftype', { ftype: filters.type });
    }
    if (filters.hostelId && !isNaN(filters.hostelId)) {
      qb.andWhere('fb.hostelId = :fhid', { fhid: filters.hostelId });
    }
    if (filters.status && filters.status !== 'all') {
      qb.andWhere('fb.status = :fstat', { fstat: filters.status });
    }
    if (filters.from) {
      qb.andWhere('fb.createdAt >= :ffrom', { ffrom: new Date(`${filters.from}T00:00:00`) });
    }
    if (filters.to) {
      qb.andWhere('fb.createdAt <= :fto', { fto: new Date(`${filters.to}T23:59:59`) });
    }
    if (filters.search && filters.search.trim()) {
      const q = `%${filters.search.trim().toLowerCase()}%`;
      qb.andWhere(
        "(LOWER(CONCAT(COALESCE(u.firstName,''), ' ', COALESCE(u.lastName,''))) LIKE :fq OR LOWER(COALESCE(st.registrationNumber,'')) LIKE :fq OR LOWER(fb.message) LIKE :fq)",
        { fq: q }
      );
    }

    const [rows, allRows] = await Promise.all([
      qb.getMany(),
      fbRepo.createQueryBuilder('fb').leftJoinAndSelect('fb.hostel', 'h').getMany(),
    ]);

    const studentIds = rows.map((r) => r.studentId).filter(Boolean);
    const metaMap = await this.getStudentMetaMap(studentIds);

    const avgMap = new Map<number, { hostelId: number; hostelName: string; sum: number; count: number }>();
    let newCount = 0;
    for (const r of allRows) {
      if (r.status === 'New') newCount++;
      if (r.type === 'Hostel' && r.hostelId && r.rating) {
        const entry = avgMap.get(r.hostelId) || {
          hostelId: r.hostelId,
          hostelName: r.hostel?.name || `Hostel #${r.hostelId}`,
          sum: 0,
          count: 0,
        };
        entry.sum += r.rating;
        entry.count++;
        avgMap.set(r.hostelId, entry);
      }
    }

    return {
      summary: {
        total: allRows.length,
        newCount,
        avgRatingsByHostel: Array.from(avgMap.values()).map((a) => ({
          hostelId: a.hostelId,
          hostelName: a.hostelName,
          avgRating: Math.round((a.sum / a.count) * 10) / 10,
          count: a.count,
        })),
      },
      items: rows.map((r) => {
        const meta = metaMap.get(r.studentId);
        return {
          feedbackId: r.feedbackId,
          studentId: r.studentId,
          studentName: `${r.student?.user?.firstName || ''} ${r.student?.user?.lastName || ''}`.trim() || 'Student',
          rollNumber: r.student?.registrationNumber || '—',
          hasPhoto: meta?.hasPhoto ?? false,
          photoVersion: meta?.photoVersion ?? null,
          type: r.type,
          hostelId: r.hostelId,
          hostelName: r.hostel?.name || null,
          rating: r.rating,
          message: r.message,
          status: r.status,
          readAt: r.readAt,
          archivedAt: r.archivedAt,
          createdAt: r.createdAt,
        };
      }),
    };
  }

  async getFeedbackDetail(feedbackId: number, actor: AdminActor) {
    const fbRepo = AppDataSource.getRepository(StudentFeedback);
    const fb = await fbRepo.findOne({
      where: { feedbackId },
      relations: ['student', 'student.user', 'hostel'],
    });
    if (!fb) throw { status: 404, message: 'Feedback not found.' };

    if (fb.status === 'New') {
      fb.status = 'Read';
      fb.readAt = new Date();
      await fbRepo.save(fb);
      await this.writeAuditLog('student_feedback', fb.feedbackId, 'UPDATE', { status: 'New' }, { status: 'Read' }, actor);
    }

    const metaMap = await this.getStudentMetaMap([fb.studentId]);
    const meta = metaMap.get(fb.studentId);

    return {
      feedbackId: fb.feedbackId,
      studentId: fb.studentId,
      studentName: `${fb.student?.user?.firstName || ''} ${fb.student?.user?.lastName || ''}`.trim() || 'Student',
      rollNumber: fb.student?.registrationNumber || '—',
      email: fb.student?.user?.email || '—',
      hasPhoto: meta?.hasPhoto ?? false,
      photoVersion: meta?.photoVersion ?? null,
      type: fb.type,
      hostelId: fb.hostelId,
      hostelName: fb.hostel?.name || null,
      rating: fb.rating,
      message: fb.message,
      status: fb.status,
      readAt: fb.readAt,
      archivedAt: fb.archivedAt,
      createdAt: fb.createdAt,
    };
  }

  async updateFeedbackStatus(feedbackId: number, payload: { status?: string }, actor: AdminActor) {
    const ALLOWED: Record<string, string[]> = {
      New: ['Read', 'Archived'],
      Read: ['Archived'],
      Archived: ['Read'],
    };
    const nextStatus = (payload?.status || '').trim() as 'New' | 'Read' | 'Archived';
    const fbRepo = AppDataSource.getRepository(StudentFeedback);
    const fb = await fbRepo.findOne({ where: { feedbackId } });
    if (!fb) throw { status: 404, message: 'Feedback not found.' };

    const allowed = ALLOWED[fb.status] || [];
    if (!allowed.includes(nextStatus)) {
      throw { status: 400, message: `Invalid feedback status transition from "${fb.status}" to "${nextStatus}".` };
    }

    const oldStatus = fb.status;
    fb.status = nextStatus;
    if (nextStatus === 'Read' && !fb.readAt) fb.readAt = new Date();
    if (nextStatus === 'Archived') fb.archivedAt = new Date();
    if (oldStatus === 'Archived' && nextStatus === 'Read') fb.archivedAt = null;
    await fbRepo.save(fb);

    await this.writeAuditLog(
      'student_feedback',
      fb.feedbackId,
      'UPDATE',
      { status: oldStatus },
      { status: nextStatus },
      actor
    );

    return fb;
  }
}
