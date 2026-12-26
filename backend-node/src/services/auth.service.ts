import bcrypt from 'bcrypt';
import { AppDataSource } from '../config/database';
import { User } from '../entities/User';
import { Student } from '../entities/Student';
import { StudentProfile } from '../entities/StudentProfile';
import { UniversityStudentRecord } from '../entities/UniversityStudentRecord';
import { District } from '../entities/District';
import { Department } from '../entities/Department';
import { Program } from '../entities/Program';
import { generateJwtToken } from './jwt.service';
import {
  normalizeCnic,
  normalizeRollNumber,
  universityVerificationService,
} from './university-verification.service';

export interface RegisterStudentDto {
  email: string;
  password: string;
  phoneNumber?: string;
  registrationNumber: string;
  cnic: string;
}

export class AuthService {
  private userRepo = AppDataSource.getRepository(User);
  private studentRepo = AppDataSource.getRepository(Student);

  async loginStudent(cnic: string, pass: string) {
    const cleanCnic = normalizeCnic(cnic);
    if (!/^\d{13}$/.test(cleanCnic) || !pass) {
      throw { status: 401, code: 'INVALID_CREDENTIALS', message: 'Invalid CNIC or password.' };
    }

    const student = await this.studentRepo.findOne({
      where: { cnic: cleanCnic },
      relations: ['user'],
    });

    if (!student || !student.user) {
      throw { status: 401, code: 'INVALID_CREDENTIALS', message: 'Invalid CNIC or password.' };
    }

    const user = student.user;
    if (user.role !== 'Student' || !user.isActive) {
      throw { status: 401, code: 'INVALID_CREDENTIALS', message: 'Invalid CNIC or password.' };
    }

    const isValid = await bcrypt.compare(pass, user.passwordHash);
    if (!isValid) {
      throw { status: 401, code: 'INVALID_CREDENTIALS', message: 'Invalid CNIC or password.' };
    }

    const token = generateJwtToken(user);

    return {
      token,
      userId: user.userId,
      firstName: user.firstName,
      lastName: user.lastName,
      email: user.email,
      role: user.role,
    };
  }

  async loginAdmin(email: string, pass: string) {
    const cleanEmail = (email || '').trim().toLowerCase();
    if (!cleanEmail || !pass) {
      throw { status: 401, code: 'INVALID_CREDENTIALS', message: 'Invalid email or password.' };
    }

    const user = await this.userRepo.findOne({ where: { email: cleanEmail } });
    if (!user || !user.isActive) {
      throw { status: 401, code: 'INVALID_CREDENTIALS', message: 'Invalid email or password.' };
    }

    if (user.role !== 'Admin' && user.role !== 'SuperAdmin') {
      throw { status: 401, code: 'INVALID_CREDENTIALS', message: 'Invalid email or password.' };
    }

    const isValid = await bcrypt.compare(pass, user.passwordHash);
    if (!isValid) {
      throw { status: 401, code: 'INVALID_CREDENTIALS', message: 'Invalid email or password.' };
    }

    const token = generateJwtToken(user);

    return {
      token,
      userId: user.userId,
      firstName: user.firstName,
      lastName: user.lastName,
      email: user.email,
      role: user.role,
    };
  }

