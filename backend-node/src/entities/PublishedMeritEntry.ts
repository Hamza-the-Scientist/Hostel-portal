import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
} from 'typeorm';

@Entity('published_merit_entries')
export class PublishedMeritEntry {
  @PrimaryGeneratedColumn({ name: 'EntryId' })
  entryId!: number;

  @Column({ name: 'PublishId', type: 'int' })
  publishId!: number;

  @Column({ name: 'Sr', type: 'int' })
  sr!: number;

  @Column({ name: 'Cnic', type: 'varchar', length: 20 })
  cnic!: string;

  @Column({ name: 'Department', type: 'varchar', length: 150 })
  department!: string;

  @Column({ name: 'HostelName', type: 'varchar', length: 150 })
  hostelName!: string;

  @Column({ name: 'RoomLabel', type: 'varchar', length: 100 })
  roomLabel!: string;

  @Column({ name: 'Status', type: 'varchar', length: 20 })
  status!: 'Allocated' | 'Waitlisted';

  @Column({ name: 'WaitlistNo', type: 'int', nullable: true })
  waitlistNo!: number | null;
}
