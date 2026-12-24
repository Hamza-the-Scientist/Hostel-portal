import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Unique,
} from 'typeorm';

export type AllocationRoundStatus =
  | 'EligibilityPending'
  | 'EligibilityDone'
  | 'MeritGenerated'
  | 'Allocated'
  | 'Closed';

@Entity('allocation_rounds')
@Unique('UQ_allocation_rounds_year_num', ['academicYear', 'roundNumber'])
export class AllocationRound {
  @PrimaryGeneratedColumn({ name: 'RoundId' })
  roundId!: number;

  @Column({ name: 'AcademicYear', type: 'varchar', length: 20 })
  academicYear!: string;

  @Column({ name: 'RoundNumber', type: 'int' })
  roundNumber!: number;

  @Column({ name: 'Status', type: 'varchar', length: 30, default: 'EligibilityPending' })
  status!: AllocationRoundStatus;

  @Column({ name: 'EligibilityRunAt', type: 'datetime', nullable: true })
  eligibilityRunAt!: Date | null;

  @Column({ name: 'MeritGeneratedAt', type: 'datetime', nullable: true })
  meritGeneratedAt!: Date | null;

  @Column({ name: 'AllocatedAt', type: 'datetime', nullable: true })
  allocatedAt!: Date | null;

  @Column({ name: 'DeadlineAt', type: 'datetime', nullable: true })
  deadlineAt!: Date | null;

  @Column({ name: 'ClosedAt', type: 'datetime', nullable: true })
  closedAt!: Date | null;

  @Column({ name: 'SummaryJson', type: 'json', nullable: true })
  summaryJson!: any;

  @Column({ name: 'CreatedBy', type: 'int', nullable: true })
  createdBy!: number | null;

  @CreateDateColumn({ name: 'CreatedAt' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'UpdatedAt' })
  updatedAt!: Date;
}