  async registerStudent(data: RegisterStudentDto) {
    const cleanCnic = normalizeCnic(data.cnic);
    const cleanRoll = normalizeRollNumber(data.registrationNumber);
    const cleanEmail = (data.email || '').trim().toLowerCase();

    if (!/^\d{13}$/.test(cleanCnic)) {
      throw {
        status: 400,
        code: 'VALIDATION_ERROR',
        message: 'CNIC must be exactly 13 digits.',
        errors: { cnic: ['CNIC must be exactly 13 digits.'] },
      };
    }

    if (!cleanRoll) {
      throw {
        status: 400,
        code: 'VALIDATION_ERROR',
        message: 'Roll Number is required.',
        errors: { registrationNumber: ['Roll Number is required.'] },
      };
    }

    // 1. Verify BOTH CNIC and Roll Number match the SAME university record
    const simRecord = await universityVerificationService.findByCnicAndRoll(cleanCnic, cleanRoll);
    if (!simRecord) {
      throw {
        status: 400,
        code: 'VERIFICATION_FAILED',
        message:
          'We could not verify these details. The CNIC and Roll Number must belong to the same University of Sindh student.',
      };
    }

    // 2. Check if already registered (CNIC or Roll Number) or email already used
    const existingStudent = await this.studentRepo.findOne({
      where: [{ cnic: simRecord.cnic }, { registrationNumber: simRecord.rollNumber }],
    });
    if (existingStudent) {
      throw {
        status: 409,
        code: 'ALREADY_REGISTERED',
        message: 'This student is already registered. Please sign in.',
      };
    }

    const existingUser = await this.userRepo.findOne({ where: { email: cleanEmail } });
    if (existingUser) {
      throw {
        status: 409,
        code: 'EMAIL_IN_USE',
        message: 'This email is already in use.',
      };
    }

    // 3. Create User + Student + StudentProfile + UniversityStudentRecord atomically
    const nameParts = simRecord.fullName.trim().split(/\s+/);
    const officialFirstName = nameParts[0] || 'Student';
    const officialLastName = nameParts.slice(1).join(' ') || '';

    const passwordHash = await bcrypt.hash(data.password, 10);

    try {
      const savedUser = await AppDataSource.transaction(async (manager) => {
        const userRepo = manager.getRepository(User);
        const studentRepo = manager.getRepository(Student);
        const districtRepo = manager.getRepository(District);
        const deptRepo = manager.getRepository(Department);
        const progRepo = manager.getRepository(Program);
        const profileRepo = manager.getRepository(StudentProfile);
        const recordRepo = manager.getRepository(UniversityStudentRecord);

        const newUser = userRepo.create({
          email: cleanEmail,
          passwordHash,
          firstName: officialFirstName,
          lastName: officialLastName,
          role: 'Student',
          isActive: true,
          phoneNumber: data.phoneNumber ? data.phoneNumber.trim() : null,
        });
        await userRepo.save(newUser);

        let district = await districtRepo.findOne({ where: { name: simRecord.district } });
        if (!district) {
          district = districtRepo.create({
            name: simRecord.district,
            province: simRecord.province || 'Sindh',
          });
          await districtRepo.save(district);
        }

        let department = await deptRepo.findOne({ where: { name: simRecord.department } });
        if (!department) {
          department = deptRepo.create({
            name: simRecord.department,
            code: simRecord.department.substring(0, 5).toUpperCase(),
          });
          await deptRepo.save(department);
        }

        let program = await progRepo.findOne({ where: { name: simRecord.academicProgram } });
        if (!program) {
          program = progRepo.create({
            name: simRecord.academicProgram,
            code: simRecord.academicProgram.substring(0, 5).toUpperCase(),
            departmentId: department.departmentId,
            degreeType: simRecord.degreeType || 'BS',
          });
          await progRepo.save(program);
        }

        const newStudent = studentRepo.create({
          userId: newUser.userId,
          cnic: simRecord.cnic,
          registrationNumber: simRecord.rollNumber,
          gender: simRecord.gender,
          dateOfBirth: simRecord.dateOfBirth,
          districtId: district.districtId,
        });
        await studentRepo.save(newStudent);

        const newProfile = profileRepo.create({
          studentId: newStudent.studentId,
          homeAddress: simRecord.address,
          city: simRecord.district,
          photoUrl: simRecord.profilePictureUrl,
          guardianName: simRecord.fatherName,
        });
        await profileRepo.save(newProfile);

        const newRecord = recordRepo.create({
          studentId: newStudent.studentId,
          departmentId: department.departmentId,
          programId: program.programId,
          semester: simRecord.currentSemester,
          cgpa: simRecord.cgpa,
          cpn: simRecord.cpn,
          isVerified: true,
          verifiedAt: new Date(),
          verifiedBy: 'SYSTEM_VERIFICATION_GATE',
        });
        await recordRepo.save(newRecord);

        return newUser;
      });

      const token = generateJwtToken(savedUser);

      return {
        token,
        userId: savedUser.userId,
        firstName: savedUser.firstName,
        lastName: savedUser.lastName,
        email: savedUser.email,
        role: savedUser.role,
      };
    } catch (err: any) {
      if (err?.code === 'ER_DUP_ENTRY' || err?.errno === 1062) {
        const msg = String(err?.sqlMessage || err?.message || '').toLowerCase();
        if (msg.includes('email') || msg.includes('uq_users_email')) {
          throw {
            status: 409,
            code: 'EMAIL_IN_USE',
            message: 'This email is already in use.',
          };
        }
        throw {
          status: 409,
          code: 'ALREADY_REGISTERED',
          message: 'This student is already registered. Please sign in.',
        };
      }
      throw err;
    }
  }
}
