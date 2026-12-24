import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('merit_results')
export class MeritResult {
  @PrimaryGeneratedColumn({ name: 'MeritResultId' })
  meritResultId!: number;

  @Column({ name: 'ApplicationId', type: 'int' })
  applicationId!: number;

  @Column({ name: 'AcademicYear', type: 'varchar', length: 20 })
  academicYear!: string;

  @Column({ name: 'RoundNumber', type: 'int', default: 1 })
  roundNumber!: number;

  @Column({ name: 'MeritScore', type: 'decimal', precision: 5, scale: 2, nullable: true })
  meritScore!: number | null;

  @Column({ name: 'Rank', type: 'int', nullable: true })
  rank!: number | null;

  @Column({ name: 'DistrictRank', type: 'int', nullable: true })
  districtRank!: number | null;

  @Column({ name: 'WaitlistRank', type: 'int', nullable: true })
  waitlistRank!: number | null;

  @Column({ name: 'Eligible', type: 'boolean', default: false })
  eligible!: boolean;

  @Column({ name: 'IneligibleReason', type: 'varchar', length: 500, nullable: true })
  ineligibleReason!: string | null;

  @Column({ name: 'AllocatedHostelId', type: 'int', nullable: true })
  allocatedHostelId!: number | null;

  @Column({ name: 'GeneratedAt', type: 'datetime' })
  generatedAt!: Date;

  @CreateDateColumn({ name: 'CreatedAt' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'UpdatedAt' })
  updatedAt!: Date;
}
