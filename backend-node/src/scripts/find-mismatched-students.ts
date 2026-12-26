import 'reflect-metadata';
import dotenv from 'dotenv';
dotenv.config();

import fs from 'fs';
import path from 'path';
import { AppDataSource } from '../config/database';
import { Student } from '../entities/Student';
import { SimulatedUniversityRecord } from '../entities/SimulatedUniversityRecord';
import {
  normalizeCnic,
  normalizeRollNumber,
} from '../services/university-verification.service';

async function main() {
  const apply = process.argv.includes('--apply');
  console.log(`=== Find Mismatched Students (${apply ? 'APPLY MODE' : 'DRY RUN MODE'}) ===\n`);

  await AppDataSource.initialize();

  try {
    const students = await AppDataSource.getRepository(Student).find({
      relations: ['user'],
      order: { studentId: 'ASC' },
    });
    const simRecords = await AppDataSource.getRepository(SimulatedUniversityRecord).find();

    const byCnic = new Map<string, SimulatedUniversityRecord>();
    const byRoll = new Map<string, SimulatedUniversityRecord>();
    const byPair = new Map<string, SimulatedUniversityRecord>();

    for (const r of simRecords) {
      const c = normalizeCnic(r.cnic);
      const roll = normalizeRollNumber(r.rollNumber);
      byCnic.set(c, r);
      byRoll.set(roll, r);
      byPair.set(`${c}::${roll}`, r);
    }

    interface MismatchInfo {
      studentId: number;
      userId: number;
      email: string;
      cnic: string;
      registrationNumber: string;
      cnicMatch: string;
      rollMatch: string;
    }

    const mismatched: MismatchInfo[] = [];

    for (const s of students) {
      const c = normalizeCnic(s.cnic);
      const roll = normalizeRollNumber(s.registrationNumber);
      const exact = byPair.get(`${c}::${roll}`);
      if (!exact) {
        const cRec = byCnic.get(c);
        const rRec = byRoll.get(roll);
        mismatched.push({
          studentId: s.studentId,
          userId: s.userId,
          email: s.user?.email || '(none)',
          cnic: s.cnic,
          registrationNumber: s.registrationNumber,
          cnicMatch: cRec ? `${cRec.fullName} (${cRec.rollNumber})` : 'No university record',
          rollMatch: rRec ? `${rRec.fullName} (${rRec.cnic})` : 'No university record',
        });
      }
    }

    console.log(`Total students checked: ${students.length}`);
    console.log(`Mismatched students found: ${mismatched.length}\n`);

    if (mismatched.length === 0) {
      console.log('No mismatched student accounts found.');
      return;
    }

    for (const m of mismatched) {
      console.log(
        `- StudentId=${m.studentId} UserId=${m.userId} Email=${m.email} | CNIC=${m.cnic} (matches: ${m.cnicMatch}) | Roll=${m.registrationNumber} (matches: ${m.rollMatch})`
      );
    }

    if (!apply) {
      console.log('\nDry run complete. No records were modified. Re-run with --apply to delete these accounts.');
      return;
    }

    const filesToDelete: string[] = [];

    await AppDataSource.transaction(async (manager) => {
      const studentIds = mismatched.map((m) => m.studentId);
      const userIds = mismatched.map((m) => m.userId);

      // Collect document & slip file paths before deleting DB rows
      const docs: Array<{ StoredName: string; StudentId: number }> = await manager.query(
        `SELECT StudentId, StoredName FROM student_documents WHERE StudentId IN (?)`,
        [studentIds]
      );
      for (const d of docs) {
        filesToDelete.push(
          path.join(process.cwd(), 'uploads', 'student-documents', String(d.StudentId), d.StoredName)
        );
      }

      const slips: Array<{ SlipStoredName: string }> = await manager.query(
        `SELECT ps.SlipStoredName FROM payment_submissions ps
         INNER JOIN Challans c ON c.ChallanId = ps.ChallanId
         LEFT JOIN Applications a ON a.ApplicationId = c.ApplicationId
         LEFT JOIN Residents r ON r.ResidentId = c.ResidentId
         LEFT JOIN Allocations al ON al.AllocationId = r.AllocationId
         WHERE c.StudentId IN (?) OR a.StudentId IN (?) OR al.StudentId IN (?)`,
        [studentIds, studentIds, studentIds]
      );
      for (const sl of slips) {
        if (sl.SlipStoredName) {
          filesToDelete.push(path.join(process.cwd(), 'uploads', 'payment-slips', sl.SlipStoredName));
        }
      }

      // Free beds held by these students' allocations
      const beds: Array<{ BedId: number }> = await manager.query(
        `SELECT DISTINCT BedId FROM Allocations WHERE StudentId IN (?) AND IsActive = 1 AND IsDeleted = 0`,
        [studentIds]
      );

      await manager.query(`DELETE FROM Notifications WHERE UserId IN (?)`, [userIds]);
      await manager.query(
        `DELETE ps FROM payment_submissions ps
         INNER JOIN Challans c ON c.ChallanId = ps.ChallanId
         LEFT JOIN Applications a ON a.ApplicationId = c.ApplicationId
         WHERE c.StudentId IN (?) OR a.StudentId IN (?)`,
        [studentIds, studentIds]
      );
      await manager.query(
        `DELETE c FROM Challans c
         LEFT JOIN Applications a ON a.ApplicationId = c.ApplicationId
         WHERE c.StudentId IN (?) OR a.StudentId IN (?)`,
        [studentIds, studentIds]
      );
      await manager.query(
        `DELETE h FROM ApplicationStatusHistory h
         INNER JOIN Applications a ON a.ApplicationId = h.ApplicationId
         WHERE a.StudentId IN (?)`,
        [studentIds]
      );
      await manager.query(
        `DELETE p FROM ApplicationHostelPreferences p
         INNER JOIN Applications a ON a.ApplicationId = p.ApplicationId
         WHERE a.StudentId IN (?)`,
        [studentIds]
      );
      await manager.query(
        `DELETE mr FROM merit_results mr
         INNER JOIN Applications a ON a.ApplicationId = mr.ApplicationId
         WHERE a.StudentId IN (?)`,
        [studentIds]
      );
      await manager.query(
        `DELETE r FROM Residents r
         INNER JOIN Allocations al ON al.AllocationId = r.AllocationId
         WHERE al.StudentId IN (?)`,
        [studentIds]
      );
      await manager.query(`DELETE FROM Allocations WHERE StudentId IN (?)`, [studentIds]);
      await manager.query(`DELETE FROM Applications WHERE StudentId IN (?)`, [studentIds]);
      await manager.query(`DELETE FROM student_documents WHERE StudentId IN (?)`, [studentIds]);
      await manager.query(`DELETE FROM student_hostel_forms WHERE StudentId IN (?)`, [studentIds]);
      await manager.query(`DELETE FROM UniversityStudentRecords WHERE StudentId IN (?)`, [studentIds]);
      await manager.query(`DELETE FROM StudentProfiles WHERE StudentId IN (?)`, [studentIds]);
      await manager.query(`DELETE FROM RoomChangeRequests WHERE StudentId IN (?)`, [studentIds]);
      await manager.query(`DELETE FROM Complaints WHERE StudentId IN (?)`, [studentIds]);
      await manager.query(`DELETE FROM Students WHERE StudentId IN (?)`, [studentIds]);
      await manager.query(`DELETE FROM Users WHERE UserId IN (?)`, [userIds]);

      for (const b of beds) {
        await manager.query(
          `UPDATE Beds SET Status = 'Available' WHERE BedId = ? AND Status IN ('Reserved', 'Occupied')`,
          [b.BedId]
        );
      }
    });

    for (const f of filesToDelete) {
      try {
        if (fs.existsSync(f)) fs.unlinkSync(f);
      } catch (e) {
        console.warn(`Could not delete file ${f}:`, (e as any)?.message);
      }
    }

    console.log(`\nApplied cleanup: deleted ${mismatched.length} mismatched student account(s).`);
  } finally {
    await AppDataSource.destroy();
  }
}

main().catch((err) => {
  console.error('Error:', err);
  process.exit(1);
});
