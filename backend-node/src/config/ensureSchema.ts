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
}
