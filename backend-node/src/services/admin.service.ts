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
const COMPLETED_APPLICATION_STATUSES = ['AllocationComplete', 'Allocation Complete'];
/** Complaint statuses treated as "open" (needs action). */
const OPEN_COMPLAINT_STATUSES = ['Open', 'Submitted'];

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

    // 7. roomChangeRequests: same query builder as GET /admin/room-changes (all requests)
    const roomChangeRequests = await this.buildRoomChangesQuery().getCount();

    // 8. openComplaints: same query builder as GET /admin/complaints?status=open
    const openComplaints = await this.buildComplaintsQuery('open').getCount();

    return {
      totalStudents,
      totalResidents,
      totalApplicants,
      availableSeats,
      pendingApplications,
      pendingPayments,
      roomChangeRequests,
      openComplaints,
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

    return {
      open: settings.allocationOpen,
      deadline: settings.allocationDeadline ? settings.allocationDeadline.toISOString() : null,
    };
  }

  async setAllocationStatus(open: boolean) {
    let settings = await this.settingsRepo.findOne({ where: {} });
    if (!settings) {
      settings = this.settingsRepo.create({
        allocationOpen: open,
        allocationEnabled: open,
        effectiveFrom: new Date(),
      });
    } else {
      settings.allocationOpen = open;
      settings.allocationEnabled = open;
    }

    await this.settingsRepo.save(settings);

    return {
      open: settings.allocationOpen,
      deadline: settings.allocationDeadline ? settings.allocationDeadline.toISOString() : null,
    };
  }

  async getStudents(query: { name?: string; cnic?: string; rollNumber?: string }) {
    const qb = this.studentRepo
      .createQueryBuilder('student')
      .leftJoinAndSelect('student.user', 'user')
      .leftJoinAndSelect('student.district', 'district')
      .leftJoinAndSelect('student.universityRecord', 'univRecord')
      .leftJoinAndSelect('univRecord.department', 'dept')
      .leftJoinAndSelect('univRecord.program', 'prog');

    if (query.cnic) {
      qb.andWhere('student.cnic LIKE :cnic', { cnic: `%${query.cnic.trim()}%` });
    }
    if (query.rollNumber) {
      qb.andWhere('student.registrationNumber LIKE :roll', { roll: `%${query.rollNumber.trim()}%` });
    }
    if (query.name) {
      qb.andWhere('CONCAT(user.firstName, " ", user.lastName) LIKE :name', { name: `%${query.name.trim()}%` });
    }

    const students = await qb.getMany();

    return students.map((s) => ({
      studentId: s.studentId,
      cnic: s.cnic,
      rollNumber: s.registrationNumber,
      name: `${s.user?.firstName || ''} ${s.user?.lastName || ''}`.trim(),
      department: s.universityRecord?.department?.name || 'Computer Science',
      academicYear: s.universityRecord?.semester ? `Semester ${s.universityRecord.semester}` : '2025-2026',
      district: s.district?.name || 'Jamshoro',
      gender: s.gender,
    }));
  }

  async getHostels() {
    const hostels = await this.hostelRepo.find({
      relations: ['amenities', 'images'],
    });

    // Query actual room counts and active allocation counts per hostel from DB
    const roomCounts = await this.roomRepo
      .createQueryBuilder('room')
      .innerJoin('room.floor', 'floor')
      .innerJoin('floor.block', 'block')
      .select('block.hostelId', 'hostelId')
      .addSelect('COUNT(room.roomId)', 'count')
      .where('room.isDeleted = :isDel', { isDel: false })
      .groupBy('block.hostelId')
      .getRawMany();

    const roomCountMap = new Map<number, number>();
    for (const r of roomCounts) {
      roomCountMap.set(parseInt(r.hostelId, 10), parseInt(r.count, 10));
    }

    const allocCounts = await this.allocRepo
      .createQueryBuilder('alloc')
      .innerJoin('alloc.bed', 'bed')
      .innerJoin('bed.room', 'room')
      .innerJoin('room.floor', 'floor')
      .innerJoin('floor.block', 'block')
      .select('block.hostelId', 'hostelId')
      .addSelect('COUNT(alloc.allocationId)', 'count')
      .where('alloc.isActive = :isActive AND alloc.isDeleted = :isDeleted', {
        isActive: true,
        isDeleted: false,
      })
      .groupBy('block.hostelId')
      .getRawMany();

    const allocCountMap = new Map<number, number>();
    for (const a of allocCounts) {
      allocCountMap.set(parseInt(a.hostelId, 10), parseInt(a.count, 10));
    }

    return hostels.map((h) => {
      const dbRooms = roomCountMap.get(h.hostelId) || 0;
      const totalRooms = dbRooms > 0 ? dbRooms : (h.totalCapacity > 0 ? h.totalCapacity : 0);
      const allotedRooms = allocCountMap.get(h.hostelId) || 0;
      const availableRooms = Math.max(0, totalRooms - allotedRooms);

      return {
        hostelId: h.hostelId,
        name: h.name,
        gender: h.gender,
        address: h.address || '',
        description: h.description || '',
        eligibilityRequirement: h.eligibilityRequirement || '',
        totalRooms,
        allotedRooms,
        availableRooms,
        amenities: h.amenities ? h.amenities.map((a) => a.amenityName) : [],
        images: h.images ? h.images.map((i) => i.imageUrl) : [],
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
    totalRooms?: number;
    amenities?: string[];
    images?: string[];
  }) {
    const hostel = this.hostelRepo.create({
      name: body.name,
      gender: body.gender || 'Male',
      address: body.address || '',
      description: body.description || '',
      eligibilityRequirement: body.eligibilityRequirement || '',
      totalCapacity: body.totalRooms || 0,
      isActive: true,
    });

    await this.hostelRepo.save(hostel);

    if (body.amenities && body.amenities.length > 0) {
      const amenities = body.amenities
        .filter((a) => a && a.trim())
        .map((a) => this.amenityRepo.create({ hostelId: hostel.hostelId, amenityName: a.trim() }));
      await this.amenityRepo.save(amenities);
    }

    if (body.images && body.images.length > 0) {
      const images = body.images
        .filter((img) => img && img.trim())
        .map((img, idx) =>
          this.imageRepo.create({
            hostelId: hostel.hostelId,
            imageUrl: img.trim(),
            isPrimary: idx === 0,
          })
        );
      await this.imageRepo.save(images);
    }

    return this.getHostelById(hostel.hostelId);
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
      amenities?: string[];
      images?: string[];
    }
  ) {
    const hostel = await this.hostelRepo.findOne({ where: { hostelId: id } });
    if (!hostel) {
      throw { status: 404, message: 'Hostel not found' };
    }

    hostel.name = body.name;
    if (body.gender) hostel.gender = body.gender;
    if (body.address !== undefined) hostel.address = body.address;
    if (body.description !== undefined) hostel.description = body.description;
    if (body.eligibilityRequirement !== undefined) hostel.eligibilityRequirement = body.eligibilityRequirement;
    if (body.totalRooms !== undefined) hostel.totalCapacity = body.totalRooms;

    await this.hostelRepo.save(hostel);

    // Update amenities
    await this.amenityRepo.delete({ hostelId: id });
    if (body.amenities && body.amenities.length > 0) {
      const amenities = body.amenities
        .filter((a) => a && a.trim())
        .map((a) => this.amenityRepo.create({ hostelId: id, amenityName: a.trim() }));
      await this.amenityRepo.save(amenities);
    }

    // Update images
    await this.imageRepo.delete({ hostelId: id });
    if (body.images && body.images.length > 0) {
      const images = body.images
        .filter((img) => img && img.trim())
        .map((img, idx) =>
          this.imageRepo.create({
            hostelId: id,
            imageUrl: img.trim(),
            isPrimary: idx === 0,
          })
        );
      await this.imageRepo.save(images);
    }

    return this.getHostelById(id);
  }

  async deleteHostel(id: number) {
    const hostel = await this.hostelRepo.findOne({ where: { hostelId: id } });
    if (!hostel) {
      throw { status: 404, message: 'Hostel not found' };
    }

    // Delete associated child records before removing hostel
    await this.amenityRepo.delete({ hostelId: id });
    await this.imageRepo.delete({ hostelId: id });
    const prefRepo = AppDataSource.getRepository(ApplicationHostelPreference);
    await prefRepo.delete({ hostelId: id });

    // Permanent Hard Delete from database
    await this.hostelRepo.remove(hostel);

    return { message: 'Hostel permanently deleted successfully' };
  }

  private async getHostelById(id: number) {
    const h = await this.hostelRepo.findOne({
      where: { hostelId: id },
      relations: ['amenities', 'images'],
    });

    if (!h) throw { status: 404, message: 'Hostel not found' };

    return {
      hostelId: h.hostelId,
      name: h.name,
      gender: h.gender,
      address: h.address || '',
      description: h.description || '',
      eligibilityRequirement: h.eligibilityRequirement || '',
      totalRooms: h.totalCapacity,
      amenities: h.amenities ? h.amenities.map((a) => a.amenityName) : [],
      images: h.images ? h.images.map((i) => i.imageUrl) : [],
      isActive: h.isActive,
    };
  }

  // ── Residents ────────────────────────────────────────────────────────────────
  async getResidents(filter: { isCurrentResident?: string | boolean; hostelId?: number } = {}) {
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
      .orderBy('resident.residentId', 'ASC');

    // Filter by active status if specified (default: active residents matching dashboard count)
    if (filter.isCurrentResident !== undefined && filter.isCurrentResident !== 'all') {
      const isCurrent = filter.isCurrentResident === true || filter.isCurrentResident === 'true';
      qb.andWhere('resident.isCurrentResident = :isCurrent', { isCurrent });
    }

    if (filter.hostelId) {
      qb.andWhere('block.hostelId = :hostelId', { hostelId: filter.hostelId });
    }

    const residents = await qb.getMany();

    return residents.map((r) => ({
      residentId: r.residentId,
      studentId: r.allocation?.studentId,
      studentName: `${r.allocation?.student?.user?.firstName || ''} ${r.allocation?.student?.user?.lastName || ''}`.trim(),
      cnic: r.allocation?.student?.cnic || '',
      rollNumber: r.allocation?.student?.registrationNumber || '',
      department: r.allocation?.student?.universityRecord?.department?.name || 'Computer Science',
      hostelId: r.allocation?.bed?.room?.floor?.block?.hostelId || 1,
      hostelName: r.allocation?.bed?.room?.floor?.block?.hostel?.name || '',
      block: r.allocation?.bed?.room?.floor?.block?.blockName || 'Block A',
      room: r.allocation?.bed?.room?.roomNumber || '101',
      bed: r.allocation?.bed?.bedLabel || 'Bed-1',
      checkInDate: r.checkInDate,
      checkOutDate: r.checkOutDate,
      isCurrentResident: r.isCurrentResident,
      status: r.isCurrentResident ? 'Active' : 'Checked Out',
    }));
  }

  async assignResidentChallan(residentId: number, amount: number) {
    const resident = await this.residentRepo.findOne({
      where: { residentId },
      relations: ['allocation', 'allocation.student'],
    });

    if (!resident) {
      throw { status: 404, message: 'Resident not found' };
    }

    const challanNumber = `CHAL-${resident.residentId}-${Date.now()}`;
    const dueDate = new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];

    const fee = this.feeRepo.create({
      applicationId: resident.allocation.applicationId,
      amount,
      status: 'Pending',
      dueDate,
    });
    await this.feeRepo.save(fee);

    const challan = this.challanRepo.create({
      feeId: fee.feeId,
      challanNumber,
      dueDate,
    });
    await this.challanRepo.save(challan);

    return {
      message: 'Challan generated successfully',
      challanId: challan.challanId,
      challanNumber,
      amount,
      dueDate,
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

    return apps.map((app) => {
      const primaryPref = app.preferences?.find((p) => p.preferenceOrder === 1) || app.preferences?.[0];
      const roll = app.student?.registrationNumber || '';
      const batch = roll.includes('/') ? roll.split('/')[0] : (roll.includes('-') ? roll.split('-')[1] : '2021');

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
        hostelId: primaryPref?.hostelId || 1,
        hostelName: primaryPref?.hostel?.name || '',
        preferenceOrder: primaryPref?.preferenceOrder || 1,
        submittedAt: app.submittedAt,
        createdAt: app.createdAt,
      };
    });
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
        'COUNT(DISTINCT CASE WHEN alloc.allocationId IS NOT NULL AND bed.isActive = 1 AND room.isActive = 1 THEN bed.bedId END)',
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

    let residencyStatus = 'Not Allocated';
    if (alloc && resident) residencyStatus = resident.isCurrentResident ? 'Active Resident' : 'Checked Out';
    else if (alloc) residencyStatus = 'Allocated (Not Checked In)';

    return {
      studentId: s.studentId,
      name: `${s.user?.firstName || ''} ${s.user?.lastName || ''}`.trim(),
      cnic: s.cnic,
      rollNumber: s.registrationNumber,
      gender: s.gender,
      dateOfBirth: s.dateOfBirth,
      email: s.user?.email || null,
      phoneNumber: s.user?.phoneNumber || null,
      department: rec?.department?.name || null,
      program: rec?.program?.name || null,
      semester: rec?.semester ?? null,
      academicYear: rec?.semester ? `Semester ${rec.semester}` : null,
      cgpa: rec?.cgpa !== undefined && rec?.cgpa !== null ? Number(rec.cgpa) : null,
      district: s.district?.name || null,
      province: s.district?.province || null,
      guardianName: s.profile?.guardianName || null,
      guardianPhone: s.profile?.guardianPhone || null,
      guardianRelation: s.profile?.guardianRelation || null,
      emergencyContact: s.profile?.emergencyContact || null,
      bloodGroup: s.profile?.bloodGroup || null,
      permanentAddress: s.profile?.homeAddress || null,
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
    };
  }

  // ── Payments (processing fees) ──────────────────────────────────────────────
  /** Shared query for GET /admin/payments AND the dashboard "Pending Payments" counter. */
  private buildPaymentsQuery(status?: string) {
    const qb = this.feeRepo
      .createQueryBuilder('fee')
      .leftJoinAndMapOne('fee.application', Application, 'app', 'app.applicationId = fee.applicationId')
      .leftJoinAndSelect('app.student', 'student')
      .leftJoinAndSelect('student.user', 'user')
      .leftJoinAndSelect('student.universityRecord', 'univRecord')
      .leftJoinAndSelect('univRecord.department', 'dept')
      .leftJoinAndMapMany('fee.challans', Challan, 'challan', 'challan.feeId = fee.feeId')
      .leftJoinAndMapMany('fee.payments', Payment, 'payment', 'payment.challanId = challan.challanId')
      .orderBy('fee.feeId', 'DESC');

    const st = (status || '').trim().toLowerCase();
    if (st && st !== 'all') {
      qb.andWhere('LOWER(fee.status) = :feeStatus', { feeStatus: st });
    }
    return qb;
  }

  async getPayments(status?: string) {
    const fees = await this.buildPaymentsQuery(status).getMany();
    return fees.map((f: any) => {
      const challans: Challan[] = f.challans || [];
      const payments: Payment[] = f.payments || [];
      const latestChallan = challans.sort((a, b) => b.challanId - a.challanId)[0];
      const latestPayment = payments.sort((a, b) => b.paymentId - a.paymentId)[0];
      const st = f.application?.student;
      return {
        feeId: f.feeId,
        applicationId: f.applicationId,
        studentId: st?.studentId ?? null,
        studentName: `${st?.user?.firstName || ''} ${st?.user?.lastName || ''}`.trim(),
        rollNumber: st?.registrationNumber || '',
        cnic: st?.cnic || '',
        department: st?.universityRecord?.department?.name || '',
        amount: Number(f.amount),
        status: f.status,
        dueDate: f.dueDate,
        challanNumber: latestChallan?.challanNumber || null,
        paidAt: latestPayment?.paidAt || null,
        transactionRef: latestPayment?.transactionRef || null,
        createdAt: f.createdAt,
      };
    });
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
    if (st && st !== 'all') {
      qb.andWhere('LOWER(rcr.status) = :rcrStatus', { rcrStatus: st });
    }
    return qb;
  }

  async getRoomChangeRequests(status?: string) {
    const rows = await this.buildRoomChangesQuery(status).getMany();
    return rows.map((r: any) => {
      const a = r.resident?.allocation;
      const curRoom = a?.bed?.room;
      const req = r.requestedRoom;
      return {
        requestId: r.requestId,
        residentId: r.residentId,
        studentId: a?.studentId ?? null,
        studentName: `${a?.student?.user?.firstName || ''} ${a?.student?.user?.lastName || ''}`.trim(),
        rollNumber: a?.student?.registrationNumber || '',
        currentHostel: curRoom?.floor?.block?.hostel?.name || null,
        currentRoom: curRoom?.roomNumber || null,
        currentBed: a?.bed?.bedLabel || null,
        requestedHostel: req?.floor?.block?.hostel?.name || null,
        requestedRoom: req?.roomNumber || null,
        reason: r.reason,
        status: r.status,
        createdAt: r.createdAt,
      };
    });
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
    if (st === 'open') {
      qb.andWhere('complaint.status IN (:...openStatuses)', { openStatuses: OPEN_COMPLAINT_STATUSES });
    } else if (st && st !== 'all') {
      qb.andWhere('LOWER(complaint.status) = :complaintStatus', { complaintStatus: st });
    }
    return qb;
  }

  async getComplaints(status?: string) {
    const rows = await this.buildComplaintsQuery(status).getMany();
    return rows.map((c: any) => {
      const a = c.resident?.allocation;
      const room = a?.bed?.room;
      return {
        complaintId: c.complaintId,
        residentId: c.residentId,
        studentId: a?.studentId ?? null,
        studentName: `${a?.student?.user?.firstName || ''} ${a?.student?.user?.lastName || ''}`.trim(),
        rollNumber: a?.student?.registrationNumber || '',
        hostel: room?.floor?.block?.hostel?.name || null,
        room: room?.roomNumber || null,
        category: c.category,
        description: c.description,
        status: c.status,
        createdAt: c.createdAt,
      };
    });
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
    let settings = await this.settingsRepo.findOne({ where: {} });
    if (!settings) {
      settings = this.settingsRepo.create({
        allocationOpen: true,
        allocationEnabled: true,
        effectiveFrom: new Date(),
      });
      await this.settingsRepo.save(settings);
    }

    return {
      processingFee: 1500,
      hostelFee: 25000,
      applicationDeadline: settings.allocationDeadline ? settings.allocationDeadline.toISOString() : null,
      allocationOpen: settings.allocationOpen,
      academicYear: '2025-2026',
    };
  }

  async updateSettings(dto: {
    allocationOpen?: boolean;
    applicationDeadline?: string;
    processingFee?: number;
    hostelFee?: number;
  }) {
    let settings = await this.settingsRepo.findOne({ where: {} });
    if (!settings) {
      settings = this.settingsRepo.create({
        allocationOpen: dto.allocationOpen ?? true,
        allocationEnabled: dto.allocationOpen ?? true,
        allocationDeadline: dto.applicationDeadline ? new Date(dto.applicationDeadline) : null,
        effectiveFrom: new Date(),
      });
    } else {
      if (dto.allocationOpen !== undefined) {
        settings.allocationOpen = dto.allocationOpen;
        settings.allocationEnabled = dto.allocationOpen;
      }
      if (dto.applicationDeadline !== undefined) {
        settings.allocationDeadline = dto.applicationDeadline ? new Date(dto.applicationDeadline) : null;
      }
    }

    await this.settingsRepo.save(settings);

    return {
      processingFee: dto.processingFee ?? 1500,
      hostelFee: dto.hostelFee ?? 25000,
      applicationDeadline: settings.allocationDeadline ? settings.allocationDeadline.toISOString() : null,
      allocationOpen: settings.allocationOpen,
      academicYear: '2025-2026',
    };
  }
}
