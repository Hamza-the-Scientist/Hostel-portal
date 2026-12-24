import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';
import { RuleEffect, RuleScope } from './DistrictRule';

export type AdmissionCategoryType = 'Merit' | 'SelfFinance' | 'Evening';

@Entity('category_rules')
export class CategoryRule {
  @PrimaryGeneratedColumn({ name: 'RuleId' })
  ruleId!: number;

  @Column({ name: 'Scope', type: 'varchar', length: 20 })
  scope!: RuleScope;

  @Column({ name: 'HostelId', type: 'int', nullable: true })
  hostelId!: number | null;

  @Column({ name: 'AdmissionCategory', type: 'varchar', length: 30 })
  admissionCategory!: AdmissionCategoryType;

  @Column({ name: 'Effect', type: 'varchar', length: 10 })
  effect!: RuleEffect;

  @Column({ name: 'Note', type: 'varchar', length: 500, nullable: true })
  note!: string | null;

  @Column({ name: 'IsActive', type: 'boolean', default: true })
  isActive!: boolean;

  @CreateDateColumn({ name: 'CreatedAt' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'UpdatedAt' })
  updatedAt!: Date;
}
