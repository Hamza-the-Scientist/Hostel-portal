import 'dotenv/config';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import sharp from 'sharp';
import { AppDataSource } from '../config/database';
import { ensureSchema } from '../config/ensureSchema';
import { ApplicationStatus } from '../domain/application-status';
import { AcademicYear } from '../entities/AcademicYear';
import { AdminSettings } from '../entities/AdminSettings';
import { Allocation } from '../entities/Allocation';
import { Application } from '../entities/Application';
import { ApplicationHostelPreference } from '../entities/ApplicationHostelPreference';
import { ApplicationStatusHistory } from '../entities/ApplicationStatusHistory';
import { Bed } from '../entities/Bed';
import { Block } from '../entities/Block';
import { CategoryRule } from '../entities/CategoryRule';
import { Challan } from '../entities/Challan';
import { Department } from '../entities/Department';
import { District } from '../entities/District';
import { DistrictRule } from '../entities/DistrictRule';
import { Floor } from '../entities/Floor';
import { Hostel } from '../entities/Hostel';
import { PaymentSubmission } from '../entities/PaymentSubmission';
import { Program } from '../entities/Program';
import { Resident } from '../entities/Resident';
import { Room } from '../entities/Room';
import { SimulatedUniversityRecord } from '../entities/SimulatedUniversityRecord';
import { Student } from '../entities/Student';
import { StudentDocument, StudentDocumentType } from '../entities/StudentDocument';
import { StudentHostelForm } from '../entities/StudentHostelForm';
import { StudentProfile } from '../entities/StudentProfile';
import { UniversityStudentRecord } from '../entities/UniversityStudentRecord';
import { User } from '../entities/User';
import { EligibilityService } from '../services/eligibility.service';
import {
  DEMO_APPLICANTS,
  DEMO_BLOCKED_STUDENTS,
  DEMO_EXTRA_APPLICANTS,
  DEMO_RESIDENTS,
  DEMO_UNREGISTERED_RECORDS,
  DemoPersonSeed,
  EXTRA_APPLICANTS,
  FRESH_SEATS_PER_GENDER,
  STUDENT_DEMO_PASSWORD,
} from './demo-data';

const DOC_UPLOAD_ROOT = path.resolve(__dirname, '..', '..', 'uploads', 'student-documents');
const SLIP_UPLOAD_ROOT = path.resolve(__dirname, '..', '..', 'uploads', 'payment-slips');

