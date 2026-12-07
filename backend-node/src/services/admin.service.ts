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
    const totalApplicants = await this.appRepo.count();

    // 4. availableSeats: COUNT(*) from beds WHERE isOccupied = false (not actively allocated)
    const availableSeats = await this.bedRepo
      .createQueryBuilder('bed')
      .leftJoin(
        'bed.allocations',
        'alloc',
        'alloc.isActive = :isActive AND alloc.isDeleted = :isDeleted',
        { isActive: true, isDeleted: false }
      )
      .where('bed.isActive = :bedActive AND bed.isDeleted = :bedDeleted', {
        bedActive: true,
        bedDeleted: false,
      })
      .andWhere('alloc.allocationId IS NULL')
      .getCount();

    // 5. pendingApplications: COUNT(*) from applications WHERE status = 'Pending' or 'InProcessing' / 'Submitted' / 'UnderReview'
    const pendingApplications = await this.appRepo.count({
      where: [
        { status: 'Pending' },
        { status: 'InProcessing' },
        { status: 'In Processing' },
        { status: 'Submitted' },
        { status: 'UnderReview' },
      ],
    });

    // 6. pendingPayments: COUNT(*) from processing_fees WHERE status = 'Pending'
    const pendingPayments = await this.feeRepo.count({
      where: { status: 'Pending' },
    });

    // 7. roomChangeRequests: COUNT(*) from room_change_requests
    const roomChangeRequests = await this.roomChangeRepo.count();

    // 8. openComplaints: COUNT(*) from complaints WHERE status = 'Open' or 'Submitted'
    const openComplaints = await this.complaintRepo.count({
      where: [{ status: 'Open' }, { status: 'Submitted' }],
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
  async getApplications(filter: { status?: string; search?: string } = {}) {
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

    if (filter.status && filter.status !== 'All' && filter.status !== 'All Statuses') {
      qb.andWhere('app.status = :status', { status: filter.status });
    }

    if (filter.search) {
      const term = `%${filter.search.trim()}%`;
      qb.andWhere(
        '(student.cnic LIKE :term OR student.registrationNumber LIKE :term OR CONCAT(user.firstName, " ", user.lastName) LIKE :term)',
        { term }
      );
    }

    const apps = await qb.getMany();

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

  // ── Rooms ────────────────────────────────────────────────────────────────────
  async getRooms(hostelId?: number) {
    const qb = this.roomRepo
      .createQueryBuilder('room')
      .leftJoinAndSelect('room.floor', 'floor')
      .leftJoinAndSelect('floor.block', 'block')
      .leftJoinAndSelect('block.hostel', 'hostel')
      .leftJoinAndSelect('room.beds', 'bed')
      .where('room.isDeleted = :isDeleted', { isDeleted: false })
      .orderBy('room.roomId', 'ASC');

    if (hostelId) {
      qb.andWhere('block.hostelId = :hostelId', { hostelId });
    }

    const rooms = await qb.getMany();

    return rooms.map((r) => ({
      roomId: r.roomId,
      hostelId: r.floor?.block?.hostelId,
      hostelName: r.floor?.block?.hostel?.name || '',
      block: r.floor?.block?.blockName || 'Block A',
      floor: r.floor?.floorNumber ?? 1,
      number: r.roomNumber,
      roomNumber: r.roomNumber,
      roomType: r.roomType,
      totalBeds: r.beds ? r.beds.filter((b) => !b.isDeleted && b.isActive).length : 0,
      isUnderMaintenance: !r.isActive,
      isActive: r.isActive,
    }));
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
