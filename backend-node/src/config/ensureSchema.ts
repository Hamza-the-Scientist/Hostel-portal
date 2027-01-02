import { AppDataSource } from './database';

async function addColumnIfMissing(table: string, column: string, definition: string) {
  const rows: any[] = await AppDataSource.query(
    `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [table, column]
  );
  if (rows.length === 0) {
    await AppDataSource.query(`ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` ${definition}`);
  }
}

async function addIndexIfMissing(table: string, indexName: string, ddl: string) {
  const rows: any[] = await AppDataSource.query(
    `SELECT INDEX_NAME FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ?`,
    [table, indexName]
  );
  if (rows.length === 0) {
    await AppDataSource.query(ddl);
  }
}

export async function ensureSchema(): Promise<void> {
  // 1. ApplicationStatusHistory table
  await AppDataSource.query(`
    CREATE TABLE IF NOT EXISTS \`ApplicationStatusHistory\` (
      \`HistoryId\` INT NOT NULL AUTO_INCREMENT,
      \`ApplicationId\` INT NOT NULL,
      \`AdminUserId\` INT NULL,
      \`AdminName\` VARCHAR(150) NULL,
      \`OldStatus\` VARCHAR(50) NULL,
      \`NewStatus\` VARCHAR(50) NOT NULL,
      \`Reason\` VARCHAR(1000) NULL,
      \`CreatedAt\` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
      PRIMARY KEY (\`HistoryId\`),
      INDEX \`IDX_AppStatusHistory_AppId\` (\`ApplicationId\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);

  // 2. Applications columns
  await AppDataSource.query(
    `ALTER TABLE \`Applications\` MODIFY COLUMN \`Status\` VARCHAR(40) NOT NULL DEFAULT 'Submitted'`
  );
  await addColumnIfMissing('Applications', 'AdminRemarks', 'TEXT NULL');

  // 3. ProcessingFees columns
  await AppDataSource.query(
    `ALTER TABLE \`ProcessingFees\` MODIFY COLUMN \`Status\` VARCHAR(30) NOT NULL DEFAULT 'Pending'`
  );
  await addColumnIfMissing('ProcessingFees', 'VerifiedBy', 'INT NULL');
  await addColumnIfMissing('ProcessingFees', 'VerifiedAt', 'DATETIME NULL');

  // 4. AdminSettings AnnualResidentFee
  await addColumnIfMissing('AdminSettings', 'AnnualResidentFee', 'DECIMAL(10,2) NOT NULL DEFAULT 25000.00');

  // 5. Challans columns & unique constraint (one annual challan per resident per academic year)
  await AppDataSource.query(`ALTER TABLE \`Challans\` MODIFY COLUMN \`FeeId\` INT NULL`);
  await addColumnIfMissing('Challans', 'ResidentId', 'INT NULL');
  await addColumnIfMissing('Challans', 'AcademicYearId', 'INT NULL');
  await addColumnIfMissing('Challans', 'Amount', 'DECIMAL(10,2) NULL');
  await addColumnIfMissing('Challans', 'Status', "VARCHAR(30) NOT NULL DEFAULT 'Pending'");
  await addColumnIfMissing('Challans', 'PaymentMethod', 'VARCHAR(20) NULL');
  await addColumnIfMissing('Challans', 'TransactionReference', 'VARCHAR(150) NULL');
  await addColumnIfMissing('Challans', 'GatewayPayload', 'LONGTEXT NULL');
  await addColumnIfMissing('Challans', 'PaymentDate', 'DATETIME NULL');
  await addColumnIfMissing('Challans', 'Notes', 'VARCHAR(1000) NULL');
  await addColumnIfMissing('Challans', 'RejectionReason', 'VARCHAR(1000) NULL');
  await addColumnIfMissing('Challans', 'VerifiedBy', 'INT NULL');
  await addColumnIfMissing('Challans', 'VerifiedAt', 'DATETIME NULL');

  await addIndexIfMissing(
    'Challans',
    'UQ_Challans_Resident_AcademicYear',
    'ALTER TABLE `Challans` ADD UNIQUE INDEX `UQ_Challans_Resident_AcademicYear` (`ResidentId`, `AcademicYearId`)'
  );

  // 6. SimulatedUniversityRecords AdmissionCategory
  await addColumnIfMissing(
    'SimulatedUniversityRecords',
    'AdmissionCategory',
    "VARCHAR(20) NOT NULL DEFAULT 'Merit'"
  );

  // 7. student_hostel_forms (one row per student)
  await AppDataSource.query(`
    CREATE TABLE IF NOT EXISTS \`student_hostel_forms\` (
      \`FormId\` INT NOT NULL AUTO_INCREMENT,
      \`StudentId\` INT NOT NULL,
      \`ApplicantType\` VARCHAR(20) NOT NULL DEFAULT 'Fresh',
      \`FatherName\` VARCHAR(150) NULL,
      \`Surname\` VARCHAR(100) NULL,
      \`PassportNo\` VARCHAR(50) NULL,
      \`VisaValidUpto\` DATE NULL,
      \`DateOfBirth\` DATE NULL,
      \`Religion\` VARCHAR(60) NULL,
      \`Nationality\` VARCHAR(60) NULL,
      \`CandidateContactNo\` VARCHAR(20) NULL,
      \`GuardianName\` VARCHAR(150) NULL,
      \`GuardianProfession\` VARCHAR(150) NULL,
      \`GuardianNicNo\` VARCHAR(20) NULL,
      \`PermanentAddress\` TEXT NULL,
      \`PostalAddress\` TEXT NULL,
      \`HomeTelephoneNo\` VARCHAR(20) NULL,
      \`GuardianMobileNo\` VARCHAR(20) NULL,
      \`DeclarationAccepted\` TINYINT(1) NOT NULL DEFAULT 0,
      \`DeclarationAcceptedAt\` DATETIME NULL,
      \`Status\` VARCHAR(20) NOT NULL DEFAULT 'Draft',
      \`SubmittedAt\` DATETIME NULL,
      \`CreatedAt\` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
      \`UpdatedAt\` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
      PRIMARY KEY (\`FormId\`),
      UNIQUE INDEX \`UQ_student_hostel_forms_studentId\` (\`StudentId\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);

  // 8. student_documents (unique per studentId + type)
  await AppDataSource.query(`
    CREATE TABLE IF NOT EXISTS \`student_documents\` (
      \`DocumentId\` INT NOT NULL AUTO_INCREMENT,
      \`StudentId\` INT NOT NULL,
      \`Type\` VARCHAR(30) NOT NULL,
      \`OriginalName\` VARCHAR(255) NOT NULL,
      \`StoredName\` VARCHAR(255) NOT NULL,
      \`MimeType\` VARCHAR(100) NOT NULL,
      \`SizeBytes\` INT NOT NULL,
      \`HasThumbnail\` TINYINT(1) NOT NULL DEFAULT 0,
      \`UploadedAt\` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
      \`UpdatedAt\` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
      PRIMARY KEY (\`DocumentId\`),
      UNIQUE INDEX \`UQ_student_documents_student_type\` (\`StudentId\`, \`Type\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);

  // 9. Step A & B: Applications (AcademicYear, ConfirmedAt, ConfirmedSnapshot, unique cycle, status migration)
  await addColumnIfMissing('Applications', 'AcademicYear', "VARCHAR(20) NOT NULL DEFAULT '2025-2026'");
  await addColumnIfMissing('Applications', 'ConfirmedAt', 'DATETIME NULL');
  await addColumnIfMissing('Applications', 'ConfirmedSnapshot', 'LONGTEXT NULL');
  await addIndexIfMissing(
    'Applications',
    'UQ_Applications_Student_AcademicYear',
    'ALTER TABLE `Applications` ADD UNIQUE INDEX `UQ_Applications_Student_AcademicYear` (`StudentId`, `AcademicYear`)'
  );

  // Migrate old application status values to the new ApplicationStatus enum
  await AppDataSource.query(`UPDATE \`Applications\` SET \`Status\` = 'ProcessingFeePending' WHERE \`Status\` IN ('NotProcessed', 'Not Processed')`);
  await AppDataSource.query(`UPDATE \`Applications\` SET \`Status\` = 'UnderProcess' WHERE \`Status\` IN ('InProcessing', 'In Processing', 'Submitted', 'UnderReview', 'Eligible')`);
  await AppDataSource.query(`UPDATE \`Applications\` SET \`Status\` = 'RoomAllocatedFeePending' WHERE \`Status\` IN ('RoomAllocated', 'Room Allocated')`);
  await AppDataSource.query(`UPDATE \`Applications\` SET \`Status\` = 'ResidentActive' WHERE \`Status\` IN ('AllocationComplete', 'Allocation Complete')`);
  await AppDataSource.query(`UPDATE \`Applications\` SET \`Status\` = 'Waitlisted' WHERE \`Status\` IN ('RoomNotAssigned', 'Room Not Assigned', 'Ineligible', 'Rejected')`);

  // 10. UniversityStudentRecords.Cpn & SimulatedUniversityRecords.Cpn
  await addColumnIfMissing('UniversityStudentRecords', 'Cpn', 'DECIMAL(5,2) NULL');
  await addColumnIfMissing('SimulatedUniversityRecords', 'Cpn', 'DECIMAL(5,2) NULL');
  await AppDataSource.query(`
    UPDATE \`UniversityStudentRecords\` usr
    INNER JOIN \`Students\` s ON s.\`StudentId\` = usr.\`StudentId\`
    INNER JOIN \`SimulatedUniversityRecords\` sim ON sim.\`Cnic\` = s.\`Cnic\`
    SET usr.\`Cpn\` = sim.\`Cpn\`
    WHERE usr.\`Cpn\` IS NULL AND sim.\`Cpn\` IS NOT NULL
  `);

  // 11. student_documents review columns
  await addColumnIfMissing('student_documents', 'ReviewStatus', "VARCHAR(20) NOT NULL DEFAULT 'Pending'");
  await addColumnIfMissing('student_documents', 'ReviewNote', 'VARCHAR(1000) NULL');
  await addColumnIfMissing('student_documents', 'ReviewedBy', 'INT NULL');
  await addColumnIfMissing('student_documents', 'ReviewedAt', 'DATETIME NULL');

  // 12. Beds.Status (Available | Reserved | Occupied | Maintenance) + migrate from IsActive + Allocations
  const bedStatusCol: any[] = await AppDataSource.query(
    `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'Beds' AND COLUMN_NAME = 'Status'`
  );
  if (bedStatusCol.length === 0) {
    await AppDataSource.query(`ALTER TABLE \`Beds\` ADD COLUMN \`Status\` VARCHAR(20) NOT NULL DEFAULT 'Available'`);
    await AppDataSource.query(`
      UPDATE \`Beds\` b
      LEFT JOIN \`Allocations\` a ON a.\`BedId\` = b.\`BedId\` AND a.\`IsActive\` = 1 AND a.\`IsDeleted\` = 0
      LEFT JOIN \`Residents\` r ON r.\`AllocationId\` = a.\`AllocationId\` AND r.\`IsCurrentResident\` = 1
      SET b.\`Status\` = CASE
        WHEN b.\`IsActive\` = 0 THEN 'Maintenance'
        WHEN r.\`ResidentId\` IS NOT NULL THEN 'Occupied'
        WHEN a.\`AllocationId\` IS NOT NULL THEN 'Reserved'
        ELSE 'Available'
      END
    `);
  }

  // ── AdminSettings payment & bank columns (Step A) ──
  const settingsCols: Array<{ col: string; def: string }> = [
    { col: 'FinalAllocationFee', def: 'DECIMAL(10,2) NOT NULL DEFAULT 12000.00' },
    { col: 'AllocationPaymentDeadlineDays', def: 'INT NOT NULL DEFAULT 7' },
    { col: 'BankName', def: "VARCHAR(150) NOT NULL DEFAULT 'HBL - University of Sindh Branch, Jamshoro'" },
    { col: 'AccountTitle', def: "VARCHAR(150) NOT NULL DEFAULT 'University of Sindh Hostel Account'" },
    { col: 'AccountNumberOrIban', def: "VARCHAR(100) NOT NULL DEFAULT 'PK00HABB0000000000000000'" },
    { col: 'BranchName', def: "VARCHAR(150) NOT NULL DEFAULT 'Jamshoro Campus Branch'" },
    { col: 'PaymentInstructions', def: 'TEXT NULL' },
  ];
  for (const s of settingsCols) {
    const exists: Array<{ COLUMN_NAME: string }> = await AppDataSource.query(
      `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'AdminSettings' AND COLUMN_NAME = ?`,
      [s.col]
    );
    if (exists.length === 0) {
      await AppDataSource.query(`ALTER TABLE \`AdminSettings\` ADD COLUMN \`${s.col}\` ${s.def}`);
    }
  }
  await AppDataSource.query(
    `UPDATE \`AdminSettings\` SET \`PaymentInstructions\` = 'Deposit the challan amount at any designated bank branch and upload the stamped deposit slip with transaction ID.' WHERE \`PaymentInstructions\` IS NULL`
  );

  // ── Challans extensions (Step B) ──
  const challanCols: Array<{ col: string; def: string }> = [
    { col: 'StudentId', def: 'INT NULL' },
    { col: 'ApplicationId', def: 'INT NULL' },
    { col: 'Type', def: "VARCHAR(30) NOT NULL DEFAULT 'AnnualResidentFee'" },
    { col: 'AcademicYear', def: 'VARCHAR(20) NULL' },
    { col: 'IssuedAt', def: 'DATETIME NULL' },
    { col: 'DueAt', def: 'DATETIME NULL' },
  ];
  for (const c of challanCols) {
    const exists: Array<{ COLUMN_NAME: string }> = await AppDataSource.query(
      `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'Challans' AND COLUMN_NAME = ?`,
      [c.col]
    );
    if (exists.length === 0) {
      await AppDataSource.query(`ALTER TABLE \`Challans\` ADD COLUMN \`${c.col}\` ${c.def}`);
    }
  }

  // Backfill StudentId, AcademicYear, IssuedAt, DueAt on existing Challans rows
  await AppDataSource.query(`
    UPDATE \`Challans\` c
    LEFT JOIN \`Residents\` r ON r.\`ResidentId\` = c.\`ResidentId\`
    LEFT JOIN \`Allocations\` a ON a.\`AllocationId\` = r.\`AllocationId\`
    LEFT JOIN \`AcademicYears\` ay ON ay.\`AcademicYearId\` = c.\`AcademicYearId\`
    SET
      c.\`StudentId\` = COALESCE(c.\`StudentId\`, a.\`StudentId\`),
      c.\`AcademicYear\` = COALESCE(c.\`AcademicYear\`, ay.\`Label\`),
      c.\`IssuedAt\` = COALESCE(c.\`IssuedAt\`, c.\`CreatedAt\`),
      c.\`DueAt\` = COALESCE(c.\`DueAt\`, CONCAT(c.\`DueDate\`, ' 23:59:59'))
  `);
  await AppDataSource.query(`UPDATE \`Challans\` SET \`Status\` = 'Issued' WHERE \`Status\` IN ('Pending', 'Rejected')`);
  await AppDataSource.query(`UPDATE \`Challans\` SET \`Status\` = 'SlipSubmitted' WHERE \`Status\` = 'Paid'`);

  const uqChallanAppType: Array<{ INDEX_NAME: string }> = await AppDataSource.query(
    `SELECT INDEX_NAME FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'Challans' AND INDEX_NAME = 'UQ_Challans_Application_Type'`
  );
  if (uqChallanAppType.length === 0) {
    await AppDataSource.query(
      `ALTER TABLE \`Challans\` ADD UNIQUE INDEX \`UQ_Challans_Application_Type\` (\`ApplicationId\`, \`Type\`)`
    );
  }

  // ── payment_submissions table (Step B) ──
  await AppDataSource.query(`
    CREATE TABLE IF NOT EXISTS \`payment_submissions\` (
      \`SubmissionId\` INT NOT NULL AUTO_INCREMENT,
      \`ChallanId\` INT NOT NULL,
      \`TransactionRef\` VARCHAR(60) NOT NULL,
      \`DepositDate\` DATE NOT NULL,
      \`OriginalName\` VARCHAR(255) NOT NULL,
      \`StoredName\` VARCHAR(255) NOT NULL,
      \`MimeType\` VARCHAR(100) NOT NULL,
      \`SizeBytes\` INT NOT NULL,
      \`Status\` VARCHAR(20) NOT NULL DEFAULT 'Submitted',
      \`RejectionReason\` VARCHAR(1000) NULL,
      \`SubmittedAt\` DATETIME NOT NULL,
      \`VerifiedBy\` INT NULL,
      \`VerifiedAt\` DATETIME NULL,
      \`PaymentMethod\` VARCHAR(20) NOT NULL DEFAULT 'Manual',
      \`GatewayPayload\` LONGTEXT NULL,
      \`CreatedAt\` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
      \`UpdatedAt\` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
      PRIMARY KEY (\`SubmissionId\`),
      KEY \`IDX_payment_submissions_challan\` (\`ChallanId\`),
      KEY \`IDX_payment_submissions_txref\` (\`TransactionRef\`),
      CONSTRAINT \`FK_payment_submissions_challan\` FOREIGN KEY (\`ChallanId\`) REFERENCES \`Challans\` (\`ChallanId\`) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);

  // ── hostel_district_quotas table (Step B) ──
  await AppDataSource.query(`
    CREATE TABLE IF NOT EXISTS \`hostel_district_quotas\` (
      \`QuotaId\` INT NOT NULL AUTO_INCREMENT,
      \`HostelId\` INT NOT NULL,
      \`District\` VARCHAR(100) NOT NULL,
      \`Seats\` INT NOT NULL DEFAULT 0,
      \`CreatedAt\` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
      \`UpdatedAt\` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
      PRIMARY KEY (\`QuotaId\`),
      UNIQUE KEY \`UQ_hostel_district_quota\` (\`HostelId\`, \`District\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);

  // ── merit_results table (Step C) ──
  const mrCols: Array<{ COLUMN_NAME: string }> = await AppDataSource.query(
    `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'merit_results' AND COLUMN_NAME = 'MeritResultId'`
  );
  if (mrCols.length === 0) {
    await AppDataSource.query(`DROP TABLE IF EXISTS \`merit_results\``);
  }
  await AppDataSource.query(`
    CREATE TABLE IF NOT EXISTS \`merit_results\` (
      \`MeritResultId\` INT NOT NULL AUTO_INCREMENT,
      \`ApplicationId\` INT NOT NULL,
      \`AcademicYear\` VARCHAR(20) NOT NULL,
      \`MeritScore\` DECIMAL(5,2) NULL,
      \`Rank\` INT NULL,
      \`WaitlistRank\` INT NULL,
      \`Eligible\` TINYINT(1) NOT NULL DEFAULT 0,
      \`IneligibleReason\` VARCHAR(500) NULL,
      \`AllocatedHostelId\` INT NULL,
      \`GeneratedAt\` DATETIME NOT NULL,
      \`CreatedAt\` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
      \`UpdatedAt\` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
      PRIMARY KEY (\`MeritResultId\`),
      UNIQUE KEY \`UQ_merit_results_app_year\` (\`ApplicationId\`, \`AcademicYear\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);

  // ── Allocations extensions (Step D & F) ──
  const allocCols: Array<{ col: string; def: string }> = [
    { col: 'Status', def: "VARCHAR(20) NOT NULL DEFAULT 'Confirmed'" },
    { col: 'DeadlineAt', def: 'DATETIME NULL' },
    { col: 'ActiveStudentId', def: 'INT NULL' },
    { col: 'ActiveBedId', def: 'INT NULL' },
  ];
  for (const ac of allocCols) {
    const exists: Array<{ COLUMN_NAME: string }> = await AppDataSource.query(
      `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'Allocations' AND COLUMN_NAME = ?`,
      [ac.col]
    );
    if (exists.length === 0) {
      await AppDataSource.query(`ALTER TABLE \`Allocations\` ADD COLUMN \`${ac.col}\` ${ac.def}`);
    }
  }
  await AppDataSource.query(`
    UPDATE \`Allocations\`
    SET
      \`ActiveStudentId\` = CASE WHEN \`IsActive\` = 1 AND \`IsDeleted\` = 0 THEN \`StudentId\` ELSE NULL END,
      \`ActiveBedId\` = CASE WHEN \`IsActive\` = 1 AND \`IsDeleted\` = 0 THEN \`BedId\` ELSE NULL END
    WHERE \`IsActive\` = 1 AND \`IsDeleted\` = 0 AND (\`ActiveStudentId\` IS NULL OR \`ActiveBedId\` IS NULL)
  `);
  const uqActiveStu: Array<{ INDEX_NAME: string }> = await AppDataSource.query(
    `SELECT INDEX_NAME FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'Allocations' AND INDEX_NAME = 'UQ_Allocations_ActiveStudent'`
  );
  if (uqActiveStu.length === 0) {
    await AppDataSource.query(`ALTER TABLE \`Allocations\` ADD UNIQUE INDEX \`UQ_Allocations_ActiveStudent\` (\`ActiveStudentId\`)`);
  }
  const uqActiveBed: Array<{ INDEX_NAME: string }> = await AppDataSource.query(
    `SELECT INDEX_NAME FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'Allocations' AND INDEX_NAME = 'UQ_Allocations_ActiveBed'`
  );
  if (uqActiveBed.length === 0) {
    await AppDataSource.query(`ALTER TABLE \`Allocations\` ADD UNIQUE INDEX \`UQ_Allocations_ActiveBed\` (\`ActiveBedId\`)`);
  }

  // ── Residents.CardToken (Step F) ──
  const resTokenCol: Array<{ COLUMN_NAME: string }> = await AppDataSource.query(
    `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'Residents' AND COLUMN_NAME = 'CardToken'`
  );
  if (resTokenCol.length === 0) {
    await AppDataSource.query(`ALTER TABLE \`Residents\` ADD COLUMN \`CardToken\` VARCHAR(64) NULL`);
    await AppDataSource.query(`ALTER TABLE \`Residents\` ADD UNIQUE INDEX \`UQ_Residents_CardToken\` (\`CardToken\`)`);
  }

  // ── Hostels.WardenEmail (Step A) ──
  const wardenEmailCol: Array<{ COLUMN_NAME: string }> = await AppDataSource.query(
    `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'Hostels' AND COLUMN_NAME = 'WardenEmail'`
  );
  if (wardenEmailCol.length === 0) {
    await AppDataSource.query(`ALTER TABLE \`Hostels\` ADD COLUMN \`WardenEmail\` VARCHAR(150) NULL`);
  }

  // ── district_rules table (Step A) ──
  await AppDataSource.query(`
    CREATE TABLE IF NOT EXISTS \`district_rules\` (
      \`RuleId\` INT NOT NULL AUTO_INCREMENT,
      \`Scope\` VARCHAR(20) NOT NULL,
      \`HostelId\` INT NULL,
      \`DistrictId\` INT NULL,
      \`Effect\` VARCHAR(10) NOT NULL,
      \`Note\` VARCHAR(500) NULL,
      \`IsActive\` TINYINT(1) NOT NULL DEFAULT 1,
      \`CreatedBy\` INT NULL,
      \`CreatedAt\` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
      \`UpdatedAt\` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
      PRIMARY KEY (\`RuleId\`),
      UNIQUE KEY \`UQ_district_rules_scope_hostel_dist\` (\`Scope\`, \`HostelId\`, \`DistrictId\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);

  // ── category_rules table (Step A) ──
  await AppDataSource.query(`
    CREATE TABLE IF NOT EXISTS \`category_rules\` (
      \`RuleId\` INT NOT NULL AUTO_INCREMENT,
      \`Scope\` VARCHAR(20) NOT NULL,
      \`HostelId\` INT NULL,
      \`AdmissionCategory\` VARCHAR(30) NOT NULL,
      \`Effect\` VARCHAR(10) NOT NULL,
      \`Note\` VARCHAR(500) NULL,
      \`IsActive\` TINYINT(1) NOT NULL DEFAULT 1,
      \`CreatedAt\` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
      \`UpdatedAt\` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
      PRIMARY KEY (\`RuleId\`),
      UNIQUE KEY \`UQ_category_rules_scope_hostel_cat\` (\`Scope\`, \`HostelId\`, \`AdmissionCategory\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);

  // ── hostel_district_quotas extensions & hostel_distribution_runs (Step C) ──
  const hdqCols: Array<{ col: string; def: string }> = [
    { col: 'AcademicYear', def: "VARCHAR(20) NOT NULL DEFAULT '2025-2026'" },
    { col: 'DistrictId', def: 'INT NULL' },
    { col: 'ApplicantCount', def: 'INT NOT NULL DEFAULT 0' },
    { col: 'SharePercent', def: 'DECIMAL(6,2) NOT NULL DEFAULT 0.00' },
    { col: 'RawSeats', def: 'DECIMAL(8,2) NOT NULL DEFAULT 0.00' },
    { col: 'RoundedSeats', def: 'INT NOT NULL DEFAULT 0' },
    { col: 'Adjustment', def: 'INT NOT NULL DEFAULT 0' },
    { col: 'SeatsAllocated', def: 'INT NOT NULL DEFAULT 0' },
    { col: 'DistributedAt', def: 'DATETIME NULL' },
    { col: 'DistributedBy', def: 'INT NULL' },
  ];
  for (const hc of hdqCols) {
    const exists: Array<{ COLUMN_NAME: string }> = await AppDataSource.query(
      `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'hostel_district_quotas' AND COLUMN_NAME = ?`,
      [hc.col]
    );
    if (exists.length === 0) {
      await AppDataSource.query(`ALTER TABLE \`hostel_district_quotas\` ADD COLUMN \`${hc.col}\` ${hc.def}`);
    }
  }
  const oldHdqIdx: Array<{ INDEX_NAME: string }> = await AppDataSource.query(
    `SELECT INDEX_NAME FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'hostel_district_quotas' AND INDEX_NAME = 'UQ_hostel_district_quota'`
  );
  if (oldHdqIdx.length > 0) {
    await AppDataSource.query(`ALTER TABLE \`hostel_district_quotas\` DROP INDEX \`UQ_hostel_district_quota\``);
  }

  await AppDataSource.query(`
    CREATE TABLE IF NOT EXISTS \`hostel_distribution_runs\` (
      \`RunId\` INT NOT NULL AUTO_INCREMENT,
      \`HostelId\` INT NOT NULL,
      \`AcademicYear\` VARCHAR(20) NOT NULL,
      \`Capacity\` INT NOT NULL DEFAULT 0,
      \`TotalApplicants\` INT NOT NULL DEFAULT 0,
      \`OpenPoolSeats\` INT NOT NULL DEFAULT 0,
      \`CreatedAt\` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
      \`CreatedBy\` INT NULL,
      PRIMARY KEY (\`RunId\`),
      KEY \`IDX_hdr_hostel_year\` (\`HostelId\`, \`AcademicYear\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);

  // ── allocation_rounds & roundNumber/roundId migrations ────────────────────
  await AppDataSource.query(`
    CREATE TABLE IF NOT EXISTS \`allocation_rounds\` (
      \`RoundId\` INT NOT NULL AUTO_INCREMENT,
      \`AcademicYear\` VARCHAR(20) NOT NULL,
      \`RoundNumber\` INT NOT NULL,
      \`Status\` VARCHAR(30) NOT NULL DEFAULT 'EligibilityPending',
      \`EligibilityRunAt\` DATETIME NULL,
      \`MeritGeneratedAt\` DATETIME NULL,
      \`AllocatedAt\` DATETIME NULL,
      \`DeadlineAt\` DATETIME NULL,
      \`ClosedAt\` DATETIME NULL,
      \`SummaryJson\` JSON NULL,
      \`CreatedBy\` INT NULL,
      \`CreatedAt\` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
      \`UpdatedAt\` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
      PRIMARY KEY (\`RoundId\`),
      UNIQUE KEY \`UQ_allocation_rounds_year_num\` (\`AcademicYear\`, \`RoundNumber\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);

  const mrRoundCol: Array<{ COLUMN_NAME: string }> = await AppDataSource.query(
    `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'merit_results' AND COLUMN_NAME = 'RoundNumber'`
  );
  if (mrRoundCol.length === 0) {
    await AppDataSource.query(`ALTER TABLE \`merit_results\` ADD COLUMN \`RoundNumber\` INT NOT NULL DEFAULT 1`);
  }
  const mrDistRankCol: Array<{ COLUMN_NAME: string }> = await AppDataSource.query(
    `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'merit_results' AND COLUMN_NAME = 'DistrictRank'`
  );
  if (mrDistRankCol.length === 0) {
    await AppDataSource.query(`ALTER TABLE \`merit_results\` ADD COLUMN \`DistrictRank\` INT NULL`);
  }
  const oldMrIdx: Array<{ INDEX_NAME: string }> = await AppDataSource.query(
    `SELECT INDEX_NAME FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'merit_results' AND INDEX_NAME = 'UQ_merit_results_app_year'`
  );
  if (oldMrIdx.length > 0) {
    await AppDataSource.query(`ALTER TABLE \`merit_results\` DROP INDEX \`UQ_merit_results_app_year\``);
  }
  const newMrIdx: Array<{ INDEX_NAME: string }> = await AppDataSource.query(
    `SELECT INDEX_NAME FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'merit_results' AND INDEX_NAME = 'UQ_merit_results_app_year_round'`
  );
  if (newMrIdx.length === 0) {
    await AppDataSource.query(
      `ALTER TABLE \`merit_results\` ADD UNIQUE INDEX \`UQ_merit_results_app_year_round\` (\`ApplicationId\`, \`AcademicYear\`, \`RoundNumber\`)`
    );
  }

  const hdqRoundCol: Array<{ COLUMN_NAME: string }> = await AppDataSource.query(
    `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'hostel_district_quotas' AND COLUMN_NAME = 'RoundNumber'`
  );
  if (hdqRoundCol.length === 0) {
    await AppDataSource.query(`ALTER TABLE \`hostel_district_quotas\` ADD COLUMN \`RoundNumber\` INT NOT NULL DEFAULT 1`);
  }
  const oldHdqRoundIdx: Array<{ INDEX_NAME: string }> = await AppDataSource.query(
    `SELECT INDEX_NAME FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'hostel_district_quotas' AND INDEX_NAME = 'UQ_hdq_hostel_year_dist'`
  );
  if (oldHdqRoundIdx.length > 0) {
    await AppDataSource.query(`ALTER TABLE \`hostel_district_quotas\` DROP INDEX \`UQ_hdq_hostel_year_dist\``);
  }
  const newHdqRoundIdx: Array<{ INDEX_NAME: string }> = await AppDataSource.query(
    `SELECT INDEX_NAME FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'hostel_district_quotas' AND INDEX_NAME = 'UQ_hdq_hostel_year_round_dist'`
  );
  if (newHdqRoundIdx.length === 0) {
    await AppDataSource.query(
      `ALTER TABLE \`hostel_district_quotas\` ADD UNIQUE INDEX \`UQ_hdq_hostel_year_round_dist\` (\`HostelId\`, \`AcademicYear\`, \`RoundNumber\`, \`DistrictId\`)`
    );
  }

  const hdrRoundCol: Array<{ COLUMN_NAME: string }> = await AppDataSource.query(
    `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'hostel_distribution_runs' AND COLUMN_NAME = 'RoundNumber'`
  );
  if (hdrRoundCol.length === 0) {
    await AppDataSource.query(`ALTER TABLE \`hostel_distribution_runs\` ADD COLUMN \`RoundNumber\` INT NOT NULL DEFAULT 1`);
  }

  const allocRoundCol: Array<{ COLUMN_NAME: string }> = await AppDataSource.query(
    `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'Allocations' AND COLUMN_NAME = 'RoundId'`
  );
  if (allocRoundCol.length === 0) {
    await AppDataSource.query(`ALTER TABLE \`Allocations\` ADD COLUMN \`RoundId\` INT NULL`);
  }

  // Ensure Round 1 exists for the current active academic year
  const activeAyRows: Array<{ Label: string }> = await AppDataSource.query(
    `SELECT Label FROM AcademicYears WHERE IsActive = 1 LIMIT 1`
  );
  const currentCycle = activeAyRows[0]?.Label || '2025-2026';
  const existingRounds: Array<{ RoundId: number }> = await AppDataSource.query(
    `SELECT RoundId FROM allocation_rounds WHERE AcademicYear = ? LIMIT 1`,
    [currentCycle]
  );
  if (existingRounds.length === 0) {
    await AppDataSource.query(
      `INSERT INTO \`allocation_rounds\` (\`AcademicYear\`, \`RoundNumber\`, \`Status\`) VALUES (?, 1, 'EligibilityPending')`,
      [currentCycle]
    );
  }

  // ── published_merit_lists & published_merit_entries ──────────────────────
  await AppDataSource.query(`
    CREATE TABLE IF NOT EXISTS \`published_merit_lists\` (
      \`PublishId\` INT NOT NULL AUTO_INCREMENT,
      \`RoundId\` INT NOT NULL,
      \`Version\` INT NOT NULL DEFAULT 1,
      \`IsActive\` TINYINT(1) NOT NULL DEFAULT 1,
      \`MaskCnic\` TINYINT(1) NOT NULL DEFAULT 1,
      \`PublishedAt\` DATETIME NOT NULL,
      \`PublishedBy\` INT NULL,
      \`NeedsRepublish\` TINYINT(1) NOT NULL DEFAULT 0,
      \`CreatedAt\` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
      \`UpdatedAt\` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
      PRIMARY KEY (\`PublishId\`),
      KEY \`IDX_pml_round\` (\`RoundId\`, \`IsActive\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);

  await AppDataSource.query(`
    CREATE TABLE IF NOT EXISTS \`published_merit_entries\` (
      \`EntryId\` INT NOT NULL AUTO_INCREMENT,
      \`PublishId\` INT NOT NULL,
      \`Sr\` INT NOT NULL,
      \`Cnic\` VARCHAR(20) NOT NULL,
      \`Department\` VARCHAR(150) NOT NULL,
      \`HostelName\` VARCHAR(150) NOT NULL,
      \`RoomLabel\` VARCHAR(100) NOT NULL,
      \`Status\` VARCHAR(20) NOT NULL,
      \`WaitlistNo\` INT NULL,
      PRIMARY KEY (\`EntryId\`),
      KEY \`IDX_pme_publish\` (\`PublishId\`),
      KEY \`IDX_pme_cnic\` (\`Cnic\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);

  // ── Hostels.AllocationOrder migration ───────────────────────────────────
  const hOrderCol: Array<{ COLUMN_NAME: string }> = await AppDataSource.query(
    `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'Hostels' AND COLUMN_NAME = 'AllocationOrder'`
  );
  if (hOrderCol.length === 0) {
    await AppDataSource.query(`ALTER TABLE \`Hostels\` ADD COLUMN \`AllocationOrder\` INT NOT NULL DEFAULT 0`);
    await AppDataSource.query(`UPDATE \`Hostels\` SET \`AllocationOrder\` = \`HostelId\` WHERE \`AllocationOrder\` = 0`);
  }

  // ── UNIQUE constraints for registration integrity ────────────────────────
  const ensureUniqueIndex = async (table: string, indexName: string, column: string) => {
    const existing: Array<{ INDEX_NAME: string }> = await AppDataSource.query(
      `SELECT INDEX_NAME FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ?`,
      [table, indexName]
    );
    if (existing.length > 0) return;

    const dups: Array<{ cnt: number }> = await AppDataSource.query(
      `SELECT COUNT(*) AS cnt FROM (SELECT \`${column}\` FROM \`${table}\` GROUP BY \`${column}\` HAVING COUNT(*) > 1) t`
    );
    if (Number(dups[0]?.cnt || 0) === 0) {
      try {
        await AppDataSource.query(`ALTER TABLE \`${table}\` ADD UNIQUE INDEX \`${indexName}\` (\`${column}\`)`);
      } catch (err) {
        console.warn(`[ensureSchema] Could not add ${indexName} on ${table}.${column}:`, (err as any)?.message);
      }
    } else {
      console.warn(`[ensureSchema] Skipping ${indexName} on ${table}.${column}: duplicate values exist.`);
    }
  };

  await ensureUniqueIndex('Students', 'UQ_Students_Cnic', 'Cnic');
  await ensureUniqueIndex('Students', 'UQ_Students_RegistrationNumber', 'RegistrationNumber');
  await ensureUniqueIndex('Users', 'UQ_Users_Email', 'Email');

  // ── Complaints & RoomChangeRequests workflow columns ──────────────────────
  const addColIfMissing = async (table: string, col: string, defSql: string) => {
    const exists: Array<{ COLUMN_NAME: string }> = await AppDataSource.query(
      `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
      [table, col]
    );
    if (exists.length === 0) {
      await AppDataSource.query(`ALTER TABLE \`${table}\` ADD COLUMN \`${col}\` ${defSql}`);
    }
  };
  await addColIfMissing('Complaints', 'AdminNote', 'TEXT NULL');
  await addColIfMissing('Complaints', 'StatusHistory', 'JSON NULL');
  await addColIfMissing('Complaints', 'AttachmentStoredName', 'VARCHAR(255) NULL');
  await addColIfMissing('Complaints', 'AttachmentOriginalName', 'VARCHAR(255) NULL');
  await addColIfMissing('Complaints', 'AttachmentMimeType', 'VARCHAR(100) NULL');
  await addColIfMissing('RoomChangeRequests', 'NewBedId', 'INT NULL');
  await addColIfMissing('RoomChangeRequests', 'PreferredBlockId', 'INT NULL');
  await addColIfMissing('RoomChangeRequests', 'PreferredRoomId', 'INT NULL');
  await addColIfMissing('Allocations', 'IsManual', 'TINYINT(1) NOT NULL DEFAULT 0');
  await addColIfMissing('Allocations', 'ManualAssignedBy', 'INT NULL');
  await addColIfMissing('Allocations', 'ManualReason', 'VARCHAR(500) NULL');
  await addColIfMissing('Allocations', 'QuotaOverride', 'TINYINT(1) NOT NULL DEFAULT 0');
  await addColIfMissing('RoomChangeRequests', 'AdminNote', 'TEXT NULL');
  await addColIfMissing('RoomChangeRequests', 'StatusHistory', 'JSON NULL');
  await addColIfMissing('AdminSettings', 'SlideIntervalSeconds', 'INT NOT NULL DEFAULT 6');
  await addColIfMissing('AdminSettings', 'NewsBarEnabled', 'TINYINT(1) NOT NULL DEFAULT 1');
  await addColIfMissing('AdminSettings', 'NewsBarSpeed', 'INT NOT NULL DEFAULT 45');
  await addColIfMissing('Announcements', 'Link', 'VARCHAR(255) NULL');
  await addColIfMissing('Announcements', 'SortOrder', 'INT NOT NULL DEFAULT 1');
  await addColIfMissing('SimulatedUniversityRecords', 'BloodGroup', 'VARCHAR(10) NULL');
  await addColIfMissing('HostelImages', 'SortOrder', 'INT NOT NULL DEFAULT 0');
  await addColIfMissing('HostelImages', 'StoredName', 'VARCHAR(255) NULL');
  await addColIfMissing('HostelImages', 'ThumbName', 'VARCHAR(255) NULL');
  await addColIfMissing('HostelImages', 'MimeType', 'VARCHAR(64) NULL');
  await addColIfMissing('HostelImages', 'SizeBytes', 'INT NULL');

  // ── home_slides table & initial seed ──────────────────────────────────────
  await AppDataSource.query(`
    CREATE TABLE IF NOT EXISTS \`home_slides\` (
      \`SlideId\` INT NOT NULL AUTO_INCREMENT,
      \`SortOrder\` INT NOT NULL DEFAULT 1,
      \`Headline\` VARCHAR(80) NOT NULL,
      \`Subtext\` VARCHAR(220) NOT NULL,
      \`PrimaryButtonLabel\` VARCHAR(30) NULL,
      \`SecondaryButtonLabel\` VARCHAR(30) NULL,
      \`IsActive\` TINYINT(1) NOT NULL DEFAULT 1,
      \`CreatedAt\` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
      \`UpdatedAt\` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
      PRIMARY KEY (\`SlideId\`),
      KEY \`IDX_home_slides_order\` (\`SortOrder\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);

  const existingSlides: Array<{ cnt: number }> = await AppDataSource.query(
    `SELECT COUNT(*) AS cnt FROM \`home_slides\``
  );
  if (Number(existingSlides[0]?.cnt || 0) === 0) {
    const defaults = [
      ['Your Hostel. Your Place. Your University.', 'Apply for hostel accommodation through a transparent, merit-based digital system. Experience comfortable living at the University of Sindh.'],
      ['Smart Living. Seamless Allotment. Campus Life.', 'Easily apply for on-campus housing through an automated, fair, and digital portal designed for students of the University of Sindh.'],
      ['Find Your Home Away From Home.', 'Secure your hostel accommodation with a fast, merit-driven online process and step into an engaging, supportive campus community.'],
      ['Effortless Allotment. Guaranteed Fairness.', 'A unified digital platform ensuring seamless, merit-based hostel reservations and safe, comfortable living across all university blocks.'],
      ['Your Room. Your Community. Simplified.', 'Eliminate paperwork with our automated allotment system connecting you to secure, modern student housing in just a few clicks.'],
    ];
    for (let i = 0; i < defaults.length; i++) {
      await AppDataSource.query(
        `INSERT INTO \`home_slides\` (\`SortOrder\`, \`Headline\`, \`Subtext\`, \`PrimaryButtonLabel\`, \`SecondaryButtonLabel\`, \`IsActive\`) VALUES (?, ?, ?, ?, ?, 1)`,
        [i + 1, defaults[i][0], defaults[i][1], 'Apply for Hostel', 'Explore Hostels']
      );
    }
  }

  // ── PoolSignature on hostel_distribution_runs & performance indexes ─────────
  await addColIfMissing('hostel_distribution_runs', 'PoolSignature', 'VARCHAR(64) NULL');

  const ensureIndex = async (table: string, indexName: string, colsSql: string) => {
    const exists: Array<{ INDEX_NAME: string }> = await AppDataSource.query(
      `SELECT INDEX_NAME FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ?`,
      [table, indexName]
    );
    if (exists.length === 0) {
      try {
        await AppDataSource.query(`CREATE INDEX \`${indexName}\` ON \`${table}\` (${colsSql})`);
      } catch (err) {
        console.warn(`[ensureSchema] Could not create index ${indexName} on ${table}:`, (err as any)?.message);
      }
    }
  };

  await ensureIndex('applications', 'IDX_applications_year_status', '`AcademicYear`, `Status`');
  await ensureIndex('students', 'IDX_students_gender_district', '`Gender`, `DistrictId`');
  await ensureIndex('district_rules', 'IDX_district_rules_scope_hostel', '`Scope`, `HostelId`');
  await ensureIndex('category_rules', 'IDX_category_rules_scope_hostel', '`Scope`, `HostelId`');
  await ensureIndex('beds', 'IDX_beds_status_room', '`Status`, `RoomId`');
  await ensureIndex('allocations', 'IDX_allocations_active_bed', '`IsActive`, `BedId`');
  await ensureIndex('hostel_district_quotas', 'IDX_hdq_hostel_year_round', '`HostelId`, `AcademicYear`, `RoundNumber`');
  await ensureIndex('merit_results', 'IDX_merit_results_year_round', '`AcademicYear`, `RoundNumber`');
  await ensureIndex('merit_results', 'IDX_merit_results_year_round_rank', '`AcademicYear`, `RoundNumber`, `Rank`');
  await ensureIndex('allocations', 'IDX_allocations_round_active', '`RoundId`, `IsActive`');
  await ensureIndex('payment_submissions', 'IDX_payment_submissions_status', '`Status`');
  await ensureIndex('challans', 'IDX_challans_app_type', '`ApplicationId`, `Type`');

  // ── student_feedback table (Part 4) ────────────────────────────────────────
  await AppDataSource.query(`
    CREATE TABLE IF NOT EXISTS \`student_feedback\` (
      \`FeedbackId\` INT NOT NULL AUTO_INCREMENT,
      \`StudentId\` INT NOT NULL,
      \`Type\` VARCHAR(20) NOT NULL DEFAULT 'Portal',
      \`HostelId\` INT NULL,
      \`Rating\` INT NULL,
      \`Message\` TEXT NOT NULL,
      \`Status\` VARCHAR(20) NOT NULL DEFAULT 'New',
      \`ReadAt\` DATETIME NULL,
      \`ArchivedAt\` DATETIME NULL,
      \`CreatedAt\` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
      \`UpdatedAt\` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
      PRIMARY KEY (\`FeedbackId\`),
      INDEX \`IDX_student_feedback_status\` (\`Status\`),
      INDEX \`IDX_student_feedback_student\` (\`StudentId\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);
}
