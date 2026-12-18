import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';

export type PaymentSubmissionStatus = 'Submitted' | 'Verified' | 'Rejected';

@Entity('payment_submissions')
export class PaymentSubmission {
  @PrimaryGeneratedColumn({ name: 'SubmissionId' })
  submissionId!: number;

  @Column({ name: 'ChallanId', type: 'int' })
  challanId!: number;

  @Column({ name: 'TransactionRef', type: 'varchar', length: 60 })
  transactionRef!: string;

  @Column({ name: 'DepositDate', type: 'date' })
  depositDate!: string;

  @Column({ name: 'OriginalName', type: 'varchar', length: 255 })
  originalName!: string;

  @Column({ name: 'StoredName', type: 'varchar', length: 255 })
  storedName!: string;

  @Column({ name: 'MimeType', type: 'varchar', length: 100 })
  mimeType!: string;

  @Column({ name: 'SizeBytes', type: 'int' })
  sizeBytes!: number;

  @Column({ name: 'Status', type: 'varchar', length: 20, default: 'Submitted' })
  status!: PaymentSubmissionStatus;

  @Column({ name: 'RejectionReason', type: 'varchar', length: 1000, nullable: true })
  rejectionReason!: string | null;

  @Column({ name: 'SubmittedAt', type: 'datetime' })
  submittedAt!: Date;

  @Column({ name: 'VerifiedBy', type: 'int', nullable: true })
  verifiedBy!: number | null;

  @Column({ name: 'VerifiedAt', type: 'datetime', nullable: true })
  verifiedAt!: Date | null;

  @Column({ name: 'PaymentMethod', type: 'varchar', length: 20, default: 'Manual' })
  paymentMethod!: 'Manual' | 'Gateway';

  @Column({ name: 'GatewayPayload', type: 'longtext', nullable: true })
  gatewayPayload!: string | null;

  @CreateDateColumn({ name: 'CreatedAt' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'UpdatedAt' })
  updatedAt!: Date;
}
