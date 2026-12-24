import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';

export type RuleScope = 'Global' | 'Hostel';
export type RuleEffect = 'Allow' | 'Block';

@Entity('district_rules')
export class DistrictRule {
  @PrimaryGeneratedColumn({ name: 'RuleId' })
  ruleId!: number;

  @Column({ name: 'Scope', type: 'varchar', length: 20 })
  scope!: RuleScope;

  @Column({ name: 'HostelId', type: 'int', nullable: true })
  hostelId!: number | null;

  @Column({ name: 'DistrictId', type: 'int', nullable: true })
  districtId!: number | null; // null = "all other districts"

  @Column({ name: 'Effect', type: 'varchar', length: 10 })
  effect!: RuleEffect;

  @Column({ name: 'Note', type: 'varchar', length: 500, nullable: true })
  note!: string | null;

  @Column({ name: 'IsActive', type: 'boolean', default: true })
  isActive!: boolean;

  @Column({ name: 'CreatedBy', type: 'int', nullable: true })
  createdBy!: number | null;

  @CreateDateColumn({ name: 'CreatedAt' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'UpdatedAt' })
  updatedAt!: Date;
}
