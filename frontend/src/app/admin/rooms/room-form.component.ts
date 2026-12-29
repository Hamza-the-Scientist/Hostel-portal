// src/app/admin/rooms/room-form.component.ts
import { Component, inject, OnInit, Input } from '@angular/core';
import { MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { ReactiveFormsModule, FormBuilder, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { AdminService } from '../../core/admin/admin.service';
import { RoomDto } from '../../core/models/admin.model';
import { ModalShellComponent } from '../../shared/modal-shell/modal-shell.component';

@Component({
  selector: 'app-room-form',
  standalone: true,
  imports: [ReactiveFormsModule, MatButtonModule, MatDialogModule, ModalShellComponent],
  template: `
    <app-modal-shell
      [title]="(data?.room ? 'Edit ' : 'Create ') + 'Room'"
      size="confirm"
      [overlay]="false"
      (closed)="close()"
    >
      <form [formGroup]="form" (ngSubmit)="save()" id="room-form">
        <div class="field"><label>Block</label><input formControlName="block"></div>
        <div class="field"><label>Floor</label><input type="number" formControlName="floor"></div>
        <div class="field"><label>Room Number</label><input formControlName="number"></div>
        <div class="field"><label>Total Beds</label><input type="number" formControlName="totalBeds"></div>
      </form>
      <div modal-footer style="display:flex; gap:10px; justify-content:flex-end;">
        <button mat-button type="button" (click)="close()">Cancel</button>
        <button mat-raised-button color="primary" type="submit" form="room-form" [disabled]="form.invalid">Save</button>
      </div>
    </app-modal-shell>
  `,
  styles: [`.field { margin-bottom: .8rem; display: flex; flex-direction: column; gap: 4px; } .field input { padding: 8px 10px; border: 1px solid #cbd5e1; border-radius: 8px; }`]
})
export class RoomFormComponent implements OnInit {
  private fb = inject(FormBuilder);
  private admin = inject(AdminService);
  private dialogRef = inject(MatDialogRef<RoomFormComponent>);
  @Input() data?: { room?: RoomDto; hostelId?: number };

  close() { this.dialogRef.close(); }

  form = this.fb.group({
    block: ['', Validators.required],
    floor: [1, [Validators.required, Validators.min(0)]],
    number: ['', Validators.required],
    totalBeds: [1, [Validators.required, Validators.min(1)]]
  });

  ngOnInit() {
    if (this.data?.room) this.form.patchValue(this.data.room);
  }

  save() {
    if (this.form.invalid || !this.data?.hostelId) return;
    const payload = this.form.value as RoomDto;
    const req = this.data.room
      ? this.admin.updateRoom(this.data.hostelId, this.data.room.roomId!, payload)
      : this.admin.createRoom(this.data.hostelId, payload);
    req.subscribe({
      next: () => this.dialogRef.close(true),
      error: (err: unknown) => console.error('Room save failed', err)
    });
  }
}
