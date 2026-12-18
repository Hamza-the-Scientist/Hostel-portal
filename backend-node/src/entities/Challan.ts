import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('Challans')
export class Challan {
  @PrimaryGeneratedColumn({ name: 'ChallanId' })
  challanId!: number;

  @Column({ name: 'FeeId', type: 'int', nullable: true })
  feeId!: number | null;

  @Column({ name: 'ResidentId', type: 'int', nullable: true })
  residentId!: number | null;

  @Column({ name: 'StudentId', type: 'int', nullable: true })
  studentId!: number | null;

  @Column({ name: 'ApplicationId', type: 'int', nullable: true })
  applicationId!: number | null;

  @Column({ name: 'Type', type: 'varchar', length: 30, default: 'AnnualResidentFee' })
  type!: 'ProcessingFee' | 'FinalAllocationFee' | 'AnnualResidentFee';

  @Column({ name: 'AcademicYearId', type: 'int', nullable: true })
  academicYearId!: number | null;

  @Column({ name: 'AcademicYear', type: 'varchar', length: 20, nullable: true })
  academicYear!: string | null;

  @Column({ name: 'ChallanNumber', type: 'varchar', length: 50, unique: true })
  challanNumber!: string;

  @Column({ name: 'Amount', type: 'decimal', precision: 10, scale: 2, nullable: true })
  amount!: number | null;

  @Column({ name: 'Status', type: 'varchar', length: 30, default: 'Issued' })
  status!: string; // Issued | SlipSubmitted | Verified | Expired | Cancelled

  @Column({ name: 'IssuedAt', type: 'datetime', nullable: true })
  issuedAt!: Date | null;

  @Column({ name: 'DueDate', type: 'date' })
  dueDate!: string;

  @Column({ name: 'DueAt', type: 'datetime', nullable: true })
  dueAt!: Date | null;

  @Column({ name: 'PaymentMethod', type: 'varchar', length: 20, nullable: true })
  paymentMethod!: 'Manual' | 'Gateway' | null;

  @Column({ name: 'TransactionReference', type: 'varchar', length: 150, nullable: true })
  transactionReference!: string | null;

  @Column({ name: 'GatewayPayload', type: 'longtext', nullable: true })
  gatewayPayload!: string | null;

  @Column({ name: 'PaymentDate', type: 'datetime', nullable: true })
  paymentDate!: Date | null;

  @Column({ name: 'Notes', type: 'varchar', length: 1000, nullable: true })
  notes!: string | null;

  @Column({ name: 'RejectionReason', type: 'varchar', length: 1000, nullable: true })
  rejectionReason!: string | null;

  @Column({ name: 'VerifiedBy', type: 'int', nullable: true })
  verifiedBy!: number | null;

  @Column({ name: 'VerifiedAt', type: 'datetime', nullable: true })
  verifiedAt!: Date | null;

  @CreateDateColumn({ name: 'CreatedAt' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'UpdatedAt' })
  updatedAt!: Date;
}
