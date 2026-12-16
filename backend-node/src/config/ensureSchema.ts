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
}
