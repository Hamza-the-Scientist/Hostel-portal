import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn } from 'typeorm';

@Entity('AdminSettings')
export class AdminSettings {
  @PrimaryGeneratedColumn({ name: 'SettingsId' })
  settingsId!: number;

  @Column({ name: 'AllocationOpen', type: 'boolean', default: true })
  allocationOpen!: boolean;

  @Column({ name: 'AllocationDeadline', type: 'datetime', nullable: true })
  allocationDeadline!: Date | null;

  @Column({ name: 'MaxAllocationPerCycle', type: 'int', default: 100 })
  maxAllocationPerCycle!: number;

  @Column({ name: 'AllocationEnabled', type: 'boolean', default: true })
  allocationEnabled!: boolean;

  @Column({ name: 'EffectiveFrom', type: 'datetime' })
  effectiveFrom!: Date;

  @Column({ name: 'AnnualResidentFee', type: 'decimal', precision: 10, scale: 2, default: 25000 })
  annualResidentFee!: number;

  @Column({ name: 'ProcessingFee', type: 'decimal', precision: 10, scale: 2, default: 100 })
  processingFee!: number;

  @Column({ name: 'FinalAllocationFee', type: 'decimal', precision: 10, scale: 2, default: 12000 })
  finalAllocationFee!: number;

  @Column({ name: 'AllocationPaymentDeadlineDays', type: 'int', default: 7 })
  allocationPaymentDeadlineDays!: number;

  @Column({ name: 'BankName', type: 'varchar', length: 150, default: 'HBL - University of Sindh Branch, Jamshoro' })
  bankName!: string;

  @Column({ name: 'AccountTitle', type: 'varchar', length: 150, default: 'University of Sindh Hostel Account' })
  accountTitle!: string;

  @Column({ name: 'AccountNumberOrIban', type: 'varchar', length: 100, default: 'PK00HABB0000000000000000' })
  accountNumberOrIban!: string;

  @Column({ name: 'BranchName', type: 'varchar', length: 150, default: 'Jamshoro Campus Branch' })
  branchName!: string;

  @Column({ name: 'PaymentInstructions', type: 'text', nullable: true })
  paymentInstructions!: string | null;

  @Column({ name: 'SlideIntervalSeconds', type: 'int', default: 6 })
  slideIntervalSeconds!: number;

  @Column({ name: 'NewsBarEnabled', type: 'boolean', default: true })
  newsBarEnabled!: boolean;

  @Column({ name: 'NewsBarSpeed', type: 'int', default: 45 })
  newsBarSpeed!: number;

  @CreateDateColumn({ name: 'CreatedAt' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'UpdatedAt' })
  updatedAt!: Date;
}
