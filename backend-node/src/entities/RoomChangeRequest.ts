import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn } from 'typeorm';

@Entity('RoomChangeRequests')
export class RoomChangeRequest {
  @PrimaryGeneratedColumn({ name: 'RequestId' })
  requestId!: number;

  @Column({ name: 'ResidentId', type: 'int' })
  residentId!: number;

  @Column({ name: 'RequestedRoomId', type: 'int', nullable: true })
  requestedRoomId!: number | null;

  @Column({ name: 'PreferredBlockId', type: 'int', nullable: true })
  preferredBlockId!: number | null;

  @Column({ name: 'PreferredRoomId', type: 'int', nullable: true })
  preferredRoomId!: number | null;

  @Column({ name: 'NewBedId', type: 'int', nullable: true })
  newBedId!: number | null;

  @Column({ name: 'Reason', type: 'varchar', length: 1000, nullable: true })
  reason!: string | null;

  @Column({ name: 'Status', type: 'varchar', length: 20, default: 'Submitted' })
  status!: string;

  @Column({ name: 'AdminNote', type: 'text', nullable: true })
  adminNote!: string | null;

  @Column({ name: 'StatusHistory', type: 'json', nullable: true })
  statusHistory!: Array<{ from: string | null; to: string; note: string | null; by: string; at: string }> | null;

  @CreateDateColumn({ name: 'CreatedAt' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'UpdatedAt' })
  updatedAt!: Date;
}
