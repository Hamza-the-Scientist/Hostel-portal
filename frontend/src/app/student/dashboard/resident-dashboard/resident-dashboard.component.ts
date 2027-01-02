// student/dashboard/resident-dashboard/resident-dashboard.component.ts
import { Component, Input, Output, EventEmitter } from '@angular/core';
import { RouterLink } from '@angular/router';
import { StudentResidencyDto } from '../../residency.service';

@Component({
  selector: 'app-resident-dashboard',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './resident-dashboard.component.html',
  styleUrl: './resident-dashboard.component.css',
})
export class ResidentDashboardComponent {
  @Input({ required: true }) residency!: StudentResidencyDto;
  @Output() residencyChange = new EventEmitter<StudentResidencyDto>();

  formatDate(dateStr?: string | null): string {
    if (!dateStr) return '—';
    const d = new Date(dateStr);
    return d.toLocaleDateString('en-PK', { year: 'numeric', month: 'long', day: 'numeric' });
  }

  getFeeStatusClass(status: string): string {
    switch ((status || '').toLowerCase()) {
      case 'paid':
        return 'fee-status fee-status--paid';
      case 'verification pending':
      case 'pending':
        return 'fee-status fee-status--pending';
      case 'not paid':
      case 'unpaid':
        return 'fee-status fee-status--unpaid';
      default:
        return 'fee-status';
    }
  }
}
