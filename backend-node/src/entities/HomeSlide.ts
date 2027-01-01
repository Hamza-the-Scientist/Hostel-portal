import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn } from 'typeorm';

@Entity('home_slides')
export class HomeSlide {
  @PrimaryGeneratedColumn({ name: 'SlideId' })
  slideId!: number;

  @Column({ name: 'SortOrder', type: 'int', default: 1 })
  sortOrder!: number;

  @Column({ name: 'Headline', type: 'varchar', length: 80 })
  headline!: string;

  @Column({ name: 'Subtext', type: 'varchar', length: 220 })
  subtext!: string;

  @Column({ name: 'PrimaryButtonLabel', type: 'varchar', length: 30, nullable: true })
  primaryButtonLabel!: string | null;

  @Column({ name: 'SecondaryButtonLabel', type: 'varchar', length: 30, nullable: true })
  secondaryButtonLabel!: string | null;

  @Column({ name: 'IsActive', type: 'boolean', default: true })
  isActive!: boolean;

  @CreateDateColumn({ name: 'CreatedAt' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'UpdatedAt' })
  updatedAt!: Date;
}
