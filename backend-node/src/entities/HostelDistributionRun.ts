import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
} from 'typeorm';

@Entity('hostel_distribution_runs')
export class HostelDistributionRun {
  @PrimaryGeneratedColumn({ name: 'RunId' })
  runId!: number;

  @Column({ name: 'HostelId', type: 'int' })
  hostelId!: number;

  @Column({ name: 'AcademicYear', type: 'varchar', length: 20 })
  academicYear!: string;

  @Column({ name: 'RoundNumber', type: 'int', default: 1 })
  roundNumber!: number;

  @Column({ name: 'Capacity', type: 'int', default: 0 })
  capacity!: number;

  @Column({ name: 'TotalApplicants', type: 'int', default: 0 })
  totalApplicants!: number;

  @Column({ name: 'OpenPoolSeats', type: 'int', default: 0 })
  openPoolSeats!: number;

  @Column({ name: 'PoolSignature', type: 'varchar', length: 64, nullable: true })
  poolSignature!: string | null;

  @CreateDateColumn({ name: 'CreatedAt' })
  createdAt!: Date;

  @Column({ name: 'CreatedBy', type: 'int', nullable: true })
  createdBy!: number | null;
}