async function generateInitialsImage(initials: string, subtitle: string): Promise<Buffer> {
  const safeInit = initials.replace(/[<>&"']/g, '');
  const safeSub = subtitle.replace(/[<>&"']/g, '');
  const svg = `
    <svg width="400" height="400" xmlns="http://www.w3.org/2000/svg">
      <rect width="400" height="400" fill="#ffffff"/>
      <rect x="16" y="16" width="368" height="368" rx="24" fill="#f8fafc" stroke="#015C3A" stroke-width="6"/>
      <circle cx="200" cy="165" r="82" fill="#015C3A"/>
      <text x="200" y="188" font-family="Arial, sans-serif" font-size="68" font-weight="bold" fill="#ffffff" text-anchor="middle">${safeInit}</text>
      <text x="200" y="305" font-family="Arial, sans-serif" font-size="24" font-weight="bold" fill="#015C3A" text-anchor="middle">${safeSub}</text>
    </svg>
  `;
  return sharp(Buffer.from(svg)).jpeg({ quality: 88 }).toBuffer();
}

async function ensureStudentDocs(
  studentId: number,
  initials: string,
  requiredTypes: StudentDocumentType[],
  reviewStatus: 'Accepted' | 'Pending' = 'Accepted'
) {
  const docRepo = AppDataSource.getRepository(StudentDocument);
  const dir = path.join(DOC_UPLOAD_ROOT, String(studentId));
  fs.mkdirSync(dir, { recursive: true });

  for (const docType of requiredTypes) {
    const existing = await docRepo.findOne({ where: { studentId, type: docType } });
    if (existing) continue;

    const buf = await generateInitialsImage(initials, docType);
    const storedName = `${crypto.randomUUID()}.jpg`;
    fs.writeFileSync(path.join(dir, storedName), buf);

    let hasThumbnail = false;
    if (docType === 'Photo') {
      const base = path.basename(storedName, path.extname(storedName));
      const thumbPath = path.join(dir, `${base}_thumb.jpg`);
      await sharp(buf).resize(160, 160, { fit: 'cover', position: 'centre' }).jpeg({ quality: 85 }).toFile(thumbPath);
      hasThumbnail = true;
    }

    await docRepo.save(
      docRepo.create({
        studentId,
        type: docType,
        originalName: `${docType.toLowerCase()}.jpg`,
        storedName,
        mimeType: 'image/jpeg',
        sizeBytes: buf.length,
        hasThumbnail,
        reviewStatus,
      })
    );
  }
}

async function ensureVerifiedChallanWithSlip(params: {
  studentId: number;
  applicationId: number;
  type: 'ProcessingFee' | 'FinalAllocationFee';
  academicYear: string;
  academicYearId: number;
  challanNumber: string;
  amount: number;
  txRef: string;
  adminUserId: number;
  initials: string;
}) {
  const challanRepo = AppDataSource.getRepository(Challan);
  const subRepo = AppDataSource.getRepository(PaymentSubmission);

  let challan = await challanRepo.findOne({
    where: { applicationId: params.applicationId, type: params.type },
  });
  if (!challan) {
    const dupNum = await challanRepo.findOne({ where: { challanNumber: params.challanNumber } });
    const finalNo = dupNum ? `${params.challanNumber}-${params.applicationId}` : params.challanNumber;
    const now = new Date();
    const due = new Date(now.getTime() + 7 * 86400000);
    challan = await challanRepo.save(
      challanRepo.create({
        studentId: params.studentId,
        applicationId: params.applicationId,
        type: params.type,
        academicYearId: params.academicYearId,
        academicYear: params.academicYear,
        challanNumber: finalNo,
        amount: params.amount,
        status: 'Verified',
        issuedAt: new Date(now.getTime() - 5 * 86400000),
        dueDate: due.toISOString().slice(0, 10),
        dueAt: due,
        paymentDate: now,
        verifiedAt: now,
        verifiedBy: params.adminUserId,
        paymentMethod: 'Manual',
        transactionReference: params.txRef,
      })
    );
  } else if (challan.status !== 'Verified') {
    challan.status = 'Verified';
    challan.verifiedAt = new Date();
    challan.verifiedBy = params.adminUserId;
    await challanRepo.save(challan);
  }

  const savedChallan = challan;
  const existingSub = await subRepo.findOne({ where: { challanId: savedChallan.challanId } });
  if (!existingSub) {
    const slipDir = path.join(SLIP_UPLOAD_ROOT, String(params.studentId));
    fs.mkdirSync(slipDir, { recursive: true });
    const slipBuf = await generateInitialsImage(params.initials, `${params.type} Slip`);
    const storedName = `${crypto.randomUUID()}.jpg`;
    fs.writeFileSync(path.join(slipDir, storedName), slipBuf);

    await subRepo.save(
      subRepo.create({
        challanId: savedChallan.challanId,
        transactionRef: params.txRef,
        depositDate: new Date().toISOString().slice(0, 10),
        originalName: `${params.type.toLowerCase()}_slip.jpg`,
        storedName,
        mimeType: 'image/jpeg',
        sizeBytes: slipBuf.length,
        status: 'Verified',
        submittedAt: new Date(),
        verifiedBy: params.adminUserId,
        verifiedAt: new Date(),
        paymentMethod: 'Manual',
      })
    );
  }
}

async function ensureDepartment(name: string): Promise<Department> {
  const repo = AppDataSource.getRepository(Department);
  const all = await repo.find();
  const found = all.find((d) => d.name.toLowerCase() === name.toLowerCase());
  if (found) return found;
  return repo.save(repo.create({ name, code: name.slice(0, 4).toUpperCase() }));
}

async function ensureProgram(name: string, deptId: number): Promise<Program> {
  const repo = AppDataSource.getRepository(Program);
  const all = await repo.find();
  const found = all.find((p) => p.name.toLowerCase() === name.toLowerCase());
  if (found) return found;
  const code = `${name.replace(/[^A-Za-z]/g, '').slice(0, 6).toUpperCase()}-${deptId}`;
  return repo.save(repo.create({ departmentId: deptId, name, code, degreeType: 'BS' }));
}

async function createFreshRoomWithBeds(hostel: Hostel, preferredRoomNo: string): Promise<Bed> {
  const blockRepo = AppDataSource.getRepository(Block);
  const floorRepo = AppDataSource.getRepository(Floor);
  const roomRepo = AppDataSource.getRepository(Room);
  const bedRepo = AppDataSource.getRepository(Bed);

  let block = await blockRepo.findOne({ where: { hostelId: hostel.hostelId } });
  if (!block) {
    block = await blockRepo.save(blockRepo.create({ hostelId: hostel.hostelId, blockName: 'Block A' }));
  }

  let floor = await floorRepo.findOne({ where: { blockId: block.blockId } });
  if (!floor) {
    floor = await floorRepo.save(floorRepo.create({ blockId: block.blockId, floorNumber: 1 }));
  }

  let roomNo = preferredRoomNo;
  let suffix = 1;
  while (await roomRepo.findOne({ where: { floorId: floor.floorId, roomNumber: roomNo } })) {
    roomNo = `${preferredRoomNo}-${suffix++}`;
  }

  const room = await roomRepo.save(
    roomRepo.create({
      floorId: floor.floorId,
      roomNumber: roomNo,
      roomType: 'Double',
      isActive: true,
      isDeleted: false,
    })
  );

  const b1 = await bedRepo.save(bedRepo.create({ roomId: room.roomId, bedLabel: 'Bed A', status: 'Available', isActive: true, isDeleted: false }));
  await bedRepo.save(bedRepo.create({ roomId: room.roomId, bedLabel: 'Bed B', status: 'Available', isActive: true, isDeleted: false }));
  return b1;
}

async function getOrCreateAvailableBedInHostel(hostel: Hostel, preferredRoomNo: string): Promise<Bed> {
  const existingAvail = await AppDataSource.getRepository(Bed)
    .createQueryBuilder('b')
    .innerJoinAndSelect('b.room', 'r')
    .innerJoin('r.floor', 'f')
    .innerJoin('f.block', 'bl')
    .where('bl.hostelId = :hid', { hid: hostel.hostelId })
    .andWhere('b.isDeleted = 0 AND b.isActive = 1 AND r.isDeleted = 0 AND r.isActive = 1')
    .andWhere("b.status = 'Available'")
    .orderBy('b.bedId', 'ASC')
    .getOne();

  if (existingAvail) return existingAvail;
  return createFreshRoomWithBeds(hostel, preferredRoomNo);
}

async function setExactAvailableBeds(
  gender: 'Male' | 'Female',
  targets: Array<{ hostel: Hostel; targetCount: number }>
) {
  const bedRepo = AppDataSource.getRepository(Bed);

  // First ensure each target hostel has at least targetCount Available beds
  for (const t of targets) {
    let safety = 0;
    while (safety++ < 25) {
      const count = await bedRepo
        .createQueryBuilder('b')
        .innerJoin('b.room', 'r')
        .innerJoin('r.floor', 'f')
        .innerJoin('f.block', 'bl')
        .where('bl.hostelId = :hid', { hid: t.hostel.hostelId })
        .andWhere("b.isDeleted = 0 AND b.isActive = 1 AND r.isDeleted = 0 AND r.isActive = 1 AND b.status = 'Available'")
        .getCount();
      if (count >= t.targetCount) break;
      await createFreshRoomWithBeds(t.hostel, `DEMO-${t.hostel.hostelId}-${count + 1}`);
    }
  }

  // Now walk all Available beds of this gender; keep exact targetCount per target hostel, mark any extras as Maintenance
  const allAvail = await bedRepo
    .createQueryBuilder('b')
    .innerJoinAndSelect('b.room', 'r')
    .innerJoinAndSelect('r.floor', 'f')
    .innerJoinAndSelect('f.block', 'bl')
    .innerJoinAndSelect('bl.hostel', 'h')
    .where('h.gender = :gender AND h.isDeleted = 0 AND h.isActive = 1', { gender })
    .andWhere("b.isDeleted = 0 AND b.isActive = 1 AND r.isDeleted = 0 AND r.isActive = 1 AND b.status = 'Available'")
    .orderBy('b.bedId', 'ASC')
    .getMany();

  const keptByHostel = new Map<number, number>();
  const targetMap = new Map<number, number>(targets.map((t) => [t.hostel.hostelId, t.targetCount]));

  for (const b of allAvail) {
    const hid = b.room.floor.block.hostelId;
    const limit = targetMap.get(hid) || 0;
    const cur = keptByHostel.get(hid) || 0;
    if (cur < limit) {
      keptByHostel.set(hid, cur + 1);
    } else {
      b.status = 'Maintenance';
      b.isActive = false;
      await bedRepo.save(b);
    }
  }

  await AppDataSource.query(`UPDATE Beds SET IsActive = 0 WHERE Status = 'Maintenance'`);
}

async function main() {
  console.log('=== SEEDING REALISTIC DEMO DATA ===');
  await AppDataSource.initialize();
  await ensureSchema();

  const [activeYear, settings, adminUser, allDistricts, allHostels, activeCatRules] = await Promise.all([
    AppDataSource.getRepository(AcademicYear).findOne({ where: { isActive: true } }),
    AppDataSource.getRepository(AdminSettings).findOne({ where: {} }),
    AppDataSource.getRepository(User).findOne({ where: { role: 'Admin' } }),
    AppDataSource.getRepository(District).find(),
    AppDataSource.getRepository(Hostel).find({ where: { isDeleted: false, isActive: true } }),
    AppDataSource.getRepository(CategoryRule).find({ where: { isActive: true } }),
  ]);

  if (!activeYear) throw new Error('No active AcademicYear found');
  if (!adminUser) throw new Error('No Admin user found');

  const academicYear = activeYear.label;
  const academicYearId = activeYear.academicYearId;
  const procFee = Number(settings?.processingFee ?? 100);
  const finalFee = Number(settings?.finalAllocationFee ?? 12000);
  const passwordHash = await bcrypt.hash(STUDENT_DEMO_PASSWORD, 10);

  const distByName = new Map(allDistricts.map((d) => [d.name.trim().toLowerCase(), d]));
  const hostelByName = new Map(allHostels.map((h) => [h.name.trim().toLowerCase(), h]));

  const resolveAllowedCategory = (
    cat: 'Merit' | 'SelfFinance' | 'Evening',
    hostelId: number | null
  ): 'Merit' | 'SelfFinance' | 'Evening' => {
    const blocked = activeCatRules.some(
      (r) =>
        r.effect === 'Block' &&
        r.admissionCategory === cat &&
        (r.scope === 'Global' || (r.scope === 'Hostel' && r.hostelId === hostelId))
    );
    return blocked ? 'Merit' : cat;
  };

  const upsertStudentBase = async (
    p: DemoPersonSeed,
    options: { isResident: boolean; createForm: boolean; createDocs: boolean; docReviewStatus?: 'Accepted' | 'Pending' }
  ) => {
    const dept = await ensureDepartment(p.department);
    const prog = await ensureProgram(p.program, dept.departmentId);
    const dist = distByName.get(p.district.trim().toLowerCase());
    if (!dist) throw new Error(`District not found in Districts table: ${p.district}`);

    const simRepo = AppDataSource.getRepository(SimulatedUniversityRecord);
    let sim = await simRepo.findOne({ where: { cnic: p.cnic } });
    if (!sim) sim = await simRepo.findOne({ where: { rollNumber: p.rollNumber } });
    const bgOptions = ['A+', 'B+', 'O+', 'AB+', 'O-', 'A-', 'B-', null];
    const seedBg = bgOptions[(Number(p.cnic.slice(-2)) || 0) % bgOptions.length];
    if (!sim) {
      sim = simRepo.create({
        fullName: `${p.firstName} ${p.lastName}`,
        cnic: p.cnic,
        rollNumber: p.rollNumber,
        fatherName: p.fatherName,
        address: p.address,
        districtName: dist.name,
        province: 'Sindh',
        departmentName: dept.name,
        programName: prog.name,
        degreeType: p.degreeType,
        semester: p.semester,
        cgpa: p.cgpa,
        cpn: p.cpn,
        gender: p.gender,
        academicYear: String(p.academicYear),
        admissionCategory: p.admissionCategory,
        bloodGroup: seedBg,
      });
    } else {
      sim.fullName = `${p.firstName} ${p.lastName}`;
      sim.districtName = dist.name;
      sim.departmentName = dept.name;
      sim.programName = prog.name;
      sim.semester = p.semester;
      sim.cgpa = p.cgpa;
      sim.cpn = p.cpn;
      sim.gender = p.gender;
      sim.academicYear = String(p.academicYear);
      sim.admissionCategory = p.admissionCategory;
      if (!sim.bloodGroup && seedBg) sim.bloodGroup = seedBg;
    }
    await simRepo.save(sim);

    const userRepo = AppDataSource.getRepository(User);
    let user = await userRepo.findOne({ where: { email: p.email } });
    if (!user) {
      user = await userRepo.save(
        userRepo.create({
          email: p.email,
          passwordHash,
          firstName: p.firstName,
          lastName: p.lastName,
          role: 'Student',
          isActive: true,
          phoneNumber: p.phone,
        })
      );
    }

    const stuRepo = AppDataSource.getRepository(Student);
    let student = await stuRepo.findOne({ where: { cnic: p.cnic } });
    if (!student) student = await stuRepo.findOne({ where: { registrationNumber: p.rollNumber } });
    if (!student) {
      student = await stuRepo.save(
        stuRepo.create({
          userId: user.userId,
          registrationNumber: p.rollNumber,
          cnic: p.cnic,
          gender: p.gender,
          dateOfBirth: p.dateOfBirth,
          districtId: dist.districtId,
          isDeleted: false,
        })
      );
    }

    const profRepo = AppDataSource.getRepository(StudentProfile);
    let prof = await profRepo.findOne({ where: { studentId: student.studentId } });
    if (!prof) {
      await profRepo.save(
        profRepo.create({
          studentId: student.studentId,
          emergencyContact: p.guardianPhone,
          homeAddress: p.address,
          city: dist.name,
          guardianName: p.guardianName,
          guardianPhone: p.guardianPhone,
          guardianRelation: 'Father',
          bloodGroup: 'O+',
        })
      );
    }

    const uniRepo = AppDataSource.getRepository(UniversityStudentRecord);
    let uni = await uniRepo.findOne({ where: { studentId: student.studentId } });
    if (!uni) {
      await uniRepo.save(
        uniRepo.create({
          studentId: student.studentId,
          departmentId: dept.departmentId,
          programId: prog.programId,
          semester: p.semester,
          cgpa: p.cgpa,
          cpn: p.cpn,
          isVerified: true,
          verifiedAt: new Date(),
          verifiedBy: 'UniversityVerificationService',
        })
      );
    } else {
      uni.cpn = p.cpn;
      uni.semester = p.semester;
      await uniRepo.save(uni);
    }

    const applicantType = options.isResident || p.semester >= 2 ? 'ReAllotment' : 'Fresh';
    if (options.createForm) {
      const formRepo = AppDataSource.getRepository(StudentHostelForm);
      let form = await formRepo.findOne({ where: { studentId: student.studentId } });
      if (!form) {
        const now = new Date();
        await formRepo.save(
          formRepo.create({
            studentId: student.studentId,
            applicantType,
            fatherName: p.fatherName,
            surname: p.surname,
            dateOfBirth: p.dateOfBirth,
            religion: 'Islam',
            nationality: 'Pakistani',
            candidateContactNo: p.phone,
            guardianName: p.guardianName,
            guardianProfession: p.guardianProfession,
            guardianNicNo: p.guardianCnic,
            permanentAddress: p.address,
            postalAddress: p.address,
            guardianMobileNo: p.guardianPhone,
            declarationAccepted: true,
            declarationAcceptedAt: now,
            status: 'Submitted',
            submittedAt: now,
          })
        );
      }
    }

    if (options.createDocs) {
      const initials = `${p.firstName[0] || 'S'}${p.lastName[0] || 'U'}`.toUpperCase();
      const reqDocs: StudentDocumentType[] =
        applicantType === 'Fresh'
          ? ['Photo', 'CnicFront', 'CnicBack', 'AdmissionChallan']
          : ['Photo', 'CnicFront', 'CnicBack', 'StudentIdCard'];
      await ensureStudentDocs(student.studentId, initials, reqDocs, options.docReviewStatus || 'Accepted');
    }

    return { user, student, dept, prog, dist };
  };

  // ── GROUP 1: EXISTING RESIDENTS (10 new) ───────────────────────────────────
  console.log('Seeding Group 1: Existing Residents...');
  for (const r of DEMO_RESIDENTS) {
    const hostel = hostelByName.get(r.hostelName.toLowerCase());
    if (!hostel) throw new Error(`Hostel not found: ${r.hostelName}`);

    const { student } = await upsertStudentBase(r, { isResident: true, createForm: true, createDocs: true });

    // Check eligibility dynamically
    const ev = await EligibilityService.evaluate(student.studentId, hostel.hostelId);
    if (!ev.eligible) {
      throw new Error(`Resident seed ${r.rollNumber} violates active rules for ${hostel.name}: ${ev.reasons.join('; ')}`);
    }

    const allocRepo = AppDataSource.getRepository(Allocation);
    const resRepo = AppDataSource.getRepository(Resident);
    const appRepo = AppDataSource.getRepository(Application);
    const prefRepo = AppDataSource.getRepository(ApplicationHostelPreference);
    const histRepo = AppDataSource.getRepository(ApplicationStatusHistory);

    let app = await appRepo.findOne({ where: { studentId: student.studentId, academicYear } });
    if (!app) {
      const now = new Date();
      app = await appRepo.save(
        appRepo.create({
          studentId: student.studentId,
          academicYearId,
          academicYear,
          status: ApplicationStatus.ResidentActive,
          submittedAt: now,
          confirmedAt: now,
        })
      );
      await prefRepo.save(prefRepo.create({ applicationId: app.applicationId, hostelId: hostel.hostelId, preferenceOrder: 1 }));
      await histRepo.save(
        histRepo.create({
          applicationId: app.applicationId,
          oldStatus: ApplicationStatus.PendingConfirmation,
          newStatus: ApplicationStatus.ResidentActive,
          adminUserId: adminUser.userId,
          adminName: `${adminUser.firstName} ${adminUser.lastName}`.trim(),
          reason: 'Demo resident seed (confirmed allocation)',
        })
      );
    }

    let alloc = await allocRepo.findOne({ where: { studentId: student.studentId, isActive: true, isDeleted: false } });
    if (!alloc) {
      const bed = await getOrCreateAvailableBedInHostel(hostel, r.roomPref);
      bed.status = 'Occupied';
      await AppDataSource.getRepository(Bed).save(bed);

      alloc = await allocRepo.save(
        allocRepo.create({
          applicationId: app.applicationId,
          studentId: student.studentId,
          bedId: bed.bedId,
          allocatedAt: new Date(),
          status: 'Confirmed',
          activeStudentId: student.studentId,
          activeBedId: bed.bedId,
          isActive: true,
          isDeleted: false,
        })
      );
    }

    const existingRes = await resRepo.findOne({ where: { allocationId: alloc.allocationId } });
    if (!existingRes) {
      await resRepo.save(
        resRepo.create({
          allocationId: alloc.allocationId,
          checkInDate: new Date().toISOString().slice(0, 10),
          isCurrentResident: true,
          cardToken: crypto.randomBytes(32).toString('hex'),
        })
      );
    }

    const initials = `${r.firstName[0]}${r.lastName[0]}`.toUpperCase();
    await ensureVerifiedChallanWithSlip({
      studentId: student.studentId,
      applicationId: app.applicationId,
      type: 'ProcessingFee',
      academicYear,
      academicYearId,
      challanNumber: `PF-2026-${String(app.applicationId).padStart(6, '0')}`,
      amount: procFee,
      txRef: `TX-RES-PF-${student.studentId}`,
      adminUserId: adminUser.userId,
      initials,
    });
    await ensureVerifiedChallanWithSlip({
      studentId: student.studentId,
      applicationId: app.applicationId,
      type: 'FinalAllocationFee',
      academicYear,
      academicYearId,
      challanNumber: `FA-2026-${String(app.applicationId).padStart(6, '0')}`,
      amount: finalFee,
      txRef: `TX-RES-FA-${student.studentId}`,
      adminUserId: adminUser.userId,
      initials,
    });
  }

  // ── GROUP 2: 28 FEE-VERIFIED APPLICANTS ────────────────────────────────────
  console.log('Seeding Group 2: 28 Fee-Verified Applicants...');
  for (let i = 0; i < DEMO_APPLICANTS.length; i++) {
    const a = DEMO_APPLICANTS[i];
    const prefHostels = a.preferredHostels
      .map((n) => hostelByName.get(n.toLowerCase()))
      .filter((h): h is Hostel => Boolean(h));
    if (prefHostels.length === 0) throw new Error(`No matching preferred hostels for ${a.rollNumber}`);

    const safeSeed: DemoPersonSeed = {
      ...a,
      admissionCategory: resolveAllowedCategory(a.admissionCategory, prefHostels[0].hostelId),
    };
    const { student } = await upsertStudentBase(safeSeed, { isResident: false, createForm: true, createDocs: true });

    const candidateHostels = await EligibilityService.getCandidateHostels(student.studentId);
    if (candidateHostels.length === 0) {
      throw new Error(`Applicant seed ${a.rollNumber} has no eligible candidate hostels.`);
    }

    const appRepo = AppDataSource.getRepository(Application);
    const histRepo = AppDataSource.getRepository(ApplicationStatusHistory);

    let app = await appRepo.findOne({ where: { studentId: student.studentId, academicYear } });
    if (!app) {
      const now = new Date(Date.now() - (DEMO_APPLICANTS.length - i) * 60000);
      app = await appRepo.save(
        appRepo.create({
          studentId: student.studentId,
          academicYearId,
          academicYear,
          status: ApplicationStatus.UnderProcess,
          submittedAt: now,
          confirmedAt: now,
          confirmedSnapshot: { rollNumber: a.rollNumber, district: a.district, cpn: a.cpn },
        })
      );

      await histRepo.save(
        histRepo.create({
          applicationId: app.applicationId,
          oldStatus: ApplicationStatus.ProcessingFeePending,
          newStatus: ApplicationStatus.UnderProcess,
          adminUserId: adminUser.userId,
          adminName: `${adminUser.firstName} ${adminUser.lastName}`.trim(),
          reason: 'Processing fee verified (demo seed)',
        })
      );
    }

    const initials = `${a.firstName[0]}${a.lastName[0]}`.toUpperCase();
    await ensureVerifiedChallanWithSlip({
      studentId: student.studentId,
      applicationId: app.applicationId,
      type: 'ProcessingFee',
      academicYear,
      academicYearId,
      challanNumber: `PF-2026-${String(app.applicationId).padStart(6, '0')}`,
      amount: procFee,
      txRef: `TX-APP-PF-${student.studentId}`,
      adminUserId: adminUser.userId,
      initials,
    });
  }

  // ── GROUP 2B: 38 EXTRA FEE-VERIFIED APPLICANTS (NO PREFERENCES, NO ALLOCATION) ──
  console.log(`Seeding Group 2B: ${EXTRA_APPLICANTS} Extra Fee-Verified Applicants...`);
  const allDistrictRules = await AppDataSource.getRepository(DistrictRule).find({ where: { isActive: true } });
  const distIdByName = new Map<string, number>(allDistricts.map((d) => [d.name.toLowerCase(), d.districtId]));
  const isDistrictGloballyAllowed = (distName: string): boolean => {
    const dId = distIdByName.get(distName.toLowerCase()) ?? null;
    const exact = dId !== null ? allDistrictRules.find((r) => r.scope === 'Global' && r.districtId === dId) : undefined;
    if (exact) return exact.effect === 'Allow';
    const wild = allDistrictRules.find((r) => r.scope === 'Global' && r.districtId === null);
    if (wild) return wild.effect === 'Allow';
    return true;
  };
  const fallbackAllowedDistrict =
    allDistricts.find((d) => isDistrictGloballyAllowed(d.name))?.name || 'Dadu';

  const PAST_UNDER_PROCESS = new Set<string>([
    ApplicationStatus.RoomAllocatedFeePending,
    ApplicationStatus.FinalFeeVerificationPending,
    ApplicationStatus.ResidentActive,
    ApplicationStatus.Waitlisted,
    ApplicationStatus.AllocationExpired,
  ]);

  for (let i = 0; i < DEMO_EXTRA_APPLICANTS.length; i++) {
    const a = DEMO_EXTRA_APPLICANTS[i];
    const genderHostels = allHostels.filter(
      (h) => h.isActive && !h.isDeleted && h.gender.toLowerCase() === a.gender.toLowerCase()
    );
    const refHostelId = genderHostels[0]?.hostelId ?? allHostels[0].hostelId;
    const safeDist = isDistrictGloballyAllowed(a.district) ? a.district : fallbackAllowedDistrict;
    const safeSeed: DemoPersonSeed = {
      ...a,
      district: safeDist,
      admissionCategory: resolveAllowedCategory(a.admissionCategory, refHostelId),
    };

    const { student } = await upsertStudentBase(safeSeed, {
      isResident: false,
      createForm: true,
      createDocs: true,
      docReviewStatus: 'Pending',
    });

    const appRepo = AppDataSource.getRepository(Application);
    const histRepo = AppDataSource.getRepository(ApplicationStatusHistory);

    let app = await appRepo.findOne({ where: { studentId: student.studentId, academicYear } });
    if (app && PAST_UNDER_PROCESS.has(app.status)) {
      continue;
    }

    if (!app) {
      const baseTime = Date.now() - (DEMO_EXTRA_APPLICANTS.length - i) * 60000;
      const tConfirmed = new Date(baseTime - 180000);
      const tFeePending = new Date(baseTime - 120000);
      const tPayVerify = new Date(baseTime - 60000);
      const tUnderProc = new Date(baseTime);

      app = await appRepo.save(
        appRepo.create({
          studentId: student.studentId,
          academicYearId,
          academicYear,
          status: ApplicationStatus.UnderProcess,
          submittedAt: tConfirmed,
          confirmedAt: tConfirmed,
          confirmedSnapshot: {
            rollNumber: safeSeed.rollNumber,
            district: safeSeed.district,
            cpn: safeSeed.cpn,
            admissionCategory: safeSeed.admissionCategory,
          },
        })
      );

      const adminName = `${adminUser.firstName} ${adminUser.lastName}`.trim();
      const historyRows = [
        { oldStatus: ApplicationStatus.PendingConfirmation, newStatus: ApplicationStatus.DetailsConfirmed, reason: 'Details confirmed by student (demo seed)', createdAt: tConfirmed },
        { oldStatus: ApplicationStatus.DetailsConfirmed, newStatus: ApplicationStatus.ProcessingFeePending, reason: 'Processing fee challan issued (demo seed)', createdAt: tFeePending },
        { oldStatus: ApplicationStatus.ProcessingFeePending, newStatus: ApplicationStatus.PaymentVerificationPending, reason: 'Deposit slip submitted by student (demo seed)', createdAt: tPayVerify },
        { oldStatus: ApplicationStatus.PaymentVerificationPending, newStatus: ApplicationStatus.UnderProcess, reason: 'Processing fee verified (demo seed)', createdAt: tUnderProc },
      ];
      for (const hr of historyRows) {
        await histRepo.save(
          histRepo.create({
            applicationId: app.applicationId,
            oldStatus: hr.oldStatus,
            newStatus: hr.newStatus,
            adminUserId: adminUser.userId,
            adminName,
            reason: hr.reason,
            createdAt: hr.createdAt,
          })
        );
      }
    }

    const initials = `${safeSeed.firstName[0]}${safeSeed.lastName[0]}`.toUpperCase();
    await ensureVerifiedChallanWithSlip({
      studentId: student.studentId,
      applicationId: app.applicationId,
      type: 'ProcessingFee',
      academicYear,
      academicYearId,
      challanNumber: `PF-2026-${String(app.applicationId).padStart(6, '0')}`,
      amount: procFee,
      txRef: `TX-EXT-PF-${student.studentId}`,
      adminUserId: adminUser.userId,
      initials,
    });
  }

  // ── GROUP 3: 3 BLOCKED-DISTRICT LOGIN STUDENTS ─────────────────────────────
  console.log('Seeding Group 3: 3 Blocked-District Students...');
  for (const b of DEMO_BLOCKED_STUDENTS) {
    await upsertStudentBase(b, {
      isResident: false,
      createForm: b.profileComplete,
      createDocs: b.profileComplete,
    });
  }

  // ── GROUP 4: 12 NOT-YET-REGISTERED UNIVERSITY RECORDS ──────────────────────
  console.log('Seeding Group 4: 12 Unregistered University Records...');
  const simRepo = AppDataSource.getRepository(SimulatedUniversityRecord);
  for (const u of DEMO_UNREGISTERED_RECORDS) {
    const dept = await ensureDepartment(u.department);
    const prog = await ensureProgram(u.program, dept.departmentId);
    let sim = await simRepo.findOne({ where: { cnic: u.cnic } });
    if (!sim) sim = await simRepo.findOne({ where: { rollNumber: u.rollNumber } });
    if (!sim) {
      await simRepo.save(
        simRepo.create({
          fullName: `${u.firstName} ${u.lastName}`,
          cnic: u.cnic,
          rollNumber: u.rollNumber,
          fatherName: u.fatherName,
          address: u.address,
          districtName: u.district,
          province: 'Sindh',
          departmentName: dept.name,
          programName: prog.name,
          degreeType: u.degreeType,
          semester: u.semester,
          cgpa: u.cgpa,
          cpn: u.cpn,
          gender: u.gender,
          academicYear: String(u.academicYear),
          admissionCategory: u.admissionCategory,
        })
      );
    }
  }

  // ── SEATS: EXACTLY FRESH_SEATS_PER_GENDER MALE + FEMALE AVAILABLE BEDS ──
  const seatsH1 = Math.ceil(FRESH_SEATS_PER_GENDER * 0.6);
  const seatsH2 = FRESH_SEATS_PER_GENDER - seatsH1;
  console.log(`Configuring exact fresh-allocation beds (${FRESH_SEATS_PER_GENDER} Male + ${FRESH_SEATS_PER_GENDER} Female) & allocationOrder...`);
  const maleH1 = hostelByName.get('allama iqbal hostel')!;
  const maleH2 = hostelByName.get('lal shahbaz hostel')!;
  const femH1 = hostelByName.get('marvi girls hostel')!;
  const femH2 = hostelByName.get('undergraduate (u.g) girls hostel')!;

  const hRepo = AppDataSource.getRepository(Hostel);
  await hRepo.update({ hostelId: maleH1.hostelId }, { allocationOrder: 1 });
  await hRepo.update({ hostelId: maleH2.hostelId }, { allocationOrder: 2 });
  await hRepo.update({ hostelId: femH1.hostelId }, { allocationOrder: 1 });
  await hRepo.update({ hostelId: femH2.hostelId }, { allocationOrder: 2 });

  await setExactAvailableBeds('Male', [
    { hostel: maleH1, targetCount: seatsH1 },
    { hostel: maleH2, targetCount: seatsH2 },
  ]);
  await setExactAvailableBeds('Female', [
    { hostel: femH1, targetCount: seatsH1 },
    { hostel: femH2, targetCount: seatsH2 },
  ]);

  // ── SUMMARY & KEPT ACCOUNTS ────────────────────────────────────────────────
  const [totalStudents, totalResidents, totalApps, maleAvail, femaleAvail] = await Promise.all([
    AppDataSource.getRepository(Student).count({ where: { isDeleted: false } }),
    AppDataSource.getRepository(Resident).count({ where: { isCurrentResident: true } }),
    AppDataSource.getRepository(Application).count({ where: { academicYear } }),
    AppDataSource.getRepository(Bed)
      .createQueryBuilder('b')
      .innerJoin('b.room', 'r')
      .innerJoin('r.floor', 'f')
      .innerJoin('f.block', 'bl')
      .innerJoin('bl.hostel', 'h')
      .where("h.gender = 'Male' AND h.isDeleted = 0 AND h.isActive = 1 AND b.isDeleted = 0 AND b.isActive = 1 AND r.isDeleted = 0 AND r.isActive = 1 AND b.status = 'Available'")
      .getCount(),
    AppDataSource.getRepository(Bed)
      .createQueryBuilder('b')
      .innerJoin('b.room', 'r')
      .innerJoin('r.floor', 'f')
      .innerJoin('f.block', 'bl')
      .innerJoin('bl.hostel', 'h')
      .where("h.gender = 'Female' AND h.isDeleted = 0 AND h.isActive = 1 AND b.isDeleted = 0 AND b.isActive = 1 AND r.isDeleted = 0 AND r.isActive = 1 AND b.status = 'Available'")
      .getCount(),
  ]);

  const demoEmails = new Set([
    ...DEMO_RESIDENTS.map((x) => x.email),
    ...DEMO_APPLICANTS.map((x) => x.email),
    ...DEMO_EXTRA_APPLICANTS.map((x) => x.email),
    ...DEMO_BLOCKED_STUDENTS.map((x) => x.email),
  ]);
  const allUsers = await AppDataSource.getRepository(User).find({ order: { userId: 'ASC' } });
  const keptExisting = allUsers.filter((u) => !demoEmails.has(u.email));

  console.log('\nKept existing accounts:', keptExisting.map((u) => `${u.email} (${u.role})`).join(', '));
  console.log('Seed summary:', {
    totalStudents,
    totalResidents,
    totalApplicationsThisCycle: totalApps,
    availableMaleBeds: maleAvail,
    availableFemaleBeds: femaleAvail,
    totalAvailableBeds: maleAvail + femaleAvail,
  });

  await AppDataSource.destroy();
  console.log('=== DEMO SEED COMPLETE ===');
}

main().catch((err) => {
  console.error('Demo seed failed:', err);
  process.exit(1);
});
